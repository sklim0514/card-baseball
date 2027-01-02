// store.js — 저장(이어하기), 리그 일정과 순위  (소리는 sound.js)
'use strict';

const SAVE_KEY = 'card-baseball-league.save.v1';
const SYNC_KEY = 'card-baseball-league.sync.v1';          // 이 기기의 사본이 누구 것이고, 서버의 어느 판에서 이어진 것인지
const OLD_KEY = 'card-baseball-league.save.before-login'; // 로그인이 생기기 전 이 기기에만 있던 게임 (지우지 않고 남겨 둔 것)

const Store = (() => {
  const fresh = () => ({
    v: 1, updatedAt: 0, nick: '', tutorial: { done: false }, team: null, coins: 0,
    owned: {},        // { 카드id: { up: [0,0,0] } }
    lineup: [],       // 타순 (타자 카드 id 9개)
    starter: null,    // 선발 투수 카드 id
    closer: null,     // 마무리 투수 카드 id (정하지 않았으면 불펜에서 가장 좋은 투수가 맡는다)
    league: null, game: null, sound: true, flat: false,      // flat: 2D 화면으로 보기 (기본은 3D)
    level: 'normal',  // 난이도: 'easy' 쉬움 · 'normal' 보통 · 'hard' 어려움
    replay: true,     // 홈런과 좋은 수비의 다시보기
    champs: [],       // 한국시리즈에서 우승한 시즌들
    daily: null,      // 오늘의 미션 (season.js 의 Daily)
    benchGift: false, // 후보 선수 선물(후보 타자 2명 · 후보 투수 2명)을 받았는지
    coinGift: false,  // Claude 안(아티팩트)에서 주는 코인 선물을 받았는지
    giftsTaken: [],   // 선물함에서 이미 받은 선물의 id (같은 선물을 두 번 받지 않게)
  });
  let state = fresh();
  // 로그인 방식(서버 저장)을 쓰는지. 설정이 비어 있거나 Claude 안이면 예전처럼 이 기기에 저장한다
  const online = () => typeof Cloud !== 'undefined' && Cloud.enabled();
  const read = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };

  function load() {
    const s = read(SAVE_KEY);
    if (online()) {
      // 이 기기의 사본은 로그인한 사람의 것일 때만 쓴다
      const u = Cloud.user(), m = read(SYNC_KEY);
      if (u && m && m.uid === u.uid && s && s.v === 1) { state = Object.assign(fresh(), s); meta = m; }
      else { state = fresh(); meta = null; }
    } else if (s && s.v === 1) state = Object.assign(fresh(), s);
    return state;
  }
  function save(now) {
    state.updatedAt = Date.now();
    if (online()) {
      if (!meta) return;                       // 로그인 전에는 저장할 곳이 없다
      meta.dirty = true; keepLocal(); queuePush(now);
      return;
    }
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(state)); } catch (e) { /* 무시 */ }
    queueCloud(now);
  }
  function reset() { const nick = state.nick; state = fresh(); state.nick = nick; save(true); return state; }
  function setNick(nick) { state.nick = nick; save(true); }
  // 관리자: 이 아이디로 로그인한 사람은 자기 코인을 마음대로 정할 수 있다 (2026-12-30 에 부탁받은 것).
  // 아이디는 가입할 때 하나뿐임을 서버가 지켜 준다. 코인은 자기 저장 안의 숫자라서, 여기서 바꾸는 것은 관리자 자신의 코인뿐이다
  const ADMIN_IDS = ['joonbro0514'], COIN_MAX = 99999999;
  const isAdmin = () => { const u = online() ? Cloud.user() : null; return !!(u && meta && ADMIN_IDS.includes(u.id)); };
  function setCoins(n) {
    n = Math.round(Number(n));
    if (!isAdmin() || !Number.isFinite(n)) return false;
    state.coins = Math.max(0, Math.min(COIN_MAX, n)); save(true);
    return true;
  }

  /* ----- 선물함 -----
     관리자가 서버의 선물함(gifts/all 은 모두에게, gifts/{고유번호} 는 한 사람에게)에 선물을 적어 두면,
     받는 사람의 기기가 로비에서 그것을 읽어 온다. 코인이 든 선물은 "수령"을 눌러야 들어오고,
     코인을 줄이는 조정(한 사람에게만 보낼 수 있다)은 읽는 즉시 반영한다. 받은 선물의 id 는 저장에 적어 둔다 */
  const GIFT_KEEP = 30, GIFT_MAX = 1000000;   // 문서 하나에 남겨 두는 선물 수 (넘치면 오래된 것부터 사라진다), 선물 하나의 코인 한도
  let inbox = { uid: '', all: [], mine: [], at: 0 };   // 마지막으로 읽어 온 선물함 (누구 것인지도 적어 둔다)
  function cleanGift(g) {
    if (!g || typeof g.id !== 'string' || !g.id || g.id.length > 40) return null;
    const coins = Math.round(Number(g.coins));
    if (!Number.isFinite(coins) || !coins || Math.abs(coins) > GIFT_MAX) return null;
    return { id: g.id, coins, title: String(g.title == null ? '' : g.title).slice(0, 20), at: Number(g.at) || 0 };
  }
  const cleanList = (a) => a.map(cleanGift).filter(Boolean);
  // 아직 받지 않은 선물 (새것부터)
  function pendingGifts() {
    const u = online() ? Cloud.user() : null;
    if (!u || inbox.uid !== u.uid) return [];
    const taken = new Set(state.giftsTaken || []);
    return inbox.all.concat(inbox.mine).filter((g) => g.coins > 0 && !taken.has(g.id)).sort((a, b) => b.at - a.at);
  }
  // 선물함을 서버에서 읽어 온다 (1분에 한 번만, force 면 바로)
  // → { pending: 받을 선물들, cut: 이번에 줄어든 코인 } | { wait: true } (아직 서버의 게임을 확인하는 중이다) | null (읽지 못했다)
  let giftTry = 0;   // 마지막으로 서버에 물어본 때 (읽지 못했을 때도 1분은 쉰다: 서버 규칙이 예전 것이면 매번 거절당하니까)
  async function checkGifts(force) {
    const u = online() ? Cloud.user() : null;
    if (!u || !state.team) return null;
    if (!meta || !pulled) return { pending: [], cut: 0, wait: true };
    if (!force && inbox.uid === u.uid && Date.now() - inbox.at < 60000) return { pending: pendingGifts(), cut: 0 };
    if (!force && Date.now() - giftTry < 60000) return null;
    giftTry = Date.now();
    let all, mine;
    try { [all, mine] = await Promise.all([Cloud.gifts('all'), Cloud.gifts(u.uid)]); } catch (e) { return null; }
    const still = Cloud.user();
    if (!still || still.uid !== u.uid || !meta) return null;
    inbox = { uid: u.uid, all: cleanList(all.list).filter((g) => g.coins > 0), mine: cleanList(mine.list), at: Date.now() };
    const taken = new Set(state.giftsTaken || []);
    let cut = 0, changed = false;
    inbox.mine.forEach((g) => {
      if (g.coins > 0 || taken.has(g.id)) return;
      const before = state.coins;
      state.coins = Math.max(0, state.coins + g.coins); cut += before - state.coins;
      taken.add(g.id); changed = true;
    });
    // 선물함에서 사라진 선물의 id 는 더 기억할 필요가 없다
    const live = new Set(inbox.all.concat(inbox.mine).map((g) => g.id));
    const next = [...taken].filter((id) => live.has(id));
    if (changed || next.length !== (state.giftsTaken || []).length) { state.giftsTaken = next; save(true); }
    return { pending: pendingGifts(), cut };
  }
  // 선물 하나를 받는다 (수령 버튼) → 받은 선물 | null
  function claimGift(id) {
    const g = pendingGifts().find((x) => x.id === id);
    if (!g || !meta) return null;
    state.coins = Math.min(COIN_MAX, state.coins + g.coins);
    state.giftsTaken = (state.giftsTaken || []).concat(id); save(true);
    return g;
  }
  /* 관리자가 하는 일: 사람 찾기(읽기만), 선물 보내기 · 거두기.  who 는 'all' 또는 받는 사람의 고유번호 */
  function adminOnly() { if (!isAdmin()) throw fail('denied'); }
  const whoOK = (who) => typeof who === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(who);
  async function adminFind(id) {
    adminOnly();
    const r = await Cloud.findSave(id);
    if (!r) return null;
    const sv = r.save || {};
    return { uid: r.uid, id: r.id, nick: r.nick, updatedAt: r.updatedAt, coins: Number(sv.coins) || 0, team: sv.team || null, taken: Array.isArray(sv.giftsTaken) ? sv.giftsTaken : [] };
  }
  async function adminList() { adminOnly(); return Cloud.listSaves(100); }
  async function adminGifts(who) { adminOnly(); if (!whoOK(who)) throw fail('rejected'); return cleanList((await Cloud.gifts(who)).list).sort((a, b) => b.at - a.at); }
  // 목록을 읽고 고쳐서 다시 적는다. 그 사이 목록이 달라졌으면 한 번 더 해 본다
  async function editGifts(who, change) {
    adminOnly();
    if (!whoOK(who)) throw fail('rejected');
    for (let i = 0; ; i++) {
      const cur = await Cloud.gifts(who);
      try { await Cloud.putGifts(who, change(cleanList(cur.list)).slice(-GIFT_KEEP), cur.rev); return; }
      catch (e) { if (e.code !== 'conflict' || i) throw e; }
    }
  }
  // 선물을 보낸다. coins 가 0보다 작으면 코인을 줄이는 조정이고, 한 사람에게만 보낼 수 있다 → 보낸 선물
  async function adminSend(who, coins, title) {
    coins = Math.round(Number(coins));
    if (!Number.isFinite(coins) || !coins || Math.abs(coins) > GIFT_MAX || (who === 'all' && coins < 0)) throw fail('bad-amount');
    const g = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 8), coins, title: String(title || '').trim().slice(0, 20) || (coins > 0 ? '관리자 선물' : '코인 조정'), at: Date.now() };
    await editGifts(who, (list) => list.concat(g));
    return g;
  }
  // 보낸 선물을 거둔다 (아직 받지 않은 사람은 더 받을 수 없게 된다)
  async function adminRecall(who, id) { await editGifts(who, (list) => list.filter((g) => g.id !== id)); }

  /* ----- 로그인 계정의 서버 저장 -----
     서버에 있는 저장이 기준이다. 이 기기에는 사본을 두어, 인터넷이 잠깐 끊겨도 경기가 이어지고
     아직 못 올린 내용을 다시 올릴 수 있게 한다. 로그아웃하면 사본도 지운다. */
  const GAP = 30000;                           // 경기 중 저장은 30초에 한 번만 서버로 (무료 한도 아끼기)
  let meta = null;                             // { uid, rev: 바탕이 된 서버 판, dirty: 아직 못 올린 내용이 있는지, sent: 마지막으로 보낸 시각표 }
  let pulled = false, fault = '', busy = false, lastSync = 0, lastPush = 0, holdUntil = 0, pushTimer = 0, dueAt = 0;
  let chain = Promise.resolve();
  const run = (job) => { const p = chain.then(job); chain = p.then(() => {}, () => {}); return p; };  // 서버 일은 한 번에 하나씩
  const fail = (code) => Object.assign(new Error(code), { code });
  function keepLocal() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(state)); if (meta) localStorage.setItem(SYNC_KEY, JSON.stringify(meta)); } catch (e) { /* 무시 */ }
  }
  // 로그인이 생기기 전에 이 기기에만 저장해 둔 게임
  function legacy() {
    try { if (localStorage.getItem(SYNC_KEY)) return null; } catch (e) { return null; }
    const s = read(SAVE_KEY);
    return s && s.v === 1 && s.team ? s : null;
  }
  // 계정의 게임에 밀려 따로 둔, 로그인 전 이 기기의 게임
  function aside() { const s = read(OLD_KEY); return s && s.v === 1 && s.team ? s : null; }
  // 둘 중 하나를 고른다: yes면 그 게임을 계정의 게임으로 삼고(서버에도 올라간다), 아니면 버린다
  function settleAside(yes) {
    const s = aside();
    try { localStorage.removeItem(OLD_KEY); } catch (e) { /* 무시 */ }
    if (!yes || !s || !meta) return false;
    const nick = state.nick;
    state = Object.assign(fresh(), s); state.nick = nick; save(true);
    return true;
  }
  // 서버에 내 저장이 없을 때: 이 기기에 있는 것(없으면 새 게임)으로 시작해 서버에 올린다
  function startHere(u, rev, nick) {
    let kind = 'device';
    if (!(meta && meta.uid === u.uid)) { const old = legacy(); state = Object.assign(fresh(), old || {}); kind = old ? 'moved' : 'new'; }
    if (nick) state.nick = nick;
    state.updatedAt = Date.now();
    meta = { uid: u.uid, rev: rev || null, dirty: true, sent: 0 };
    pulled = true; keepLocal(); queuePush(true);
    return kind;
  }
  // 서버 저장과 이 기기의 사본을 맞춘다 → 'same' 그대로 | 'server' 서버 것으로 바꿈 | 'device'·'moved'·'new' 이 기기 것으로 시작
  async function sync(o = {}) {
    const u = Cloud.user();
    if (!u) throw fail('session');
    const remote = await Cloud.load();
    const still = Cloud.user();
    if (!still || still.uid !== u.uid) throw fail('session');
    pulled = true; fault = ''; lastSync = Date.now();
    const mine = !!(meta && meta.uid === u.uid);
    if (mine && meta.rev === remote.rev) {                     // 서버는 내가 마지막으로 본 그대로다
      if (o.conflict) { fault = 'rejected'; return 'stuck'; }
      if (meta.dirty) queuePush(true);
      return 'same';
    }
    if (mine && remote.save && meta.sent && remote.save.updatedAt === meta.sent) {
      // 답을 못 받았을 뿐, 내가 보낸 것이 이미 서버에 올라가 있었다
      meta.rev = remote.rev; meta.dirty = state.updatedAt !== meta.sent; keepLocal();
      if (meta.dirty) queuePush(true);
      return 'same';
    }
    if (remote.save) {                                         // 서버에 처음 보는 저장이 있다 → 서버가 기준
      const old = legacy();
      if (old && !mine && !remote.save.team) {
        // 다만 계정에는 아직 팀도 안 고른 빈 게임뿐이고, 이 기기에는 로그인 전에 하던 게임이 있으면 그 게임을 계정으로 옮긴다
        state = Object.assign(fresh(), old); state.nick = remote.save.nick || o.nick || ''; state.updatedAt = Date.now();
        meta = { uid: u.uid, rev: remote.rev, dirty: true, sent: 0 };
        keepLocal(); queuePush(true);
        return 'moved';
      }
      if (old) { try { localStorage.setItem(OLD_KEY, JSON.stringify(old)); } catch (e) { /* 무시 */ } }
      state = Object.assign(fresh(), remote.save);
      meta = { uid: u.uid, rev: remote.rev, dirty: false, sent: 0 };
      keepLocal();
      return 'server';
    }
    return startHere(u, remote.rev, o.nick);
  }
  function queuePush(now) {
    if (!meta || !meta.dirty || !Cloud.user()) return;
    if (!pulled) return refresh();             // 서버 것을 한 번도 못 봤으면 그것부터 (빈 게임으로 덮어쓰지 않게)
    const t = Date.now(), due = Math.max(holdUntil, t + (now ? 1500 : Math.max(1500, GAP - (t - lastPush))));
    if (pushTimer && dueAt <= due) return;
    clearTimeout(pushTimer); dueAt = due;
    pushTimer = setTimeout(() => { pushTimer = 0; run(() => push()).catch(() => {}); }, Math.max(0, due - t));
  }
  async function push(o = {}) {
    const u = Cloud.user();
    if (!meta || !meta.dirty || !pulled || !u || meta.uid !== u.uid) return false;
    const m = meta, sent = state.updatedAt;
    m.sent = sent; keepLocal();
    try {
      const rev = await Cloud.store(state, m.rev, o);
      lastPush = Date.now(); fault = '';
      if (meta === m) { m.rev = rev; m.dirty = state.updatedAt !== sent; keepLocal(); if (m.dirty) queuePush(false); }
      return true;
    } catch (e) {
      lastPush = Date.now();
      if (e.code === 'conflict') {
        // 그 사이 다른 기기가 저장했다 → 덮어쓰지 않고 서버 것을 확인한다
        try { if ((await sync({ conflict: true })) === 'server' && api.onServer) api.onServer(); }
        catch (e2) { fault = e2.code || 'server'; }
        return false;
      }
      fault = e.code || 'server';
      if (fault === 'busy') holdUntil = Date.now() + 600000;
      if (fault === 'network' || fault === 'server') setTimeout(() => queuePush(true), 20000);
      return false;
    }
  }
  // 앱을 열 때, 화면으로 돌아올 때, 인터넷이 돌아왔을 때: 다른 기기에서 더 진행했는지 서버에 물어본다
  function refresh(force) {
    if (!online() || !Cloud.user() || busy) return;
    if (!force && Date.now() - lastSync < 20000) return;
    busy = true; lastSync = Date.now();
    run(() => sync())
      .then((r) => { if (r === 'server' && api.onServer) api.onServer(); }, (e) => { if (e && e.code !== 'session') fault = e.code || 'server'; })
      .then(() => { busy = false; });
  }
  // 화면이 가려질 때: 아직 못 올린 것을 바로 올린다
  function pushNow() {
    if (!online() || !meta || !meta.dirty || !pulled || !Cloud.user()) return;
    clearTimeout(pushTimer); pushTimer = 0;
    run(() => push({ keepalive: true })).catch(() => {});
  }
  // 로그인한 뒤 서버의 저장을 가져온다. 못 가져오면 이 기기에 내 사본이 있을 때만 그것으로 이어 간다
  async function attach() {
    try { return await run(() => sync()); }
    catch (e) {
      const u = Cloud.user();
      if (u && meta && meta.uid === u.uid) { fault = e.code || 'server'; return 'offline'; }
      throw e;
    }
  }
  async function signIn(id, pw) {
    await Cloud.signIn(id, pw);
    pulled = false; fault = ''; load();
    try { return await attach(); } catch (e) { Cloud.signOut(); state = fresh(); meta = null; throw e; }
  }
  async function signUp(id, pw, nick) {
    const u = await Cloud.signUp(id, pw);
    fault = '';
    return startHere(u, null, nick);           // 새 계정이라 서버에 저장이 없다
  }
  // 로그아웃: 못 올린 내용이 남아 있으면 false (force면 버리고 나간다). 이 기기의 사본은 지운다
  async function signOut(force) {
    if (!force && meta && meta.dirty) {
      try { await run(async () => { if (!pulled) await sync(); await push(); }); } catch (e) { /* 아래에서 확인 */ }
      if (meta && meta.dirty) return false;
    }
    clearTimeout(pushTimer); pushTimer = 0;
    Cloud.signOut();
    try { localStorage.removeItem(SAVE_KEY); localStorage.removeItem(SYNC_KEY); } catch (e) { /* 무시 */ }
    state = fresh(); meta = null; pulled = false; fault = ''; inbox = { uid: '', all: [], mine: [], at: 0 }; giftTry = 0;
    return true;
  }
  // 계정 창에 보여 줄 저장 상태
  function status() {
    if (!meta) return 'none';
    if (!meta.dirty) return 'saved';
    if (fault === 'denied' || fault === 'rejected' || fault === 'not-ready' || fault === 'busy') return 'error';
    return fault || !pulled ? 'waiting' : 'pending';
  }
  if (typeof Cloud !== 'undefined') Cloud.onSessionEnd = () => { if (api.onSignedOut) api.onSignedOut(); };

  /* ----- Claude 안에서 열었을 때의 계정 저장 ----- */
  let ref = null, cloudOK = false, writing = false, dirty = false, lastWrite = 0, timer = 0;
  // 저장해 둔 게임을 확인했는지 (확인할 곳이 없을 때도 참). 그 전에 선물을 주면 이 기기의 옛 사본이 "더 새것"이 되어
  // 저장해 둔 게임을 덮어쓸 수 있으므로, 선물(후보 선수 · 코인)은 이것을 기다렸다가 준다
  let settled = false;
  function settle() { if (settled) return; settled = true; if (api.onSettled) { try { api.onSettled(); } catch (e) { /* 무시 */ } } }
  async function initCloud(shouldAdopt, onAdopted) {
    try {
      if (!window.claude || !window.claude.use) return settle();
      setTimeout(settle, 8000);   // 끝내 대답이 없으면(인터넷이 끊겼을 때) 더 기다리지 않는다
      const [db, user] = await Promise.all([window.claude.use('db'), window.claude.use('user')]);
      if (!db || !user) return settle();
      const id = await user.id();
      if (!id) return settle();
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
        settle();
      }, () => { ref = null; settle(); });
      if (done && unsub) unsub();
    } catch (e) { ref = null; settle(); }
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
  // 후보 선수 선물: 아직 없는 카드에서 후보 타자 2명과 후보 투수 2명을 한 번만 준다 (경기 중에 바꿔 넣을 선수가 있어야 하니까). 받은 카드 id 들
  function giftBench() {
    if (state.benchGift || !state.starter) return [];
    const ids = drawBenchGift(state.owned, 2, 2);
    ids.forEach((id) => { state.owned[id] = { up: [0, 0, 0] }; });
    state.benchGift = true; save(true);
    return ids;
  }
  // 코인 선물: Claude 안(아티팩트)에서 연 게임에만 코인 10000개를 한 번 준다 (2026-12-30 에 부탁받은 것).
  // 인터넷 주소로 여는 게임(로그인 계정)에는 주지 않는다. 받은 코인 수 (안 줬으면 0)
  const ARTIFACT_COINS = 10000;
  function giftCoins() {
    if (!window.claude || state.coinGift || !state.team) return 0;
    state.coins += ARTIFACT_COINS; state.coinGift = true; save(true);
    return ARTIFACT_COINS;
  }
  // 상점: 코인을 내고 선수팩을 사서 바로 내 카드에 더한다 (뜯는 연출은 그 뒤의 일이라, 도중에 꺼도 산 카드는 남는다).
  // 이미 가진 선수는 코인으로 돌려준다 → [{ id, dup, back }], 코인이 모자라면 null
  function buyPack(key) {
    const pack = SHOP_PACKS.find((p) => p.key === key);
    if (!pack || state.coins < pack.price) return null;
    state.coins -= pack.price;
    const got = drawShopPack(pack).map((id) => {
      if (state.owned[id]) { const back = DUP_COINS[cardById(id).g]; state.coins += back; return { id, dup: true, back }; }
      state.owned[id] = { up: [0, 0, 0] };
      return { id, dup: false, back: 0 };
    });
    save(true);
    return got;
  }
  // 타순의 한 자리(0~8)에 내 타자를 넣는다. 이미 타순에 있던 타자면 두 자리를 맞바꾸고, 후보였으면 그 자리의 타자가 후보가 된다
  function setLineup(slot, id) {
    const c = cardById(id);
    if (!c || c.kind !== 'bat' || !state.owned[id] || !(slot >= 0 && slot < state.lineup.length)) return false;
    const from = state.lineup.indexOf(id);
    if (from === slot) return false;
    if (from >= 0) state.lineup[from] = state.lineup[slot];
    state.lineup[slot] = id; save(true);
    return true;
  }
  function setStarter(id) {
    const c = cardById(id);
    if (!c || c.kind !== 'pit' || !state.owned[id] || state.starter === id) return false;
    state.starter = id; save(true);
    return true;
  }
  /* ----- 투수의 역할: 선발 · 중간계투 · 마무리 -----
     선발이 아닌 투수는 불펜이다. 그 가운데 한 명이 마무리 투수이고 나머지는 중간계투다.
     마무리를 따로 정하지 않았으면 불펜에서 가장 좋은 투수가 맡는다 (불펜 투수가 한 명뿐이면 마무리 없이 중간계투다) */
  const statSum = (p) => p.s[0] + p.s[1] + p.s[2];
  // 좋은 순서: 능력치 합(코인으로 올린 것 포함)이 높은 쪽, 같으면 등급이 높은 쪽
  const byBest = (a, b) => statSum(b) - statSum(a) || GRADES[b.g].rank - GRADES[a.g].rank || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const myCards = (kind) => Object.keys(state.owned).filter((id) => { const c = cardById(id); return c && c.kind === kind; }).map(live);
  // 불펜 투수들 (좋은 순서)
  const relievers = () => myCards('pit').filter((p) => p.id !== state.starter).sort(byBest);
  // 마무리 투수의 id (없으면 null)
  function closer() {
    const rel = relievers();
    if (rel.length < 2) return null;
    return rel.some((p) => p.id === state.closer) ? state.closer : rel[0].id;
  }
  const pitRole = (id) => (id === state.starter ? 'starter' : id === closer() ? 'closer' : 'middle');
  // 불펜 투수 한 명을 마무리로 정한다 (그때까지의 마무리는 중간계투가 된다)
  function setCloser(id) {
    const rel = relievers();
    if (rel.length < 2 || !rel.some((p) => p.id === id) || closer() === id) return false;
    state.closer = id; save(true);
    return true;
  }
  /* ----- 자동 라인업 -----
     가진 선수 가운데 좋은 순서로 타자 9명, 선발 투수, 마무리 투수(그다음으로 좋은 투수)를 고른다.
     타순: 힘 좋은 세 명이 3·4·5번(가장 센 타자가 4번), 남은 타자 가운데 발 빠른 두 명이 1·2번, 나머지는 능력치 합 순서로 6~9번 */
  function bestLineup() {
    const by = (i) => (a, b) => b.s[i] - a.s[i] || byBest(a, b);
    const bats = myCards('bat').sort(byBest).slice(0, 9), pits = myCards('pit').sort(byBest);
    const power = bats.slice().sort(by(0)).slice(0, 3);
    const rest = bats.filter((p) => !power.includes(p));
    const fast = rest.slice().sort(by(2)).slice(0, 2);
    const tail = rest.filter((p) => !fast.includes(p)).sort(byBest);
    const order = [fast[0], fast[1], power[1], power[0], power[2], ...tail].filter(Boolean);
    return { lineup: order.map((p) => p.id), starter: pits[0] ? pits[0].id : state.starter, closer: pits.length >= 3 ? pits[1].id : null };
  }
  // 지금 라인업이 자동 라인업과 같은지
  function lineupIsBest(best) {
    best = best || bestLineup();
    return best.starter === state.starter && best.closer === closer() && best.lineup.length === state.lineup.length && best.lineup.every((id, i) => id === state.lineup[i]);
  }
  // 자동 라인업으로 바꾼다 → 바꿨으면 true (타자가 9명이 안 되거나 이미 같으면 false)
  function autoLineup() {
    const best = bestLineup();
    if (best.lineup.length !== 9 || !best.starter || lineupIsBest(best)) return false;
    state.lineup = best.lineup; state.starter = best.starter; state.closer = best.closer; save(true);
    return true;
  }

  const api = {
    get state() { return state; }, load, save, reset, initCloud, live, upgrade, upgradeCost, grantPack, giftBench, giftCoins, buyPack, setLineup, setStarter, bestLineup, lineupIsBest, autoLineup, relievers, closer, pitRole, setCloser,
    online, user: () => (online() ? Cloud.user() : null), ready: () => !online() || !!meta,
    signIn, signUp, signOut, attach, refresh, flush: pushNow, status, setNick, isAdmin, setCoins, COIN_MAX,
    checkGifts, pendingGifts, claimGift, adminFind, adminList, adminGifts, adminSend, adminRecall, GIFT_MAX,
    aside: () => (online() && meta ? aside() : null), settleAside,
    onServer: null,     // 서버 것으로 바뀌었을 때 화면이 다시 그리도록
    onSignedOut: null,  // 로그인이 풀렸을 때
    settled: () => settled, onSettled: null,   // 저장해 둔 게임 확인이 끝났는지, 끝났을 때 부를 것
  };
  return api;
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
    return { season, ri: 0, rounds: schedule(), rec, done: false, stats: {} };   // stats: 팀별 선수 기록 (stats.js)
  }
  function apply(lg, gm) {
    const H = lg.rec[gm.h], A = lg.rec[gm.a];
    H.rs += gm.hs; H.ra += gm.as; A.rs += gm.as; A.ra += gm.hs;
    const upd = (r, t) => { r[t === 'W' ? 'w' : t === 'L' ? 'l' : 'd']++; if (r.st === t) r.sn++; else { r.st = t; r.sn = 1; } };
    if (gm.hs > gm.as) { upd(H, 'W'); upd(A, 'L'); } else if (gm.hs < gm.as) { upd(H, 'L'); upd(A, 'W'); } else { upd(H, 'D'); upd(A, 'D'); }
  }
  function poisson(m) { const L = Math.exp(-m); let k = 0, p = 1; do { k++; p *= Math.random(); } while (p > L); return k - 1; }
  // 다른 팀끼리의 경기. 경기 엔진으로 9회를 자동 진행해서 점수와 선수 기록을 함께 얻는다 (엔진이 없으면 점수만 뽑는다)
  function sim(lg, gm) {
    if (typeof Game !== 'undefined' && Game.autoGame && typeof Stats !== 'undefined') {
      const r = Game.autoGame(gm.a, gm.h);
      gm.as = r.R[0]; gm.hs = r.R[1]; Stats.merge(lg, r);
      return;
    }
    const sh = teamById(gm.h).str + 1.5, sa = teamById(gm.a).str;
    gm.hs = poisson(clamp(4.3 + (sh - sa) * 0.09, 1.5, 9)); gm.as = poisson(clamp(4.3 + (sa - sh) * 0.09, 1.5, 9));
  }
  // 내 다음 경기를 돌려준다. 그 전까지 남은 다른 팀 경기는 자동 진행. 시즌이 끝났으면 null
  function advance(lg, me) {
    while (lg.ri < lg.rounds.length) {
      const rd = lg.rounds[lg.ri], mine = rd.games.find((x) => x.h === me || x.a === me);
      if (mine && mine.hs === null) return mine;
      rd.games.forEach((x) => { if (x.hs === null) { sim(lg, x); apply(lg, x); } });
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
