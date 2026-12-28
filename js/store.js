// store.js — 저장(이어하기), 리그 일정과 순위  (소리는 sound.js)
'use strict';

const SAVE_KEY = 'card-baseball-league.save.v1';

const Store = (() => {
  const fresh = () => ({
    v: 1, updatedAt: 0, tutorial: { done: false }, team: null, coins: 0,
    owned: {},        // { 카드id: { up: [0,0,0] } }
    lineup: [],       // 타순 (타자 카드 id 9개)
    starter: null,    // 선발 투수 카드 id
    league: null, game: null, sound: true,
  });
  let state = fresh();

  function load() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (raw) { const s = JSON.parse(raw); if (s && s.v === 1) state = Object.assign(fresh(), s); }
    } catch (e) { /* 저장소를 못 쓰는 환경이면 새로 시작 */ }
    return state;
  }
  function save(now) {
    state.updatedAt = Date.now();
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(state)); } catch (e) { /* 무시 */ }
    queueCloud(now);
  }
  function reset() { state = fresh(); save(true); return state; }

  /* ----- 계정 저장 (다른 기기·브라우저에서도 이어하기) ----- */
  let ref = null, cloudOK = false, writing = false, dirty = false, lastWrite = 0, timer = 0;
  async function initCloud(shouldAdopt, onAdopted) {
    try {
      if (!window.claude || !window.claude.use) return;
      const [db, user] = await Promise.all([window.claude.use('db'), window.claude.use('user')]);
      if (!db || !user) return;
      const id = await user.id();
      if (!id) return;
      ref = db.doc('data/users/' + id + '/save');
      let unsub = null, done = false;
      const stop = () => { done = true; if (unsub) unsub(); };
      unsub = ref.onSnapshot((snap) => {
        // 서버가 확인해 준 내용만 믿는다 (임시 사본은 건너뜀)
        if (done || (snap.metadata && snap.metadata.fromCache)) return;
        setTimeout(stop, 0);
        cloudOK = true;
        let remote = null;
        if (snap.exists) { try { const d = snap.data(); if (d && d.json) remote = JSON.parse(d.json); } catch (e) { remote = null; } }
        if (remote && remote.v === 1 && remote.updatedAt > state.updatedAt + 1500 && shouldAdopt(remote)) {
          state = Object.assign(fresh(), remote);
          try { localStorage.setItem(SAVE_KEY, JSON.stringify(state)); } catch (e) { /* 무시 */ }
          onAdopted();
        } else if (state.team) queueCloud(true);
      }, () => { ref = null; });
      if (done && unsub) unsub();
    } catch (e) { ref = null; }
  }
  function queueCloud(now) {
    if (!ref || !cloudOK || !state.team) return;
    dirty = true;
    if (writing) return;
    clearTimeout(timer);
    timer = setTimeout(flush, now ? 0 : Math.max(300, 5000 - (Date.now() - lastWrite)));
  }
  async function flush() {
    if (!ref || writing || !dirty) return;
    writing = true; dirty = false;
    try { await ref.set({ v: 1, updatedAt: state.updatedAt, json: JSON.stringify(state) }); }
    catch (e) { if (!e || e.code !== 'unavailable') ref = null; }
    writing = false; lastWrite = Date.now();
    if (dirty) queueCloud(false);
  }

  /* ----- 카드 ----- */
  // 강화 수치를 더한 실제 능력치를 가진 선수
  function live(id) {
    const c = cardById(id), up = (state.owned[id] && state.owned[id].up) || [0, 0, 0];
    return { id: c.id, name: c.name, no: c.no, hand: c.hand, kind: c.kind, g: c.g, pitches: c.pitches, s: c.s.map((v, i) => Math.min(100, v + (up[i] || 0))) };
  }
  const upgradeCost = (v) => 40 + Math.max(0, Math.floor((v - 40) / 10)) * 20;
  function upgrade(id, i) {
    const p = live(id), cost = upgradeCost(p.s[i]);
    if (p.s[i] >= 100 || state.coins < cost) return false;
    state.coins -= cost; state.owned[id].up[i]++; save(true); return true;
  }
  function grantPack(ids) {
    ids.forEach((id) => { if (!state.owned[id]) state.owned[id] = { up: [0, 0, 0] }; });
    const bats = ids.filter((id) => cardById(id).kind === 'bat');
    // 타순 자동 구성: 발 빠른 타자가 1~2번, 장타자가 3~5번
    const by = (i) => (a, b) => cardById(b).s[i] - cardById(a).s[i];
    const speed = bats.slice().sort(by(2)), top = speed.slice(0, 2);
    const rest = bats.filter((id) => !top.includes(id)).sort(by(0));
    state.lineup = [...top, ...rest];
    state.starter = ids.find((id) => cardById(id).kind === 'pit');
  }

  return { get state() { return state; }, load, save, reset, initCloud, live, upgrade, upgradeCost, grantPack };
})();

/* ---------- 리그 ---------- */
const League = (() => {
  function schedule() {
    const rounds = [];
    for (let cyc = 0; cyc < 4; cyc++) {
      let a = [...TEAMS.map((t) => t.id), null];
      for (let r = 0; r < 5; r++) {
        const games = []; let bye = null;
        for (let i = 0; i < 3; i++) {
          const x = a[i], y = a[5 - i];
          if (x === null || y === null) { bye = x || y; continue; }
          const flip = (cyc + r + i) % 2 === 0;
          games.push({ h: flip ? x : y, a: flip ? y : x, hs: null, as: null });
        }
        rounds.push({ games, bye });
        a = [a[0], a[5], a[1], a[2], a[3], a[4]];
      }
    }
    return rounds;
  }
  function create(season) {
    const rec = {};
    TEAMS.forEach((t) => { rec[t.id] = { w: 0, l: 0, d: 0, rs: 0, ra: 0, st: '', sn: 0 }; });
    return { season, ri: 0, rounds: schedule(), rec, done: false };
  }
  function apply(lg, gm) {
    const H = lg.rec[gm.h], A = lg.rec[gm.a];
    H.rs += gm.hs; H.ra += gm.as; A.rs += gm.as; A.ra += gm.hs;
    const upd = (r, t) => { r[t === 'W' ? 'w' : t === 'L' ? 'l' : 'd']++; if (r.st === t) r.sn++; else { r.st = t; r.sn = 1; } };
    if (gm.hs > gm.as) { upd(H, 'W'); upd(A, 'L'); } else if (gm.hs < gm.as) { upd(H, 'L'); upd(A, 'W'); } else { upd(H, 'D'); upd(A, 'D'); }
  }
  function poisson(m) { const L = Math.exp(-m); let k = 0, p = 1; do { k++; p *= Math.random(); } while (p > L); return k - 1; }
  function sim(gm) {
    const sh = teamById(gm.h).str + 1.5, sa = teamById(gm.a).str;
    gm.hs = poisson(clamp(4.3 + (sh - sa) * 0.09, 1.5, 9)); gm.as = poisson(clamp(4.3 + (sa - sh) * 0.09, 1.5, 9));
  }
  // 내 다음 경기를 돌려준다. 그 전까지 남은 다른 팀 경기는 자동 진행. 시즌이 끝났으면 null
  function advance(lg, me) {
    while (lg.ri < lg.rounds.length) {
      const rd = lg.rounds[lg.ri], mine = rd.games.find((x) => x.h === me || x.a === me);
      if (mine && mine.hs === null) return mine;
      rd.games.forEach((x) => { if (x.hs === null) { sim(x); apply(lg, x); } });
      lg.ri++;
    }
    lg.done = true; return null;
  }
  function report(lg, me, hs, as) {
    const mine = lg.rounds[lg.ri].games.find((x) => x.h === me || x.a === me);
    mine.hs = hs; mine.as = as; apply(lg, mine);
    return advance(lg, me);
  }
  // KBO 방식: 승률 = 승 ÷ (승 + 패), 무승부는 계산에서 제외
  function standings(lg) {
    const rows = TEAMS.map((t) => {
      const r = lg.rec[t.id], dec = r.w + r.l;
      return { team: t, ...r, g: r.w + r.l + r.d, pct: dec ? r.w / dec : 0 };
    });
    rows.sort((a, b) => b.pct - a.pct || (b.w - b.l) - (a.w - a.l) || (b.rs - b.ra) - (a.rs - a.ra) || b.rs - a.rs);
    const top = rows[0];
    rows.forEach((r, i) => { r.rank = i + 1; r.gb = ((top.w - r.w) + (r.l - top.l)) / 2; });
    return rows;
  }
  const myGamesLeft = (lg, me) => lg.rounds.slice(lg.ri).reduce((n, rd) => n + rd.games.filter((x) => (x.h === me || x.a === me) && x.hs === null).length, 0);
  return { create, advance, report, standings, myGamesLeft };
})();
