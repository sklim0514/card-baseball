// park3.js — 3D 야구장 (gl3.js 가 쓴다)
// 좌표(피트)는 field.js 와 같다: 홈플레이트가 원점, +X = 1루 쪽, +Y = 중견수 쪽, +Z = 위
// 사진이나 내려받은 그림 없이, 잔디·흙·관중·광고판을 모두 코드로 그린다. 광고판 글자는 이 게임의 이름과 팀 이름뿐이다
'use strict';

const Park3 = (() => {
  const TAU = Math.PI * 2, HEAD = `
    #ifdef GL_FRAGMENT_PRECISION_HIGH
    precision highp float;
    #else
    precision mediump float;
    #endif
  `;
  const VS = `
    attribute vec3 aPos; attribute vec3 aNor; attribute vec3 aCol; attribute vec3 aTex;
    uniform mat4 uVP; uniform float uZ;
    varying vec3 vP; varying vec3 vN; varying vec3 vC; varying vec3 vT;
    void main() { vec3 p = vec3(aPos.xy, aPos.z * uZ); gl_Position = uVP * vec4(p, 1.0); vP = p; vN = vec3(aNor.xy * uZ, aNor.z); vC = aCol; vT = aTex; }`;

  /* 바닥: 어디가 잔디이고 흙이고 석회선인지를 점마다 거리로 계산한다 (가까이 봐도 가장자리가 뭉개지지 않는다) */
  const FS_GROUND = (der) => (der ? '#extension GL_OES_standard_derivatives : enable\n' : '') + HEAD + `
    uniform sampler2D uNoise; uniform vec3 uEye;
    varying vec3 vP; varying vec3 vN; varying vec3 vC; varying vec3 vT;
    float W;
    float edge(float d) { return smoothstep(-W, W, d); }
    float stripe(float x, float k) { float s = sin(x * k); return clamp(s / max(W * k * 1.5, 0.10), -1.0, 1.0); }
    void main() {
      vec2 p = vP.xy; float ax = abs(p.x), dist = length(vP - uEye);
      ${der ? 'W = max(length(fwidth(p)) * 0.5, 0.012);' : 'W = max(dist * dist / max(uEye.z, 3.0) * 0.0006, 0.012);'}
      vec3 n1 = texture2D(uNoise, p / 2.7).rgb, n2 = texture2D(uNoise, p / 19.0 + 0.37).rgb, n3 = texture2D(uNoise, p / 131.0 + 0.11).rgb;
      float jit = (n2.r - 0.5) * 0.34 + (n1.g - 0.5) * 0.22;
      float a = (p.x + p.y) * 0.70711, b = (p.y - p.x) * 0.70711, foul = (p.y - ax) * 0.70711, r0 = length(p), rm = length(p - vec2(0.0, 60.5));
      // 흙이 있는 곳
      float skin = min(95.0 - rm, foul + 4.0);
      float inner = min(min(a - 3.2, 86.8 - a), min(b - 3.2, 86.8 - b));
      inner = min(inner, min(length(vec2(a - 90.0, b)) - 13.0, min(length(vec2(a, b - 90.0)) - 13.0, length(vec2(a - 90.0, b - 90.0)) - 13.0)));
      float home = 13.0 - r0, mound = 9.0 - rm;
      float dirt = edge(max(max(home, mound), min(skin, -inner)) + jit);
      float track = edge(15.0 - vT.x + jit);
      // 잔디: 깎은 자국(밝고 어두운 띠)과 잎의 결
      float cut = inner > 0.0 ? stripe(p.x, 0.52) : (stripe(a, 0.155) + stripe(b, 0.155)) * 0.5;
      vec3 grass = mix(vec3(0.165, 0.315, 0.105), vec3(0.245, 0.415, 0.145), 0.5 + 0.34 * cut);
      grass *= 0.80 + 0.26 * n3.g + 0.20 * n2.g; grass *= 0.68 + 0.64 * mix(n1.b, 0.5, clamp(dist / 260.0, 0.0, 0.9));
      grass = mix(grass, vec3(0.36, 0.38, 0.17), 0.30 * smoothstep(0.60, 0.80, n2.g) * smoothstep(0.45, 0.65, n3.r));
      // 흙: 고른 자국과 젖은 얼룩, 작은 알갱이
      float rake = texture2D(uNoise, vec2(rm / 9.0, atan(p.x, p.y - 60.5) * 0.63662)).g;
      vec3 clay = mix(vec3(0.50, 0.305, 0.185), vec3(0.665, 0.445, 0.285), 0.18 + 0.42 * n2.g + 0.30 * rake);
      clay *= 0.80 + 0.40 * n1.r; clay *= 0.88 + 0.24 * n3.g;
      clay = mix(clay, clay * 0.76, smoothstep(5.5, 2.0, length(vec2(ax - 3.1, p.y * 0.8))) * (0.35 + 0.65 * n1.g));      // 타석의 발자국
      clay = mix(clay, clay * 1.12, smoothstep(0.5, -0.5, mound) * 0.0 + smoothstep(0.0, 2.0, mound) * 0.8);
      vec3 cinder = vec3(0.50, 0.335, 0.225) * (0.80 + 0.22 * n2.g + 0.26 * n1.r);
      vec3 c = mix(grass, cinder, track);
      c = mix(c, clay, dirt);
      float rim = dirt * (1.0 - dirt) * 4.0; c *= 1.0 - 0.18 * rim;      // 잔디와 흙의 경계 그늘
      // 석회선
      float ln = edge(0.21 - abs(foul)) * step(4.3, r0) * edge(vT.x - 0.5);
      vec2 q = abs(vec2(ax - 3.225, p.y)) - vec2(1.975, 3.0); float bx = max(q.x, q.y);
      ln = max(ln, edge(0.12 - abs(bx)));
      ln = max(ln, edge(0.11 - abs(ax - 1.95)) * step(p.y, -3.0) * step(-8.0, p.y)); ln = max(ln, edge(0.11 - abs(p.y + 8.0)) * step(ax, 1.95));
      ln = max(ln, edge(0.14 - abs(b + 3.0)) * step(45.0, a) * step(a, 90.0));
      c = mix(c, vec3(0.93, 0.925, 0.90), ln * (0.74 + 0.26 * smoothstep(0.30, 0.55, n1.r)));
      // 대기석 동그라미
      float od = abs(length(vec2(ax - 37.0, p.y + 20.0)) - 2.6); c = mix(c, vec3(0.88), edge(0.16 - od) * 0.85);
      // 조명탑 빛: 가운데가 밝고 담장 쪽이 조금 어둡다
      float lit = 1.20 - 0.26 * smoothstep(120.0, 420.0, length(p - vec2(0.0, 110.0)));
      lit *= 0.80 + 0.20 * clamp(vT.x / 26.0, 0.0, 1.0);      // 담장 밑 그늘
      vec3 nn = normalize(vN); lit *= 1.0 + (nn.z - 1.0) * 1.2 - nn.y * 0.55;
      c *= lit * vec3(1.02, 1.01, 0.98);
      c = mix(c, vec3(0.20, 0.25, 0.36), clamp((dist - 150.0) / 2600.0, 0.0, 0.22));
      gl_FragColor = vec4(c * vC, 1.0);
    }`;

  /* 구조물. vT = (u, v, 재질): 0 색, 1 관중, 2 광고판, 3 스스로 빛나는 색, 4 띠 전광판, 5 하늘, 6 먼 건물, 7 콘크리트, 8 그물 */
  const FS_BUILD = HEAD + `
    uniform sampler2D uNoise; uniform sampler2D uCrowd; uniform sampler2D uSign; uniform vec3 uEye; uniform float uT; uniform float uCheer;
    varying vec3 vP; varying vec3 vN; varying vec3 vC; varying vec3 vT;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      float m = floor(vT.z + 0.5), dist = length(vP - uEye); vec3 c = vC;
      // 그림은 갈림길 밖에서 먼저 읽는다
      float row = floor(vT.y), f = fract(vT.y), seat = vT.x / 1.75 * (1.0 + mod(row, 50.0) * 0.0077) + row * 11.0, id = floor(seat);
      float h1 = hash(vec2(id, row)), hop = max(0.0, sin(uT * (8.0 + h1 * 2.5) + h1 * 20.0)) * uCheer * 0.30 + 0.018 * sin(uT * 1.7 + h1 * 40.0);
      vec3 people = texture2D(uCrowd, vec2(seat / 32.0, (mod(row * 7.0, 16.0) + clamp(f + hop, 0.02, 0.98)) / 16.0)).rgb;
      vec2 su = m > 3.5 ? vec2(vT.x / 150.0 - uT * 0.035, 0.53 + clamp(vT.y, 0.0, 1.0) * 0.19) : vec2(vT.x / 160.0, 0.01 + clamp(vT.y, 0.0, 1.0) * 0.47);
      vec3 sign = texture2D(uSign, su).rgb;
      vec3 nz = texture2D(uNoise, m > 4.5 && m < 5.5 ? vec2(vP.x / 5200.0 + uT * 0.0006, vP.z / 2300.0) : vec2(vP.x + vP.y, vP.z * 1.3 + vP.x * 0.2) / 23.0).rgb;
      if (m < 0.5) { c *= 0.90 + 0.20 * nz.g; }
      else if (m < 1.5) {
        float aisle = step(fract(vT.x / 58.0), 0.062);
        c = mix(people, vec3(0.44, 0.44, 0.46) * (0.75 + 0.35 * f), aisle) * vC;
        if (uCheer > 0.05 && hash(vec2(id, row + floor(uT * 7.0))) > 0.9982) c = vec3(1.0);      // 사진 찍는 불빛
      }
      else if (m < 2.5) { c = sign * vC * (0.92 + 0.12 * nz.g); }
      else if (m < 3.5) { c = vC; }
      else if (m < 4.5) { c = sign * 1.15; }
      else if (m < 5.5) {
        float e = clamp((vP.z - uEye.z) / 5200.0, -0.05, 1.5);
        c = mix(vec3(0.190, 0.215, 0.330), vec3(0.030, 0.050, 0.125), smoothstep(0.0, 0.55, e));
        c += vec3(0.22, 0.17, 0.12) * exp(-max(e, 0.0) * 9.0) * 0.55;
        c += vec3(0.055, 0.058, 0.075) * smoothstep(0.35, 0.90, nz.g) * (1.0 - smoothstep(0.25, 0.9, e));
      }
      else if (m < 6.5) {
        vec2 g = vec2(vT.x, vT.y) * vec2(1.0, 1.0), w = fract(g); float on = step(0.70, hash(floor(g) + vC.xy * 91.0));
        float win = step(0.22, w.x) * step(w.x, 0.78) * step(0.28, w.y) * step(w.y, 0.74);
        c = mix(vec3(0.085, 0.100, 0.165), mix(vec3(0.85, 0.66, 0.36), vec3(0.62, 0.72, 0.86), step(0.7, hash(floor(g) * 1.7))) * 0.50, win * on * 0.85);
      }
      else if (m < 7.5) { c *= 0.80 + 0.40 * nz.g; }
      else { vec2 w = abs(fract(vT.xy) - 0.5); if (max(w.x, w.y) < 0.38 && dist < 260.0) discard; c *= dist < 260.0 ? 1.0 : 0.7; }
      if (m < 2.5 || m > 6.5) c = mix(c, vec3(0.20, 0.25, 0.36), clamp((dist - 150.0) / 2600.0, 0.0, 0.22));
      gl_FragColor = vec4(c, 1.0);
    }`;

  /* ---------- 그림 만들기 ---------- */
  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  // 이어 붙여도 티가 안 나는 무늬: R 알갱이, G 구름, B 풀잎 결
  function noiseCanvas() {
    const N = 256, r = seeded(4242), cv = canvas(N, N), x = cv.getContext('2d'), im = x.createImageData(N, N);
    const layer = (n) => { const g = new Float32Array(n * n); for (let i = 0; i < n * n; i++) g[i] = r(); return (u, v) => { const a = u * n, b = v * n, i = Math.floor(a), j = Math.floor(b), s = a - i, t = b - j, p = s * s * (3 - 2 * s), q = t * t * (3 - 2 * t), at = (ii, jj) => g[(jj % n) * n + (ii % n)]; return (at(i, j) * (1 - p) + at(i + 1, j) * p) * (1 - q) + (at(i, j + 1) * (1 - p) + at(i + 1, j + 1) * p) * q; }; };
    const L = [5, 11, 23, 47, 97].map(layer), fine = layer(128), blade = new Float32Array(N * N).fill(0.42);
    for (let k = 0; k < 5200; k++) {      // 풀잎: 짧은 선을 여러 방향으로
      const a = -Math.PI / 2 + (r() - 0.5) * 1.5, l = 5 + r() * 10, v = 0.12 + r() * 0.76; let px = r() * N, py = r() * N;
      for (let q = 0; q < l; q++) { const ix = ((px | 0) % N + N) % N, iy = ((py | 0) % N + N) % N; blade[iy * N + ix] = v; px += Math.cos(a); py += Math.sin(a); }
    }
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const u = i / N, v = j / N, o = (j * N + i) * 4, cl = L[0](u, v) * 0.36 + L[1](u, v) * 0.28 + L[2](u, v) * 0.18 + L[3](u, v) * 0.11 + L[4](u, v) * 0.07;
      const g = Math.min(1, Math.max(0, (cl - 0.5) * 1.9 + 0.5)), gr = fine(u, v) * 0.5 + r() * 0.5;
      im.data[o] = gr * 255; im.data[o + 1] = g * 255; im.data[o + 2] = blade[j * N + i] * 255; im.data[o + 3] = 255;
    }
    x.putImageData(im, 0, 0); return cv;
  }
  // 앉아 있는 관중 512명 (32명 × 16줄)
  function crowdCanvas() {
    const cv = canvas(1024, 1024), x = cv.getContext('2d'), r = seeded(20270101);
    const shirts = ['#e9e7e1', '#dcdcdc', '#f2efe8', '#c9ccd2', '#23262e', '#2d3340', '#1f2f57', '#274a8a', '#a32a30', '#c4473a', '#d98232', '#2f6e5d', '#5d4a86', '#8a8f98', '#6d5b4b', '#b9a88c', '#3f4652', '#d9c24f', '#7fa3c7', '#c98fa0'];
    const skins = ['#e3b894', '#d8a983', '#ecc6a5', '#c99570'], hairs = ['#15110f', '#1f1815', '#2b201a', '#3c2a1f'];
    const pick = (a) => a[Math.floor(r() * a.length)];
    for (let j = 0; j < 16; j++) for (let i = 0; i < 32; i++) {
      x.save(); x.beginPath(); x.rect(i * 32, j * 64, 32, 64); x.clip(); x.translate(i * 32, j * 64);
      x.fillStyle = '#1b2233'; x.fillRect(0, 0, 32, 64);
      const sg = x.createLinearGradient(0, 22, 0, 64); sg.addColorStop(0, '#2f4f86'); sg.addColorStop(1, '#1d3259'); x.fillStyle = sg; x.fillRect(2.5, 24, 27, 40);      // 의자
      if (r() > 0.09) {
        const dx = (r() - 0.5) * 4, dy = r() * 6, s = pick(shirts), sk = pick(skins), hr = pick(hairs), up = r() < 0.13;
        x.translate(16 + dx, dy);
        x.fillStyle = s; x.beginPath(); x.moveTo(-13, 64); x.lineTo(-12.5, 32); x.quadraticCurveTo(-11, 25, -4, 24); x.lineTo(4, 24); x.quadraticCurveTo(11, 25, 12.5, 32); x.lineTo(13, 64); x.fill();
        const g = x.createLinearGradient(-13, 0, 13, 0); g.addColorStop(0, 'rgba(0,0,0,.36)'); g.addColorStop(0.35, 'rgba(0,0,0,0)'); g.addColorStop(0.7, 'rgba(0,0,0,.05)'); g.addColorStop(1, 'rgba(0,0,0,.42)'); x.fillStyle = g; x.fillRect(-14, 23, 28, 42);
        x.fillStyle = 'rgba(0,0,0,.30)'; x.fillRect(-14, 50, 28, 16);
        x.strokeStyle = up ? sk : s; x.lineWidth = 5; x.lineCap = 'round';
        if (up) { x.beginPath(); x.moveTo(-11, 31); x.lineTo(-13, 15); x.moveTo(11, 31); x.lineTo(12.5, 14); x.stroke(); if (r() < 0.6) { x.strokeStyle = pick(['#f4f4f4', '#ffd34d', '#ff6a5a', '#6fb7ff']); x.lineWidth = 3.4; x.beginPath(); x.moveTo(-13, 14); x.lineTo(-9, 1); x.moveTo(12.5, 13); x.lineTo(9, 0); x.stroke(); } }      // 응원 막대
        else { x.fillStyle = sk; x.beginPath(); x.ellipse(-5, 49, 3.2, 2.6, 0, 0, TAU); x.ellipse(5, 49, 3.2, 2.6, 0, 0, TAU); x.fill(); }
        x.fillStyle = sk; x.fillRect(-2.6, 19, 5.2, 6);
        x.fillStyle = hr; x.beginPath(); x.ellipse(0, 12.5, 7.2, 8, 0, 0, TAU); x.fill(); if (r() < 0.35) x.fillRect(-7, 12, 14, 13);
        x.fillStyle = sk; x.beginPath(); x.ellipse(0, 14.5, 5.7, 7, 0, 0, TAU); x.fill();
        x.fillStyle = 'rgba(30,15,10,.55)'; x.fillRect(-3.6, 13, 2.3, 1.3); x.fillRect(1.3, 13, 2.3, 1.3); x.fillRect(-1.6, 18, 3.2, 1);
        if (r() < 0.38) { x.fillStyle = pick(['#1f2f57', '#a32a30', '#20232b', '#e6e6e6', '#d98232', '#2f6e5d']); x.beginPath(); x.ellipse(0, 9.6, 7.2, 5.4, 0, Math.PI, TAU); x.fill(); x.fillRect(-7.6, 9, 15.2, 2.1); }
        else { x.fillStyle = hr; x.beginPath(); x.ellipse(0, 9, 6.6, 4.4, 0, Math.PI, TAU); x.fill(); }
      }
      x.restore();
    }
    return cv;
  }
  // 담장 광고판(위 절반)과 띠 전광판(가운데)
  function paintSign(cv) {
    const x = cv.getContext('2d'), F = '"Black Han Sans", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillStyle = '#06080f'; x.fillRect(0, 0, 2048, 256);
    const P = [['카드 야구 리그', '#12402f', '#f3efe2'], ['서울 스카이즈', '#173f86', '#ffffff'], ['PLAY BALL!', '#eceae3', '#12402f'], ['광주 돌핀즈', '#0f6a62', '#ffffff'], ['대구 타이거즈', '#b85f1c', '#fff4e2'], ['선수팩 한 장, 승리 한 번', '#12402f', '#ffd34d'], ['부산 킹즈', '#8e1f2b', '#ffffff'], ['대전 사이언즈', '#4b2f8c', '#ffffff']];
    P.forEach(([s, bg, fg], i) => {
      x.fillStyle = bg; x.fillRect(i * 256, 0, 256, 126); x.fillStyle = 'rgba(0,0,0,.25)'; x.fillRect(i * 256, 0, 2, 126); x.fillRect(i * 256, 112, 256, 14);
      x.save(); x.translate(i * 256 + 128, 60); x.font = '56px ' + F; const w = x.measureText(s).width; if (w > 226) x.scale(226 / w, 1); x.fillStyle = fg; x.fillText(s, 0, 0); x.restore();
    });
    const g = x.createLinearGradient(0, 130, 2048, 130); g.addColorStop(0, '#0b2c66'); g.addColorStop(0.5, '#123f8c'); g.addColorStop(1, '#0b2c66'); x.fillStyle = g; x.fillRect(0, 128, 2048, 64);
    x.font = '40px ' + F; x.fillStyle = '#ffe9a6'; for (let i = 0; i < 4; i++) { x.fillText(i % 2 ? 'PLAY BALL' : '카드 야구 리그', 256 + i * 512, 161); x.fillRect(i * 512 - 20, 152, 40, 16); }
    return cv;
  }

  /* ---------- 모양 ---------- */
  function Mesh() {
    const a = [], api = {
      a,
      v(p, n, c, t) { a.push(p[0], p[1], p[2], n[0], n[1], n[2], c[0], c[1], c[2], t[0], t[1], t[2]); },
      // 네 꼭짓점, 아래 두 점의 색 · 위 두 점의 색, 재질, 꼭짓점마다의 그림 자리
      q(p, q, r, s, c, m, uv, c2) {
        const ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2], wx = s[0] - p[0], wy = s[1] - p[1], wz = s[2] - p[2];
        let n = [uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx]; const l = Math.hypot(...n) || 1; n = n.map((k) => k / l);
        const d = c2 || c, U = uv || [[0, 0], [1, 0], [1, 1], [0, 1]], T = U.map((k) => [k[0], k[1], m || 0]);
        api.v(p, n, c, T[0]); api.v(q, n, c, T[1]); api.v(r, n, d, T[2]); api.v(p, n, c, T[0]); api.v(r, n, d, T[2]); api.v(s, n, d, T[3]);
      },
      box(x0, y0, z0, x1, y1, z1, c, top) {
        const d = c.map((k) => k * 0.72);
        api.q([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], c); api.q([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], d);
        api.q([x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1], d); api.q([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], d);
        api.q([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], top || c);
      },
    };
    return api;
  }
  // 홈에서 담장까지: 62도 밖(파울 지역)과 포수 뒤도 이어서 한 바퀴를 두른다
  const SIDE = [[62, 170.6], [76, 130], [90, 112], [112, 92], [135, 80], [158, 71], [180, 68]];
  function rim(d) {
    const a = Math.abs(d); if (a <= 62) return Field.bound(d) + 2;
    for (let i = 0; i < SIDE.length - 1; i++) { const [a0, r0] = SIDE[i], [a1, r1] = SIDE[i + 1]; if (a <= a1) return r0 + (r1 - r0) * (a - a0) / (a1 - a0); }
    return 68;
  }

  function build() {
    const at = (d, o, z) => { const q = Field.polar(d, rim(d) + o); return [q[0], q[1], z]; }, W1 = [1, 1, 1], UPV = [0, 0, 1];
    const STEP = 3, D = []; for (let d = -180; d <= 180; d += STEP) D.push(d);
    const arc = [0]; for (let i = 1; i < D.length; i++) { const p = at(D[i - 1], 0, 0), q = at(D[i], 0, 0); arc.push(arc[i - 1] + Math.hypot(q[0] - p[0], q[1] - p[1])); }
    const wallH = (d) => { const a = Math.abs(d); return a <= 47 ? 10 : a >= 64 ? 4.5 : 10 - 5.5 * (a - 47) / 17; };

    // 바닥
    const g = Mesh();
    for (let i = 0; i < D.length - 1; i++) {
      const a = D[i], b = D[i + 1], R = (d, k) => { const r = rim(d), q = Field.polar(d, k === 0 ? 0 : k === 1 ? r - 32 : r); return [[q[0], q[1], 0], [k === 0 ? r : k === 1 ? 32 : 0, 0, 0]]; };
      const t = (p, q, r) => [p, q, r].forEach((k) => g.v(k[0], UPV, W1, k[1]));
      t(R(a, 0), R(a, 1), R(b, 1)); t(R(a, 1), R(a, 2), R(b, 2)); t(R(a, 1), R(b, 2), R(b, 1));
    }
    // 마운드 (높이는 그릴 때 정한다)
    const mo = Mesh(), prof = [[9, 0], [8, 0.10], [6.5, 0.36], [5, 0.66], [3.6, 0.92], [2.6, 1], [0, 1]], NS = 40;
    for (let j = 0; j < prof.length - 1; j++) for (let i = 0; i < NS; i++) {
      const P = (jj, ii) => { const [r, z] = prof[jj], t = ii / NS * TAU, k0 = prof[Math.max(0, jj - 1)], k1 = prof[Math.min(prof.length - 1, jj + 1)], sl = (k1[1] - k0[1]) / ((k0[0] - k1[0]) || 1); return [[Math.cos(t) * r, 60.5 + Math.sin(t) * r, z], [Math.cos(t) * sl, Math.sin(t) * sl, 1]]; };
      const t = (p, q, r) => [p, q, r].forEach((k) => mo.v(k[0], k[1], W1, [200, 0, 0]));
      t(P(j, i), P(j, i + 1), P(j + 1, i + 1)); t(P(j, i), P(j + 1, i + 1), P(j + 1, i));
    }

    // 하늘과 먼 도시 (깊이를 따지지 않고 맨 먼저 그린다)
    const k = Mesh(), r = seeded(77);
    k.q([-12000, 5200, -500], [12000, 5200, -500], [12000, 5200, 12000], [-12000, 5200, 12000], W1, 5);
    k.q([-12000, -900, -1], [12000, -900, -1], [12000, 5200, -1], [-12000, 5200, -1], [0.07, 0.085, 0.14], 3);
    for (let i = 0; i < 70; i++) { const x = (r() * 2 - 1) * 6000, z = 1500 + r() * 3600, s = 4 + r() * 5, a = 0.30 + r() * 0.5; k.q([x - s, 5190, z - s], [x + s, 5190, z - s], [x + s, 5190, z + s], [x - s, 5190, z + s], [a, a, a * 1.05], 3); }
    for (let n = 0; n < 2; n++) for (let x = -3600; x < 3600;) { const w = 90 + r() * 190, h = (n ? 110 : 190) + r() * r() * (n ? 190 : 330), y = n ? 2500 : 3100, c = [r(), r(), 0]; k.q([x, y, -5], [x + w, y, -5], [x + w, y, h], [x, y, h], c, 6, [[0, 0], [Math.round(w / 17), 0], [Math.round(w / 17), Math.round(h / 19)], [0, Math.round(h / 19)]]); x += w + r() * 90; }

    // 담장 · 관중석
    const s = Mesh(), CON = [0.40, 0.41, 0.44], EYE = [0.055, 0.125, 0.085], up0 = 31, up1 = 128;
    const rowUV = (i, row) => [[arc[i], row + 0.98], [arc[i + 1], row + 0.98], [arc[i + 1], row + 0.02], [arc[i], row + 0.02]];
    const shade = (v) => [v, v, v * 1.02];
    for (let i = 0; i < D.length - 1; i++) {
      const a = D[i], b = D[i + 1], m = Math.abs((a + b) / 2), eye = m < 8, ha = wallH(a), hb = wallH(b), dug = m > 98 && m < 130;
      // 담장
      if (dug) { s.q(at(a, 0, 0), at(b, 0, 0), at(b, 0, 3.6), at(a, 0, 3.6), [0.035, 0.04, 0.055]); s.q(at(a, -1.5, 3.6), at(b, -1.5, 3.6), at(b, -1.5, 4.8), at(a, -1.5, 4.8), [0.15, 0.24, 0.42]); s.q(at(a, -1.5, 4.8), at(b, -1.5, 4.8), at(b, 7, 4.8), at(a, 7, 4.8), [0.19, 0.27, 0.42], 7); }
      else if (m < 62 && !eye) s.q(at(a, 0, 0), at(b, 0, 0), at(b, 0, hb - 0.5), at(a, 0, ha - 0.5), shade(0.50), 2, [[arc[i], 1], [arc[i + 1], 1], [arc[i + 1], 0], [arc[i], 0]], shade(0.66));
      else s.q(at(a, 0, 0), at(b, 0, 0), at(b, 0, hb - 0.5), at(a, 0, ha - 0.5), eye ? [0.06, 0.17, 0.115] : [0.06, 0.19, 0.14], 0, null, eye ? [0.075, 0.21, 0.145] : [0.085, 0.25, 0.185]);
      if (!dug) { const yl = m < 46 ? [0.93, 0.76, 0.16] : [0.10, 0.22, 0.17]; s.q(at(a, 0, ha - 0.5), at(b, 0, hb - 0.5), at(b, 0, hb), at(a, 0, ha), yl); s.q(at(a, 0, ha), at(b, 0, hb), at(b, 1.2, hb), at(a, 1.2, ha), yl.map((q) => q * 0.85)); }
      s.q(at(a, 1.2, ha), at(b, 1.2, hb), at(b, 7, hb), at(a, 7, ha), [0.27, 0.28, 0.31], 7);
      // 아래층 24줄
      const NL = 24;
      if (eye) { s.q(at(a, 7, ha), at(b, 7, hb), at(b, 72, 46), at(a, 72, 46), EYE, 0, null, EYE.map((q) => q * 0.75)); }      // 중견수 뒤는 공이 잘 보이게 비워 둔다
      else for (let j = 0; j < NL; j++) {
        const o = 7 + j * 2.7, za = ha + 1 + j * (57 - ha) / NL, zb = hb + 1 + j * (57 - hb) / NL, L = 1.02 - 0.40 * Math.pow(j / NL, 1.3);
        s.q(at(a, o, za - 2.1), at(b, o, zb - 2.1), at(b, o, zb), at(a, o, za), [0.17 * L, 0.18 * L, 0.21 * L], 7);
        s.q(at(a, o, za), at(b, o, zb), at(b, o + 2.0, zb + 3.1), at(a, o + 2.0, za + 3.1), shade(L), 1, rowUV(i, j));
        s.q(at(a, o, za), at(b, o, zb), at(b, o + 2.7, zb), at(a, o + 2.7, za), [0.20 * L, 0.21 * L, 0.24 * L], 7);
      }
      const hasUp = m > up0 && m < up1, dz = m < 10 ? 14 : 0;
      // 뒷벽과 난간
      s.q(at(a, 72, 52 - dz), at(b, 72, 52 - dz), at(b, 72, 66 - dz), at(a, 72, 66 - dz), CON.map((q) => q * 0.5), 7, null, CON.map((q) => q * 0.36));
      if (!hasUp) { s.q(at(a, 72, 66 - dz), at(b, 72, 66 - dz), at(b, 82, 66 - dz), at(a, 82, 66 - dz), CON, 7); s.q(at(a, 82, 0), at(b, 82, 0), at(b, 82, 69 - dz), at(a, 82, 69 - dz), CON.map((q) => q * 0.45), 7); }
      else {
        // 위층: 띠 전광판 → 20줄 → 지붕
        s.q(at(a, 58, 65), at(b, 58, 65), at(b, 58, 70.5), at(a, 58, 70.5), W1, 4, [[arc[i], 1], [arc[i + 1], 1], [arc[i + 1], 0], [arc[i], 0]]);
        s.q(at(a, 58, 65), at(b, 58, 65), at(b, 80, 65), at(a, 80, 65), [0.11, 0.115, 0.135], 7);
        s.q(at(a, 58, 70.5), at(b, 58, 70.5), at(b, 58, 73), at(a, 58, 73), CON, 7); s.q(at(a, 58, 73), at(b, 58, 73), at(b, 61, 73), at(a, 61, 73), CON, 7);
        for (let j = 0; j < 20; j++) {
          const o = 61 + j * 2.6, z = 73 + j * 2.45, L = 0.86 - 0.42 * (j / 20);
          s.q(at(a, o, z - 2.5), at(b, o, z - 2.5), at(b, o, z), at(a, o, z), [0.16 * L, 0.17 * L, 0.20 * L], 7);
          s.q(at(a, o, z), at(b, o, z), at(b, o + 1.9, z + 3.1), at(a, o + 1.9, z + 3.1), shade(L), 1, rowUV(i, 50 + j));
          s.q(at(a, o, z), at(b, o, z), at(b, o + 2.6, z), at(a, o + 2.6, z), [0.19 * L, 0.20 * L, 0.23 * L], 7);
        }
        s.q(at(a, 114, 118), at(b, 114, 118), at(b, 114, 142), at(a, 114, 142), CON.map((q) => q * 0.40), 7, null, CON.map((q) => q * 0.25));
        s.q(at(a, 80, 147), at(b, 80, 147), at(b, 118, 141), at(a, 118, 141), [0.30, 0.31, 0.34], 7, null, [0.15, 0.155, 0.18]);
        s.q(at(a, 80, 147), at(b, 80, 147), at(b, 80, 150), at(a, 80, 150), [0.66, 0.67, 0.70], 7); s.q(at(a, 80, 150), at(b, 80, 150), at(b, 118, 144), at(a, 118, 144), [0.22, 0.23, 0.27], 7);
        s.q(at(a + STEP * 0.15, 79.8, 147.5), at(b - STEP * 0.15, 79.8, 147.5), at(b - STEP * 0.15, 79.8, 148.9), at(a + STEP * 0.15, 79.8, 148.9), [1, 0.97, 0.88], 3);      // 지붕 끝 조명
        if (i % 4 === 0) { const p = at(a, 112, 0); s.box(p[0] - 1.2, p[1] - 1.2, 110, p[0] + 1.2, p[1] + 1.2, 143, CON.map((q) => q * 0.8)); }
      }
    }
    [-9, 9].forEach((d) => { s.q(at(d, 7, 11), at(d, 72, 46), at(d, 72, 66), at(d, 7, 14), CON.map((q) => q * 0.42), 7); s.q(at(d, 72, 50), at(d, 82, 50), at(d, 82, 69), at(d, 72, 69), CON.map((q) => q * 0.5), 7); });
    // 위층 끝 벽
    [-up1, -up0, up0, up1].forEach((e) => { const d = D.reduce((p, q) => (Math.abs(q - e) < Math.abs(p - e) ? q : p)), C = CON.map((q) => q * 0.62); s.q(at(d, 58, 62), at(d, 118, 62), at(d, 118, 124), at(d, 58, 73), C, 7); s.q(at(d, 113, 118), at(d, 118, 118), at(d, 118, 144), at(d, 113, 144), C, 7); });
    // 베이스 · 홈플레이트
    const WH = [0.95, 0.95, 0.94], WS = [0.74, 0.74, 0.75];
    [[63.64, 63.64], [0, 127.28], [-63.64, 63.64]].forEach(([bx, by]) => { const h = 1.15, t = [[bx, by - h], [bx + h, by], [bx, by + h], [bx - h, by]]; s.q(...t.map((q) => [q[0], q[1], 0.3]), WH); t.forEach((q, i) => { const n = t[(i + 1) % 4]; s.q([q[0], q[1], 0], [n[0], n[1], 0], [n[0], n[1], 0.3], [q[0], q[1], 0.3], WS); }); });
    s.q([-0.71, 0.05, 0.03], [0.71, 0.05, 0.03], [0.71, 0.75, 0.03], [-0.71, 0.75, 0.03], WH); s.q([-0.71, 0.05, 0.03], [0, -0.66, 0.03], [0, -0.66, 0.03], [0.71, 0.05, 0.03], WH);
    // 파울 폴과 그물
    [-45, 45].forEach((d) => { const q = Field.polar(d, rim(d)), y = [0.96, 0.80, 0.14], sg = d > 0 ? -1 : 1; s.box(q[0] - 0.45, q[1] - 0.45, 0, q[0] + 0.45, q[1] + 0.45, 62, y); s.q([q[0], q[1], 14], [q[0] + sg * 4, q[1] + 0.5, 14], [q[0] + sg * 4, q[1] + 0.5, 60], [q[0], q[1], 60], y, 8, [[0, 0], [3, 0], [3, 34], [0, 34]]); });
    // 조명탑
    const lamps = [];
    [[-52, 128, 190], [-23, 88, 126], [23, 88, 126], [52, 128, 190]].forEach(([d, o, top]) => {
      const q = Field.polar(d, rim(d) + o), l = Math.hypot(q[0], q[1]), tx = q[1] / l, ty = -q[0] / l, pt = (u, z, f) => [q[0] + tx * u - q[0] / l * (f || 0), q[1] + ty * u - q[1] / l * (f || 0), z], ST = [0.34, 0.36, 0.41];
      const bar = (u0, z0, u1, z1, w) => { const dx = u1 - u0, dz = z1 - z0, L = Math.hypot(dx, dz), nx = -dz / L * w, nz = dx / L * w; s.q(pt(u0 - nx, z0 - nz), pt(u1 - nx, z1 - nz), pt(u1 + nx, z1 + nz), pt(u0 + nx, z0 + nz), ST); };
      const zb = top - 26; bar(-5, 30, -3.2, zb, 0.75); bar(5, 30, 3.2, zb, 0.75); for (let z = 40, e = 1; z < zb - 8; z += 11, e = -e) bar(-4.4 * e, z, 4.4 * e, z + 11, 0.32);
      s.q(pt(-20, zb), pt(20, zb), pt(20, top), pt(-20, top), [0.13, 0.14, 0.17]);
      for (let i = 0; i < 8; i++) for (let j = 0; j < 5; j++) { const u = -17.5 + i * 5, z = zb + 2.8 + j * 5.1, R = 1.95, n = 8; for (let e = 0; e < n; e++) { const a0 = e / n * TAU, a1 = (e + 1) / n * TAU, c = pt(u, z, 0.7), p = pt(u + Math.cos(a0) * R, z + Math.sin(a0) * R, 0.7), w = pt(u + Math.cos(a1) * R, z + Math.sin(a1) * R, 0.7); s.v(c, UPV, [1, 1, 0.98], [0, 0, 3]); s.v(p, UPV, [1, 0.96, 0.82], [0, 0, 3]); s.v(w, UPV, [1, 0.96, 0.82], [0, 0, 3]); } }
      lamps.push({ c: pt(0, (zb + top) / 2, 3), X: [tx * 92, ty * 92, 0] });
    });
    // 전광판 틀
    const DK = [0.085, 0.095, 0.125]; s.box(-70, 485, 59, 70, 492, 110, DK, [0.2, 0.21, 0.25]); [-50, 0, 50].forEach((x) => s.box(x - 2.2, 486, 0, x + 2.2, 490, 60, [0.24, 0.25, 0.29]));
    s.q([-70, 484.8, 106.2], [70, 484.8, 106.2], [70, 484.8, 109.6], [-70, 484.8, 109.6], [0.17, 0.30, 0.55], 0);
    return { ground: g.a, mound: mo.a, back: k.a, solid: s.a, lamps };
  }

  /* gl3.js 의 create() 마다 하나씩. draw(vp, c, s): c = Field.cam, s = { time, cheer, mound } */
  let data = null, cvs = null;
  function attach(gl, sh) {
    const der = !!gl.getExtension('OES_standard_derivatives'), an = gl.getExtension('EXT_texture_filter_anisotropic');
    const program = (fs) => {
      const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
      ['aPos', 'aNor', 'aCol', 'aTex'].forEach((k, i) => gl.bindAttribLocation(p, i, k)); gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      const u = {}; ['uVP', 'uZ', 'uEye', 'uT', 'uCheer', 'uNoise', 'uCrowd', 'uSign'].forEach((k) => { u[k] = gl.getUniformLocation(p, k); }); return { p, u };
    };
    const pg = program(FS_GROUND(der)), pb = program(FS_BUILD);
    if (!data) data = build();
    if (!cvs) cvs = { noise: noiseCanvas(), crowd: crowdCanvas(), sign: paintSign(canvas(2048, 256)) };
    const mesh = (a) => { const m = { b: gl.createBuffer(), n: a.length / 12 }; gl.bindBuffer(gl.ARRAY_BUFFER, m.b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(a), gl.STATIC_DRAW); return m; };
    const G = { ground: mesh(data.ground), mound: mesh(data.mound), back: mesh(data.back), solid: mesh(data.solid) };
    const upload = (cv, t) => {
      t = t || gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv); gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(an.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
      return t;
    };
    const T = { noise: upload(cvs.noise), crowd: upload(cvs.crowd), sign: upload(cvs.sign) };
    let fresh = false;      // 글꼴이 늦게 오면 광고판 글자를 다시 쓴다
    if (document.fonts && document.fonts.load) document.fonts.load('56px "Black Han Sans"', '카드 야구').then(() => { fresh = true; }).catch(() => {});
    const bindT = (i, t) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); };
    const put = (m) => { gl.bindBuffer(gl.ARRAY_BUFFER, m.b); for (let i = 0; i < 4; i++) gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 48, i * 12); gl.drawArrays(gl.TRIANGLES, 0, m.n); };
    const use = (q, vp, c, s) => {
      gl.useProgram(q.p); gl.uniformMatrix4fv(q.u.uVP, false, vp); gl.uniform3f(q.u.uEye, c.X || 0, -c.D, c.H); gl.uniform1f(q.u.uZ, 1); gl.uniform1i(q.u.uNoise, 1);
      if (q.u.uT) { gl.uniform1f(q.u.uT, (s.time || 0) % 1000); gl.uniform1f(q.u.uCheer, s.cheer || 0); gl.uniform1i(q.u.uCrowd, 2); gl.uniform1i(q.u.uSign, 3); }
    };
    return {
      lamps: data.lamps,
      draw(vp, c, s) {
        if (fresh) { fresh = false; paintSign(cvs.sign); gl.activeTexture(gl.TEXTURE3); upload(cvs.sign, T.sign); }
        bindT(1, T.noise); bindT(2, T.crowd); bindT(3, T.sign); gl.activeTexture(gl.TEXTURE0); gl.enableVertexAttribArray(3);
        gl.disable(gl.DEPTH_TEST); use(pb, vp, c, s); put(G.back);
        use(pg, vp, c, s); put(G.ground); const mh = 0.8 * (s.mound == null ? 0 : s.mound); if (mh > 0.02) { gl.uniform1f(pg.u.uZ, mh); put(G.mound); }
        gl.enable(gl.DEPTH_TEST); use(pb, vp, c, s); put(G.solid);
        gl.disableVertexAttribArray(3);
      },
    };
  }
  return { attach };
})();
