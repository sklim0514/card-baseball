// gl3.js — 3D 그리기 (WebGL). 받아 쓰는 도구 없이 직접 만든 작은 엔진이다
// 경기장은 진짜 3D 좌표(field.js 와 같은 피트 단위)로 세우고, 선수는 art.js 의 동작(포즈)을 그대로 받아
// 공·원통·둥근 상자로 몸을 세운다. 카메라도 field.js 의 카메라와 똑같이 맞추므로, 2D 화면에서 잡아 둔
// 자리와 크기(버튼이 선수를 가리지 않는 배치)가 3D 에서도 그대로다.
'use strict';

const G3 = (() => {
  let pref = true, okGL = null;
  const OUT = [0.102, 0.09, 0.157];
  const colCache = {};
  const rgb = (c) => {
    if (Array.isArray(c)) return c;
    let v = colCache[c];
    if (!v) {
      if (c[0] === '#') { const h = c.length === 4 ? c.replace(/[0-9a-f]/gi, '$&$&') : c; v = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255); }
      else { const m = c.match(/[\d.]+/g) || [0, 0, 0]; v = [m[0] / 255, m[1] / 255, m[2] / 255]; }
      colCache[c] = v;
    }
    return v;
  };
  const mixc = (a, b, t) => { a = rgb(a); b = rgb(b); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; };
  const v3 = (x, y, z) => [x, y, z];
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const len = (a) => Math.hypot(a[0], a[1], a[2]);
  const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const mixv = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

  /* ---------- 모양 만들기: 꼭짓점마다 자리 3 · 법선 3 · 색 3 ---------- */
  function Batch() {
    const a = [];
    const put = (p, n, c) => a.push(p[0], p[1], p[2], n[0], n[1], n[2], c[0], c[1], c[2]);
    const api = {
      a,
      tri(p, q, r, c, n) { c = rgb(c); n = n || norm(cross(sub(q, p), sub(r, p))); put(p, n, c); put(q, n, c); put(r, n, c); },
      quad(p, q, r, s, c) { api.tri(p, q, r, c); api.tri(p, r, s, c); },
      quad4(p, q, r, s, cp, cq, cr, cs) { const n = [0, -1, 0]; [[p, cp], [q, cq], [r, cr], [p, cp], [r, cr], [s, cs]].forEach(([v, c]) => put(v, n, rgb(c))); },
      fan(ctr, pts, c) { for (let i = 0; i < pts.length; i++) api.tri(ctr, pts[i], pts[(i + 1) % pts.length], c); },
      smooth(p, q, r, np, nq, nr) { const c = [1, 1, 1]; put(p, np, c); put(q, nq, c); put(r, nr, c); },
    };
    return api;
  }
  // 공(위도 v0..v1, 축은 +Y). 자리가 곧 법선이다
  function sphereMesh(nu, nv, v0 = 0, v1 = Math.PI) {
    const b = Batch(), P = (j, i) => { const ph = v0 + (v1 - v0) * j / nv, th = i / nu * Math.PI * 2; return [Math.sin(ph) * Math.cos(th), Math.cos(ph), Math.sin(ph) * Math.sin(th)]; };
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const p = P(j, i), q = P(j + 1, i), r = P(j + 1, i + 1), s = P(j, i + 1);
      b.smooth(p, r, q, p, r, q); b.smooth(p, s, r, p, s, r);
    }
    return b.a;
  }
  // 둥근 상자(슈퍼 타원체)
  function rboxMesh(nu, nv, e) {
    const pw = (v, k) => Math.sign(v) * Math.pow(Math.abs(v), k), b = Batch();
    const P = (j, i, k) => { const ph = Math.PI * j / nv - Math.PI / 2, th = i / nu * Math.PI * 2; return [pw(Math.cos(ph), k) * pw(Math.cos(th), k), pw(Math.sin(ph), k), pw(Math.cos(ph), k) * pw(Math.sin(th), k)]; };
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const g = [[j, i], [j + 1, i], [j + 1, i + 1], [j, i + 1]], p = g.map(([y, x]) => P(y, x, e)), n = g.map(([y, x]) => norm(P(y, x, 2 - e)));
      b.smooth(p[0], p[1], p[2], n[0], n[1], n[2]); b.smooth(p[0], p[2], p[3], n[0], n[2], n[3]);
    }
    return b.a;
  }
  // 돌려 만든 모양(축은 +Z). prof: [[z, 반지름], …]
  function latheMesh(prof, nu) {
    const b = Batch(), ring = (k, i) => { const th = i / nu * Math.PI * 2; return [prof[k][1] * Math.cos(th), prof[k][1] * Math.sin(th), prof[k][0]]; };
    const nor = (k, i) => {
      const a = prof[Math.max(0, k - 1)], c = prof[Math.min(prof.length - 1, k + 1)], dz = c[0] - a[0], dr = c[1] - a[1], th = i / nu * Math.PI * 2;
      return norm([Math.cos(th) * dz, Math.sin(th) * dz, -dr]);
    };
    for (let k = 0; k < prof.length - 1; k++) for (let i = 0; i < nu; i++) {
      const p = ring(k, i), q = ring(k + 1, i), r = ring(k + 1, i + 1), s = ring(k, i + 1);
      b.smooth(p, r, q, nor(k, i), nor(k + 1, i + 1), nor(k + 1, i)); b.smooth(p, s, r, nor(k, i), nor(k, i + 1), nor(k + 1, i + 1));
    }
    return b.a;
  }
  const cubeMesh = () => {
    const b = Batch(), c = [1, 1, 1];
    [[[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], [[0, 1, 0], [0, 0, 1], [1, 0, 0]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [0, 1, 0], [1, 0, 0]]].forEach(([n, u, v]) => {
      const P = (a, d) => [n[0] + u[0] * a + v[0] * d, n[1] + u[1] * a + v[1] * d, n[2] + u[2] * a + v[2] * d];
      b.tri(P(-1, -1), P(1, -1), P(1, 1), c, n); b.tri(P(-1, -1), P(1, 1), P(-1, 1), c, n);
    });
    return b.a;
  };
  const quadMesh = () => { const b = Batch(), n = [0, 0, 1], c = [1, 1, 1]; [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]].forEach(([x, y]) => b.a.push(x, y, 0, n[0], n[1], n[2], c[0], c[1], c[2])); return b.a; };
  const discMesh = (n) => { const b = Batch(), pts = []; for (let i = 0; i < n; i++) pts.push([Math.cos(i / n * 6.2832), Math.sin(i / n * 6.2832), 0]); b.fan([0, 0, 0], pts, [1, 1, 1]); return b.a; };

  const VS = `
    attribute vec3 aPos; attribute vec3 aNor; attribute vec3 aCol;
    uniform mat4 uVP; uniform mat4 uM; uniform mat3 uN; uniform float uOut;
    varying vec3 vNor; varying vec3 vCol; varying vec3 vLoc;
    void main() {
      vec4 w = uM * vec4(aPos, 1.0);
      vec3 n = normalize(uN * aNor);
      w.xyz += n * uOut;
      gl_Position = uVP * w;
      vNor = n; vCol = aCol; vLoc = aPos;
    }`;
  const FS = `
    precision mediump float;
    uniform vec4 uColor; uniform vec3 uLight; uniform float uLit; uniform float uMode; uniform float uDither; uniform sampler2D uTex; uniform vec4 uUV;
    varying vec3 vNor; varying vec3 vCol; varying vec3 vLoc;
    void main() {
      vec3 base = uColor.rgb * vCol; float a = uColor.a;
      if (uMode > 0.5 && uMode < 1.5) {            // 공의 앞면에 얼굴 그림을 입힌다
        vec4 t = texture2D(uTex, vec2(vLoc.x * 0.5 + 0.5, 0.5 - vLoc.y * 0.5));
        base = mix(base, t.rgb, t.a * step(0.02, vLoc.z));
      } else if (uMode > 1.5) {                    // 그림 한 장 (글자·전광판·빛)
        vec4 t = texture2D(uTex, vec2(vLoc.x * 0.5 + 0.5, 0.5 - vLoc.y * 0.5) * uUV.xy + uUV.zw);
        base = t.rgb * uColor.rgb; a *= t.a;
        if (a < 0.01) discard;
      }
      if (uDither < 0.999) { if (fract(dot(floor(gl_FragCoord.xy), vec2(0.7548777, 0.5698403))) >= uDither) discard; }
      float l = 1.0;
      if (uLit > 0.5) {
        float d = dot(normalize(vNor), uLight);
        float hl = d * 0.5 + 0.5;
        l = 0.5 + 0.58 * hl * hl;
      }
      gl_FragColor = vec4(base * l * a, a);
    }`;

  function supported() {
    if (okGL == null) {
      try { const c = document.createElement('canvas'); okGL = !!(c.getContext('webgl') || c.getContext('experimental-webgl')); } catch (e) { okGL = false; }
    }
    return okGL;
  }

  /* ---------- 사람 모델 ----------
     tools/model 에서 MakeHuman(MPFB) 으로 만든 가상 인물. 파일이 다 오기 전이나 못 읽었을 때는 도형으로 만든 몸을 그린다 */
  const LEATHER = [['#b0682e', '#e6cf9f'], ['#8c4a1f', '#e0c48e'], ['#c98d4b', '#6b3f1d'], ['#2e2926', '#c99a5b'], ['#a4532a', '#2a2320']], GLV = {};      // 글러브 가죽색과 끈 색
  const READY_AT = [3.5, 9.5, -1.5];      // 타격 준비 때 두 손의 자리: 뒤쪽 어깨에서 위 · 가슴 앞 · 투수 쪽으로
  const MK = 52.5, MODEL_IDS = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'], MODEL_IMG = ['skin_a.jpg', 'skin_b.jpg', 'eye.png', 'brow.png', 'suit.jpg', 'shoe.jpg'];
  const models = [], modelImg = {}, readyCbs = [], clips = {}, heads = {}, gear = {};
  // 실제 사람의 동작 (CMU 동작 캡처를 tools/model/anim.py 로 바꾼 것). 뼈마다 회전(사원수)과 엉덩이 자리가 프레임마다 들어 있다
  const PARENT = { spine_01: 'pelvis', spine_02: 'spine_01', spine_03: 'spine_02', neck_01: 'spine_03', head: 'neck_01', clavicle_l: 'spine_03', upperarm_l: 'clavicle_l', lowerarm_l: 'upperarm_l', hand_l: 'lowerarm_l',
    clavicle_r: 'spine_03', upperarm_r: 'clavicle_r', lowerarm_r: 'upperarm_r', hand_r: 'lowerarm_r', thigh_l: 'pelvis', calf_l: 'thigh_l', foot_l: 'calf_l', ball_l: 'foot_l', thigh_r: 'pelvis', calf_r: 'thigh_r', foot_r: 'calf_r', ball_r: 'foot_r' };
  const LIMB = { upperarm_l: 'lowerarm_l', lowerarm_l: 'hand_l', upperarm_r: 'lowerarm_r', lowerarm_r: 'hand_r', thigh_l: 'calf_l', calf_l: 'foot_l', thigh_r: 'calf_r', calf_r: 'foot_r' };
  function loadClips() {
    return fetch('models/anim.json').then((r) => { if (!r.ok) throw new Error('anim'); return r.json(); }).then((d) => {
      Object.keys(d.clips).forEach((k) => { const c = d.clips[k]; clips[k] = { fps: c.fps, n: c.n, key: c.key, q: new Float32Array(c.q), p: new Float32Array(c.p), rest: c.rest, bones: d.bones }; });
    }).catch(() => {});
  }
  // 동작의 한 순간: 게임의 진행 정도를 실제 동작의 시간으로 옮긴다 (공을 놓는 때 · 맞히는 때를 서로 맞춘다)
  function clipTime(c, kind, u, tm) {
    const key = c.key / c.fps;
    if (kind === 'throw' || kind === 'catch') return key + u;      // 받기 · 던지기: u 는 그 순간에서 몇 초 떨어졌는가
    if (kind === 'run') { const cyc = (c.n - 1) / c.fps, v = u * 0.7 / (Math.PI * 2); return (v - Math.floor(v)) * cyc; }      // 달리기: 한 바퀴(두 걸음)를 되풀이한다
    if (kind === 'pitch') { const R = Art.RELEASE; return u <= R ? key - (R - u) / R * 2.1 : key + (u - R) / (1 - R) * 0.95; }
    if (u <= 0) return key - 0.3 - (0.55 + 0.55 * Math.sin((tm || 0) * 0.9));      // 기다릴 때: 실제 준비 자세의 작은 움직임을 천천히 오간다
    return u <= 0.6 ? key - (0.6 - u) / 0.6 * 0.3 : key + (u - 0.6) / 0.4 * 0.6;
  }
  let modelsOK = false, modelWait = null;
  // 글러브 · 가죽끈 · 공의 실밥 (tools/model/glove.py). 없으면 도형으로 그린다
  function loadGear() {
    return fetch('models/gear.bin').then((r) => { if (!r.ok) throw new Error('gear'); return r.arrayBuffer(); }).then((buf) => {
      const hl = new DataView(buf).getUint32(0, true), b0 = 4 + hl, h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl)));
      h.parts.forEach((q) => {
        const P = new Int16Array(buf, b0 + q.offs[0], q.n * 3), N = new Int8Array(buf, b0 + q.offs[1], q.n * 3), C = new Uint8Array(buf, b0 + q.offs[2], q.n * 3), T = new Uint16Array(buf, b0 + q.offs[3], q.idx), a = new Float32Array(q.idx * 9);
        for (let i = 0; i < q.idx; i++) for (let k = 0; k < 3; k++) { const j = T[i] * 3 + k; a[i * 9 + k] = P[j] / 32767 * q.ext; a[i * 9 + 3 + k] = N[j] / 127; a[i * 9 + 6 + k] = C[j] / 255; }
        gear[q.name] = a;
      });
    }).catch(() => {});
  }
  function parseModel(buf) {
    const dv = new DataView(buf), hl = dv.getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl))), b0 = 4 + hl, n = h.n;
    const m = { n, pos: new Int16Array(buf, b0 + h.offs[0], n * 3), nor: new Int8Array(buf, b0 + h.offs[1], n * 4), uv: new Uint16Array(buf, b0 + h.offs[2], n * 2), jt: new Uint8Array(buf, b0 + h.offs[3], n * 4), wt: new Uint8Array(buf, b0 + h.offs[4], n * 4), idx: new Uint16Array(buf, b0 + h.offs[5], h.idx), gpu: new Map() };
    // 방망이를 쥔 손: 손가락 쪽 점만 바뀐 자리로 갈아 끼운 몸을 하나 더 둔다
    if (h.ng) {
      const gi = new Uint16Array(buf, b0 + h.offs[6], h.ng), gp = new Int16Array(buf, b0 + h.offs[7], h.ng * 3), gn = new Int8Array(buf, b0 + h.offs[8], h.ng * 4);
      m.posG = m.pos.slice(); m.norG = m.nor.slice();
      for (let i = 0; i < h.ng; i++) { const k = gi[i]; for (let a = 0; a < 3; a++) { m.posG[k * 3 + a] = gp[i * 3 + a]; m.norG[k * 4 + a] = gn[i * 4 + a]; } }
      if (h.nh) {      // 공을 쥔 손
        const hi = new Uint16Array(buf, b0 + h.offs[9], h.nh), hp = new Int16Array(buf, b0 + h.offs[10], h.nh * 3), hn = new Int8Array(buf, b0 + h.offs[11], h.nh * 4);
        m.posH = m.pos.slice(); m.norH = m.nor.slice();
        for (let i = 0; i < h.nh; i++) { const k = hi[i]; for (let a = 0; a < 3; a++) { m.posH[k * 3 + a] = hp[i * 3 + a]; m.norH[k * 4 + a] = hn[i * 4 + a]; } }
        m.hold = {}; ['l', 'r'].forEach((q) => { m.hold[q] = h.hold[q].c.map((v) => v * MK); }); m.palm = h.palm;
      }
      m.grip = {}; ['l', 'r'].forEach((q) => { m.grip[q] = { c: h.grip[q].c.map((v) => v * MK), g: h.grip[q].g }; });
    }
    m.bi = {}; h.bones.forEach((b, i) => { m.bi[b] = i; });
    m.J = h.heads.map((q) => [q[0] * MK, q[1] * MK, q[2] * MK]);
    m.cen = h.cen.map((c) => c * MK); m.ext = h.ext.map((c) => c * MK);
    m.part = {}; h.parts.forEach((q) => { m.part[q.name] = q; });
    m.skin = /middleage/.test(h.skin) ? 'skin_b' : 'skin_a';
    const hb = h.headBox; m.headC = [0, 1, 2].map((a) => (hb[0][a] + hb[1][a]) / 2 * MK); m.headR = [0, 1, 2].map((a) => (hb[1][a] - hb[0][a]) / 2 * MK);
    // 등번호를 붙일 자리: 가슴 앞면과 등 뒷면의 깊이
    const shY = m.J[m.bi.upperarm_l][1], sp = m.part.shirt; let fz = -99, bz = 99;
    for (let i = sp.first; i < sp.first + sp.count; i++) {
      const k = m.idx[i] * 3, x = m.pos[k] / 32767 * m.ext[0] + m.cen[0], y = m.pos[k + 1] / 32767 * m.ext[1] + m.cen[1], z = m.pos[k + 2] / 32767 * m.ext[2] + m.cen[2];
      if (Math.abs(Math.abs(x) - 4.4) < 3 && Math.abs(y - (shY - 7.5)) < 3) fz = Math.max(fz, z);
      if (Math.abs(x) < 5 && Math.abs(y - (shY - 10)) < 5) bz = Math.min(bz, z);
    }
    m.chest = [shY, fz, bz];
    return m;
  }
  function loadModels() {
    if (modelWait) return modelWait;
    const img = (nm) => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = 'models/' + nm; });
    const bin = (id) => fetch('models/' + id + '.bin').then((r) => { if (!r.ok) throw new Error('model'); return r.arrayBuffer(); }).then(parseModel);
    modelWait = Promise.all([Promise.all(MODEL_IDS.map(bin)), Promise.all(MODEL_IMG.map(img)), loadClips(), loadGear()]).then(([ms, ims]) => {
      ms.forEach((m) => models.push(m)); MODEL_IMG.forEach((k, i) => { modelImg[k.split('.')[0]] = ims[i]; });
      modelsOK = true; readyCbs.splice(0).forEach((f) => { try { f(); } catch (e) { /* 무시 */ } });
    }).catch(() => { modelsOK = false; });
    return modelWait;
  }
  const whenReady = (f) => { if (modelsOK) f(); else { readyCbs.push(f); if (supported()) loadModels(); } };
  const VS2 = `
    attribute vec3 aPos; attribute vec4 aNor; attribute vec2 aUV; attribute vec4 aJ; attribute vec4 aW;
    uniform mat4 uVP; uniform mat4 uM; uniform vec4 uB[66]; uniform vec3 uCen; uniform vec3 uExt;
    varying vec3 vNor; varying vec2 vUV; varying vec3 vArm; varying vec2 vHand; uniform vec3 uWr; uniform float uTuck; uniform vec3 uFa; uniform vec3 uSh; uniform vec3 uUa;
    void main() {
      vec4 p = vec4(aPos * uExt + uCen, 1.0);
      if (uTuck > 0.5) { float k = smoothstep(0.335, 0.4, aUV.y); p.x *= 1.0 - 0.1 * k; p.z = mix(p.z, p.z * 0.84, k); }      // 윗옷 밑단을 바지 속으로 넣는다
      vec4 n = vec4(aNor.xyz, 0.0); vec3 sp = vec3(0.0); vec3 sn = vec3(0.0);
      for (int k = 0; k < 4; k++) {
        float w = aW[k]; int i = int(aJ[k] + 0.5) * 3;
        sp += w * vec3(dot(uB[i], p), dot(uB[i + 1], p), dot(uB[i + 2], p));
        sn += w * vec3(dot(uB[i], n), dot(uB[i + 1], n), dot(uB[i + 2], n));
      }
      gl_Position = uVP * (uM * vec4(sp, 1.0));
      vNor = mat3(uM) * sn; vUV = aUV;
      vec3 q = vec3(abs(p.x), p.yz); vArm = vec3(q.x, dot(q - uWr, uFa), dot(q - uSh, uUa)); vHand = vec2(p.x, aNor.w);      // 팔을 따라 손목에서 얼마나 떨어졌는가 (속옷 소매 · 타격 장갑)
    }`;
  const FS2 = `
    #ifdef GL_FRAGMENT_PRECISION_HIGH
    precision highp float;
    #else
    precision mediump float;
    #endif
    uniform sampler2D uTex; uniform vec3 uTint; uniform vec3 uLight; uniform float uCut; uniform float uDither;
    uniform sampler2D uLbl; uniform float uText; uniform float uSkin; uniform vec4 uSlv; uniform vec4 uGlv;
    uniform sampler2D uPat; uniform float uHide; uniform vec3 uGl2;
    varying vec3 vNor; varying vec2 vUV; varying vec3 vArm; varying vec2 vHand;
    void main() {
      vec4 t = texture2D(uTex, vUV);
      if (t.a < uCut) discard;
      if (uSkin > 0.5 && vArm.z > -0.15 && vArm.z < 0.4 && vArm.x > 6.0) discard;      // 소매 속의 팔은 그리지 않는다 (천을 뚫고 나오지 않게)
      if (uSkin > 0.5 && uHide * vHand.x > 6.0 && vArm.y > 0.9) discard;      // 글러브 속의 손
      if (uDither < 0.999) { if (fract(dot(floor(gl_FragCoord.xy), vec2(0.7548777, 0.5698403))) >= uDither) discard; }
      float hl = dot(normalize(vNor), uLight) * 0.5 + 0.5;
      vec3 col = t.rgb * uTint;
      if (uText != 0.0) {      // 가슴 글자 · 등 이름과 번호 (uText 가 -1 이면 좌우를 뒤집어 그리는 선수라 글자를 다시 뒤집는다)
        bool fr = vUV.x < 0.39; vec2 q = fr ? (vUV * 1024.0 - vec2(56.0, 110.0)) / vec2(260.0, 160.0) : (vUV * 1024.0 - vec2(435.0, 90.0)) / vec2(220.0, 190.0);
        float in1 = step(0.0, q.x) * step(q.x, 1.0) * step(0.0, q.y) * step(q.y, 1.0);
        if (uText < 0.0) q.x = 1.0 - q.x;
        vec4 l = texture2D(uLbl, vec2(q.x, fr ? q.y * 0.5 : 0.5 + q.y * 0.5)) * in1;
        col = col * (1.0 - l.a) + l.rgb * (0.55 + 0.45 * smoothstep(0.1, 0.9, max(t.r, max(t.g, t.b))));
        if (vUV.x > 0.69 && vUV.y < 0.42) {      // 두 소매의 팀 마크와 후원사 마크
          bool up = vUV.y < 0.2441; vec2 s = (vUV * 1024.0 - (up ? vec2(832.0, 164.0) : vec2(834.0, 326.0))) / 98.0 + 0.5;
          float in2 = step(0.0, s.x) * step(s.x, 1.0) * step(0.0, s.y) * step(s.y, 1.0);
          if (uText < 0.0) s.x = 1.0 - s.x;
          vec4 e = texture2D(uPat, vec2(clamp(s.x, 0.01, 0.99) * 0.5 + (up ? 0.0 : 0.5), s.y)) * in2;
          col = col * (1.0 - e.a) + e.rgb * (0.6 + 0.4 * smoothstep(0.1, 0.9, max(t.r, max(t.g, t.b))));
        }
      }
      if (vArm.x > 8.0) {
        float cuff = 1.0 - 0.3 * smoothstep(0.0, 0.25, 0.3 - abs(vArm.y + 2.2));
        if (uSlv.a > 0.0) col = mix(col, uSlv.rgb * (0.8 + 0.2 * t.g) * cuff, 1.0 - smoothstep(-2.3, -2.1, vArm.y));
if (uGlv.a > 0.0) {      // 타격 장갑: 손등은 팀 색, 손바닥은 흰 가죽, 손목에는 여미는 띠
          float pm = smoothstep(0.05, 0.3, vHand.y), st = smoothstep(-1.45, -1.3, vArm.y) * (1.0 - smoothstep(0.35, 0.5, vArm.y));
          vec3 gc = mix(uGlv.rgb, vec3(0.9, 0.89, 0.86), pm); gc = mix(gc, uGl2, st); gc *= 1.0 - 0.4 * (1.0 - smoothstep(0.0, 0.16, abs(vArm.y - 0.45))) - 0.3 * (1.0 - smoothstep(0.0, 0.1, abs(vHand.y - 0.16)));
          col = mix(col, gc * (0.72 + 0.4 * t.g), smoothstep(-1.5, -1.3, vArm.y));
        }
      }
      gl_FragColor = vec4(col * (0.5 + 0.58 * hl * hl), 1.0);
    }`;

  /* ---------- 그리는 틀 하나 (캔버스 하나에 하나) ---------- */
  function create(canvas, o = {}) {
    let gl = null;
    try { gl = canvas.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: true, preserveDrawingBuffer: !!o.keep }) || canvas.getContext('experimental-webgl'); } catch (e) { gl = null; }
    if (!gl) return null;
    loadModels();
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    let prog;
    try {
      prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
      gl.bindAttribLocation(prog, 0, 'aPos'); gl.bindAttribLocation(prog, 1, 'aNor'); gl.bindAttribLocation(prog, 2, 'aCol');
      gl.linkProgram(prog); if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    } catch (e) { return null; }
    gl.useProgram(prog);
    const U = {}; ['uVP', 'uM', 'uN', 'uOut', 'uColor', 'uLight', 'uLit', 'uMode', 'uDither', 'uTex', 'uUV'].forEach((k) => { U[k] = gl.getUniformLocation(prog, k); });
    gl.enableVertexAttribArray(0); gl.enableVertexAttribArray(1); gl.enableVertexAttribArray(2);
    gl.uniform1i(U.uTex, 0);
    const mesh = (arr, dyn) => { const m = { buf: gl.createBuffer(), n: arr.length / 9 }; gl.bindBuffer(gl.ARRAY_BUFFER, m.buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), dyn ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW); bound = null; return m; };
    let bound = null, lost = false;
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; });
    const M = {
      sphere: mesh(sphereMesh(16, 10)), lo: mesh(sphereMesh(10, 6)), dome: mesh(sphereMesh(18, 6, 0, 1.62)), helm: mesh(sphereMesh(18, 8, 0, 2.0)), rbox: mesh(rboxMesh(16, 8, 0.55)),
      cyl: mesh(latheMesh([[0, 1], [1, 1]], 10)), quad: mesh(quadMesh()), cube: mesh(cubeMesh()), taper: mesh(latheMesh([[0, 1], [0.3, 0.97], [1, 0.68]], 12)), calf: mesh(latheMesh([[0, 0.88], [0.22, 1], [0.55, 0.82], [1, 0.55]], 12)),
      torso: mesh(latheMesh([[0, 0.8], [0.12, 0.83], [0.36, 0.76], [0.6, 0.9], [0.8, 1], [0.92, 0.9], [0.985, 0.6], [1.03, 0.22]], 18)), disc: mesh(discMesh(20)),
bat: mesh(latheMesh([[-0.15, 0.01], [-0.15, 1.9], [-0.143, 2.15], [-0.132, 2.15], [-0.118, 1.5], [-0.1, 1.15], [0.2, 1.22], [0.36, 1.6], [0.5, 2.3], [0.64, 2.95], [0.76, 3.12], [0.94, 3.12], [0.98, 2.75], [0.995, 1.8], [1, 0.01]], 20)),
      mound: mesh(latheMesh([[1, 0.01], [0.92, 0.42], [0.6, 0.8], [0, 1]], 24)),
    };
    const mM = new Float32Array(16), mN = new Float32Array(9), vp = new Float32Array(16);
    mM[15] = 1;
    const st = { mode: -1, lit: -1, out: -1, dither: -1 };
    const set1 = (k, u, v) => { if (st[k] !== v) { st[k] = v; gl.uniform1f(u, v); } };
    // X, Y, Z: 모양의 세 축(길이 포함), P: 자리 — 모두 세계 좌표
    function draw(m, col, X, Y, Z, P, f) {
      if (bound !== m) {
        bound = m; gl.bindBuffer(gl.ARRAY_BUFFER, m.buf);
        gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 36, 0); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 36, 12); gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 36, 24);
      }
      mM[0] = X[0]; mM[1] = X[1]; mM[2] = X[2]; mM[4] = Y[0]; mM[5] = Y[1]; mM[6] = Y[2]; mM[8] = Z[0]; mM[9] = Z[1]; mM[10] = Z[2]; mM[12] = P[0]; mM[13] = P[1]; mM[14] = P[2];
      const lx = dot(X, X) || 1, ly = dot(Y, Y) || 1, lz = dot(Z, Z) || 1;
      mN[0] = X[0] / lx; mN[1] = X[1] / lx; mN[2] = X[2] / lx; mN[3] = Y[0] / ly; mN[4] = Y[1] / ly; mN[5] = Y[2] / ly; mN[6] = Z[0] / lz; mN[7] = Z[1] / lz; mN[8] = Z[2] / lz;
      gl.uniformMatrix4fv(U.uM, false, mM); gl.uniformMatrix3fv(U.uN, false, mN);
      gl.uniform4f(U.uColor, col[0], col[1], col[2], f && f.alpha != null ? f.alpha : 1);
      set1('mode', U.uMode, f && f.mode ? f.mode : 0);
      set1('lit', U.uLit, f && f.unlit ? 0 : 1);
      set1('out', U.uOut, f && f.out ? f.out : 0);
      if (f && f.tex) { gl.bindTexture(gl.TEXTURE_2D, f.tex); const u = f.uv; if (u) gl.uniform4f(U.uUV, u[0], u[1], u[2], u[3]); else gl.uniform4f(U.uUV, 1, 1, 0, 0); }
      gl.drawArrays(gl.TRIANGLES, 0, m.n);
    }
    /* 뼈대로 움직이는 사람 모델 */
    let prog2 = null, U2 = null;
    try {
      prog2 = gl.createProgram(); gl.attachShader(prog2, sh(gl.VERTEX_SHADER, VS2)); gl.attachShader(prog2, sh(gl.FRAGMENT_SHADER, FS2));
      ['aPos', 'aNor', 'aUV', 'aJ', 'aW'].forEach((k, i) => gl.bindAttribLocation(prog2, i, k));
      gl.linkProgram(prog2); if (!gl.getProgramParameter(prog2, gl.LINK_STATUS)) throw new Error('link');
      U2 = {}; ['uVP', 'uM', 'uB', 'uCen', 'uExt', 'uTex', 'uTint', 'uLight', 'uCut', 'uDither', 'uLbl', 'uText', 'uSlv', 'uGlv', 'uWr', 'uFa', 'uTuck', 'uSh', 'uUa', 'uSkin', 'uPat', 'uHide', 'uGl2'].forEach((k) => { U2[k] = gl.getUniformLocation(prog2, k); });
    } catch (e) { prog2 = null; }
    const imgTexes = new Map();
    const imgTex = (im) => {
      let t = imgTexes.get(im);
      if (!t) {
        t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im);
        gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        imgTexes.set(im, t);
      }
      return t;
    };
    const BM = new Float32Array(66 * 4), mM2 = new Float32Array(16); mM2[15] = 1;
    // F: 그림 좌표 → 세계 좌표, c: { skin, brow, shirt, pants, shoe } 색(0~1), dith: 비치는 정도
    function drawModel(m, F, c, dith, grip) {
      let g = m.gpu.get(gl);
      if (!g) {
        g = {}; [['pos', m.pos], ['nor', m.nor], ['uv', m.uv], ['jt', m.jt], ['wt', m.wt]].concat(m.posG ? [['posG', m.posG], ['norG', m.norG]] : []).concat(m.posH ? [['posH', m.posH], ['norH', m.norH]] : []).forEach(([k, a]) => { g[k] = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, g[k]); gl.bufferData(gl.ARRAY_BUFFER, a, gl.STATIC_DRAW); });
        g.idx = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, g.idx); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.idx, gl.STATIC_DRAW);
        m.gpu.set(gl, g);
      }
      gl.useProgram(prog2); gl.enableVertexAttribArray(3); gl.enableVertexAttribArray(4);
      gl.bindBuffer(gl.ARRAY_BUFFER, grip === 1 && g.posG ? g.posG : grip === 2 && g.posH ? g.posH : g.pos); gl.vertexAttribPointer(0, 3, gl.SHORT, true, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, grip === 1 && g.norG ? g.norG : grip === 2 && g.norH ? g.norH : g.nor); gl.vertexAttribPointer(1, 4, gl.BYTE, true, 4, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, g.uv); gl.vertexAttribPointer(2, 2, gl.UNSIGNED_SHORT, true, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, g.jt); gl.vertexAttribPointer(3, 4, gl.UNSIGNED_BYTE, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, g.wt); gl.vertexAttribPointer(4, 4, gl.UNSIGNED_BYTE, true, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, g.idx);
      mM2[0] = F.X[0]; mM2[1] = F.X[1]; mM2[2] = F.X[2]; mM2[4] = F.Y[0]; mM2[5] = F.Y[1]; mM2[6] = F.Y[2]; mM2[8] = F.Z[0]; mM2[9] = F.Z[1]; mM2[10] = F.Z[2]; mM2[12] = F.O[0]; mM2[13] = F.O[1]; mM2[14] = F.O[2];
      gl.uniformMatrix4fv(U2.uVP, false, vp); gl.uniformMatrix4fv(U2.uM, false, mM2); gl.uniform4fv(U2.uB, BM);
      gl.uniform3f(U2.uCen, m.cen[0], m.cen[1], m.cen[2]); gl.uniform3f(U2.uExt, m.ext[0], m.ext[1], m.ext[2]);
      gl.uniform3f(U2.uLight, cam.light[0], cam.light[1], cam.light[2]); gl.uniform1f(U2.uDither, dith); gl.uniform1i(U2.uTex, 0);
      const Jw = m.J[m.bi.hand_l], fa = norm(sub(Jw, m.J[m.bi.lowerarm_l])), W1 = [1, 1, 1], uni = c.uni;
      gl.uniform3f(U2.uWr, Jw[0], Jw[1], Jw[2]); gl.uniform3f(U2.uFa, fa[0], fa[1], fa[2]);
      const Js = m.J[m.bi.upperarm_l], ua = sub(m.J[m.bi.lowerarm_l], Js), ul = dot(ua, ua); gl.uniform3f(U2.uSh, Js[0], Js[1], Js[2]); gl.uniform3f(U2.uUa, ua[0] / ul, ua[1] / ul, ua[2] / ul);
      gl.uniform1i(U2.uLbl, 1); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, c.label);
      gl.uniform1i(U2.uPat, 2); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, c.patch); gl.activeTexture(gl.TEXTURE0); gl.uniform1f(U2.uHide, c.hide || 0); const g2 = c.glv2 || [1, 1, 1]; gl.uniform3f(U2.uGl2, g2[0], g2[1], g2[2]);
      [['skin', m.skin, c.skin, 0], ['eye', 'eye', [1, 1, 1], 0], ['brow', 'brow', c.brow, 0.3], ['shirt', null, W1, 0], ['pants', null, W1, 0], ['shoe', 'shoe', c.shoe, 0]].forEach(([pn, tn, col, cut]) => {
        const q = m.part[pn]; if (!q) return;
        gl.bindTexture(gl.TEXTURE_2D, tn ? imgTex(modelImg[tn]) : uni);
        gl.uniform1f(U2.uText, pn === 'shirt' ? c.text : 0); gl.uniform1f(U2.uTuck, pn === 'shirt' ? 1 : 0);
        const sk = pn === 'skin'; gl.uniform1f(U2.uSkin, sk ? 1 : 0); gl.uniform4f(U2.uSlv, c.slv ? c.slv[0] : 0, c.slv ? c.slv[1] : 0, c.slv ? c.slv[2] : 0, sk && c.slv ? 1 : 0); gl.uniform4f(U2.uGlv, c.glv ? c.glv[0] : 0, c.glv ? c.glv[1] : 0, c.glv ? c.glv[2] : 0, sk && c.glv ? 1 : 0);
        gl.uniform3f(U2.uTint, col[0], col[1], col[2]); gl.uniform1f(U2.uCut, cut);
        gl.drawElements(gl.TRIANGLES, q.count, gl.UNSIGNED_SHORT, q.first * 2);
      });
      gl.disableVertexAttribArray(3); gl.disableVertexAttribArray(4); gl.useProgram(prog); bound = null;
    }
    const IX = [1, 0, 0], IY = [0, 1, 0], IZ = [0, 0, 1], O = [0, 0, 0];
    const world = (m, f) => draw(m, [1, 1, 1], IX, IY, IZ, O, f);

    /* 그림(텍스처) */
    const texes = {};
    function texFrom(cv, old) {
      const t = old || gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    }
    function tex(key, w, h, paint) {
      if (texes[key]) return texes[key];
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
      paint(cv.getContext('2d'), w, h);
      return (texes[key] = texFrom(cv));
    }
    const textTex = (str, col) => tex('t|' + str + '|' + col, 64, 64, (x) => {
      x.fillStyle = col; x.font = '900 44px "Arial Black", Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
      const w = x.measureText(str).width; x.translate(32, 34); if (w > 58) x.scale(58 / w, 1); x.fillText(str, 0, 0);
    });
    // 사람 얼굴: 눈 · 눈썹 · 코 그늘 · 입 (머리 공의 앞면에 입힌다)
    const faceTex = (L) => tex('rf|' + [L.eyes, L.brow, L.mouth, L.extra, L.hc].join(), 128, 128, (x) => {
      x.scale(128 / 56, 128 / 51); x.translate(28, 27.3); x.lineJoin = 'round'; x.lineCap = 'round';
      const br = ((L.brow || 0) % 3 - 1) * 1.1, m = (L.mouth || 0) % 3, ey = 1.7 + ((L.eyes || 0) % 3) * 0.2;
      [-1, 1].forEach((s) => {
        x.fillStyle = 'rgba(70,35,25,.16)'; x.beginPath(); x.ellipse(s * 10.5, 2.4, 7.2, 4.4, 0, 0, 7); x.fill();
        x.fillStyle = '#f3efe9'; x.beginPath(); x.ellipse(s * 10.5, 3.2, 4.7, ey, 0, 0, 7); x.fill();
        x.fillStyle = '#3b2415'; x.beginPath(); x.arc(s * 10.5, 3.2, ey, 0, 7); x.fill();
        x.fillStyle = '#0b0705'; x.beginPath(); x.arc(s * 10.5, 3.2, 0.9, 0, 7); x.fill();
        x.fillStyle = 'rgba(255,255,255,.8)'; x.beginPath(); x.arc(s * 10.5 - 0.7, 2.6, 0.45, 0, 7); x.fill();
        x.strokeStyle = '#1a110d'; x.lineWidth = 1.15; x.beginPath(); x.moveTo(s * 5.5, 3.5); x.quadraticCurveTo(s * 10.5, 0.1, s * 15.7, 3.1); x.stroke();
        x.strokeStyle = 'rgba(26,17,13,.85)'; x.lineWidth = 2.2; x.beginPath(); x.moveTo(s * 5, -2.4 + br); x.quadraticCurveTo(s * 10.5, -4.6, s * 16.6, -2.6 - br); x.stroke();
        x.strokeStyle = 'rgba(70,35,25,.28)'; x.lineWidth = 1; x.beginPath(); x.moveTo(s * 2.2, 5); x.lineTo(s * 2.9, 9.4); x.stroke();
      });
      x.strokeStyle = 'rgba(70,35,25,.4)'; x.lineWidth = 1.1; x.beginPath(); x.moveTo(-3.6, 11); x.quadraticCurveTo(0, 13, 3.6, 11); x.stroke();
      x.strokeStyle = '#8a3f3a'; x.lineWidth = 1.6; x.beginPath(); x.moveTo(-6.2, 16.6); x.quadraticCurveTo(0, 16.6 + (m === 1 ? 2.4 : m === 2 ? -0.5 : 0.9), 6.2, 16.6); x.stroke();
      x.strokeStyle = 'rgba(70,35,25,.22)'; x.lineWidth = 1; x.beginPath(); x.moveTo(-3.4, 19.8); x.quadraticCurveTo(0, 20.8, 3.4, 19.8); x.stroke();
    });

    // 유니폼 천 (팀마다 한 장)과 글자 (선수마다 한 장). 그리는 법은 uniform.js
    const mipTex = (cv, pre) => {
      const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, !!pre); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    };
    const unis = {}, pats = {}, labels = new Map();
    const patTex = (T) => { const k = T.id + Uniform.fontReady(); return pats[k] || (pats[k] = mipTex(Uniform.patches(T), true)); };
    const badgeTex = (T, k) => { const id = 'b' + k + T.id + Uniform.fontReady(); return pats[id] || (pats[id] = mipTex(k === 'b' ? Uniform.badge(T) : Uniform.adCard(T, k))); };      // 모자 · 헬멧의 그림
    const gearM = (k) => (gear[k] ? M[k] || (M[k] = mesh(gear[k])) : null);      // 글러브 · 끈 · 실밥
    const uniTex = (T) => unis[T.id] || (unis[T.id] = mipTex(Uniform.cloth(T, modelImg.suit)));
    function labelTex(T, num, name) {
      const key = T.id + '|' + num + '|' + (name || '') + '|' + Uniform.fontReady(); let t = labels.get(key);
      if (t) { labels.delete(key); labels.set(key, t); return t; }
      if (labels.size >= 40) { const k0 = labels.keys().next().value; gl.deleteTexture(labels.get(k0)); labels.delete(k0); }      // 오래 안 쓴 것부터 버린다
      t = mipTex(Uniform.label(T, num, name), true); labels.set(key, t); return t;
    }

    /* 카메라 */
    const cam = { right: [1, 0, 0], up: [0, 0, 1], back: [0, -1, 0], light: [0, 0, 1], W: 1, H: 1 };
    function begin(w, h, vx, vy, vw, vh, night) {
      cam.W = w; cam.H = h;
      gl.viewport(vx, vy, vw, vh); gl.enable(gl.SCISSOR_TEST); gl.scissor(vx, vy, vw, vh);
      if (night) gl.clearColor(0.075, 0.095, 0.17, 1); else gl.clearColor(0, 0, 0, 0); gl.clearDepth(1);      // night: 하늘 그림이 없는 쪽(홈 뒤)까지 보이는 다시보기
       gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
      gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      st.mode = st.lit = st.out = st.dither = -1; set1('dither', U.uDither, 1); bound = null;
    }
    const setLight = () => { const l = norm(add(add(mul(cam.right, -0.38), mul(cam.up, 0.72)), mul(cam.back, 0.58))); cam.light = l; gl.uniform3f(U.uLight, l[0], l[1], l[2]); };
    // field.js 의 카메라와 똑같은 투영 (c: { D, H, tilt, f, cx, cy })
    let fcam = null;
    function setFieldCam(c, near, far) {
      fcam = c;
      const s = Math.sin(c.tilt), k = Math.cos(c.tilt), W = cam.W, H = cam.H;
      const cw = Math.cos(c.yaw || 0), sw = Math.sin(c.yaw || 0), ex = c.X || 0, fw = c.D * cw - ex * sw;      // yaw: 카메라가 옆으로 돌아간 각도 (다시보기에서만 쓴다)
      const r0 = [cw, -sw, 0, -ex * cw - c.D * sw], r1 = [s * sw, s * cw, k, fw * s - c.H * k], rd = [k * sw, k * cw, -s, fw * k + c.H * s];
      const sx = 2 * c.f / W, ox = 2 * c.cx / W - 1, sy = 2 * c.f / H, oy = 1 - 2 * c.cy / H, A = (far + near) / (far - near), B = -2 * far * near / (far - near);
      const rows = [r0.map((v, i) => sx * v + ox * rd[i]), r1.map((v, i) => sy * v + oy * rd[i]), rd.map((v, i) => A * v + (i === 3 ? B : 0)), rd];
      for (let r = 0; r < 4; r++) for (let q = 0; q < 4; q++) vp[q * 4 + r] = rows[r][q];
      gl.uniformMatrix4fv(U.uVP, false, vp);
      cam.right = [cw, -sw, 0]; cam.up = [s * sw, s * cw, k]; cam.back = [-k * sw, -k * cw, s]; setLight();
    }
    // 평행 투영: 그림 좌표(x 오른쪽, y 위, z 보는 쪽)의 한 칸이 sc 픽셀, 원점이 화면의 (ox, oy)
    function setOrtho(ox, oy, sc) {
      const W = cam.W, H = cam.H;
      const rows = [[2 * sc / W, 0, 0, 2 * ox / W - 1], [0, 2 * sc / H, 0, 1 - 2 * oy / H], [0, 0, -1 / 400, 0], [0, 0, 0, 1]];
      for (let r = 0; r < 4; r++) for (let q = 0; q < 4; q++) vp[q * 4 + r] = rows[r][q];
      gl.uniformMatrix4fv(U.uVP, false, vp);
      cam.right = [1, 0, 0]; cam.up = [0, 1, 0]; cam.back = [0, 0, 1]; setLight();
    }

    /* ---------- 선수 ----------
       F: 그림 좌표 → 세계 좌표 { X, Y, Z (축, 크기 포함), O (발 가운데) }.  o: art.js 의 figure/chibi 와 같은 값 */
    function figure(F, o) {
      const parts = [], decals = [];
      const w = (v) => [F.X[0] * v[0] + F.Y[0] * v[1] + F.Z[0] * v[2], F.X[1] * v[0] + F.Y[1] * v[1] + F.Z[1] * v[2], F.X[2] * v[0] + F.Y[2] * v[1] + F.Z[2] * v[2]];
      const p = (v) => add(w(v), F.O);
      const ell = (c, ax, ay, az, col, m, f) => parts.push([m || M.sphere, rgb(col), w(ax), w(ay), w(az), p(c), f]);
      const sph = (c, r, col, m) => ell(c, [r, 0, 0], [0, r, 0], [0, 0, r], col, m || M.lo);
      const limb = (a, b, r, col, r2) => {
        const d = sub(b, a), l = len(d); if (l < 0.01) return;
        const z = mul(d, 1 / l), h = Math.abs(z[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], x = norm(cross(h, z)), y = cross(z, x);
        parts.push([M.cyl, rgb(col), w(mul(x, r)), w(mul(y, r2 || r)), w(d), p(a)]);
      };
      const decal = (c, ax, ay, t, col) => decals.push([M.quad, col || [1, 1, 1], w(ax), w(ay), w(norm(cross(ax, ay))), p(c), { mode: 2, tex: t, unlit: true }]);
      const L = o.look, T = o.team, SK = Art.SKIN[L.skin], HR = Art.HAIR[L.hc], UF = Uniform.of(T), jersey = UF.body, trim = UF.cap, brim = UF.brim, mirS = o.mir ? -1 : 1;

      // 머리: c 중심, HS 크기, th 고개 돌림(라디안, + 오른쪽), tilt 기울기
      const head = (c, HS, th, tilt, kind, bare) => {
        const a = -(tilt || 0), ca = Math.cos(a), sa = Math.sin(a), rot = (v) => [v[0] * ca - v[1] * sa, v[0] * sa + v[1] * ca, v[2]];
        const HX = mul(rot([Math.cos(th), 0, -Math.sin(th)]), HS * 0.76), HY = mul(rot([0, 1, 0]), HS), HZ = mul(rot([Math.sin(th), 0, Math.cos(th)]), HS * 0.92);
        const hp = (x, y, z) => [c[0] + HX[0] * x + HY[0] * y + HZ[0] * z, c[1] + HX[1] * x + HY[1] * y + HZ[1] * z, c[2] + HX[2] * x + HY[2] * y + HZ[2] * z];
        const he = (x, y, z, rx, ry, rz, col, m, f) => ell(hp(x, y, z), mul(HX, rx), mul(HY, ry), mul(HZ, rz), col, m, f);
        const helmet = kind === 'helmet', bald = L.hair === 5, hair = bald ? mixc(HR, SK, 0.55) : bare ? mixc(HR, '#17110e', 0.55) : HR;
        if (!bare) {
          he(0, 0, 0, 28, 25.5, 26, SK, M.sphere, { mode: 1, tex: faceTex(L) });
          he(-27.6, -4, 0, 3.2, 5.6, 3.4, SK, M.lo); he(27.6, -4, 0, 3.2, 5.6, 3.4, SK, M.lo);
          he(0, -7.5, 24.6, 3.6, 5.6, 4.6, SK, M.lo); he(0, -19, 8, 15, 8.5, 15, SK, M.lo);      // 코 · 턱
        }
        // 머리카락
        if (!(bare && bald)) { const in1 = helmet || bare; he(0, in1 ? 1.5 : 5.5, in1 ? -2.5 : -4.5, in1 ? 26.4 : bald ? 28.3 : 29, in1 ? 21.5 : 23.5, in1 ? 24.4 : 25.6, hair); }      // 모자 속의 머리카락은 모자보다 작게
        if (!bald) {
          if (!bare) [-1, 1].forEach((s) => {
            if (L.hair === 4) he(s * 26, -7, 5, 4.2, 15, 6.5, hair, M.lo); else he(s * 25.6, 0.5, 8, 3.6, 9, 6, hair, M.lo);
            if (L.hair === 1) { he(s * 31, 3, -4, 7, 3.6, 4, hair, M.lo); he(s * 30, -5, -7, 6.5, 3.4, 4, hair, M.lo); }
          });
          if (L.hair === 4) { if (bare) he(0, -13, -14, 23, 19, 11, hair); else he(0, -15, -9, 31, 24, 15, hair); }
          if (L.hair === 3) { he(30, 4, -14, 11, 10, 9, hair, M.lo); he(37, -9, -15, 7.5, 15, 7, hair, M.lo); }
          if (L.hair === 1 && !bare) { he(0, 2, -27, 8, 5, 5, hair, M.lo); he(-12, -6, -25, 7, 4, 5, hair, M.lo); he(12, -6, -25, 7, 4, 5, hair, M.lo); }
          if (L.hair === 2 && !bare) he(0, 0.5, 23.2, 23, 5.2, 4.2, hair, M.lo);
        }
        // 모자·헬멧
        // 앞은 이마까지, 뒤는 더 깊이 덮도록 살짝 앞으로 기울인다
        const rw = helmet ? 30.2 : 29.4, tk = helmet ? -0.45 : -0.2, ck = Math.cos(tk), sk = Math.sin(tk), cy0 = helmet ? 4.2 : 0.4;
        const DY = add(mul(HY, ck), mul(HZ, sk)), DZ = add(mul(HY, -sk), mul(HZ, ck));
        const dp = (x, y, z) => add(hp(0, cy0, 0), add(mul(HX, x), add(mul(DY, y), mul(DZ, z))));
        ell(dp(0, 0, -0.6), mul(HX, rw), mul(DY, helmet ? 29.6 : 27.2), mul(DZ, rw), trim, helmet ? M.helm : M.dome);
        if (helmet) { ell(dp(0, -11.4, 25.5), mul(HX, 21), mul(DY, 1.9), mul(DZ, 9), trim); [-1, 1].forEach((q) => he(q * 27.8, -4, -1, 7.4, 12.4, 11, trim)); }
        else { ell(dp(0, 0.6, 27.5), mul(HX, 24.5), mul(DY, 2), mul(DZ, 15), brim); ell(dp(0, 27.4, -0.6), mul(HX, 2.3), mul(DY, 1.5), mul(DZ, 2.3), brim, M.lo); }
        const la = 0.6;
        decal(dp(0, 27.6 * Math.sin(la), (rw + 0.6) * Math.cos(la) - 0.6), mul(HX, 9.4 * mirS), add(mul(DY, 9.4 * Math.cos(la)), mul(DZ, -9.4 * Math.sin(la))), badgeTex(T, 'b'));
        if (helmet) [-1, 1].forEach((q) => decal(dp(q * (rw + 0.5) * 0.93, 9.5, -4), mul(DZ, -10.5 * q * mirS), add(mul(DY, 5.25 * 0.95), mul(HX, -5.25 * 0.3 * q)), badgeTex(T, q * mirS > 0 ? 0 : 1)));      // 헬멧 옆의 후원사
      };
      const mitt = (h, flip) => { ell(add(h, [0, 1.2, 1]), [4.6, 0, 0], [0, 5.8, 0], [0, 0, 3.4], '#a8632b', M.lo); ell(add(h, [flip ? -1.2 : 1.2, 3, 3.2]), [0.6, 0, 0], [0, 3, 0], [0, 0, 0.6], '#6e3d16', M.lo); };
      const ballAt = (h) => sph(add(h, [0, 0.6, 2.4]), 2.1, '#ffffff');

      const mdl = modelsOK && prog2 ? models[o.model != null ? o.model % models.length : ((L.skin || 0) * 7 + (L.hair || 0) * 3 + (L.eyes || 0) * 5 + (L.brow || 0) + (L.mouth || 0) * 2 + (o.num || 0)) % models.length] : null;
      if (mdl) {
        const fig = !!o.fig, P = fig ? o.pose : Object.assign({ hL: [-21, -22], hR: [21, -22], fL: [-9, 0], fR: [9, 0], dy: 0, lean: 0 }, o.pose || {});
        const ik3 = (a, b, l1, l2, hint) => {
          let d = sub(b, a), Ld = len(d) || 0.001; const dir = mul(d, 1 / Ld); Ld = Math.max(Math.abs(l1 - l2) + 0.01, Math.min(Ld, (l1 + l2) * 0.995));
          const x = (l1 * l1 - l2 * l2 + Ld * Ld) / (2 * Ld), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
          let pp = sub(hint, mul(dir, dot(hint, dir))); if (len(pp) < 0.001) pp = [0, 0, 1]; pp = norm(pp);
          return { j: add(a, add(mul(dir, x), mul(pp, h))), e: add(a, mul(dir, Ld)) };
        };
        // a 를 b 로 보내는 가장 작은 회전
        const swing = (a, b) => {
          const k0 = cross(a, b), sn = len(k0), c = dot(a, b);
          if (sn < 1e-5) { if (c > 0) return (v) => v; const q = norm(cross(a, Math.abs(a[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])); return (v) => sub(mul(q, 2 * dot(q, v)), v); }
          const k = mul(k0, 1 / sn);
          return (v) => add(add(mul(v, c), mul(cross(k, v), sn)), mul(k, dot(k, v) * (1 - c)));
        };
        const comp = (sw, R) => [sw(R[0]), sw(R[1]), sw(R[2])];
        const ap = (R, v) => [R[0][0] * v[0] + R[1][0] * v[1] + R[2][0] * v[2], R[0][1] * v[0] + R[1][1] * v[1] + R[2][1] * v[2], R[0][2] * v[0] + R[1][2] * v[1] + R[2][2] * v[2]];
        const bi = mdl.bi, Jr = mdl.J, Jn = (nm) => Jr[bi[nm]];
        const setB = (nm, R, pos) => { const i0 = bi[nm] * 12, t = sub(pos, ap(R, Jn(nm))); for (let r = 0; r < 3; r++) { BM[i0 + r * 4] = R[0][r]; BM[i0 + r * 4 + 1] = R[1][r]; BM[i0 + r * 4 + 2] = R[2][r]; BM[i0 + r * 4 + 3] = t[r]; } };
        const clip = P.clip && (fig || o.yaw != null) ? clips[P.clip[0]] : null, cyw = Math.cos(o.yaw || 0), syw = Math.sin(o.yaw || 0);
        const hand = {}, hand0 = {}, arm = {};
        let S3, UP, W3, Bf, Hc, hipRest = mixv(Jn('thigh_l'), Jn('thigh_r'), 0.5), hpos, Rh, yh = 0, sb = 0, dy = 0;
        if (clip) {
          // 실제 사람 동작: 프레임 사이를 이어 뼈마다 회전을 얻고, 엉덩이에서부터 차례로 자리를 정한다
          if (!mdl.S) mdl.S = {};
          let Sm = mdl.S[P.clip[0]];
          if (!Sm) {
            Sm = mdl.S[P.clip[0]] = {};
            clip.bones.forEach((nm, bidx) => {
              const src = LIMB[nm] ? nm : (nm === 'hand_l' ? 'lowerarm_l' : nm === 'hand_r' ? 'lowerarm_r' : null);
              if (!src) { Sm[nm] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]]; return; }
              const sw = swing(norm(sub(Jn(LIMB[src]), Jn(src))), norm(clip.rest[clip.bones.indexOf(src)]));
              Sm[nm] = [sw([1, 0, 0]), sw([0, 1, 0]), sw([0, 0, 1])];
            });
          }
          const tf = Math.max(0, Math.min(clip.n - 1.001, clipTime(clip, P.clip[0], P.clip[1], P.clip[2]) * clip.fps)), f0 = Math.floor(tf), fr = tf - f0, nb = clip.bones.length, q = clip.q;
          const Rb = {}, Pb = {};
          const qrot = (x, y, z, w0, v) => { const tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]); return [v[0] + w0 * tx + (y * tz - z * ty), v[1] + w0 * ty + (z * tx - x * tz), v[2] + w0 * tz + (x * ty - y * tx)]; };
          clip.bones.forEach((nm, bidx) => {
            const a0 = (f0 * nb + bidx) * 4, a1 = ((f0 + 1) * nb + bidx) * 4;
            let x1 = q[a1], y1 = q[a1 + 1], z1 = q[a1 + 2], w1 = q[a1 + 3];
            if (q[a0] * x1 + q[a0 + 1] * y1 + q[a0 + 2] * z1 + q[a0 + 3] * w1 < 0) { x1 = -x1; y1 = -y1; z1 = -z1; w1 = -w1; }
            let x = q[a0] + (x1 - q[a0]) * fr, y = q[a0 + 1] + (y1 - q[a0 + 1]) * fr, z = q[a0 + 2] + (z1 - q[a0 + 2]) * fr, w0 = q[a0 + 3] + (w1 - q[a0 + 3]) * fr;
            const ln = Math.hypot(x, y, z, w0) || 1; x /= ln; y /= ln; z /= ln; w0 /= ln;
            const Sb = Sm[nm], ry = (v) => [v[0] * cyw + v[2] * syw, v[1], v[2] * cyw - v[0] * syw]; Rb[nm] = [ry(qrot(x, y, z, w0, Sb[0])), ry(qrot(x, y, z, w0, Sb[1])), ry(qrot(x, y, z, w0, Sb[2]))];
          });
          const pa = f0 * 3, pb = (f0 + 1) * 3, hh = hipRest[1];
          Hc = [(clip.p[pa] + (clip.p[pb] - clip.p[pa]) * fr) * hh, (clip.p[pa + 1] + (clip.p[pb + 1] - clip.p[pa + 1]) * fr) * hh, (clip.p[pa + 2] + (clip.p[pb + 2] - clip.p[pa + 2]) * fr) * hh];
          Pb.pelvis = add(Hc, ap(Rb.pelvis, sub(Jn('pelvis'), hipRest)));
          clip.bones.forEach((nm) => { if (nm !== 'pelvis') Pb[nm] = add(Pb[PARENT[nm]], ap(Rb[PARENT[nm]], sub(Jn(nm), Jn(PARENT[nm])))); });
          clip.bones.forEach((nm) => setB(nm, Rb[nm], Pb[nm]));
          const Rc = Rb.spine_03; S3 = Rc[0]; UP = Rc[1]; W3 = Rc[2]; Bf = Rc; hpos = Pb.head; Rh = Rb.head; sb = -S3[2];
          [['L', '_l'], ['R', '_r']].forEach(([k, sf]) => { hand[k] = add(Pb['hand' + sf], mul(norm(sub(Pb['hand' + sf], Pb['lowerarm' + sf])), 3.4)); hand0[k] = [P['h' + k][0], -P['h' + k][1]]; arm[k] = { S: Pb['upperarm' + sf], E: Pb['lowerarm' + sf], Ru: Rb['upperarm' + sf], Rl: Rb['lowerarm' + sf], Rh: Rb['hand' + sf], W: Pb['hand' + sf], sf }; });
          yh = Math.atan2(Rh[2][0], Rh[2][2]);
          // 등번호가 붙는 틀: 가슴 뼈의 자리와 방향
          Hc = sub(Pb.spine_03, ap(Rc, sub(Jn('spine_03'), hipRest)));
        } else {
        dy = fig ? 0 : P.dy; const lx = fig ? 0 : P.lean;
        const hip0 = fig ? [P.hip[0], -P.hip[1]] : [lx * 0.5, 17 - dy], ch0 = fig ? [P.chest[0], -P.chest[1]] : [lx, 36 - dy];
        let ux = ch0[0] - hip0[0], uy = ch0[1] - hip0[1]; const ul = Math.hypot(ux, uy) || 1; ux /= ul; uy /= ul;
        const bd = !fig && P.bend ? P.bend : 0;      // 앞으로 숙이기
        UP = [ux, uy, 0]; const N3 = [uy, -ux, 0], yb = fig ? (P.yb || 0) * Math.PI / 180 : 0, cb = Math.cos(yb); sb = Math.sin(yb);
        S3 = [N3[0] * cb, N3[1] * cb, -sb]; W3 = [N3[0] * sb, N3[1] * sb, cb]; if (bd) { const a = bd * 1.05; UP = [0, Math.cos(a), Math.sin(a)]; W3 = [0, -Math.sin(a), Math.cos(a)]; } Bf = [S3, UP, W3];
        yh = fig ? Math.max(-80, Math.min(80, P.yh || 0)) * Math.PI / 180 : 0;
        const hipH = hipRest[1];
        Hc = fig ? [hip0[0] * 1.15, hip0[1] / 30 * hipH * 0.955, 0] : [lx * 0.5, hipH * 0.955 - dy * 2.3, 0];
        const fk = (nm) => add(Hc, ap(Bf, sub(Jn(nm), hipRest)));
        ['pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'clavicle_l', 'clavicle_r'].forEach((nm) => setB(nm, Bf, fk(nm)));
        const ta = -(fig ? (P.tilt || 0) : 0), tca = Math.cos(ta), tsa = Math.sin(ta), trot = (v) => [v[0] * tca - v[1] * tsa, v[0] * tsa + v[1] * tca, v[2]];
        Rh = [trot([Math.cos(yh), 0, -Math.sin(yh)]), trot([0, 1, 0]), trot([Math.sin(yh), 0, Math.cos(yh)])]; hpos = fk('head');
        setB('head', Rh, hpos);
        const sides = fig ? [['L', 1], ['R', -1]] : [['L', -1], ['R', 1]];
        sides.forEach(([k, s]) => {
          const sf = s > 0 ? '_l' : '_r', hj = fk('thigh' + sf), rT = sub(Jn('calf' + sf), Jn('thigh' + sf)), rC = sub(Jn('foot' + sf), Jn('calf' + sf)), aH = Jn('foot' + sf)[1], f = P['f' + k];
          const an0 = fig ? [f[0] * 1.25, -f[1] * 1.53 + aH, S3[2] * s * 7.8] : [f[0] * 0.9, -f[1] * 2.4 + aH, 0.5];
          const kh = fig ? (P['k' + k] || [Math.abs(cb) < 0.94 ? (sb < 0 ? -1 : 1) : s, -0.2]) : null, side = Math.abs(cb) < 0.94;
          const hint = fig ? add(norm([kh[0] * (side ? 1 : 0.3), -kh[1], 0]), mul(W3, side ? 0.5 : 1.1)) : [s * 0.15, 0, 1];
          const r = ik3(hj, an0, len(rT), len(rC), hint);
          const Rt = comp(swing(norm(ap(Bf, rT)), norm(sub(r.j, hj))), Bf); setB('thigh' + sf, Rt, hj);
          const Rc = comp(swing(norm(ap(Rt, rC)), norm(sub(r.e, r.j))), Rt); setB('calf' + sf, Rc, r.j);
          const t = fig ? (P['t' + k] || 0) : 0, fw = fig ? norm([W3[0], 0, W3[2] || 0.001]) : norm([s * 0.22, 0, 1]), ct = Math.cos(t), stt = Math.sin(t) * (fw[0] >= 0 ? 1 : -1);
          const fx = [fw[0] * ct, -stt, fw[2] * ct], fy = [fw[0] * stt, ct, fw[2] * stt], Rf = [cross(fy, fx), fy, fx];
          setB('foot' + sf, Rf, r.e); setB('ball' + sf, Rf, add(r.e, ap(Rf, sub(Jn('ball' + sf), Jn('foot' + sf)))));
        });
        const HS0 = o.hs || 0.78, hu = 25.5 * HS0 - 1.5, hd0 = fig ? (P.hd ? [P.hd[0], -P.hd[1] + (hu - 18.39)] : [ch0[0] + ux * hu, ch0[1] + uy * hu]) : [lx, 68 - dy];
        const hz = {};
        sides.forEach(([k, s]) => {
          const h = [P['h' + k][0], -P['h' + k][1]]; hand0[k] = h;
          if (!fig) { hz[k] = 6; return; }
          const d = -s * sb, lay = P['a' + k] || (d > 0.25 ? 'f' : d < -0.25 ? 'b' : 'm');
          const near = 1 - sstep(20 * HS0, 20 * HS0 + 12, Math.hypot(h[0] - hd0[0], h[1] - hd0[1]));
          hz[k] = lay === 'f' ? 8 + 3.5 * near : lay === 'b' ? -(8 + 3.5 * near) : 7;
        });
        if (fig && (o.bat || P.hfL)) hz.L = hz.R - 1.2;
        sides.forEach(([k, s]) => {
          const sf = s > 0 ? '_l' : '_r', sj = fk('upperarm' + sf), rU = sub(Jn('lowerarm' + sf), Jn('upperarm' + sf)), rL = sub(Jn('hand' + sf), Jn('lowerarm' + sf)), h = hand0[k];
          const cs = fig ? [ch0[0] + N3[0] * s * 13 * cb - ux * 4.5, ch0[1] + N3[1] * s * 13 * cb - uy * 4.5] : [s * 14.5 + lx, 36 - dy], g = fig ? 0.92 : 1.45;
          let ox = (h[0] - cs[0]) * g, oy = (h[1] - cs[1]) * g; if (oy > 8) oy = 8 + (oy - 8) * 0.72;
          const eh = fig ? (P['e' + k] || [-sb * 0.6 + s * cb * 0.6, 1]) : null, hint = fig ? add([eh[0], -eh[1], 0], mul(W3, -0.35)) : [s * 0.5, -1, -0.5];
          const wait = !fig && o.glove, r = ik3(sj, wait ? mixv([s * (o.glove === k ? 9 : 8), sj[1] - 21, o.glove === k ? 16 : 15], [s * (o.glove === k ? 2 : 6), o.glove === k ? 12 : 13, sj[2] + 4], bd) : [sj[0] + ox, sj[1] + oy, hz[k]], len(rU), len(rL), wait ? [s * 0.8, -0.7, -0.3] : hint);      // 수비 준비: 두 손을 앞으로 내민다
          const Ru = comp(swing(norm(ap(Bf, rU)), norm(sub(r.j, sj))), Bf); setB('upperarm' + sf, Ru, sj);
          const Rl = comp(swing(norm(ap(Ru, rL)), norm(sub(r.e, r.j))), Ru); setB('lowerarm' + sf, Rl, r.j); setB('hand' + sf, Rl, r.e);
          hand[k] = add(r.e, mul(norm(sub(r.e, r.j)), 3.4)); arm[k] = { S: sj, E: r.j, Ru, Rl, Rh: Rl, W: r.e, sf };
        });
        }
        const SKc = rgb(SK), tint = [0, 1, 2].map((q) => Math.min(1.3, 1 + (SKc[q] / [0.9, 0.72, 0.62][q] - 1) * 0.6));
        if (o.bat) {
          const b = o.bat;
          let dir, bl;
          if (fig) { dir = norm(b.d3 ? b.d3 : [b.v[0], -b.v[1], 0]); bl = b.d3 || clip ? Art.BAT_LEN : Math.max(12, Math.hypot(b.v[0], b.v[1])); } else { dir = [Math.cos(b.ang), -Math.sin(b.ang), 0]; bl = (b.len || 62) * 0.8; }
          // 두 손으로 쥐기: 아래 손(왼손)과 위 손(오른손)을 방망이 손잡이에 나란히 붙이고, 손목 · 팔꿈치를 거기에 맞춘다
          const GAP = 2.05, TOP = GAP + (b.slide || 0) * 11, grip = mdl.grip;      // TOP: 번트 때 위 손이 올라간 자리
          let mid = mixv(hand.L, hand.R, 0.5);
          // 준비 자세: 두 손을 뒤쪽 어깨 앞으로 올린다 (휘두르기 시작하면 실제 동작의 자리로 돌아간다)
          if (clip && P.clip[0] === 'swing') { const k = 1 - sstep(0.02, 0.34, P.clip[1]), T0 = add(arm.R.S, add(mul(UP, READY_AT[0]), add(mul(W3, READY_AT[1]), mul(S3, READY_AT[2])))); mid = mixv(mid, T0, k * 0.85); }
          if (grip) {
            const perp = (v) => sub(v, mul(dir, dot(v, dir))), got = {};
            for (let it = 0; it < 4; it++) {
              let off1 = [0, 0, 0];
              ['L', 'R'].forEach((k) => {
                const sf = k === 'L' ? '_l' : '_r', A = arm[k], q = grip[k === 'L' ? 'l' : 'r'], jh = Jn('hand' + sf), C = add(mid, mul(dir, k === 'L' ? -GAP : TOP));
                const rc = sub(q.c, jh), g0 = norm(q.g), a0 = norm(sub(rc, mul(g0, dot(rc, g0)))), n0 = cross(g0, a0), E = got[k] ? got[k].E : A.E;
                let t = perp(norm(sub(C, E))); if (len(t) < 0.15) t = perp(norm(sub(C, A.S))); t = norm(t); const n1 = cross(dir, t);
                const col = (i) => add(add(mul(dir, g0[i]), mul(t, a0[i])), mul(n1, n0[i])), Rg = [col(0), col(1), col(2)], want = sub(C, ap(Rg, rc));
                const r = ik3(A.S, want, len(sub(Jn('lowerarm' + sf), Jn('upperarm' + sf))), len(sub(jh, Jn('lowerarm' + sf))), sub(A.E, A.S));
                got[k] = { E: r.j, W: r.e, Rg }; off1 = add(off1, mul(sub(r.e, want), 0.5));
              });
              if (len(off1) < 0.02) break; mid = add(mid, off1);
            }
            ['L', 'R'].forEach((k) => {
              const sf = k === 'L' ? '_l' : '_r', A = arm[k], q = got[k], rU = sub(Jn('lowerarm' + sf), Jn('upperarm' + sf)), rL = sub(Jn('hand' + sf), Jn('lowerarm' + sf)), f = norm(sub(q.W, q.E));
              const Ru = comp(swing(norm(ap(A.Ru, rU)), norm(sub(q.E, A.S))), A.Ru); let Rl = comp(swing(norm(ap(A.Rl, rL)), f), A.Rl);
              // 손목의 비틀림은 절반을 아래팔이 나눠 갖는다
              const q0 = norm(cross(rL, [0, 0, 1])), flat = (v) => norm(sub(v, mul(f, dot(v, f)))), v0 = flat(ap(Rl, q0)), v1 = flat(ap(q.Rg, q0)), an = Math.atan2(dot(cross(v0, v1), f), dot(v0, v1)) * 0.5, ca = Math.cos(an), sa = Math.sin(an);
              Rl = comp((v) => add(add(mul(v, ca), mul(cross(f, v), sa)), mul(f, dot(f, v) * (1 - ca))), Rl);
              setB('upperarm' + sf, Ru, A.S); setB('lowerarm' + sf, Rl, q.E); setB('hand' + sf, q.Rg, q.W);
            });
          }
          const at = add(mid, mul(dir, -GAP - 2.9 + 0.15 * bl * 0.94)), z = dir, hh = Math.abs(z[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], x = norm(cross(hh, z)), y = cross(z, x);
          parts.push([M.bat, rgb(b.col || '#e9c27d'), w(mul(x, 0.6)), w(mul(y, 0.6)), w(mul(z, bl * 0.94)), p(at)]);
          parts.push([M.cyl, rgb('#23242b'), w(mul(x, 0.79)), w(mul(y, 0.79)), w(mul(z, 11)), p(add(mid, mul(dir, -GAP - 1.9)))]);      // 손잡이 테이프
        }
        // 앞모습 자세는 L · R 이 화면 쪽 이름이라, 실제 동작을 쓸 때는 반대 손이다 (글러브 낀 손으로 던지지 않게)
        const GK = o.glove && clip && !fig ? (o.glove === 'R' ? 'L' : 'R') : o.glove;
        const BK = o.held === 'hand' ? (GK === 'L' ? 'R' : 'L') : o.ball, BR = Math.max(1.93, o.ballR || 0);
        // 투수의 세트 자세: 글러브를 가슴 앞에 세우고, 공 쥔 손을 그 안에 숨긴다. 두 손이 벌어지면 실제 동작을 그대로 따른다
        if (clip && P.clip[0] === 'pitch' && o.glove && o.ball && mdl.hold && mdl.palm && gearM('glove')) {
          const G = arm[o.glove], B = arm[o.ball], gs = G.sf[1], bs = B.sf[1], k = 1 - sstep(8, 17, len(sub(G.W, B.W))), cm = MK / 100 * 1.02;
          if (k > 0.001) {
            const inw = o.glove === 'L' ? -1 : 1, fy = norm(add(mul(UP, 0.9), add(mul(W3, 0.25), mul(S3, 0.35 * inw)))), q0 = norm(add(mul(W3, -0.85), mul(S3, 0.5 * inw))), fz = norm(sub(q0, mul(fy, dot(q0, fy)))), pg = mdl.palm[gs];
            // 손뼈의 틀(손가락 쪽 · 손바닥 쪽)을 원하는 방향으로 보낸다
            const toR = (pm, a, z) => { const x1 = cross(a, z), x0 = cross(pm.a, pm.p); return [0, 1, 2].map((i) => add(mul(a, pm.a[i]), add(mul(z, pm.p[i]), mul(x1, x0[i])))); };
            const mixR = (A, C, t) => { const a = norm(mixv(A[1], C[1], t)), b0 = mixv(A[2], C[2], t), b = norm(sub(b0, mul(a, dot(b0, a)))); return [cross(a, b), a, b]; };
            const Rw = toR(pg, fy, fz); G.Rg = mixR(G.Rh, Rw, k);
            const gx = ap(G.Rg, pg.x), gy = ap(G.Rg, pg.a), gz = ap(G.Rg, pg.p), pocket = add(G.W, add(mul(gx, 2.5 * cm), add(mul(gy, 10.5 * cm), mul(gz, 4.6 * cm))));
            const pb = mdl.palm[bs], Rb0 = toR(pb, norm(add(mul(gy, 0.75), mul(gz, -0.65))), norm(add(mul(gz, -0.75), mul(gy, -0.65)))); B.Rg = mixR(B.Rh, Rb0, k);
            const want = mixv(B.W, sub(pocket, ap(B.Rg, sub(mdl.hold[bs], Jn('hand' + B.sf)))), k), rU = sub(Jn('lowerarm' + B.sf), Jn('upperarm' + B.sf)), rL = sub(Jn('hand' + B.sf), Jn('lowerarm' + B.sf)), q = ik3(B.S, want, len(rU), len(rL), sub(B.E, B.S));
            const Ru = comp(swing(norm(ap(B.Ru, rU)), norm(sub(q.j, B.S))), B.Ru), Rl = comp(swing(norm(ap(B.Rl, rL)), norm(sub(q.e, q.j))), B.Rl);
            setB('upperarm' + B.sf, Ru, B.S); setB('lowerarm' + B.sf, Rl, q.j); setB('hand' + B.sf, B.Rg, q.e); B.W = q.e; B.Rh = B.Rg;
          }
        }
        if (!fig && !clip && GK && mdl.palm) {      // 수비 준비: 글러브를 타자 쪽으로 벌려 내민다
          const pg = mdl.palm[arm[GK].sf[1]], s0 = arm[GK].sf === '_l' ? 1 : -1, bb = P.bend || 0, a = norm(mixv([-0.25 * s0, -0.35, 0.8], [-0.1 * s0, -0.9, 0.35], bb)), z0 = mixv([0.1 * s0, 0.7, 0.55], [0, 0.35, 0.9], bb), z = norm(sub(z0, mul(a, dot(z0, a)))), x1 = cross(a, z), x0 = cross(pg.a, pg.p);
          arm[GK].Rg = [0, 1, 2].map((i) => add(mul(a, pg.a[i]), add(mul(z, pg.p[i]), mul(x1, x0[i]))));
        }
        const gk = GK && arm[GK], hide = gk && gearM('glove') && mdl.palm ? (gk.sf === '_l' ? 1 : -1) : 0;
        const long = UF.under && (((o.num || 0) * 7 + (L.skin || 0) * 3 + (L.hair || 0)) % 5) < 3;      // 속옷(언더셔츠)을 길게 입은 선수
        drawModel(mdl, F, { skin: tint, brow: mixc(HR, '#000000', 0.35), uni: uniTex(T), label: labelTex(T, o.num, o.name), patch: patTex(T), hide, glv2: rgb(UF.cap), text: mirS, slv: long ? rgb(UF.under) : null, glv: o.mitts ? rgb(UF.mitts) : null, shoe: rgb(UF.shoe) }, o.alpha == null ? 1 : o.alpha, o.bat ? 1 : BK && mdl.hold ? 2 : 0);
        if (o.fk && GK && mdl.hold && mdl.palm) {      // 글러브 포켓과 던지는 손의 자리: 날아가는 공의 양 끝을 여기에 맞춘다
          const G = arm[GK], H = arm[GK === 'L' ? 'R' : 'L'], pg = mdl.palm[G.sf[1]], R = G.Rg || G.Rh, cm = MK / 100, c = add(G.W, add(mul(ap(R, pg.x), 2 * cm), add(mul(ap(R, pg.a), 11.5 * cm), mul(ap(R, pg.p), 1.2 * cm + BR * 0.9))));
          o.pts = { glove: p(c), hand: p(add(H.W, ap(H.Rh, sub(mdl.hold[H.sf[1]], Jn('hand' + H.sf))))) };
          if (o.held === 'glove') { parts.push([M.sphere, rgb('#f7f5ef'), w([BR, 0, 0]), w([0, BR, 0]), w([0, 0, BR]), p(c)]); if (gearM('seam')) parts.push([gearM('seam'), rgb('#c8202c'), w([BR, 0, 0]), w([0, BR, 0]), w([0, 0, BR]), p(c)]); }
        }
        ['L', 'R'].forEach((k) => {
          const hk = hand[k], A = arm[k], sd = A.sf[1], gm = gearM('glove'), pm = mdl.palm && mdl.palm[sd];
          if (GK === k) {
            if (gm && pm) {
              // 글러브: 손목을 원점으로, 손가락 쪽 · 손바닥 쪽을 손뼈의 방향에 맞춘다
              const S = MK / 100 * 1.02, R = A.Rg || A.Rh, gx = mul(ap(R, pm.x), -S), gy = mul(ap(R, pm.a), S), gz = mul(ap(R, pm.p), S), at = p(add(A.W, mul(gy, 0.6))), c = LEATHER[((o.num || 0) * 5 + (L.skin || 0) + (L.hair || 0)) % LEATHER.length];
              parts.push([gm, rgb(c[0]), w(gx), w(gy), w(gz), at, GLV]); parts.push([gearM('lace'), rgb(c[1]), w(gx), w(gy), w(gz), at]);
            } else mitt(hk, fig ? sb <= 0 : k === 'L');
          }
          if (BK === k) {
            if (mdl.hold) { const c = add(A.W, ap(A.Rh, sub(mdl.hold[sd], Jn('hand' + A.sf)))), br = BR, ax = [0, 1, 2].map((i) => mul(ap(A.Rh, [pm.x, pm.a, pm.p][i]), br)); parts.push([M.sphere, rgb('#f7f5ef'), w(ax[0]), w(ax[1]), w(ax[2]), p(c)]); if (gearM('seam')) parts.push([gearM('seam'), rgb('#c8202c'), w(ax[0]), w(ax[1]), w(ax[2]), p(c)]); } else ballAt(hk);
          }
        });
        head(add(hpos, ap(Rh, sub(mdl.headC, Jn('head')))), mdl.headR[1] / 24.6, yh, fig ? P.tilt : 0, o.head || 'cap', true);
      } else
      /* 사람 비율의 몸 (키 92칸, 머리 약 1/6.5). art.js 의 자세(골반 · 가슴 · 손 · 발 자리)를 긴 팔다리에 맞게 옮겨 쓴다 */
      {
        const fig = !!o.fig, P = fig ? o.pose : Object.assign({ hL: [-21, -22], hR: [21, -22], fL: [-9, 0], fR: [9, 0], dy: 0, lean: 0 }, o.pose || {});
        const tubeM = (m, a, b, r, col) => { const d = sub(b, a), l = len(d); if (l < 0.01) return; const z = mul(d, 1 / l), h = Math.abs(z[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], x = norm(cross(h, z)), y = cross(z, x); parts.push([m, rgb(col), w(mul(x, r)), w(mul(y, r)), w(d), p(a)]); };
        const ik3 = (a, b, l1, l2, hint) => {
          let d = sub(b, a), L = len(d) || 0.001; const dir = mul(d, 1 / L); L = Math.max(Math.abs(l1 - l2) + 0.01, Math.min(L, (l1 + l2) * 0.995));
          const x = (l1 * l1 - l2 * l2 + L * L) / (2 * L), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
          let pp = sub(hint, mul(dir, dot(hint, dir))); if (len(pp) < 0.001) pp = [0, 0, 1]; pp = norm(pp);
          return { j: add(a, add(mul(dir, x), mul(pp, h))), e: add(a, mul(dir, L)) };
        };
        const PANTS = UF.pants, SHOE = '#1d1f27', dy = fig ? 0 : P.dy, lx = fig ? 0 : P.lean;
        const hip0 = fig ? [P.hip[0], -P.hip[1]] : [lx * 0.5, 17 - dy], ch0 = fig ? [P.chest[0], -P.chest[1]] : [lx, 36 - dy];
        let ux = ch0[0] - hip0[0], uy = ch0[1] - hip0[1]; const ul = Math.hypot(ux, uy) || 1; ux /= ul; uy /= ul;
        const UP = [ux, uy, 0], N3 = [uy, -ux, 0], yb = fig ? (P.yb || 0) * Math.PI / 180 : 0, cb = Math.cos(yb), sb = Math.sin(yb);
        const S3 = [N3[0] * cb, N3[1] * cb, -sb], W3 = [N3[0] * sb, N3[1] * sb, cb];          // 어깨 축 · 가슴이 향하는 쪽
        const yh = fig ? Math.max(-80, Math.min(80, P.yh || 0)) * Math.PI / 180 : 0;
        const H = fig ? [hip0[0] * 1.15, hip0[1] * 1.53, 0] : [lx * 0.5, 46 - dy * 2.3, 0], C = add(H, mul(UP, 26));
        const HD = add(C, add(mul(UP, 11.4), mul(W3, 0.8)));
        const sides = fig ? [['L', 1], ['R', -1]] : [['L', -1], ['R', 1]];
        // 다리
        sides.forEach(([k, s]) => {
          const f = P['f' + k], hj = add(H, add(mul(S3, s * 5.2), mul(UP, -1.5)));
          const an0 = fig ? [f[0] * 1.25, -f[1] * 1.53 + 3.6, S3[2] * s * 7.8] : [f[0] * 0.9, -f[1] * 2.4 + 3.6, 0.5];
          const kh = fig ? (P['k' + k] || [Math.abs(cb) < 0.94 ? (sb < 0 ? -1 : 1) : s, -0.2]) : null;
          const side = Math.abs(cb) < 0.94, hint = fig ? add(norm([kh[0] * (side ? 1 : 0.3), -kh[1], 0]), mul(W3, side ? 0.5 : 1.1)) : [s * 0.15, 0, 1], ls = 23.6 * (fig ? (P['s' + k] || 1) : 1);
          const r = ik3(hj, an0, ls, ls, hint), kn = r.j, an = r.e;
          tubeM(M.taper, hj, kn, 5.7, PANTS); sph(hj, 5.6, PANTS); sph(kn, 3.95, PANTS); tubeM(M.calf, kn, an, 4.05, PANTS);
          tubeM(M.taper, mixv(kn, an, 0.52), an, 3.6, jersey);
          const t = fig ? (P['t' + k] || 0) : 0, fw = fig ? norm([W3[0], 0, W3[2] || 0.001]) : norm([s * 0.22, 0, 1]), ct = Math.cos(t), stt = Math.sin(t) * (fw[0] >= 0 ? 1 : -1);
          const fx = [fw[0] * ct, -stt, fw[2] * ct], fy = [fw[0] * stt, ct, fw[2] * stt], fz = cross(fx, fy);
          ell(add(an, add(mul(fx, 2.7), mul(fy, -1.6))), mul(fx, 5.7), mul(fy, 2.15), mul(fz, 2.6), SHOE);
        });
        // 몸통 · 바지 · 벨트
        parts.push([M.torso, rgb(jersey), w(mul(W3, 6.7)), w(mul(S3, 12.1)), w(mul(UP, 27.6)), p(add(H, mul(UP, -0.6)))]);
        ell(add(H, mul(UP, -3.8)), mul(S3, 9.6), mul(UP, 6.4), mul(W3, 5.5), PANTS);
        ell(add(H, mul(UP, -0.5)), mul(S3, 10), mul(UP, 1.2), mul(W3, 5.75), SHOE);
        tubeM(M.cyl, add(C, mul(UP, 0.5)), add(HD, mul(UP, -2)), 2.9, SK);
        if (o.num != null) {
          const tx = textTex(String(o.num), UF.num), sg = fig ? 1 : -1;
          decal(add(C, add(mul(S3, 4.6 * sg), add(mul(UP, -7.5), mul(W3, 6.6)))), mul(S3, 3.4 * mirS * (fig ? 1 : 1)), mul(UP, 3.4), tx);
          decal(add(C, add(mul(UP, -10), mul(W3, -6.75))), mul(S3, -5.6 * mirS), mul(UP, 5.6), tx);
        }
        // 팔
        const HS0 = o.hs || 0.78, hu = 25.5 * HS0 - 1.5, hd0 = fig ? (P.hd ? [P.hd[0], -P.hd[1] + (hu - 18.39)] : [ch0[0] + ux * hu, ch0[1] + uy * hu]) : [lx, 68 - dy];
        const hz = {}, hand = {}, hand0 = {};
        sides.forEach(([k, s]) => {
          const h = [P['h' + k][0], -P['h' + k][1]]; hand0[k] = h;
          if (!fig) { hz[k] = 5; return; }
          const d = -s * sb, lay = P['a' + k] || (d > 0.25 ? 'f' : d < -0.25 ? 'b' : 'm');
          const near = 1 - sstep(20 * HS0, 20 * HS0 + 12, Math.hypot(h[0] - hd0[0], h[1] - hd0[1]));
          hz[k] = lay === 'f' ? 7.5 + 3.5 * near : lay === 'b' ? -(7.5 + 3.5 * near) : 6.5;
        });
        if (fig && (o.bat || P.hfL)) hz.L = hz.R - 1.2;      // 방망이를 쥔 두 손은 늘 함께 있다
        sides.forEach(([k, s]) => {
          const sj = add(C, add(mul(S3, s * 11.1), mul(UP, -1.9))), h = hand0[k];
          const cs = fig ? [ch0[0] + N3[0] * s * 13 * cb - ux * 4.5, ch0[1] + N3[1] * s * 13 * cb - uy * 4.5] : [s * 14.5 + lx, 36 - dy], g = fig ? 1 : 1.6;
          let ox = (h[0] - cs[0]) * g, oy = (h[1] - cs[1]) * g; if (oy > 8) oy = 8 + (oy - 8) * 0.72;
          const eh = fig ? (P['e' + k] || [-sb * 0.6 + s * cb * 0.6, 1]) : null, hint = fig ? add([eh[0], -eh[1], 0], mul(W3, -0.35)) : [s * 0.5, -1, -0.5];
          const la = 15.4 * (fig ? (P['r' + k] || 1) : 1), r = ik3(sj, [sj[0] + ox, sj[1] + oy, hz[k]], la, 14.4, hint), e = r.j, hh = r.e;
          hand[k] = hh;
          tubeM(M.taper, sj, e, 3.25, SK); sph(e, 2.35, SK); tubeM(M.calf, e, hh, 2.75, SK);
          sph(sj, 4.15, jersey); tubeM(M.taper, sj, mixv(sj, e, 0.58), 3.95, jersey); tubeM(M.cyl, mixv(sj, e, 0.5), mixv(sj, e, 0.6), 3.3, trim);
          sph(hh, 2.1, o.mitts ? mixc(o.mitts, '#7a7f8c', 0.25) : SK);
          if (o.glove === k) mitt(hh, fig ? sb <= 0 : k === 'L');
          if (o.ball === k) ballAt(hh);
        });
        if (o.bat) {
          const b = o.bat, at0 = fig ? [b.at[0], -b.at[1]] : [b.x, -(b.y + dy)];
          const k = Math.hypot(at0[0] - hand0.L[0], at0[1] - hand0.L[1]) < Math.hypot(at0[0] - hand0.R[0], at0[1] - hand0.R[1]) ? 'L' : 'R';
          const at = [hand[k][0] + (at0[0] - hand0[k][0]) * 0.6, hand[k][1] + (at0[1] - hand0[k][1]) * 0.6, Math.max(hand.L[2], hand.R[2]) + (fig ? 0 : 1.5)];
          let dir, bl;
          if (fig) { dir = b.d3 ? b.d3 : [b.v[0], -b.v[1], 0]; bl = b.d3 ? Art.BAT_LEN : Math.max(12, Math.hypot(b.v[0], b.v[1])); } else { dir = [Math.cos(b.ang), -Math.sin(b.ang), 0]; bl = (b.len || 62) * 0.8; }
          const z = norm(dir), hh = Math.abs(z[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], x = norm(cross(hh, z)), y = cross(z, x);
          parts.push([M.bat, rgb(b.col || '#e9c27d'), w(mul(x, 0.6)), w(mul(y, 0.6)), w(mul(z, bl * 0.94)), p(at)]);
        }
        head(HD, 0.29, yh, fig ? P.tilt : 0, o.head || 'cap');
      }

      // 그리기: 테두리(부풀린 뒷면) → 몸 → 글자
      const det = dot(cross(F.X, F.Y), F.Z), unit = Math.cbrt(Math.abs(det)), dith = o.alpha == null ? 1 : o.alpha;
      set1('dither', U.uDither, dith);
      if (o.outline !== 0 && !mdl) {
        const ow = 0.38 * unit;
        gl.enable(gl.CULL_FACE); gl.cullFace(det < 0 ? gl.BACK : gl.FRONT);
        const f = { unlit: true, out: ow };
        for (let i = 0; i < parts.length; i++) { const q = parts[i]; draw(q[0], OUT, q[1 + 1], q[3], q[4], q[5], f); }
        gl.disable(gl.CULL_FACE);
      }
      for (let i = 0; i < parts.length; i++) { const q = parts[i]; draw(q[0], q[1], q[2], q[3], q[4], q[5], q[6]); }
      if (decals.length) {
        gl.enable(gl.BLEND); gl.depthMask(false);
        for (let i = 0; i < decals.length; i++) { const q = decals[i]; draw(q[0], q[1], q[2], q[3], q[4], q[5], q[6]); }
        gl.disable(gl.BLEND); gl.depthMask(true);
      }
      set1('dither', U.uDither, 1);
    }

    /* ---------- 경기장 ---------- */
    let park = null, big = null;
    try { big = Park3.attach(gl, sh); } catch (e) { big = null; }
    gl.useProgram(prog);
    function buildPark() {
      const B = Field.bound, polar = Field.polar, WALL = 10, MAXD = 62, ARC = [];
      for (let d = -MAXD; d <= MAXD + 0.01; d += 4) ARC.push(d);
      const P3 = (d, r, z) => { const q = polar(d, r); return [q[0], q[1], z || 0]; };
      const g = Batch();
      // 하늘과 구장 밖
      const sky = (z0, z1, c0, c1) => g.quad4([-9000, 5200, z0], [9000, 5200, z0], [9000, 5200, z1], [-9000, 5200, z1], c0, c0, c1, c1);
      sky(-400, 300, '#27357a', '#27357a'); sky(300, 1700, '#27357a', '#0d1740'); sky(1700, 4200, '#0d1740', '#050816'); sky(4200, 12000, '#050816', '#050816');
      const r = seeded(77);
      for (let i = 0; i < 90; i++) { const x = (r() * 2 - 1) * 6500, z = 500 + r() * 4200, s = 5 + r() * 9, a = 0.35 + r() * 0.6, c = [a, a, a * 1.05]; g.quad([x - s, 5190, z - s], [x + s, 5190, z - s], [x + s, 5190, z + s], [x - s, 5190, z + s], c); }
      g.quad([-9000, -400, 0], [9000, -400, 0], [9000, 5200, 0], [-9000, 5200, 0], '#10152b');
      // 잔디
      const edge = ARC.map((d) => P3(d, B(d) + 2)).concat([[112, -4, 0], [58, -54, 0], [0, -68, 0], [-58, -54, 0], [-112, -4, 0]]);
      g.fan([0, 60, 0], edge, '#1e8648');
      const band = (r0, r1, c) => { for (let i = 0; i < ARC.length - 1; i++) { const a = ARC[i], b = ARC[i + 1]; g.quad(P3(a, r0(a)), P3(b, r0(b)), P3(b, r1(b)), P3(a, r1(a)), c); } };
      for (let r0 = 26, i = 0; r0 < 400; r0 += 26, i++) { if (i % 2) continue; const q = r0; band((d) => Math.min(q, B(d)), (d) => Math.min(q + 26, B(d)), '#23934f'); }
      band((d) => B(d) - 13, (d) => B(d) + 2, '#b98150');
      // 내야
      const circ = (cx, cy, rr, c, n = 24) => { const pts = []; for (let i = 0; i < n; i++) pts.push([cx + Math.cos(i / n * 6.2832) * rr, cy + Math.sin(i / n * 6.2832) * rr, 0]); g.fan([cx, cy, 0], pts, c); };
      const dirt = [[0, -3, 0], [90.2, 90.2, 0]];
      for (let a = 18.2; a <= 161.9; a += 7.2) dirt.push([Math.cos(a * Math.PI / 180) * 95, 60.5 + Math.sin(a * Math.PI / 180) * 95, 0]);
      dirt.push([-90.2, 90.2, 0]);
      g.fan([0, 60.5, 0], dirt, '#c68d55'); circ(0, 0, 13, '#c68d55');
      g.quad([0, 9, 0], [55, 64, 0], [0, 119, 0], [-55, 64, 0], '#218d4b');
      circ(0, 60.5, 9.5, '#cf9a62'); circ(63.6, 63.6, 8, '#c68d55'); circ(-63.6, 63.6, 8, '#c68d55'); circ(0, 127.3, 8, '#c68d55'); circ(0, 0, 11.5, '#cf9a62');
      const chalk = [0.96, 0.96, 0.96];
      const line = (x1, y1, x2, y2, wd) => { const dx = x2 - x1, dy = y2 - y1, l = Math.hypot(dx, dy) || 1, nx = -dy / l * wd / 2, ny = dx / l * wd / 2; g.quad([x1 + nx, y1 + ny, 0], [x2 + nx, y2 + ny, 0], [x2 - nx, y2 - ny, 0], [x1 - nx, y1 - ny, 0], chalk); };
      line(2, 2, 229.8, 229.8, 0.55); line(-2, 2, -229.8, 229.8, 0.55);
      [-1, 1].forEach((s) => { const x1 = s * 1.25, x2 = s * 5.2; [[x1, -3, x2, -3], [x2, -3, x2, 3], [x2, 3, x1, 3], [x1, 3, x1, -3]].forEach((l) => line(l[0], l[1], l[2], l[3], 0.22)); });
      g.fan([0, 0.1, 0], [[-0.71, 0.75, 0], [0.71, 0.75, 0], [0.71, 0.05, 0], [0, -0.66, 0], [-0.71, 0.05, 0]], '#ffffff');
      // 담장 · 관중석 · 기둥 (깊이를 따지는 것들)
      const s = Batch();
      [[63.64, 63.64], [0, 127.28], [-63.64, 63.64]].forEach(([bx, by]) => {
        const t = [[bx, by - 1.6], [bx + 1.6, by], [bx, by + 1.6], [bx - 1.6, by]];
        s.quad(...t.map((q) => [q[0], q[1], 0.35]), '#ffffff');
        t.forEach((q, i) => { const n = t[(i + 1) % 4]; s.quad([q[0], q[1], 0], [n[0], n[1], 0], [n[0], n[1], 0.35], [q[0], q[1], 0.35], '#d9d9d9'); });
      });
      for (let i = 0; i < ARC.length - 1; i++) {
        const d0 = ARC[i], d1 = ARC[i + 1], a = (z) => P3(d0, B(d0) + 2, z), b = (z) => P3(d1, B(d1) + 2, z), a2 = (z) => P3(d0, B(d0) + 78, z), b2 = (z) => P3(d1, B(d1) + 78, z);
        s.quad(a(WALL), b(WALL), b2(60), a2(60), i % 2 ? '#1a2247' : '#1e2850');
        s.quad(a(0), b(0), b(WALL - 0.9), a(WALL - 0.9), i % 2 ? '#0f4a37' : '#125540');
        s.quad(a(WALL - 0.9), b(WALL - 0.9), b(WALL), a(WALL), '#ffd43b');
        s.quad(P3(d0, B(d0) + 3.4, WALL), P3(d1, B(d1) + 3.4, WALL), b(WALL), a(WALL), '#d6ad1c');
        s.quad(a2(60), b2(60), b2(66), a2(66), '#2b376b');
      }
      const post = (x, y, z0, z1, wd, c) => { s.quad([x - wd, y, z0], [x + wd, y, z0], [x + wd, y, z1], [x - wd, y, z1], c); s.quad([x, y - wd, z0], [x, y + wd, z0], [x, y + wd, z1], [x, y - wd, z1], c); };
      [-45, 45].forEach((d) => { const q = polar(d, B(d) + 2); post(q[0], q[1], 0, 46, 0.55, '#ffd43b'); });
      const lamps = [];
      [-52, -24, 24, 52].forEach((d) => {
        const q = polar(d, B(d) + 84), l = Math.hypot(q[0], q[1]), tx = q[1] / l, ty = -q[0] / l;      // 홈 쪽에서 볼 때 가로 방향
        post(q[0], q[1], 60, 128, 1.6, '#3b4780');
        const pt = (u, z, off) => [q[0] + tx * u - q[0] / l * (off || 0), q[1] + ty * u - q[1] / l * (off || 0), z];
        s.quad(pt(-21, 119), pt(21, 119), pt(21, 137), pt(-21, 137), '#2b376b');
        for (let i = 0; i < 5; i++) for (let j = 0; j < 2; j++) { const u0 = -20 + i * 8 + 1.2, z0 = 120 + j * 8 + 0.7; s.quad(pt(u0, z0, 0.4), pt(u0 + 5.6, z0, 0.4), pt(u0 + 5.6, z0 + 5.4, 0.4), pt(u0, z0 + 5.4, 0.4), '#fffbe0'); }
        lamps.push({ c: pt(0, 128, 1), X: [tx * 80, ty * 80, 0] });
      });
      // 전광판 틀
      s.quad([-67, 484, 61], [67, 484, 61], [67, 484, 107], [-67, 484, 107], '#3b4780');
      s.quad([-65.5, 483.6, 62.5], [65.5, 483.6, 62.5], [65.5, 483.6, 105.5], [-65.5, 483.6, 105.5], '#0a0d1a');
      post(-40, 486, 0, 62, 2, '#2b376b'); post(40, 486, 0, 62, 2, '#2b376b');
      // 관중: 여섯 무리로 나눠 따로 뛰게 한다
      const crowd = [0, 1, 2, 3, 4, 5].map(() => Batch()), rr = seeded(20261228);
      const cols = ['#f5f1e6', '#ffd166', '#ef476f', '#4cc9f0', '#b8f2a6', '#c9b6ff', '#ff9f43', '#8d99ae', '#e9ecef', '#6c757d'];
      for (let i = 0; i < 1100; i++) {
        const deg = (rr() * 2 - 1) * MAXD, u = rr(), q = polar(deg, B(deg) + 7 + u * 68), z = WALL + 4.6 + u * 46, c = cols[Math.floor(rr() * cols.length)]; rr();
        const l = Math.hypot(q[0], q[1]), tx = q[1] / l * 1.25, ty = -q[0] / l * 1.25, bt = crowd[i % 6];
        bt.quad([q[0] - tx, q[1] - ty, z], [q[0] + tx, q[1] + ty, z], [q[0] + tx, q[1] + ty, z + 2.1], [q[0] - tx, q[1] - ty, z + 2.1], mixc(c, '#1a2247', 0.25));
        bt.quad([q[0] - tx * 0.62, q[1] - ty * 0.62, z + 2.1], [q[0] + tx * 0.62, q[1] + ty * 0.62, z + 2.1], [q[0] + tx * 0.62, q[1] + ty * 0.62, z + 3.5], [q[0] - tx * 0.62, q[1] - ty * 0.62, z + 3.5], c);
      }
      park = { ground: mesh(g.a), solid: mesh(s.a), crowd: crowd.map((b) => mesh(b.a)), lamps, board: null, boardKey: '', glow: tex('glow', 64, 64, (x) => { const gr = x.createRadialGradient(32, 32, 1, 32, 32, 32); gr.addColorStop(0, 'rgba(255,248,214,.62)'); gr.addColorStop(1, 'rgba(255,248,214,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64); }) };
    }
    const boardCv = document.createElement('canvas'); boardCv.width = 256; boardCv.height = 84;
    function boardTex(bd, time) {
      const on = Math.floor(time * 6) % 2 === 0, key = bd ? (bd.hr ? 'hr' + on : [bd.l, bd.r, bd.ls, bd.rs].join('|')) : '-';
      if (park.boardKey === key && park.board) return park.board;
      const x = boardCv.getContext('2d'); x.fillStyle = '#0a0d1a'; x.fillRect(0, 0, 256, 84); x.textAlign = 'center'; x.textBaseline = 'middle';
      if (bd && bd.hr) { x.fillStyle = on ? '#ffd43b' : '#ff6b6b'; x.font = '900 44px "Black Han Sans", sans-serif'; x.fillText('HOME RUN', 128, 44); }
      else if (bd) {
        x.fillStyle = '#ffb41f'; x.font = '900 27px Doto, monospace'; x.fillText(bd.l, 64, 25); x.fillText(bd.r, 192, 25);
        x.fillStyle = '#fff'; x.font = '900 38px Doto, monospace'; x.fillText(bd.ls + '  :  ' + bd.rs, 128, 60);
      }
      park.boardKey = key; park.board = texFrom(boardCv, park.board);
      return park.board;
    }
    /* s: { time, cheer, board, mound(0..1 솟은 정도) } */
    function drawPark(s) {
      if (!park) buildPark();
      const t = s.time || 0, cheer = s.cheer || 0, un = { unlit: true };
      if (big) {
        big.draw(vp, fcam, s); gl.useProgram(prog); bound = null;
        const h = 0.8 * (s.mound == null ? 0 : s.mound);
        draw(M.quad, [0.95, 0.95, 0.94], [1, 0, 0], [0, 0.26, 0], [0, 0, 1], [0, 60.5, h + 0.03], un);      // 투수판
        draw(M.quad, [1, 1, 1], [67, 0, 0], [0, 0, 21], [0, -1, 0], [0, 484.4, 84], { mode: 2, tex: boardTex(s.board, t), unlit: true });
        gl.enable(gl.BLEND); gl.depthMask(false); gl.blendFunc(gl.ONE, gl.ONE);
        big.lamps.forEach((l) => draw(M.quad, [0.9, 0.95, 1.05], l.X, [0, 0, 92], [0, -1, 0], l.c, { mode: 2, tex: park.glow, unlit: true }));
        gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.disable(gl.BLEND); gl.depthMask(true);
        return;
      }
      gl.disable(gl.DEPTH_TEST); world(park.ground, un);
      const mh = 0.8 * (s.mound == null ? 0 : s.mound);
      if (mh > 0.02) draw(M.mound, rgb('#cf9a62'), [9.5, 0, 0], [0, 9.5, 0], [0, 0, mh], [0, 60.5, 0], un);
      draw(M.quad, [1, 1, 1], [1.5, 0, 0], [0, 0.35, 0], [0, 0, 1], [0, 60.55, mh > 0.02 ? mh * 0.99 : 0], un);
      gl.enable(gl.DEPTH_TEST); world(park.solid, un);
      park.crowd.forEach((m, i) => { const j = cheer ? Math.max(0, Math.sin(t * 9 + i * 1.05)) * 2.6 * cheer : 0; draw(m, [1, 1, 1], IX, IY, IZ, [0, 0, j], un); });
      draw(M.quad, [1, 1, 1], [64, 0, 0], [0, 0, 20], [0, -1, 0], [0, 483.2, 84], { mode: 2, tex: boardTex(s.board, t), unlit: true });
      gl.enable(gl.BLEND); gl.depthMask(false); gl.blendFunc(gl.ONE, gl.ONE);
      park.lamps.forEach((l) => draw(M.quad, [1, 1, 1], l.X, [0, 0, 80], [0, -1, 0], l.c, { mode: 2, tex: park.glow, unlit: true }));
      gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.disable(gl.BLEND); gl.depthMask(true);
    }
    // 바닥에 지는 그림자 (세계 좌표의 타원)
    function shadows(list) {
      if (!list.length) return;
      gl.enable(gl.BLEND); gl.depthMask(false);
      list.forEach((q) => { if (q.len) [0.62, 2.52, 3.9, 5.5].forEach((a) => { const ca = Math.cos(a), sa = Math.sin(a), h = q.len / 2, w = q.rx * 0.34; draw(M.disc, [0, 0, 0], [ca * h, sa * h, 0], [-sa * w, ca * w, 0], [0, 0, 1], [q.x + ca * h * 0.9, q.y + sa * h * 0.9, (q.z || 0) + 0.035], { unlit: true, alpha: 0.10 * (q.a / 0.26) }); }); });
      list.forEach((q) => draw(M.disc, [0, 0, 0], [q.rx, 0, 0], [0, q.ry, 0], [0, 0, 1], [q.x, q.y, (q.z || 0) + 0.04], { unlit: true, alpha: q.a == null ? 0.26 : q.a }));
      gl.disable(gl.BLEND); gl.depthMask(true);
    }
    function ball(pos, r) {
      const c = cam, X = mul(c.right, r), Y = mul(c.up, r), Z = mul(c.back, r);
      gl.enable(gl.CULL_FACE); gl.cullFace(gl.FRONT); draw(M.lo, OUT, X, Y, Z, pos, { unlit: true, out: r * 0.16 }); gl.disable(gl.CULL_FACE);
const sm = gearM('seam');
      if (sm) {      // 도는 공: 실밥이 뒤로 감긴다
        const t = performance.now() * 0.018, ct = Math.cos(t), st = Math.sin(t), Y2 = add(mul(Y, ct), mul(Z, st)), Z2 = sub(mul(Z, ct), mul(Y, st));
        draw(M.sphere, [1, 1, 0.98], X, Y2, Z2, pos); draw(sm, rgb('#c8202c'), X, Y2, Z2, pos); return;
      }
            draw(M.lo, [1, 1, 1], X, Y, Z, pos);
      [-1, 1].forEach((s) => draw(M.lo, rgb('#e03131'), mul(c.right, r * 0.13), mul(c.up, r * 0.62), mul(c.back, r * 0.3), add(pos, add(mul(c.right, s * r * 0.55), mul(c.back, r * 0.78))), { unlit: true }));
    }
    return { gl, canvas, M, cam, begin, setFieldCam, setOrtho, setDither: (v) => set1('dither', U.uDither, v), figure, drawPark, shadows, ball, draw, tex, texFrom, rgb, isLost: () => lost || gl.isContextLost() };
  }

  /* ---------- 경기 화면: 장면 하나 그리기 ----------
     s: { W, H, dpr, cam(Field.cam), time, cheer, board, mound, chars:[{ x, y, z, sc(한 칸의 픽셀 수), k(그 자리의 배율), … figure 값 }], balls:[{ pos, r(픽셀), k }] } */
  function scene(R, s) {
    const cv = R.canvas, pw = Math.round(s.W * s.dpr), ph = Math.round(s.H * s.dpr);
    if (cv.width !== pw || cv.height !== ph) { cv.width = pw; cv.height = ph; }
    R.begin(s.W, s.H, 0, 0, pw, ph, s.world);
    R.setFieldCam(s.cam, s.world ? 1 : 2, 14000);
    R.drawPark(s);
    const sh = [], c = s.world ? { right: [1, 0, 0], up: [0, 0, 1], back: [0, -1, 0] } : R.cam;      // 다시보기(world): 선수는 카메라를 따라 돌지 않고 경기장 안의 방향 그대로 선다
    s.chars.forEach((e) => { const u = e.sc / e.k, wd = e.fig && e.pose.fL ? 16 + Math.abs(e.pose.fL[0] - e.pose.fR[0]) * 0.55 : 23; sh.push({ x: e.x + (e.fig ? (e.pose.fL[0] + e.pose.fR[0]) / 2 * u * (e.mir ? -1 : 1) : 0), y: e.y, z: e.z, rx: wd * u, ry: Math.max(wd * u * 0.32, 5 * u / Math.max(0.2, Math.sin(s.cam.tilt) + 0.22)), a: 0.26 * (e.alpha == null ? 1 : e.alpha), len: 52 * u }); });
    (s.balls || []).forEach((b) => sh.push({ x: b.pos[0], y: b.pos[1], z: 0, rx: Math.max(2 / b.k0, 0.2), ry: Math.max(2 / b.k0, 0.2) * 0.6, a: 0.28 }));
    R.shadows(sh);
    const seen = {};
    s.chars.forEach((e) => {
      const u = e.sc / e.k * (e.fig ? (e.pose.zoom || 1) : 1.08);
      if (!e.fig && e.pose && e.pose.clip) {
        // 달리는 선수: 지난 장면의 자리와 견주어 가는 쪽으로 몸을 돌린다
        const id = (e.team ? e.team.id : '') + ':' + (e.num || 0) + ':' + (e.head || ''), h = heads[id] || { x: e.x, y: e.y, yaw: null };
        const dx = e.x - h.x, dy = e.y - h.y;
        if (e.dir) { h.yaw = Math.atan2(e.dir[0] * c.right[0] + e.dir[1] * c.right[1], e.dir[0] * c.back[0] + e.dir[1] * c.back[1]); }
        else if (dx * dx + dy * dy > 1e-6) { const fx = dx * c.right[0] + dy * c.right[1], fz = dx * c.back[0] + dy * c.back[1], want = Math.atan2(fx, fz); if (h.yaw == null) h.yaw = want; else { let df = want - h.yaw; df = Math.atan2(Math.sin(df), Math.cos(df)); h.yaw += df * 0.35; } }
        h.x = e.x; h.y = e.y; heads[id] = h; seen[id] = 1; e.yaw = h.yaw;
      }
      if (e.held) e.ballR = 2.3 / (u * e.k);      // 작게 보이는 선수의 공도 보이게
      const tn = e.turn && e.yaw == null ? -1 : 1;      // 다시보기의 포수는 마운드 쪽을 본다
      R.figure({ X: mul(c.right, (e.mir ? -u : u) * tn), Y: mul(c.up, u), Z: mul(c.back, u * tn), O: [e.x, e.y, e.z || 0] }, e);
    });
    Object.keys(heads).forEach((k) => { if (!seen[k]) delete heads[k]; });
    (s.balls || []).forEach((b) => R.ball(b.pos, b.r / b.k));
  }

  /* ---------- 2D 캔버스에 3D 그림 얹기 (카드 · 첫 화면 · 배경) ---------- */
  let off = null, offTried = false;
  function offR(w, h) {
    if (!offTried) { offTried = true; const cv = document.createElement('canvas'); cv.width = 512; cv.height = 512; off = create(cv, { keep: true }); }
    if (!off || off.isLost()) return null;
    const cv = off.canvas;
    if (cv.width < w || cv.height < h) { cv.width = Math.max(cv.width, w); cv.height = Math.max(cv.height, h); }
    return off;
  }
  const on = () => pref && supported();
  // art.js 의 cardFigure 자리에 선다: ctx 의 지금 변환(원점 = 발, 한 칸 = 배율)을 읽어 같은 자리에 3D 로 그린다
  function cardFigure(ctx, card, team, spec, yaw) {
    if (!on()) return false;
    const cv = ctx.canvas, w = cv.width, h = cv.height, R = offR(w, h);
    if (!R) return false;
    const T = ctx.getTransform(), sc = Math.hypot(T.a, T.b), left = card.hand === 'L';
    const ox = T.e + (card.kind !== 'bat' ? (left ? 4 : -4) * sc : 0), oy = T.f;
    R.begin(w, h, 0, R.canvas.height - h, w, h);
    R.setOrtho(ox, oy, sc);
    const a = yaw || 0, ca = Math.cos(a), sa = Math.sin(a), m = left ? -1 : 1;
    R.figure({ X: [ca * m, 0, -sa * m], Y: [0, 1, 0], Z: [sa, 0, ca], O: [0, 0, 0] }, Object.assign({ fig: true, look: lookOf(card), team, num: card.no, name: card.name, hs: 0.9, mir: left, outline: 1.6 }, spec));
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
    // 발밑 그림자
    ctx.fillStyle = 'rgba(0,0,0,.26)'; ctx.beginPath(); ctx.ellipse(ox, oy + 1.5 * sc, 30 * sc, 5 * sc, 0, 0, 6.3); ctx.fill();
    ctx.drawImage(R.canvas, 0, 0, w, h, 0, 0, w, h);
    ctx.restore();
    return true;
  }
  // 다른 화면의 배경: 구장 전체 모습
  function fieldImage(ctx, w, h, d) {
    if (!on()) return false;
    const pw = Math.round(w * d), ph = Math.round(h * d), R = offR(pw, ph);
    if (!R) return false;
    R.begin(w, h, 0, R.canvas.height - ph, pw, ph);
    R.setFieldCam(Field.cam, 2, 14000);
    R.drawPark({ time: 0 });
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#050816'; ctx.fillRect(0, 0, pw, ph); ctx.drawImage(R.canvas, 0, 0, pw, ph, 0, 0, pw, ph); ctx.restore();
    return true;
  }


  /* ---------- 선수팩 뜯기 ----------
     el: .pack 요소 (뜯는 정도는 ui.js 가 --p 와 open 클래스로 알려 준다). o: { c1, c2, c3, en, count, cap } */
  let packCv = null, packR = null;
  function pack(el, o) {
    if (!on()) return false;
    if (!packCv) { packCv = document.createElement('canvas'); packCv.setAttribute('aria-hidden', 'true'); packR = create(packCv); }
    const R = packR;
    if (!R || R.isLost()) return false;
    const d = Math.min(2, window.devicePixelRatio || 1), CW = 350, CH = 500, gl = R.gl;
    packCv.width = Math.round(CW * d); packCv.height = Math.round(CH * d);
    el.classList.add('g3'); el.appendChild(packCv);
    const front = R.tex('pk|' + [o.c1, o.c2, o.c3, o.en, o.count, o.cap].join(), 256, 322, (x, w, h) => {
      const g = x.createLinearGradient(0, 0, w * 0.5, h); g.addColorStop(0, o.c1); g.addColorStop(1, o.c2); x.fillStyle = g; x.fillRect(0, 0, w, h);
      x.fillStyle = 'rgba(255,255,255,.06)'; for (let i = 0; i < w; i += 10) x.fillRect(i, 0, 2, h);
      const sh = x.createLinearGradient(0, 0, w, h * 0.5); sh.addColorStop(0.28, 'rgba(255,255,255,0)'); sh.addColorStop(0.44, 'rgba(255,255,255,.34)'); sh.addColorStop(0.58, 'rgba(255,255,255,0)'); x.fillStyle = sh; x.fillRect(0, 0, w, h);
      x.textAlign = 'center'; x.textBaseline = 'middle';
      x.beginPath(); x.arc(w / 2, 84, 38, 0, 6.3); x.fillStyle = o.c2; x.fill(); x.lineWidth = 5; x.strokeStyle = o.c3; x.stroke();
      x.fillStyle = o.c3; x.font = '900 46px "Arial Black", Arial, sans-serif'; x.fillText(o.cap, w / 2, 87);
      x.fillStyle = 'rgba(0,0,0,.35)'; x.font = '64px "Black Han Sans", sans-serif'; x.fillText('선수팩', w / 2, 173); x.fillStyle = '#fff'; x.fillText('선수팩', w / 2, 170);
      x.fillStyle = o.c3; x.font = '900 17px Doto, monospace'; x.fillText(o.en.split('').join(' '), w / 2, 215);
      x.font = '16px Jua, sans-serif'; const tw = x.measureText(o.count).width + 32; x.fillStyle = 'rgba(0,0,0,.38)'; x.beginPath(); x.roundRect(w / 2 - tw / 2, 232, tw, 24, 12); x.fill(); x.fillStyle = '#fff'; x.fillText(o.count, w / 2, 245);
      for (let i = 0; i < w; i += 6) { x.fillStyle = 'rgba(0,0,0,.25)'; x.fillRect(i, h - 20, 3, 20); x.fillStyle = 'rgba(255,255,255,.18)'; x.fillRect(i + 3, h - 20, 3, 20); }
    });
    const strip = R.tex('ps|' + [o.c1, o.c2, o.c3].join(), 256, 52, (x, w, h) => {
      const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, o.c1); g.addColorStop(1, o.c2); x.fillStyle = g; x.fillRect(0, 0, w, h);
      for (let i = 0; i < w; i += 6) { x.fillStyle = 'rgba(0,0,0,.2)'; x.fillRect(i, 0, 3, h); x.fillStyle = 'rgba(255,255,255,.15)'; x.fillRect(i + 3, 0, 3, h); }
      x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '19px "Black Han Sans", sans-serif';
      x.fillStyle = 'rgba(0,0,0,.5)'; x.beginPath(); x.roundRect(w / 2 - 44, 12, 88, 26, 13); x.fill(); x.fillStyle = '#fff'; x.fillText('뜯는 곳', w / 2, 26);
      x.font = '18px sans-serif'; x.fillText('✂', 52, 25); x.fillStyle = o.c3; x.font = '13px sans-serif'; x.fillText('▶ ▶ ▶', 206, 26);
      x.setLineDash([7, 5]); x.strokeStyle = 'rgba(255,255,255,.9)'; x.lineWidth = 3; x.beginPath(); x.moveTo(0, h - 2); x.lineTo(w, h - 2); x.stroke();
    });
    const glow = R.tex('glow2', 64, 64, (x) => { const gr = x.createRadialGradient(32, 32, 1, 32, 32, 32); gr.addColorStop(0, 'rgba(255,240,170,.95)'); gr.addColorStop(0.5, 'rgba(255,180,31,.4)'); gr.addColorStop(0.75, 'rgba(255,180,31,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64); });
    const c1 = rgb(o.c1), c2 = rgb(o.c2), dark = mixc(o.c2, '#000000', 0.25), t00 = performance.now();
    let tOpen = 0;
    const back = (u) => { const c = 1.9; u = Math.min(1, Math.max(0, u)) - 1; return 1 + (c + 1) * u * u * u + c * u * u; };
    const loop = (now) => {
      if (!packCv.isConnected || packCv.parentNode !== el || R.isLost()) return;
      requestAnimationFrame(loop);
      const t = (now - t00) / 1000, p = Math.min(1, parseFloat(el.style.getPropertyValue('--p')) || 0), open = el.classList.contains('open');
      if (open && !tOpen) tOpen = now;
      const tt = open ? (now - tOpen) / 1000 : 0;
      R.begin(CW, CH, 0, 0, packCv.width, packCv.height);
      R.setOrtho(175, 298, 1);
      const yaw = Math.sin(t * 0.9) * 0.24 * (open ? Math.max(0, 1 - tt * 2) : 1) + (p > 0 && !open ? (p - 0.5) * 0.2 : 0), pit = 0.1 + Math.sin(t * 0.7) * 0.03;
      const ca = Math.cos(yaw), sa = Math.sin(yaw), cp = Math.cos(pit), sp = Math.sin(pit);
      const X = [ca, 0, -sa], Y = [sa * sp, cp, ca * sp], Z = [sa * cp, -sp, ca * cp];
      const shake = open && tt < 0.5 ? Math.sin(tt * 44) * 5 * (1 - tt / 0.5) : 0, bob = Math.sin(t * 1.7) * 3;
      const at = (x, y, z) => [X[0] * x + Y[0] * y + Z[0] * z + shake, X[1] * x + Y[1] * y + Z[1] * z + bob, X[2] * x + Y[2] * y + Z[2] * z];
      const dir = (v) => [X[0] * v[0] + Y[0] * v[1] + Z[0] * v[2], X[1] * v[0] + Y[1] * v[1] + Z[1] * v[2], X[2] * v[0] + Y[2] * v[1] + Z[2] * v[2]];
      const box = (c, hx, hy, hz, col, ax, ay, f) => { const x = ax || [1, 0, 0], y = ay || [0, 1, 0], z = cross(x, y); R.draw(R.M.cube, col, dir(mul(x, hx)), dir(mul(y, hy)), dir(mul(z, hz)), at(c[0], c[1], c[2]), f); };
      const pic = (c, hx, hy, tex, ax, ay, uv, k) => { const x = ax || [1, 0, 0], y = ay || [0, 1, 0]; R.draw(R.M.quad, [k || 1, k || 1, k || 1], dir(mul(x, hx)), dir(mul(y, hy)), dir(cross(x, y)), at(c[0], c[1], c[2]), { mode: 2, tex, unlit: true, uv }); };
      const lightK = 0.86 + 0.14 * Math.cos(yaw * 2.2);
      // 튀어나오는 카드
      if (open) [[-26, -9, 0.2], [24, 7, 0.3], [0, -1, 0.4]].forEach(([dx, rot, dl], i) => {
        const u = back((tt - dl) / 0.9); if (tt < dl) return;
        const a = rot * Math.PI / 180 * u, ax = [Math.cos(a), -Math.sin(a), 0], ay = [Math.sin(a), Math.cos(a), 0], y = -70 + 215 * u, z = -4 + i * 2.2;
        box([dx * u, y, z], 80, 110, 1.6, c2, ax, ay); box([dx * u, y, z + 0.5], 74, 104, 1.6, [0.93, 0.95, 1], ax, ay);
      });
      // 봉지 몸통
      box([0, -23, 0], 115, 145, 13, mixc(c1, c2, 0.35));
      pic([0, -23, 13.2], 115, 145, front, null, null, null, lightK);
      // 윗부분: 아직 붙어 있는 쪽과 뜯겨 올라가는 쪽
      if (p < 0.995 && !open) {
        const hw = 115 * (1 - p), cx = -115 + 230 * p + hw;
        box([cx, 145, 0], hw, 23, 8, dark); pic([cx, 145, 8.2], hw, 23, strip, null, null, [1 - p, 1, p, 0], lightK);
      }
      if (p > 0.01 && (!open || tt < 0.8)) {
        const hw = 115 * p, ph = (0.12 + 0.5 * p) + (open ? tt * 2.4 : 0), lift = open ? tt * tt * 520 : 0, fly = open ? tt * 260 : 0;
        const ax = [Math.cos(ph), -Math.sin(ph), 0], ay = [Math.sin(ph), Math.cos(ph), 0];      // 오른쪽 끝(뜯긴 자리)을 축으로 왼쪽이 들린다
        const px = -115 + 230 * p + fly, py = 122 + lift, c = [px - ax[0] * hw + ay[0] * 23, py - ax[1] * hw + ay[1] * 23, 6 + p * 10];
        R.setDither(open ? Math.max(0, 1 - tt / 0.75) : 1);
        box(c, hw, 23, 8, mixc(dark, '#ffffff', 0.12), ax, ay); pic([c[0], c[1], c[2] + 8.2], hw, 23, strip, ax, ay, [p, 1, 0, 0], lightK * 1.12);
        R.setDither(1);
      }
      if (open) {
        const a = tt < 0.25 ? tt / 0.25 : Math.max(0, 1 - (tt - 0.25) / 1.25);
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false);
        R.draw(R.M.quad, [a, a, a], [230, 0, 0], [0, 190, 0], [0, 0, 1], [0, 150, 60], { mode: 2, tex: glow, unlit: true });
        gl.depthMask(true); gl.disable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      }
    };
    requestAnimationFrame(loop);
    return true;
  }

  return { supported, on, setPref: (v) => { pref = !!v; }, pref: () => pref, create, scene, cardFigure, fieldImage, pack, whenReady, hasModels: () => modelsOK, offR, mul, add, norm, cross, rgb };
})();
