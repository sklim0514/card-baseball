// game.js — 경기 엔진: 투구, 타격, 수비, 주루, 전광판
'use strict';

const Game = (() => {
  const $ = (s) => document.querySelector(s);
  const FLIGHT_K = 112;    // 공이 날아오는 시간(초) = FLIGHT_K ÷ 구속(km/h)
  const SWING_LEAD = 70;   // 스윙 버튼을 누른 뒤 방망이가 공에 닿기까지 (ms)
  const HIT_WIN = 130;     // 이 안에 맞춰야 방망이에 닿는다 (ms)
  const WINDUP = 1500;     // 투구 동작 길이 (ms): 와인드업 → 다리 들기 → 던지기 → 마무리
  const PIT_BOOST = 1.2;   // 타석 화면에서는 투수를 조금 크게 그려 동작이 잘 보이게 한다
  const BAT_FOLLOW = 240;  // 맞힌 뒤 스윙을 마무리하는 시간 (ms)
  // 공이 손을 떠나는 자리 (오른손 투수 기준, 마운드 가운데에서 ft)
  const REL = (() => { const q = Art.pitchSide(Art.RELEASE), u = 0.061 * PIT_BOOST * (q.zoom || 1); return [q.hR[0] * u, 0.8 + (1 - q.hR[1]) * u]; })();
  const AIM_MAX = 1.75;

  let cv, ctx, W = 0, H = 0, dpr = 1, pad = 0, padTop = 0, sideL = 0, sideR = 0;
  let g = null;            // 저장되는 경기 상태
  let S = null;            // 연출용 임시 상태
  let cfg = {};
  let token = 0, raf = 0, active = false, bound = false, bannerTimer = 0;
  let season = null;       // 경기를 시작할 때의 팀 기록과 순위 (중계가 말한다): { rows: { 팀id: 팀 기록 }, rank: { 팀id: 순위 } }

  /* ================= 경기 상태 ================= */
  function assignPositions(batters) {
    batters.slice().sort((a, b) => b.s[1] - a.s[1]).forEach((b, i) => { b.pos = POSITIONS[i]; });
  }
  // 내 후보 선수: 경기에 나가 있지 않은 내 카드 (좋은 등급부터). used: 이미 나가 있는 선수 id 들
  function userBench(used) {
    const rest = Object.keys(Store.state.owned).filter((id) => !used.includes(id)).map(cardById).filter(Boolean).sort((a, b) => GRADES[b.g].rank - GRADES[a.g].rank);
    return { bench: rest.filter((c) => c.kind === 'bat').map((c) => c.id), pen: rest.filter((c) => c.kind === 'pit').map((c) => c.id) };
  }
  // 명단: 타자 9명(batters) · 투수(pitcher) · 후보 타자 id 들(bench) · 불펜 투수 id 들(pen) · 그 가운데 마무리 투수의 id(closer, 없으면 null). 후보는 경기 중에 바꿔 넣을 수 있다
  function userRoster() {
    const st = Store.state, batters = st.lineup.map((id) => Store.live(id)), pitcher = Store.live(st.starter);
    assignPositions(batters); pitcher.pos = '투수';
    return Object.assign({ batters, pitcher, closer: Store.closer() }, userBench([...st.lineup, st.starter]));
  }
  function cpuTeamRoster(teamId) {
    const r = cpuRoster(teamId);
    assignPositions(r.batters); r.pitcher.pos = '투수';
    return { batters: r.batters, pitcher: r.pitcher, bench: r.bench.map((x) => x.id), pen: r.pen.map((x) => x.id), closer: r.closer };
  }
  // 후보 선수 id → 선수 (내 카드는 지금 능력치로, 상대 팀 선수는 그 팀 명단에서)
  function benchPlayer(t, id) {
    if (cardById(id)) return Store.live(id);
    const r = cpuRoster(g.teams[t]), x = r.bench.concat(r.pen).find((q) => q.id === id);
    return x ? Object.assign({}, x) : null;
  }
  function newState(awayId, homeId, myTeam) {
    const me = myTeam === homeId ? 1 : 0;
    const ros = [awayId, homeId].map((id) => (id === myTeam ? userRoster() : cpuTeamRoster(id)));
    return {
      teams: [awayId, homeId], me, inn: 1, half: 0, outs: 0, b: 0, s: 0, bases: [null, null, null],
      line: [[0], []], R: [0, 0], H: [0, 0], E: [0, 0], B: [0, 0], idx: [0, 0], pc: [0, 0], ros,
      stat: { hr: 0, hits: 0, k: 0 }, over: false, started: false,
      box: Stats.newBox(),   // 오늘 경기의 기록지: 타자별 타수·안타·타점, 투수별 이닝·자책점 (stats.js)
    };
  }
  const batRos = () => g.ros[g.half];
  const fldRos = () => g.ros[1 - g.half];
  const batter = () => batRos().batters[g.idx[g.half]];
  const pitcher = () => fldRos().pitcher;
  const meBat = () => g.half === g.me;
  const handSign = (p) => (p.hand === 'L' ? -1 : 1);
  const halfName = () => `${g.inn}회${g.half ? '말' : '초'}`;
  // 이 공이 타자의 핫존(+1)으로 왔는지 콜드존(-1)으로 왔는지 (보통 칸이나 존 밖은 0)
  const heat = (bt, p) => { const c = zoneCell(p.zx, p.zy); return c < 0 ? 0 : zonesOf(bt)[c]; };
  const HEAT_POW = 10;     // 핫존에서는 파워가 이만큼 오르고 콜드존에서는 내린다
  // 투수의 체력: 공을 TIRE_FROM 개 넘게 던지면 조금씩 지치고 TIRE_FULL 개에서 가장 지친다 (0~1). 지치면 공이 느려지고 덜 꺾이고 제구가 흔들린다.
  // 새로 올라온 투수는 0개부터 센다 (g.pc[팀] 은 지금 던지는 투수의 투구 수)
  const TIRE_FROM = 70, TIRE_FULL = 130;
  const tire = (pc) => clamp((pc - TIRE_FROM) / (TIRE_FULL - TIRE_FROM), 0, 1);
  const fat = () => (g && !cfg.practice ? tire(g.pc[1 - g.half]) : 0);

  /* ================= 선수 교체 ================= */
  // 팀 t 의 선수를 바꾼다. kind 'pit': 투수 대신 후보 투수 id · 'bat': 타순 slot(0~8)의 타자 대신 후보 타자 id. 나간 선수는 이 경기에 다시 나올 수 없다.
  // 바꿨으면 { kind: 'pit' 투수 교체 | 'ph' 대타 | 'pr' 대주자 | 'def' 그 밖의 교체, t, out 나간 선수, in 들어온 선수, slot, pc 나간 투수의 투구 수 }, 못 바꿨으면 null
  function swap(t, kind, id, slot) {
    const R = g.ros[t], ok = kind === 'pit' ? R.pen.includes(id) : R.bench.includes(id) && slot >= 0 && slot < 9, inn = ok ? benchPlayer(t, id) : null;
    if (!inn) return null;
    if (kind === 'pit') {
      const out = R.pitcher, pc = g.pc[t];
      inn.pos = '투수'; R.pen.splice(R.pen.indexOf(id), 1); R.pitcher = inn;
      if (g.box) Stats.pitChange(g.box, t, out.id, g.half !== t ? g.bases.filter((v) => v != null) : []);
      g.pc[t] = 0;
      return { kind: 'pit', t, out, in: inn, pc, closer: id === R.closer };   // closer: 올라온 투수가 마무리 투수다
    }
    // 타석이 막 끝난 참이면(pend) 다음 타자가 "지금 타자"다
    const out = R.batters[slot], cur = g.pend ? (g.outs >= 3 ? -1 : (g.idx[t] + 1) % 9) : g.idx[t];
    const how = g.half !== t ? 'def' : slot === cur ? 'ph' : g.bases.includes(slot) ? 'pr' : 'def';
    inn.pos = out.pos; R.bench.splice(R.bench.indexOf(id), 1); R.batters[slot] = inn;
    if (g.box) Stats.batChange(g.box, t, slot, out.id);
    return { kind: how, t, out, in: inn, slot };
  }
  // 상대 팀 감독의 판단 (타석이 시작될 때 한 번). 투수가 지쳤거나 많이 맞았으면 바꾸고, 경기 막판 기회에는 대타를 낸다. 바꾼 것들을 돌려준다.
  // all: 두 팀 모두 감독이 맡는다 (자동 경기)
  function cpuManage(all) {
    const done = [];
    if (cfg.practice || g.over) return done;
    const f = 1 - g.half, b = g.half, cpu = (t) => all || t !== g.me, sum = (x) => x.s[0] + x.s[1] + x.s[2];
    if (cpu(f) && g.ros[f].pen.length) {
      const R = g.ros[f], pc = g.pc[f], row = g.box ? g.box.pit[f] : null, ra = row ? row[3] : 0, lead = g.R[f] - g.R[b], on = g.bases.some((v) => v != null);
      const cl = R.closer && R.pen.includes(R.closer) ? R.closer : null;      // 아직 나오지 않은 마무리 투수
      const first = !(g.box && g.box.pre && g.box.pre[f].length);              // 선발 투수가 아직 던지고 있다
      let p = pc >= 110 ? 1 : pc >= 95 ? 0.45 : pc >= 80 ? (on ? 0.18 : 0.05) : 0;
      if (ra >= 7 && pc >= 30) p = Math.max(p, 0.7); else if (ra >= 5 && pc >= 45) p = Math.max(p, on ? 0.3 : 0.1);       // 많이 맞았다
      const save = g.inn >= 8 && lead > 0 && lead <= 3;                                                                   // 막판에 조금 앞서 있다: 좋은 투수로 지킨다
      if (save && pc >= 55) p = Math.max(p, g.outs === 0 && !on ? 0.7 : 0.25);
      // 세이브 상황(9회 이후, 1~3점 앞섬)에는 마무리 투수를 올린다. 선발이 적은 공으로 잘 막고 있으면 그대로 맡기기도 한다
      const closeIt = !!cl && g.inn >= 9 && lead > 0 && lead <= 3;
      if (closeIt) p = Math.max(p, first && pc < 90 && ra <= 2 ? 0.3 : g.outs === 0 && !on ? 0.9 : 0.6);
      if (Math.random() < p) {
        const pen = R.pen.map((id) => benchPlayer(f, id)).filter(Boolean).sort((x, y) => sum(y) - sum(x));
        const mids = pen.filter((x) => x.id !== cl);                             // 중간계투 (좋은 순서)
        // 마무리는 세이브 상황과 9회 이후의 동점에 올린다. 그 밖에는 중간계투: 막판에 조금 앞서 있으면 좋은 투수부터, 아니면 좋은 투수를 아껴 둔다.
        // 중간계투가 다 나갔으면 마무리라도 올린다
        const who = closeIt || (cl && g.inn >= 9 && lead === 0) || !mids.length ? pen.find((x) => x.id === cl) || pen[0] : mids[save ? 0 : mids.length - 1];
        const x = who && swap(f, 'pit', who.id);
        if (x) done.push(x);
      }
    }
    if (cpu(b) && g.ros[b].bench.length && g.b + g.s === 0 && g.inn >= 7) {
      const d = g.R[f] - g.R[b], risp = g.bases[1] != null || g.bases[2] != null, val = (x) => x.s[0] * 0.7 + x.s[2] * 0.3;
      if (d >= 0 && d <= 4 && (risp || g.inn >= 9)) {   // 지고 있거나 동점인 막판, 득점 기회
        const best = g.ros[b].bench.map((id) => benchPlayer(b, id)).filter(Boolean).sort((x, y) => val(y) - val(x))[0];
        const x = best && val(best) >= val(batter()) + 6 && Math.random() < 0.75 && swap(b, 'bat', best.id, g.idx[b]);
        if (x) done.push(x);
      }
    }
    return done;
  }

  /* ================= 투구 ================= */
  function makePitch(pit, code, tx, ty, sigma) {
    const T = PITCH_TYPES[code], hs = handSign(pit), f = fat(), mv = (0.7 + 0.6 * pit.s[2] / 100) * (1 - 0.15 * f);
    return {
      code, name: T.name, col: T.col, fast: !!T.fast, wob: T.wob || 0, seed: Math.random() * 10,
      kmh: (118 + pit.s[0] * 0.38) * T.spd - 6 * f + rnd(-1.5, 1.5),
      zx: clamp(tx + gauss(0, sigma), -2.3, 2.3), zy: clamp(ty + gauss(0, sigma), -2.3, 2.3),
      bx: T.bx * hs * mv, by: T.by * mv, brk: Math.hypot(T.bx, T.by) * mv, arc: (1 - T.spd) * 5,
      start: [hs * REL[0], 57.5, REL[1]],
    };
  }
  const ctlSigma = (pit, code) => 0.09 + (100 - pit.s[1]) * 0.0042 + (PITCH_TYPES[code].fast ? 0 : 0.03) + 0.1 * fat();

  // 상대 투수의 공 배합
  function cpuPitch() {
    const pit = pitcher(), n = pit.pitches.length;
    if (cfg.practice) return makePitch({ ...pit, s: [38, 96, 50] }, pit.pitches[0], rnd(-0.45, 0.45), rnd(-0.45, 0.45), 0.08);
    const w = pit.pitches.map((c, i) => (i === 0 ? 0.46 : 0.54 / Math.max(1, n - 1)) * (g.s === 2 && !PITCH_TYPES[c].fast ? 1.5 : 1));
    let x = Math.random() * w.reduce((a, c) => a + c, 0), k = 0;
    for (; k < n - 1; k++) { x -= w[k]; if (x <= 0) break; }
    const code = pit.pitches[k], T = PITCH_TYPES[code];
    let pz = 0.62;
    if (g.b === 3) pz = 0.86; else if (g.s === 2 && g.b < 2) pz = 0.44; else if (g.b + g.s === 0) pz = 0.68; else if (g.b > g.s) pz = 0.72;
    let tx, ty;
    if (Math.random() < pz) {
      // 존 안 아홉 칸 가운데 하나를 노린다: 한가운데는 드물게, 구석은 조금 더. 타자의 콜드존은 더 자주, 핫존은 덜 노린다
      const hz = zonesOf(batter());
      const cw = hz.map((v, i) => (i === 4 ? 0.4 : i % 2 ? 1 : 1.15) * (v < 0 ? 1.4 : v > 0 ? 0.65 : 1));
      let y = Math.random() * cw.reduce((a, c) => a + c, 0), ci = 0;
      for (; ci < 8; ci++) { y -= cw[ci]; if (y <= 0) break; }
      tx = (ci % 3 - 1) * 0.62 + rnd(-0.16, 0.16); ty = (1 - Math.floor(ci / 3)) * 0.62 + rnd(-0.16, 0.16);
    } else {
      const d = 1.12 + Math.random() * 0.5;
      const side = T.by < -0.3 && Math.random() < 0.6 ? 0 : Math.floor(Math.random() * 4);
      if (side === 0) { tx = rnd(-0.8, 0.8); ty = -d; } else if (side === 1) { tx = d; ty = rnd(-0.8, 0.6); }
      else if (side === 2) { tx = -d; ty = rnd(-0.8, 0.6); } else { tx = rnd(-0.8, 0.8); ty = d; }
    }
    return makePitch(pit, code, tx, ty, ctlSigma(pit, code));
  }
  const outside = (zx, zy) => Math.hypot(Math.max(0, Math.abs(zx) - 1), Math.max(0, Math.abs(zy) - 1));

  // 공의 위치 (u: 0 = 손에서 떠남, 1 = 홈플레이트)
  function pitchPos(p, u) {
    const e = Field.zoneWorld(p.zx, p.zy), s = p.start, uu = Math.min(u, 1.06);
    const bxw = p.bx * Field.ZONE.hw, bzw = p.by * Field.ZONE.hh;
    let X = lerp(s[0], e[0] - bxw, uu) + bxw * uu * uu;
    let Z = lerp(s[2], e[2] - bzw, uu) + bzw * uu * uu + p.arc * 4 * uu * (1 - uu);
    if (p.wob) { X += Math.sin(uu * 13 + p.seed) * 0.5 * (1 - uu); Z += Math.cos(uu * 11 + p.seed) * 0.4 * (1 - uu); }
    return [X, lerp(s[1], e[1], uu), Z];
  }

  /* ================= 타구 ================= */
  // q: 맞힌 정도(0..1), dtn: 타이밍(-1 빠름 .. +1 늦음), zy: 공 높이, pow: 파워, hs: 우타 +1 / 좌타 -1
  function battedBall(q, dtn, zy, pow, hs, cpu) {
    const ev = 50 + (41 + 22 * (pow - 50) / 50) * q + rnd(-3, 3);
    const la = lerp(gauss(6, 26), gauss(17 + 7 * zy, 9), Math.pow(q, 0.8));
    let spray = hs * dtn * 50 + gauss(0, 10);
    let foul = Math.abs(spray) > 45 || (q < 0.22 && Math.random() < 0.7) || (cpu && Math.random() < 0.36 - q * 0.22);
    if (foul && Math.abs(spray) <= 45) spray = (spray < 0 ? -1 : 1) * rnd(50, 75);
    return { ev, la, spray, q, foul };
  }
  // 사용자의 스윙 → 타구
  function userContact(dt, p) {
    const a = Math.abs(dt), d = outside(p.zx, p.zy), bt = batter(), hz = heat(bt, p);
    const qt = a <= 30 ? 1 : 1 - Math.pow((a - 30) / 100, 1.3) * 0.85;
    const ql = clamp(1 - 0.25 * Math.min(1, Math.hypot(p.zx, p.zy) / 1.41) - d * 1.3, 0.1, 1);
    // 핫존으로 온 공은 더 제대로 맞고 멀리 가고, 콜드존으로 온 공은 빗맞는다
    const bb = battedBall(clamp(qt * ql * (hz > 0 ? 1.14 : hz < 0 ? 0.8 : 1), 0.03, 1), dt / HIT_WIN, p.zy, bt.s[0] + hz * HEAT_POW, handSign(bt), false);
    bb.hz = hz;
    return bb;
  }
  // 상대 타자의 판단
  function cpuDecide(p) {
    const bt = batter(), pit = pitcher();
    const d = outside(p.zx, p.zy), inZ = d < 0.03, hz = heat(bt, p);   // 핫존이면 더 잘 휘두르고 잘 맞히고, 콜드존이면 그 반대
    const eye = ((bt.s[0] + bt.s[1] + bt.s[2]) / 3 - 55) / 100;
    const cen = 1 - Math.min(1, Math.hypot(p.zx, p.zy) / 1.3);
    const stuff = (pit.s[2] - 55) / 100, velo = Math.max(0, (p.kmh - 140) / 100);
    const prev = S ? S.hist[S.hist.length - 1] : null;
    const rep = prev && prev.code === p.code ? (Math.hypot(prev.zx - p.zx, prev.zy - p.zy) < 0.5 ? 0.12 : 0.05) : 0;
    let ps;
    if (inZ) ps = 0.64 + 0.2 * cen + (g.s === 2 ? 0.16 : 0) - (g.b === 3 && g.s < 2 ? 0.22 : 0) - (g.b + g.s === 0 ? 0.1 : 0) + hz * 0.06;
    else ps = (0.46 - eye * 0.3 + p.brk * 0.14) * Math.exp(-d * 2.4) + (g.s === 2 ? 0.1 * Math.exp(-d * 1.6) : 0);
    if (Math.random() >= clamp(ps, 0.02, 0.97)) return { swing: false, inZ };
    const pc = inZ
      ? 0.9 + eye * 0.2 - stuff * 0.2 - velo * (p.fast ? 0.5 : 0.15) - (1 - cen) * 0.12 - p.brk * 0.09 + rep + hz * 0.07
      : 0.66 + eye * 0.25 - d * 0.75 - p.brk * 0.14 - stuff * 0.16 + rep;
    if (Math.random() >= clamp(pc, 0.04, 0.97)) return { swing: true, contact: false, dtv: gauss(0, 60), inZ };
    const q = clamp(gauss(0.5 + eye * 0.4 + cen * 0.26 - d * 0.55 - stuff * 0.22 - p.brk * 0.08 + rep + hz * 0.14, 0.2), 0.04, 1);
    const dtn = clamp(gauss(0, 0.42), -1.2, 1.2);
    const bb = battedBall(q, dtn, p.zy, bt.s[0] + hz * HEAT_POW, handSign(bt), true);
    bb.hz = hz;
    return { swing: true, contact: true, dtv: dtn * 55, inZ, bb };
  }

  const defOf = (pos) => {
    if (pos === '투수') return 55;
    const f = fldRos().batters.find((b) => b.pos === pos);
    return f ? f.s[1] : 55;
  };
  const GROUND_ANG = { '3루수': -31, 유격수: -12.5, '2루수': 12.5, '1루수': 31 };
  const OUTFIELD = ['좌익수', '중견수', '우익수'];

  // 타구 결과 판정 (연출 정보 포함)
  function resolveBall(bb) {
    const bt = batter(), spd = bt.s[2], outs0 = g.outs;
    const ev = bb.ev, la = bb.la, sp = bb.spray, rad = la * Math.PI / 180, v = ev * 1.467;
    const dir = [Math.sin(sp * Math.PI / 180), Math.cos(sp * Math.PI / 180)];
    const res = { bb, dir, type: 'OUT', kind: 'ground', nb: 0, fielder: null, caught: false, fielded: false, dp: false, sac: false, land: [0, 0], hang: 0, hmax: 0, text: '', sub: '' };
    if (la >= 9) {
      const fac = clamp(0.72 - 0.005 * (ev - 100), 0.6, 0.82);
      let d = v * v / 32.17 * Math.sin(2 * Math.min(rad, 1.05)) * fac;
      if (la > 50) d *= 0.8;
      const wall = Field.bound(sp), raw = d;
      res.kind = la < 20 ? 'line' : la > 48 ? 'pop' : 'fly';
      res.hang = clamp(2 * v * Math.sin(rad) / 32.17 * 0.9, 0.55, 6.5);
      res.hmax = Math.pow(v * Math.sin(rad), 2) / 64.3 * 0.75;
      if (raw >= wall + 4 && la >= 16) {
        res.type = 'HR'; res.nb = 4; res.land = [dir[0] * (raw + 8), dir[1] * (raw + 8)];
      } else {
        d = Math.min(raw, wall - 4); res.land = [dir[0] * d, dir[1] * d];
        let best = null, bestT = 99;
        const cands = ['1루수', '2루수', '유격수', '3루수', ...OUTFIELD]; if (d < 80) cands.push('투수');
        for (const pos of cands) {
          const xy = Field.POS_XY[pos], dist = Math.hypot(xy[0] - res.land[0], xy[1] - res.land[1]);
          const t = 0.3 + dist / (23 + 7 * defOf(pos) / 100);
          if (t < bestT) { bestT = t; best = pos; }
        }
        res.fielder = best;
        const margin = res.hang - bestT, offWall = raw > wall - 4;
        let pCatch = clamp(1 / (1 + Math.exp(-margin / 0.28)), 0.015, 0.985);
        if (offWall) pCatch *= 0.55;
        if (Math.random() < pCatch) {
          res.caught = true;
          if (outs0 < 2 && g.bases[2] != null && OUTFIELD.includes(best) && d >= 215) res.sac = true;
        } else {
          res.type = 'HIT'; res.nb = 1;
          if (d > 215) {
            if (-margin > 0.9 || d > wall - 25) res.nb = 2;
            if ((-margin > 1.9 || offWall) && Math.random() < 0.12 + (spd - 50) * 0.008) res.nb = 3;
          } else if (-margin > 1.4 && spd > 75 && Math.random() < 0.3) res.nb = 2;
        }
      }
    } else {
      let pos = '유격수', gap = 99;
      for (const k in GROUND_ANG) { const a = Math.abs(sp - GROUND_ANG[k]); if (a < gap) { gap = a; pos = k; } }
      const dv = defOf(pos), weak = ev < 66;
      const range = 8.5 * (0.75 + 0.5 * dv / 100) * Math.pow(88 / Math.max(ev, 60), 1.1);
      let fielded;
      if (weak) { if (Math.abs(sp) < 14) pos = '투수'; fielded = Math.random() < 0.93; }
      else fielded = gap <= range ? Math.random() < 0.96 : gap <= range * 1.6 ? Math.random() < 0.45 : false;
      res.fielder = pos;
      if (fielded) {
        res.fielded = true;
        const rF = pos === '투수' ? 52 : Math.hypot(...Field.POS_XY[pos]);
        res.land = [dir[0] * rF, dir[1] * rF];
        if (Math.random() < (100 - dv) * 0.0008) { res.type = 'E'; res.nb = 1; }
        else if (Math.random() < clamp((spd - 55) * 0.004 + (weak ? 0.07 : 0) + (gap > range ? 0.12 : 0), 0, 0.4)) { res.type = 'HIT'; res.nb = 1; res.infield = true; }
        else if (g.bases[0] != null && outs0 < 2 && Math.random() < clamp(0.45 - (spd - 50) * 0.004, 0.15, 0.6)) res.dp = true;
      } else {
        res.type = 'HIT'; res.nb = 1; res.fielder = sp < -15 ? '좌익수' : sp > 15 ? '우익수' : '중견수';
        const dd = 200 + Math.random() * 45; res.land = [dir[0] * dd, dir[1] * dd];
        if (Math.abs(sp) > 38 && ev > 96 && Math.random() < 0.4) res.nb = 2;
      }
    }
    running(res, outs0, spd);
    return res;
  }

  // 주자 이동 계산 → res.moves, res.runs, res.newBases, res.outs
  function running(res, outs0, spd) {
    const bases = g.bases, me = g.idx[g.half], nbz = [null, null, null], moves = [];
    const twoOut = outs0 === 2, rs = (i) => batRos().batters[i].s[2];
    let runs = 0, outs = 0;
    const place = (who, from, to) => { moves.push({ who, from, to }); if (to >= 4) runs++; else nbz[to - 1] = who; };
    if (res.type === 'HR') {
      for (let b = 2; b >= 0; b--) if (bases[b] != null) place(bases[b], b + 1, 4);
      place(me, 0, 4);
    } else if (res.type === 'HIT' || res.type === 'E') {
      let lead = 4;
      for (let b = 2; b >= 0; b--) {
        const who = bases[b]; if (who == null) continue;
        const from = b + 1; let to = from + res.nb;
        const extra = res.type === 'E' || res.infield ? 0 : (from === 2 && res.nb === 1) ? 0.55 : (from === 1 && res.nb === 2) ? 0.42 : (from === 1 && res.nb === 1) ? 0.22 : 0;
        if (extra && Math.random() < extra + (rs(who) - 55) * 0.007 + (twoOut ? 0.2 : 0)) to++;
        to = Math.min(to, 4);
        if (to < 4 && to >= lead) to = lead - 1;
        if (to < 4) lead = to;
        place(who, from, to);
      }
      // 앞 주자가 멈춘 베이스는 넘어가지 못한다
      place(me, 0, lead < 4 && res.nb >= lead ? Math.max(1, lead - 1) : res.nb);
    } else if (res.caught) {
      outs = 1; moves.push({ who: me, from: 0, to: 0.55, out: true });
      for (let b = 0; b < 3; b++) nbz[b] = bases[b];
      if (res.sac) { nbz[2] = null; moves.push({ who: bases[2], from: 3, to: 4 }); runs++; }
    } else if (res.dp) {
      outs = 2;
      moves.push({ who: bases[0], from: 1, to: 1.85, out: true }, { who: me, from: 0, to: 0.9, out: true });
      if (outs0 === 0) {
        if (bases[2] != null) { moves.push({ who: bases[2], from: 3, to: 4 }); runs++; }
        if (bases[1] != null) { moves.push({ who: bases[1], from: 2, to: 3 }); nbz[2] = bases[1]; }
      }
    } else {
      outs = 1; moves.push({ who: me, from: 0, to: 0.9, out: true });
      if (outs0 < 2) {
        if (bases[2] != null) { moves.push({ who: bases[2], from: 3, to: 4 }); runs++; }
        if (bases[1] != null) { moves.push({ who: bases[1], from: 2, to: 3 }); nbz[2] = bases[1]; }
        if (bases[0] != null) { moves.push({ who: bases[0], from: 1, to: 2 }); nbz[1] = bases[0]; }
      } else for (let b = 0; b < 3; b++) nbz[b] = bases[b];
    }
    if (outs0 + outs >= 3) runs = res.type === 'OUT' ? 0 : runs;
    res.moves = moves; res.runs = runs; res.newBases = nbz; res.outs = outs;
    // 문구
    if (res.type === 'HR') { res.text = '홈런!'; res.sub = ['', '솔로 홈런', '2점 홈런', '3점 홈런', '만루 홈런'][runs]; }
    else if (res.type === 'E') { res.text = '실책!'; res.sub = '수비 실책으로 출루'; }
    else if (res.type === 'HIT') { res.text = ['', res.infield ? '내야 안타!' : '안타!', '2루타!', '3루타!'][res.nb]; res.sub = runs ? `${runs}점 추가` : ''; }
    else if (res.dp) { res.text = '병살타!'; res.sub = '아웃 2개'; }
    else if (res.sac) { res.text = '희생플라이'; res.sub = '3루 주자 득점'; }
    else { res.text = { ground: '땅볼 아웃', line: '직선타 아웃', fly: '뜬공 아웃', pop: '뜬공 아웃' }[res.kind]; res.sub = runs ? `${runs}점 추가` : ''; }
  }

  /* ----- 상태 반영 (연출과 분리) ----- */
  function score(n) { if (!n) return; g.R[g.half] += n; g.line[g.half][g.inn - 1] = (g.line[g.half][g.inn - 1] || 0) + n; }
  // 볼·스트라이크·파울 반영. 타석이 끝나면 'BB' 또는 'K'
  function countCall(kind) {
    g.pc[1 - g.half]++;
    if (kind === 'ball') { g.b++; if (g.b >= 4) { walk(); return 'BB'; } }
    else if (kind === 'foul') { if (g.s < 2) g.s++; }
    else { g.s++; if (g.s >= 3) { g.outs++; if (!meBat()) g.stat.k++; if (g.box) Stats.strikeout(g.box, g.half, g.idx[g.half]); return 'K'; } }
    return null;
  }
  function walk() {
    const nb = g.bases.slice(), me = g.idx[g.half];
    g.B[g.half]++;
    if (g.box) Stats.walk(g.box, g.half, me, nb[0] != null && nb[1] != null && nb[2] != null ? nb[2] : null);
    if (nb[0] != null) { if (nb[1] != null) { if (nb[2] != null) score(1); nb[2] = nb[1]; } nb[1] = nb[0]; }
    nb[0] = me; g.bases = nb;
  }
  function applyRes(res) {
    g.pc[1 - g.half]++;
    if (g.box) Stats.play(g.box, g.half, g.idx[g.half], res);
    g.bases = res.newBases; g.outs += res.outs; score(res.runs);
    if (res.type === 'HIT' || res.type === 'HR') { g.H[g.half]++; if (meBat()) { g.stat.hits++; if (res.type === 'HR') g.stat.hr++; } }
    if (res.type === 'E') g.E[1 - g.half]++;
  }
  // 타석 종료 처리 → 'over' | 'change' | 'next'
  function paDone() {
    g.b = 0; g.s = 0; g.idx[g.half] = (g.idx[g.half] + 1) % 9;
    if (cfg.practice) { g.outs = 0; g.bases = [null, null, null]; return 'next'; }
    if (g.inn >= 9 && g.half === 1 && g.R[1] > g.R[0]) return 'over';
    return g.outs >= 3 ? 'change' : 'next';
  }
  function doChange() {
    g.outs = 0; g.bases = [null, null, null];
    if (g.box) Stats.halfEnd(g.box);
    if (g.half === 0) { if (g.inn >= 9 && g.R[1] > g.R[0]) return 'over'; g.half = 1; }
    else { if (g.inn >= 9) return 'over'; g.inn++; g.half = 0; }
    g.line[g.half][g.inn - 1] = 0;
    return 'next';
  }

  // 화면 없이 한 경기를 자동 진행: 다른 팀끼리의 리그 경기에 쓴다 (점수와 기록지가 나온다). myTeam 을 주면 그 팀은 내 선수단으로 나간다 (점검용)
  function autoGame(awayId, homeId, myTeam = null) {
    const keep = [g, S, cfg];
    g = newState(awayId, homeId, myTeam); S = { hist: [] }; cfg = {};
    let guard = 0;
    while (guard++ < 3000) {
      const p = cpuPitch(), c = cpuDecide(p);
      S.hist.push(p);
      let end = null;
      if (!c.swing) end = countCall(c.inZ ? 'called' : 'ball');
      else if (!c.contact) end = countCall('swinging');
      else if (c.bb.foul) { countCall('foul'); continue; }
      else { applyRes(resolveBall(c.bb)); end = 'IP'; }
      if (!end) continue;
      S.hist = [];
      let r = paDone();
      if (r === 'change') r = doChange();
      if (r === 'over') break;
      cpuManage(true);
    }
    const out = { R: g.R.slice(), H: g.H.slice(), B: g.B.slice(), E: g.E.slice(), pc: g.pc.slice(), inn: g.inn, teams: g.teams.slice(), box: g.box, ids: Stats.idsOf(g) };
    [g, S, cfg] = keep;
    return out;
  }

  /* ================= 연출 ================= */
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  function resetFielders() {
    S.fielders = {};
    for (const pos in Field.POS_XY) S.fielders[pos] = { x: Field.POS_XY[pos][0], y: Field.POS_XY[pos][1], run: false };
  }
  function resetScene() {
    S = {
      phase: 'idle', camT: 0, camGoal: 0, pitT0: -1, pitch: null, swing: null, cpuSwing: null, ball: null, play: null,
      marks: [], hist: [], aim: { x: 0, y: 0 }, sel: 0, drag: null, fx: [], hr: 0, cheer: 0, trail: [], spark: null, fwNext: 0, lastSpeed: '', ld: 0, ldT: 0,
    };
    resetFielders();
  }
  function callout(text, cls = '') {
    const el = $('#callout'); el.textContent = text; el.className = 'callout ' + cls; void el.offsetWidth; el.classList.add('show');
  }
  // play: 타구가 나갈 때. 구장 전체 화면에서 외야수를 가리지 않게 전광판 높이에 띄운다
  function timingTag(text, cls = '', play) {
    const el = $('#timing'); el.textContent = text; el.style.top = '';
    if (play) { Field.setCam(1); el.style.top = Math.max(24, Field.proj(0, 484, 84).y) + 'px'; Field.setCam(S.camT || 0); } el.className = 'timing ' + cls; void el.offsetWidth; el.classList.add('show');
  }
  function banner(title, sub = '', ms = 1400) {
    const el = $('#banner');
    el.querySelector('b').textContent = title; el.querySelector('span').textContent = sub;
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
    clearTimeout(bannerTimer); bannerTimer = setTimeout(() => el.classList.remove('show'), ms);
  }
  const emit = (name, data) => { if (cfg.onEvent) cfg.onEvent(name, data); };
  // 중계석에 지금 상황을 알린다 (연습 때는 중계가 없다)
  function talk(name, x) {
    if (cfg.practice) return;
    const nx = (g.idx[g.half] + 1) % 9;   // 다음 타자 (대기 타석)
    Cast.event(name, Object.assign({
      inn: g.inn, half: g.half, outs: g.outs, b: g.b, s: g.s, bases: g.bases.map((v) => v != null), R: g.R.slice(), me: g.me, mine: meBat(),
      away: teamById(g.teams[0]), home: teamById(g.teams[1]), bt: batter(), pit: pitcher(), order: g.idx[g.half] + 1, pits: g.ros.map((r) => r.pitcher.name),
      pc: g.pc[1 - g.half], memo: g.cm, E: g.E.slice(), deck: batRos().batters[nx], sdeck: seasonBat(g.half, nx), tired: fat(), pen: fldRos().pen.length,
      sbat: seasonBat(g.half, g.idx[g.half]), spit: seasonPit(1 - g.half), spits: [seasonPit(0), seasonPit(1)], tpit: g.box ? Stats.pit(g.box.pit[1 - g.half]) : null, season,
    }, x));
  }
  // 선수의 시즌 기록 (오늘 경기에서 쌓은 것까지 더한 값)
  const seasonBat = (t, i) => (cfg.practice ? null : Stats.batOf(cfg.league, g.teams[t], g.ros[t].batters[i].id, g.box ? g.box.bat[t][i] : null));
  const seasonPit = (t) => (cfg.practice ? null : Stats.pitOf(cfg.league, g.teams[t], g.ros[t].pitcher.id, g.box ? g.box.pit[t] : null));
  // 중계 자막 줄은 경기장 밖 맨 아래에 있다. 연습 때와 자막을 껐을 때는 치워서 경기장을 넓게 쓴다
  function capBar() {
    const el = $('#cap'); if (!el) return;
    el.hidden = !!cfg.practice || !Cast.capOn;
    $('#scr-game').classList.toggle('capped', !el.hidden);
    if (active) resize();
  }
  const pitchInfo = (p) => ({ kmh: p.kmh, pname: p.name, fast: !!PITCH_TYPES[p.code].fast, hz: heat(batter(), p), zx: p.zx, zy: p.zy });
  const persist = () => { if (!cfg.practice && cfg.onSave) cfg.onSave(); };   // 바뀐 즉시 저장 (꺼도 이어하기)

  // 응원가: 새 타자가 들어설 때 공격 팀 응원석에서 시작한다. 한 곡이 끝나기 전에는 다시 틀지 않고, 응원가와 짧은 응원을 번갈아 한다
  function cheerSong() {
    if (cfg.practice || g.over || Sfx.songOn) return;
    const t = teamById(g.teams[g.half]);
    S.songN = (S.songN || 0) + 1;
    const info = Sfx.song(t.id, { kind: S.songN % 2 ? 'song' : 'chant', vol: meBat() ? 0.6 : 0.42 });
    if (!info) return;
    const el = $('#songChip');
    el.textContent = info.kind === 'song' ? `♪ ${t.full} 응원가 · ${info.lyric}` : `♪ ${t.nick} 응원 · 짝 짝 짝짝짝!`;
    el.style.setProperty('--c', t.c1);
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
  }

  async function nextPitch() {
    const tk = token;
    S.phase = 'idle'; S.pitch = null; S.swing = null; S.cpuSwing = null; S.ball = null; S.play = null; S.pitT0 = -1; S.trail = [];
    hud();
    persist();
    if (!meBat() && fat() > 0 && g.tiredId !== pitcher().id) {
      g.tiredId = pitcher().id;
      timingTag(g.ros[g.me].pen.length ? '투수가 지쳤어요 · 교체 버튼으로 바꿀 수 있어요' : '투수가 지쳤어요', 'bad');
    }
    talk('wait');   // 다음 공을 기다린다: 중계는 이 틈에 선수와 경기 이야기를 이어 간다
    const chat = Cast.hold || 0;   // 중계가 주고받는 이야기를 마칠 때까지 기다려 주었으면 하는 시간
    if (meBat()) {
      const hold = S.hold || 0, upTo = Math.max(S.wait || 0, chat); S.hold = 0; S.wait = 0;
      await sleep((cfg.practice ? 1200 : 900) + hold);
      if (tk !== token || S.phase !== 'idle') return;
      // 경기를 시작할 때와 공수가 바뀐 뒤, 그리고 중계가 기록을 놓고 주고받을 때에는 그 말이 끝날 때까지 공을 조금 기다린다 (실제 중계처럼)
      for (let t = 0; t < upTo && Cast.on && Cast.busy; t += 150) { await sleep(150); if (tk !== token || S.phase !== 'idle') return; }
      beginPitch(cpuPitch());
    }
  }
  function beginPitch(p) {
    const now = performance.now();
    p.tRelease = now + WINDUP * Art.RELEASE; p.dur = FLIGHT_K / p.kmh * 1000; p.tArrive = p.tRelease + p.dur;
    S.pitch = p; S.phase = 'windup'; S.pitT0 = now; S.swing = null; S.cpuSwing = null; S.trail = [];
    talk('windup');   // 투구 동작에 들어갔다: 중계는 하던 이야기를 접고 공을 본다
    if (!meBat()) {
      p.cpu = cpuDecide(p);
      if (p.cpu.swing) S.cpuSwing = { t0: p.tArrive - SWING_LEAD + (p.cpu.contact ? 0 : p.cpu.dtv) };
    }
    hud();
  }
  function userThrow() {
    if (!active || meBat() || S.phase !== 'idle') return;
    const pit = pitcher(), code = pit.pitches[S.sel] || pit.pitches[0];
    Sfx.whoosh();
    beginPitch(makePitch(pit, code, S.aim.x, S.aim.y, ctlSigma(pit, code)));
  }
  function swingPress() {
    if (!active || !meBat() || S.swing || (S.phase !== 'windup' && S.phase !== 'flight')) return;
    const now = performance.now(), p = S.pitch, dt = now + SWING_LEAD - p.tArrive;
    S.swing = { t0: now, dt, tc: now + SWING_LEAD, hit: Math.abs(dt) <= HIT_WIN && outside(p.zx, p.zy) <= 0.55 };
    Sfx.whoosh();
  }

  function update(now) {
    S.camT += clamp(S.camGoal - S.camT, -0.055, 0.055);
    const p = S.pitch;
    if (S.phase === 'windup' && now >= p.tRelease) { S.phase = 'flight'; S.ball = { kind: 'pitch' }; }
    if (S.phase === 'flight') {
      if (meBat()) {
        if (S.swing && S.swing.hit && now >= S.swing.tc) return contact(userContact(S.swing.dt, p), S.swing.dt);
        if (S.swing && !S.swing.hit && now >= p.tArrive) return pitchEnd('swinging');
        if (!S.swing && now >= p.tArrive + HIT_WIN - SWING_LEAD) return pitchEnd(outside(p.zx, p.zy) < 0.03 ? 'called' : 'ball');
      } else if (now >= p.tArrive) {
        const c = p.cpu;
        if (c.swing && c.contact) return contact(c.bb, 0);
        return pitchEnd(c.swing ? 'swinging' : c.inZ ? 'called' : 'ball');
      }
    }
    if (S.phase === 'play' && S.play) updatePlay(now);
  }

  function markPitch(kind) {
    const p = S.pitch;
    S.marks.push({ x: p.zx, y: p.zy, kind });
    S.hist.push({ code: p.code, zx: p.zx, zy: p.zy });
    S.lastSpeed = `${Math.round(p.kmh)}km/h ${p.name}`;
  }
  // 타격 없이 끝난 공
  async function pitchEnd(kind) {
    const tk = token, p = S.pitch, mine = meBat();
    S.phase = 'call'; markPitch(kind);
    if (kind !== 'swinging') Sfx.pop();
    if (mine && S.swing) timingTag(outside(p.zx, p.zy) > 0.55 ? '공이 너무 멀어요' : S.swing.dt < 0 ? '너무 빨랐어요' : '너무 늦었어요', 'bad');
    else if (!mine && !cfg.practice && kind !== 'ball' && heat(batter(), p) < 0) timingTag('콜드존 공략!', 'good');
    const info = pitchInfo(p), r0 = g.R[g.half];
    const end = countCall(kind);
    if (end) { g.pend = true; if (end === 'BB') g.hreach = 1; }   // 타석이 끝났다는 표시 (중간에 꺼도 이어서 마무리)
    persist();
    callout(kind === 'ball' ? '볼' : kind === 'called' ? '스트라이크!' : '헛스윙!', kind === 'ball' ? 'ball' : 'strike');
    Sfx.call(); hud();
    emit('pitch', { kind, mine });
    talk('pitch', Object.assign(info, { kind, end, scored: g.R[g.half] - r0 }));
    await sleep(950); if (tk !== token) return;
    if (end === 'BB') { callout('볼넷', 'ball'); if (mine) Sfx.cheer(0); hud(); await sleep(950); if (tk !== token) return; return endPA(); }
    if (end === 'K') { callout('삼진 아웃!', 'out'); Sfx.out(); if (mine) Sfx.groan(); else Sfx.cheer(g.outs >= 3 ? 2 : 1); hud(); await sleep(1050); if (tk !== token) return; return endPA(); }
    nextPitch();
  }
  // 방망이에 맞았다
  async function contact(bb, dt) {
    const tk = token, p = S.pitch, mine = meBat(), now = performance.now();
    const u = clamp((now - p.tRelease) / p.dur, 0, 1), at = pitchPos(p, u);
    S.phase = 'play'; markPitch(bb.foul ? 'foul' : 'inplay');
    S.spark = { t0: now, pos: at };
    Sfx.crack(bb.q);
    if (mine) timingTag((bb.hz > 0 ? '핫존! ' : bb.hz < 0 ? '콜드존 · ' : '') + (Math.abs(dt) <= 30 ? '완벽한 타이밍!' : dt < 0 ? '조금 빨랐어요' : '조금 늦었어요'), Math.abs(dt) <= 30 ? 'good' : '', !bb.foul);
    else if (bb.hz && !cfg.practice) timingTag(bb.hz > 0 ? '핫존으로 들어간 공' : '콜드존으로 들어간 공', bb.hz > 0 ? 'bad' : 'good', !bb.foul);
    if (bb.foul) {
      const sx = bb.spray < 0 ? -1 : 1;
      S.ball = { kind: 'free', t0: now, from: at, vel: [sx * rnd(40, 90), rnd(-30, 30), rnd(25, 60)] };
      countCall('foul'); persist(); callout('파울', 'foul'); hud();
      emit('pitch', { kind: 'foul', mine });
      talk('pitch', Object.assign(pitchInfo(p), { kind: 'foul', end: null, scored: 0, side: sx }));
      await sleep(900); if (tk !== token) return;
      return nextPitch();
    }
    const res = resolveBall(bb);
    res.far = res.type === 'HR' || (res.kind !== 'ground' && Math.hypot(res.land[0], res.land[1]) > 250);
    talk('contact', { res, far: res.far });   // 결과를 반영하기 전: 아직 타석에 있는 타자 이름으로 말한다
    applyRes(res); g.pend = true;   // 결과는 바로 반영하고, 화면에는 연출이 끝난 뒤 보여 준다
    if (res.type !== 'OUT') g.hreach = 1;
    persist();
    emit('pitch', { kind: 'inplay', mine, res });
    // 멀리 뻗는 타구에는 관중이 먼저 술렁인다
    if (mine && res.far) { Sfx.rise(); S.cheer = 0.5; }
    S.play = buildPlay(res, now, at); S.camGoal = 1;
    S.ball = { kind: 'play' };
  }

  // 타구 연출 대본
  function buildPlay(res, now, at) {
    const A = 1.45, P = { t0: now, res, segs: [], fm: [], rm: [], acts: [], holds: [], end: 0, done: false, hrAt: -1 };
    const seg = (t0, t1, a, b, arc = 0, bounce = 0) => P.segs.push({ t0, t1, a, b, arc, bounce });
    const fmove = (pos, to, t0, t1) => { const f = S.fielders[pos]; if (f) P.fm.push({ pos, from: [f.x, f.y], to, t0, t1 }); };
    const last = () => P.segs[P.segs.length - 1];
    // 잡기: 마지막 공 구간이 이 수비수의 글러브에서 끝나고, 던질 때까지 공은 글러브 속에 있다. low: 땅에서 줍는다
    const take = (pos, t, low) => { const sg = last(); sg.to = pos; P.acts.push({ pos, kind: low ? 'scoop' : 'catch', t, dir: [sg.a[0] - sg.b[0], sg.a[1] - sg.b[1]] }); P.holds.push({ pos, t0: t, t1: Infinity }); };
    // 던지기: 잡은 뒤에야 던지는 동작을 시작하고, 공은 던지는 손에서 떠난다
    const toss = (t0, t1, a, b, arc) => { const h = P.holds[P.holds.length - 1]; h.t1 = t0; seg(t0, t1, a, b, arc); last().from = h.pos; P.acts.push({ pos: h.pos, kind: 'throw', t: t0, pre: clamp(t0 - h.t0 - 0.06, 0.1, 0.45), dir: [b[0] - a[0], b[1] - a[1]] }); };
    const base2 = (res.bb.spray < 0 && res.fielder !== '2루수') || res.fielder === '유격수' ? '2루수' : '유격수';      // 2루를 맡는 수비수 (공을 잡은 수비수가 아닌 쪽)
    const start = [at[0], 1, at[2]], L = res.land, B1 = [63.64, 63.64], B2 = [0, 127.28];
    if (res.kind !== 'ground') {
      const T = clamp(res.hang / A, 0.7, 3.3);
      if (res.type === 'HR') {
        seg(0, T, start, [L[0], L[1], 26], res.hmax); P.hrAt = T * 0.82; P.end = T + 0.3;
        fmove(res.bb.spray < -15 ? '좌익수' : res.bb.spray > 15 ? '우익수' : '중견수', [L[0] * 0.86, L[1] * 0.86], 0.15, T);
      } else if (res.caught) {
        seg(0, T, start, [L[0], L[1], 4.5], res.hmax); fmove(res.fielder, L, 0.12, T * 0.96); take(res.fielder, T); P.end = T + 0.35;
        if (res.sac) { toss(T + 0.5, T + 1.45, [L[0], L[1], 5], [0, 4, 3], 16); take('포수', T + 1.45); P.end = T + 1.6; }
      } else {
        seg(0, T, start, [L[0], L[1], 0.3], res.hmax);
        const wall = Field.bound(res.bb.spray) - 6, r0 = Math.hypot(L[0], L[1]), r1 = Math.min(r0 + 32, wall), k = r1 / Math.max(r0, 1);
        const roll = [L[0] * k, L[1] * k];
        seg(T, T + 0.7, [L[0], L[1], 0.3], [roll[0], roll[1], 0.3], 3.5);
        const f = S.fielders[res.fielder];
        fmove(res.fielder, [lerp(f.x, L[0], 0.6), lerp(f.y, L[1], 0.6)], 0.12, T);
        P.fm.push({ pos: res.fielder, from: [lerp(f.x, L[0], 0.6), lerp(f.y, L[1], 0.6)], to: roll, t0: T, t1: T + 0.7 });
        take(res.fielder, T + 0.72, true);
        toss(T + 1.25, T + 2.15, [roll[0], roll[1], 5], [B2[0], B2[1], 4], 14);
        fmove(base2, B2, 0.3, T + 0.9); take(base2, T + 2.15);
        P.end = T + 2.25;
      }
    } else if (res.fielded) {
      const rF = Math.hypot(L[0], L[1]), T1 = clamp(rF / (res.bb.ev * 1.467 * 0.62), 0.45, 1.5);
      seg(0, T1, start, [L[0], L[1], 1], 0, 1);
      fmove(res.fielder, L, 0.08, T1 * 0.9); take(res.fielder, T1, true);
      const late = res.type === 'HIT' || res.type === 'E';
      if (res.dp) {
        const cover = res.fielder === '유격수' || res.fielder === '3루수' ? '2루수' : '유격수';
        fmove(cover, B2, 0.1, T1 + 0.5); if (res.fielder !== '1루수') fmove('1루수', B1, 0.1, T1);
        else P.fm.push({ pos: '1루수', from: L, to: B1, t0: T1 + 0.5, t1: T1 + 1.5 });
        toss(T1 + 0.38, T1 + 0.86, [L[0], L[1], 4], [B2[0], B2[1], 4], 4); take(cover, T1 + 0.86);
        toss(T1 + 1.14, T1 + 1.74, [B2[0], B2[1], 4.5], [B1[0], B1[1], 4], 5); take('1루수', T1 + 1.74);
        P.end = T1 + 1.9;
      } else if (res.fielder === '1루수') {
        P.fm.push({ pos: '1루수', from: L, to: B1, t0: T1 + 0.18, t1: T1 + 0.82 }); P.end = T1 + 0.97;      // 공을 글러브에 넣은 채 1루로 뛴다
      } else {
        fmove('1루수', B1, 0.1, T1);
        const tt = T1 + (late ? 0.66 : 0.42);
        toss(tt, tt + 0.7, [L[0], L[1], 4.5], res.type === 'E' ? [B1[0] + 9, B1[1] - 6, 9] : [B1[0], B1[1], 4], 5);
        if (res.type !== 'E') take('1루수', tt + 0.7);
        P.end = tt + 0.85;
      }
    } else {
      const T1 = 1.45;
      seg(0, T1, start, [L[0], L[1], 0.4], 0, 1);
      fmove(res.fielder, L, 0.3, T1 - 0.02); take(res.fielder, T1, true);
      toss(T1 + 0.55, T1 + 1.4, [L[0], L[1], 5], [B2[0], B2[1], 4], 12);
      fmove(base2, B2, 0.3, T1 + 0.9); take(base2, T1 + 1.4);
      P.end = T1 + 1.55;
    }
    // 주자
    const span = Math.max(1, ...res.moves.map((m) => m.to - m.from));
    if (res.type === 'HR') P.end = Math.max(P.end, 0.2 + 4 * 0.78);
    const per = res.type === 'HR' ? 0.78 : clamp((P.end - 0.25) / span, 0.5, 1.5);
    res.moves.forEach((m) => {
      const lateOut = m.out && (res.type === 'OUT' && !res.caught);
      P.rm.push({ who: m.who, from: m.from, to: m.to, t0: 0.12, t1: 0.12 + (m.to - m.from) * (lateOut ? (P.end - 0.2) / (m.to - m.from) : per), out: !!m.out });
    });
    P.end = Math.max(P.end, ...P.rm.filter((r) => !r.out).map((r) => r.t1 + 0.1)) + 0.2;
    return P;
  }
  function updatePlay(now) {
    const P = S.play, te = (now - P.t0) / 1000;
    P.fm.forEach((m) => {
      const f = S.fielders[m.pos];
      if (te < m.t0) return;
      const u = smooth(clamp((te - m.t0) / (m.t1 - m.t0), 0, 1));
      f.x = lerp(m.from[0], m.to[0], u); f.y = lerp(m.from[1], m.to[1], u); f.run = u < 1;
    });
    if (P.hrAt >= 0 && te >= P.hrAt && !P.hrShown) {   // 한 타구에 한 번만 (연출이 끝나며 S.hr 을 지운 뒤에 다시 터지지 않게)
      P.hrShown = true; S.hr = now; S.cheer = 1; $('#hrText').classList.add('show'); talk('hr');
      if (meBat()) { Sfx.cheer(3); Sfx.fanfare(); } else { Sfx.groan(true); Sfx.cheer(1); }   // 상대 홈런이면 탄식, 원정 응원석만 환호
    }
    if (!P.done && te >= P.end) { P.done = true; finishPlay(P.res); }
  }
  // 지금 공을 들고 있는 수비수 (없으면 null)
  const holder = (te) => (S.play && S.play.holds.find((h) => te >= h.t0 && te < h.t1)) || null;
  // 수비수의 글러브 · 손이 있는 자리. 3D 는 지난 장면에서 그린 손의 자리를 그대로 쓰고, 2D 는 그림의 손 높이로 셈한다.
  // (선수는 멀리서도 보이게 실제보다 크게 그려서, 실제 높이의 공은 발치에 놓인다)
  function handAt(pos, part, low) {
    const q = S.pts && S.pts[pos]; if (q) return q[part];
    const f = S.fielders[pos], p0 = Field.proj(f.x, f.y, 0), m = Math.max(p0.k * 6.1, minChar() * Field.cam.t) / 100 / p0.k, h = (low ? 9 : 22) * m, tl = Field.cam.tilt;
    return [f.x + (part === 'glove' ? 21 : -21) * (low ? 0.3 : 1) * m, f.y + Math.sin(tl) * h, Math.cos(tl) * h];
  }
  function playBallPos(now) {
    const P = S.play, te = (now - P.t0) / 1000;
    let cur = P.segs[0];
    for (const s of P.segs) if (te >= s.t0) cur = s;
    const u = clamp((te - cur.t0) / (cur.t1 - cur.t0), 0, 1), a = cur.a, b = cur.b;
    let z = lerp(a[2], b[2], u) + cur.arc * 4 * u * (1 - u);
    if (cur.bounce) z += Math.abs(Math.sin(u * Math.PI * 4)) * 2.2 * (1 - u);
    const uu = cur.arc > 20 ? 1 - Math.pow(1 - u, 1.25) : u, out = [lerp(a[0], b[0], uu), lerp(a[1], b[1], uu), z, P.res.type === 'HR' && te > cur.t1];
    // 던진 손에서 떠나 받는 글러브로 들어가게 양 끝을 맞춘다
    if (cur.from) { if (!cur.rel) cur.rel = handAt(cur.from, 'hand').slice(); for (let i = 0; i < 3; i++) out[i] += (cur.rel[i] - a[i]) * (1 - uu); }
    if (cur.to) { const low = b[2] < 2, g1 = handAt(cur.to, 'glove', low), w = cur.from ? uu : smooth(clamp((u - 0.6) / 0.4, 0, 1)); for (let i = 0; i < 3; i++) out[i] += (g1[i] - b[i]) * w; }
    return out;
  }
  async function finishPlay(res) {
    const tk = token, mine = meBat();
    hud();
    const good = res.type === 'HIT' || res.type === 'HR' || (res.type === 'E');
    talk('result', { res, far: res.far });
    if (res.type === 'HR') banner(res.text, res.sub, 2600);
    else {
      banner(res.text, res.sub, 1500);
      if (good === mine) {   // 우리 팀에 좋은 결과: 안타·득점이면 크게, 수비 아웃이면 박수
        const lv = good ? (res.runs > 0 || res.nb >= 2 ? 2 : 1) : (res.dp || g.outs >= 3 ? 1 : 0);
        Sfx.cheer(lv); S.cheer = lv ? 0.7 : 0.3;
      } else {
        if (res.type === 'OUT') Sfx.out();
        if (mine && res.runs > 0) Sfx.cheer(1);   // 아웃이지만 점수는 났다 (희생플라이)
        else Sfx.groan(!mine && res.runs > 0);
      }
    }
    await sleep(res.type === 'HR' ? 2700 : 1450); if (tk !== token) return;
    $('#hrText').classList.remove('show');
    S.camGoal = 0; S.hr = 0; S.cheer = 0;
    await sleep(380); if (tk !== token) return;
    S.play = null; S.ball = null; resetFielders();
    endPA();
  }
  // 선수 교체를 알린다 (전광판 아래 띠와 중계)
  const SUB_NAME = { pit: '투수 교체', ph: '대타', pr: '대주자', def: '선수 교체' };
  function showSub(x, lead) {
    const tm = teamById(g.teams[x.t]);
    banner(x.kind === 'pit' && x.closer ? '마무리 투수' : SUB_NAME[x.kind], `${tm.nick} · ${x.out.name} → ${x.in.name}`, 2000);
    talk('sub', { lead: !!lead, sub: { kind: x.kind, t: x.t, team: tm, out: x.out.name, in: x.in.name, mine: x.t === g.me, pc: x.pc || 0, slot: x.slot == null ? -1 : x.slot, closer: x.kind === 'pit' && !!x.closer } });
    S.wait = Math.max(S.wait || 0, 6500);
  }
  async function endPA() {
    const tk = token;
    S.marks = []; S.hist = [];
    g.hp = (g.hp || 0) + 1;   // 이번 공격에 나온 타자 수 (삼자범퇴를 알아보려고 센다)
    const was = { team: teamById(g.teams[g.half]), pit: pitcher().name, pc: g.pc[1 - g.half], runs: g.line[g.half][g.inn - 1] || 0, three: g.hp === 3 && !g.hreach, lob: g.bases.filter((v) => v != null).length, left: g.bases.map((v) => v != null) };
    let r = paDone(), changed = false;
    if (r === 'change') { r = doChange(); changed = r !== 'over'; g.hp = 0; g.hreach = 0; }
    g.pend = false;
    if (r === 'over') g.over = true;
    persist();
    if (r === 'over') return finish();
    if (changed) {
      Sfx.songStop(0.8); S.songN = 0;
      hud();
      banner('공수교대', `${halfName()} · ${teamById(g.teams[g.half]).full} 공격`, 1700);
      talk('change', { prevTeam: was.team, prevPit: was.pit, prevPc: was.pc, halfRuns: was.runs, three: was.three, lob: was.lob, left: was.left });
      S.wait = 7000;
      await sleep(1800); if (tk !== token) return;
    }
    // 상대 팀 감독이 선수를 바꿀 수 있다
    let ph = false;
    for (const x of cpuManage(false)) {
      ph = ph || x.kind === 'ph';
      persist(); hud(); showSub(x, changed);
      await sleep(2000); if (tk !== token) return;
    }
    talk('batter', { lead: changed, subbed: ph && !changed });
    cheerSong();
    nextPitch();
  }
  async function finish() {
    const tk = token;
    g.over = true; S.phase = 'over'; hud(); Sfx.songStop(1);
    banner('경기 종료', `${teamById(g.teams[0]).city} ${g.R[0]} : ${g.R[1]} ${teamById(g.teams[1]).city}`, 2200);
    talk('end');
    const diff = g.R[g.me] - g.R[1 - g.me];
    if (diff > 0) { Sfx.cheer(3); S.cheer = 1; } else if (diff < 0) Sfx.groan(true); else Sfx.cheer(0);
    await sleep(2300); if (tk !== token) return;
    const done = cfg.onEnd; stop(true);   // 끝인사는 결과 화면으로 넘어가서도 마저 한다
    if (done) done(g);
  }

  /* ================= 화면 ================= */
  function hud() {
    if (!g || !active) return;
    const sb = $('#sb');
    let h = '<div class="sb-wrap"><table class="sb-line"><thead><tr><th class="sb-tm">TEAM</th>';
    for (let i = 1; i <= 9; i++) h += `<th>${i}</th>`;
    h += '<th class="tot">R</th><th class="tot">H</th><th class="tot">E</th><th class="tot">B</th></tr></thead><tbody>';
    for (let sd = 0; sd < 2; sd++) {
      const t = teamById(g.teams[sd]);
      h += `<tr class="${sd === g.half && !g.over ? 'atbat' : ''}"><td class="sb-tm"><i style="background:${t.c1}"></i>${esc(t.city)}</td>`;
      for (let i = 0; i < 9; i++) {
        const v = g.line[sd][i], cur = i === g.inn - 1 && sd === g.half && !g.over;
        h += `<td class="${cur ? 'cur' : ''}">${v == null ? (g.over && sd === 1 && i === 8 ? 'X' : '') : v}</td>`;
      }
      h += `<td class="tot r">${g.R[sd]}</td><td class="tot">${g.H[sd]}</td><td class="tot">${g.E[sd]}</td><td class="tot">${g.B[sd]}</td></tr>`;
    }
    h += '</tbody></table>';
    const lamps = (n, on, cls) => Array.from({ length: n }, (_, i) => `<i class="${i < on ? 'on ' + cls : ''}"></i>`).join('');
    const bs = g.bases;
    h += `<div class="sb-side"><div class="sb-inn">${cfg.practice ? '연습' : halfName()}<em>${g.half ? '▼' : '▲'}</em></div>
      <div class="sb-bso"><div><b>B</b>${lamps(3, g.b, 'b')}</div><div><b>S</b>${lamps(2, g.s, 's')}</div><div><b>O</b>${lamps(2, g.outs, 'o')}</div></div>
      <svg class="sb-dia" viewBox="0 0 60 48" aria-label="주자 상황"><g transform="translate(30 26)">
        <rect class="${bs[1] != null ? 'on' : ''}" x="-7" y="-25" width="14" height="14" transform="rotate(45 0 -18)"/>
        <rect class="${bs[2] != null ? 'on' : ''}" x="-25" y="-7" width="14" height="14" transform="rotate(45 -18 0)"/>
        <rect class="${bs[0] != null ? 'on' : ''}" x="11" y="-7" width="14" height="14" transform="rotate(45 18 0)"/>
      </g></svg></div></div>`;
    const bt = batter(), pit = pitcher(), mine = meBat();
    const sp = seasonPit(1 - g.half), sbt = seasonBat(g.half, g.idx[g.half]), tired = fat() >= 0.5 ? ' t2' : fat() > 0 ? ' t1' : '';
    // 교체 버튼: 내 투수가 지쳤고 바꿀 투수가 있으면 눈에 띄게 한다
    const subBtn = $('#gSub');
    if (subBtn) subBtn.classList.toggle('hot', !cfg.practice && !mine && fat() > 0 && g.ros[g.me].pen.length > 0);
    if (sp && sbt) {
      // 맞대결 줄: 투수와 타자 둘 다, 첫 줄에 능력치를 적고 둘째 줄에 이번 시즌 기록(오늘 경기까지 더한 값)을 적는다
      const row = g.box ? g.box.bat[g.half][g.idx[g.half]] : null, today = row && row[1] ? `오늘 ${row[2]}타수 ${row[3]}안타` : '오늘 첫 타석';
      h += `<div class="sb-foot mu">
        <div class="mu-p"><p><em>투수</em><b>${esc(pit.name)}</b><span>구속 ${pit.s[0]} · 제구 ${pit.s[1]} · 변화 ${pit.s[2]}</span></p>
          <p>방어율 <b>${Stats.f2(sp.era)}</b> · ${sp.w}승 ${sp.l}패 · 탈삼진 ${sp.so} · 투구수 <span class="pc${tired}">${g.pc[1 - g.half]}${fat() > 0 ? ' 지침' : ''}</span></p></div>
        <span class="sb-spd">${esc(S.lastSpeed || '')}</span>
        <div class="mu-b"><p><em>${g.idx[g.half] + 1}번 타자</em><b>${esc(bt.name)}</b><span>파워 ${bt.s[0]} · 수비 ${bt.s[1]} · 주력 ${bt.s[2]}</span></p>
          <p>타율 <b>${Stats.f3(sbt.avg)}</b> · 홈런 ${sbt.hr} · 타점 ${sbt.rbi} · ${today}</p></div></div>`;
    } else {
      // 연습: 기록이 없다. 내 선수의 능력치만 보통은 경기장 왼쪽 위에 띄우고, 가로로 눕힌 휴대폰에서 자막 줄을 켰을 때는 이 줄에 적는다 (좁아진 경기장에서 타자의 헬멧에 닿지 않게)
      const vsP = mine ? '' : `<span class="sb-vs"> · 구속 ${pit.s[0]} · 제구 ${pit.s[1]} · 변화 ${pit.s[2]}</span>`, vsB = mine ? `<span class="sb-vs"> · 파워 ${bt.s[0]} · 주력 ${bt.s[2]}</span>` : '';
      h += `<div class="sb-foot"><span>투수 <b>${esc(pit.name)}</b>${vsP} · 투구수 ${g.pc[1 - g.half]}</span><span class="sb-spd">${esc(S.lastSpeed || '')}</span><span>${g.idx[g.half] + 1}번 타자 <b>${esc(bt.name)}</b>${vsB}</span></div>`;
    }
    sb.innerHTML = h;
    // 조작 버튼
    const act = $('#actBtn'), list = $('#pitchList');
    act.textContent = mine ? '스윙' : '던지기';
    act.classList.toggle('throw', !mine);
    act.disabled = g.over || (!mine && S.phase !== 'idle');
    list.hidden = mine || g.over;
    if (!mine) {
      list.innerHTML = pit.pitches.map((c, i) => {
        const T = PITCH_TYPES[c];
        return `<button type="button" class="pt${i === S.sel ? ' on' : ''}" data-i="${i}" style="--pc:${T.col}"><i></i>${esc(T.name)}<kbd>${i + 1}</kbd></button>`;
      }).join('');
    }
    const info = $('#vsInfo');
    info.hidden = !!(sp && sbt);   // 경기에서는 맞대결 줄에 둘 다 적혀 있으니 경기장 위에는 띄우지 않는다 (연습 때만)
    $('#scr-game').classList.toggle('mu-on', !!(sp && sbt));
    info.innerHTML = mine
      ? `<b>${esc(bt.name)}</b> 파워 ${bt.s[0]} · 주력 ${bt.s[2]}`
      : `<b>${esc(pit.name)}</b> 구속 ${pit.s[0]} · 제구 ${pit.s[1]} · 변화 ${pit.s[2]}`;
    measure();
  }

  // 조작 버튼이 화면 아래쪽에서 차지하는 높이. 세로 화면에서는 이만큼을 비우고 그 위에 타석을 잡아, 버튼이 타자를 가리지 않게 한다.
  // 공격·수비가 바뀔 때 화면이 출렁이지 않게, 한 번 잰 값보다 작아지지는 않는다 (화면 크기가 바뀌면 다시 잰다)
  function measure() {
    if (!cv) return;
    const box = cv.parentElement.getBoundingClientRect(); let top = box.bottom;
    sideL = sideR = 0;   // 가로 화면: 버튼이 왼쪽·오른쪽 가장자리에서 차지하는 폭 (타자를 그만큼 안쪽에 세운다)
    for (const id of ['#actBtn', '#pitchList']) {
      const el = $(id); if (el.hidden) continue;
      const r = el.getBoundingClientRect(); if (!r.height) continue;
      top = Math.min(top, r.top);
      if (id === '#actBtn') sideR = Math.round(box.right - r.left) + 10; else sideL = Math.round(r.right - box.left) + 10;
    }
    pad = Math.max(pad, Math.round(box.bottom - top) + 14);   // 발밑 그림자까지 버튼 위로
    // 연습 안내 상자가 경기장 위쪽을 덮고 있으면 그 높이 (가로 휴대폰에서는 전광판 자리에 떠 있어 해당 없음)
    const coach = $('#coach'), c = coach && !coach.hidden ? coach.getBoundingClientRect() : null;
    padTop = c && c.height && c.top >= box.top - 1 ? Math.round(c.bottom - box.top) + 6 : 0;
  }
  function resize() {
    if (!cv) return;
    const r = cv.parentElement.getBoundingClientRect();
    const w = Math.max(200, r.width), h = Math.max(200, r.height), d = Math.min(2, window.devicePixelRatio || 1);
    if (w !== W || h !== H || d !== dpr || cv.width !== Math.round(w * d)) {
      W = w; H = h; dpr = d; pad = 0;
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    }
    measure();
  }
  const minChar = () => 34 * clamp(W / 800, 0.62, 1.15);
  // 3D 화면: 구장과 선수와 공은 아래에 깔린 WebGL 캔버스(#cv3)에 그리고, 이 캔버스(#cv)에는 존·표시·불꽃만 그린다
  let R3 = null, r3tried = false, cv3 = null, q3 = null;
  function use3d() {
    if (!G3.on()) return null;
    if (!r3tried) {
      r3tried = true; cv3 = document.createElement('canvas'); cv3.id = 'cv3'; cv3.setAttribute('aria-hidden', 'true');
      cv.parentNode.insertBefore(cv3, cv); R3 = G3.create(cv3); if (!R3) { cv3.remove(); cv3 = null; }
    }
    return R3 && !R3.isLost() ? R3 : null;
  }
  function drawChar(e) {
    const p = Field.proj(e.x, e.y, e.z || 0);
    if (p.d < 3) return;
    const sc = Math.max(p.k * 6.1, minChar() * Field.cam.t) / 100 * (e.boost || 1);
    if (q3) { q3.chars.push(Object.assign({}, e, { z: e.z || 0, sc, k: p.k, outline: clamp(1.5 / sc, 1.3, 4) * 0.62 })); return; }
    ctx.save(); ctx.translate(p.x, p.y); ctx.scale(e.mir ? -sc : sc, sc);
    if (e.alpha != null) ctx.globalAlpha = e.alpha;
    (e.fig ? Art.figure : Art.chibi)(ctx, Object.assign({ lw: clamp(1.5 / sc, 1.3, 4) }, e));
    ctx.restore();
    if (e.held) { const h = e.pose[(e.held === 'glove') === (e.glove === 'R') ? 'hR' : 'hL'], r = Math.max(2.8, 3.7 * sc); Art.drawBall(ctx, p.x + h[0] * sc, p.y + (h[1] - 1) * sc, r, Math.max(0.6, r * 0.12)); }      // 손 · 글러브에 든 공
  }
  function drawZone(alpha) {
    const a = Field.zoneToScreen(-1, 1), b = Field.zoneToScreen(1, -1), w = b.x - a.x, h = b.y - a.y;
    ctx.save(); ctx.globalAlpha = alpha;
    ctx.fillStyle = 'rgba(255,255,255,.07)'; ctx.fillRect(a.x, a.y, w, h);
    // 지금 타자의 핫존(빨강)·콜드존(파랑)
    if (!g.over) {
      zonesOf(batter()).forEach((v, i) => {
        if (!v) return;
        // 잔디 위에서도 흙 위에서도 빨강·파랑으로 읽히게 짙게 칠한다
        ctx.fillStyle = v > 0 ? 'rgba(255,62,46,.8)' : 'rgba(40,118,255,.8)';
        ctx.fillRect(a.x + w * (i % 3) / 3, a.y + h * Math.floor(i / 3) / 3, w / 3, h / 3);
      });
      // 색 풀이는 존 바로 아래에 두 줄로 좁게 (양옆에 서는 타자를 건드리지 않게)
      const fs = clamp(w * 0.12, 10, 13), lx = a.x + w / 2, ly = b.y + fs * 0.95;
      ctx.font = `${fs}px Jua, 'Apple SD Gothic Neo', sans-serif`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      [['핫존', '#ff6a55'], ['콜드존', '#4f95ff']].forEach(([t, col], i) => {
        const tw = ctx.measureText(t).width, x0 = lx - (tw + fs * 1.1) / 2, y0 = ly + i * fs * 1.25;
        ctx.fillStyle = col; ctx.fillRect(x0, y0 - fs * 0.36, fs * 0.72, fs * 0.72);
        ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(8,12,28,.75)'; ctx.strokeText(t, x0 + fs * 1.1, y0 + 0.5);
        ctx.fillStyle = '#fff'; ctx.fillText(t, x0 + fs * 1.1, y0 + 0.5);
      });
    }
    ctx.strokeStyle = 'rgba(255,255,255,.28)'; ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 1; i < 3; i++) { ctx.moveTo(a.x + w * i / 3, a.y); ctx.lineTo(a.x + w * i / 3, b.y); ctx.moveTo(a.x, a.y + h * i / 3); ctx.lineTo(b.x, a.y + h * i / 3); }
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.92)'; ctx.lineWidth = 2.5; ctx.strokeRect(a.x, a.y, w, h);
    // 지난 공 자리
    const colr = { ball: '#51cf66', called: '#ff6b6b', swinging: '#ff6b6b', foul: '#ffd43b', inplay: '#4dabf7' };
    S.marks.forEach((m, i) => {
      const q = Field.zoneToScreen(m.x, m.y), r = Math.max(5, w * 0.075);
      ctx.globalAlpha = alpha * (i === S.marks.length - 1 ? 1 : 0.55);
      ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, 6.3); ctx.fillStyle = colr[m.kind]; ctx.fill();
      ctx.lineWidth = 1.5; ctx.strokeStyle = '#fff'; ctx.stroke();
      ctx.fillStyle = '#10152b'; ctx.font = `900 ${Math.round(r * 1.25)}px Arial`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(i + 1), q.x, q.y + 0.5);
    });
    // 던질 곳
    if (!meBat() && (S.phase === 'idle' || S.phase === 'windup') && !g.over) {
      const pit = pitcher(), T = PITCH_TYPES[pit.pitches[S.sel] || pit.pitches[0]], mv = (0.7 + 0.6 * pit.s[2] / 100) * (1 - 0.15 * fat()), hs = handSign(pit);
      const t = Field.zoneToScreen(S.aim.x, S.aim.y), f = Field.zoneToScreen(S.aim.x - T.bx * hs * mv, S.aim.y - T.by * mv), r = Math.max(9, w * 0.13);
      ctx.globalAlpha = alpha * (S.phase === 'idle' ? 1 : 0.45);
      ctx.setLineDash([4, 4]); ctx.strokeStyle = T.col; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(f.x, f.y); ctx.quadraticCurveTo(f.x, f.y, t.x, t.y); ctx.stroke(); ctx.setLineDash([]);
      ctx.beginPath(); ctx.arc(f.x, f.y, 3.5, 0, 6.3); ctx.fillStyle = T.col; ctx.fill();
      ctx.beginPath(); ctx.arc(t.x, t.y, r, 0, 6.3); ctx.lineWidth = 3.5; ctx.strokeStyle = '#10152b'; ctx.stroke();
      ctx.lineWidth = 2; ctx.strokeStyle = T.col; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(t.x - r * 1.5, t.y); ctx.lineTo(t.x - r * 0.45, t.y); ctx.moveTo(t.x + r * 0.45, t.y); ctx.lineTo(t.x + r * 1.5, t.y);
      ctx.moveTo(t.x, t.y - r * 1.5); ctx.lineTo(t.x, t.y - r * 0.45); ctx.moveTo(t.x, t.y + r * 0.45); ctx.lineTo(t.x, t.y + r * 1.5);
      ctx.strokeStyle = '#fff'; ctx.stroke();
    }
    ctx.restore();
  }
  function swingProg(sw, now) {
    if (!sw) return 0;
    const t = now - sw.t0;
    if (t <= 0) return 0;
    return t < SWING_LEAD ? 0.6 * t / SWING_LEAD : 0.6 + 0.4 * Math.min(1, (t - SWING_LEAD) / BAT_FOLLOW);
  }
  // 타자의 준비 동작: 0 서 있음 → 1 앞발 들기(투수가 내딛을 때) → 2 내딛고 기다림(공이 날아올 때)
  function batLoad(now) {
    const p = S.pitch, sw = meBat() ? S.swing : S.cpuSwing;
    if (!p) return 0;
    if (sw && now >= sw.t0) return 2;
    if (S.phase === 'windup') return clamp(((now - S.pitT0) / WINDUP - 0.46) / (Art.RELEASE - 0.46), 0, 1);
    if (S.phase === 'flight') return 1 + clamp((now - p.tRelease) / (p.dur * 0.6), 0, 1);
    return 0;
  }
  // 타석의 타자: 포수 뒤에서 보므로 몸의 옆면이 보인다 (우타자는 왼쪽에 서서 오른쪽을 본다)
  function drawBatter(alpha, now) {
    const bt = batter(), side = handSign(bt), k = Field.proj(0, 0.2, 0).k;
    // 타자 그림은 가운데에서 앞(얼굴)으로 34칸, 뒤(어깨 위로 눕힌 방망이 끝)로 25칸쯤 된다. 얼굴이 존을 가리지 않으면서 화면에 다 들어오게 크기와 자리를 잡는다
    const vis = W / 2 / k, u = clamp((vis - 1) / 59, 0.042, 0.056), sc = k * u;
    // 버튼이 있는 쪽에 설 때는 다리가 버튼에 가리지 않게 그 폭만큼 안쪽으로 (우타자는 왼쪽, 좌타자는 오른쪽에 선다)
    const res = (side > 0 ? sideL : sideR) / k;
    const bx = clamp(Math.min(vis - 25 * u - 0.05, vis - res - 18 * u), 0.95 + 34 * u, 3.3);
    const p = Field.proj(-side * bx, 0.2, 0), pc = S.pitch;
    const dt = Math.min(0.05, Math.max(0, (now - (S.ldT || now)) / 1000)); S.ldT = now;
    S.ld += clamp(batLoad(now) - S.ld, -dt * 5, dt * 9);
    const o = Art.batSide({ ld: S.ld, sw: swingProg(meBat() ? S.swing : S.cpuSwing, now), cy: pc ? -Field.zoneWorld(pc.zx, pc.zy)[2] / u : null, time: now / 1000 });
    ctx.save(); ctx.globalAlpha = alpha; ctx.translate(p.x, p.y); ctx.scale(side < 0 ? -sc : sc, sc);
    if (q3) {
      q3.chars.push(Object.assign(o, { x: -side * bx, y: 0.2, z: 0, sc, k: p.k, fig: true, alpha, look: lookOf(bt), team: teamById(g.teams[g.half]), num: bt.no, name: bt.name, mir: side < 0, outline: clamp(3.2 / sc, 0.9, 2) * 0.62 }));
      const b = o.bat;      // 스윙 잔상은 이 캔버스에 그린다
      if (b.trail && b.trail.length > 1) {
        ctx.beginPath(); b.trail.forEach((q, i) => { if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); });
        for (let i = b.trail.length - 1; i >= 0; i--) ctx.lineTo(b.trail[i][2], b.trail[i][3]);
        ctx.closePath(); ctx.fillStyle = 'rgba(255,255,255,' + (b.fade == null ? 0.3 : b.fade).toFixed(3) + ')'; ctx.fill();
      }
      ctx.restore(); return;
    }
    Art.figure(ctx, Object.assign(o, { look: lookOf(bt), team: teamById(g.teams[g.half]), num: bt.no, name: bt.name, mir: side < 0, lw: clamp(3.2 / sc, 0.9, 2) }));
    ctx.restore();
  }
  function drawBallAt(pos, big) {
    const p = Field.proj(pos[0], pos[1], pos[2]); if (p.d < 1) return;
    const sh = Field.proj(pos[0], pos[1], 0), r = Math.max(big ? 3.2 : 2.4, p.k * 0.17);
    if (q3) { if (ctx.globalAlpha > 0.3) q3.balls.push({ pos: [pos[0], pos[1], pos[2]], r, k: p.k, k0: sh.k }); return p; }
    ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.beginPath(); ctx.ellipse(sh.x, sh.y, Math.max(2, sh.k * 0.2), Math.max(1, sh.k * 0.07), 0, 0, 6.3); ctx.fill();
    Art.drawBall(ctx, p.x, p.y, r, Math.max(0.6, r * 0.12));
    return p;
  }
  function render(now) {
    const t = now / 1000;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    Field.setSize(W, H, pad, padTop);   // 다른 화면의 배경도 같은 경기장을 그리므로, 크기는 매번 경기 화면 것으로 맞춘다
    Field.setCam(S.camT);
    const tA = teamById(g.teams[0]), tH = teamById(g.teams[1]), camU = Field.cam.t;
    const board = { l: tA.abbr, r: tH.abbr, ls: g.R[0], rs: g.R[1], hr: !!S.hr }, R = use3d();
    if (cv3) cv3.hidden = !R;
    q3 = R ? { chars: [], balls: [] } : null;
    if (R) ctx.clearRect(0, 0, W, H); else Field.draw(ctx, { time: t, cheer: S.cheer, board });
    const fT = teamById(g.teams[1 - g.half]), bT = teamById(g.teams[g.half]), pit = pitcher(), list = [];
    // 수비수
    const act = (pos) => {      // 지금 이 수비수가 하고 있는 받기 · 던지기 (없으면 null)
      if (!S.play || !S.play.acts) return null;
      const te = (now - S.play.t0) / 1000; let hit = null;
S.play.acts.forEach((a) => {
        if (a.pos !== pos) return; const d = te - a.t, f = S.fielders[pos];
        if (a.kind === 'throw') { if (d > -a.pre && d < 0.55) hit = { clip: ['throw', d < 0 ? d * 0.45 / a.pre : d], dir: a.dir, kind: 'throw' }; } else if (hit && hit.kind === 'throw') return;
        else if (a.kind === 'scoop') { const k = d < 0 ? 1 + d / 0.28 : f.run ? 1 - d / 0.3 : 1 - (d - 0.12) / 0.3; if (k > 0) hit = { scoop: smooth(clamp(k, 0, 1)), kind: 'scoop' }; } else if (d > (f.run ? -0.2 : -0.5) && d < 0.4) hit = { clip: ['catch', d], dir: a.dir, kind: 'catch' };
      });
      return hit;
    };
    const hold = S.play ? holder((now - S.play.t0) / 1000) : null;
    for (const pos in S.fielders) {
      const f = S.fielders[pos], ac = act(pos), held = hold && hold.pos === pos ? (ac && ac.kind === 'throw' ? 'hand' : 'glove') : null;
      if (pos === '포수') { if (camU > 0.5) list.push({ fk: pos, held, x: f.x, y: f.y, look: lookOf(fldRos().batters.find((b) => b.pos === '포수') || pit), team: fT, pose: Art.READY, head: 'helmet', glove: 'R', alpha: (camU - 0.5) * 2 }); continue; }
      if (pos === '투수' && !ac && !held) {
        const tp = S.pitT0 > 0 ? clamp((now - S.pitT0) / WINDUP, 0, 1) : 0, left = pit.hand === 'L';
        if (f.run) list.push({ fk: pos, x: f.x, y: f.y, z: 0.8 * (1 - camU), look: lookOf(pit), team: fT, num: pit.no, name: pit.name, pose: Art.runPose(t * 14), glove: left ? 'L' : 'R' });
        else list.push({ x: f.x, y: f.y, z: 0.8 * (1 - camU), fig: true, mir: left, boost: lerp(PIT_BOOST, 1, camU), look: lookOf(pit), team: fT, num: pit.no, name: pit.name,
          pose: Art.pitchSide(tp), glove: 'L', ball: tp < Art.RELEASE && S.phase !== 'play' ? 'R' : null });   // 옆모습 세트 → 와인드업 → 투구 (왼손은 좌우 뒤집기)
        continue;
      }
const pl = pos === '투수' ? pit : fldRos().batters.find((b) => b.pos === pos), me = { fk: pos, held, x: f.x, y: f.y, look: lookOf(pl || pit), team: fT, num: pl ? pl.no : 0, name: pl ? pl.name : '', glove: 'R' };
      if (ac && ac.clip) list.push(Object.assign(me, { pose: Object.assign({}, Art.READY, { clip: ac.clip }), dir: ac.dir }));
      else list.push(Object.assign(me, { pose: ac ? Art.scoopPose(ac.scoop) : f.run ? Art.runPose(t * 14 + f.x) : Art.READY }));
    }
    // 주자
    const runner = (who, bpos, moving) => {
      const pl = batRos().batters[who], xy = Field.pathPos(bpos);
      list.push({ x: xy[0], y: xy[1], look: lookOf(pl), team: bT, num: pl.no, name: pl.name, head: 'helmet', flap: 1, pose: moving ? Art.runPose(t * 15 + who) : Art.STAND });
    };
    if (S.play) {
      const te = (now - S.play.t0) / 1000, moved = new Set();
      S.play.rm.forEach((m) => {
        moved.add(m.who);
        const u = clamp((te - m.t0) / (m.t1 - m.t0), 0, 1);
        if (m.out && u >= 1) return;
        if (m.to >= 4 && u >= 1) return;
        runner(m.who, lerp(m.from, m.to, u), u > 0 && u < 1);
      });
      g.bases.forEach((who, b) => { if (who != null && !moved.has(who)) runner(who, b + 1, false); });
    } else g.bases.forEach((who, b) => { if (who != null) runner(who, b + 1 + (b < 2 ? 0.07 : 0.05), false); });
    list.sort((a, b) => b.y - a.y).forEach(drawChar);

    if (camU < 0.4) drawZone(1 - camU / 0.4);
    if (camU < 0.5 && S.phase !== 'over') drawBatter(1 - camU / 0.5, now);
    // 공
    const p = S.pitch;
    if (S.ball && S.ball.kind === 'pitch' && p) {
      const u = (now - p.tRelease) / p.dur, pos = pitchPos(p, u);
      S.trail.push(pos); if (S.trail.length > 6) S.trail.shift();
      S.trail.forEach((q, i) => {
        const s = Field.proj(q[0], q[1], q[2]);
        ctx.fillStyle = `rgba(255,255,255,${0.05 + i * 0.03})`; ctx.beginPath(); ctx.arc(s.x, s.y, Math.max(2, s.k * 0.15), 0, 6.3); ctx.fill();
      });
      if (S.phase === 'flight' || u < 1.3) { ctx.globalAlpha = u > 1 ? clamp(1 - (u - 1) * 5, 0, 1) : 1; drawBallAt(pos); ctx.globalAlpha = 1; }
    } else if (S.ball && S.ball.kind === 'free') {
      const b = S.ball, te = (now - b.t0) / 1000;
      drawBallAt([b.from[0] + b.vel[0] * te, b.from[1] + b.vel[1] * te, b.from[2] + b.vel[2] * te - 16 * te * te], true);
    } else if (S.ball && S.ball.kind === 'play' && S.play) {
      const pos = hold ? null : playBallPos(now);      // 들고 있는 공은 수비수의 손 · 글러브에 그린다
      if (pos && !pos[3]) drawBallAt(pos, true);
    }
    // 타격 불꽃
    if (S.spark) {
      const a = (now - S.spark.t0) / 220;
      if (a >= 1) S.spark = null;
      else {
        const s = Field.proj(S.spark.pos[0], S.spark.pos[1], S.spark.pos[2]);
        ctx.save(); ctx.translate(s.x, s.y); ctx.strokeStyle = `rgba(255,236,150,${1 - a})`; ctx.lineWidth = 4; ctx.lineCap = 'round';
        for (let i = 0; i < 10; i++) { const an = i * 0.628, r0 = 10 + a * 26, r1 = 22 + a * 58; ctx.beginPath(); ctx.moveTo(Math.cos(an) * r0, Math.sin(an) * r0); ctx.lineTo(Math.cos(an) * r1, Math.sin(an) * r1); ctx.stroke(); }
        ctx.restore();
      }
    }
    // 홈런 불꽃놀이
    if (S.hr) {
      if (now >= S.fwNext) {
        S.fwNext = now + 300;
        const cx = rnd(W * 0.12, W * 0.88), cy = rnd(H * 0.06, H * 0.36), col = pick(['#ffd43b', '#ff6b6b', '#4dabf7', '#b197fc', '#69db7c', '#ffffff']);
        for (let i = 0; i < 26; i++) { const an = Math.random() * 6.28, sp = rnd(60, 190); S.fx.push({ x: cx, y: cy, vx: Math.cos(an) * sp, vy: Math.sin(an) * sp, t0: now, life: rnd(600, 1000), col }); }
      }
    }
    S.fx = S.fx.filter((f) => now - f.t0 < f.life);
    S.fx.forEach((f) => {
      const te = (now - f.t0) / 1000, a = 1 - (now - f.t0) / f.life;
      ctx.fillStyle = f.col; ctx.globalAlpha = a;
      ctx.fillRect(f.x + f.vx * te, f.y + f.vy * te + 90 * te * te, 3.2, 3.2);
    });
    ctx.globalAlpha = 1;
    if (q3) { G3.scene(R, { W, H, dpr, cam: Field.cam, time: t, cheer: S.cheer, board, mound: 1 - camU, chars: q3.chars, balls: q3.balls }); S.pts = {}; q3.chars.forEach((e) => { if (e.fk && e.pts) S.pts[e.fk] = e.pts; }); q3 = null; } else S.pts = null;
  }
  function frame(now) {
    if (!active) return;
    raf = requestAnimationFrame(frame);
    update(now);
    if (active) render(now);
  }

  /* ================= 입력 ================= */
  const canAim = () => active && g && !g.over && !meBat() && S.phase === 'idle';
  function aimFromPointer(e) {
    const r = cv.getBoundingClientRect(), z = Field.screenToZone(e.clientX - r.left, e.clientY - r.top);
    S.aim.x = clamp(z.zx, -AIM_MAX, AIM_MAX); S.aim.y = clamp(z.zy, -AIM_MAX, AIM_MAX);
  }
  function onDown(e) {
    if (!canAim()) return;
    const mouse = e.pointerType === 'mouse';
    S.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, ax: S.aim.x, ay: S.aim.y, mouse };
    if (mouse) aimFromPointer(e);
    try { cv.setPointerCapture(e.pointerId); } catch (err) { /* 무시 */ }
    e.preventDefault();
  }
  function onMove(e) {
    const d = S && S.drag;
    if (!d || d.id !== e.pointerId || !canAim()) return;
    if (d.mouse) return aimFromPointer(e);
    // 터치: 손가락이 움직인 만큼만 이동 (과녁이 손가락에 가려지지 않게)
    const k = Field.cam.f / Field.cam.D;
    S.aim.x = clamp(d.ax + (e.clientX - d.x) / k / Field.ZONE.hw, -AIM_MAX, AIM_MAX);
    S.aim.y = clamp(d.ay - (e.clientY - d.y) / k / Field.ZONE.hh, -AIM_MAX, AIM_MAX);
  }
  function onUp(e) { if (S && S.drag && S.drag.id === e.pointerId) S.drag = null; }
  function act() { if (!active || !g) return; if (meBat()) swingPress(); else userThrow(); }
  function selectPitch(i) {
    if (!active || meBat() || i < 0 || i >= pitcher().pitches.length) return;
    S.sel = i; Sfx.click(); hud();
  }
  function onKey(e) {
    if (!active || e.repeat && e.code === 'Space') return;
    if ($('#modal') && !$('#modal').hidden) return;
    if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); act(); }
    else if (/^Digit[1-4]$/.test(e.code)) selectPitch(+e.code.slice(5) - 1);
    else if (canAim() && e.code.startsWith('Arrow')) {
      e.preventDefault();
      const st = e.shiftKey ? 0.05 : 0.15;
      if (e.code === 'ArrowLeft') S.aim.x -= st; else if (e.code === 'ArrowRight') S.aim.x += st; else if (e.code === 'ArrowUp') S.aim.y += st; else S.aim.y -= st;
      S.aim.x = clamp(S.aim.x, -AIM_MAX, AIM_MAX); S.aim.y = clamp(S.aim.y, -AIM_MAX, AIM_MAX);
    }
  }
  function bind() {
    if (bound) return; bound = true;
    cv.addEventListener('pointerdown', onDown); cv.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp); window.addEventListener('pointercancel', onUp);
    const btn = $('#actBtn');
    btn.addEventListener('pointerdown', (e) => { e.preventDefault(); act(); });
    btn.addEventListener('click', (e) => { if (e.detail === 0) act(); });
    $('#pitchList').addEventListener('click', (e) => { const b = e.target.closest('.pt'); if (b) selectPitch(+b.dataset.i); });
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', () => { if (active) resize(); });
    // 전광판 높이가 바뀌면 경기장 크기도 달라진다
    if (window.ResizeObserver) new ResizeObserver(() => { if (active) resize(); }).observe(cv.parentElement);
  }

  /* ================= 시작과 끝 ================= */
  /* opts: { state, practice: 'bat'|'pitch', onSave, onEnd, onEvent, league: 시즌 기록을 읽어 올 리그 } */
  function start(opts) {
    cfg = opts; g = opts.state; token++; active = true;
    Cast.hush();
    if (g.hp == null) { g.hp = g.started ? 9 : 0; g.hreach = 0; }   // 예전에 저장한 경기는 이번 공격을 처음부터 세지 못했다
    if (!g.cm && !opts.practice) g.cm = Cast.memo(!g.started);       // 중계가 경기 흐름을 말하려고 적어 두는 기록
    if (!g.box && !opts.practice) { g.box = Stats.newBox(); g.boxPart = g.started; }   // 예전에 저장한 경기는 남은 부분만 기록지에 적힌다
    if (g.box) Stats.upgrade(g.box, g.R);
    g.ros.forEach((R, t) => {   // 예전에 저장한 경기에는 후보 명단이 없다
      if (R.bench && R.pen) return;
      const used = R.batters.map((x) => x.id).concat(R.pitcher.id), r = cardById(R.pitcher.id) ? null : cpuRoster(g.teams[t]);
      Object.assign(R, r ? { bench: r.bench.map((x) => x.id), pen: r.pen.map((x) => x.id) } : userBench(used));
    });
    g.ros.forEach((R, t) => {   // 예전에 저장한 경기에는 마무리 투수가 정해져 있지 않다
      if (R.closer !== undefined) return;
      const c = cardById(R.pitcher.id) ? Store.closer() : cpuRoster(g.teams[t]).closer;
      R.closer = c && R.pen.includes(c) ? c : null;
    });
    const mySub = opts.sub || null; opts.sub = null;   // 방금 내가 한 선수 교체 (ui.js 가 넘겨준다)
    season = null;
    if (!opts.practice && cfg.league) {
      season = { rows: {}, rank: {} };
      Stats.table(cfg.league).forEach((r) => { season.rows[r.id] = r; });
      League.standings(cfg.league).forEach((r) => { season.rank[r.team.id] = r.g ? r.rank : 0; });
    }
    Sfx.crowd(true);
    cv = $('#cv'); ctx = cv.getContext('2d'); pad = 0;
    capBar();
    resetScene(); hud(); resize(); bind();
    $('#hrText').classList.remove('show'); $('#banner').classList.remove('show');
    cancelAnimationFrame(raf); raf = requestAnimationFrame(frame);
    $('#gMenu').hidden = !!cfg.practice;
    if ($('#gSub')) $('#gSub').hidden = !!cfg.practice;
    if (g.over) { hud(); finish(); return; }
    if (mySub) { showSub(mySub, false); S.hold = 1600; persist(); }
    if (g.pend) { hud(); endPA(); return; }
    if (!cfg.practice) {
      const fresh = !g.started;
      if (fresh) { g.started = true; Sfx.cheer(1); banner('플레이볼!', `${halfName()} · ${teamById(g.teams[g.half]).full} 공격`, 1700); talk('start'); S.hold = 2500; S.wait = 10000; }   // 중계의 첫인사가 끝난 뒤에 첫 공을 던진다
      else if (!mySub) { banner('이어하기', `${halfName()} ${g.outs}아웃 · ${g.R[0]} : ${g.R[1]}`, 1500); talk('resume'); }
      if (!mySub) talk('batter', { lead: fresh });
      else if (mySub.kind === 'ph') talk('batter', { lead: false, subbed: true });   // 대타는 방금 소개했다: 이름은 다시 부르지 않고 기록 이야기만 한다
    }
    cheerSong();
    nextPitch();
  }
  function stop(keepTalk) { active = false; token++; cancelAnimationFrame(raf); clearTimeout(bannerTimer); Sfx.crowd(false); Sfx.songStop(0.3); $('#songChip').classList.remove('show'); if (keepTalk !== true) Cast.hush(); }
  // 연습용 상태 (튜토리얼)
  function practiceState(myTeam, mode) {
    const opp = TEAMS.find((t) => t.id !== myTeam).id;
    const st = mode === 'bat' ? newState(myTeam, opp, myTeam) : newState(opp, myTeam, myTeam);
    st.started = true; return st;
  }

  // 선수 교체 창이 쓰는 지금 상황 (내 팀)
  function subInfo() {
    if (!g || cfg.practice || g.over) return null;
    const t = g.me, R = g.ros[t], bat = g.half === t, cur = !bat ? -1 : g.pend ? (g.outs >= 3 ? -1 : (g.idx[t] + 1) % 9) : g.idx[t];
    return {
      batting: bat, cur, bases: bat ? g.bases.slice() : [null, null, null], batters: R.batters, pitcher: R.pitcher, pc: g.pc[t], tired: tire(g.pc[t]),
      bench: R.bench.map((id) => benchPlayer(t, id)).filter(Boolean), pen: R.pen.map((id) => benchPlayer(t, id)).filter(Boolean), closer: R.closer || null,
    };
  }
  const sub = (kind, id, slot) => (g && !cfg.practice && !g.over ? swap(g.me, kind, id, slot) : null);

  return { start, stop, newState, practiceState, autoGame, resize, userRoster, capBar, subInfo, sub, TIRE_FROM, get active() { return active; }, get state() { return g; }, get scene() { return S; } };
})();
