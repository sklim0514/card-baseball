// stats.js — 기록: 타석과 투구의 결과를 쌓고, 타율·방어율 같은 지표를 계산한다
'use strict';

const Stats = (() => {
  // 타자 한 줄: [경기, 타석, 타수, 안타, 2루타, 3루타, 홈런, 타점, 득점, 볼넷, 삼진]
  // 투수 한 줄: [경기, 아웃, 피안타, 실점, 자책점, 볼넷, 탈삼진, 피홈런, 승, 패]
  const BN = 11, PN = 10;
  const zeros = (n) => Array.from({ length: n }, () => 0);
  const drop = (list, who) => { const k = list.indexOf(who); if (k >= 0) list.splice(k, 1); };

  /* ----- 한 경기의 기록지 (경기 저장에 함께 들어간다) -----
     bat[팀][타순] · pit[팀] · ue[팀]: 지금 누상에 있는 주자 가운데 실책으로 나간 타순 (이 주자가 들어오면 비자책) */
  const newBox = () => ({ bat: [0, 1].map(() => Array.from({ length: 9 }, () => zeros(BN))), pit: [zeros(PN), zeros(PN)], ue: [[], []] });
  // t 공격 팀(0 원정 · 1 홈), i 타순(0~8)
  function strikeout(box, t, i) {
    const b = box.bat[t][i], p = box.pit[1 - t];
    b[1]++; b[2]++; b[10]++; p[1]++; p[6]++; drop(box.ue[t], i);
  }
  // scorer: 밀어내기로 들어온 3루 주자의 타순 (없으면 null)
  function walk(box, t, i, scorer) {
    const b = box.bat[t][i], p = box.pit[1 - t], ue = box.ue[t];
    b[1]++; b[9]++; p[5]++; drop(ue, i);
    if (scorer != null) { box.bat[t][scorer][8]++; b[7]++; p[3]++; if (!ue.includes(scorer)) p[4]++; drop(ue, scorer); }
  }
  // 인플레이 타구의 결과 (game.js 의 resolveBall 이 만든 res)
  function play(box, t, i, res) {
    const b = box.bat[t][i], p = box.pit[1 - t], ue = box.ue[t], moves = res.moves || [];
    drop(ue, i);
    b[1]++; if (!res.sac) b[2]++;
    if (res.type === 'HIT' || res.type === 'HR') {
      b[3]++; p[2]++;
      if (res.type === 'HR') { b[6]++; p[7]++; } else if (res.nb === 2) b[4]++; else if (res.nb >= 3) b[5]++;
    }
    p[1] += res.outs || 0;
    moves.forEach((m) => { if (m.out) drop(ue, m.who); });
    if (res.runs > 0) {
      moves.forEach((m) => {
        if (m.out || !(m.to >= 4)) return;
        box.bat[t][m.who][8]++; p[3]++;
        if (res.type !== 'E' && !ue.includes(m.who)) p[4]++;   // 실책이 낀 플레이에서 난 점수와, 실책으로 나간 주자의 득점은 자책점이 아니다
        drop(ue, m.who);
      });
      if (res.type !== 'E' && !res.dp) b[7] += res.runs;        // 실책과 병살타에는 타점을 주지 않는다
    }
    if (res.type === 'E' && !ue.includes(i)) ue.push(i);
  }
  const halfEnd = (box) => { box.ue = [[], []]; };
  const idsOf = (g) => g.ros.map((r) => ({ bat: r.batters.map((x) => x.id), pit: r.pitcher.id }));

  /* ----- 시즌 기록 (리그 저장에 들어간다): stats[팀id] = { g, bat: { 선수id: 줄 }, pit: { 선수id: 줄 } } ----- */
  // gm: { teams: [원정, 홈], ids: idsOf(경기), box, R }
  function merge(lg, gm) {
    if (!lg || !gm || !gm.box || !gm.ids) return;
    const all = lg.stats || (lg.stats = {});
    for (let t = 0; t < 2; t++) {
      const T = all[gm.teams[t]] || (all[gm.teams[t]] = { g: 0, bat: {}, pit: {} });
      T.g++;
      gm.box.bat[t].forEach((row, i) => {
        if (!row[1]) return;
        const id = gm.ids[t].bat[i], a = T.bat[id] || (T.bat[id] = zeros(BN));
        a[0]++; for (let k = 1; k < BN; k++) a[k] += row[k];
      });
      const row = gm.box.pit[t], id = gm.ids[t].pit, a = T.pit[id] || (T.pit[id] = zeros(PN)), d = gm.R[t] - gm.R[1 - t];
      a[0]++; for (let k = 1; k < 8; k++) a[k] += row[k];
      if (d > 0) a[8]++; else if (d < 0) a[9]++;
    }
  }

  /* ----- 계산 ----- */
  // 타율 = 안타 ÷ 타수 · 출루율 = (안타 + 볼넷) ÷ 타석 · 장타율 = 루타 ÷ 타수 · OPS = 출루율 + 장타율
  function bat(a) {
    const [g, pa, ab, h, d, t, hr, rbi, r, bb, so] = a || zeros(BN), tb = h + d + 2 * t + 3 * hr;
    const obp = pa ? (h + bb) / pa : null, slg = ab ? tb / ab : null;
    return { g, pa, ab, h, d, t, hr, rbi, r, bb, so, avg: ab ? h / ab : null, obp, slg, ops: obp == null || slg == null ? null : obp + slg };
  }
  // 방어율(평균자책점) = 자책점 × 9 ÷ 이닝 · WHIP = (볼넷 + 피안타) ÷ 이닝
  function pit(a) {
    const [g, outs, h, r, er, bb, so, hr, w, l] = a || zeros(PN);
    return { g, outs, h, r, er, bb, so, hr, w, l, era: outs ? er * 27 / outs : null, whip: outs ? (bb + h) * 3 / outs : null, k9: outs ? so * 27 / outs : null };
  }
  const sum = (rows, n) => rows.reduce((acc, a) => { for (let k = 0; k < n; k++) acc[k] += a[k]; return acc; }, zeros(n));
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
    const r = rosters[teamId] || (rosters[teamId] = cpuRoster(teamId)), p = r.batters.concat(r.pitcher).find((x) => x.id === id);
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
  const plus = (a, row, n) => { const out = (a || zeros(n)).slice(); if (row) { for (let k = 1; k < n; k++) out[k] += row[k] || 0; if (row[1]) out[0]++; } return out; };
  const batOf = (lg, teamId, id, row) => { const T = teamOf(lg, teamId); return bat(plus(T && T.bat[id], row, BN)); };
  const pitOf = (lg, teamId, id, row) => { const T = teamOf(lg, teamId); return pit(plus(T && T.pit[id], row, PN)); };

  /* ----- 적는 법 ----- */
  const f3 = (x) => (x == null ? '-' : x.toFixed(3));     // 타율 0.321
  const f2 = (x) => (x == null ? '-' : x.toFixed(2));     // 방어율 3.45
  const ip = (outs) => `${Math.floor(outs / 3)}${['', '⅓', '⅔'][outs % 3]}`;   // 이닝 12⅓

  return { BN, PN, newBox, strikeout, walk, play, halfEnd, idsOf, merge, bat, pit, team, table, players, batOf, pitOf, nameOf, f3, f2, ip };
})();
