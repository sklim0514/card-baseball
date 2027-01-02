// stats.js — 기록: 타석과 투구의 결과를 쌓고, 타율·방어율 같은 지표를 계산한다
'use strict';

const Stats = (() => {
  // 타자 한 줄: [경기, 타석, 타수, 안타, 2루타, 3루타, 홈런, 타점, 득점, 볼넷, 삼진, 도루, 도루 실패]
  // 투수 한 줄: [경기, 아웃, 피안타, 실점, 자책점, 볼넷, 탈삼진, 피홈런, 승, 패, 세이브, 홀드]
  // (승·패·세이브·홀드는 시즌 기록에만 센다. 예전에 저장한 줄은 칸이 모자라서, 읽을 때 0으로 채운다)
  const BN = 13, PN = 12;
  const zeros = (n) => Array.from({ length: n }, () => 0);
  const pad = (a, n) => { while (a.length < n) a.push(0); return a; };
  const drop = (list, who) => { const k = list.indexOf(who); if (k >= 0) list.splice(k, 1); };

  /* ----- 한 경기의 기록지 (경기 저장에 함께 들어간다) -----
     bat[팀][타순]: 지금 그 타순에 있는 타자의 줄 · pit[팀]: 지금 던지는 투수의 줄
     ue[팀]: 지금 누상에 있는 주자 가운데 실책으로 나간 타순 (이 주자가 들어오면 비자책)
     선수 교체가 있으면
     out[팀]: 바뀌어 나간 타자들 { id, slot 타순, row } · pre[팀]: 바뀌어 내려간 투수들 { id, row } (던진 차례대로)
     inh[공격 팀]: { 타순: pre 의 몇 번째 투수 } 앞 투수가 내보낸 주자 (이 주자가 들어오면 그 투수의 실점이다)
     rs: 두 팀의 점수 · dec: 지금 이대로 끝나면 승리 투수와 패전 투수 { w: [팀, 몇 번째 투수], l: [팀, 몇 번째 투수] } (동점이면 null)
     ent[팀]: 지금 던지는 투수가 올라올 때 그 팀이 앞서 있던 점수 (선발 투수는 null). pre 의 투수에게는 ent 와, 내려갈 때의 점수 차 lead 도 적는다 (세이브·홀드를 가리는 데 쓴다) */
  const newBox = () => ({ bat: [0, 1].map(() => Array.from({ length: 9 }, () => zeros(BN))), pit: [zeros(PN), zeros(PN)], ue: [[], []], out: [[], []], pre: [[], []], inh: [{}, {}], rs: [0, 0], dec: null, ent: [null, null] });
  // 예전에 저장한 경기의 기록지에는 교체 칸이 없다: 지금 점수(R)에서 이어 적게 채워 준다
  function upgrade(box, R) {
    if (!box) return box;
    if (!box.pre) { box.out = [[], []]; box.pre = [[], []]; box.inh = [{}, {}]; box.rs = R ? R.slice() : [0, 0]; box.dec = null; }
    if (!box.ent) box.ent = [null, null];   // 예전 기록지: 올라올 때의 점수 차를 모른다 (그 투수에게는 세이브·홀드를 주지 않는다)
    return box;
  }
  // 타순 who 의 주자가 홈을 밟았다: 그 주자를 내보낸 투수에게 실점(earned 면 자책점)을 적고, 앞서 나가게 된 점수면 승리·패전 투수를 다시 정한다
  function run(box, t, who, earned) {
    const f = 1 - t, k = box.inh ? box.inh[t][who] : null, old = k != null && box.pre[f][k];
    const p = old ? old.row : box.pit[f];
    p[3]++; if (earned) p[4]++;
    if (!box.rs) return;
    delete box.inh[t][who];
    const d = box.rs[t] - box.rs[f]; box.rs[t]++;
    if (d === -1) box.dec = null;                                                            // 동점이 됐다
    else if (d === 0) box.dec = { w: [t, box.pre[t].length], l: [f, old ? k : box.pre[f].length] };   // 앞서 나갔다
  }
  const clear = (box, t, who) => { drop(box.ue[t], who); if (box.inh) delete box.inh[t][who]; };
  // t 공격 팀(0 원정 · 1 홈), i 타순(0~8)
  function strikeout(box, t, i) {
    const b = box.bat[t][i], p = box.pit[1 - t];
    b[1]++; b[2]++; b[10]++; p[1]++; p[6]++; clear(box, t, i);
  }
  // scorer: 밀어내기로 들어온 3루 주자의 타순 (없으면 null)
  function walk(box, t, i, scorer) {
    const b = box.bat[t][i], p = box.pit[1 - t], ue = box.ue[t];
    b[1]++; b[9]++; p[5]++; clear(box, t, i);
    if (scorer != null) { box.bat[t][scorer][8]++; b[7]++; run(box, t, scorer, !ue.includes(scorer)); drop(ue, scorer); }
  }
  // 도루: 타순 who 의 주자. ok 가 아니면 주루사 (아웃 하나는 지금 투수의 이닝에 들어간다)
  function steal(box, t, who, ok) {
    const b = pad(box.bat[t][who], BN);
    if (ok) { b[11]++; return; }
    b[12]++; box.pit[1 - t][1]++; clear(box, t, who);
  }
  /* ----- 선수 교체 ----- */
  // 타순 slot 의 타자(id)가 나갔다: 그 선수의 줄을 따로 두고, 새로 들어온 선수는 빈 줄에서 시작한다
  function batChange(box, t, slot, id) {
    upgrade(box);
    box.out[t].push({ id, slot, row: box.bat[t][slot] }); box.bat[t][slot] = zeros(BN);
  }
  // 팀 f 의 투수(id)가 내려갔다. runners: 지금 누상에 있는 상대 주자의 타순들 (이 투수가 내보낸 주자로 적어 둔다. 공격 중에 바꿨으면 빈 목록)
  function pitChange(box, f, id, runners) {
    upgrade(box);
    const k = box.pre[f].length, inh = box.inh[1 - f], lead = box.rs[f] - box.rs[1 - f];
    box.pre[f].push({ id, row: box.pit[f], ent: box.ent[f], lead }); box.pit[f] = zeros(PN); box.ent[f] = lead;
    (runners || []).forEach((w) => { if (inh[w] == null) inh[w] = k; });
  }
  // 인플레이 타구의 결과 (game.js 의 resolveBall 이 만든 res)
  function play(box, t, i, res) {
    const b = box.bat[t][i], p = box.pit[1 - t], ue = box.ue[t], moves = res.moves || [];
    clear(box, t, i);
    b[1]++; if (!res.sac && !res.sacB) b[2]++;      // 희생플라이와 희생번트는 타수에 넣지 않는다
    if (res.type === 'HIT' || res.type === 'HR') {
      b[3]++; p[2]++;
      if (res.type === 'HR') { b[6]++; p[7]++; } else if (res.nb === 2) b[4]++; else if (res.nb >= 3) b[5]++;
    }
    p[1] += res.outs || 0;
    moves.forEach((m) => { if (m.out) clear(box, t, m.who); });
    if (res.runs > 0) {
      moves.forEach((m) => {
        if (m.out || !(m.to >= 4)) return;
        box.bat[t][m.who][8]++;
        run(box, t, m.who, res.type !== 'E' && !ue.includes(m.who));   // 실책이 낀 플레이에서 난 점수와, 실책으로 나간 주자의 득점은 자책점이 아니다
        drop(ue, m.who);
      });
      if (res.type !== 'E' && !res.dp) b[7] += res.runs;        // 실책과 병살타에는 타점을 주지 않는다
    }
    if (res.type === 'E' && !ue.includes(i)) ue.push(i);
  }
  const halfEnd = (box) => { box.ue = [[], []]; if (box.inh) box.inh = [{}, {}]; };
  const idsOf = (g) => g.ros.map((r) => ({ bat: r.batters.map((x) => x.id), pit: r.pitcher.id }));

  /* ----- 시즌 기록 (리그 저장에 들어간다): stats[팀id] = { g, bat: { 선수id: 줄 }, pit: { 선수id: 줄 } } ----- */
  // gm: { teams: [원정, 홈], ids: idsOf(경기), box, R }
  function merge(lg, gm) {
    if (!lg || !gm || !gm.box || !gm.ids) return;
    const all = lg.stats || (lg.stats = {});
    for (let t = 0; t < 2; t++) {
      const T = all[gm.teams[t]] || (all[gm.teams[t]] = { g: 0, bat: {}, pit: {} });
      T.g++;
      // 타자: 지금 타순에 있는 선수와 바뀌어 나간 선수 모두 (타석에 서지 않았어도 득점이 있으면 뛴 경기다)
      const bats = gm.box.bat[t].map((row, i) => ({ id: gm.ids[t].bat[i], row })).concat(gm.box.out ? gm.box.out[t] : []);
      bats.forEach(({ id, row }) => {
        if (!row[1] && !row[8] && !row[11] && !row[12]) return;
        const a = pad(T.bat[id] || (T.bat[id] = zeros(BN)), BN);
        a[0]++; for (let k = 1; k < BN; k++) a[k] += row[k] || 0;
      });
      // 투수: 던진 차례대로. 승리·패전은 기록지에 적힌 투수에게 준다 (적힌 것이 없으면 첫 투수)
      const pits = (gm.box.pre ? gm.box.pre[t] : []).concat({ id: gm.ids[t].pit, row: gm.box.pit[t] });
      const d = gm.R[t] - gm.R[1 - t], got = decided(gm.box, t, d), rf = relief(gm.box, t, d);
      pits.forEach(({ id, row }, k) => {
        if (k && k !== got && !row.some((v, j) => j > 0 && j < 8 && v)) return;   // 올라왔다가 공 하나 던지지 않고 내려간 투수
        const a = pad(T.pit[id] || (T.pit[id] = zeros(PN)), PN);
        a[0]++; for (let j = 1; j < 8; j++) a[j] += row[j];
        if (k === got) a[d > 0 ? 8 : 9]++;
        if (k === rf.sv) a[10]++;
        if (rf.hd.includes(k)) a[11]++;
      });
    }
  }
  // 오늘 경기에서 팀 t 의 승리·패전 투수가 몇 번째 투수인지 (없으면 -1). 경기 결과 화면에서 쓴다
  function decided(box, t, d) {
    const n = (box.pre ? box.pre[t].length : 0), side = d > 0 ? 'w' : d < 0 ? 'l' : null, dec = box.dec;
    return side ? Math.min(n, dec && dec[side] && dec[side][0] === t ? dec[side][1] : 0) : -1;
  }
  /* 세이브와 홀드: 팀 t 의 몇 번째 투수가 받는지 → { sv: 세이브 투수(없으면 -1), hd: [홀드 투수들] }.  d: 팀 t 의 점수 차 (이겼으면 +)
     세이브: 이긴 팀의 마지막 투수가 승리 투수가 아니고, 1~3점 앞선 채 올라와 아웃을 하나 이상 잡았다 (또는 앞선 채 올라와 3이닝 이상 던졌다)
     홀드: 1~3점 앞선 채 올라와 아웃을 하나 이상 잡고, 앞선 채로 다음 투수에게 넘겼다 (승리·패전 투수는 받지 않는다). 선발 투수는 둘 다 받지 않는다 */
  function relief(box, t, d) {
    const pre = (box && box.pre ? box.pre[t] : []), n = pre.length, out = { sv: -1, hd: [] };
    if (!n) return out;
    const got = decided(box, t, d), ent = box.ent ? box.ent[t] : null, last = box.pit[t];
    if (d > 0 && got !== n && ent != null && ent > 0 && ((ent <= 3 && last[1] >= 1) || last[1] >= 9)) out.sv = n;
    pre.forEach((x, k) => { if (k > 0 && k !== got && x.ent != null && x.ent > 0 && x.ent <= 3 && x.row[1] >= 1 && x.lead > 0) out.hd.push(k); });
    return out;
  }

  /* ----- 계산 ----- */
  // 타율 = 안타 ÷ 타수 · 출루율 = (안타 + 볼넷) ÷ 타석 · 장타율 = 루타 ÷ 타수 · OPS = 출루율 + 장타율
  function bat(a) {
    const [g, pa, ab, h, d, t, hr, rbi, r, bb, so, sb = 0, cs = 0] = a || zeros(BN), tb = h + d + 2 * t + 3 * hr;
    const obp = pa ? (h + bb) / pa : null, slg = ab ? tb / ab : null;
    return { g, pa, ab, h, d, t, hr, rbi, r, bb, so, sb, cs, avg: ab ? h / ab : null, obp, slg, ops: obp == null || slg == null ? null : obp + slg };
  }
  // 방어율(평균자책점) = 자책점 × 9 ÷ 이닝 · WHIP = (볼넷 + 피안타) ÷ 이닝
  function pit(a) {
    const [g, outs, h, r, er, bb, so, hr, w, l, sv = 0, hd = 0] = a || zeros(PN);
    return { g, outs, h, r, er, bb, so, hr, w, l, sv, hd, era: outs ? er * 27 / outs : null, whip: outs ? (bb + h) * 3 / outs : null, k9: outs ? so * 27 / outs : null };
  }
  const sum = (rows, n) => rows.reduce((acc, a) => { for (let k = 0; k < n; k++) acc[k] += a[k] || 0; return acc; }, zeros(n));
  const teamOf = (lg, id) => (lg && lg.stats && lg.stats[id]) || null;
  // 팀 기록: 타격은 타자들의 합, 투구는 투수들의 합
  function team(lg, id) {
    const T = teamOf(lg, id), b = bat(sum(T ? Object.values(T.bat) : [], BN)), p = pit(sum(T ? Object.values(T.pit) : [], PN));
    b.g = p.g = T ? T.g : 0;
    return { id, g: T ? T.g : 0, bat: b, pit: p };
  }
  // 다섯 팀의 기록과 순위 (타율은 높은 순, 방어율은 낮은 순)
  function table(lg) {
    const rows = TEAMS.map((t) => Object.assign(team(lg, t.id), { team: t }));
    const rank = (key, get, dir) => {
      const have = rows.filter((r) => get(r) != null).sort((x, y) => dir * (get(x) - get(y)));
      rows.forEach((r) => { r[key] = get(r) == null ? 0 : 1 + have.findIndex((x) => get(x) === get(r)); });
    };
    rank('avgRank', (r) => r.bat.avg, -1); rank('eraRank', (r) => r.pit.era, 1); rank('hrRank', (r) => (r.g ? r.bat.hr : null), -1); rank('runRank', (r) => (r.g ? r.bat.r : null), -1);
    return rows;
  }
  const rosters = {};
  function nameOf(teamId, id) {
    const c = cardById(id);
    if (c) return c.name;
    const r = rosters[teamId] || (rosters[teamId] = cpuRoster(teamId)), p = r.batters.concat(r.pitcher, r.bench, r.pen).find((x) => x.id === id);
    return p ? p.name : id;
  }
  // 규정 타석 = 팀 경기 수 × 3.1 · 규정 이닝 = 팀 경기 수 × 1
  const needPa = (g) => Math.floor(g * 3.1), needOuts = (g) => g * 3;
  // 선수 기록. teamId 를 주면 그 팀만, 안 주면 리그 전체
  function players(lg, teamId) {
    const out = { bat: [], pit: [] };
    TEAMS.forEach((t) => {
      const T = teamOf(lg, t.id);
      if (!T || (teamId && teamId !== t.id)) return;
      Object.keys(T.bat).forEach((id) => { const s = bat(T.bat[id]); out.bat.push(Object.assign(s, { id, team: t, name: nameOf(t.id, id), qual: s.pa >= needPa(T.g) })); });
      Object.keys(T.pit).forEach((id) => { const s = pit(T.pit[id]); out.pit.push(Object.assign(s, { id, team: t, name: nameOf(t.id, id), qual: s.outs >= needOuts(T.g) })); });
    });
    // 규정을 채운 선수가 먼저, 그 안에서 dir 순서(−1 높은 순 · 1 낮은 순). 값이 없는 선수는 맨 뒤
    const val = (v, dir) => (v == null ? (dir < 0 ? -1 : 1e9) : v);
    const by = (get, dir) => (x, y) => (y.qual - x.qual) || dir * (val(get(x), dir) - val(get(y), dir)) || y.g - x.g;
    out.bat.sort(by((s) => s.avg, -1)); out.pit.sort(by((s) => s.era, 1));
    return out;
  }
  // 한 선수의 시즌 기록. row 를 주면 오늘 경기의 기록지 줄을 더한 값 (경기 중에 보여 줄 때)
  const plus = (a, row, n) => { const out = pad((a || zeros(n)).slice(), n); if (row) { for (let k = 1; k < n; k++) out[k] += row[k] || 0; if (row[1]) out[0]++; } return out; };
  const batOf = (lg, teamId, id, row) => { const T = teamOf(lg, teamId); return bat(plus(T && T.bat[id], row, BN)); };
  const pitOf = (lg, teamId, id, row) => { const T = teamOf(lg, teamId); return pit(plus(T && T.pit[id], row, PN)); };

  /* ----- 적는 법 ----- */
  const f3 = (x) => (x == null ? '-' : x.toFixed(3));     // 타율 0.321
  const f2 = (x) => (x == null ? '-' : x.toFixed(2));     // 방어율 3.45
  const ip = (outs) => `${Math.floor(outs / 3)}${['', '⅓', '⅔'][outs % 3]}`;   // 이닝 12⅓

  return { BN, PN, newBox, upgrade, batChange, pitChange, decided, relief, strikeout, walk, steal, play, halfEnd, idsOf, merge, bat, pit, team, table, players, batOf, pitOf, nameOf, f3, f2, ip };
})();
