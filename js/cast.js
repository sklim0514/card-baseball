// cast.js — 캐스터와 해설위원의 중계
// 말은 짧은 "조각"을 이어서 만든다 (예: "4번 타자," + "박승민."). 조각마다 미리 만들어 둔 AI 음성 파일(voice/)이 있어서 그것을 이어 틀고,
// 파일을 못 받았거나 기기 목소리를 고른 때에는 기기에 들어 있는 한국어 음성으로 읽는다. 같은 말을 화면 아래 자막으로도 보여 준다.
// 조각을 바꾸거나 선수를 추가하면 목소리 파일도 다시 만들어야 한다 (tools/voice/README.md)
'use strict';

const Cast = (() => {
  const synth = (typeof window !== 'undefined' && window.speechSynthesis) || null;
  const KEY = 'card-baseball-league.cast.v1';
  // 기기마다 다른 설정이라 계정 저장과 따로 둔다.  cap: 자막, ai: AI 음성 파일 쓰기, pbp·col: 고른 기기 목소리 이름('' 는 자동), tone: 높낮이('' 자동 · n 보통 · l 낮게 · x 더 낮게)
  const prefs = { on: true, cap: true, ai: true, pbp: '', col: '', tone: '' };
  try { Object.assign(prefs, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { /* 저장을 못 쓰는 곳이면 기본값 */ }
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch (e) { /* 무시 */ } };

  let sound = true, hidden = false, unlocked = false, touched = false;
  let voices = [], cur = null, q = [], gap = 0, seq = 0, lastCol = 0, quiet = 0, works = null;
  let capFn = null, capT = 0, live = null, idleT = 0, idleN = 0, tap = null, spy = null;
  const missed = [];   // 목소리 파일이 없어서 건너뛴 조각 (확인용)
  const said = [];   // 방금 한 말 몇 개 (확인용)

  /* ----- 목소리 고르기 ----- */
  const isKo = (v) => /^ko([-_]|$)/i.test(v.lang || '');
  const MALE = /injoon|인준|hyunsu|현수|minsu|민수|gookmin|bongjin|eddy|reed|rocko|grandpa|\bmale\b|남성|남자/i;
  const ROBOT = /eddy|flo|reed|rocko|sandy|shelley|grandma|grandpa/i;   // 잡음 없이 또렷하지만 조금 기계 같은 목소리 (아이폰·맥에 기본으로 들어 있다)
  const isMale = (v) => MALE.test(v.name);
  // 남자 목소리를 먼저 쓴다: 자연스러운 남자 목소리 > 또렷한 남자 목소리(맑은 쪽 먼저) > 그 밖의 목소리(낮춰서 읽는다)
  const score = (v) => {
    const n = v.name;
    if (ROBOT.test(n)) return /eddy/i.test(n) ? 46 : /reed/i.test(n) ? 44 : /rocko/i.test(n) ? 34 : /grandpa/i.test(n) ? 32 : 10;
    return (isMale(v) ? 100 : 30) + (/premium|enhanced|natural|online|고품질|프리미엄/i.test(n) ? 8 : 0) + (v.default ? 3 : 0);
  };
  const label = (v) => v.name.replace(/\s*\((한국어|Korean)[^)]*\)*\s*$/i, '').replace(/^Microsoft\s+|^Google\s+/i, '').trim() + (isMale(v) ? ' · 남자' : '');
  function load() {
    if (!synth) return;
    try { const all = synth.getVoices() || []; voices = all.filter(isKo).sort((a, b) => score(b) - score(a)); } catch (e) { voices = []; }
  }
  if (synth) {
    load();
    try { synth.addEventListener('voiceschanged', load); } catch (e) { try { synth.onvoiceschanged = load; } catch (e2) { /* 무시 */ } }
    [300, 1200, 3000].forEach((ms) => setTimeout(() => { if (!voices.length) load(); }, ms));   // 목록이 늦게 채워지는 기기가 있다
  }
  const TONE = { n: 1, l: 0.62, x: 0.5 };
  // 역할마다 쓸 목소리와 빠르기·높낮이. 캐스터는 빠르고 들뜬 목소리, 해설위원은 차분하고 낮은 목소리.
  // 남자 목소리가 둘이면 서로 다른 목소리를 쓰고, 하나도 없으면 있는 목소리를 낮춰서 읽는다
  function roleOf(role) {
    const byName = (n) => voices.find((v) => v.name === n) || null;
    const p = byName(prefs.pbp) || voices[0] || null;
    const c = byName(prefs.col) || voices.find((v) => p && v !== p && isMale(v) && isMale(p)) || p;
    const v = role === 'col' ? c : p;
    const tone = TONE[prefs.tone] || (v && isMale(v) ? 1 : TONE.l), quick = v && ROBOT.test(v.name) ? 1.22 : 1;   // 이 목소리들은 기본 빠르기가 느리다
    return role === 'col' ? { voice: v, rate: 1.06 * quick, pitch: tone * (c === p ? 0.86 : 1) } : { voice: v, rate: 1.2 * quick, pitch: tone };
  }
  const PAUSE = [0.11, 0.24];   // AI 음성에서 조각 사이에 쉬는 시간(초): 쉼표 뒤, 문장 끝 뒤
  const soundOn = () => sound && !hidden;                               // 소리를 낼 수 있다
  const ok = () => !hidden && prefs.on && (soundOn() || prefs.cap);     // 목소리든 자막이든 중계를 한다

  /* ----- AI 음성 파일: 조각마다 하나씩, 몇 개의 묶음 파일에 담겨 있다 (voice/index.json 이 어디에 무엇이 있는지 알려 준다) ----- */
  const VO = { state: 'off', idx: null, packs: [], bufs: new Map(), p: null, tried: 0, bad: 0, dead: false };   // state: off · loading · ready · fail
  const decode = (ac, bytes) => new Promise((res, rej) => { const p = ac.decodeAudioData(bytes, res, rej); if (p && p.catch) p.catch(rej); });
  const bytesOf = (e) => VO.packs[e[0]].slice(e[1], e[1] + e[2]);
  // 이 브라우저가 이 소리 형식(AAC)을 풀 수 있는지 조각 하나로 먼저 확인한다. 못 풀면 기기 목소리를 쓴다
  function probe() {
    const OC = window.OfflineAudioContext || window.webkitOfflineAudioContext, e = Object.values(VO.idx.clips.pbp)[0];
    return decode(new OC(1, 4410, 44100), bytesOf(e)).then((b) => { if (!(b.duration > 0.05)) throw new Error('empty'); }).catch((err) => { VO.dead = true; throw err; });
  }
  // force: 들어보기를 눌렀을 때 (중계가 꺼져 있어도, 방금 실패했어도 받아 본다)
  function loadVoice(force) {
    if (VO.p || VO.dead || VO.state === 'ready' || !prefs.ai || typeof fetch !== 'function') return;
    if (!force && (!prefs.on || !sound || Date.now() - VO.tried < 20000)) return;
    VO.state = 'loading'; VO.tried = Date.now();
    const get = (url, kind) => fetch(url).then((r) => (r.ok ? r[kind]() : Promise.reject(new Error(url))));
    VO.p = get('voice/index.json', 'json')
      .then((idx) => Promise.all(idx.packs.map((f) => get('voice/' + f, 'arrayBuffer'))).then((packs) => { VO.idx = idx; VO.packs = packs; return probe(); }))
      .then(() => { VO.state = 'ready'; })
      .catch(() => { VO.state = 'fail'; })   // 못 받았으면 기기 목소리로 중계하고, 다음 경기 때 다시 받아 본다
      .then(() => { VO.p = null; });
  }
  const miss = (role, seg) => { const k = (role === 'col' ? '해설 ' : '캐스터 ') + seg; if (!missed.includes(k)) { missed.push(k); if (missed.length > 60) missed.shift(); } };
  // 조각 하나를 소리로 푼다 (요즘 쓴 것은 풀어 둔 채로 둔다).
  // 압축을 풀면 앞뒤에 빈 곳이 조금 붙어서, 실제로 소리가 나는 곳(from 부터 len 초)을 재 둔다. 그래야 조각 사이의 쉼을 고르게 둘 수 있다
  function buffer(ac, role, seg, e) {
    const key = role + '|' + seg, hit = VO.bufs.get(key);
    if (hit) return Promise.resolve(hit);
    return decode(ac, bytesOf(e)).then((b) => {
      const ch = b.getChannelData(0), n = ch.length, sr = b.sampleRate, lim = Math.min(n, Math.floor(sr * 0.15));
      let i = 0; while (i < lim && Math.abs(ch[i]) < 0.004) i++;
      let k = n - 1; const stop = Math.max(i, n - lim); while (k > stop && Math.abs(ch[k]) < 0.004) k--;
      const from = Math.max(0, i / sr - 0.004), clip = { b, from, len: Math.min(b.duration, (k + 1) / sr + 0.012) - from };
      VO.bufs.set(key, clip);
      if (VO.bufs.size > 40) VO.bufs.delete(VO.bufs.keys().next().value);
      return clip;
    });
  }

  /* ----- 말하기: 한 번에 한 사람만. 급한 말은 끼어들고, 때를 놓친 말은 버린다 ----- */
  function duck(v) {
    clearTimeout(quiet);
    if (v) Sfx.duck(true); else quiet = setTimeout(() => Sfx.duck(false), 350);
  }
  const caption = (role, text) => { clearTimeout(capT); if (capFn) { try { capFn(role, text); } catch (e) { /* 무시 */ } } };
  // 지금 하는 말을 그 자리에서 멈춘다
  function silence(c) {
    if (c && c.srcs) {
      const t = c.ac.currentTime;
      try { c.gain.gain.setTargetAtTime(0, t, 0.012); } catch (e) { /* 무시 */ }
      c.srcs.forEach((x) => { x.onended = null; try { x.stop(t + 0.06); } catch (e) { /* 무시 */ } });
    }
    try { if (synth) synth.cancel(); } catch (e) { /* 무시 */ }
  }
  // AI 음성: 조각을 차례로 이어서 튼다. 쉼표로 끝난 조각 뒤는 짧게, 문장이 끝난 조각 뒤는 조금 길게 쉰다
  function playClips(it, id, end, read) {
    const v = Sfx.voice(), table = (VO.idx.clips || {})[it.role] || {};
    const list = it.segs.filter((x) => (table[x] ? true : (miss(it.role, x), false)));
    if (!v || !list.length) return read();
    if (v.ac.state !== 'running') { works = false; return read(); }   // 아직 소리를 낼 수 없는 화면이면 자막만
    cur.wd = setTimeout(end, 5000);   // 소리를 푸는 데 너무 오래 걸리면 넘어간다
    Promise.all(list.map((x) => buffer(v.ac, it.role, x, table[x]))).then((clips) => {
      if (!cur || cur.id !== id) return;
      clearTimeout(cur.wd);
      const g = v.ac.createGain(); g.gain.value = VO.idx.gain || 1; g.connect(v.out);
      let t = v.ac.currentTime + 0.03;
      const srcs = clips.map((c, i) => {
        const x = v.ac.createBufferSource(); x.buffer = c.b; x.connect(g); x.start(t, c.from, c.len);
        t += c.len + (i === clips.length - 1 ? 0 : /,$/.test(list[i]) ? PAUSE[0] : PAUSE[1]);
        return x;
      });
      cur.srcs = srcs; cur.gain = g; cur.ac = v.ac;
      srcs[srcs.length - 1].onended = end;
      cur.wd = setTimeout(end, (t - v.ac.currentTime) * 1000 + 600);
      works = true; VO.bad = 0;
      duck(true);
    }).catch(() => {
      if (++VO.bad >= 3) { VO.state = 'fail'; VO.dead = true; }   // 계속 못 풀면 이 기기에서는 기기 목소리를 쓴다
      if (cur && cur.id === id) read();
    });
  }
  function speak(it) {
    const id = ++seq, t0 = Date.now();
    const end = () => {
      if (!cur || cur.id !== id) return;
      const c = cur; clearTimeout(c.wd); clearTimeout(c.dk); cur = null;
      if (c.srcs) c.srcs.forEach((x) => { x.onended = null; try { x.stop(); } catch (e) { /* 무시 */ } });   // 소리 장치가 멈췄다 풀릴 때 지난 말이 뒤늦게 나오지 않게
      pump();
    };
    const read = () => { if (cur && cur.id === id) { clearTimeout(cur.wd); clearTimeout(cur.dk); cur.wd = setTimeout(end, 600 + it.text.length * 115); } };   // 소리 없이 자막만: 읽을 시간만큼 띄워 둔다
    cur = { id, pri: it.pri, wd: 0, dk: 0, srcs: null };
    said.push((it.role === 'col' ? '해설 ' : '캐스터 ') + it.text); if (said.length > 60) said.shift();
    if (prefs.cap && !it.force) caption(it.role, it.text);
    if (!soundOn()) return read();
    if (prefs.ai && VO.state === 'ready') return playClips(it, id, end, read);
    if (!synth) return read();
    const r = roleOf(it.role);
    let u;
    try { u = new SpeechSynthesisUtterance(it.text); } catch (e) { return read(); }
    u.lang = 'ko-KR'; if (r.voice) u.voice = r.voice;
    u.rate = r.rate * (it.hot ? 1.06 : 1); u.pitch = clamp(r.pitch * (it.hot ? 1.07 : 1), 0.1, 2); u.volume = 1;
    const done = () => {
      if (!cur || cur.id !== id) return;
      const fast = Date.now() - t0 <= 250;   // 시작하자마자 끝났다면 소리가 나지 않은 것이다 (말을 못 하는 화면)
      if (it.text.length >= 8) works = !fast;
      if (fast && !it.force) return read();   // 목소리가 안 나오는 화면에서도 자막은 읽을 시간만큼 남긴다
      end();
    };
    const loud = () => { if (cur && cur.id === id) duck(true); };   // 실제로 말이 시작된 뒤에만 관중 소리를 낮춘다
    u.onstart = loud; u.onend = done; u.onerror = done;
    cur.u = u; cur.dk = setTimeout(loud, 150);
    // 끝났다는 신호를 안 주는 기기가 있어서, 말 길이로 어림한 시간이 지나면 다음으로 넘어간다
    cur.wd = setTimeout(() => { if (cur && cur.id === id) { try { synth.cancel(); } catch (e) { /* 무시 */ } end(); } }, 1600 + it.text.length * 250 / u.rate);
    try { synth.speak(u); } catch (e) { read(); }
  }
  function pump() {
    if (cur || gap) return;
    const now = Date.now();
    q = hidden ? [] : q.filter((x) => x.until >= now && (x.force ? soundOn() : ok()));   // 때를 놓친 말은 버린다
    if (!q.length) {
      duck(false);
      clearTimeout(capT); capT = setTimeout(() => caption(null, ''), 1500);   // 말이 끝난 자막은 잠깐 뒤에 지운다
      return armIdle();
    }
    let k = 0;
    for (let i = 1; i < q.length; i++) if (q[i].pri > q[k].pri) k = i;   // 급한 말 먼저, 같으면 먼저 온 말 먼저
    speak(q.splice(k, 1)[0]);
  }
  const flat = (x, out = []) => { if (Array.isArray(x)) x.forEach((y) => flat(y, out)); else if (x) out.push(String(x)); return out; };
  /* parts: 조각 하나(글) 또는 조각들의 목록.
     o: { pri 급한 정도(0~4), ttl 이 시간 안에 시작 못 하면 버림(ms), cut 지금 하는 덜 급한 말을 끊고 시작, hot 들뜬 목소리, force 중계가 꺼져 있어도 말하기(들어보기) } */
  function say(role, parts, o = {}) {
    const segs = flat(parts);
    if (tap) return segs.forEach((x) => tap(role, x));
    if (spy) spy(role, segs);
    if (!(o.force ? soundOn() : ok()) || !segs.length) return;
    const it = { role, segs, text: segs.join(' '), pri: o.pri == null ? 1 : o.pri, until: Date.now() + (o.ttl || 1500), hot: !!o.hot, force: !!o.force };
    clearTimeout(idleT);
    if (o.cut) {
      q = q.filter((x) => x.pri >= it.pri);
      if (cur && cur.pri < it.pri) {
        const old = cur;
        clearTimeout(cur.wd); clearTimeout(cur.dk); cur = null;
        silence(old);
        q.unshift(it);
        clearTimeout(gap); gap = setTimeout(() => { gap = 0; pump(); }, 90);   // 끊은 직후 바로 말하면 씹히는 기기가 있다
        return;
      }
    }
    q.push(it);
    while (q.length > 4) q.splice(q.indexOf(q.reduce((a, b) => (b.pri < a.pri ? b : a))), 1);
    pump();
  }
  function hush() {
    q = []; clearTimeout(gap); gap = 0; clearTimeout(idleT); live = null;
    const old = cur;
    if (cur) { clearTimeout(cur.wd); clearTimeout(cur.dk); cur = null; }
    silence(old);
    if (synth) gap = setTimeout(() => { gap = 0; pump(); }, 90);   // 멈춘 직후 바로 말하면 씹히는 기기가 있다
    caption(null, '');
    clearTimeout(quiet); if (typeof Sfx !== 'undefined') Sfx.duck(false);
  }
  // 해설위원의 한마디: 너무 자주 끼어들지 않게 간격을 둔다
  function color(text, prob = 1, o = {}) {
    if (tap) return say('col', text);
    const now = Date.now();
    if (!text || Math.random() > prob || now - lastCol < (o.gap == null ? 9000 : o.gap)) return;
    lastCol = now;
    say('col', text, Object.assign({ pri: 1, ttl: 2400 }, o));
  }

  /* ----- 말 만들기 ----- */
  const batchim = (w) => { const c = String(w).charCodeAt(String(w).length - 1); return c >= 0xAC00 && c <= 0xD7A3 && (c - 0xAC00) % 28 !== 0; };
  const j = (w, a, b) => w + (batchim(w) ? a : b);   // j('김서진', '이', '가')
  // 같은 말을 연달아 하지 않게, 여러 말 중에서 요즘 안 쓴 것을 고른다 (쓸 수 없는 자리는 false 로 비워 둔다). 고를 것은 조각 하나이거나 조각들의 목록이다
  const used = {};
  function vary(role, key, list) {
    if (tap) list.forEach((x) => flat(x).forEach((y) => tap(role, y)));
    const seen = used[key] || (used[key] = []), all = [];
    list.forEach((x, i) => { if (x) all.push(i); });
    if (!all.length) return '';
    let pool = all.filter((i) => !seen.includes(i)); if (!pool.length) pool = all;
    const k = pick(pool);
    seen.push(k); while (seen.length > Math.min(3, all.length - 1)) seen.shift();
    return list[k];
  }
  const P = (key, list) => vary('pbp', 'p.' + key, list);   // 캐스터가 고를 말
  const C = (key, list) => vary('col', 'c.' + key, list);   // 해설위원이 고를 말

  const BALLS = ['노 볼', '원 볼', '투 볼', '쓰리 볼'], STRIKES = ['노 스트라이크', '원 스트라이크', '투 스트라이크'], OUTS = ['노 아웃', '원 아웃', '투 아웃'];
  const NUM = ['', '한', '두', '세', '네', '다섯'], ORD = ['', '첫', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열'];
  const WHERE = ['몸쪽', '바깥쪽', '높은', '낮은', '몸쪽 높은', '몸쪽 낮은', '바깥쪽 높은', '바깥쪽 낮은', '가운데'];
  const HR_FLOW = { walkoff: '끝내기 ', first: '선제 ', turn: '역전 ', tie: '동점 ' }, HR_RUNS = ['', '솔로 홈런', '투런 홈런', '쓰리런 홈런', '만루 홈런'];
  const BB_FLOW = { walkoff: '끝내기 ', turn: '역전 ', tie: '동점 ' };
  const KS = [3, 5, 7, 10], KMH = [150, 159], MAX_SCORE = 15, MAX_RUNS = 9;
  const CRY = { walkoff: '끝내기!', first: '선취점!', turn: '역전!', ahead: '균형을 깹니다!' };   // 점수가 났을 때의 흐름
  const CHASE = ['한 점 차로 따라붙습니다.', '추격합니다.'];
  const KK = ['두 타자 연속 삼진!', '세 타자 연속 삼진!'], HH = ['연속 안타!', '세 타자 연속 안타!', '네 타자 연속 안타!', '안타가 계속 이어집니다!'];
  const LOB = ['주자 두 명을 남겼습니다.', '주자 세 명을 남겼습니다.'];
  const ONCE = ['오늘 두 번째 홈런!', '그 사이 한 점.', '동점!', '경기 종료.', '무승부입니다.'];
  const atBat = (d) => (d.half ? d.home : d.away);
  const runners = (b) => (b[0] && b[1] && b[2] ? '만루' : '주자 ' + [b[0] && '1', b[1] && '2', b[2] && '3'].filter(Boolean).join(', ') + '루');
  // 값이 여러 가지인 조각들. 값마다 목소리 파일이 하나씩 있다 (아래 dict 가 모두 늘어놓는다)
  const S = {
    name: (n) => `${n}.`, nameX: (n) => `${n}!`,
    ord: (o) => `${o}번 타자,`,
    inn: (d) => `${d.inn}회${d.half ? '말' : '초'},`,
    score: (R) => `${Math.max(R[0], R[1])} 대 ${Math.min(R[0], R[1])}.`,
    outs: (n) => `${OUTS[n]}.`, outsC: (n) => `${OUTS[n]},`,
    on: (b) => `${runners(b)}.`, onC: (b) => `${runners(b)},`, outsOn: (n, b) => `${OUTS[n]} ${runners(b)},`,
    count: (b, s) => (b === 3 && s === 2 ? '풀카운트.' : `${BALLS[b]} ${STRIKES[s]}.`),
    kmh: (k) => `${k}킬로미터,`,
    pos: (p) => `${p},`, pitch: (pn) => `${pn},`,
    attack: (t) => `${t.nick} 공격.`, lead: (t) => `${t.nick} 리드.`, win: (t) => `${t.nick}의 승리입니다!`, last: (t) => `${t.nick}의 마지막 공격입니다.`,
    versus: (a, h) => `${a.nick} 대 ${h.nick},`,
    hr: (flow, runs) => `${HR_FLOW[flow] || ''}${HR_RUNS[runs]}!`,
    bb: (flow) => `${BB_FLOW[flow] || ''}밀어내기 볼넷!`,
    kNth: (k) => `오늘 ${ORD[k]} 번째 삼진.`,
    runsIn: (n) => (n <= MAX_RUNS ? `이번 공격에서 ${n}점을 냈습니다.` : '이번 공격에서 대량 득점을 했습니다.'),
    hitsToday: (h) => `오늘 벌써 안타가 ${NUM[Math.min(h, 5)]} 개입니다.`,
    strong: (w) => `${w} 공에 강한 타자입니다.`, weak: (w) => `${w} 공에 약점이 있어요.`, attackAt: (w) => `${w} 공으로 승부해야 합니다.`,
    pitchGood: (pn) => `${j(pn, '이', '가')} 좋았습니다.`, pitchBest: (pn) => `결정구 ${pn}, 완벽했어요.`,
  };
  // 점수: 앞선 팀까지 말할 때와 점수만 말할 때 (동점은 늘 알려 준다)
  const leadS = (d) => [S.score(d.R), d.R[0] === d.R[1] ? '동점!' : S.lead(d.R[0] > d.R[1] ? d.away : d.home)];
  const shortS = (d) => [S.score(d.R), d.R[0] === d.R[1] && '동점!'];
  // 목소리 파일을 만들 때 쓴다: 값이 여러 가지인 조각을 빠짐없이 늘어놓는다
  function dict() {
    const pbp = [], col = [], names = new Set(ALL_CARDS.map((c) => c.name)), bases = [];
    TEAMS.forEach((t) => { const r = cpuRoster(t.id); r.batters.forEach((b) => names.add(b.name)); names.add(r.pitcher.name); });
    names.forEach((n) => pbp.push(S.name(n), S.nameX(n)));
    for (let i = 1; i < 8; i++) bases.push([!!(i & 1), !!(i & 2), !!(i & 4)]);
    for (let o = 1; o <= 9; o++) pbp.push(S.ord(o), S.runsIn(o));
    pbp.push(S.runsIn(MAX_RUNS + 1), ...Object.values(CRY), ...CHASE, ...KK, ...HH, ...LOB, ...ONCE);
    for (let inn = 1; inn <= 9; inn++) for (const half of [0, 1]) pbp.push(S.inn({ inn, half }));
    for (let a = 0; a <= MAX_SCORE; a++) for (let b = 0; b <= a; b++) pbp.push(S.score([a, b]));
    for (let n = 0; n < 3; n++) { pbp.push(S.outs(n), S.outsC(n)); bases.forEach((b) => pbp.push(S.outsOn(n, b))); }
    bases.forEach((b) => pbp.push(S.on(b), S.onC(b)));
    for (let b = 0; b <= 3; b++) for (let s = 0; s <= 2; s++) pbp.push(S.count(b, s));
    for (let k = KMH[0]; k <= KMH[1]; k++) pbp.push(S.kmh(k));
    POSITIONS.forEach((x) => pbp.push(S.pos(x)));
    Object.keys(PITCH_TYPES).forEach((c) => { const pn = PITCH_TYPES[c].name; pbp.push(S.pitch(pn)); col.push(S.pitchGood(pn), S.pitchBest(pn)); });
    TEAMS.forEach((t) => { pbp.push(S.attack(t), S.lead(t), S.win(t), S.last(t)); TEAMS.forEach((u) => { if (u !== t) pbp.push(S.versus(t, u)); }); });
    ['', ...Object.keys(HR_FLOW)].forEach((f) => { for (let r = 1; r <= 4; r++) pbp.push(S.hr(f, r)); });
    ['', ...Object.keys(BB_FLOW)].forEach((f) => pbp.push(S.bb(f)));
    KS.forEach((k) => pbp.push(S.kNth(k)));
    for (let h = 2; h <= 5; h++) col.push(S.hitsToday(h));
    WHERE.forEach((w) => col.push(S.strong(w), S.weak(w), S.attackAt(w)));
    return { pbp, col };
  }
  // 핫존·콜드존이 몰린 곳을 말로 (포수 쪽에서 본 아홉 칸. 우타자는 왼쪽 칸이 몸쪽)
  function where(bt, sign) {
    const cells = zonesOf(bt).map((v, i) => (v === sign ? i : -1)).filter((i) => i >= 0);
    if (!cells.length) return '';
    const row = cells.reduce((t, i) => t + Math.floor(i / 3), 0) / cells.length, col = cells.reduce((t, i) => t + i % 3, 0) / cells.length;
    const inside = bt.hand === 'L' ? col > 1.3 : col < 0.7, outside = bt.hand === 'L' ? col < 0.7 : col > 1.3;
    return [inside ? '몸쪽' : outside ? '바깥쪽' : '', row < 0.7 ? '높은' : row > 1.3 ? '낮은' : ''].filter(Boolean).join(' ') || '가운데';
  }

  /* ----- 경기 기록: 오늘 몇 번째 안타인지, 연속 삼진인지, 역전인지 같은 흐름을 말하려고 적어 둔다 (경기 저장에 함께 들어간다) ----- */
  const nine = () => [0, 0, 0, 0, 0, 0, 0, 0, 0];
  const newMemo = (fresh) => ({ part: !fresh, R: [0, 0], k: [0, 0], kk: [0, 0], ab: [nine(), nine()], h: [nine(), nine()], hr: [nine(), nine()], hi: 0, ch: 0 });
  function track(name, d) {
    const m = d && d.memo; if (!m) return;
    const t = d.half, f = 1 - d.half, i = d.order - 1;   // t 공격 팀, f 수비 팀, i 타순
    if (name === 'start' || name === 'resume') m.R = d.R.slice();
    else if (name === 'change') { m.hi = 0; m.ch = 0; }
    else if (name === 'pitch' && d.end === 'K') { m.k[f]++; m.kk[f]++; m.ab[t][i]++; m.ch = 0; }
    else if (name === 'pitch' && d.end === 'BB') m.kk[f] = 0;
    else if (name === 'result') {
      const r = d.res, hit = r.type === 'HIT' || r.type === 'HR';
      m.kk[f] = 0;
      if (!r.sac) m.ab[t][i]++;
      if (hit) { m.h[t][i]++; m.hi++; m.ch++; } else m.ch = 0;
      if (r.type === 'HR') m.hr[t][i]++;
    }
    // 점수가 났으면 흐름을 읽는다 (공격 팀 쪽에서 본 앞뒤)
    if (name === 'result' || (name === 'pitch' && d.scored)) {
      const [a0, h0] = m.R, [a1, h1] = d.R;
      if (a1 + h1 > a0 + h0) {
        const before = Math.sign(t ? h0 - a0 : a0 - h0), after = Math.sign(t ? h1 - a1 : a1 - h1);
        d.flow = t === 1 && d.inn >= 9 && after > 0 && before <= 0 ? 'walkoff' : a0 + h0 === 0 ? 'first' : before < 0 && after > 0 ? 'turn' : before < 0 && after === 0 ? 'tie' : before === 0 && after > 0 ? 'ahead' : after > 0 ? 'more' : 'chase';
      }
      m.R = d.R.slice();
    }
  }
  const today = (d) => { const m = d.memo; return m && !m.part ? { ab: m.ab[d.half][d.order - 1], h: m.h[d.half][d.order - 1], hr: m.hr[d.half][d.order - 1] } : null; };

  const notes = [];
  // 타석에 들어서는 타자에 대한 해설위원의 한마디
  function batterNote(d) {
    const bt = d.bt, list = [], t = today(d), all = !!tap, add = (when, ...xs) => { if (when || all) list.push(...xs); };
    add(t && t.hr, '앞선 타석에서 홈런을 쳤죠.', '오늘 이미 손맛을 봤습니다.');
    add(t && !t.hr && t.h >= 2, S.hitsToday(t ? Math.max(t.h, 2) : 2), '오늘 방망이가 뜨겁습니다.');
    add(t && t.ab >= 2 && !t.h, '오늘 아직 안타가 없습니다.', '이번에는 하나 나올 때가 됐죠.');
    add(t && !t.ab && d.inn <= 3, '오늘 첫 타석입니다.');
    add(bt.s[0] >= 88, '장타력이 좋은 타자입니다.', '한 방이 있는 타자예요.');
    add(bt.s[2] >= 88, '발이 아주 빠른 선수입니다.', '출루하면 투수가 신경 쓰이죠.');
    add(d.order === 4, '4번 타자, 한 방을 조심해야 합니다.');
    add(d.order === 3 || d.order === 5, '중심 타선입니다. 조심해야죠.');
    add(d.order === 1, '출루가 중요한 1번 타자입니다.');
    add(d.order >= 7, '하위 타선이지만 방심은 금물입니다.');
    add(d.bases[2] && d.outs < 2, '외야 플라이만 나와도 한 점입니다.', '내야는 전진 수비를 하겠죠.');
    add(!(d.bases[2] && d.outs < 2) && (d.bases[1] || d.bases[2]) && d.outs === 2, '투 아웃이지만 득점권입니다.', '여기서 하나만 나오면 됩니다.');
    add(d.bases[0] && !d.bases[1] && !d.bases[2] && d.outs < 2, '병살을 조심해야 하는 상황입니다.');
    const hot = where(bt, 1), cold = where(bt, -1);
    add(hot && cold && hot !== cold, S.strong(hot || '가운데'), S.weak(cold || '가운데'), S.attackAt(cold || '가운데'));
    add(!list.length, '초구부터 나올 수 있습니다.', '볼카운트 싸움이 중요합니다.');
    if (all) return list;
    const pool = list.filter((x) => !notes.includes(x)), text = pick(pool.length ? pool : list);   // 방금 한 말은 피한다
    notes.push(text); if (notes.length > 5) notes.shift();
    return text;
  }
  // 경기가 잠잠할 때(투수가 공을 고르는 동안) 채워 주는 말
  function idleLine(d) {
    const pit = d.pit, [a, h] = d.R, diff = Math.abs(a - h), all = !!tap;
    const who = all || Math.random() < 0.4 ? ['pbp', P('idle', ['투수, 사인을 주고받습니다.', '투수가 숨을 고릅니다.', '투수, 신중하게 공을 고릅니다.', '타자, 타석에서 자세를 잡습니다.', [S.inn(d), leadS(d)], '포수가 자리를 옮깁니다.'])] : null;
    if (who && !all) return who;
    return ['col', C('idle', [
      (all || pit.s[0] >= 85) && '이 투수, 빠른 공이 주무기입니다.',
      (all || pit.s[1] >= 85) && '이 투수는 제구가 아주 좋죠.',
      (all || pit.s[2] >= 85) && '이 투수, 변화구 각이 좋습니다.',
      (all || a === h) && '팽팽한 승부가 이어지고 있습니다.',
      (all || diff === 1) && '한 점 차, 아직 아무도 모릅니다.',
      (all || diff >= 4) && '점수 차가 꽤 벌어졌습니다.',
      (all || d.inn <= 3) && '경기 초반, 탐색전입니다.',
      (all || (d.inn >= 4 && d.inn <= 6)) && '경기 중반으로 접어들었습니다.',
      (all || d.inn >= 7) && '이제 경기 후반입니다. 집중해야죠.',
      '오늘 관중석 열기가 뜨겁습니다.',
      '응원 소리가 정말 대단합니다.',
      (all || d.pc >= 60) && '투구수가 꽤 많아졌습니다.',
      '여기서 어떤 공을 고를지 궁금하네요.',
      '초구 스트라이크가 중요합니다.',
    ])];
  }
  function idleSay(d) {
    const [role, line] = idleLine(d);
    if (role === 'col') lastCol = Date.now();
    say(role, line, { pri: 0, ttl: 600 });
  }
  function armIdle() {
    clearTimeout(idleT);
    if (!live || idleN >= 2) return;   // 경기가 움직이지 않는데 혼자 계속 떠들지는 않는다
    idleT = setTimeout(() => {
      if (cur || q.length || !live || !ok()) return;
      idleN++;
      idleSay(live);
    }, 6500 + Math.random() * 3500);
  }

  const EV = {
    start(d) {
      const vs = S.versus(d.away, d.home);
      say('pbp', P('start', [[vs, '경기 시작합니다!'], ['안녕하십니까.', vs, '플레이볼!'], ['야구팬 여러분, 안녕하십니까.', vs, '경기 시작합니다!']]), { pri: 3, ttl: 4000 });
      lastCol = Date.now();
      say('col', C('start', ['네, 좋은 승부 기대하겠습니다.', '네, 선취점이 중요한 경기입니다.', '네, 양 팀 선발의 대결이 볼 만하겠습니다.', '네, 오늘 타선이 터질지 지켜보시죠.']), { pri: 3, ttl: 9000 });
    },
    resume(d) { say('pbp', P('resume', [['경기 이어집니다.', S.inn(d), leadS(d)], ['다시 경기 속으로 갑니다.', S.inn(d), S.outs(d.outs)]]), { pri: 3, ttl: 3000 }); },
    batter(d) {
      const nm = S.name(d.bt.name), o = S.ord(d.order), b = d.bases, full = b[0] && b[1] && b[2], risp = b[1] || b[2], on = b[0] || risp, team = atBat(d);
      const behind = d.half ? d.R[0] - d.R[1] : d.R[1] - d.R[0], onBase = b.filter(Boolean).length, all = !!tap;   // behind: 공격 팀이 뒤진 점수 (0 은 동점)
      const lines = {
        last: () => [S.inn(d), S.last(team), '선두 타자,', nm],   // 연장전이 없어서 9회가 마지막이다
        lead: () => P('lead', [[S.inn(d), S.attack(team), '선두 타자,', nm], [S.inn(d), S.attack(team), o, nm], [S.inn(d), '선두 타자,', nm]]),
        wo: () => P('wo', [['끝내기 찬스!', '타석에는,', nm], ['안타 하나면 끝납니다.', o, nm]]),
        tying: () => P('tying', [['동점 주자가 나가 있습니다.', '타석에는,', nm], ['안타 하나가 간절합니다.', o, nm]]),
        full: () => P('full', [['만루 찬스!', o, nm], ['베이스가 꽉 찼습니다.', '타석에는,', nm], [S.outsOn(d.outs, b), nm]]),
        risp: () => P('risp', [['득점권 찬스,', o, nm], [S.outsOn(d.outs, b), '타석에는,', nm], ['주자를 득점권에 두고,', nm], [S.onC(b), o, nm]]),
        on: () => P('on1', [[S.outsOn(d.outs, b), o, nm], ['주자를 1루에 두고,', nm], [o, nm], ['타석에는,', nm]]),
        none: () => P('bat', [[o, nm], ['타석에는,', nm], [S.outsC(d.outs), o, nm], ['다음 타자,', nm], d.bt.pos && [o, S.pos(d.bt.pos), nm], [S.outsC(d.outs), '주자 없이,', nm]]),
      };
      if (all) Object.keys(lines).forEach((k) => { if (on || /^(last|lead|none)$/.test(k)) say('pbp', lines[k]()); });   // 주자가 없으면 주자를 말하는 줄은 건너뛴다
      const key = d.lead && d.inn >= 9 ? 'last' : d.lead ? 'lead' : d.half && d.inn >= 9 && behind === 0 && risp ? 'wo' : d.inn >= 9 && behind > 0 && behind <= onBase ? 'tying' : full ? 'full' : risp ? 'risp' : on ? 'on' : 'none';
      say('pbp', lines[key](), { pri: 2, ttl: d.lead ? 12000 : 2800 });
      color(batterNote(d), d.lead ? 0.2 : 0.4);
    },
    pitch(d) {
      const pn = d.pname, m = d.memo, f = 1 - d.half, kmh = Math.round(d.kmh);
      if (d.end === 'K') {
        const line = d.kind === 'called'
          ? P('kc', ['삼진! 서서 당합니다.', '루킹 삼진!', '스트라이크 아웃!', '꼼짝 못 하고 삼진!', `${pn}에 얼어붙었습니다, 삼진!`])
          : P('ks', ['헛스윙 삼진!', '삼진! 배트가 헛돕니다.', '스윙, 삼진 아웃!', `${pn}에 헛스윙, 삼진!`, '삼진으로 돌려세웁니다!']);
        const kk = m ? m.kk[f] : 0, k = m && !m.part ? m.k[f] : 0;
        const tail = kk === 2 || kk === 3 ? KK[kk - 2] : KS.includes(k) ? S.kNth(k) : d.outs < 3 && Math.random() < 0.5 ? S.outs(d.outs) : '';
        say('pbp', [line, tail], { pri: 3, cut: true, ttl: 1500, hot: true });
        return color(kk >= 2 ? C('kk', ['투수가 완전히 흐름을 잡았습니다.', '타자들이 손을 못 대고 있어요.'])
          : d.hz < 0 ? C('kz', ['약점을 정확히 찔렀어요.', '타자가 제일 싫어하는 코스였습니다.'])
            : d.fast ? C('kf', ['구위로 눌렀습니다.', '공에 힘이 있어요.', '알고도 못 치는 공입니다.'])
              : C('kb', [S.pitchGood(pn), S.pitchBest(pn), '타이밍을 완전히 뺏었습니다.']), 0.5, { gap: 5000 });
      }
      if (d.end === 'BB') {
        say('pbp', d.scored ? [S.bb(d.flow), shortS(d)] : P('bb', ['볼넷. 1루로 걸어 나갑니다.', ['볼넷입니다.', S.on(d.bases)], '볼넷으로 걸어 나갑니다.', ['볼넷.', S.on(d.bases)]]), { pri: 3, cut: true, ttl: 1800 });
        return color(C('bb', ['제구가 흔들립니다.', '볼넷은 늘 화근이 되죠.', '투수가 승부를 피한 것 같네요.', '공짜 주자를 내줬습니다.']), 0.5, { gap: 5000 });
      }
      let line;
      if (d.kind === 'ball') {
        const inside = d.bt.hand === 'L' ? d.zx > 1 : d.zx < -1;
        line = d.zy > 1.03 ? P('bh', ['높은 볼.', '높았습니다, 볼.', '높게 뜹니다, 볼.'])
          : d.zy < -1.03 ? P('bl', ['낮은 볼.', '떨어지는 공, 참아냅니다.', '낮았습니다, 볼.', !d.fast && [S.pitch(pn), '속지 않습니다.']])
            : inside ? P('bi', ['몸쪽 볼.', '몸쪽 깊었습니다, 볼.', '몸쪽으로 붙였습니다, 볼.']) : P('bo', ['바깥쪽 볼.', '바깥쪽, 골라냅니다.', '바깥쪽으로 빠집니다, 볼.']);
      } else if (d.kind === 'called') line = P('sc', ['스트라이크!', '스트라이크, 지켜봅니다.', '꽉 찬 스트라이크!', [S.pitch(pn), '스트라이크!'], '스트라이크 존에 걸칩니다.', d.fast && kmh >= KMH[0] && kmh <= KMH[1] && [S.kmh(kmh), '스트라이크!']]);
      else if (d.kind === 'swinging') line = P('ss', ['헛스윙!', '배트가 헛돕니다!', '헛스윙, 스트라이크!', `${pn}에 헛스윙!`, '크게 헛칩니다!']);
      else line = P('fl', ['파울.', '파울입니다.', '걷어냅니다, 파울.', '뒤로 가는 파울.', '커트해 냅니다.', '타이밍이 조금 늦었습니다, 파울.']);
      const key = d.s === 2 || d.b === 3, tell = Math.random() < (d.kind === 'foul' ? (key ? 0.15 : 0.3) : key ? 0.7 : 0.25);
      const cnt = !tell ? '' : d.b === 3 && d.s === 2 ? P('cf', ['풀카운트.', '풀카운트까지 갑니다.']) : P('cn', [S.count(d.b, d.s), ['볼카운트,', S.count(d.b, d.s)]]);
      say('pbp', [line, cnt], { pri: 1, ttl: 1100 });
      if (tell && !tap) return;
      const all = !!tap;
      if (all || d.kind === 'foul') { if (all || d.s === 2) color(C('ff', ['끈질기게 따라붙습니다.', '쉽게 물러나지 않네요.']), 0.25); if (!all) return; }
      if (all || (d.kind !== 'ball' && d.hz < 0)) { color(C('pz', ['타자가 약한 코스입니다.', '저 코스는 손이 잘 안 나가죠.']), 0.3); if (!all) return; }
      if (all || (d.fast && kmh >= 152)) { color(C('pf', ['구속이 대단합니다.', '공 끝이 살아 있습니다.']), 0.3); if (!all) return; }
      if (all || (d.b === 3 && d.s === 2)) { color(C('pc', ['풀카운트, 승부구가 들어옵니다.', '여기서는 스트라이크를 던져야 합니다.']), 0.4); if (!all) return; }
      if (all || d.b === 3) { color(C('p3', ['타자가 유리한 카운트예요.', '여기서는 하나 기다려 볼 만합니다.']), 0.3); if (!all) return; }
      if (all || (d.s === 2 && d.b <= 1)) { color(C('p2', ['투수가 유리합니다. 유인구 하나.', '타자는 비슷하면 나가야 합니다.']), 0.25); if (!all) return; }
      if (all || (d.kind === 'swinging' && !d.fast)) color('변화구에 타이밍이 안 맞네요.', 0.25);
    },
    contact(d) {
      const r = d.res, f = r.fielder, out = /익수|중견수/.test(f || '');
      let line;
      if (r.type === 'HR') line = P('chr', ['쳤습니다! 큽니다!', '잘 맞았습니다! 큽니다!', '받아쳤습니다! 쭉쭉 뻗습니다!', '걷어 올렸습니다! 큽니다!', '통타! 멀리 갑니다!']);
      else if (r.kind === 'ground') line = r.fielded ? P('cg', [`쳤습니다, ${f} 쪽 땅볼.`, `때렸습니다, ${f} 앞.`, `${f} 앞으로 굴러갑니다.`, `땅볼, ${f} 쪽입니다.`]) : P('cgh', ['쳤습니다! 빠져나갑니다!', '때렸습니다! 내야를 뚫습니다!', '쳤습니다! 빠졌어요!']);
      else if (d.far) line = P('cfar', ['쳤습니다! 큽니다!', `쳤습니다! ${f} 쪽 큰 타구!`, '멀리 뻗습니다! 넘어갈까요?', `${f} 뒤로 갑니다!`]);
      else if (r.kind === 'line') line = P('cl', ['잘 맞은 타구!', `쳤습니다! ${f} 쪽!`, '라인 드라이브!', '날카로운 타구!']);
      else if (r.kind === 'pop') line = P('cp', ['높이 떴습니다.', '높이 뜬 타구.', `${f} 쪽으로 높이 뜹니다.`]);
      else line = P('cfl', [`쳤습니다, ${f} 쪽 뜬공.`, `${f} 쪽으로 떴습니다.`, out && '쳤습니다, 외야로 뜹니다.']);
      say('pbp', line, { pri: 3, cut: true, ttl: 900, hot: true });
    },
    hr() { say('pbp', P('hr', ['넘어갔습니다! 홈런!', '담장을 넘어갑니다! 홈런!', '홈런! 홈런입니다!', '넘어갑니다! 넘어갔습니다!', '그대로 담장 밖으로! 홈런!']), { pri: 4, cut: true, ttl: 1500, hot: true }); },
    result(d) {
      const r = d.res, nm = d.bt.name, f = r.fielder, hz = r.bb.hz, m = d.memo, t = today(d), out = /익수|중견수/.test(f || '');
      const flow = CRY[d.flow] || '';
      const chase = d.flow === 'chase' ? CHASE[Math.abs(d.R[0] - d.R[1]) === 1 ? 0 : 1] : '';
      const home = r.runs ? [flow, r.runs === 1 ? P('r1s', ['한 점 들어옵니다!', '주자 홈인!', '홈으로 들어옵니다!']) : P('rns', [`${NUM[r.runs]} 점 들어옵니다!`, `주자 ${NUM[r.runs]} 명 홈인!`]), shortS(d), chase] : '';
      let line, pri = 2;
      if (r.type === 'HR') {
        const kind = S.hr(d.flow, r.runs);
        line = [P('rhr', [[S.nameX(nm), kind], [kind, S.nameX(nm)]]), t && t.hr === 2 && '오늘 두 번째 홈런!', leadS(d)]; pri = 3;
      } else if (r.type === 'HIT') {
        line = [r.nb === 3 ? P('r3', [['3루타!', S.nameX(nm), '3루까지 갑니다!'], '3루타입니다! 빠른 발!', [S.nameX(nm), '3루에 슬라이딩! 세이프!']])
          : r.nb === 2 ? P('r2', ['2루타!', '2루타입니다!', [S.nameX(nm), '2루타!'], d.far && '펜스까지 굴러갑니다, 2루타!'])
            : r.infield ? P('rin', ['내야 안타! 발이 빨랐습니다.', '내야 안타, 1루에서 세이프!', '1루에서 세이프! 내야 안타.'])
              : d.far ? P('rfs', [`안타! ${f} 키를 넘어갑니다.`, '안타! 큰 타구가 떨어집니다.'])
                : out ? P('r1', [`안타! ${f} 앞에 떨어집니다.`, `${f} 앞 안타!`, '깨끗한 안타!', [S.nameX(nm), '안타로 나갑니다.'], '안타입니다!'])
                  : P('r1i', [`안타! ${f} 키를 넘깁니다.`, '안타! 내야를 넘어갑니다.', '깨끗한 안타!']),
        !r.runs && m && m.ch >= 2 && HH[Math.min(m.ch, 5) - 2], home];
        if (r.runs) pri = 3;
      } else if (r.type === 'E') { line = [P('re', [`실책! ${j(f, '이', '가')} 놓쳤습니다.`, '실책입니다. 타자 주자, 1루에 삽니다.', `아, ${f} 실책! 공을 떨어뜨립니다.`]), home]; if (r.runs) pri = 3; }
      else if (r.dp) line = P('rdp', ['병살타! 아웃 두 개!', `${f}에서 2루, 1루! 병살!`, '더블 플레이! 순식간에 아웃 두 개.', '병살로 연결합니다!']);
      else if (r.sac) { line = [flow, P('rsf', [['희생플라이! 3루 주자 홈인.', shortS(d)], [`${f} 뜬공, 3루 주자 들어옵니다.`, shortS(d)]])]; pri = 3; }
      else if (r.caught) {
        line = d.far ? P('rcf', [`${j(f, '이', '가')} 담장 앞에서 잡았습니다!`, `${f}, 끝까지 쫓아가 잡아냅니다!`, '아, 잡혔습니다! 큰 타구였는데요.'])
          : r.kind === 'line' ? P('rcl', [`${f} 정면, 직선타 아웃.`, `${j(f, '이', '가')} 그대로 잡습니다, 아웃.`, '직선타, 잡혔습니다.'])
            : P('rc', [`${j(f, '이', '가')} 잡았습니다, 아웃.`, `${f} 뜬공 아웃.`, `${f} 플라이로 물러납니다.`, `${f}, 여유 있게 잡습니다.`]);
      } else {
        line = [f === '1루수' ? P('rg1', ['1루수가 직접 밟습니다, 아웃.', '1루수 땅볼, 아웃.']) : f === '투수' ? P('rgp', ['투수 앞 땅볼, 아웃.', '투수가 직접 처리합니다, 아웃.'])
          : P('rg', [`${f} 잡아서 1루로, 아웃.`, `${f} 땅볼 아웃.`, `${f}, 침착하게 1루로. 아웃.`, ['1루에서 아웃!', `${f} 땅볼.`]]),
        r.runs > 0 && ['그 사이 한 점.', shortS(d)]];
        if (r.runs) pri = 3;
      }
      say('pbp', [line, r.type === 'OUT' && !r.runs && d.outs < 3 && Math.random() < 0.4 && S.outs(d.outs)], { pri, ttl: 3000, hot: r.runs > 0 || r.type === 'HR' });
      const all = !!tap, is = (c) => all || c;
      if (is(r.type === 'HR')) { color(C('ohr', ['완벽한 스윙이었습니다.', '실투를 놓치지 않았어요.', '맞는 순간 알았습니다.', '타구 속도가 엄청났어요.', (all || hz > 0) && '좋아하는 코스였어요. 놓치지 않죠.']), 1, { gap: 0, pri: 2, ttl: 6000 }); if (!all) return; }
      if (is(r.type === 'HIT' && r.runs)) { color(C('ort', ['값진 적시타입니다.', '집중력이 돋보입니다.', '찬스에 강하네요.', '여기서 해 줬습니다.']), 0.7, { gap: 4000, ttl: 4000 }); if (!all) return; }
      if (is(r.type === 'HIT' && m && m.hi === 3)) { color(C('ohi', ['타선이 살아났습니다.', '이번 이닝, 방망이가 터집니다.']), 0.8, { gap: 3000 }); if (!all) return; }
      if (is(r.type === 'HIT' && r.infield)) { color('발로 만든 안타입니다.', 0.5); if (!all) return; }
      if (is(r.type === 'HIT' && hz > 0)) { color(C('ohz', ['타자가 좋아하는 코스였어요.', '실투였습니다. 놓치지 않네요.']), 0.5); if (!all) return; }
      if (is(r.type === 'HIT' && r.nb >= 2)) { color(C('oxb', ['타구가 정말 빨랐습니다.', '제대로 받아쳤어요.']), 0.5); if (!all) return; }
      if (is(r.type === 'HIT')) { color(C('o1b', ['가볍게 밀어 쳤습니다.', '좋은 타격입니다.', '결대로 잘 쳤어요.']), 0.3); if (!all) return; }
      if (is(r.type === 'E')) { color(C('oe', ['아쉬운 수비입니다.', '서두르다 놓쳤네요.']), 0.7, { gap: 4000 }); if (!all) return; }
      if (is(r.dp)) { color(C('odp', ['깔끔한 병살 수비예요.', '투수를 도와주는 수비입니다.']), 0.6, { gap: 4000 }); if (!all) return; }
      if (is(r.caught && d.far)) { color(C('ocf', ['잘 맞았는데 아쉽습니다.', '조금만 더 뻗었다면요.']), 0.6); if (!all) return; }
      if (is(r.type === 'OUT' && hz < 0)) { color(C('ocz', ['약한 코스를 건드렸어요.', '투수의 승리입니다.']), 0.4); if (!all) return; }
      if (is(r.type === 'OUT')) color(C('oo', ['수비가 안정적입니다.', '기본에 충실한 수비예요.', '수비 위치가 좋았습니다.']), 0.15);
    },
    change(d) {
      const tail = d.halfRuns ? S.runsIn(d.halfRuns) : d.lob >= 2 ? LOB[Math.min(d.lob, 3) - 2] : '';
      say('pbp', [P('chg', ['쓰리 아웃, 공수교대.', '쓰리 아웃, 이닝 종료.', '이닝이 끝납니다. 공수교대.', '쓰리 아웃입니다.']), tail], { pri: 2, ttl: 2600 });
      const all = !!tap, is = (c) => all || c;
      if (is(d.three)) { color(C('c3', ['삼자범퇴, 깔끔합니다.', '공 몇 개로 이닝을 끝냈어요.']), 0.6, { gap: 3000 }); if (!all) return; }
      if (is(d.halfRuns >= 3)) { color(C('cbig', ['빅이닝이 됐습니다.', '타선이 폭발했어요.']), 0.7, { gap: 3000 }); if (!all) return; }
      if (is(!d.halfRuns && d.lob >= 2)) { color(C('clob', ['찬스를 살리지 못했습니다.', '투수가 위기를 잘 넘겼어요.']), 0.6, { gap: 3000 }); if (!all) return; }
      if (is(d.inn >= 7 && Math.abs(d.R[0] - d.R[1]) <= 1)) { color(C('clate', ['한 점 승부, 집중해야 합니다.', '이제 실수 하나가 승부를 가릅니다.']), 0.5); if (!all) return; }
      if (is(d.prevPc >= 60)) color('투구수가 많아졌습니다. 지칠 때가 됐어요.', 0.4);
    },
    end(d) {
      const [a, h] = d.R, win = a > h ? d.away : d.home, mine = a === h ? 0 : (a > h ? 0 : 1) === d.me ? 1 : -1, all = !!tap;
      say('pbp', a === h ? ['경기 종료.', S.score(d.R), '무승부입니다.'] : P('end', [['경기 종료!', S.score(d.R), S.win(win)], ['경기 끝났습니다!', S.score(d.R), S.win(win)]]), { pri: 4, cut: true, ttl: 3000, hot: true });
      lastCol = Date.now();
      if (all || mine > 0) say('col', C('endw', ['정말 좋은 경기였습니다.', '투타 모두 좋았습니다.']), { pri: 4, ttl: 9000 });
      if (all || mine < 0) say('col', C('endl', ['아쉽지만 다음 경기가 있습니다.', '내일은 다를 겁니다.']), { pri: 4, ttl: 9000 });
      if (all || mine === 0) say('col', '끝까지 팽팽했습니다.', { pri: 4, ttl: 9000 });
      say('pbp', P('bye', ['함께해 주셔서 감사합니다.', '지금까지 중계였습니다. 감사합니다.']), { pri: 4, ttl: 15000 });
    },
  };
  const DEMO = { pbp: ['쳤습니다! 큽니다!', '담장을 넘어갑니다! 홈런!'], col: ['맞는 순간 알았습니다.', '완벽한 스윙이었습니다.'] };

  return {
    // 소리를 끄면 목소리는 멈추고 자막만 남는다
    set(v) { sound = !!v; hush(); if (touched) loadVoice(); },
    pause(v) { hidden = !!v; if (hidden) hush(); },
    // 첫 터치 때 한 번 불러 둔다 (그래야 나중에 스스로 말할 수 있는 기기가 있다). 이때 AI 음성 파일도 받기 시작한다
    unlock() {
      touched = true; loadVoice();
      if (!synth || unlocked) return;
      unlocked = true; load();
      try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; u.lang = 'ko-KR'; synth.speak(u); } catch (e) { /* 무시 */ }
    },
    // 경기에서 일어난 일을 받아 기록하고, 중계가 켜져 있으면 말한다
    event(name, d) {
      try {
        track(name, d);
        if (!ok() || !EV[name]) return;
        if (name === 'start' || name === 'resume') loadVoice();
        idleN = 0; live = name === 'end' ? null : d;
        EV[name](d);
        if (!cur && !q.length) armIdle();
      } catch (e) { /* 중계가 경기를 멈추면 안 된다 */ }
    },
    hush,
    memo: newMemo,
    // 자막을 그릴 곳을 알려 준다: fn(역할 'pbp'|'col'|null, 글)
    caption(fn) { capFn = fn; },
    get capOn() { return prefs.on && prefs.cap; },
    get on() { return ok(); },
    // 지금 AI 음성으로 말하고 있는지 (화면에 "AI 음성"이라고 밝히려고)
    get aiOn() { return prefs.on && prefs.ai && VO.state === 'ready' && soundOn(); },
    // 설정 화면용
    info() {
      load();
      const p = roleOf('pbp'), c = roleOf('col');
      return { supported: !!synth, sound, on: prefs.on, cap: prefs.cap, ai: prefs.ai, voice: VO.state, pbp: prefs.pbp, col: prefs.col, tone: prefs.tone,
        voices: voices.map((v) => ({ name: v.name, label: label(v) })),
        auto: { pbp: p.voice ? label(p.voice).split(' · ')[0] : '', col: c.voice ? label(c.voice).split(' · ')[0] : '', tone: p.voice && isMale(p.voice) ? 'n' : 'l' } };
    },
    setPref(k, v) {
      if (!(k in prefs)) return;
      prefs[k] = typeof prefs[k] === 'boolean' ? !!v : String(v || '');
      keep(); hush(); loadVoice();
    },
    // 들어보기. 돌려주는 값: true 말하기 시작 · 'loading' 목소리 파일을 받는 중 · false 소리가 꺼져 있음
    demo(role) {
      if (!soundOn()) return false;
      hush();
      if (prefs.ai && VO.state !== 'ready') { const failed = VO.state === 'fail'; loadVoice(true); if (!failed && VO.state === 'loading') return 'loading'; }   // 받지 못했던 때에는 기기 목소리로 들려주고, 뒤에서 다시 받아 본다
      say(role === 'col' ? 'col' : 'pbp', DEMO[role === 'col' ? 'col' : 'pbp'], { pri: 4, ttl: 3000, hot: role !== 'col', force: true });
      return true;
    },
    // 목소리 파일을 만드는 도구용 (tools/voice): 나올 수 있는 조각을 모은다
    tool: { tap(fn) { tap = fn; }, spy(fn) { spy = fn; }, dict, demo: DEMO, idle: idleSay },
    get said() { return said.slice(); },
    get missed() { return missed.slice(); },
    get busy() { return !!cur || q.length > 0; },
    // 들어보기를 눌렀는데 소리가 나지 않는 화면인지 (null 은 아직 모름)
    get works() { return works; },
  };
})();
