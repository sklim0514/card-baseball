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
  let waiting = false, flying = false, held = null, waitT0 = 0, nudgeT = 0, saidNth = false, cntAt = 0;   // 쉬는 시간 이야기: 경기가 내 공을 기다리는 중 · 공이 날아가는 중 · 공 하나를 부른 뒤에 이을 말 · 기다리기 시작한 때 · 재촉한 때 · 방금 "3구째,"를 말했는지
  let wantHold = 0, chatEnd = 0, topics = {};   // 주고받기: 경기가 기다려 주었으면 하는 시간(ms) · 지금 주고받는 말이 끝날 때 · 이번 경기에서 이미 꺼낸 이야깃거리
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
  const PAUSE = [0.10, 0.21, 0.04, 0.13];   // 조각 사이에 쉬는 시간(초): 쉼표 뒤 · 문장이 끝난 뒤 · 말이 이어질 때("박승민의" 뒤) · 외친 말 뒤 (묶음의 index.json 에 값이 있으면 그것을 쓴다)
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
  // 방어율은 "3점" "45." 두 조각으로 읽지만, 글로는 3.45 로 적는다 (자막과 기기 목소리용)
  const eraText = (t) => t.replace(/(\d)점 (\d\d)\./g, '$1.$2.');
  /* ----- 자막: 긴 말은 한꺼번에 띄우지 않고, 말하는 데 맞춰 토막토막 보여 준다 (방송 자막처럼) ----- */
  const CAP_MAX = 25;   // 한 번에 보여 줄 글자 수: 가로 화면의 한 줄, 세로 화면의 두 줄에 들어가는 만큼
  // 조각들을 쉼표·마침표에서 끊어 토막으로 묶는다. 토막마다 { text 글, seg·frac 몇 번째 조각의 어디(0~1)에서 시작하는지, c0 전체 글에서 몇 번째 글자인지 }
  function capPlan(segs) {
    const groups = [], size = (g) => g.reduce((n, x) => n + x.text.length + 1, -1);
    let g = null, pos = 0;
    segs.forEach((seg, i) => {
      let at = 0;
      const raws = [];
      (seg.match(/[^.,!?]+[.,!?]*\s*/g) || [seg]).forEach((r) => { const k = raws.length - 1; if (k >= 0 && /\d,\s*$/.test(raws[k]) && /^\d/.test(r)) raws[k] += r; else raws.push(r); });   // "1, 3루"는 쉼표에서 끊지 않는다
      raws.forEach((raw) => {
        const text = raw.trim(), piece = { text, seg: i, frac: at / seg.length, c0: pos };
        at += raw.length;
        if (!text) return;
        pos += text.length + 1;
        if (g && size(g) + 1 + text.length <= CAP_MAX) return g.push(piece);
        // 새 토막을 연다. 앞 토막이 문장 중간("마운드에는," · "박승민의")에서 끝났으면 그 끝을 새 토막으로 넘겨 문장이 갈라지지 않게 한다
        const next = [piece];
        while (g && g.length > 1 && !/[.!?]$/.test(g[g.length - 1].text) && size(next) + 1 + g[g.length - 1].text.length <= CAP_MAX) next.unshift(g.pop());
        groups.push(g = next);
      });
    });
    return groups.map((x) => ({ text: eraText(x.map((y) => y.text).join(' ')), seg: x[0].seg, frac: x[0].frac, c0: x[0].c0 }));
  }
  // AI 음성: 조각을 차례로 이어서 튼다. 쉼표로 끝난 조각 뒤는 짧게, 문장이 끝난 조각 뒤는 조금 길게 쉰다
  // mark(조각마다 시작 시각, 길이): 자막이 목소리를 따라가도록 알려 준다 (지금부터 몇 초 뒤인지. 목소리 파일이 없는 조각은 길이 0)
  function playClips(it, id, end, read, mark) {
    const v = Sfx.voice(), table = (VO.idx.clips || {})[it.role] || {}, hot = (it.role === 'pbp' && (VO.idx.clips || {}).hot) || {};
    const list = it.segs.filter((x) => (table[x] ? true : (miss(it.role, x), false)));
    if (!v || !list.length) return read();
    if (v.ac.state !== 'running') { works = false; return read(); }   // 아직 소리를 낼 수 없는 화면이면 자막만
    cur.wd = setTimeout(end, 5000);   // 소리를 푸는 데 너무 오래 걸리면 넘어간다
    // 외침 바로 앞에 오는 "박상희의" 는 높게 읽힌 것으로 바꿔 쓴다 ("박상희의 역전 투런 홈런!" 한가운데서 목소리가 꺼지지 않게)
    const lead = (x, i) => hot[x] && /!$/.test(list[i + 1] || '');
    Promise.all(list.map((x, i) => (lead(x, i) ? buffer(v.ac, 'hot', x, hot[x]) : buffer(v.ac, it.role, x, table[x])))).then((clips) => {
      if (!cur || cur.id !== id) return;
      clearTimeout(cur.wd);
      const g = v.ac.createGain(); g.gain.value = VO.idx.gain || 1; g.connect(v.out);
      const t0 = v.ac.currentTime, starts = [], gap = VO.idx.pause || PAUSE;
      let t = t0 + 0.03;
      const srcs = clips.map((c, i) => {
        const x = v.ac.createBufferSource(); x.buffer = c.b; x.connect(g); x.start(t, c.from, c.len);
        starts.push(t - t0);
        t += c.len + (i === clips.length - 1 ? 0 : /,$/.test(list[i]) ? gap[0] : /!$/.test(list[i]) ? gap[3] : /[.?]$/.test(list[i]) ? gap[1] : gap[2]);   // 외친 말("큽니다!") 뒤에는 숨 돌릴 틈 없이 다음 말이 온다
        return x;
      });
      if (mark) {
        let k = 0, at = 0.03;
        const st = [], len = [];
        it.segs.forEach((x) => { if (k < list.length && list[k] === x) { at = starts[k]; st.push(at); len.push(clips[k].len); at += clips[k].len; k++; } else { st.push(at); len.push(0); } });
        mark(st, len);
      }
      cur.srcs = srcs; cur.gain = g; cur.ac = v.ac;
      srcs[srcs.length - 1].onended = end;
      cur.wd = setTimeout(end, (t - v.ac.currentTime) * 1000 + 600);
      cur.endAt = Date.now() + (t - v.ac.currentTime) * 1000;   // 이 말이 끝날 때 (쉬는 시간 이야기를 끊을지 마저 할지 정할 때 본다)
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
      // 이어서 할 말(묻고 답하기·주고받기)은 급한 말(삼진·타구·득점, 3 이상)이 기다리지 않으면 바로 잇는다: 물었으면 답을 듣고, 다음 타자 소개는 그 뒤에 한다.
      // 경기가 잠잠할 때 꺼낸 이야기(0)와 짧게 받아 주는 말은 다른 말이 기다리면 그만둔다
      // 이을 때는 줄을 서지 않고 곧바로 말한다 (기다리던 타자 소개가 답보다 먼저 나오면 안 된다)
      // 쉬는 시간 이야기는 공이 날아가는 동안에는 잇지 않고 쥐고 있다가(held), 그 공을 부른 뒤에 잇는다 (물었으면 공 하나 보고 답한다)
      // 그 사이에 공 판정 같은 경기 중계가 줄을 섰으면 그 뒤에 잇는다. 타석이 끝났으면(c.drop) 잇지 않는다
      const tail = c.drop ? null : it.tail;
      if (tail && tail.idle && !hidden) {
        if (flying) { held = tail; return pump(); }
        if (q.some((x) => !x.idle)) { tail.until = Date.now() + 6000; q.push(tail); return pump(); }
      }
      const next = tail && !q.some((x) => x.pri > (tail.pri >= 1 ? 2 : tail.pri)) ? tail : null;
      if (next && !hidden && !gap && (next.force ? soundOn() : ok())) return speak(next);
      pump();
    };
    // 자막 토막: 첫 토막은 바로 띄우고, 다음 토막은 말이 거기에 이를 때 띄운다 (앞으로만 넘어간다)
    const caps = prefs.cap && !it.force ? capPlan(it.segs) : [];
    let shown = -1, paced = false;
    const show = (j) => { if (cur && cur.id === id && j > shown && caps[j]) { shown = j; caption(it.role, caps[j].text); } };
    const later = (j, ms) => setTimeout(() => show(j), Math.max(0, ms));
    const pace = (ms) => { if (!paced) { paced = true; caps.forEach((c, j) => { if (j) later(j, c.c0 * ms); }); } };   // 목소리의 시각을 모를 때: 글자 수로 어림한다
    const read = () => { if (cur && cur.id === id) { clearTimeout(cur.wd); clearTimeout(cur.dk); cur.wd = setTimeout(end, 600 + it.text.length * 115); cur.endAt = Date.now() + 600 + it.text.length * 115; pace(115); } };   // 소리 없이 자막만: 읽을 시간만큼 띄워 둔다
    cur = { id, pri: it.pri, idle: !!it.idle, more: !!it.tail, drop: false, endAt: 0, wd: 0, dk: 0, srcs: null };
    said.push((it.role === 'col' ? '해설 ' : '캐스터 ') + it.text); if (said.length > 60) said.shift();
    show(0);
    if (!soundOn()) return read();
    if (prefs.ai && VO.state === 'ready') return playClips(it, id, end, read, (st, len) => { paced = true; caps.forEach((c, j) => { if (j) later(j, (st[c.seg] + c.frac * len[c.seg]) * 1000 - 40); }); });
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
    const loud = () => { if (cur && cur.id === id) { duck(true); pace(150 / u.rate); } };   // 실제로 말이 시작된 뒤에만 관중 소리를 낮춘다
    u.onstart = loud; u.onend = done; u.onerror = done;
    u.onboundary = (e) => { if (e && e.charIndex > 0) { let j = 0; while (j + 1 < caps.length && caps[j + 1].c0 <= e.charIndex) j++; show(j); } };   // 어디까지 읽었는지 알려 주는 기기에서는 그대로 따라간다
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
     o: { pri 급한 정도(0~4), ttl 이 시간 안에 시작 못 하면 버림(ms), cut 지금 하는 덜 급한 말을 끊고 시작, hot 들뜬 목소리, force 중계가 꺼져 있어도 말하기(들어보기), idle 쉬는 시간 이야기(경기가 움직이면 물러난다),
          tail 이 말이 끝나면 곧바로 이어서 할 말 [역할, 조각들, o] } */
  function make(role, parts, o = {}) {
    const segs = flat(parts);
    if (spy && segs.length) spy(role, segs);
    const it = { role, segs, text: eraText(segs.join(' ')), pri: o.pri == null ? 1 : o.pri, until: Date.now() + (o.ttl || 1500), hot: !!o.hot, force: !!o.force, idle: !!o.idle };
    if (o.tail) { const t = make(o.tail[0], o.tail[1], Object.assign({ pri: it.pri, idle: it.idle }, o.tail[2])); if (t.segs.length) it.tail = t; }
    return it;
  }
  function say(role, parts, o = {}) {
    if (tap) { flat(parts).forEach((x) => tap(role, x)); if (o.tail) say(o.tail[0], o.tail[1], o.tail[2] || {}); return; }
    if (!(o.force ? soundOn() : ok())) { if (spy) make(role, parts, o); return; }
    const it = make(role, parts, o), segs = it.segs;
    if (!segs.length) return;
    clearTimeout(idleT);
    // 쉬는 시간 이야기를 하던 중에 경기가 움직였다: 거의 다 말했으면(볼·스트라이크는 0.7초, 급한 말은 0.45초 안) 마저 하게 두고, 아니면 그 자리에서 끊고 경기를 중계한다
    const yield0 = !it.idle && it.pri >= 1 && !!cur && cur.idle && !(cur.endAt && cur.endAt - Date.now() < (it.pri >= 3 ? 450 : 700));
    if (o.cut || yield0) {
      if (o.cut) {
        if (lastCol > Date.now()) lastCol = Date.now() - 6000;   // 주고받던 말이 끊겼다: 해설위원은 방금 일어난 일을 바로 말할 수 있다
        chatEnd = 0;
      }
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
    q = []; clearTimeout(gap); gap = 0; clearTimeout(idleT); live = null; waiting = false; flying = false; held = null;
    const old = cur;
    if (cur) { clearTimeout(cur.wd); clearTimeout(cur.dk); cur = null; }
    silence(old);
    if (synth) gap = setTimeout(() => { gap = 0; pump(); }, 90);   // 멈춘 직후 바로 말하면 씹히는 기기가 있다
    caption(null, '');
    clearTimeout(quiet); if (typeof Sfx !== 'undefined') Sfx.duck(false);
  }
  // 해설위원의 한마디: 너무 자주 끼어들지 않게 간격을 둔다
  // o.ask: 가끔 캐스터가 먼저 묻고("어떻게 보셨습니까?") 해설위원이 답한다. 해설이 끝나면 캐스터가 가끔 받아 준다("네.")
  // o.more: [캐스터가 받아서 잇는 말, 해설위원의 답] — 가끔 한 번 더 주고받는다 (다음 타자 소개는 그 뒤로 밀린다)
  function color(text, prob = 1, o = {}) {
    if (tap) { say('col', text); if (o.more) { say('pbp', o.more[0]); say('col', o.more[1]); } return; }
    const now = Date.now();
    if (held || (cur && cur.idle && cur.more && !cur.drop)) return;   // 쉬는 시간에 물어 둔 말이 있다: 공을 부른 뒤에는 그 답을 먼저 듣는다
    if (!text || Math.random() > prob || now - lastCol < (o.gap == null ? 9000 : o.gap)) return;
    lastCol = now;
    const opt = Object.assign({ pri: 1, ttl: 2400 }, o), r = Math.random();
    delete opt.more; delete opt.ask; delete opt.gap;
    let ms = 600 + flat(text).join(' ').length * 120;
    if (o.more && r < 0.55) {
      ms += 600 + flat(o.more).join(' ').length * 120;
      opt.pri = Math.max(opt.pri, 2);
      opt.tail = ['pbp', o.more[0], { pri: opt.pri, tail: ['col', o.more[1], { pri: opt.pri }] }];
      lastCol = now + ms; wantHold = Math.max(wantHold, 6500);
    } else if (r < 0.3) opt.tail = ['pbp', P('ack', ACK), { pri: 0 }];
    const ask = o.ask && Math.random() < 0.4;
    if (ask || opt.pri >= 2) chatEnd = Math.max(chatEnd, now) + ms + (ask ? 2200 : 0);   // 묻고 답하는 동안과 급이 높은 해설 동안에는 다음 타자 소개가 기다린다
    if (ask) return say('pbp', P('ask', ASK), { pri: opt.pri, ttl: opt.ttl, tail: ['col', text, opt] });
    say('col', text, opt);
  }
  /* 주고받기(티키타카): 캐스터와 해설위원이 차례로 말을 잇는다. turns: [[역할, 조각들], …] (빈 차례는 건너뛴다)
     o: { pri, ttl 첫 말이 차례를 기다릴 수 있는 시간, hold 다음 공을 던지기 전에 경기가 기다려 줄 가장 긴 시간(ms), idle 쉬는 시간 이야기 }
     더 급한 말(삼진·타구)이 나오면 거기서 끊기고, 같은 급의 말(다음 타자 소개)은 이 이야기가 끝난 뒤에 나온다 */
  function chat(turns, o = {}) {
    const list = turns.filter((t) => t && flat(t[1]).length);
    if (tap) { list.forEach((t) => say(t[0], t[1])); return true; }
    if (!list.length) return false;
    const pri = o.pri == null ? 1 : o.pri, now = Date.now(), ms = list.reduce((n, t) => n + 300 + flat(t[1]).join(' ').length * 120, 0);
    let tail = null;
    for (let i = list.length - 1; i >= 1; i--) tail = [list[i][0], list[i][1], tail ? { pri, tail } : { pri }];
    if (!o.idle) { lastCol = now + ms; chatEnd = Math.max(chatEnd, now) + ms; }   // 주고받는 동안에는 다른 해설이 끼어들지 않는다 (쉬는 시간 이야기는 경기 중계를 막지 않는다)
    wantHold = Math.max(wantHold, Math.min(o.hold == null ? 10000 : o.hold, ms + 3000));   // 앞에 타자 소개가 있을 수 있어서 3초를 더 본다
    say(list[0][0], list[0][1], Object.assign({ pri, ttl: o.ttl || 2600, idle: !!o.idle }, tail ? { tail } : {}));
    return true;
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

  /* ----- 중계 대사 -----
     실제 프로야구 TV 중계가 말하는 차례를 따른다 (2026-12 에 중계 자막 여러 편과 캐스터들의 글을 읽고 정리):
     · 타구: 치는 동작(때렸습니다·끌어당겼습니다·밀어 쳤습니다) → 방향(왼쪽·센터 쪽·오른쪽) → 수비수 → 결과 → "원 아웃"
     · 아웃: 아웃을 잡은 직후에는 "원 아웃·투 아웃", 상황을 간추릴 때는 "무사·1사·2사 1, 2루"
     · 볼카운트: 볼 먼저("원 볼 투 스트라이크", "투 앤 투"). 매번 읽지 않고 초구·투 스트라이크·쓰리 볼·풀카운트 때 주로 읽는다
     · 점수: 난 직후와 이닝이 끝날 때 말한다 ("3회초가 끝났습니다. 2 대 1.")
     · 해설위원: "~거든요 · ~죠 · ~네요 · ~어요" 말투, 캐스터가 묻고("어떻게 보셨습니까?") 받아 준다("네.", "그렇군요.")
     · 기록: 타자가 처음 나올 때 시즌 기록("시즌 타율, 3할 2푼 1리. 5홈런."), 그다음부터는 오늘 기록("오늘 3타수 1안타."). 투수는 승패와 방어율.
       캐스터가 숫자를 읽으면 해설위원이 그 숫자의 뜻을 풀어 주고, 캐스터가 다시 묻는 식으로 주고받는다 (chat)
     특정 캐스터·해설위원의 이름난 말버릇(유행어)은 쓰지 않는다. */
  const BALLS = ['노 볼', '원 볼', '투 볼', '쓰리 볼'], STRIKES = ['노 스트라이크', '원 스트라이크', '투 스트라이크'], OUTS = ['노 아웃', '원 아웃', '투 아웃'], SA = ['무사', '1사', '2사'];
  const NUM = ['', '한', '두', '세', '네', '다섯'], ORD = ['', '첫', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열', '열한', '열두'];
  const PN = ['', '초구', '2구째', '3구째', '4구째', '5구째', '6구째', '7구째', '8구째', '9구째', '10구째'];
  const WHERE = ['몸쪽', '바깥쪽', '높은', '낮은', '몸쪽 높은', '몸쪽 낮은', '바깥쪽 높은', '바깥쪽 낮은', '가운데'];
  const HR_FLOW = { walkoff: '끝내기 ', first: '선제 ', turn: '역전 ', tie: '동점 ', ahead: '균형을 깨는 ', more: '달아나는 ', chase: '추격의 ' }, HR_RUNS = ['', '솔로 홈런', '투런 홈런', '쓰리런 홈런', '만루 홈런'];
  const BB_FLOW = { walkoff: '끝내기 ', turn: '역전 ', tie: '동점 ' };
  const KS = [5, 7, 10], KMH = [150, 159], MAX_SCORE = 15, MAX_RUNS = 9, MAX_K = 12, MAX_AB = 5, PCS = [50, 60, 70, 80, 90, 100];
  const IN3 = ['2루수', '유격수', '3루수'], INF = ['투수', '1루수'].concat(IN3), OUTF = ['좌익수', '중견수', '우익수'], FIELD = INF.concat(OUTF);
  // 타구가 간 쪽 (L 왼쪽 · C 가운데 · R 오른쪽)
  const DIR = {
    x: { L: '왼쪽!', C: '센터 쪽!', R: '오른쪽!' },
    fly: { L: '왼쪽으로 떴습니다.', C: '센터 쪽으로 떴습니다.', R: '오른쪽으로 떴습니다.' },
    deep: { L: '왼쪽 깊숙이 갑니다!', C: '센터 쪽 깊숙이 갑니다!', R: '오른쪽 깊숙이 갑니다!' },
    wall: { L: '왼쪽 담장을 넘어갑니다!', C: '가운데 담장을 넘어갑니다!', R: '오른쪽 담장을 넘어갑니다!' },
    hit: { L: '왼쪽에 안타!', C: '중견수 앞에 안타!', R: '오른쪽에 안타!' },
    gap: { L: '좌중간을 가릅니다!', R: '우중간을 가릅니다!' },
    line: { L: '3루 선상을 타고 흐릅니다!', R: '1루 선상을 타고 흐릅니다!' },
    foul: { L: '3루 쪽 파울.', R: '1루 쪽 파울.' },
  };
  const HOLE = ['3루 선상!', '3유간!', '센터 쪽!', '1, 2루간!', '1루 선상!'];   // 내야를 빠져나가는 땅볼이 지나는 곳
  const HOME1 = ['', '1루 주자가 홈까지 들어옵니다!', '2루 주자, 홈으로 들어옵니다!', '3루 주자, 홈으로 들어옵니다!'], HOMEN = ['주자, 홈으로 들어옵니다!', '주자 두 명이 들어옵니다!', '주자 세 명이 모두 들어옵니다!'];
  const RBI = [null, ['', '적시타!', '2타점 적시타!', '3타점 적시타!'], ['', '적시 2루타!', '2타점 2루타!', '싹쓸이 2루타!'], ['', '적시 3루타!', '2타점 3루타!', '싹쓸이 3루타!']];
  const KK = ['두 타자 연속 삼진!', '세 타자 연속 삼진!'], HH = ['연속 안타!', '세 타자 연속 안타!', '네 타자 연속 안타!', '안타가 계속 이어집니다!'];
  const NONE = ['무사 주자 없는 상황,', '1사 주자 없는 상황,', '2사 주자 없는 상황,'], NONE_P = ['무사, 주자 없습니다.', '1사, 주자 없습니다.', '2사, 주자 없습니다.'];
  // 앞선 타석의 결과 (타자를 소개할 때 캐스터가 덧붙인다)
  const LAST = {
    K: '앞선 타석에서는 삼진으로 물러났습니다.', BB: '앞선 타석에서는 볼넷을 골라냈습니다.', H1: '앞선 타석에 안타가 있습니다.', H2: '앞선 타석에 2루타가 있습니다.', H3: '앞선 타석에 3루타가 있습니다.',
    HR: '앞선 타석에 홈런이 있습니다.', GO: '앞선 타석에서는 땅볼로 물러났습니다.', FO: '앞선 타석에서는 뜬공으로 물러났습니다.', DP: '앞선 타석에서는 병살타가 나왔습니다.', SF: '앞선 타석에 희생플라이가 있습니다.', SB: '앞선 타석에서는 희생번트를 댔습니다.', E: '앞선 타석에서는 상대 실책으로 나갔습니다.',
  };
  const SERIES = ['와일드카드 결정전,', '준플레이오프,', '플레이오프,', '한국시리즈,'];   // 가을야구
  const PAN = ['오늘 첫 타석입니다.', '오늘 두 번째 타석입니다.', '오늘 세 번째 타석입니다.', '오늘 네 번째 타석입니다.', '오늘 다섯 번째 타석입니다.'];
  const ASK = ['어떻게 보셨습니까?', '지금 장면, 어떻게 보셨어요?', '위원님은 어떻게 보셨습니까?'], ACK = ['네.', '그렇군요.', '그렇습니다.', '네, 맞습니다.', '말씀 듣고 보니 그렇네요.'];   // 캐스터가 해설위원에게 묻는 말, 받아 주는 말
  // 시즌 기록을 읽을 때 쓰는 말
  const MAX_HR = 20, MAX_RBI = 30, MAX_WL = 16, MAX_RA = 15;
  const SEASON = ['시즌 타율은,', '시즌 성적,', '시즌 첫 안타를 노립니다.', '시즌 타율은 아직 1할이 안 됩니다.', '시즌 타율이 무려 10할입니다.', '올 시즌 타율은,', '이 선수의 시즌 타율,'];
  const AFTER = ['동점이 됩니다.', '이제 한 점 차입니다.', '동점입니다.'];
  const ONCE = ['오늘 두 번째 홈런!', '끝내기!', '경기를 끝냅니다!', '선취점!', '역전!', '동점!', '균형이 깨집니다.', '한 점을 더합니다.', '점수 차를 벌립니다.', '승부는 원점으로 돌아갑니다.',
    '그 사이 3루 주자가 들어옵니다.', '경기 종료.', '무승부입니다.'];
  const on = (c) => !!tap || !!c;   // 목소리 파일을 만들 때(tap)는 조건에 걸린 말도 빠짐없이 모은다
  const atBat = (d) => (d.half ? d.home : d.away);
  const bases = (b) => (b[0] && b[1] && b[2] ? '만루' : [b[0] && '1', b[1] && '2', b[2] && '3'].filter(Boolean).join(', ') + '루');
  const runners = (b) => (b[0] && b[1] && b[2] ? '만루' : '주자 ' + bases(b));
  const tn = (t, a, b) => j(t.nick, a, b);
  // 값이 여러 가지인 조각들. 값마다 목소리 파일이 하나씩 있다 (아래 dict 가 모두 늘어놓는다)
  const S = {
    name: (n) => `${n}.`, nameX: (n) => `${n}!`, nameOf: (n) => `${n}의`,
    ord: (o) => `${o}번 타자,`,
    inn: (d) => `${d.inn}회${d.half ? '말' : '초'},`, innEnd: (inn, half) => `${inn}회${half ? '말이' : '초가'} 끝났습니다.`,
    score: (R) => `${Math.max(R[0], R[1])} 대 ${Math.min(R[0], R[1])}.`,
    outs: (n) => `${OUTS[n]}.`, outsC: (n) => `${OUTS[n]},`, outsOn: (n, b) => `${OUTS[n]} ${runners(b)},`,
    sa: (n, b) => `${SA[n]} ${bases(b)}.`, saC: (n, b) => `${SA[n]} ${bases(b)},`, lob: (b) => (b[0] && b[1] && b[2] ? '만루 기회를 살리지 못했습니다.' : `잔루는 ${bases(b)}.`),
    count: (b, s) => (b === 3 && s === 2 ? '풀카운트.' : `${BALLS[b]} ${STRIKES[s]}.`),
    pn: (n) => `${PN[n]},`,
    kmh: (k) => `${k}킬로미터,`, kmhX: (k) => `${k}킬로미터가 찍혔습니다.`,
    pc: (n) => `투구 수 ${n}개를 넘겼습니다.`,
    pitch: (pn) => `${pn},`, pSwing: (pn) => `${pn}에 헛스윙!`, pKs: (pn) => `${pn}에 헛스윙, 삼진!`, pKc: (pn) => `${pn}에 얼어붙었습니다, 삼진!`,
    attack: (t) => `${t.nick}의 공격입니다.`, last: (t) => `${t.nick}의 마지막 공격입니다.`, win: (t) => `${t.nick}의 승리입니다!`,
    lead: (t) => `${tn(t, '이', '가')} 앞서 있습니다.`, ahead: (t) => `${tn(t, '이', '가')} 앞서 갑니다.`, flip: (t) => `${tn(t, '이', '가')} 경기를 뒤집습니다!`,
    chase: (t) => `${tn(t, '이', '가')} 추격합니다.`, first: (t) => `${tn(t, '이', '가')} 먼저 점수를 냅니다.`,
    versus: (a, h) => `${a.nick} 대 ${h.nick},`, match: (a, h) => `${j(a.full, '과', '와')} ${h.full}의 경기입니다.`,
    hr: (flow, runs) => `${HR_FLOW[flow] || ''}${HR_RUNS[runs]}!`,
    bb: (flow) => `${BB_FLOW[flow] || ''}밀어내기 볼넷!`,
    kNth: (k) => `오늘 ${ORD[k]} 번째 탈삼진.`,
    runsIn: (n) => (n <= MAX_RUNS ? `이번 공격에서 ${n}점을 냈습니다.` : '이번 공격에서 대량 득점을 했습니다.'),
    avg: (ab, h) => (h ? `오늘 ${ab}타수 ${h}안타.` : `오늘 ${ab}타수 무안타.`),
    hitsToday: (h) => `오늘 벌써 안타가 ${NUM[Math.min(h, 5)]} 개입니다.`,
    strong: (w) => `${w} 공에 강한 타자입니다.`, weak: (w) => `${w} 공에 약점이 있어요.`, attackAt: (w) => `${w} 공으로 승부해야 합니다.`,
    pitchGood: (pn) => `${j(pn, '이', '가')} 좋았습니다.`, pitchBest: (pn) => `결정구 ${pn}, 완벽했어요.`, main: (pn) => `주무기는 ${j(pn, '이에요', '예요')}.`,
    // 시즌 기록. 타율 0.321 → "3할 2푼" + "1리." (리가 없으면 "3할 2푼.") · 방어율 3.45 → "방어율 3점" + "45."
    hp: (h, p) => (p ? `${h}할 ${p}푼` : `${h}할`), hpX: (h, p) => (p ? `${h}할 ${p}푼.` : `${h}할.`), ri: (r) => `${r}리.`,
    eraP: (i) => `방어율 ${i}점`, eraI: (i) => `${i}점`, eraD: (n) => `${n < 10 ? '0' : ''}${n}.`,
    hrN: (n) => `${n}홈런.`, rbiN: (n) => `${n}타점.`, hrNth: (n) => `시즌 ${n}호 홈런입니다.`,
    winN: (n) => (n ? `${n}승` : '승리 없이'), lossN: (n) => (n ? `${n}패,` : '무패,'),
    thru: (n) => `오늘 ${n}회까지`, ra: (n) => (n ? `${n}실점.` : '무실점.'),
    teamC: (t) => `${t.nick},`, tAvg: (t) => `${t.nick}의 팀 타율,`, tEra: (t) => `${t.nick}의 팀 방어율,`,
    rankNow: (n) => `현재 리그 ${n}위입니다.`, rankIs: (n) => `리그 ${n}위입니다.`,
    nth: (n) => `${n}차전입니다.`,
    cBat: (t) => `타격은 ${t.nick} 쪽이 조금 앞서 있네요.`,
  };
  // 수비수 이름이 들어가는 조각. fdef(이름, 나올 수 있는 수비수들, 글)
  const F = {}, FSET = [];
  const fdef = (key, set, fn) => { F[key] = fn; FSET.push([set, fn]); };
  fdef('to', FIELD, (f) => `${f} 쪽.`);
  fdef('gb', INF, (f) => `${f} 앞 땅볼.`); fdef('gbTo', INF, (f) => `쳤습니다, ${f} 쪽 땅볼.`); fdef('gbAt', INF, (f) => `때렸습니다, ${f} 앞.`); fdef('roll', INF, (f) => `${f} 앞으로 굴러갑니다.`);
  fdef('back', OUTF, (f) => `${f} 뒤로 갑니다!`); fdef('big', OUTF, (f) => `${f} 쪽 큰 타구!`);
  fdef('popTo', FIELD, (f) => `${f} 쪽으로 높이 뜹니다.`); fdef('flyTo', FIELD, (f) => `${f} 쪽으로 떴습니다.`); fdef('fly', FIELD, (f) => `쳤습니다, ${f} 쪽 뜬공.`);
  fdef('over', OUTF, (f) => `안타! ${f} 키를 넘어갑니다.`); fdef('drop', OUTF, (f) => `안타! ${f} 앞에 떨어집니다.`); fdef('front', OUTF, (f) => `${f} 앞 안타!`);
  fdef('overI', INF, (f) => `안타! ${f} 키를 넘깁니다.`);
  fdef('err', INF, (f) => `실책! ${j(f, '이', '가')} 놓쳤습니다.`); fdef('err2', INF, (f) => `아, ${f} 실책! 공을 떨어뜨립니다.`);
  fdef('dp', INF, (f) => `${f}에서 2루, 1루! 병살!`); fdef('dp2', INF, (f) => `${f} 잡아서 2루, 그리고 1루! 병살타!`);
  fdef('sac', OUTF, (f) => `${f} 뜬공, 3루 주자 들어옵니다.`);
  fdef('wall', OUTF, (f) => `${j(f, '이', '가')} 담장 앞에서 잡았습니다!`); fdef('run', OUTF, (f) => `${f}, 끝까지 쫓아가 잡아냅니다!`);
  fdef('front2', FIELD, (f) => `${f} 정면으로 갑니다, 아웃.`); fdef('grab', FIELD, (f) => `${j(f, '이', '가')} 그대로 잡습니다, 아웃.`); fdef('snag', FIELD, (f) => `${j(f, '이', '가')} 낚아챕니다!`);
  fdef('got', FIELD, (f) => `${f} 잡았습니다.`); fdef('gotOut', FIELD, (f) => `${j(f, '이', '가')} 잡았습니다, 아웃.`); fdef('flyOut', FIELD, (f) => `${f} 뜬공 아웃.`);
  fdef('flyBack', FIELD, (f) => `${f} 플라이로 물러납니다.`); fdef('easy', FIELD, (f) => `${f}, 여유 있게 잡습니다.`);
  fdef('to1', IN3, (f) => `${f} 잡아서 1루로, 아웃.`); fdef('gbOut', IN3, (f) => `${f} 땅볼 아웃.`); fdef('calm', IN3, (f) => `${f}, 침착하게 1루로. 아웃.`);
  fdef('gbShort', IN3, (f) => `${f} 땅볼.`); fdef('throw1', IN3, (f) => `${f} 잡고 1루로, 1루에서 아웃입니다.`);
  // 목소리 파일을 만들 때 쓴다: 값이 여러 가지인 조각과 표에 적어 둔 말을 빠짐없이 늘어놓는다
  function dict() {
    const pbp = [], col = [], names = new Set(ALL_CARDS.map((c) => c.name)), bs = [];
    TEAMS.forEach((t) => { const r = cpuRoster(t.id); r.batters.concat(r.pitcher, r.bench, r.pen).forEach((b) => names.add(b.name)); });   // 후보 선수도 경기 중에 들어올 수 있다
    names.forEach((n) => pbp.push(S.name(n), S.nameX(n), S.nameOf(n)));
    for (let i = 1; i < 8; i++) bs.push([!!(i & 1), !!(i & 2), !!(i & 4)]);
    for (let o = 1; o <= 9; o++) pbp.push(S.ord(o), S.runsIn(o));
    pbp.push(S.runsIn(MAX_RUNS + 1), ...KK, ...HH, ...NONE, ...NONE_P, ...Object.values(LAST), ...PAN, ...ASK, ...ACK, ...AFTER, ...ONCE, ...HOLE, ...HOME1.filter(Boolean), ...HOMEN);
    Object.values(DIR).forEach((x) => pbp.push(...Object.values(x)));
    RBI.forEach((x) => { if (x) pbp.push(...x.filter(Boolean)); });
    pbp.push(...SERIES); for (let n = 1; n <= 7; n++) pbp.push(S.nth(n));
    for (let inn = 1; inn <= 15; inn++) for (const half of [0, 1]) pbp.push(S.inn({ inn, half }), S.innEnd(inn, half));
    for (let a = 0; a <= MAX_SCORE; a++) for (let b = 0; b <= a; b++) pbp.push(S.score([a, b]));
    for (let n = 0; n < 3; n++) bs.forEach((b) => pbp.push(S.sa(n, b), S.saC(n, b)));
    for (let n = 1; n < 3; n++) { pbp.push(S.outs(n), S.outsC(n)); bs.forEach((b) => pbp.push(S.outsOn(n, b))); }
    bs.forEach((b) => pbp.push(S.lob(b)));
    for (let b = 0; b <= 3; b++) for (let s = 0; s <= 2; s++) pbp.push(S.count(b, s));
    for (let n = 1; n < PN.length; n++) pbp.push(S.pn(n));
    for (let k = KMH[0]; k <= KMH[1]; k++) pbp.push(S.kmh(k), S.kmhX(k));
    PCS.forEach((n) => pbp.push(S.pc(n)));
    Object.keys(PITCH_TYPES).forEach((c) => { const pn = PITCH_TYPES[c].name; pbp.push(S.pitch(pn), S.pSwing(pn), S.pKs(pn), S.pKc(pn)); col.push(S.pitchGood(pn), S.pitchBest(pn), S.main(pn)); });
    TEAMS.forEach((t) => {
      pbp.push(S.attack(t), S.last(t), S.win(t), S.lead(t), S.ahead(t), S.flip(t), S.chase(t), S.first(t));
      TEAMS.forEach((u) => { if (u !== t) pbp.push(S.versus(t, u), S.match(t, u)); });
    });
    ['', ...Object.keys(HR_FLOW)].forEach((f) => { for (let r = 1; r <= 4; r++) pbp.push(S.hr(f, r)); });
    ['', ...Object.keys(BB_FLOW)].forEach((f) => pbp.push(S.bb(f)));
    for (let k = 2; k <= MAX_K; k++) pbp.push(S.kNth(k));
    for (let ab = 1; ab <= MAX_AB; ab++) for (let h = 0; h <= ab; h++) pbp.push(S.avg(ab, h));
    FSET.forEach(([set, fn]) => set.forEach((f) => pbp.push(fn(f))));
    for (let h = 2; h <= 5; h++) col.push(S.hitsToday(h));
    for (let h = 1; h <= 9; h++) for (let p = 0; p <= 9; p++) pbp.push(S.hp(h, p), S.hpX(h, p));
    for (let r = 1; r <= 9; r++) pbp.push(S.ri(r));
    for (let i = 0; i <= 9; i++) pbp.push(S.eraP(i), S.eraI(i));
    for (let n = 0; n <= 99; n++) pbp.push(S.eraD(n));
    for (let n = 1; n <= MAX_HR; n++) pbp.push(S.hrN(n), S.hrNth(n));
    for (let n = 1; n <= MAX_RBI; n++) pbp.push(S.rbiN(n));
    for (let n = 0; n <= MAX_WL; n++) pbp.push(S.winN(n), S.lossN(n));
    for (let n = 2; n <= 8; n++) pbp.push(S.thru(n));
    for (let n = 0; n <= MAX_RA; n++) pbp.push(S.ra(n));
    for (let n = 1; n <= TEAMS.length; n++) pbp.push(S.rankNow(n), S.rankIs(n));
    TEAMS.forEach((t) => { pbp.push(S.teamC(t), S.tAvg(t), S.tEra(t)); col.push(S.cBat(t)); });
    pbp.push(...SEASON);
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
  // 타구 방향 (각도: 왼쪽이 −, 오른쪽이 +)
  const sprayOf = (r) => (r && r.bb && typeof r.bb.spray === 'number' ? r.bb.spray : 0);
  const dirOf = (sp) => (sp < -15 ? 'L' : sp > 15 ? 'R' : 'C');
  const pullOf = (bt, sp) => (Math.abs(sp) <= 15 ? 0 : (bt.hand === 'L') === (sp > 0) ? 1 : -1);   // 1 끌어당긴 타구 · -1 밀어 친 타구
  const holeOf = (sp) => HOLE[sp < -31 ? 0 : sp < -12.5 ? 1 : sp <= 12.5 ? 2 : sp <= 31 ? 3 : 4];
  // 지금 점수에서 누가 앞서 있는지
  const stand = (d) => (d.R[0] === d.R[1] ? '동점입니다.' : S.lead(d.R[0] > d.R[1] ? d.away : d.home));
  // 공격 팀이 점수를 낸 뒤의 형세
  function after(d) {
    const t = atBat(d), mine = d.R[d.half], yours = d.R[1 - d.half];
    return mine === yours ? '동점이 됩니다.' : mine > yours ? S.ahead(t) : yours - mine === 1 ? '이제 한 점 차입니다.' : S.chase(t);
  }
  // 점수가 났을 때: 흐름(선취점·동점·역전…)과 점수
  function scoreLine(d, runs = 1, flow = d.flow) {
    const t = atBat(d), sc = S.score(d.R);
    if (tap) return [...Object.values(AFTER), S.first(t), S.flip(t), S.ahead(t), S.chase(t), sc];
    switch (flow) {
      case 'walkoff': return P('fw', ['끝내기!', '경기를 끝냅니다!']);
      case 'first': return [P('f1', ['선취점!', S.first(t)]), sc];
      case 'turn': return [P('f2', ['역전!', S.flip(t)]), sc];
      case 'tie': return P('f3', [['동점!', sc], [sc, '승부는 원점으로 돌아갑니다.'], [sc, '동점이 됩니다.']]);
      case 'ahead': return ['균형이 깨집니다.', sc, S.ahead(t)];
      case 'more': return [runs > 1 ? '점수 차를 벌립니다.' : P('f5', ['한 점을 더합니다.', '점수 차를 벌립니다.']), sc];
      default: return [sc, after(d)];
    }
  }

  /* ----- 경기 기록: 오늘 몇 번째 안타인지, 연속 삼진인지, 역전인지 같은 흐름을 말하려고 적어 둔다 (경기 저장에 함께 들어간다) ----- */
  const nine = () => [0, 0, 0, 0, 0, 0, 0, 0, 0];
  const newMemo = (fresh) => ({ part: !fresh, R: [0, 0], k: [0, 0], kk: [0, 0], ab: [nine(), nine()], h: [nine(), nine()], hr: [nine(), nine()], pa: [nine(), nine()], last: [nine(), nine()], hi: 0, ch: 0, pn: -1 });
  const mark = (m, t, i, code) => { if (m.pa && m.last) { m.pa[t][i]++; m.last[t][i] = code; } };   // 타석 하나가 끝났다 (예전에 저장한 경기에는 이 칸이 없다)
  function track(name, d) {
    const m = d && d.memo; if (!m) return;
    const t = d.half, f = 1 - d.half, i = d.order - 1;   // t 공격 팀, f 수비 팀, i 타순
    if (name === 'start' || name === 'resume') m.R = d.R.slice();
    else if (name === 'change') { m.hi = 0; m.ch = 0; }
    else if (name === 'sub') {   // 선수가 바뀌었다: 새 투수의 삼진은 0개부터, 새 타자의 오늘 타석도 처음부터 센다
      const x = d.sub || {};
      if (x.kind === 'pit') { m.k[x.t] = 0; m.kk[x.t] = 0; }
      else if (x.slot >= 0) ['ab', 'h', 'hr', 'pa', 'last'].forEach((k) => { if (m[k]) m[k][x.t][x.slot] = 0; });
    }
    else if (name === 'batter') m.pn = d.b + d.s > 0 ? -1 : 0;   // 이 타석에 던진 공 수. 이어하기로 타석 중간에 들어오면 모른다(-1)
    else if (name === 'contact') { if (m.pn >= 0) m.pn++; }
    else if (name === 'pitch') {
      if (m.pn >= 0) m.pn++;
      if (d.end === 'K') { m.k[f]++; m.kk[f]++; m.ab[t][i]++; m.ch = 0; mark(m, t, i, 'K'); }
      else if (d.end === 'BB') { m.kk[f] = 0; mark(m, t, i, 'BB'); }
    } else if (name === 'bunt3') { m.k[f]++; m.kk[f]++; m.ab[t][i]++; m.ch = 0; mark(m, t, i, 'K');
    } else if (name === 'result') {
      const r = d.res, hit = r.type === 'HIT' || r.type === 'HR';
      m.kk[f] = 0;
      if (!r.sac && !r.sacB) m.ab[t][i]++;
      if (hit) { m.h[t][i]++; m.hi++; m.ch++; } else m.ch = 0;
      if (r.type === 'HR') m.hr[t][i]++;
      mark(m, t, i, r.type === 'HR' ? 'HR' : r.type === 'HIT' ? 'H' + Math.min(r.nb || 1, 3) : r.type === 'E' ? 'E' : r.dp ? 'DP' : r.sac ? 'SF' : r.sacB ? 'SB' : r.caught ? 'FO' : 'GO');
    }
    // 점수가 났으면 흐름을 읽는다 (공격 팀 쪽에서 본 앞뒤)
    if (name === 'result' || (name === 'pitch' && d.scored)) {
      const [a0, h0] = m.R, [a1, h1] = d.R;
      if (a1 + h1 > a0 + h0) {
        const before = Math.sign(t ? h0 - a0 : a0 - h0), aft = Math.sign(t ? h1 - a1 : a1 - h1);
        d.flow = t === 1 && d.inn >= 9 && aft > 0 && before <= 0 ? 'walkoff' : a0 + h0 === 0 ? 'first' : before < 0 && aft > 0 ? 'turn' : before < 0 && aft === 0 ? 'tie' : before === 0 && aft > 0 ? 'ahead' : aft > 0 ? 'more' : 'chase';
      }
      m.R = d.R.slice();
    }
  }
  const today = (d) => {
    const m = d.memo, t = d.half, i = d.order - 1;
    return m && !m.part ? { ab: m.ab[t][i], h: m.h[t][i], hr: m.hr[t][i], pa: m.pa ? m.pa[t][i] : -1, last: m.last ? m.last[t][i] : 0 } : null;
  };

  const notes = [];
  // 타석에 들어서는 타자에 대한 해설위원의 한마디
  function batterNote(d) {
    const bt = d.bt, list = [], t = today(d), all = !!tap, add = (when, ...xs) => { if (when || all) list.push(...xs); };
    add(t && t.hr, '앞선 타석에서 큰 것 하나 쳤죠.', '오늘 타격감이 정말 좋아요, 이 선수.');
    add(t && !t.hr && t.h >= 2, S.hitsToday(t ? Math.max(t.h, 2) : 2), '오늘 방망이가 뜨겁거든요.');
    add(t && t.ab >= 2 && !t.h, '오늘 아직 안타가 없는데요, 이번에는 하나 나올 때가 됐어요.', '타이밍은 나쁘지 않았거든요. 지켜보시죠.');
    add(bt.s[0] >= 88, '한 방이 있는 타자죠. 실투는 금물입니다.', '장타력이 좋은 타자예요. 높은 공은 조심해야 됩니다.');
    add(bt.s[2] >= 88, '발이 정말 빠른 선수거든요. 내보내면 골치 아파요.', '출루하면 투수가 신경을 많이 써야 됩니다.');
    add(d.order === 4, '4번 타자죠. 큰 것 한 방을 조심해야 됩니다.');
    add(d.order === 3 || d.order === 5, '중심 타선으로 이어지거든요. 여기가 중요해요.');
    add(d.order === 1, '1번 타자는 일단 살아 나가는 게 중요하죠.');
    add(d.order >= 7, '하위 타선이라고 쉽게 가면 안 돼요.');
    add(d.bases[2] && d.outs < 2, '외야 플라이 하나면 한 점이거든요.', '내야는 전진 수비를 할 겁니다, 아마.');
    add(!(d.bases[2] && d.outs < 2) && (d.bases[1] || d.bases[2]) && d.outs === 2, '투 아웃이지만 득점권이에요. 짧은 안타 하나면 됩니다.', '여기서는 맞히는 데 집중해야죠.');
    add(d.bases[0] && !d.bases[1] && !d.bases[2] && d.outs < 2, '병살을 조심해야 되는 상황이죠.', '낮은 공으로 땅볼을 유도할 겁니다.');
    const hot = where(bt, 1), cold = where(bt, -1);
    add(hot && cold && hot !== cold, S.strong(hot || '가운데'), S.weak(cold || '가운데'), S.attackAt(cold || '가운데'));
    add(!list.length, '초구부터 적극적으로 나올 수 있어요.', '볼카운트 싸움이 중요하겠죠.');
    if (all) return list;
    const pool = list.filter((x) => !notes.includes(x)), text = pick(pool.length ? pool : list);   // 방금 한 말은 피한다
    notes.push(text); if (notes.length > 5) notes.shift();
    return text;
  }
  // 타자를 소개한 뒤 캐스터가 덧붙이는 오늘 기록
  function statLine(d) {
    const t = today(d);
    if (!t || t.pa < 0) return '';
    if (!t.pa) return d.inn <= 4 && Math.random() < 0.3 ? PAN[0] : '';   // 1회에는 모두 첫 타석이라 가끔만 말한다
    return P('stat', [t.ab >= 1 && t.ab <= MAX_AB && S.avg(t.ab, t.h), LAST[t.last], t.pa < PAN.length && PAN[t.pa]]);
  }
  /* ----- 시즌 기록 이야기 (기록은 game.js 가 stats.js 에서 읽어 넘겨준다: d.sbat 타자 · d.spit 투수 · d.tpit 오늘의 투수 · d.season 팀 기록과 순위) ----- */
  const DEMO_BAT = { ab: 40, h: 12, hr: 3, rbi: 9, avg: 0.3 }, DEMO_PIT = { w: 2, l: 1, outs: 81, r: 9, era: 3.45 };   // 목소리 파일을 만들 때 넣어 보는 값
  // 타율을 읽는 조각: 0.321 → ['3할 2푼', '1리.'] · 0.320 → ['3할 2푼.'] (1할이 안 되거나 10할이면 null)
  function avgSegs(avg) {
    const n = Math.round(avg * 1000), h = Math.floor(n / 100), p = Math.floor(n / 10) % 10, r = n % 10;
    if (!(h >= 1 && h <= 9)) return null;
    return r ? [S.hp(h, p), S.ri(r)] : [S.hpX(h, p)];
  }
  // 방어율을 읽는 조각: 3.45 → ['방어율 3점', '45.'] (lead 가 없으면 ['3점', '45.']. 10점이 넘으면 null)
  function eraSegs(era, lead) {
    const n = Math.round(era * 100), i = Math.floor(n / 100);
    if (!(i >= 0 && i <= 9)) return null;
    return [lead ? S.eraP(i) : S.eraI(i), S.eraD(n % 100)];
  }
  const haveBat = (s) => !!s && s.ab >= 3 && s.avg != null;                                   // 말할 만큼 타수가 쌓였다
  const havePit = (s) => !!s && s.outs >= 9 && s.era != null && !!eraSegs(s.era, true);       // 3이닝 넘게 던졌다
  // 캐스터가 읽는 타자의 시즌 기록: "시즌 타율, 3할 2푼 1리. 5홈런."
  function seasonLine(s) {
    const n = Math.round(s.avg * 1000), r = Math.random();
    if (!s.h) return SEASON[2];
    if (n < 100) return SEASON[3];
    if (n > 999) return SEASON[4];
    return [P('savg', [SEASON[0], SEASON[5], SEASON[6]]), avgSegs(s.avg), r < 0.3 && s.hr >= 1 && s.hr <= MAX_HR && S.hrN(s.hr), r >= 0.3 && r < 0.55 && s.rbi >= 2 && s.rbi <= MAX_RBI && S.rbiN(s.rbi)];
  }
  // 그 타율을 두고 해설위원이 하는 말
  const batTalk = (s) => C('sb', [
    on(s.avg >= 0.35) && '타격감이 정말 좋은 선수죠.', on(s.avg >= 0.35) && '요즘 제일 무서운 타자예요.', on(s.avg >= 0.35) && '어떤 공이든 쳐 낼 수 있는 타자거든요.',
    on(s.avg >= 0.3 && s.avg < 0.35) && '3할 타자답게 꾸준하거든요.', on(s.avg >= 0.3 && s.avg < 0.35) && '컨택 능력이 좋은 타자예요.', on(s.avg >= 0.3 && s.avg < 0.35) && '쉽게 아웃되는 타자가 아니죠.',
    on(s.avg >= 0.25 && s.avg < 0.3) && '평균은 해 주는 타자예요.', on(s.avg >= 0.25 && s.avg < 0.3) && '기복은 좀 있지만요, 방심하면 안 됩니다.',
    on(s.avg < 0.25) && '요즘 타격감이 좀 떨어져 있어요.', on(s.avg < 0.25) && '타율은 낮지만요, 이럴 때가 더 무섭거든요.', on(s.avg < 0.25) && '오늘 반등의 계기를 만들어야죠.',
    on(s.hr >= 3) && '장타력은 리그에서도 손꼽히죠.', on(s.hr >= 3) && '걸리면 넘어가는 타자거든요.',
  ]);
  // 캐스터가 읽는 투수의 시즌 기록: "시즌 성적, 3승 2패, 방어율 3.45."
  const pitLine = (s) => [SEASON[1], s.w + s.l > 0 && s.w <= MAX_WL && s.l <= MAX_WL && [S.winN(s.w), S.lossN(s.l)], eraSegs(s.era, true)];
  const pitTalk = (s) => C('sp', [
    on(s.era < 3) && '리그 정상급 투수죠. 쉽게 공략하기 어려워요.', on(s.era < 3) && '올 시즌 정말 좋은 공을 던지고 있어요.',
    on(s.era >= 3 && s.era < 4.5) && '안정감이 있는 투수예요.', on(s.era >= 3 && s.era < 4.5) && '제구가 되는 날에는 치기 어려운 투수죠.',
    on(s.era >= 4.5) && '기록은 좀 아쉽지만요, 구위는 좋은 투수거든요.', on(s.era >= 4.5) && '올 시즌은 기복이 좀 있어요. 초반이 중요합니다.',
  ]);
  const ackTurn = () => ['pbp', P('ack', ACK)];
  // 경기 전 이야기: 순위 · 팀 타율 · 선발 투수 가운데 하나를 놓고 주고받는다 (기록이 아직 없으면 볼거리를 묻는다)
  function openTalk(d) {
    const se = d.season || {}, rows = se.rows || {}, rank = se.rank || {}, a = d.away, h = d.home, ra = rows[a.id], rh = rows[h.id], sp = d.spits || [], pn = d.pits || [], all = !!tap, pool = [];
    const bye = () => ['pbp', P('opz', ['네, 함께 지켜보시죠.', '알겠습니다. 이제 경기 시작합니다.', '네, 기대가 됩니다.'])];
    if (all || (rank[a.id] && rank[h.id])) pool.push(() => [
      ['pbp', [P('oprk0', ['먼저 순위부터 보겠습니다.', '두 팀의 순위입니다.']), S.teamC(a), S.rankNow(rank[a.id] || 1), S.teamC(h), S.rankNow(rank[h.id] || 2)]],
      ['col', C('oprk', ['순위 싸움이 치열하거든요. 한 경기 한 경기가 중요해요.', '순위는 순위일 뿐이죠. 오늘 경기는 해 봐야 압니다.', '두 팀 모두 오늘은 꼭 잡고 싶을 거예요.'])], bye()]);
    const xa = ra && ra.g && ra.bat.avg != null ? avgSegs(ra.bat.avg) : null, xh = rh && rh.g && rh.bat.avg != null ? avgSegs(rh.bat.avg) : null;
    if (all || (xa && xh)) pool.push(() => {
      const da = ra ? ra.bat.avg : 0, dh = rh ? rh.bat.avg : 0, top = Math.abs(da - dh) < 0.008 ? null : da > dh ? a : h, even = '타격은 두 팀이 비슷해요. 오늘은 마운드에서 승부가 갈리겠네요.';
      return [['pbp', ['양 팀의 타격 기록을 보겠습니다.', S.tAvg(a), xa || avgSegs(0.3), S.tAvg(h), xh || avgSegs(0.3)]], ['col', all ? [S.cBat(a), even] : top ? S.cBat(top) : even], bye()];
    });
    if (all || (havePit(sp[0]) && havePit(sp[1]) && pn.length === 2)) pool.push(() => [
      ['pbp', ['오늘의 선발 투수입니다.', S.teamC(a), S.name(pn[0] || d.pit.name), eraSegs((sp[0] || DEMO_PIT).era, true), S.teamC(h), S.name(pn[1] || d.pit.name), eraSegs((sp[1] || DEMO_PIT).era, true)]],
      ['col', C('opsp', ['기록은 기록일 뿐이고요, 오늘 컨디션이 더 중요하죠.', '두 투수 모두 초반을 어떻게 넘기느냐가 관건이에요.', '선발이 길게 던져 주는 팀이 유리할 겁니다.'])], bye()]);
    const plain = () => [
      ['pbp', P('opq', ['위원님, 오늘 경기는 어떤 점을 눈여겨보면 좋을까요?', '오늘 경기, 어떻게 전망하십니까?'])],
      ['col', C('opa', ['아무래도 선취점이죠. 초반 분위기를 잡는 팀이 유리합니다.', '선발 투수가 얼마나 길게 던져 주느냐가 관건이에요.', '중심 타선 앞에 주자를 모으는 게 중요하겠죠.'])], bye()];
    if (all) { pool.concat(plain).forEach((f) => chat(f())); return []; }
    return (pool.length && Math.random() < 0.85 ? pick(pool) : plain)();
  }
  // 1회에 마운드에 오른 선발 투수 이야기
  function pitIntro(d) {
    const s = d.spit, have = havePit(s), all = !!tap, pit = d.pit, out = [];
    if (all || have) out.push([['pbp', pitLine(have ? s : DEMO_PIT)], ['col', pitTalk(have ? s : DEMO_PIT)], ['pbp', P('spz', ['오늘은 어떤 투구를 보여 줄까요.', '오늘 투구를 지켜보겠습니다.', '네.'])]]);
    if (all || !have) out.push([['pbp', P('spq', ['위원님, 이 투수는 어떤 투수입니까?', '오늘 선발 투수, 어떻게 보십니까?'])],
      ['col', C('spa', [on(pit.s[0] >= 85) && '빠른 공이 정말 좋은 투수예요. 힘으로 누르는 유형이죠.', on(pit.s[1] >= 85) && '제구가 좋은 투수거든요. 볼넷을 잘 안 줘요.', on(pit.s[2] >= 85) && '변화구가 주무기예요. 타자들이 타이밍 잡기가 어렵죠.',
        '초반에 제구가 잡히느냐가 중요한 투수예요.', '맞혀 잡는 유형이라서요, 수비의 도움이 필요합니다.'])], ackTurn()]);
    if (all) { out.forEach((t) => chat(t)); return null; }
    return out[0];
  }
  // 이 타자를 어떻게 상대할지 묻고 답한다
  function howTurns(d) {
    const cold = where(d.bt, -1);
    return [['pbp', P('howq', ['투수는 어떻게 승부해야 할까요?', '이 타자, 어떻게 상대해야 합니까?'])],
      ['col', C('how', [on(cold) && S.attackAt(cold || '가운데'), '유인구를 섞어서 타이밍을 뺏어야 됩니다.', '초구부터 스트라이크를 잡고 들어가야 해요.', '낮은 공으로 땅볼을 유도해야죠.'])]];
  }
  // 여러 자리에서 같이 쓰는 해설위원의 말
  const CNT = {
    full: ['풀카운트니까요, 이제는 승부해야죠.', '여기서는 스트라이크를 던져야 됩니다.'], three: ['타자가 유리한 카운트예요.', '여기서는 하나 기다려 볼 만하죠.'],
    two: ['투수가 유리한 카운트죠. 유인구 하나 갈 수 있어요.', '타자는 비슷하면 배트가 나가야 됩니다.'],
    bat: ['볼이 먼저 나왔어요. 여기서는 스트라이크가 필요합니다.', '타자가 하나 기다려 볼 수 있는 카운트죠.'], even: ['아직은 팽팽한 카운트예요.', '다음 공 하나가 이 타석을 가를 겁니다.'],
  };
  const pcTalk = (pc) => C('ptpc', [on(pc < 60) && '아직 여유가 있어요.', on(pc >= 60 && pc < 85) && '아직은 괜찮습니다. 다만 다음 이닝이 고비예요.', on(pc >= 85) && '많이 던졌어요. 힘이 떨어질 때가 됐거든요.']);
  const lineTalk = (runs) => C('tav2', [on(runs >= 3) && '오늘은 잘 풀리고 있어요. 타구 질이 좋습니다.', on(runs < 3) && '아직은 상대 투수에게 막혀 있죠.', on(runs < 3) && '기회는 올 거예요. 그때 살려야죠.']);
  const tdTalk = (h, ab) => C('td', [on(h >= 2) && '오늘 방망이가 뜨겁거든요.', on(h >= 2) && '타이밍이 완벽하게 맞고 있어요.', on(h === 1) && '타격감은 나쁘지 않아요.', on(h === 1) && '앞선 타석의 감을 이어 가야죠.',
    on(!h && ab >= 2) && '오늘은 타이밍이 조금씩 늦어요.', on(!h && ab >= 2) && '안타는 없지만요, 타구 질은 괜찮았거든요.', on(!h && ab < 2) && '두 번째 승부니까요, 타자도 공이 눈에 익었을 거예요.']);
  const td2Talk = (h) => C('td2', [on(h >= 1) && '지금 타격감이면 기대해 볼 만합니다.', on(!h) && '하나 나올 때가 됐어요.', '지켜보시죠.']);
  const bkey = (d) => 'b' + d.half + d.order + '.';   // 이 타자를 두고 한 이야기의 열쇠 (팀·타순)
  // 이닝을 시작할 때(또는 경기가 잠잠할 때 idle) 주고받는 이야기: 오늘의 투수 · 팀 타율 · 팀 방어율 · 순위 · 경기 흐름. 같은 이야기는 한 경기에 한 번만 꺼낸다
  function innTalk(d, idle) {
    const se = d.season || {}, rows = se.rows || {}, rank = se.rank || {}, bat = atBat(d), fld = d.half ? d.away : d.home, all = !!tap, pool = [];
    const rb = rows[bat.id], rf = rows[fld.id], tp = d.tpit, [a, h] = d.R, diff = Math.abs(a - h), behind = d.half ? a - h : h - a, pc = d.pc || 0;
    const add = (key, w, when, fn) => { if (all || (when && !topics[key])) pool.push({ key, w, fn }); };
    const n = tp ? tp.outs / 3 : 0, r = tp ? tp.r : 0;
    add('pit' + d.half + Math.floor(d.inn / 3), 3, !idle && tp && n >= 2 && n <= 8 && Number.isInteger(n) && r <= MAX_RA, () => [
      ['pbp', [S.name(d.pit.name), S.thru(Math.min(Math.max(Math.round(n), 2), 8)), S.ra(Math.min(r, MAX_RA))]],
      ['col', C('pt', [on(r === 0) && '오늘 공이 정말 좋아요. 타자들이 타이밍을 못 잡고 있어요.', on(r === 0) && '실투가 거의 없어요. 완벽한 투구입니다.',
        on(r >= 1 && r <= 2) && '잘 버텨 주고 있어요.', on(r >= 1 && r <= 2) && '실점은 했지만요, 투구 내용은 나쁘지 않습니다.',
        on(r >= 3 && r <= 4) && '오늘은 공이 조금씩 몰리고 있어요.', on(r >= 3 && r <= 4) && '점수를 주긴 했지만 아직 무너진 건 아니에요.',
        on(r >= 5) && '오늘은 좀 힘든 날이네요.', on(r >= 5) && '볼 배합을 바꿔 볼 필요가 있습니다.'])],
      ...(all || Math.random() < 0.45 ? [['pbp', '투구 수는 괜찮습니까?'], ['col', pcTalk(pc)]] : [ackTurn()])]);
    const xb = rb && rb.g && rb.bat.avg != null ? avgSegs(rb.bat.avg) : null, kb = rb ? rb.avgRank : 0, runs = d.R[d.half];
    add('avg' + d.half, 2, xb && kb, () => [
      ['pbp', [S.tAvg(bat), xb || avgSegs(0.3), S.rankIs(kb || 1)]],
      ['col', C('tav', [on(kb === 1) && '타선이 정말 무섭거든요. 쉬어 갈 타순이 없어요.', on(kb === 1) && '리그에서 제일 잘 치는 팀이죠.', on(kb === 2 || kb === 3) && '타선은 꾸준한 편이에요.', on(kb === 2 || kb === 3) && '한번 터지면 무서운 타선이죠.',
        on(kb >= 4) && '방망이가 좀 더 살아나야 돼요.', on(kb >= 4) && '타선이 터져 줘야 경기가 쉬워지거든요.'])],
      ...(all || Math.random() < 0.5 ? [['pbp', '오늘 타선은 어떻습니까?'], ['col', lineTalk(runs)]] : [ackTurn()])]);
    const xf = rf && rf.g && rf.pit.era != null ? eraSegs(rf.pit.era) : null, kf = rf ? rf.eraRank : 0;
    add('era' + d.half, 2, xf && kf, () => [
      ['pbp', [S.tEra(fld), xf || eraSegs(4.5), S.rankIs(kf || 1)]],
      ['col', C('ter', [on(kf === 1) && '마운드가 탄탄한 팀이에요.', on(kf === 1) && '투수력으로 버티는 팀이죠.', on(kf === 2 || kf === 3) && '투수진은 평균 정도예요.', on(kf === 2 || kf === 3) && '마운드는 크게 흔들리지 않는 팀이죠.',
        on(kf >= 4) && '투수진이 좀 더 힘을 내야죠.', on(kf >= 4) && '실점이 많은 편이에요. 수비도 도와줘야 됩니다.'])], ackTurn()]);
    const rk = rank[bat.id] || 0;
    add('rk' + d.half, 1, rk, () => [
      ['pbp', [S.teamC(bat), S.rankNow(rk || 1)]],
      ['col', C('trk', [on(rk === 1) && '선두를 지키려면 이런 경기를 잡아야죠.', on(rk === 1) && '1위 팀다운 경기력이 필요해요.', on(rk === 2 || rk === 3) && '중위권 싸움이 치열하거든요.', on(rk === 2 || rk === 3) && '한 경기로 순위가 바뀔 수 있어요.',
        on(rk >= 4) && '순위를 끌어올리려면 오늘이 중요해요.', on(rk >= 4) && '하위권에서 벗어나려면 연승이 필요하죠.'])], ackTurn()]);
    add('late', 3, d.inn >= 7 && diff <= 1, () => [
      ['pbp', all ? ['경기 후반, 한 점 승부입니다.', '경기 후반인데 아직 동점입니다.'] : diff ? '경기 후반, 한 점 승부입니다.' : '경기 후반인데 아직 동점입니다.'],
      ['col', C('sl', ['집중력 싸움이에요. 볼넷 하나, 실책 하나가 치명적입니다.', '이제는 벤치도 바빠질 시간이죠.'])],
      ['pbp', '어느 쪽이 유리하다고 보십니까?'],
      ['col', C('sl2', ['솔직히 모르겠어요. 끝까지 봐야 됩니다.', '흐름을 먼저 잡는 쪽이 이길 겁니다.'])]]);
    add('big', 2, diff >= 5, () => [
      ['pbp', '점수 차가 많이 벌어졌습니다.'],
      ['col', C('sb1', ['그래도 포기하면 안 되죠. 한 이닝에 뒤집힐 수도 있거든요.', '지고 있는 팀은 주자를 차곡차곡 모아야 돼요.'])],
      ['pbp', '추격하려면 무엇이 필요할까요?'],
      ['col', C('sb2', ['큰 것 한 방보다 출루가 먼저예요.', '일단 선두 타자가 살아 나가야죠.'])]]);
    add('tie', 2, d.inn >= 4 && d.inn <= 6 && diff === 0, () => [
      ['pbp', '팽팽한 승부가 이어지고 있습니다.'],
      ['col', C('st', ['양쪽 투수가 다 좋아요. 실투 하나가 승부를 가를 겁니다.', '이런 경기는 수비에서 갈리는 경우가 많거든요.'])], ackTurn()]);
    add('chase' + d.half, 2, !idle && d.inn >= 4 && behind >= 1 && behind <= 3, () => [
      ['pbp', [S.teamC(bat), '추격이 필요한 상황입니다.']],
      ['col', C('sc', ['한 점씩 따라가면 됩니다. 서두를 필요 없어요.', '선두 타자의 출루가 정말 중요해요.'])],
      ['pbp', '이번 이닝이 기회가 될까요?'],
      ['col', C('sc2', ['충분히 가능합니다. 지켜보시죠.', '주자만 나가면 분위기는 바뀌거든요.'])]]);
    add('early', 1, !idle && d.inn >= 2 && d.inn <= 3, () => [
      ['pbp', '아직 경기 초반입니다.'],
      ['col', C('se', ['초반에는 투수들이 힘이 있거든요. 타자들이 공을 많이 봐야 돼요.', '타순이 한 바퀴 돌면 달라질 겁니다.'])], ackTurn()]);
    add('crowd', 1, idle, () => [
      ['pbp', '오늘 관중석이 가득 찼습니다.'], ['col', '응원 소리가 대단합니다, 오늘.'],
      ['pbp', '선수들도 힘이 나겠죠?'], ['col', '그럼요. 이런 날은 없던 힘도 나거든요.']]);
    add('how' + d.half + d.order, 2, idle, () => howTurns(d));
    if (all) { pool.forEach((x) => chat(x.fn())); return null; }
    if (!pool.length) return null;
    let k = Math.random() * pool.reduce((t, x) => t + x.w, 0), it = pool[0];
    for (const x of pool) { it = x; k -= x.w; if (k < 0) break; }
    topics[it.key] = 1;
    return it.fn();
  }
  // 타석에 들어선 타자의 기록을 놓고 주고받는다: 첫 타석에는 시즌 기록, 그다음부터는 오늘 기록. 말을 시작했으면 true
  function batChat(d, ttl) {
    const t = today(d), sb = d.sbat, all = !!tap, o = { ttl };
    if (all || ((!t || t.pa === 0) && haveBat(sb) && Math.random() < (t ? 0.7 : 0.35))) {
      const s = haveBat(sb) ? sb : DEMO_BAT, turns = [['pbp', all ? [SEASON, seasonLine(s)] : seasonLine(s)]];
      if (all || Math.random() < 0.9) { turns.push(['col', batTalk(s)]); if (all || Math.random() < 0.35) turns.push(...howTurns(d)); else if (Math.random() < 0.4) turns.push(ackTurn()); }
      topics[bkey(d) + 'avg'] = 1;   // 이 타자의 시즌 타율은 말했다 (쉬는 시간에 또 꺼내지 않는다)
      if (!all) return chat(turns, o);
      chat(turns);
    }
    const stat = all ? '' : statLine(d);
    if (all || (stat && Math.random() < 0.55)) {
      const turns = [['pbp', stat]], avg = !!t && t.ab >= 1 && t.ab <= MAX_AB && stat === S.avg(t.ab, t.h), h = t ? t.h : 0, ab = t ? t.ab : 0;
      if (all || (avg && Math.random() < 0.7)) {
        turns.push(['col', tdTalk(h, ab)]);
        if (all || Math.random() < 0.35) turns.push(['pbp', '이번 타석은 어떨까요?'], ['col', td2Talk(h)]);
      } else if (!avg && Math.random() < 0.4) turns.push(['col', batterNote(d)]);
      if (avg) topics[bkey(d) + 'td' + (t ? t.pa : 0)] = 1;
      if (!all) return chat(turns, o);
      chat(turns);
    }
    return false;
  }
  // 경기가 잠잠할 때(투수가 공을 고르는 동안) 채워 주는 말
  function idleLine(d) {
    const pit = d.pit, [a, h] = d.R, diff = Math.abs(a - h), all = !!tap, pc = Math.floor(d.pc / 10) * 10;
    const who = all || Math.random() < 0.4 ? ['pbp', P('idle', ['투수, 사인을 주고받습니다.', '투수가 숨을 고릅니다.', '투수, 신중하게 공을 고릅니다.', '타자, 타석에서 자세를 잡습니다.', [S.inn(d), S.score(d.R), stand(d)], '포수가 자리를 옮깁니다.', PCS.includes(pc) && S.pc(pc)])] : null;
    if (who && !all) return who;
    return ['col', C('idle', [
      on(pit.s[0] >= 85) && '이 투수는 빠른 공이 주무기죠.',
      on(pit.s[1] >= 85) && '이 투수는 제구가 정말 좋거든요.',
      on(pit.s[2] >= 85) && '변화구 각이 아주 좋은 투수예요.',
      on(a === h) && '팽팽한 승부가 이어지고 있어요.',
      on(diff === 1) && '한 점 차거든요. 아직 아무도 모릅니다.',
      on(diff >= 4) && '점수 차가 좀 벌어졌죠.',
      on(d.inn <= 3) && '경기 초반이니까요, 서로 탐색전이죠.',
      on(d.inn >= 4 && d.inn <= 6) && '이제 경기 중반으로 넘어가고 있습니다.',
      on(d.inn >= 7) && '경기 후반이에요. 이제는 한 점이 정말 큽니다.',
      '오늘 관중석 분위기가 정말 뜨겁네요.',
      '응원 소리가 대단합니다, 오늘.',
      on(d.pc >= 60) && '투구 수가 꽤 많아졌거든요. 지켜봐야 됩니다.',
      '여기서 어떤 공을 선택할지 궁금하네요.',
      '초구 스트라이크를 잡는 게 정말 중요하거든요.',
    ])];
  }
  /* ----- 쉬는 시간 이야기 -----
     경기가 기다리는 동안(내가 투수일 때는 공을 고르는 시간, 타자일 때는 공과 공 사이)에 캐스터와 해설위원이 선수와 경기를 놓고 이야기를 이어 간다.
     실제 중계처럼 말이 거의 끊기지 않게 하려는 것이다. 이야깃거리마다 열쇠가 있어서 같은 타자·같은 투수를 두고 같은 이야기를 한 경기에 두 번 꺼내지 않는다.
     경기가 움직이면(공을 던지면) 하던 문장까지만 말하고 물러났다가, 공 하나를 부른 뒤에 이어 간다 */
  const lvl = (v, hi, mid) => (v >= hi ? 2 : v >= mid ? 1 : 0);
  // 야구 이야기: 캐스터가 묻고 해설위원이 답한다
  const TALKS = [
    ['위원님, 좋은 투수의 조건은 뭐라고 보십니까?', '저는 제구라고 봐요. 원하는 곳에 던질 수 있어야 구속도 살거든요.'],
    ['타자에게 가장 중요한 건 뭘까요?', '타이밍이죠. 힘이 아무리 좋아도 타이밍이 안 맞으면 소용없어요.'],
    ['선두 타자의 출루가 왜 그렇게 중요합니까?', '주자가 나가면 투수가 신경 쓸 게 많아지거든요. 실점할 확률이 확 올라갑니다.'],
    ['초구는 치는 게 좋습니까, 기다리는 게 좋습니까?', '좋은 공이면 쳐야죠. 가장 치기 좋은 공이 초구에 오는 경우가 많아요.'],
    ['투 스트라이크 이후에는 어떻게 쳐야 합니까?', '스윙을 짧게 가져가야죠. 일단 맞히는 게 먼저예요.'],
    ['변화구는 언제 던지는 게 효과적입니까?', '빠른 공을 보여 준 다음이죠. 속도 차이로 타이밍을 뺏는 거예요.'],
    ['같은 코스에 계속 던지면 어떻게 됩니까?', '타자 눈에 익어요. 높낮이와 좌우를 섞어 줘야 됩니다.'],
    ['볼넷이 왜 그렇게 나쁘다고 합니까?', '안타는 수비가 막을 기회라도 있지만요, 볼넷은 그냥 내보내는 거니까요.'],
    ['홈런을 안 맞으려면 어떻게 던져야 합니까?', '낮게 던져야죠. 높은 실투가 제일 위험해요.'],
    ['핫존과 콜드존은 어떻게 이해하면 됩니까?', '타자마다 잘 치는 코스와 못 치는 코스가 있어요. 투수는 못 치는 쪽을 노려야죠.'],
    ['타격 타이밍은 어떻게 맞춰야 합니까?', '공이 들어오는 순간에 맞춰야죠. 빠른 공은 조금 일찍, 변화구는 조금 기다렸다가요.'],
    ['위원님, 야구에 흐름이라는 게 정말 있습니까?', '있죠. 좋은 수비 하나, 삼진 하나로 분위기가 바뀌거든요.'],
    ['수비에서 가장 중요한 건 뭘까요?', '첫발이에요. 타구가 맞는 순간 얼마나 빨리 움직이느냐죠.'],
    ['투수가 흔들릴 때는 어떻게 해야 합니까?', '일단 스트라이크를 던져야죠. 맞더라도 볼넷보다는 낫습니다.'],
    ['점수를 내려면 무엇이 가장 중요합니까?', '출루죠. 주자가 나가야 점수가 납니다.'],
    ['몸쪽 공은 왜 치기 어렵습니까?', '팔을 펼 공간이 없거든요. 배트 중심에 맞히기가 어렵죠.'],
    ['바깥쪽 낮은 공이 왜 좋은 공입니까?', '타자 눈에서 가장 먼 코스예요. 맞아도 장타가 잘 안 나오죠.'],
    ['좋은 타자와 평범한 타자의 차이는 뭡니까?', '실투를 놓치지 않는 거예요. 좋은 타자는 한 번 온 기회를 살리죠.'],
  ];
  const TALK_ACK = ['네, 잘 알겠습니다.', '그렇군요. 오늘 경기에서도 눈여겨보겠습니다.', '좋은 말씀입니다.'];
  // 지금 꺼낼 이야기 하나 (없으면 null). short: 짧게 한 번만 주고받는다 (내가 타자일 때: 투수를 오래 세워 두지 않으려고)
  function idleTalk(d, short) {
    const all = !!tap, pool = [], bt = d.bt, pit = d.pit, bk = bkey(d), pk = 'p' + (1 - d.half) + '.', bat = atBat(d), fld = d.half ? d.away : d.home;
    const add = (key, w, when, fn) => { if (all || (when && !topics[key])) pool.push({ key, w, fn }); };
    const more = (p, fn) => (all || (!short && Math.random() < p) ? fn() : []);   // 가끔 한 번 더 주고받는다
    const ack = () => more(0.3, () => [ackTurn()]);
    const t = today(d), sb = d.sbat, sp = d.spit, tp = d.tpit, b = d.bases, any = b[0] || b[1] || b[2], full = b[0] && b[1] && b[2], risp = b[1] || b[2], o = d.order;
    const pw = lvl(bt.s[0], 85, 68), df = lvl(bt.s[1], 85, 66), sd = lvl(bt.s[2], 85, 66), top = bt.s.indexOf(Math.max(...bt.s));

    /* 타석의 타자 */
    add(bk + 'pow', 3, true, () => [['pbp', P('iq.pow', ['이 타자, 힘은 어느 정도입니까?', '장타력은 어떤 선수입니까?'])], ['col', C('ia.pow', [
      on(pw === 2) && '리그에서도 손꼽히는 힘이에요. 실투 하나면 담장을 넘깁니다.', on(pw === 2) && '힘 하나는 정말 타고난 선수예요. 높은 공은 위험합니다.',
      on(pw === 1) && '중장거리형이에요. 2루타가 많이 나오는 타자죠.', on(pw === 1) && '힘이 없는 선수는 아니에요. 제대로 걸리면 멀리 갑니다.',
      on(pw === 0) && '장타보다는 짧게 끊어 치는 타자예요.', on(pw === 0) && '큰 것보다는 정확하게 맞히는 데 집중하는 선수죠.'])], ...ack()]);
    add(bk + 'spd', 3, true, () => [['pbp', P('iq.spd', ['발은 어떻습니까, 이 선수?', '주루 능력은 어떻게 보십니까?'])], ['col', C('ia.spd', [
      on(sd === 2) && '아주 빨라요. 내야 땅볼도 안타로 만드는 선수죠.', on(sd === 2) && '나가면 투수가 신경을 많이 써야 돼요. 언제든 뛸 수 있거든요.',
      on(sd === 1) && '평균 정도예요. 무리한 주루는 안 하는 편이죠.', on(sd === 1) && '아주 빠르진 않아도 주루 센스가 있는 선수예요.',
      on(sd === 0) && '발이 빠른 편은 아니에요. 대신 타구 판단이 좋습니다.', on(sd === 0) && '주루보다는 방망이로 승부하는 선수죠.'])], ...ack()]);
    add(bk + 'def', 2, true, () => [['pbp', P('iq.def', ['수비는 어떤 선수입니까?', '이 선수, 수비 쪽은 어떻습니까?'])], ['col', C('ia.def', [
      on(df === 2) && '수비 범위가 정말 넓어요. 투수들이 든든해하는 야수죠.', on(df === 2) && '수비 하나만으로도 팀에 큰 도움이 되는 선수예요.',
      on(df === 1) && '안정적인 수비를 해 주는 선수예요.', on(df === 1) && '화려하진 않아도 실수가 적은 수비죠.',
      on(df === 0) && '수비에서는 조금 불안한 면이 있어요. 방망이로 만회해야죠.', on(df === 0) && '수비보다는 타격에 강점이 있는 선수예요.'])], ...ack()]);
    add(bk + 'best', 2, true, () => [['pbp', P('iq.best', ['이 타자의 가장 큰 장점은 뭘까요?', '이 선수, 어떤 점이 가장 좋습니까?'])], ['col', C('ia.best', [
      on(top === 0) && '역시 힘이죠. 한 방으로 경기를 바꿀 수 있는 타자예요.', on(top === 1) && '수비예요. 어려운 타구도 쉽게 처리하거든요.', on(top === 2) && '발이죠. 살아 나가면 상대 수비가 바빠집니다.'])], ...ack()]);
    add(bk + 'ord', 2, true, () => [['pbp', P('iq.ord', ['이 타순의 역할은 뭡니까?', '이 타순에서는 무엇을 해 줘야 합니까?'])], ['col', C('ia.ord', [
      on(o === 1) && '출루예요. 살아 나가서 상대를 흔드는 게 1번 타자의 일이죠.', on(o === 2) && '연결이죠. 주자를 다음 베이스로 보내 주는 타순이에요.',
      on(o >= 3 && o <= 5) && '해결이에요. 주자를 불러들이는 게 중심 타선의 일이죠.', on(o === 6 || o === 7) && '중심 타선 뒤를 받치는 자리예요. 여기서 터지면 대량 득점이 나옵니다.',
      on(o >= 8) && '상위 타선으로 이어 주는 역할이에요. 출루만 해도 성공이죠.'])], ...ack()]);
    const pa = sb ? sb.pa || 0 : 0, bbr = pa ? (sb.bb || 0) / pa : 0, kr = pa ? (sb.so || 0) / pa : 0;
    add(bk + 'eye', 2, pa >= 8, () => [['pbp', P('iq.eye', ['선구안은 어떻습니까?', '공을 잘 고르는 타자입니까?'])], ['col', C('ia.eye', [
      on(bbr >= 0.12) && '공을 잘 골라요. 나쁜 공에는 배트가 안 나갑니다.', on(bbr < 0.12 && kr >= 0.25) && '삼진이 좀 많은 편이에요. 유인구를 조심해야 되는 타자죠.',
      on(bbr < 0.12 && kr < 0.25) && '적극적으로 치는 타자예요. 비슷하면 배트가 나옵니다.', on(bbr < 0.12 && kr < 0.25) && '고르기보다는 쳐서 나가는 타자죠.'])], ...ack()]);
    const hot = where(bt, 1), cold = where(bt, -1);
    add('how' + d.half + d.order, 3, hot && cold && hot !== cold, () => [['pbp', P('iq.zone', ['이 타자가 좋아하는 코스는 어디입니까?', '어느 코스를 조심해야 합니까?'])], ['col', S.strong(hot || '가운데')],
      ...more(1, () => [['pbp', P('iq.zone2', ['그러면 어디로 던져야 합니까?', '그렇다면 투수는 어느 쪽을 노려야 할까요?'])], ['col', S.attackAt(cold || '가운데')]])]);
    const tab = t ? t.ab : 0, th = t ? t.h : 0;
    add(bk + 'td' + (t ? t.pa : 0), 3, t && tab >= 1 && tab <= MAX_AB, () => [['pbp', S.avg(Math.min(Math.max(tab, 1), MAX_AB), Math.min(th, Math.min(Math.max(tab, 1), MAX_AB)))], ['col', tdTalk(th, tab)],
      ...more(0.4, () => [['pbp', '이번 타석은 어떨까요?'], ['col', td2Talk(th)]])]);
    add(bk + 'avg', 3, haveBat(sb), () => {
      const s = haveBat(sb) ? sb : DEMO_BAT, hi = s.avg >= 0.3;
      return [['pbp', seasonLine(s)], ['col', batTalk(s)], ...more(0.45, () => [['pbp', P('iq.keep', [on(hi) && '이 타격감이 계속 이어질까요?', on(hi) && '시즌 끝까지 이 성적을 유지할 수 있을까요?', on(!hi) && '타율이 더 올라올 수 있을까요?'])], ['col', C('ia.keep', [
        on(hi) && '충분히 가능해요. 타격 자세가 흔들리지 않거든요.', on(hi) && '쉽지는 않죠. 상대도 약점을 계속 파고들 테니까요.',
        on(!hi) && '더 올라올 겁니다. 원래 이것보다 잘 치는 타자예요.', on(!hi) && '지금부터가 중요하죠. 하나씩 쌓아 가야 됩니다.'])]])];
    });
    const hr = sb && sb.hr >= 1 && sb.hr <= MAX_HR ? sb.hr : 0, rbi = sb && sb.rbi >= 1 && sb.rbi <= MAX_RBI ? sb.rbi : 0;
    add(bk + 'hr', 2, hr || rbi, () => [['pbp', [P('iq.hr', ['이 선수의 올 시즌 기록입니다.', '시즌 기록을 조금 더 보겠습니다.']), hr && S.hrN(hr), rbi && S.rbiN(rbi)]], ['col', C('ia.hr', [
      on(hr >= 5) && '홈런 페이스가 아주 좋아요.', on(hr >= 5) && '장타가 꾸준히 나오고 있죠.', on(hr < 5 && rbi >= 10) && '타점을 많이 올려 주는 타자죠. 주자가 있으면 더 집중해요.',
      on(hr < 5 && rbi < 10) && '숫자는 아직 많지 않지만요, 중요할 때 쳐 주는 타자예요.', on(hr < 5 && rbi < 10) && '이제 시작이죠. 시즌은 깁니다.'])], ...ack()]);
    const same = !!pit.hand && pit.hand === bt.hand;
    add(bk + 'hand', 1, bt.hand && pit.hand, () => [['pbp', P('iq.hand', [on(bt.hand === 'L') && '타석에는 좌타자가 서 있습니다.', on(bt.hand !== 'L') && '타석에는 우타자가 서 있습니다.'])], ['col', C('ia.hand', [
      on(same) && '투수와 같은 손이라서요, 투수 쪽이 조금 편해요.', on(same) && '같은 손끼리의 승부죠. 바깥쪽으로 흘러 나가는 공이 효과적이에요.',
      on(!same) && '투수와 반대 손이에요. 타자가 공을 조금 더 오래 볼 수 있죠.', on(!same) && '반대 손 승부라서요, 몸쪽 공을 잘 써야 됩니다.'])]]);
    const dk = d.deck, edge = dk ? dk.s[0] + dk.s[1] + dk.s[2] - (bt.s[0] + bt.s[1] + bt.s[2]) : 0;
    add(bk + 'deck', 2, dk && dk !== bt, () => [['pbp', [P('iq.deck', ['대기 타석에는,', '다음 타자는,']), S.name((dk || bt).name)]], ['col', C('ia.deck', [
      on(edge > 12) && '뒤에 더 무서운 타자가 기다리고 있어요. 이 타자와 승부해야 됩니다.', on(edge < -12) && '뒤 타자보다 이 타자가 더 까다로워요. 조심해서 던져야죠.',
      on(Math.abs(edge) <= 12) && '쉬어 갈 타순이 없네요. 한 명씩 잡아 나가야 됩니다.', on(Math.abs(edge) <= 12) && '뒤 타자도 만만치 않아요. 주자를 쌓으면 안 됩니다.'])]]);

    /* 마운드의 투수 */
    const ve = lvl(pit.s[0], 85, 68), ct = lvl(pit.s[1], 85, 68), br = lvl(pit.s[2], 85, 68);
    add(pk + 'velo', 2, true, () => [['pbp', P('iq.velo', ['이 투수, 구속은 어느 정도입니까?', '빠른 공은 어떤 투수입니까?'])], ['col', C('ia.velo', [
      on(ve === 2) && '아주 빨라요. 알고도 늦는 공이죠.', on(ve === 2) && '힘으로 누를 수 있는 투수예요.',
      on(ve === 1) && '빠르지도 느리지도 않아요. 그래서 코스가 중요합니다.', on(ve === 0) && '구속으로 승부하는 투수는 아니에요. 타이밍을 뺏어야죠.'])], ...ack()]);
    add(pk + 'ctl', 2, true, () => [['pbp', P('iq.ctl', ['제구는 어떻습니까?', '원하는 곳에 던질 수 있는 투수입니까?'])], ['col', C('ia.ctl', [
      on(ct === 2) && '제구가 정말 좋아요. 스트라이크 존 구석구석을 찌릅니다.', on(ct === 1) && '나쁘지 않아요. 다만 가끔 가운데로 몰리는 공이 있죠.',
      on(ct === 0) && '제구가 좀 흔들리는 투수예요. 너무 구석을 노리면 볼이 됩니다.'])], ...ack()]);
    add(pk + 'brk', 2, true, () => [['pbp', P('iq.brk', ['변화구는 어떻습니까?', '변화구의 각은 어떤 투수입니까?'])], ['col', C('ia.brk', [
      on(br === 2) && '변화구가 일품이에요. 타자 앞에서 뚝 떨어집니다.', on(br === 1) && '쓸 만한 변화구를 갖고 있어요. 빠른 공과 섞으면 효과가 있죠.',
      on(br === 0) && '변화구는 밋밋한 편이에요. 보여 주는 공으로만 써야 됩니다.'])], ...ack()]);
    const kinds = (pit.pitches || []).map((c) => PITCH_TYPES[c]).filter(Boolean), slow = kinds.filter((x) => !x.fast), mainP = (pit.s[2] >= pit.s[0] && slow[0]) || kinds[0], np = kinds.length;
    add(pk + 'main', 2, mainP, () => [['pbp', P('iq.main', ['이 투수의 주무기는 뭡니까?', '결정구로는 어떤 공을 던집니까?'])], ['col', [S.main((mainP || PITCH_TYPES.FF).name), C('ia.main', ['결정적일 때 꼭 던지는 공이죠.', '타자들이 알고도 당하는 공이에요.'])]]]);
    add(pk + 'mix', 1, np >= 2, () => [['pbp', P('iq.mix', ['이 투수는 몇 가지 공을 던집니까?', '구종은 다양한 편입니까?'])], ['col', C('ia.mix', [
      on(np <= 2) && '두 가지예요. 단순하지만 그만큼 자신 있는 공이죠.', on(np === 3) && '세 가지를 던져요. 타자가 한 가지만 노리기 어렵죠.', on(np >= 4) && '네 가지나 돼요. 수 싸움에서 유리한 투수예요.'])]]);
    add(pk + 'rec', 2, havePit(sp), () => { const s = havePit(sp) ? sp : DEMO_PIT; return [['pbp', pitLine(s)], ['col', pitTalk(s)], ...ack()]; });
    add(pk + 'tired', 3, d.tired > 0, () => [['pbp', P('iq.tired', ['투구 수가 꽤 많아졌습니다. 구위는 어떻습니까?', '이 투수, 아직 힘이 남아 있습니까?'])], ['col', C('ia.tired', [
      on(d.pen > 0) && '공 끝에 힘이 빠졌어요. 불펜이 준비해야 할 것 같습니다.', on(d.pen > 0) && '구속이 조금씩 떨어지고 있어요. 교체를 생각해 볼 때죠.',
      on(!(d.pen > 0)) && '지쳤어요. 하지만 바꿔 줄 투수가 없습니다. 버텨야죠.', '지치면요, 공이 높아지고 가운데로 몰립니다. 조심해야 돼요.'])]]);
    const inns = tp ? tp.outs / 3 : 0, tr = tp ? tp.r : 0, tk = tp ? tp.so || 0 : 0, tw = tp ? tp.bb || 0 : 0, tv = tp ? tp.h || 0 : 0;
    add(pk + 'day' + Math.floor(inns / 3), 2, inns >= 1, () => [['pbp', P('iq.day', ['오늘 투구 내용은 어떻습니까?', '오늘 이 투수, 어떻게 보고 계십니까?'])], ['col', C('ia.day', [
      on(tr === 0) && '아주 좋아요. 흠잡을 데가 없는 투구입니다.', on(tk >= 3 && tk >= inns) && '삼진을 많이 잡고 있어요. 결정구가 잘 듣는 날이죠.',
      on(tw >= 3) && '볼넷이 문제예요. 스스로 위기를 만들고 있거든요.', on(tr >= 1 && tv >= inns * 1.5) && '안타를 좀 맞고 있어요. 공이 가운데로 몰리고 있죠.',
      on(tr >= 1 && tr <= 3) && '점수는 줬지만요, 크게 흔들리지는 않고 있어요.', on(tr >= 4) && '오늘은 쉽지 않은 날이에요. 그래도 버텨 줘야죠.'])], ...ack()]);
    add(pk + 'pc' + Math.floor((d.pc || 0) / 30), 1, d.pc >= 25, () => [['pbp', '투구 수는 괜찮습니까?'], ['col', pcTalk(d.pc || 0)]]);
    const k9 = sp && sp.outs >= 27 && sp.k9 != null ? sp.k9 : -1;
    add(pk + 'k', 1, k9 >= 0, () => [['pbp', '삼진을 잘 잡는 투수입니까?'], ['col', C('ia.k', [on(k9 >= 8) && '삼진 능력이 좋아요. 위기에서 스스로 벗어날 수 있는 투수죠.',
      on(k9 >= 0 && k9 < 5) && '삼진보다는 맞혀 잡는 투수예요. 수비가 도와줘야 됩니다.', on(k9 >= 5 && k9 < 8) && '필요할 때는 삼진을 잡을 줄 아는 투수예요.'])]]);

    /* 지금 상황: 볼카운트 · 주자와 아웃카운트 */
    const cs = d.b === 3 && d.s === 2 ? 'full' : d.b === 3 ? 'three' : d.s === 2 && d.b <= 1 ? 'two' : d.b > d.s ? 'bat' : 'even';
    const toldC = !all && Date.now() - cntAt < 9000;   // 방금 판정과 함께 볼카운트를 읽었으면 또 읽지 않고 해설위원만 받는다
    add(bk + 'c' + d.b + d.s, 2, d.b + d.s > 0 && Date.now() - lastCol > 4000, () => [!toldC && ['pbp', all || cs === 'full' ? '풀카운트 승부.' : ['볼카운트,', S.count(d.b, d.s)]],
      ['col', all ? [C('pc', CNT.full), C('p3', CNT.three), C('p2', CNT.two), C('ia.cb', CNT.bat), C('ia.ce', CNT.even)] : C({ full: 'pc', three: 'p3', two: 'p2', bat: 'ia.cb', even: 'ia.ce' }[cs], CNT[cs])]]);
    const mask = (b[0] ? 1 : 0) + (b[1] ? 2 : 0) + (b[2] ? 4 : 0), n = Math.min(d.outs, 2), hard = b[2] && n < 2;
    const fresh = !all && d.memo && d.memo.pn === 0;   // 타자 소개를 막 마쳤다(상황을 방금 말했다): 해설위원만 받는다
    add(bk + 'r' + mask + n, 2, d.outs < 3, () => [!fresh && ['pbp', any ? S.sa(n, b) : NONE_P[n]], ['col', C('ia.run', [
      on(full) && '만루예요. 볼넷도 점수가 되니까 투수가 가장 부담스러운 상황이죠.', on(full) && '만루에서는 땅볼 하나로 병살도 가능해요. 낮게 던져야 됩니다.',
      on(!full && hard) && '외야 플라이 하나면 한 점이거든요.', on(!full && hard) && '내야는 전진 수비를 할 겁니다, 아마.',
      on(!full && risp && !hard && n === 2) && '투 아웃이지만 득점권이에요. 짧은 안타 하나면 됩니다.',
      on(!full && risp && !hard && n < 2) && '안타 하나면 점수예요. 외야수들이 조금 앞으로 나와 있을 겁니다.', on(!full && risp && !hard && n < 2) && '득점권이에요. 투수는 삼진이나 내야 뜬공이 필요하죠.',
      on(any && !risp && n < 2) && '병살을 조심해야 되는 상황이죠.', on(any && !risp && n < 2) && '낮은 공으로 땅볼을 유도할 겁니다.', on(any && !risp && n === 2) && '투 아웃이라서요, 주자는 맞는 순간 뛸 겁니다.',
      on(!any && n === 0) && '노 아웃이에요. 첫 아웃을 빨리 잡아야 이닝이 쉬워집니다.', on(!any && n === 1) && '한 타자씩 차분하게 잡아 가면 됩니다.', on(!any && n === 2) && '투 아웃이에요. 여기서 깔끔하게 끊어야죠.'])]]);

    /* 두 팀 */
    const runs = d.R[d.half], errs = d.E ? d.E[1 - d.half] : 0, part = Math.floor(d.inn / 3);
    add('tl' + d.half + part, 1, d.inn >= 2, () => [['pbp', [S.teamC(bat), '오늘 타선은 어떻습니까?']], ['col', lineTalk(runs)]]);
    add('tf' + d.half + part, 1, d.inn >= 2 && d.E, () => [['pbp', [S.teamC(fld), '오늘 수비는 어떻습니까?']], ['col', C('ia.fld', [
      on(!errs) && '실책 없이 깔끔해요. 투수가 편하게 던질 수 있죠.', on(!errs) && '수비 집중력이 좋아요, 오늘.', on(errs) && '실책이 나왔죠. 다시 집중해야 됩니다.', on(errs) && '수비가 흔들리면 투수도 흔들려요. 기본부터 해야죠.'])]]);

    /* 야구 이야기 */
    if (all || !short) TALKS.forEach((x, i) => add('g' + i, 1, true, () => [['pbp', x[0]], ['col', x[1]], ...more(0.35, () => [['pbp', P('iq.ack', TALK_ACK)]])]));

    if (all) { pool.forEach((x) => chat(x.fn())); return null; }
    if (!pool.length) return null;
    let k = Math.random() * pool.reduce((sum, x) => sum + x.w, 0), it = pool[0];
    for (const x of pool) { it = x; k -= x.w; if (k < 0) break; }
    topics[it.key] = 1;
    return it.fn();
  }
  // 투수가 던지려고 움직일 때 캐스터가 짧게 넣는 말 (공이 들어오기 전에 끝나야 해서 아주 짧다)
  function windLine(d) {
    const m = d.memo, n = m && m.pn >= 1 && m.pn + 1 < PN.length ? m.pn + 1 : 0, any = d.bases[0] || d.bases[1] || d.bases[2];
    const line = P('wind', ['투수, 던집니다.', '던집니다.', '투수, 발을 듭니다.', '다음 공입니다.', on(!any) && '투수, 와인드업.', on(any) && '세트 포지션에서 던집니다.', on(any) && '주자를 한 번 보고, 던집니다.',
      on(n >= 2) && S.pn(n >= 2 ? n : 2), on(d.b === 3 && d.s === 2) && '풀카운트에서,']);
    saidNth = !tap && n >= 2 && line === S.pn(n);
    return line;
  }
  const IDLE = { pri: 0, ttl: 600, hold: 0, idle: true };
  function idleSay(d) {
    const all = !!tap, now = Date.now();
    // 공을 아주 오래 안 던지면 가끔 그 이야기도 한다
    if (all || (now - waitT0 > 25000 && now - nudgeT > 35000 && Math.random() < 0.6)) {
      nudgeT = now;
      const turns = [['pbp', P('nudge', ['투수가 좀처럼 공을 던지지 않습니다.', '투수, 오래 생각합니다.', '타자가 타석에서 기다리고 있습니다.'])],
        ['col', C('nudge', ['신중한 건 좋은데요, 너무 길면 수비 리듬이 끊겨요.', '여기서는 과감하게 가도 됩니다.', '생각이 많아지면 오히려 실투가 나오거든요.'])]];
      if (!all) return chat(turns, IDLE);
      chat(turns);
    }
    if (all) { innTalk(d, true); idleTalk(d); }
    else if (Math.random() >= 0.12) {   // 가끔은 이야기 대신 짧은 한마디
      const turns = (Math.random() < 0.2 && innTalk(d, true)) || idleTalk(d) || innTalk(d, true);
      if (turns) return chat(turns, IDLE);
      Object.keys(topics).forEach((k) => { if (/^g\d/.test(k)) delete topics[k]; });   // 이야깃거리가 떨어졌다: 야구 이야기는 다시 꺼낼 수 있게 한다
    }
    const [role, line] = idleLine(d);
    say(role, line, { pri: 0, ttl: 600, idle: true });
  }
  // 경기가 내 공을 기다리는 동안에는 말이 끊기지 않게 이야기를 이어 간다: 경기 중계가 끝나고 2초쯤 뒤에 시작해서, 한 이야기가 끝나면 1~2초 쉬고 다음 이야기로
  function armIdle() {
    clearTimeout(idleT);
    if (!live || !waiting) return;
    const long = Date.now() - waitT0 > 60000;   // 한참을 기다리게 하면 말수를 조금 줄인다
    idleT = setTimeout(() => {
      if (cur || q.length || !live || !waiting || !ok()) return;
      idleN++;
      try { idleSay(live); } catch (e) { /* 이야기 하나가 어긋나도 중계는 이어 간다 */ }
      if (!cur && !q.length && !gap) armIdle();   // 아무 말도 못 꺼냈으면 다음 이야기를 다시 잡는다
    }, !idleN ? 1300 + Math.random() * 700 : long ? 2600 + Math.random() * 2400 : 800 + Math.random() * 700);
  }
  // 투수가 던지기 시작했다: 새 이야기는 꺼내지 않는다 (하던 문장은 마저 한다). 조용하면 캐스터가 짧게 한마디 넣는다
  function windup(d) {
    if (tap) { windLine(d); return; }
    flying = true; waiting = false; clearTimeout(idleT);
    q = q.filter((x) => !x.idle);
    if (!ok() || !live || cur || q.length || Math.random() > 0.42) return;
    say('pbp', windLine(d), { pri: 0, ttl: 300, idle: true });
  }

  let lastDir = 'C';   // 방금 맞은 타구가 간 쪽 (홈런 콜에서 쓴다)
  let toldOuts = false;   // 방금 "원 아웃."이라고 말했는지 (다음 타자를 소개할 때 또 말하지 않으려고)
  const EV = {
    start(d) {
      topics = {}; chatEnd = 0;
      const mt = S.match(d.away, d.home), ps = d.post;
      if (ps || tap) {   // 가을야구: 어느 시리즈의 몇 차전인지부터 알린다
        chat([['pbp', [P('startp', ['야구팬 여러분, 안녕하십니까.', '안녕하십니까.']), SERIES[ps ? ps.k : 0], S.nth(ps ? ps.n : 1), mt]],
          ['col', C('startpc', ['가을야구는 분위기 싸움이에요. 선취점이 정말 중요합니다.', '단기전은 실수 하나로 갈리거든요. 집중해야 됩니다.', '큰 경기일수록 기본에 충실한 팀이 이깁니다.', '네, 오늘 같은 날은 공 하나하나가 다 승부예요.'])]], { pri: 2, ttl: 4000, hold: 11000 });
        if (!tap) return;
      }
      const hi = P('start', [['야구팬 여러분, 안녕하십니까.', mt], ['안녕하십니까.', mt], ['안녕하십니까.', S.versus(d.away, d.home), '경기 시작합니다!'], [mt, '지금 시작합니다.']]);
      const re = C('start', ['네, 안녕하십니까.', '네, 반갑습니다.', '네, 안녕하세요. 좋은 경기 기대해 보겠습니다.', '네, 안녕하십니까. 오늘은 선취점이 중요해 보여요.']);
      // 첫인사에 이어 순위나 팀 기록을 놓고 한 번 주고받은 뒤에 첫 타자를 소개한다
      chat([['pbp', hi], ['col', re], ...openTalk(d)], { pri: 2, ttl: 4000, hold: 13000 });
    },
    resume(d) {
      topics = {}; chatEnd = 0;
      const any = d.bases[0] || d.bases[1] || d.bases[2];
      say('pbp', P('resume', [['경기 이어집니다.', S.inn(d), S.score(d.R), stand(d)], ['다시 경기 속으로 갑니다.', S.inn(d), on(any) && S.sa(d.outs, any ? d.bases : [true, false, false]), on(!any) && NONE_P[d.outs]]]), { pri: 3, ttl: 3000 });
    },
    // 경기가 다음 공을 기다린다. 내가 투수면 던질 때까지 이야기를 이어 가고(armIdle), 내가 타자면 가끔 공과 공 사이에 짧게 주고받는다 (그동안 투수가 기다려 준다)
    wait(d) {
      waiting = !d.mine; idleN = 0; waitT0 = Date.now(); saidNth = false;
      if (held) {   // 물어 둔 말이 있으면 공을 부른 뒤에 답한다 (내가 타자일 때는 그 답이 끝날 때까지 투수가 기다려 준다)
        const h = held; held = null; h.until = Date.now() + 6000; q.push(h);
        if (d.mine) wantHold = Math.max(wantHold, 6000);
        return pump();
      }
      if (tap || (d.mine && d.b + d.s > 0 && !q.length && Math.random() < 0.28)) { const turns = idleTalk(d, true); if (turns) chat(turns, { pri: 0, ttl: 4000, hold: 7000, idle: true }); }
    },
    batter(d) {
      const nm = S.name(d.bt.name), o = S.ord(d.order), b = d.bases, full = b[0] && b[1] && b[2], risp = b[1] || b[2], any = b[0] || risp, team = atBat(d);
      const behind = d.half ? d.R[0] - d.R[1] : d.R[1] - d.R[0], onBase = b.filter(Boolean).length, all = !!tap;   // behind: 공격 팀이 뒤진 점수 (0 은 동점)
      const lines = {
        last: () => [S.inn(d), S.last(team), '선두 타자,', nm],   // 9회 이후에 뒤지고 있으면 마지막 공격이다
        ext: () => [P('ext', ['승부는 연장으로 갑니다.', '연장전에 들어갑니다.', '아직 승부가 나지 않았습니다. 연장전입니다.']), S.inn(d), '선두 타자,', nm],
        first: () => [S.inn(d), S.attack(team), '마운드에는,', S.name(d.pit.name), '선두 타자,', nm],   // 1회에는 선발 투수도 알린다
        lead: () => P('lead', [[S.inn(d), S.attack(team), '선두 타자,', nm], [S.inn(d), S.attack(team), o, nm], [S.inn(d), '선두 타자,', o, nm]]),
        wo: () => P('wo', [['끝내기 기회입니다.', '타석에는,', nm], ['안타 하나면 경기가 끝납니다.', o, nm]]),
        tying: () => P('tying', [['동점 주자가 나가 있습니다.', '타석에는,', nm], ['한 방이면 동점입니다.', o, nm]]),
        full: () => P('full', [[S.saC(d.outs, b), o, nm], ['만루 기회,', '타석에는,', nm], ['베이스가 꽉 찼습니다.', o, nm]]),
        risp: () => P('risp', [[S.saC(d.outs, b), o, nm], ['득점권에 주자를 두고,', nm], [S.saC(d.outs, b), '타석에는,', nm], ['득점 기회,', o, nm], on(d.outs && !toldOuts) && [S.outsOn(d.outs || 1, b), nm]]),
        on: () => P('on1', [[S.saC(d.outs, b), o, nm], [S.saC(d.outs, b), '타석에는,', nm], [o, nm], ['타석에는,', nm], on(d.outs && !toldOuts) && [S.outsOn(d.outs || 1, b), o, nm]]),
        none: () => P('bat', [[o, nm], ['타석에는,', nm], ['타석에는,', o, nm], ['다음 타자,', nm], on(d.outs && !toldOuts) && [S.outsC(d.outs || 1), o, nm], on(!toldOuts) && [NONE[d.outs], nm]]),
      };
      if (all) Object.keys(lines).forEach((k) => { if (any || /^(last|ext|first|lead|none)$/.test(k)) say('pbp', lines[k]()); });   // 주자가 없으면 주자를 말하는 줄은 건너뛴다
      const key = d.lead && d.inn === 10 && !d.half ? 'ext' : d.lead && d.inn >= 9 && behind > 0 ? 'last' : d.lead && d.inn === 1 ? 'first' : d.lead ? 'lead' : d.half && d.inn >= 9 && behind === 0 && risp ? 'wo' : d.inn >= 9 && behind > 0 && behind <= onBase ? 'tying' : full ? 'full' : risp ? 'risp' : any ? 'on' : 'none';
      const late = Math.max(0, chatEnd - Date.now());   // 앞의 이야기가 아직 끝나지 않았으면 그만큼 더 기다렸다가 소개한다
      if (!d.subbed) say('pbp', lines[key](), { pri: 2, ttl: (d.lead ? 12000 : 5000) + late });   // 앞의 결과 중계가 길면(득점 장면) 소개가 조금 늦게 나온다. 대타는 방금 소개했다
      toldOuts = false;
      const ttl = (d.lead ? 14000 : 7000) + late;
      const EXTC = () => C('extc', ['이제는 한 점 싸움이에요. 선두 타자가 나가는 게 중요합니다.', '연장에서는 불펜이 버텨 줘야 됩니다.', '체력도 집중력도 여기서부터가 진짜예요.']);
      if (all) { color(EXTC()); pitIntro(d); innTalk(d); batChat(d); statLine(d); color(batterNote(d)); return; }
      if (d.lead && d.inn === 10 && !d.half) { color(EXTC(), 1, { gap: 0, ttl: 9000 }); return; }
      // 이닝의 첫 타자: 1회말에는 선발 투수, 그 뒤로는 가끔 오늘의 투수나 팀 기록, 경기 흐름을 놓고 주고받는다
      if (d.lead && (d.inn > 1 || d.half)) {
        const turns = d.inn === 1 ? pitIntro(d) : Math.random() < 0.6 ? innTalk(d) : null;
        if (turns && chat(turns, { ttl, hold: 13000 })) return;
      }
      if (d.lead && d.inn === 1 && !d.half) return;   // 경기 전 이야기를 막 마쳤다
      if (batChat(d, ttl)) return;                    // 타자의 기록을 놓고 주고받았으면 여기까지
      color(batterNote(d), d.lead ? 0.2 : 0.4);
    },
    // 선수 교체. d.sub: { kind 'pit' 투수 교체 | 'ph' 대타 | 'pr' 대주자 | 'def' 그 밖의 교체, t 팀, out 나간 선수 이름, in 들어온 선수 이름, pc 나간 투수의 투구 수, slot 타순, closer 마무리 투수가 올라옴 }
    sub(d) {
      const x = d.sub, nm = S.name(x.in), off = S.name(x.out), tired = x.pc >= 85, late = d.inn >= 7;
      // 바뀐 자리의 선수 이야기는 처음부터 다시 할 수 있다
      const pre = x.kind === 'pit' ? 'p' + x.t + '.' : 'b' + x.t + (x.slot + 1) + '.';
      Object.keys(topics).forEach((k) => { if (k.startsWith(pre)) delete topics[k]; });
      const pbp = {
        pit: () => P('sub.p', [['투수 교체입니다.', '마운드에는,', nm], ['투수를 바꿉니다.', nm, '마운드에 오릅니다.'], ['여기서 투수 교체.', '새 투수는,', nm], [off, '여기까지입니다.', '마운드에는,', nm]]),
        cl: () => P('sub.cl', [['마무리 투수가 올라옵니다.', nm], ['투수 교체입니다.', '마무리 투수,', nm], ['여기서 마무리 투수를 올립니다.', nm], [off, '여기까지입니다.', '마무리 투수,', nm]]),
        ph: () => P('sub.h', [['대타입니다.', '타석에는,', nm], ['타자를 바꿉니다. 대타,', nm], ['여기서 대타 카드를 꺼냅니다.', nm], [off, '대신,', nm, '타석에 들어섭니다.']]),
        pr: () => P('sub.r', [['대주자입니다.', nm], ['주자를 바꿉니다.', '대주자,', nm]]),
        def: () => P('sub.d', [['선수 교체입니다.', nm, '들어옵니다.'], ['선수를 바꿉니다.', nm, '들어옵니다.']]),
      };
      const col = {
        pit: () => C('sub.pc', [on(tired) && '투구 수가 많았죠. 바꿔 줄 때가 됐습니다.', on(tired) && '힘이 떨어진 게 보였어요. 벤치가 잘 판단했습니다.',
          on(!tired) && '흐름을 끊어 가겠다는 벤치의 판단이에요.', on(!tired) && '분위기를 바꿔 보겠다는 거죠.',
          '새 투수는요, 첫 타자 승부가 정말 중요합니다.', '몸은 다 풀고 올라왔을 거예요. 초구를 잘 봐야 됩니다.', on(late) && '이제 불펜 싸움이에요. 여기서부터가 진짜 승부입니다.']),
        cl: () => C('sub.clc', ['경기를 끝내러 올라온 거죠. 아웃카운트 하나하나가 중요합니다.', '마무리 투수는요, 첫 타자를 잡는 게 제일 중요해요.', '팀에서 제일 믿는 불펜 투수예요. 여기서 막아 줘야 됩니다.',
          '벤치가 가장 강한 카드를 꺼냈습니다. 타자들도 쉽지 않을 거예요.', '마무리는요, 부담이 큰 자리예요. 초구 스트라이크가 중요합니다.', '이제 뒷문을 잠그러 나왔습니다. 실투 하나를 조심해야 돼요.']),
        ph: () => C('sub.hc', ['승부처라고 본 거죠. 벤치가 움직였습니다.', '한 방을 기대하고 내보낸 카드예요.', '대타는요, 초구부터 적극적으로 나가야 됩니다.',
          '벤치에서 계속 준비하고 있던 선수예요. 집중력이 좋을 겁니다.', '투수 입장에서는 부담스럽죠. 오늘 처음 상대하는 타자니까요.']),
        pr: () => C('sub.rc', ['발 빠른 주자로 바꿨어요. 한 점을 짜내겠다는 겁니다.', '이제 투수는 주자도 신경 써야 돼요.', '한 베이스 더 가겠다는 벤치의 뜻이죠.']),
        def: () => C('sub.dc', ['수비를 단단하게 가져가겠다는 교체로 보입니다.', '체력을 아껴 주는 교체일 수도 있어요.', '새로 들어온 선수는요, 첫 플레이가 중요합니다.']),
      };
      if (tap) { Object.keys(pbp).forEach((k) => { say('pbp', pbp[k]()); say('col', col[k]()); }); return; }
      const k = x.kind === 'pit' && x.closer ? 'cl' : pbp[x.kind] ? x.kind : 'def';
      chat([['pbp', pbp[k]()], ['col', col[k]()]], { pri: 3, ttl: 5000, hold: 7000 });
    },
    pitch(d) {
      const pn = d.pname, m = d.memo, f = 1 - d.half, kmh = Math.round(d.kmh), all = !!tap;
      const n = m && m.pn >= 1 && m.pn < PN.length ? m.pn : 0, low = d.zy < -0.5, wide = Math.abs(d.zx) > 0.6, drop = !d.fast && low;
      if (d.end === 'K') {
        const line = d.kind === 'called'
          ? P('kc', ['루킹 삼진!', '삼진! 서서 당합니다.', '스트라이크 아웃!', '꼼짝 못 하고 삼진!', '지켜봤습니다, 삼진!', '들어왔습니다! 루킹 스트라이크 아웃!', S.pKc(pn), on(wide) && '꽉 찬 공! 루킹 삼진!'])
          : P('ks', ['헛스윙 삼진!', '삼진! 배트가 헛돕니다.', '스윙, 삼진 아웃!', '배트가 돌았습니다, 삼진!', S.pKs(pn), '삼진으로 돌려세웁니다!', on(drop) && '떨어지는 공에 배트가 나갑니다, 삼진!']);
        const kk = m ? m.kk[f] : 0, k = m && !m.part ? m.k[f] : 0;
        const tail = kk === 2 || kk === 3 ? KK[kk - 2] : k >= 2 && k <= MAX_K && (KS.includes(k) || Math.random() < 0.35) ? [S.nameOf(d.pit.name), S.kNth(k)] : '';
        toldOuts = d.outs >= 1 && d.outs < 3 && Math.random() < 0.7;
        say('pbp', [line, tail, toldOuts && S.outs(d.outs)], { pri: 3, cut: true, ttl: 1500, hot: true });
        return color(kk >= 2 ? C('kk', ['투수가 완전히 흐름을 잡았어요.', '타자들이 지금 손을 못 대고 있거든요.'])
          : d.hz < 0 ? C('kz', ['타자의 약점을 정확하게 찔렀어요.', '저 코스는 타자가 제일 싫어하는 곳이거든요.'])
            : d.fast ? C('kf', ['구위로 눌러 버렸네요.', '지금 공에 힘이 있어요.', '알고도 못 치는 공이죠.'])
              : C('kb', [S.pitchGood(pn), S.pitchBest(pn), '타이밍을 완전히 뺏었어요.']), 0.5, { gap: 5000, ask: true,
          more: (all || (k >= 4 && d.outs < 3)) && [P('k2', ['오늘 삼진이 많습니다.', '결정구가 통하고 있습니다.']), C('k3', ['카운트를 유리하게 끌고 가니까 결정구가 살아나는 거죠.', '타자들이 노리는 공이 안 오고 있어요.'])] });
      }
      if (d.end === 'BB') {
        say('pbp', d.scored ? [S.bb(d.flow), scoreLine(d)]
          : [P('bb', ['볼넷.', '볼넷입니다.', '볼넷으로 걸어 나갑니다.', '골라냈습니다, 볼넷.', '볼넷으로 출루합니다.']), (all || Math.random() < 0.6) && S.sa(d.outs, d.bases)], { pri: 3, cut: true, ttl: 1800 });
        return color(C('bb', ['제구가 좀 흔들리고 있어요.', '볼넷은 항상 화근이 되거든요.', '어렵게 승부하다가 결국 내보냈네요.', '공짜로 주자를 내보내면 안 되죠.']), 0.5, { gap: 5000 });
      }
      let line, said1 = false, nth = saidNth ? '' : n > 1 && Math.random() < 0.25 ? S.pn(n) : n === 1 && Math.random() < 0.5 ? S.pn(1) : '';   // 던지기 전에 "3구째,"를 말했으면 또 말하지 않는다
      saidNth = false;
      if (d.kind === 'ball') {
        const inside = d.bt.hand === 'L' ? d.zx > 1 : d.zx < -1;
        line = d.zy > 1.03 ? P('bh', ['높은 볼.', '높았습니다, 볼.', '높게 뜹니다, 볼.', '볼, 높습니다.'])
          : d.zy < -1.03 ? P('bl', ['낮은 볼.', '떨어지는 공, 참아냅니다.', '낮았습니다, 볼.', '볼, 낮습니다.', on(!d.fast) && [S.pitch(pn), '골라냅니다.']])
            : inside ? P('bi', ['몸쪽 볼.', '몸쪽 깊었습니다, 볼.', '몸쪽으로 붙였습니다, 볼.']) : P('bo', ['바깥쪽 볼.', '바깥쪽, 골라냅니다.', '바깥쪽으로 빠집니다, 볼.', '볼입니다, 골라냅니다.']);
      } else if (d.kind === 'called') {
        const first = n === 1 && Math.random() < 0.5;
        if (first || all) nth = '';
        said1 = first;
        line = first ? P('s1', ['초구 스트라이크.', '초구, 카운트를 잡습니다.', '초구를 지켜봅니다, 스트라이크.'])
          : P('sc', ['스트라이크!', '스트라이크, 지켜봅니다.', '꽉 찬 스트라이크!', [S.pitch(pn), '스트라이크!'], '스트라이크 존에 걸칩니다.', '들어왔습니다, 스트라이크.',
            on(d.fast && kmh >= KMH[0] && kmh <= KMH[1]) && [S.kmh(Math.min(Math.max(kmh, KMH[0]), KMH[1])), '스트라이크!'], on(d.fast && kmh >= KMH[0] && kmh <= KMH[1]) && ['스트라이크!', S.kmhX(Math.min(Math.max(kmh, KMH[0]), KMH[1]))]]);
        if (all) P('s1', ['초구 스트라이크.', '초구, 카운트를 잡습니다.', '초구를 지켜봅니다, 스트라이크.']);
      } else if (d.kind === 'swinging') line = P('ss', ['헛스윙!', '배트가 헛돕니다!', '헛스윙, 스트라이크!', S.pSwing(pn), '크게 헛칩니다!', '배트가 나왔습니다, 헛스윙.', on(drop) && '떨어지는 공에 배트가 나갑니다.']);
      else line = P('fl', ['파울.', '파울입니다.', '걷어냅니다, 파울.', '뒤로 가는 파울.', '커트해 냅니다.', '타이밍이 조금 늦었습니다, 파울.', on(d.side < 0) && DIR.foul.L, on(d.side > 0) && DIR.foul.R, on(d.s === 2) && '끈질기게 걷어냅니다.']);
      // 볼카운트는 매번 읽지 않는다: 초구 뒤, 투 스트라이크, 쓰리 볼, 풀카운트 때 주로
      const key = d.s === 2 || d.b === 3, tell = Math.random() < (d.kind === 'foul' ? (key ? 0.2 : 0.3) : key ? 0.75 : n === 1 ? 0.45 : 0.3);
      const cnt = (!tell || said1) && !all ? '' : d.b === 3 && d.s === 2 ? P('cf', ['풀카운트.', '풀카운트까지 갑니다.', '풀카운트 승부.'])
        : P('cn', [S.count(d.b, d.s), ['볼카운트,', S.count(d.b, d.s)], on(d.b === 2 && d.s === 2) && '투 앤 투.', on(d.b === 1 && d.s === 2) && '원 앤 투.']);
      if (cnt && !all) cntAt = Date.now();
      say('pbp', [nth, line, cnt], { pri: 1, ttl: 1100 });
      if (n >= 7 && d.kind === 'foul' && (all || Math.random() < 0.5)) say('pbp', P('long', ['긴 승부가 이어집니다.', '끈질긴 승부입니다.']), { pri: 0, ttl: 1500 });
      if (tell && !all) return;
      const is = (c) => all || c;
      if (is(d.kind === 'foul')) { if (is(d.s === 2)) color(C('ff', ['끈질기게 따라붙고 있어요.', '쉽게 물러나지 않네요, 타자가.']), 0.25); if (!all) return; }
      if (is(d.kind !== 'ball' && d.hz < 0)) { color(C('pz', ['타자가 약한 코스거든요.', '저 코스는 손이 잘 안 나가죠.']), 0.3); if (!all) return; }
      if (is(d.fast && kmh >= 152)) { color(C('pf', ['구속이 정말 대단합니다.', '공 끝에 힘이 있어요.']), 0.3); if (!all) return; }
      const told = () => { if (!all && Date.now() - lastCol < 50) topics[bkey(d) + 'c' + d.b + d.s] = 1; };   // 해설위원이 이 카운트 이야기를 했으면 쉬는 시간에 또 하지 않는다
      if (is(d.b === 3 && d.s === 2)) { color(C('pc', CNT.full), 0.4); told(); if (!all) return; }
      if (is(d.b === 3)) { color(C('p3', CNT.three), 0.3); told(); if (!all) return; }
      if (is(d.s === 2 && d.b <= 1)) { color(C('p2', CNT.two), 0.25); told(); if (!all) return; }
      if (is(d.kind === 'swinging' && !d.fast)) color('변화구에 타이밍이 전혀 안 맞고 있어요.', 0.25);
    },
    // 도루: 뛰는 순간 → 결과
    steal0(d) { say('pbp', P('st0', ['주자 뜁니다!', '주자, 스타트!', '뛰었습니다!']), { pri: 3, cut: true, ttl: 900, hot: true }); },
    steal(d) {
      const x = d.st, all = !!tap, two = on(!x.b), three = on(x.b);
      const good = () => P('stg', [two && '2루에서, 세이프!', two && '2루를 훔쳤습니다, 세이프!', three && '3루에서, 세이프!', three && '3루까지 훔칩니다, 세이프!', '도루 성공입니다!']);
      const no = () => P('stn', [two && '2루에서 아웃! 도루 실패.', three && '3루에서 아웃! 도루 실패.', '포수의 송구가 정확했습니다, 아웃!', '태그 아웃! 뛰다가 잡힙니다.']);
      if (all || x.ok) say('pbp', [good(), !all && d.outs < 3 && Math.random() < 0.4 && S.sa(d.outs, d.bases)], { pri: 3, ttl: 2000, hot: true });
      if (all || !x.ok) say('pbp', [no(), !all && d.outs < 3 && S.outs(d.outs)], { pri: 3, ttl: 2000, hot: true });
      if (all || x.ok) color(C('stgc', ['스타트가 정말 좋았어요.', '투수의 타이밍을 완전히 뺏었네요.', '발이 빠르니까 이런 게 되는 거죠.']), 0.8, { gap: 0 });
      if (all || !x.ok) color(C('stnc', ['포수 송구가 완벽했습니다.', '조금 무리한 도루였어요.', '스타트가 늦었네요. 아쉽습니다.']), 0.8, { gap: 0 });
    },
    bunt3(d) { say('pbp', P('b3', ['스리번트 아웃!', '번트가 파울이 됩니다, 스리번트 아웃!']), { pri: 3, cut: true, ttl: 1500 }); color(C('b3c', ['투 스트라이크에서 번트는 부담이 크거든요.', '결국 번트에 실패했네요.']), 0.6); },
    // 다시보기가 나온다
    replay(d) { say('pbp', P('rp', ['느린 화면으로 다시 보시죠.', '다시 한번 보겠습니다.', '지금 장면, 다시 보시죠.']), { pri: 1, ttl: 1800 }); },
    contact(d) {
      const r = d.res, f = r.fielder, sp = sprayOf(r), dr = dirOf(sp), pl = pullOf(d.bt, sp), m = d.memo, first = !!m && m.pn === 1, outf = OUTF.includes(f);
      lastDir = dr;
      const vx = () => P('vx', ['때렸습니다!', '쳤습니다!', '받아쳤습니다!', on(pl > 0) && '끌어당겼습니다!', on(pl < 0) && '밀어 쳤습니다!', on(first) && '초구를 때렸습니다!', on(r.kind !== 'ground') && '걷어 올렸습니다!']);
      const v = () => P('v', ['때렸습니다.', '쳤습니다.', on(pl > 0) && '끌어당겼습니다.', on(pl < 0) && '밀어 쳤습니다.', on(first) && '초구를 때렸습니다.']);
      let line;
      if (r.bunt) line = P('bt', ['번트를 댑니다!', '번트, 굴립니다!', on(!d.bases.some(Boolean)) && '기습적으로 번트를 댑니다!']);
      else if (r.type === 'HR') line = [vx(), P('chr', ['큽니다!', '멀리 갑니다!', '큰 타구입니다!', '높이 떠서 날아갑니다!']), DIR.x[dr]];
      else if (r.kind === 'ground') line = r.fielded ? P('cg', [[v(), F.gb(f)], F.gbTo(f), F.gbAt(f), F.roll(f), ['땅볼입니다.', F.to(f)]]) : [vx(), holeOf(sp), P('cgh', ['빠져나갑니다!', '뚫었습니다!', '내야를 빠져나갑니다!'])];
      else if (d.far) line = [vx(), P('cfar', ['큽니다!', '멀리 갑니다!', DIR.deep[dr], on(outf) && F.back(outf ? f : '중견수'), on(outf) && F.big(outf ? f : '중견수')])];
      else if (r.kind === 'line') line = P('cl', ['잘 맞은 타구!', '라인 드라이브!', '날카로운 타구!', [vx(), DIR.x[dr]]]);
      else if (r.kind === 'pop') line = P('cp', ['높이 떴습니다.', '높이 뜬 타구.', F.popTo(f), '먹혔습니다. 높이 떴습니다.']);
      else line = P('cfl', [[v(), DIR.fly[dr]], F.flyTo(f), ['떴습니다.', F.to(f)], F.fly(f)]);
      say('pbp', line, { pri: 3, cut: true, ttl: 900, hot: true });
    },
    hr() { say('pbp', P('hr', ['넘어갑니다! 홈런!', '담장을 넘어갑니다! 홈런!', '넘어갔습니다! 홈런!', '홈런! 홈런입니다!', '넘어갑니다! 넘어갔습니다!', DIR.wall[lastDir]]), { pri: 4, cut: true, ttl: 1500, hot: true }); },
    result(d) {
      const r = d.res, nm = d.bt.name, of = S.nameOf(nm), f = r.fielder, hz = r.bb.hz, sp = sprayOf(r), dr = dirOf(sp), pl = pullOf(d.bt, sp), m = d.memo, t = today(d), outf = OUTF.includes(f), all = !!tap;
      const sc = r.runs || all ? scoreLine(d, r.runs) : '';
      const from = (r.moves || []).filter((x) => x.to >= 4 && x.from >= 1 && x.from <= 3).map((x) => x.from);   // 홈을 밟은 주자가 있던 베이스
      const home = !r.runs ? '' : r.runs === 1 ? HOME1[from[0]] || HOMEN[0] : HOMEN[Math.min(r.runs, 3) - 1];
      let line, pri = 2;
      if (r.bunt && r.type !== 'E') {   // 번트의 결과
        line = all || r.type === 'HIT' ? [P('bth', ['번트 안타! 1루에서 세이프!', '번트 안타입니다! 발로 만들었습니다.']), r.runs > 0 && sc] : '';
        if (all || r.caught) { line = P('btp', ['번트 타구가 떴습니다, 아웃.', '번트 실패, 뜬공이 됩니다.']); if (all) say('pbp', line); }
        if (all || r.fc != null) { line = P('btf', ['앞선 주자를 잡습니다, 아웃!', '번트 실패, 앞선 주자가 아웃됩니다.']); if (all) say('pbp', line); }
        if (all || r.sacB) { line = r.runs || all ? [P('btq', ['스퀴즈 번트 성공! 3루 주자 홈인!', '스퀴즈! 3루 주자가 들어옵니다!']), sc] : ''; if (all) say('pbp', line); if (all || !r.runs) line = P('bts', ['희생번트 성공, 주자를 보냅니다.', '보내기 번트 성공입니다.']); if (all) say('pbp', line); }
        if (all || !line) line = P('bto', ['번트, 1루에서 아웃.', '번트를 댔습니다만, 1루에서 아웃.']);
        toldOuts = r.type === 'OUT' && !r.runs && d.outs >= 1 && d.outs < 3;
        say('pbp', [line, !all && toldOuts && S.outs(d.outs)], { pri: 3, ttl: 3000 });
        if (all || r.sacB) color(C('btsc', ['자기 역할을 확실하게 해 줬어요.', '번트 하나가 한 점을 만들거든요.']), 0.7);
        if (all || r.fc != null || r.caught) color(C('btfc', ['번트가 너무 강했어요. 힘을 빼고 댔어야죠.', '번트도 기본기거든요. 아쉽습니다.']), 0.7);
        if (all || r.type === 'HIT') color(C('bthc', ['수비가 전혀 예상하지 못했어요.', '번트 위치가 정말 좋았습니다.']), 0.7);
        return;
      }
      if (r.type === 'HR') {
        const kind = S.hr(d.flow, r.runs);
        line = [P('rhr', [[of, kind], [kind, S.nameX(nm)], [S.nameX(nm), kind]]), t && t.hr === 2 && '오늘 두 번째 홈런!', S.score(d.R), d.flow === 'walkoff' ? '' : d.flow === 'tie' ? '승부는 원점으로 돌아갑니다.' : d.flow === 'more' ? '점수 차를 벌립니다.' : after(d)]; pri = 3;
      } else if (r.type === 'HIT') {
        const gap = r.kind !== 'ground' && Math.abs(sp) >= 10 && Math.abs(sp) <= 30, edge = Math.abs(sp) > 36, side = sp < 0 ? 'L' : 'R';
        const call = r.nb === 3 ? P('r3', [['3루타!', S.nameX(nm), '3루까지 갑니다!'], '3루타입니다! 빠른 발!', [S.nameX(nm), '3루에 슬라이딩! 세이프!'], [of, '3루타!']])
          : r.nb === 2 ? P('r2', ['2루타!', '2루타입니다!', [of, '2루타!'], on(d.far) && '담장까지 굴러갑니다, 2루타!', on(gap) && [DIR.gap[side], '2루타!'], on(edge) && [DIR.line[side], '2루타!'], '2루까지 여유 있게 들어갑니다.'])
            : r.infield ? P('rin', ['내야 안타! 발이 빨랐습니다.', '내야 안타, 1루에서 세이프!', '1루에서 세이프! 내야 안타.', [of, '내야 안타.']])
              : r.kind === 'ground' ? P('rgh', ['안타!', '안타입니다!', [of, '안타!'], '깨끗하게 빠져나갑니다, 안타.', on(outf) && F.front(outf ? f : '중견수')])
                : !outf ? P('r1i', [F.overI(INF.includes(f) ? f : '유격수'), '안타! 내야를 넘어갑니다.', on(r.kind !== 'line') && '빗맞은 타구가 안타가 됩니다.'])
                  : d.far ? P('rfs', [F.over(f), '안타! 큰 타구가 떨어집니다.'])
                    : P('r1', [F.drop(f), F.front(f), DIR.hit[dr], '깨끗한 안타!', [of, '안타!'], '안타입니다!']);
        const rbi = r.runs && r.runs <= 3 && RBI[Math.min(r.nb, 3)] ? RBI[Math.min(r.nb, 3)][r.runs] : '';
        line = r.runs ? [call, rbi && Math.random() < 0.5 ? [of, rbi] : home, sc]
          : [call, m && m.ch >= 2 ? HH[Math.min(m.ch, 5) - 2] : d.outs < 3 && (d.bases[0] || d.bases[1] || d.bases[2]) && Math.random() < 0.45 && S.sa(d.outs, d.bases)];
        if (r.runs) pri = 3;
      } else if (r.type === 'E') {
        const fi = INF.includes(f) ? f : '유격수';
        line = [P('re', [F.err(fi), '실책입니다. 타자 주자, 1루에 삽니다.', F.err2(fi), '실책이 나옵니다.']), r.runs > 0 && [home, sc]]; if (r.runs) pri = 3;
      } else if (r.dp) {
        line = [P('rdp', ['병살타! 아웃 두 개!', F.dp(INF.includes(f) ? f : '유격수'), '더블 플레이! 순식간에 아웃 두 개.', '병살로 연결합니다!', F.dp2(INF.includes(f) ? f : '유격수')]), r.runs > 0 && ['그 사이 3루 주자가 들어옵니다.', sc]];
        if (r.runs) pri = 3;
      }
      else if (r.sac) { line = [P('rsf', ['희생플라이! 3루 주자 홈인.', F.sac(outf ? f : '중견수'), ['잡았습니다.', '3루 주자 태그업, 홈으로 들어옵니다!']]), Math.random() < 0.5 && [of, '희생플라이.'], sc]; pri = 3; }
      else if (r.caught) {
        line = d.far && outf ? P('rcf', [F.wall(f), F.run(f), '아, 잡혔습니다! 큰 타구였는데요.'])
          : r.kind === 'line' ? P('rcl', [F.front2(f), F.grab(f), F.snag(f), '라인 드라이브, 잡혔습니다.'])
            : P('rc', [F.got(f), F.gotOut(f), F.flyOut(f), F.flyBack(f), F.easy(f)]);
      } else {
        line = [f === '1루수' ? P('rg1', ['1루수가 직접 밟습니다, 아웃.', '1루수 땅볼, 아웃.']) : f === '투수' || !IN3.includes(f) ? P('rgp', ['투수 앞 땅볼, 아웃.', '투수가 직접 처리합니다, 아웃.'])
          : P('rg', [F.to1(f), F.gbOut(f), F.calm(f), ['1루에서 아웃!', F.gbShort(f)], F.throw1(f)]),
        r.runs > 0 && ['그 사이 3루 주자가 들어옵니다.', sc]];
        if (r.runs) pri = 3;
      }
      if (all) say('pbp', [...HOME1.filter(Boolean), ...HOMEN, [of, '희생플라이.']]);
      toldOuts = r.type === 'OUT' && !r.runs && d.outs >= 1 && d.outs < 3 && Math.random() < 0.75;
      say('pbp', [line, toldOuts && S.outs(d.outs)], { pri, ttl: 3000, hot: r.runs > 0 || r.type === 'HR' });
      const is = (c) => all || c;
      const shr = !d.post && d.sbat && d.sbat.hr >= 1 && d.sbat.hr <= MAX_HR ? d.sbat.hr : 0;   // 이 홈런까지 더한 시즌 홈런 수
      if (is(r.type === 'HR')) {
        color(C('ohr', ['완벽한 스윙이었어요.', '실투를 놓치지 않았네요.', '맞는 순간 알 수 있었어요.', '타구 속도가 정말 엄청났어요.', on(hz > 0) && '좋아하는 코스로 들어왔거든요. 놓칠 리가 없죠.']), 1, { gap: 0, pri: 2, ttl: 9000, ask: true,
          more: (all || (shr && d.flow !== 'walkoff')) && [[of, S.hrNth(shr || 1)], C('ohr2', ['장타력이 정말 대단한 선수예요.', '중요할 때 한 방을 쳐 주네요.', '이 한 방으로 분위기가 확 바뀌었어요.'])] });
        if (!all) return;
      }
      if (is(r.type === 'HIT' && r.runs)) {
        color(C('ort', ['정말 값진 적시타예요.', '집중력이 돋보였습니다.', '기회에 강한 모습을 보여 주네요.', '여기서 해 주네요, 역시.']), 0.7, { gap: 4000, pri: 2, ttl: 8000, ask: true,
          more: (all || d.flow !== 'walkoff') && [P('ort2', ['득점권에서 강한 모습입니다.', '주자가 있을 때 더 무서운 타자군요.']), C('ort3', ['주자가 있으면 집중력이 달라지는 선수예요.', '노림수가 정확했어요. 기다리던 공이 온 거죠.'])] });
        if (!all) return;
      }
      if (is(r.type === 'HIT' && m && m.hi === 3)) { color(C('ohi', ['타선이 완전히 살아났어요.', '이번 이닝, 방망이가 터지고 있죠.']), 0.8, { gap: 3000 }); if (!all) return; }
      if (is(r.type === 'HIT' && r.infield)) { color('발로 만든 안타예요.', 0.5); if (!all) return; }
      if (is(r.type === 'HIT' && hz > 0)) { color(C('ohz', ['타자가 좋아하는 코스였거든요.', '실투였어요. 놓치지 않네요.']), 0.5); if (!all) return; }
      if (is(r.type === 'HIT' && r.nb >= 2)) { color(C('oxb', ['타구가 정말 빨랐어요.', '제대로 받아쳤네요.']), 0.5, { ask: true }); if (!all) return; }
      if (is(r.type === 'HIT')) { color(C('o1b', ['결대로 잘 쳤어요.', '좋은 타격이었습니다.', '욕심 안 내고 가볍게 쳤죠.', on(pl < 0) && '밀어 친 타구였거든요. 좋은 타격입니다.', on(pl > 0) && '제대로 당겨 쳤어요.']), 0.3); if (!all) return; }
      if (is(r.type === 'E')) { color(C('oe', ['아쉬운 수비네요.', '서두르다가 놓쳤어요.']), 0.7, { gap: 4000 }); if (!all) return; }
      if (is(r.dp)) { color(C('odp', ['깔끔한 병살 수비였어요.', '투수를 도와주는 수비죠.']), 0.6, { gap: 4000 }); if (!all) return; }
      if (is(r.gem)) { color(C('ogem', ['정말 대단한 수비입니다.', '첫 발이 좋았어요. 그래서 잡은 거죠.', '이건 안타가 될 타구였거든요. 투수가 고맙겠어요.']), 1, { gap: 0, pri: 2, ttl: 7000 }); if (!all) return; }
      if (is(r.caught && d.far)) { color(C('ocf', ['잘 맞았는데요, 아쉽습니다.', '조금만 더 뻗었으면 넘어갔죠.']), 0.6); if (!all) return; }
      if (is(r.type === 'OUT' && hz < 0)) { color(C('ocz', ['약한 코스를 건드렸어요.', '투수가 이긴 승부였습니다.']), 0.4); if (!all) return; }
      if (is(r.type === 'OUT')) color(C('oo', ['수비가 안정적이네요.', '기본에 충실한 수비였어요.', '수비 위치가 좋았죠.']), 0.15);
    },
    change(d) {
      const all = !!tap, is = (c) => all || c, pi = d.half ? d.inn : d.inn - 1, ph = d.half ? 0 : 1, left = d.left || [false, false, false], lob = left[0] || left[1] || left[2];   // 방금 끝난 공격: pi 회, ph 초(0)·말(1)
      const tail = d.three ? P('c3p', ['삼자범퇴.', '삼자범퇴로 이닝을 마칩니다.']) : d.halfRuns ? S.runsIn(d.halfRuns) : lob ? S.lob(left) : '';
      const sum = pi >= 1 && (all || d.halfRuns || Math.random() < 0.6) ? [S.innEnd(pi, ph), S.score(d.R), stand(d)] : '';
      if (all) P('c3p', ['삼자범퇴.', '삼자범퇴로 이닝을 마칩니다.']);
      const head = sum && !all ? P('chg', ['쓰리 아웃.', '쓰리 아웃입니다.', '세 번째 아웃카운트가 나왔습니다.']) : P('chg2', ['쓰리 아웃, 이닝 종료.', '이닝이 끝납니다.', '쓰리 아웃.']);
      if (all) P('chg', ['쓰리 아웃.', '쓰리 아웃입니다.', '세 번째 아웃카운트가 나왔습니다.']);
      say('pbp', [head, tail, sum], { pri: 2, ttl: 2600 });
      if (is(d.three)) { color(C('c3', ['삼자범퇴, 아주 깔끔했어요.', '공 몇 개로 이닝을 끝냈네요.']), 0.6, { gap: 3000 }); if (!all) return; }
      if (is(d.halfRuns >= 3)) { color(C('cbig', ['빅이닝이 됐습니다.', '타선이 폭발했네요.']), 0.7, { gap: 3000 }); if (!all) return; }
      if (is(!d.halfRuns && d.lob >= 2)) { color(C('clob', ['기회를 살리지 못했어요.', '투수가 위기를 잘 넘겼습니다.']), 0.6, { gap: 3000 }); if (!all) return; }
      if (is(d.inn >= 7 && Math.abs(d.R[0] - d.R[1]) <= 1)) { color(C('clate', ['한 점 승부거든요. 집중해야 됩니다.', '이제는 실수 하나가 승부를 가르죠.']), 0.5); if (!all) return; }
      if (is(d.prevPc >= 60)) color('투구 수가 많아졌어요. 지칠 때가 됐거든요.', 0.4);
    },
    end(d) {
      const [a, h] = d.R, win = a > h ? d.away : d.home, mine = a === h ? 0 : (a > h ? 0 : 1) === d.me ? 1 : -1, all = !!tap;
      say('pbp', a === h ? ['경기 종료.', S.score(d.R), '무승부입니다.'] : P('end', [['경기 종료!', S.score(d.R), S.win(win)], ['경기 끝났습니다!', '최종 스코어,', S.score(d.R), S.win(win)]]), { pri: 4, cut: true, ttl: 3000, hot: true });
      if (all || (d.post && d.clinch)) {   // 시리즈가 끝났다
        if (all || d.post.k === 3) say('pbp', P('endks', ['한국시리즈 우승! 정상에 오릅니다!', '우승을 확정 짓습니다! 한국시리즈 우승!']), { pri: 4, ttl: 9000, hot: true });
        if (all || d.post.k < 3) say('pbp', P('endps', ['다음 시리즈로 올라갑니다!', '시리즈 승리를 확정 짓습니다!']), { pri: 4, ttl: 9000, hot: true });
      }
      lastCol = Date.now();
      if (all || mine > 0) say('col', C('endw', ['정말 좋은 경기였습니다.', '투타 모두 좋았어요.']), { pri: 4, ttl: 9000 });
      if (all || mine < 0) say('col', C('endl', ['아쉽지만 다음 경기가 있으니까요.', '내일은 또 다를 겁니다.']), { pri: 4, ttl: 9000 });
      if (all || mine === 0) say('col', '끝까지 팽팽한 경기였네요.', { pri: 4, ttl: 9000 });
      // 끝인사 앞에 오늘 경기를 한 번 정리한다
      const diff = Math.abs(a - h);
      chat([['pbp', P('endq', ['위원님, 오늘 경기를 한마디로 정리해 주시죠.', '오늘 경기, 어떻게 보셨습니까?'])],
        ['col', C('ends', [on(diff >= 5) && '타선이 폭발한 경기였어요. 일찍 승부가 갈렸죠.', on(diff === 1) && '마지막까지 손에 땀을 쥐게 한 경기였어요.', on(a + h <= 4 && a !== h) && '투수들이 정말 잘 던진 경기였습니다.',
          on(a === h) && '두 팀 모두 아쉬움이 남겠네요.', on(a !== h) && '점수를 내야 할 때 낸 팀이 이겼습니다.'])],
        ['pbp', P('bye', ['지금까지 중계방송이었습니다. 고맙습니다.', '끝까지 함께해 주셔서 고맙습니다.'])]], { pri: 4, ttl: 15000, hold: 0 });
    },
  };
  const DEMO = { pbp: ['때렸습니다!', '큽니다!', '왼쪽!', '담장을 넘어갑니다! 홈런!'], col: ['완벽한 스윙이었어요.', '맞는 순간 알 수 있었어요.'] };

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
        if (name === 'windup') return windup(d);
        track(name, d);
        if (!(name === 'wait' || (name === 'pitch' && !d.end))) {   // 타석이 끝났거나 타구가 나왔다: 쥐고 있던 이야기도, 하던 이야기의 뒷말도 버린다
          held = null; q = q.filter((x) => !x.idle);
          if (cur && cur.idle) cur.drop = true;
        }
        flying = false; waiting = false;
        if (!ok() || !EV[name]) return;
        if (name === 'start' || name === 'resume' || name === 'sub') loadVoice();
        live = name === 'end' ? null : d;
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
    // 주고받는 이야기가 끝날 때까지 다음 공을 기다려 주었으면 하는 가장 긴 시간(ms). 읽으면 0 으로 돌아간다
    get hold() { const v = wantHold; wantHold = 0; return v; },
    // 들어보기를 눌렀는데 소리가 나지 않는 화면인지 (null 은 아직 모름)
    get works() { return works; },
  };
})();
