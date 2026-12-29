// sound.js — 효과음, 관중 소리, 응원가 (녹음 파일 없이 모두 직접 합성. 중계 목소리는 cast.js)
'use strict';

const Sfx = (() => {
  let ac = null, on = true, hidden = false, master = null;
  const rf = (a, b) => a + Math.random() * (b - a);
  const hz = (midi) => 440 * Math.pow(2, (midi - 69) / 12);
  function ctx() {
    if (!on || hidden) return null;
    try {
      if (!ac) ac = new (window.AudioContext || window.webkitAudioContext)();
      if (ac.state !== 'running') ac.resume();
      return ac;
    } catch (e) { return null; }
  }
  // 모든 소리가 모이는 곳. 여러 소리가 겹쳐 커져도 찢어지는 소리가 나지 않게 끝을 둥글게 눌러 준다
  const VOL = 0.5;
  function mix(a) {
    if (!master) {
      master = a.createGain(); master.gain.value = VOL;
      const sh = a.createWaveShaper(), n = 4097, cv = new Float32Array(n), K = 0.55, R = 0.42;
      for (let i = 0; i < n; i++) { const x = (i / (n - 1) * 2 - 1) * 2, m = Math.abs(x); cv[i] = (x < 0 ? -1 : 1) * (m <= K ? m : K + R * Math.tanh((m - K) / R)); }
      sh.curve = cv;
      master.connect(sh).connect(a.destination);
    }
    return master;
  }

  /* ----- 소리 재료 ----- */
  let whiteBuf = null, pinkBuf = null, clapBuf = null, hallBuf = null;
  function white(a) {
    if (whiteBuf) return whiteBuf;
    const n = a.sampleRate * 2; whiteBuf = a.createBuffer(1, n, a.sampleRate);
    const d = whiteBuf.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    return whiteBuf;
  }
  // 크기를 맞추고(평균 0.1), 끝에 남겨 둔 꼬리를 머리와 겹쳐 섞어 이음매 없이 도는 소리로 만든다
  function loopable(a, chans, n) {
    const k = chans[0].length - n, buf = a.createBuffer(chans.length, n, a.sampleRate);
    let ss = 0; chans.forEach((x) => { for (let i = 0; i < x.length; i++) ss += x[i] * x[i]; });
    const g = 0.1 / Math.sqrt(ss / (chans.length * chans[0].length) || 1);
    chans.forEach((x, c) => {
      const d = buf.getChannelData(c);
      for (let i = 0; i < n; i++) {
        if (i < k) { const th = i / k * Math.PI / 2; d[i] = (x[i] * Math.sin(th) + x[n + i] * Math.cos(th)) * g; } else d[i] = x[i] * g;
      }
    });
    return buf;
  }
  function pinkData(n) {
    const x = new Float32Array(n); let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913; x[i] = b0 + b1 + b2 + w * 0.1848; }
    return x;
  }
  function pink(a) {
    if (pinkBuf) return pinkBuf;
    const n = Math.floor(a.sampleRate * 4), m = n + Math.floor(a.sampleRate * 0.25);
    return (pinkBuf = loopable(a, [pinkData(m), pinkData(m)], n));
  }
  // 박수: 손뼉 수천 번을 미리 섞어 둔다.
  // 드문드문 섞으면 '치직' 하는 잡음처럼 들리므로 빽빽하게 깔고, 멀리 관중석에서 들리듯 높은 소리를 깎는다
  function claps(a) {
    if (clapBuf) return clapBuf;
    const sr = a.sampleRate, n = Math.floor(sr * 4), m = n + Math.floor(sr * 0.25), W = white(a).getChannelData(0), wl = W.length;
    const chans = [0, 1].map(() => {
      const x = new Float32Array(m);
      for (let j = 0; j < 5200; j++) {
        const tau = rf(0.0015, 0.0045), len = Math.floor(sr * tau * 5), at = Math.floor(Math.random() * (m - len)), u = Math.random();
        const w = 2 * Math.PI * rf(900, 2300) / sr, r = Math.exp(-Math.PI * rf(350, 800) / sr), c1 = 2 * r * Math.cos(w), c2 = -r * r, dec = Math.exp(-1 / (sr * tau));
        let e = 0.3 + 0.7 * u * u, y1 = 0, y2 = 0, wi = Math.floor(Math.random() * (wl - len));
        for (let i = 0; i < len; i++) { const y = W[wi + i] * e + c1 * y1 + c2 * y2; y2 = y1; y1 = y; e *= dec; x[at + i] += y; }
      }
      let lp = 0; const al = 1 - Math.exp(-2 * Math.PI * 4800 / sr);
      for (let i = 0; i < m; i++) { lp += al * (x[i] - lp); x[i] = lp; }
      return x;
    });
    return (clapBuf = loopable(a, chans, n));
  }
  // 경기장 울림: 건너편 관중석에 부딪혀 돌아오는 메아리 몇 개와 길게 남는 잔향
  function hall(a) {
    if (hallBuf) return hallBuf;
    const sr = a.sampleRate, n = Math.floor(sr * 1.6);
    hallBuf = a.createBuffer(2, n, sr);
    for (let c = 0; c < 2; c++) {
      const d = hallBuf.getChannelData(c); let lp = 0;
      for (let i = Math.floor(sr * 0.012); i < n; i++) {
        const t = i / sr, al = 0.5 * Math.exp(-t * 1.8) + 0.07;       // 시간이 갈수록 높은 소리부터 사라진다
        lp += al * ((Math.random() * 2 - 1) - lp);
        d[i] = lp * Math.exp(-t / 0.27) * Math.min(1, t / 0.04) * 0.5;
      }
      [[0.068, 0.9], [0.117, 0.6], [0.183, 0.4]].forEach(([t, g]) => { const i = Math.floor((t + c * 0.006) * sr); d[i] += g; d[i + 1] += g * 0.5; });
    }
    return hallBuf;
  }
  // 관중 소리가 모이는 곳: 울림을 섞고, 한꺼번에 커지면 살짝 눌러 준다
  const POST = 0.48, DUCK = 0.42;
  let bus = null, busOut = null, ducked = false;
  function crowdBus(a) {
    if (!bus) {
      bus = a.createGain();
      const comp = a.createDynamicsCompressor(), rv = a.createConvolver(), wet = a.createGain(), post = a.createGain();
      comp.threshold.value = -22; comp.knee.value = 18; comp.ratio.value = 3; comp.attack.value = 0.03; comp.release.value = 0.45;
      rv.buffer = hall(a); wet.gain.value = 0.55; post.gain.value = POST * (ducked ? DUCK : 1);
      bus.connect(comp); bus.connect(rv).connect(wet).connect(comp); comp.connect(post).connect(mix(a));
      busOut = post;
    }
    return bus;
  }
  // 중계가 말하는 동안에는 관중 소리와 응원가를 낮춰서 말이 또렷하게 들리게 한다 (타격음 같은 효과음은 그대로)
  function duck(v) {
    ducked = !!v;
    try { if (busOut && ac) busOut.gain.setTargetAtTime(POST * (ducked ? DUCK : 1), ac.currentTime, ducked ? 0.08 : 0.3); } catch (e) { /* 무시 */ }
  }

  /* ----- 짧은 소리 ----- */
  function tone(f0, f1, dur, type = 'sine', vol = 0.12, delay = 0, dest) {
    const a = ctx(); if (!a) return;
    try {
      const o = a.createOscillator(), gn = a.createGain(), t = a.currentTime + Math.max(0, delay);
      o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
      gn.gain.setValueAtTime(0, t); gn.gain.linearRampToValueAtTime(vol, t + 0.004); gn.gain.exponentialRampToValueAtTime(0.0008, t + dur); gn.gain.linearRampToValueAtTime(0, t + dur + 0.012);
      o.connect(gn).connect(dest || mix(a)); o.start(t); o.stop(t + dur + 0.03);
    } catch (e) { /* 무시 */ }
  }
  function noise(dur, vol = 0.2, freq = 1800, q = 0.8, delay = 0, swell = false, dest) {
    const a = ctx(); if (!a) return;
    try {
      const src = a.createBufferSource(), fl = a.createBiquadFilter(), gn = a.createGain(), t = a.currentTime + Math.max(0, delay);
      src.buffer = white(a); src.loop = true; fl.type = 'bandpass'; fl.frequency.value = freq; fl.Q.value = q;
      gn.gain.setValueAtTime(0, t); gn.gain.linearRampToValueAtTime(vol, t + (swell ? dur * 0.25 : 0.003));
      gn.gain.exponentialRampToValueAtTime(0.0008, t + dur); gn.gain.linearRampToValueAtTime(0, t + dur + 0.012);
      src.connect(fl).connect(gn).connect(dest || mix(a)); src.start(t, Math.random() * 1.5); src.stop(t + dur + 0.03);
    } catch (e) { /* 무시 */ }
  }

  /* ----- 관중 소리 -----
     재료: 웅성임(수십 명이 떠드는 소리를 미리 만들어 둔 것), 함성(수십 명이 "와아" 하는 소리), 박수, 그리고 가까이서 들리는 목소리·휘파람·북 */
  const VOWELS = [[800, 1200], [550, 1750], [320, 2250], [460, 860], [360, 820], [620, 1020], [420, 1500]];   // 아 에 이 오 우 어 으
  let tex = null, texP = null;
  const panned = (oc, node) => { if (!oc.createStereoPanner) return node; const p = oc.createStereoPanner(); p.pan.value = rf(-0.85, 0.85); node.connect(p); return p; };
  const pinkLoop = (oc, vol) => { const s = oc.createBufferSource(), g = oc.createGain(); s.buffer = pinkBuf; s.loop = true; g.gain.value = vol; s.connect(g); s.start(0, Math.random() * 3); return g; };
  // 웅성임: 저마다 다른 높이와 빠르기로 떠드는 사람들 + 멀리서 뭉쳐 들리는 소리
  function murmurGraph(oc) {
    const T = oc.length / oc.sampleRate, out = oc.createBiquadFilter(), hp = oc.createBiquadFilter(), far = oc.createBiquadFilter();
    out.type = 'lowpass'; out.frequency.value = 2400; out.Q.value = 0.5; hp.type = 'highpass'; hp.frequency.value = 150;
    out.connect(hp).connect(oc.destination);
    far.type = 'bandpass'; far.frequency.value = 520; far.Q.value = 0.5; pinkLoop(oc, 2.2).connect(far).connect(out);
    for (let i = 0; i < 46; i++) {
      const osc = oc.createOscillator(), f1 = oc.createBiquadFilter(), f2 = oc.createBiquadFilter(), g2 = oc.createGain(), gn = oc.createGain();
      const base = i % 3 ? rf(95, 155) : rf(170, 255), loud = rf(0.35, 1);
      osc.type = 'sawtooth'; osc.frequency.value = base; f1.type = f2.type = 'bandpass'; f1.Q.value = 3.5; f2.Q.value = 5; g2.gain.value = 0.45; gn.gain.value = 0;
      let t = rf(0, 0.5);
      while (t < T) {
        if (Math.random() < 0.14) { gn.gain.setTargetAtTime(0, t, 0.05); t += rf(0.4, 1.5); continue; }      // 숨 돌리기
        const d = rf(0.12, 0.3), v = VOWELS[Math.floor(Math.random() * VOWELS.length)], amp = loud * rf(0.5, 1);
        osc.frequency.setTargetAtTime(base * rf(0.86, 1.24), t, 0.03);
        f1.frequency.setTargetAtTime(v[0], t, 0.025); f2.frequency.setTargetAtTime(v[1], t, 0.025);
        gn.gain.setTargetAtTime(amp, t, 0.02); gn.gain.setTargetAtTime(amp * 0.12, t + d * 0.72, 0.03);
        t += d;
      }
      osc.connect(f1).connect(gn); osc.connect(f2).connect(g2).connect(gn); panned(oc, gn).connect(out); osc.start(0);
    }
  }
  // 함성: 수십 명이 저마다 다른 높이로 "아—" 하고 지르는 소리 + 같은 입 모양으로 걸러 낸 숨소리
  function roarGraph(oc) {
    const T = oc.length / oc.sampleRate, out = oc.createBiquadFilter(), hp = oc.createBiquadFilter();
    out.type = 'lowpass'; out.frequency.value = 5200; out.Q.value = 0.5; hp.type = 'highpass'; hp.frequency.value = 170;
    out.connect(hp).connect(oc.destination);
    const groups = [[760, 1180, 2600], [830, 1260, 2750], [690, 1090, 2500], [880, 1350, 2900]].map((F) => {
      const inp = oc.createGain();
      F.forEach((f, j) => { const b = oc.createBiquadFilter(), g = oc.createGain(); b.type = 'bandpass'; b.frequency.value = f; b.Q.value = [2.4, 3.2, 4][j]; g.gain.value = [1, 0.6, 0.22][j]; inp.connect(b).connect(g).connect(out); });
      return inp;
    });
    for (let i = 0; i < 48; i++) {
      const osc = oc.createOscillator(), gn = oc.createGain(), base = i % 3 ? rf(165, 300) : rf(300, 520);
      osc.type = 'sawtooth'; osc.frequency.value = base; gn.gain.value = rf(0.4, 1);
      for (let t = 0; t < T; t += rf(0.3, 0.8)) {
        osc.frequency.setTargetAtTime(base * rf(0.94, 1.08), t, 0.15);
        gn.gain.setTargetAtTime(Math.random() < 0.12 ? 0.04 : rf(0.45, 1), t, 0.1);      // 숨이 차면 잠깐 쉰다
      }
      osc.connect(gn); panned(oc, gn).connect(groups[i % 4]); osc.start(0);
    }
    const breath = pinkLoop(oc, 7); groups.forEach((g) => breath.connect(g));
  }
  // 위 두 소리를 화면 뒤에서 미리 만들어 둔다 (경기 중에는 틀기만 하므로 가볍다)
  function prep() {
    if (texP) return texP;
    const a = ctx(); if (!a) return Promise.resolve(null);
    const OC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!OC) return (texP = Promise.resolve(null));
    pink(a);
    const render = (secs, build) => new Promise((res, rej) => {
      try {
        const sr = a.sampleRate, oc = new OC(2, Math.floor(sr * (secs + 0.5)), sr);
        build(oc);
        oc.oncomplete = (e) => res(loopable(a, [0, 1].map((c) => e.renderedBuffer.getChannelData(c)), Math.floor(sr * secs)));
        const p = oc.startRendering(); if (p && p.catch) p.catch(rej);
      } catch (e) { rej(e); }
    });
    texP = render(8, murmurGraph).then((murmur) => render(6, roarGraph).then((roar) => (tex = { murmur, roar }))).catch(() => null);
    return texP;
  }
  const roarOf = (a) => (tex ? tex.roar : pink(a));

  // 미리 만든 소리 한 겹을 돌려 틀면서 크기와 음색을 바꾼다. 크기는 0에서 부드럽게 올리고 내려서 딱딱 끊기는 소리가 없다
  function layer(buf, o) {
    const a = ctx(); if (!a) return;
    try {
      const src = a.createBufferSource(), fl = a.createBiquadFilter(), gn = a.createGain(), t = a.currentTime + (o.delay || 0);
      const hold = o.hold || 0.02, rel = Math.max(0.25, o.dur - o.att - hold);
      const fb = o.type === 'lowpass' && buf === pinkBuf, k = fb ? 0.42 : 1;      // 함성 재료가 아직 없으면 걸러 낸 잡음으로 대신한다
      src.buffer = buf; src.loop = true; if (o.rate) src.playbackRate.value = o.rate;
      fl.type = fb ? 'bandpass' : o.type || 'bandpass'; fl.Q.value = o.q || 0.6;
      fl.frequency.setValueAtTime(o.f0 * k, t);
      if (o.f1) fl.frequency.exponentialRampToValueAtTime(o.f1 * k, t + (o.sweep || o.dur));
      gn.gain.setValueAtTime(0, t);
      gn.gain.linearRampToValueAtTime(o.vol, t + o.att);
      gn.gain.setTargetAtTime(o.vol * 0.72, t + o.att, hold / 2 + 0.01);
      gn.gain.setTargetAtTime(0, t + o.att + hold, rel / 3.5);
      src.connect(fl).connect(gn).connect(crowdBus(a));
      src.start(t, Math.random() * (buf.duration - 0.3)); src.stop(t + o.dur + rel);
    } catch (e) { /* 무시 */ }
  }
  // 가까이서 들리는 목소리 몇 개. up이면 올라가는 "와아!", 아니면 내려가는 "아…"
  function voices(n, o) {
    const a = ctx(); if (!a) return;
    try {
      const t0 = a.currentTime + (o.delay || 0), out = a.createBiquadFilter();
      out.type = 'lowpass'; out.frequency.value = 3000; out.Q.value = 0.4; out.connect(crowdBus(a));
      for (let i = 0; i < n; i++) {
        const osc = a.createOscillator(), f1 = a.createBiquadFilter(), f2 = a.createBiquadFilter(), g2 = a.createGain(), gn = a.createGain();
        const t = t0 + Math.random() * (o.spread == null ? 0.22 : o.spread), dur = o.dur * rf(0.7, 1.15), base = rf(150, 400), v = o.vol * rf(0.55, 1);
        osc.type = 'sawtooth'; osc.detune.value = rf(-30, 30);
        f1.type = 'bandpass'; f1.Q.value = 3; f2.type = 'bandpass'; f2.Q.value = 4.5; g2.gain.value = 0.5;
        if (o.up) {
          osc.frequency.setValueAtTime(base * 0.86, t); osc.frequency.exponentialRampToValueAtTime(base * rf(1.08, 1.2), t + dur * 0.3); osc.frequency.exponentialRampToValueAtTime(base, t + dur);
          f1.frequency.setValueAtTime(480, t); f1.frequency.exponentialRampToValueAtTime(rf(780, 900), t + 0.16);
          f2.frequency.setValueAtTime(900, t); f2.frequency.exponentialRampToValueAtTime(rf(1150, 1350), t + 0.16);
        } else {
          osc.frequency.setValueAtTime(base * 1.06, t); osc.frequency.exponentialRampToValueAtTime(base * rf(0.72, 0.84), t + dur);
          f1.frequency.setValueAtTime(800, t); f1.frequency.exponentialRampToValueAtTime(560, t + dur * 0.6);
          f2.frequency.setValueAtTime(1250, t); f2.frequency.exponentialRampToValueAtTime(1000, t + dur * 0.6);
        }
        gn.gain.setValueAtTime(0, t); gn.gain.linearRampToValueAtTime(v, t + rf(0.07, 0.16));
        gn.gain.setTargetAtTime(v * 0.6, t + 0.18, dur * 0.25); gn.gain.setTargetAtTime(0, t + dur * 0.7, dur * 0.1);
        osc.connect(f1).connect(gn); osc.connect(f2).connect(g2).connect(gn); gn.connect(out);
        osc.start(t); osc.stop(t + dur + 0.3);
      }
    } catch (e) { /* 무시 */ }
  }
  function whistle(delay = 0, vol = 0.028) {
    const a = ctx(); if (!a) return;
    try {
      const o = a.createOscillator(), gn = a.createGain(), t = a.currentTime + delay, f = rf(1900, 2800);
      o.frequency.setValueAtTime(f * 0.8, t); o.frequency.exponentialRampToValueAtTime(f * 1.25, t + 0.18); o.frequency.exponentialRampToValueAtTime(f, t + 0.5);
      gn.gain.setValueAtTime(0, t); gn.gain.linearRampToValueAtTime(vol, t + 0.05); gn.gain.setTargetAtTime(0, t + 0.3, 0.07);
      o.connect(gn).connect(crowdBus(a)); o.start(t); o.stop(t + 0.75);
    } catch (e) { /* 무시 */ }
  }
  // 응원단장 호루라기 (구슬이 떨리는 소리)
  function pip(delay, dur, vol) {
    const a = ctx(); if (!a) return;
    try {
      const o = a.createOscillator(), m = a.createOscillator(), mg = a.createGain(), gn = a.createGain(), t = a.currentTime + Math.max(0, delay);
      o.frequency.value = 2750; m.frequency.value = 37; mg.gain.value = 190; m.connect(mg).connect(o.frequency);
      gn.gain.setValueAtTime(0, t); gn.gain.linearRampToValueAtTime(vol, t + 0.012); gn.gain.setValueAtTime(vol, t + dur - 0.03); gn.gain.linearRampToValueAtTime(0, t + dur);
      o.connect(gn).connect(crowdBus(a)); o.start(t); m.start(t); o.stop(t + dur + 0.02); m.stop(t + dur + 0.02);
    } catch (e) { /* 무시 */ }
  }
  // 응원 북
  function drum(delay, vol) {
    const a = ctx(); if (!a) return; const b = crowdBus(a);
    tone(130, 48, 0.24, 'sine', vol, delay, b); noise(0.05, vol * 0.5, 320, 0.9, delay, false, b);
  }
  // 막대풍선: 수많은 사람이 거의 같이 친다 → 조금씩 어긋난 둔탁한 소리 여러 개
  function stick(delay, vol) {
    const a = ctx(); if (!a) return; const b = crowdBus(a);
    for (let i = 0; i < 3; i++) noise(rf(0.09, 0.14), vol * rf(0.6, 1), rf(650, 1100), 1.1, delay + i * 0.011 + rf(0, 0.01), false, b);
    noise(0.07, vol * 0.5, 2300, 0.8, delay + 0.008, false, b);
  }
  // 호루라기 "삑 삑 삑삑삑" 에 맞춰 관중이 막대풍선으로 "짝 짝 짝짝짝"
  const RH = [0, 1, 2, 2.5, 3];
  function rally(vol) {
    const beat = 0.37;
    RH.forEach((b) => pip(b * beat, 0.1, vol * 0.35));
    RH.forEach((b) => { stick((4 + b) * beat, vol); drum((4 + b) * beat, vol * 1.3); });
  }

  // 경기 내내 깔리는 웅성임과, 가끔 들리는 소리들
  const BED = 0.8;
  let bed = null, wantBed = false, bedTimer = 0;
  function bedStart() {
    const a = ctx(); if (!a || bed) return;
    try {
      const t = a.currentTime, gn = a.createGain(), nodes = [];
      const add = (buf, type, f, q, vol, rate) => {
        const src = a.createBufferSource(), fl = a.createBiquadFilter(), g = a.createGain();
        src.buffer = buf; src.loop = true; src.playbackRate.value = rate; fl.type = type; fl.frequency.value = f; fl.Q.value = q; g.gain.value = vol;
        src.connect(fl).connect(g).connect(gn); src.start(t, Math.random() * (buf.duration - 0.5)); nodes.push(src);
      };
      if (tex) { add(tex.murmur, 'lowpass', 2600, 0.4, 0.3, 1); add(tex.murmur, 'lowpass', 1500, 0.4, 0.2, 0.89); }   // 가까운 관중석, 먼 관중석
      add(pink(a), 'bandpass', 560, 0.45, tex ? 0.22 : 0.6, 1);                                                        // 구장 전체가 웅— 하는 소리
      gn.gain.setValueAtTime(0, t); gn.gain.linearRampToValueAtTime(BED, t + 1.8);
      [[0.13, 0.2], [0.31, 0.1]].forEach(([f, d]) => {      // 천천히, 불규칙하게 커졌다 작아졌다
        const lfo = a.createOscillator(), lg = a.createGain(); lfo.frequency.value = f; lg.gain.value = BED * d; lfo.connect(lg).connect(gn.gain); lfo.start(t); nodes.push(lfo);
      });
      gn.connect(crowdBus(a));
      bed = { gn, nodes };
      bedEvents();
    } catch (e) { bed = null; }
  }
  function bedEvents() {
    clearTimeout(bedTimer);
    bedTimer = setTimeout(() => {
      if (!bed) return;
      const a = ctx(), r = Math.random();
      if (a) {
        if (r < 0.2) voices(1 + Math.floor(Math.random() * 3), { up: Math.random() < 0.7, dur: rf(0.5, 1), vol: 0.035, spread: 0.4 });
        else if (r < 0.3) whistle(0, 0.012);
        else if (r < 0.48) layer(claps(a), { type: 'lowpass', f0: 3200, q: 0.3, vol: 0.4, att: 0.5, hold: 0.7, dur: 2.6 });       // 한쪽에서 번지는 박수
        else if (r < 0.58 && !song) rally(0.05);
        else if (r < 0.7) layer(roarOf(a), { type: 'lowpass', f0: 1500, q: 0.3, vol: 0.35, att: 0.7, hold: 0.3, dur: 2.2 });      // 잠깐 술렁
      }
      bedEvents();
    }, rf(1800, 4200));
  }
  function bedStop() {
    clearTimeout(bedTimer);
    if (!bed) return;
    const b = bed; bed = null;
    try {
      const t = ac.currentTime;
      b.gn.gain.cancelScheduledValues(t); b.gn.gain.setTargetAtTime(0, t, 0.15);
      b.nodes.forEach((n) => n.stop(t + 0.9));
    } catch (e) { /* 무시 */ }
  }
  // 웅성임을 틀어야 하는 상태면, 재료가 다 만들어진 뒤에 시작한다
  const bedWant = () => { if (wantBed) prep().then(() => { if (wantBed) bedStart(); }); };
  const mute = (v) => { try { if (master && ac) master.gain.setTargetAtTime(v ? 0 : VOL, ac.currentTime, 0.04); } catch (e) { /* 무시 */ } };

  /* ----- 응원가 -----
     팀마다 직접 지은 여덟 마디 가락. 트럼펫이 가락을 불고 관중이 따라 부르며, 북은 첫 박·셋째 박, 막대풍선은 둘째·넷째 박을 친다.
     가락은 '음:길이' 를 띄어 쓴 것 — 음은 으뜸음에서 반음 몇 개 위인가, 길이는 박(생략하면 1), '-' 는 쉼표.  bass 는 반 마디마다의 밑음 */
  const SONGS = {
    seoul: { root: 67, bpm: 146, lyric: '하늘 높이 날아라 스카이즈',
      mel: '4:.5 4:.5 7 9:.5 7:.5 4 | 2:.5 4:.5 7 7:2 | 9:.5 9:.5 12 11:.5 9:.5 7 | 4:.5 7:.5 9 9:2 | 12 12:.5 11:.5 9 7 | 9:.5 7:.5 4 2 4 | 7:.5 7:.5 9:.5 11:.5 12 14 | 12:3 -',
      bass: [0, 0, 7, 7, 5, 5, 9, 9, 0, 0, 9, 7, 7, 7, 0, 0], chant: ['7 7 12:2', '9 9 7:2'] },
    gwangju: { root: 65, bpm: 132, lyric: '파도를 넘어라 돌핀즈',
      mel: '0:.75 4:.25 7 7:.75 9:.25 7 | 5:.75 4:.25 2 2:2 | 2:.75 5:.25 9 9:.75 11:.25 9 | 7:.75 5:.25 4 4:2 | 12 9:.5 12:.5 11 7 | 9 5:.5 9:.5 7:2 | 4:.5 5:.5 7:.5 9:.5 11 14 | 12:3 -',
      bass: [0, 0, 7, 7, 2, 2, 0, 0, 5, 7, 5, 0, 7, 7, 0, 0], chant: ['4 7 9:2', '11 9 7:2'] },
    daegu: { root: 62, bpm: 152, lyric: '포효하라 타이거즈',
      mel: '0 0:.5 3:.5 5 7 | 7:.5 5:.5 3 5:2 | 7 7:.5 10:.5 12 10 | 7:.5 5:.5 7 7:2 | 12 12:.5 10:.5 7 5 | 3:.5 5:.5 7 3 0 | 0:.5 3:.5 5:.5 7:.5 10 7 | 12:3 -',
      bass: [0, 0, 0, 0, 3, 3, 7, 7, 0, 0, 8, 8, 7, 7, 0, 0], chant: ['7 7 10:2', '7 5 7:2'] },
    busan: { root: 63, bpm: 126, lyric: '승리의 왕관은 킹즈',
      mel: '7:1.5 7:.5 12 7 | 9 7:.5 5:.5 4:2 | 5:1.5 5:.5 9 5 | 7 5:.5 4:.5 2:2 | 4 7 12:1.5 11:.5 | 9 12 7:2 | 5:.5 7:.5 9 11 14 | 12:3 -',
      bass: [0, 0, 5, 0, 5, 5, 7, 7, 0, 0, 5, 0, 7, 7, 0, 0], chant: ['12 12 7:2', '9 11 12:2'] },
    daejeon: { root: 64, bpm: 150, lyric: '승리의 공식은 사이언즈',
      mel: '0:.5 7:.5 4:.5 7:.5 0:.5 7:.5 4 | 2:.5 9:.5 5:.5 9:.5 7:2 | 4:.5 11:.5 7:.5 11:.5 4:.5 11:.5 7 | 9:.5 12:.5 11:.5 9:.5 7:2 | 12 -:.5 12:.5 14 12 | 9 -:.5 9:.5 11 9 | 7:.5 9:.5 11:.5 12:.5 14 16 | 12:3 -',
      bass: [0, 0, 2, 7, 4, 4, 9, 7, 0, 0, 5, 5, 7, 7, 0, 0], chant: ['0 7 4:2', '2 9 7:2'] },
  };
  const parse = (s) => s.split(/\s+/).filter((x) => x && x !== '|').map((x) => { const [n, d] = x.split(':'); return [n === '-' ? null : +n, d ? +d : 1]; });
  let song = null;
  // 트럼펫
  function brass(a, dest, t, midi, dur, vol) {
    const f = hz(midi), o1 = a.createOscillator(), o2 = a.createOscillator(), g2 = a.createGain(), fl = a.createBiquadFilter(), gn = a.createGain(), hold = Math.max(0.05, dur - 0.05);
    o1.type = 'sawtooth'; o2.type = 'square'; o1.frequency.value = f; o2.frequency.value = f * 1.004; g2.gain.value = 0.3;
    fl.type = 'lowpass'; fl.Q.value = 1.1; fl.frequency.setValueAtTime(f * 1.4, t); fl.frequency.linearRampToValueAtTime(f * 4.6, t + 0.05); fl.frequency.setTargetAtTime(f * 3, t + 0.05, 0.12);   // 첫머리만 밝게 "빰"
    gn.gain.setValueAtTime(0, t); gn.gain.linearRampToValueAtTime(vol, t + 0.022); gn.gain.setTargetAtTime(vol * 0.78, t + 0.022, 0.08); gn.gain.setTargetAtTime(0, t + hold, 0.025);
    o1.connect(fl); o2.connect(g2).connect(fl); fl.connect(gn).connect(dest);
    o1.start(t); o2.start(t); o1.stop(t + dur + 0.2); o2.stop(t + dur + 0.2);
  }
  // 따라 부르는 관중 (남자 셋은 한 옥타브 아래, 둘은 제 높이. 음이 조금씩 어긋나고 살짝 아래에서 올라붙는다)
  function choir(a, dest, t, midi, dur, vol, F) {
    const f1 = a.createBiquadFilter(), f2 = a.createBiquadFilter(), g2 = a.createGain(), gn = a.createGain();
    f1.type = f2.type = 'bandpass'; f1.frequency.value = F[0]; f2.frequency.value = F[1]; f1.Q.value = 2.6; f2.Q.value = 3.6; g2.gain.value = 0.5;
    gn.gain.setValueAtTime(0, t); gn.gain.linearRampToValueAtTime(vol, t + 0.05); gn.gain.setTargetAtTime(0, t + Math.max(0.07, dur - 0.07), 0.04);
    f1.connect(gn); f2.connect(g2).connect(gn); gn.connect(dest);
    [-12, -12, 0, -12, 0].forEach((oct) => {
      const o = a.createOscillator(), s = t + rf(0, 0.025);
      o.type = 'sawtooth'; o.frequency.value = hz(midi + oct);
      o.detune.setValueAtTime(rf(-80, -20), s); o.detune.setTargetAtTime(rf(-20, 20), s, 0.04); o.detune.setTargetAtTime(rf(-26, 26), s + dur * 0.5, 0.12);
      o.connect(f1); o.connect(f2); o.start(s); o.stop(t + dur + 0.25);
    });
  }
  function bassNote(a, dest, t, midi, dur, vol) {
    const o = a.createOscillator(), fl = a.createBiquadFilter(), gn = a.createGain();
    o.type = 'sawtooth'; o.frequency.value = hz(midi); fl.type = 'lowpass'; fl.frequency.value = 420; fl.Q.value = 0.7;
    gn.gain.setValueAtTime(0, t); gn.gain.linearRampToValueAtTime(vol, t + 0.015); gn.gain.setTargetAtTime(0, t + dur * 0.6, dur * 0.15);
    o.connect(fl).connect(gn).connect(dest); o.start(t); o.stop(t + dur + 0.3);
  }
  // 한 곡의 모든 소리를 [박, 내는 방법] 으로 펼친다
  function arrange(S, kind) {
    const ev = [], add = (b, fn) => ev.push([b, fn]);
    RH.forEach((r) => add(r, (c) => { pip(c.d, 0.1, 0.05 * c.v); drum(c.d, 0.2 * c.v); }));      // 전주: 호루라기와 북
    let b0 = 4;
    const tune = (notes, from, withBrass) => {
      let b = from;
      notes.forEach(([n, d]) => {
        if (n != null) add(b, (c) => {
          if (withBrass) brass(c.a, c.out, c.t, S.root + n, d * c.spb * 0.92, 0.1);
          choir(c.a, c.out, c.t, S.root + n, d * c.spb * 0.95, 0.16, d >= 2 ? VOWELS[0] : VOWELS[3]);      // 긴 음은 "아", 짧은 음은 "오"
        });
        b += d;
      });
    };
    const beat = (from, bars, bassOf) => {
      for (let i = 0; i < bars * 4; i++) {
        if (i % 2 === 0) add(from + i, (c) => { drum(c.d, 0.2 * c.v); if (bassOf) bassNote(c.a, c.out, c.t, S.root - 24 + bassOf(i >> 1), c.spb * 1.6, 0.16); });
        else add(from + i, (c) => stick(c.d, 0.11 * c.v));
      }
    };
    if (kind === 'chant') {       // 짧은 응원: 짝 짝 짝짝짝 — 외침 — 짝 짝 짝짝짝 — 외침
      S.chant.forEach((ph, i) => {
        RH.forEach((r) => add(b0 + i * 8 + r, (c) => { stick(c.d, 0.13 * c.v); drum(c.d, 0.2 * c.v); }));
        tune(parse(ph), b0 + i * 8 + 4, true); beat(b0 + i * 8 + 4, 1, () => 0);
      });
      b0 += 16;
    } else {
      tune(parse(S.mel), b0, true); beat(b0, 8, (h) => S.bass[h]);
      b0 += 32;
    }
    RH.forEach((r) => add(b0 + r, (c) => { stick(c.d, 0.14 * c.v); drum(c.d, 0.22 * c.v); }));    // 마무리: 짝 짝 짝짝짝 — 와!
    add(b0 + 4, (c) => { voices(7, { up: true, dur: 1.1, vol: 0.09 * c.v, delay: c.d, spread: 0.12 }); layer(roarOf(c.a), { type: 'lowpass', f0: 1200, f1: 3200, sweep: 0.3, q: 0.4, vol: 1.1 * c.v, att: 0.12, hold: 0.5, dur: 1.9, delay: c.d }); });
    ev.sort((x, y) => x[0] - y[0]);
    return { ev, beats: b0 + 9 };
  }
  function songStop(fade = 0.4) {
    if (!song) return;
    const s = song; song = null; clearInterval(s.timer);
    try { const t = ac.currentTime; s.out.gain.cancelScheduledValues(t); s.out.gain.setTargetAtTime(0, t, Math.max(0.02, fade / 3)); setTimeout(() => { try { s.out.disconnect(); } catch (e) { /* 무시 */ } }, fade * 1000 + 1500); } catch (e) { /* 무시 */ }
  }
  function songTick() {
    const s = song; if (!s) return;
    const a = ctx(); if (!a) return songStop(0);
    const now = a.currentTime;
    while (s.i < s.ev.length && s.t0 + s.ev[s.i][0] * s.spb < now + 0.3) {
      const e = s.ev[s.i++], t = Math.max(now + 0.01, s.t0 + e[0] * s.spb);
      try { e[1]({ a, out: s.out, t, d: t - now, spb: s.spb, v: s.vol }); } catch (err) { /* 무시 */ }
    }
    if (now > s.t0 + s.beats * s.spb) { song = null; clearInterval(s.timer); }
  }
  function songStart(id, o = {}) {
    const S = SONGS[id], a = ctx(); if (!S || !a) return null;
    songStop(0.2); prep();
    try {
      const kind = o.kind === 'chant' ? 'chant' : 'song', arr = arrange(S, kind), out = a.createGain(), vol = o.vol == null ? 0.6 : o.vol;
      out.gain.value = vol; out.connect(crowdBus(a));
      song = { id, kind, out, vol, ev: arr.ev, beats: arr.beats, spb: 60 / S.bpm, i: 0, t0: a.currentTime + 0.12, timer: setInterval(songTick, 80) };
      songTick();
      return { kind, lyric: S.lyric, secs: arr.beats * 60 / S.bpm };
    } catch (e) { song = null; return null; }
  }

  return {
    set(v) { on = !!v; if (!on) { bedStop(); songStop(0.1); } mute(!on); if (on) bedWant(); },
    // 화면이 가려지면 조용히, 돌아오면 다시
    pause(v) { hidden = !!v; if (hidden) { bedStop(); songStop(0.1); } mute(hidden); if (!hidden) bedWant(); },
    unlock() { ctx(); },
    duck,
    // 중계 목소리(cast.js)가 소리를 내보낼 곳. 소리가 꺼져 있거나 화면이 가려져 있으면 null
    voice() { const a = ctx(); return a ? { ac: a, out: mix(a) } : null; },
    ready() { return prep(); },
    click() { tone(660, 880, 0.07, 'triangle', 0.08); },
    tear() { noise(0.09, 0.16, 3200, 0.6); },
    rip() { noise(0.4, 0.26, 2400, 0.5); },
    flip() { tone(300, 520, 0.12, 'triangle', 0.1); },
    reveal(rank) { for (let i = 0; i < rank + 1; i++) tone(520 * Math.pow(1.26, i), 520 * Math.pow(1.26, i), 0.22, 'triangle', 0.1, i * 0.09); },
    crack(q) { noise(0.07, 0.4, 1400 + q * 1400, 1.2); tone(900 + q * 500, 220, 0.09, 'square', 0.1); },
    pop() { noise(0.06, 0.3, 500, 1); tone(180, 70, 0.1, 'sine', 0.2); },
    whoosh() { noise(0.16, 0.12, 900, 0.7); },
    call() { tone(440, 440, 0.09, 'square', 0.05); tone(587, 587, 0.14, 'square', 0.05, 0.1); },
    out() { tone(392, 262, 0.28, 'triangle', 0.1); },
    coin() { tone(988, 988, 0.08, 'square', 0.06); tone(1319, 1319, 0.2, 'square', 0.06, 0.08); },
    fanfare() { [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.26, 'triangle', 0.11, i * 0.13)); },

    // 경기장 웅성임 켜고 끄기 (관중 소리 재료가 다 만들어지면 시작한다)
    crowd(v) { wantBed = !!v; if (wantBed) bedWant(); else bedStop(); },
    // 환호. 0 박수, 1 환호, 2 큰 환호, 3 홈런급
    cheer(lv) {
      const a = ctx(); if (!a) return;
      lv = clamp(Math.round(+lv || 0), 0, 3);
      const R = roarOf(a), C = claps(a);
      if (lv === 0) {
        layer(C, { type: 'lowpass', f0: 4200, q: 0.3, vol: 0.8, att: 0.25, hold: 0.8, dur: 2.4 });
        layer(R, { type: 'lowpass', f0: 1800, q: 0.3, vol: 0.33, att: 0.3, hold: 0.4, dur: 1.8 });
        return;
      }
      const dur = [0, 2.2, 3.2, 5][lv];
      layer(R, { type: 'lowpass', f0: 900, f1: [0, 2600, 3400, 4200][lv], sweep: 0.3, q: 0.5, vol: [0, 1.25, 2, 2.7][lv], att: 0.16, hold: dur * 0.35, dur });                         // "와아!" 어둡다가 확 밝아진다
      layer(R, { type: 'lowpass', f0: 1200, f1: 3000, sweep: 0.5, q: 0.5, vol: [0, 0.66, 1.1, 1.6][lv], att: 0.32, hold: dur * 0.4, dur: dur * 1.1, rate: 1.12, delay: 0.08 });         // 조금 늦게 따라 일어나는 다른 쪽 관중석
      layer(pink(a), { f0: 2000, f1: 3000, sweep: 0.4, q: 0.6, vol: [0, 0.42, 0.75, 1.1][lv], att: 0.25, hold: dur * 0.3, dur: dur * 0.9 });                                           // 쏴— 하는 숨소리
      layer(C, { type: 'lowpass', f0: 4200, q: 0.3, vol: [0, 0.58, 0.95, 1.3][lv], att: 0.5, hold: dur * 0.5, dur: dur * 1.15, delay: 0.25 });                                           // 뒤따르는 박수
      voices([0, 4, 6, 8][lv], { up: true, dur: dur * 0.5, vol: [0, 0.07, 0.08, 0.09][lv] });                                                                                         // 가까이서 들리는 몇 사람
      for (let i = 1; i < lv; i++) whistle(0.3 + Math.random() * dur * 0.5);
      if (lv === 3) {
        voices(5, { up: true, dur: 1.5, vol: 0.07, delay: 1.6 }); whistle(rf(2, 3.4));
        if (!song) [0, 2, 4, 5, 6, 8, 10, 12, 13, 14].forEach((b) => { drum(1.1 + b * 0.16, 0.2); stick(1.1 + b * 0.16, 0.08); });      // 쿵 쿵 쿵쿵쿵
      }
    },
    // 탄식 "아…"
    groan(big) {
      const a = ctx(); if (!a) return;
      layer(roarOf(a), { type: 'lowpass', f0: 2400, f1: 700, q: 0.5, vol: big ? 2 : 1.4, att: 0.14, hold: 0.25, dur: big ? 2.1 : 1.5, rate: 0.84 });
      voices(big ? 6 : 4, { up: false, dur: big ? 1.5 : 1.1, vol: 0.07 });
    },
    // 큰 타구가 뜨면 술렁이며 커진다
    rise() {
      const a = ctx(); if (!a) return;
      layer(roarOf(a), { type: 'lowpass', f0: 900, f1: 3000, q: 0.5, vol: 1.15, att: 0.9, hold: 0.1, dur: 1.4 });
      voices(4, { up: true, dur: 1, vol: 0.05, spread: 0.5 });
    },
    // 응원가. id 팀, o.kind 'song'(여덟 마디 응원가) | 'chant'(짧은 응원), o.vol 크기. 틀기 시작하면 { kind, lyric, secs } 를 돌려준다
    song(id, o) { return songStart(id, o); },
    songStop,
    get songOn() { return !!song; },
  };
})();
