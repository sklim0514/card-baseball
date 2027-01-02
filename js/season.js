// season.js — 가을야구(포스트시즌), 시즌 MVP 와 개인 타이틀, 오늘의 미션
'use strict';

/* ---------- 개인 상 ---------- */
const Awards = (() => {
  // 얼마나 활약했는지를 한 숫자로: 루타·타점·득점·도루 / 이닝·자책점·삼진·승·세이브
  const batVal = (s) => (s.h + s.d + 2 * s.t + 3 * s.hr) * 0.9 + s.bb * 0.5 + s.rbi + s.r * 0.7 + (s.sb - s.cs) * 0.6 - (s.ab - s.h) * 0.28;
  const pitVal = (s) => s.outs * 0.33 - s.er * 2.2 + s.so * 0.35 + s.w * 2.5 + s.sv * 2.2 + s.hd * 0.8 - s.l * 1.2;
  // lg: { stats }. teamId 를 주면 그 팀에서만. bonus(팀id): 팀 성적에 따라 더하는 점수
  function best(lg, teamId, bonus) {
    const P = Stats.players(lg, teamId), all = [];
    P.bat.forEach((s) => all.push({ kind: 'bat', s, v: batVal(s) + (bonus ? bonus(s.team.id) : 0) }));
    P.pit.forEach((s) => all.push({ kind: 'pit', s, v: pitVal(s) + (bonus ? bonus(s.team.id) : 0) }));
    const x = all.sort((a, b) => b.v - a.v)[0];
    return x ? { id: x.s.id, name: x.s.name, team: x.s.team.id, kind: x.kind, line: line(x.kind, x.s) } : null;
  }
  const line = (kind, s) => (kind === 'bat' ? `타율 ${Stats.f3(s.avg)} · 홈런 ${s.hr} · 타점 ${s.rbi}${s.sb ? ` · 도루 ${s.sb}` : ''}`
    : `방어율 ${Stats.f2(s.era)} · ${s.w}승 ${s.l}패${s.sv ? ` ${s.sv}세이브` : ''} · 탈삼진 ${s.so}`);
  // 정규 시즌 MVP: 순위가 높은 팀의 선수에게 조금 더 준다
  function mvp(lg, ranks) { return best(lg, null, (id) => (5 - ranks.indexOf(id)) * 1.5); }
  // 부문별 1위 (값이 없는 부문은 뺀다)
  function titles(lg) {
    const P = Stats.players(lg), top = (list, get, dir, qual) => {
      const r = list.filter((s) => (!qual || s.qual) && get(s) != null).sort((a, b) => dir * (get(a) - get(b)) || b.g - a.g)[0];
      return r && (dir > 0 || get(r) > 0) ? r : null;
    };
    return [['타율', P.bat, (s) => s.avg, -1, true, (v) => Stats.f3(v)], ['홈런', P.bat, (s) => s.hr, -1, false, (v) => v + '개'], ['타점', P.bat, (s) => s.rbi, -1, false, (v) => v + '점'], ['도루', P.bat, (s) => s.sb, -1, false, (v) => v + '개'],
      ['방어율', P.pit, (s) => s.era, 1, true, (v) => Stats.f2(v)], ['다승', P.pit, (s) => s.w, -1, false, (v) => v + '승'], ['탈삼진', P.pit, (s) => s.so, -1, false, (v) => v + '개'], ['세이브', P.pit, (s) => s.sv, -1, false, (v) => v + '개']]
      .map(([name, list, get, dir, q, f]) => { const r = top(list, get, dir, q); return r && { name, id: r.id, who: r.name, team: r.team.id, val: f(get(r)) }; }).filter(Boolean);
  }
  return { best, mvp, titles, batVal, pitVal };
})();

/* ---------- 가을야구 ----------
   KBO 처럼 아래 순위부터 계단식으로 올라간다: 4위-5위 와일드카드 결정전 → 3위와 준플레이오프 → 2위와 플레이오프 → 1위와 한국시리즈.
   와일드카드는 4위가 1승을 안고 시작한다(4위는 1승, 5위는 2승이 필요하다). 시즌이 16경기로 짧아서 준플레이오프와 플레이오프는 3판 2승제, 한국시리즈는 7판 4승제다.
   lg.post = { seeds: [1위..5위 팀id], stage, series: [{ k, hi 윗순위, lo 아랫순위, w: [hi 승수, lo 승수], games: [{ h, a, hs, as }], win }], done, champ, stats: 가을야구 기록, ks: 한국시리즈 기록 } */
const Post = (() => {
  const NAMES = ['와일드카드 결정전', '준플레이오프', '플레이오프', '한국시리즈'], NEED = [2, 2, 2, 4], HOME = ['hh', 'hlh', 'hlh', 'hhlllhh'];
  const mk = (k, hi, lo) => ({ k, hi, lo, w: [k === 0 ? 1 : 0, 0], games: [], win: null });
  function create(lg) {
    const seeds = League.standings(lg).map((r) => r.team.id);
    lg.post = { seeds, stage: 0, series: [mk(0, seeds[3], seeds[4])], done: false, champ: null, stats: {}, ks: {} };
    return lg.post;
  }
  // 시리즈 s 의 다음 경기 (홈은 윗순위 팀부터)
  const game = (s) => { const top = HOME[s.k][s.games.length] !== 'l'; return { h: top ? s.hi : s.lo, a: top ? s.lo : s.hi, hs: null, as: null, post: true, k: s.k, n: s.games.length + 1 }; };
  // 끝난 경기를 적는다. r: { teams: [원정, 홈], R, box, ids }
  function record(lg, r) {
    const P = lg.post, s = P.series[P.stage];
    s.games.push({ h: r.teams[1], a: r.teams[0], hs: r.R[1], as: r.R[0] });
    const win = r.R[1] > r.R[0] ? r.teams[1] : r.teams[0], i = win === s.hi ? 0 : 1;
    if (++s.w[i] >= NEED[s.k]) s.win = win;
    if (r.box) { Stats.merge(P, r); if (s.k === 3) { const K = { stats: P.ks }; Stats.merge(K, r); P.ks = K.stats; } }
  }
  // 내 다음 경기. 그 전까지 다른 팀끼리의 시리즈는 자동으로 치른다. 가을야구가 끝났으면 null
  function next(lg, me) {
    const P = lg.post;
    for (let guard = 0; guard < 60 && !P.done; guard++) {
      const s = P.series[P.stage];
      if (s.win) {
        if (P.stage === 3) { P.done = true; P.champ = s.win; P.mvp = Awards.best({ stats: P.ks }, s.win); break; }
        P.stage++; P.series.push(mk(P.stage, P.seeds[3 - P.stage], s.win)); continue;
      }
      const gm = game(s);
      if (gm.h === me || gm.a === me) return gm;
      record(lg, Game.autoGame(gm.a, gm.h, null, 99));
    }
    return null;
  }
  const title = (m) => `${NAMES[m.k]} ${m.n}차전`;
  // 내가 어디까지 올라갔는지: -1 아직 못 이김, 0 와일드카드 통과 … 3 우승 / lost: 내가 진 시리즈
  const mine = (P, me) => ({ champ: P.champ === me, lost: P.series.find((s) => s.win && s.win !== me && (s.hi === me || s.lo === me)) || null, won: P.series.filter((s) => s.win === me).length });
  return { NAMES, NEED, create, next, record, title, mine };
})();

/* ---------- 오늘의 미션 ----------
   날마다 세 가지 (날짜로 정해서 그날은 누구에게나 같다). 목표를 채우면 로비에서 코인을 받는다. 리그와 가을야구 경기에서 한 것만 센다.
   st.daily = { day: '2027-01-02', list: [번호], n: [한 만큼], got: [받았는지], all: 세 개를 다 받은 덤을 받았는지 } */
const Daily = (() => {
  const POOL = [
    ['hit', 5, 100, '안타 5개 치기'], ['hit', 8, 150, '안타 8개 치기'], ['hr', 1, 120, '홈런 1개 치기'], ['hr', 2, 200, '홈런 2개 치기'], ['xb', 2, 120, '2루타나 3루타 2개 치기'],
    ['run', 4, 120, '점수 4점 내기'], ['bb', 2, 100, '볼넷 2개 고르기'], ['k', 5, 120, '삼진 5개 잡기'], ['k', 8, 170, '삼진 8개 잡기'], ['zero', 4, 140, '점수를 안 주고 수비 4번 끝내기'],
    ['win', 1, 150, '경기 1번 이기기'], ['sb', 1, 130, '도루 1번 성공하기'], ['bunt', 1, 130, '번트 1번 성공하기'], ['play', 1, 80, '경기 1번 끝까지 하기'], ['up', 2, 80, '선수 능력치 2번 올리기'],
  ];
  const ALL = 150;
  const dayOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  // 그날의 미션 세 개: 종류가 겹치지 않게
  function choose(day) {
    const r = seeded(Number(day.replace(/-/g, ''))), out = [];
    for (let i = 0; i < 5; i++) r();
    while (out.length < 3) { const i = Math.floor(r() * POOL.length); if (!out.some((j) => POOL[j][0] === POOL[i][0])) out.push(i); }
    return out;
  }
  function get() {
    const st = Store.state, day = dayOf(new Date());
    if (!st.daily || st.daily.day !== day || !st.daily.list.every((i) => POOL[i])) st.daily = { day, list: choose(day), n: [0, 0, 0], got: [false, false, false], all: false };
    return st.daily;
  }
  const view = () => { const D = get(); return D.list.map((i, k) => ({ text: POOL[i][3], goal: POOL[i][1], coin: POOL[i][2], n: Math.min(D.n[k], POOL[i][1]), done: D.n[k] >= POOL[i][1], got: D.got[k] })); };
  // 무엇을 몇 번 했다고 센다 → 이번에 목표를 채운 미션의 글들
  function count(key, by = 1) {
    const D = get(), made = [];
    D.list.forEach((i, k) => { const [q, goal, , text] = POOL[i]; if (q !== key || !by) return; const was = D.n[k] >= goal; D.n[k] += by; if (!was && D.n[k] >= goal) made.push(text); });
    return made;
  }
  // 받을 수 있는 미션을 받는다 → 받은 코인
  function claim(k) {
    const D = get(), v = view()[k]; if (!v || !v.done || v.got) return 0;
    D.got[k] = true; let sum = v.coin;
    if (D.got.every(Boolean) && !D.all) { D.all = true; sum += ALL; }
    Store.state.coins += sum; Store.save(true); return sum;
  }
  const ready = () => view().filter((v) => v.done && !v.got).length;
  return { ALL, POOL, choose, get, view, count, claim, ready };
})();
