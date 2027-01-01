/* 팀 유니폼: 색과 무늬를 정하고, 3D 모델에 입힐 천 그림과 글자 그림을 그린다.
   도안은 이 게임의 가상 팀을 위해 새로 만든 것이다 (실제 구단의 유니폼을 본뜨지 않는다).
   그림의 자리는 models/suit.jpg 와 같은 옷본(1024 × 1024): 왼쪽 위 앞판, 그 옆 뒤판, 오른쪽 위 소매 둘, 아래 바지 두 짝 */
const Uniform = (() => {
  const KIT = {
    // 흰 바탕에 하늘색 세로줄, 남색 글자
    seoul: { body: '#f7f9fc', sleeve: '#f7f9fc', pants: '#f7f9fc', pin: '#7fbdf0', pantPin: true, pipe: '#0e2c6c', cuff: ['#0e2c6c', '#3aa6ff'], side: null, belt: '#0e2c6c', word: 'SKIES', ltr: '#0e2c6c', edge: '#3aa6ff', num: '#0e2c6c', under: '#0e2c6c', mitts: '#1f5fb4', shoe: '#e9edf5', cap: '#0e2c6c', brim: '#3aa6ff', logo: '#ffffff', mark: 'cloud' },
    // 청록 윗옷, 소매와 옆구리에 물결, 흰 바지
    gwangju: { body: '#0fa598', sleeve: '#0fa598', pants: '#f4f7f6', pipe: '#ffffff', cuff: ['#07485a', '#ffffff'], side: '#0fa598', belt: '#07485a', word: 'DOLPHINS', ltr: '#ffffff', edge: '#07485a', num: '#ffffff', under: '#07485a', mitts: '#e8f6f4', shoe: '#1d4450', cap: '#07485a', brim: '#14c6b4', logo: '#eafffa', mark: 'wave' },
    // 주황 몸판에 검은 소매, 어깨에 줄무늬, 크림색 바지
    daegu: { body: '#f47a16', sleeve: '#1d1916', raglan: true, pants: '#f6efdf', pipe: '#1d1916', cuff: ['#f47a16'], side: '#1d1916', side2: '#f47a16', belt: '#1d1916', word: 'TIGERS', ltr: '#1d1916', edge: '#fff1d6', num: '#1d1916', under: '#1d1916', mitts: '#2b2622', shoe: '#2a2624', cap: '#1b1512', brim: '#ff8a1c', logo: '#fff1d6', mark: 'claw' },
    // 진홍 윗옷에 금색 글자와 금색 줄, 크림색 바지
    busan: { body: '#b8172c', sleeve: '#b8172c', pants: '#f7f0e2', pipe: '#ffd866', cuff: ['#ffd866', '#4b0b17', '#ffd866'], side: '#b8172c', side2: '#e0b23c', belt: '#4b0b17', word: 'KINGS', ltr: '#ffd866', edge: '#4b0b17', num: '#ffd866', under: '#4b0b17', mitts: '#c9a13a', shoe: '#3b1219', cap: '#4b0b17', brim: '#e3273f', logo: '#ffd866', mark: 'crown' },
    // 보라 윗옷에 짙은 옆판과 연두 줄, 연회색 바지
    daejeon: { body: '#6a3fd0', sleeve: '#6a3fd0', panel: '#23124f', pants: '#e3e4ea', pipe: '#baff4d', cuff: ['#23124f', '#baff4d'], side: '#23124f', side2: '#9be02f', belt: '#23124f', word: 'SCIENZ', ltr: '#ffffff', edge: '#23124f', num: '#baff4d', under: '#23124f', mitts: '#a9ec42', shoe: '#2b2342', cap: '#23124f', brim: '#8c5cf7', logo: '#baff4d', mark: 'atom' },
  };
  const of = (T) => KIT[T.id] || { body: T.c1, sleeve: T.c1, pants: '#f3f1ea', pipe: T.c3, cuff: [T.c2], belt: T.c2, word: T.abbr, ltr: T.c3, edge: T.c2, num: T.c3, under: T.c2, mitts: '#f2f2f2', shoe: '#33333f', cap: T.c2, brim: T.c1, logo: T.c3 };
  const FONT = '"Black Han Sans", "Arial Black", "Apple SD Gothic Neo", sans-serif';
  let ready = false;
  try { document.fonts.load('40px "Black Han Sans"', '0123456789ABCDEGHIJKLNOPRSTUWZ카드야구구름통신별빛우유파도식품산호전자불꽃버거능금마트갈매기항공금빛어묵로봇연구소은하전자' + (typeof ALL_CARDS === 'undefined' ? '' : ALL_CARDS.map((c) => c.name).join(''))).then((f) => { ready = f.length > 0; }); } catch (e) { /* 글꼴이 없으면 기본 글꼴 */ }
  const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

  /* ---------- 마크 ----------
     팀 엠블럼 다섯과 후원사 마크는 모두 이 게임을 위해 새로 그린 것이다. 후원사는 지어낸 이름이다 (실제 회사가 아니다) */
  const INFO = {
    seoul: { city: 'SEOUL', nick: 'SKIES', ads: [['구름통신', '#0e2c6c', '#ffffff', 'cloud'], ['별빛우유', '#ffffff', '#1b6fd6', 'star']] },
    gwangju: { city: 'GWANGJU', nick: 'DOLPHINS', ads: [['파도식품', '#ffffff', '#0b6a78', 'wave'], ['산호전자', '#ff6f61', '#ffffff', 'bolt']] },
    daegu: { city: 'DAEGU', nick: 'TIGERS', ads: [['불꽃버거', '#c62a1b', '#fff1d6', 'flame'], ['능금마트', '#fff1d6', '#a51f1f', 'apple']] },
    busan: { city: 'BUSAN', nick: 'KINGS', ads: [['갈매기항공', '#ffffff', '#123f7a', 'bird'], ['금빛어묵', '#ffd866', '#4b0b17', 'star']] },
    daejeon: { city: 'DAEJEON', nick: 'SCIENZ', ads: [['로봇연구소', '#baff4d', '#23124f', 'gear'], ['은하전자', '#ffffff', '#6a3fd0', 'orbit']] },
  };
  const poly0 = (x, pts, col) => { x.beginPath(); pts.forEach((q, i) => (i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1]))); x.closePath(); if (col) { x.fillStyle = col; x.fill(); } };
  const starPts = (cx, cy, r, n = 5) => Array.from({ length: n * 2 }, (_, i) => { const a = -Math.PI / 2 + i * Math.PI / n, q = i % 2 ? r * 0.45 : r; return [cx + Math.cos(a) * q, cy + Math.sin(a) * q]; });
  function arcText(x, str, r, mid, px, col, flip) {
    x.save(); x.font = px + 'px ' + FONT; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = col;
    const ws = [...str].map((c) => x.measureText(c).width + px * 0.12), tot = ws.reduce((a, b) => a + b, 0); let q = -tot / 2;
    [...str].forEach((c, i) => { const a = mid + (flip ? -1 : 1) * (q + ws[i] / 2) / r; x.save(); x.rotate(a); x.translate(0, -r); if (flip) x.rotate(Math.PI); x.fillText(c, 0, 0); x.restore(); q += ws[i]; }); x.restore();
  }
  // 팀의 상징 그림 (가운데 그림만, 반지름 50 안)
  function symbol(x, id) {
    x.lineJoin = 'round'; x.lineCap = 'round';
    if (id === 'seoul') {      // 구름 위로 솟은 해와 날개 달린 S
      x.fillStyle = '#ffd23f'; x.beginPath(); x.arc(0, -8, 22, 0, 7); x.fill();
      x.strokeStyle = '#ffd23f'; x.lineWidth = 5; for (let i = 0; i < 7; i++) { const a = -Math.PI + i * Math.PI / 6; x.beginPath(); x.moveTo(Math.cos(a) * 28, -8 + Math.sin(a) * 28); x.lineTo(Math.cos(a) * 37, -8 + Math.sin(a) * 37); x.stroke(); }
      x.fillStyle = '#ffffff'; [[-27, 16, 13], [-10, 7, 17], [13, 9, 15], [29, 17, 12]].forEach(([a, b, c]) => { x.beginPath(); x.arc(a, b, c, 0, 7); x.fill(); }); x.beginPath(); x.roundRect(-39, 13, 79, 17, 8); x.fill();
      x.fillStyle = '#0e2c6c'; x.font = '32px ' + FONT; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('S', 0, 15);
    }
    if (id === 'gwangju') {      // 물결 위로 뛰는 돌고래
      x.fillStyle = '#eafffa'; x.beginPath(); x.moveTo(-36, 16); x.bezierCurveTo(-32, -18, -4, -38, 20, -22); x.bezierCurveTo(27, -18, 32, -12, 42, -8); x.bezierCurveTo(36, -3, 28, -3, 22, -4); x.bezierCurveTo(8, -6, -8, -2, -18, 12); x.bezierCurveTo(-20, 16, -19, 21, -12, 27); x.bezierCurveTo(-22, 27, -28, 24, -31, 21); x.bezierCurveTo(-37, 23, -43, 23, -48, 18); x.bezierCurveTo(-42, 18, -38, 18, -36, 16); x.fill();
      x.beginPath(); x.moveTo(-8, -26); x.bezierCurveTo(-10, -36, -16, -42, -24, -44); x.bezierCurveTo(-22, -34, -24, -26, -22, -18); x.fill(); x.beginPath(); x.moveTo(6, -6); x.bezierCurveTo(4, 4, -2, 10, -8, 12); x.bezierCurveTo(-8, 4, -8, 0, -6, -5); x.fill();
      x.fillStyle = '#07485a'; x.beginPath(); x.arc(21, -14, 3, 0, 7); x.fill();
      x.strokeStyle = '#14c6b4'; x.lineWidth = 6; [30, 41].forEach((y, j) => { x.beginPath(); for (let i = -34 + j * 10; i <= 34 - j * 10; i += 2) x.lineTo(i, y + Math.sin(i * 0.28 + j) * 3.5); x.stroke(); });
    }
    if (id === 'daegu') {      // 정면을 보는 호랑이 얼굴
      const O = '#f58220', K = '#1b1512', W = '#fff1d6';
      [-1, 1].forEach((s) => { x.fillStyle = K; x.beginPath(); x.arc(s * 27, -27, 13, 0, 7); x.fill(); x.fillStyle = W; x.beginPath(); x.arc(s * 27, -26, 6.5, 0, 7); x.fill(); });
      poly0(x, [[-36, -16], [-20, -35], [0, -39], [20, -35], [36, -16], [40, 6], [30, 24], [14, 38], [0, 42], [-14, 38], [-30, 24], [-40, 6]], O);
      [-1, 1].forEach((s) => {
        poly0(x, [[s * 40, 4], [s * 24, 6], [s * 34, 14]], K); poly0(x, [[s * 38, -10], [s * 22, -5], [s * 37, -2]], K); poly0(x, [[s * 33, 20], [s * 20, 17], [s * 26, 28]], K);
        poly0(x, [[s * 5, -38], [s * 12, -37], [s * 7, -22]], K); poly0(x, [[s * 20, -35], [s * 27, -28], [s * 14, -22]], K);
        x.fillStyle = W; x.beginPath(); x.ellipse(s * 9, 20, 12, 9.5, 0, 0, 7); x.fill();
        poly0(x, [[s * 6, -4], [s * 24, -14], [s * 21, -1], [s * 11, 3]], W); x.fillStyle = K; x.beginPath(); x.arc(s * 15, -4, 3.6, 0, 7); x.fill(); x.strokeStyle = K; x.lineWidth = 4; x.beginPath(); x.moveTo(s * 4, -5); x.lineTo(s * 25, -17); x.stroke();
      });
      poly0(x, [[-2.5, -38], [2.5, -38], [0, -18]], K); poly0(x, [[-8, 7], [8, 7], [0, 16]], K); x.strokeStyle = K; x.lineWidth = 3; x.beginPath(); x.moveTo(0, 15); x.lineTo(0, 23); x.moveTo(-10, 25); x.quadraticCurveTo(-4, 29, 0, 23); x.quadraticCurveTo(4, 29, 10, 25); x.stroke();
      poly0(x, [[-9, 27], [-4, 28], [-7, 36]], '#ffffff'); poly0(x, [[9, 27], [4, 28], [7, 36]], '#ffffff');
    }
    if (id === 'busan') {      // 왕관과 K, 아래의 파도
      const G = '#ffd866', D = '#4b0b17';
      poly0(x, [[-32, -2], [-38, -32], [-19, -16], [0, -42], [19, -16], [38, -32], [32, -2]], G); [[-38, -34], [0, -44], [38, -34]].forEach(([a, b]) => { x.fillStyle = '#ffffff'; x.beginPath(); x.arc(a, b, 4.6, 0, 7); x.fill(); });
      x.fillStyle = D; x.fillRect(-31, -9, 62, 3); [[-17, '#e3273f'], [0, '#ffffff'], [17, '#e3273f']].forEach(([a, c]) => { x.fillStyle = c; x.beginPath(); x.ellipse(a, -15, 3.2, 4.4, 0, 0, 7); x.fill(); });
      x.fillStyle = G; x.font = '44px ' + FONT; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('K', 0, 23);
      x.strokeStyle = '#ffffff'; x.lineWidth = 3.4; [-1, 1].forEach((s) => { [14, 23, 32].forEach((y) => { x.beginPath(); for (let i = 20; i <= 37 - (y - 14) * 0.45; i += 1) x.lineTo(s * i, y + Math.sin(i * 0.7) * 1.8); x.stroke(); }); });
    }
    if (id === 'daejeon') {      // 공을 도는 전자
      x.strokeStyle = '#baff4d'; x.lineWidth = 4; for (let i = 0; i < 3; i++) { x.beginPath(); x.ellipse(0, 0, 42, 15, i * Math.PI / 3 + 0.5, 0, 7); x.stroke(); }
      x.fillStyle = '#ffffff'; x.beginPath(); x.arc(0, 0, 14, 0, 7); x.fill(); x.strokeStyle = '#d2222f'; x.lineWidth = 2; [-1, 1].forEach((s) => { x.beginPath(); x.arc(s * 17, 0, 12, s > 0 ? 2.2 : -0.94, s > 0 ? 4.08 : 0.94); x.stroke(); });
      x.fillStyle = '#ffffff'; [0, 1, 2].forEach((i) => { const a = i * 2.1 + 0.4, b = i * Math.PI / 3 + 0.5, px = Math.cos(a) * 42, py = Math.sin(a) * 15; x.beginPath(); x.arc(px * Math.cos(b) - py * Math.sin(b), px * Math.sin(b) + py * Math.cos(b), 5, 0, 7); x.fill(); });
    }
  }
  // 둘레에 도시와 팀 이름이 들어간 엠블럼 (반지름 100). plain: 글자 없이 그림만 크게
  function emblem(x, T, cx, cy, r) {
    const u = of(T), I = INFO[T.id]; x.save(); x.translate(cx, cy); x.scale(r / 100, r / 100);
    const edge = { seoul: '#3aa6ff', gwangju: '#ffffff', daegu: '#f58220', busan: '#ffd866', daejeon: '#baff4d' }[T.id] || u.edge, base = { seoul: '#0e2c6c', gwangju: '#07485a', daegu: '#1b1512', busan: '#4b0b17', daejeon: '#23124f' }[T.id] || u.cap, mid = { seoul: '#2f8fe6', gwangju: '#0a7f86', daegu: '#3a2a1e', busan: '#b8172c', daejeon: '#5b34bd' }[T.id] || u.body;
    const disc = (q, c) => { x.beginPath(); if (T.id === 'daejeon') for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + Math.PI / 6; x.lineTo(Math.cos(a) * q * 1.07, Math.sin(a) * q * 1.07); } else x.arc(0, 0, q, 0, 7); x.closePath(); x.fillStyle = c; x.fill(); };
    disc(99, '#ffffff'); disc(95, edge); disc(88, base);
    x.fillStyle = mid; x.beginPath(); x.arc(0, 0, 60, 0, 7); x.fill(); x.lineWidth = 3; x.strokeStyle = edge; x.stroke();
    const k = T.id === 'daejeon' ? 71 : 74;
    if (I) { arcText(x, I.city, k, 0, 21, '#ffffff'); arcText(x, I.nick, k, Math.PI, 21, edge === '#ffffff' ? '#14c6b4' : edge, true); [-1, 1].forEach((s) => poly0(x, starPts(s * 74, 2, 8), '#ffffff')); }
    x.save(); x.scale(1.12, 1.12); symbol(x, T.id); x.restore(); x.restore();
  }
  // 후원사 마크: 그림 하나와 이름을 한 칸에 담는다 (w × h)
  function sponsor(x, ad, cx, cy, w, h) {
    const [name, bg, fg, ic] = ad; x.save(); x.translate(cx, cy);
    x.beginPath(); x.roundRect(-w / 2, -h / 2, w, h, h * 0.2); x.fillStyle = bg; x.fill(); x.lineWidth = h * 0.06; x.strokeStyle = fg; x.stroke();
    x.translate(-w / 2 + h * 0.5, 0); const s = h * 0.34; x.fillStyle = fg; x.strokeStyle = fg; x.lineWidth = s * 0.26; x.lineCap = 'round'; x.lineJoin = 'round';
    if (ic === 'star') poly0(x, starPts(0, s * 0.06, s * 1.05), fg);
    if (ic === 'cloud') { [[-0.5, 0.2, 0.42], [0, -0.14, 0.58], [0.52, 0.2, 0.42]].forEach(([a, b, c]) => { x.beginPath(); x.arc(a * s, b * s, c * s, 0, 7); x.fill(); }); x.fillRect(-0.5 * s, 0.2 * s, s, 0.42 * s); }
    if (ic === 'wave') [-0.5, 0.05, 0.6].forEach((b) => { x.beginPath(); for (let i = -10; i <= 10; i++) x.lineTo(i * s * 0.09, b * s + Math.sin(i * 0.7) * s * 0.17); x.stroke(); });
    if (ic === 'bolt') poly0(x, [[0.25, -1], [-0.6, 0.15], [-0.05, 0.15], [-0.25, 1], [0.6, -0.2], [0.05, -0.2]].map((q) => [q[0] * s, q[1] * s]), fg);
    if (ic === 'flame') { x.beginPath(); x.moveTo(0, -s); x.bezierCurveTo(s * 0.3, -s * 0.4, s * 0.85, 0, s * 0.6, s * 0.55); x.bezierCurveTo(s * 0.4, s, -s * 0.4, s, -s * 0.6, s * 0.55); x.bezierCurveTo(-s * 0.8, s * 0.1, -s * 0.3, -s * 0.1, 0, -s); x.fill(); x.fillStyle = bg; x.beginPath(); x.ellipse(0, s * 0.5, s * 0.22, s * 0.32, 0, 0, 7); x.fill(); }
    if (ic === 'apple') { [-1, 1].forEach((q) => { x.beginPath(); x.ellipse(q * s * 0.3, s * 0.2, s * 0.5, s * 0.66, 0, 0, 7); x.fill(); }); x.beginPath(); x.moveTo(0, -s * 0.35); x.quadraticCurveTo(0, -s * 0.8, s * 0.35, -s * 0.95); x.stroke(); }
    if (ic === 'bird') { x.beginPath(); x.moveTo(-s, -s * 0.3); x.quadraticCurveTo(-s * 0.4, -s * 0.6, 0, s * 0.25); x.quadraticCurveTo(s * 0.4, -s * 0.6, s, -s * 0.3); x.stroke(); }
    if (ic === 'gear') { for (let i = 0; i < 8; i++) { x.save(); x.rotate(i * Math.PI / 4); x.fillRect(-s * 0.17, -s, s * 0.34, s * 0.5); x.restore(); } x.beginPath(); x.arc(0, 0, s * 0.68, 0, 7); x.fill(); x.fillStyle = bg; x.beginPath(); x.arc(0, 0, s * 0.3, 0, 7); x.fill(); }
    if (ic === 'orbit') { x.beginPath(); x.arc(0, 0, s * 0.4, 0, 7); x.fill(); x.lineWidth = s * 0.16; x.beginPath(); x.ellipse(0, 0, s, s * 0.36, -0.5, 0, 7); x.stroke(); }
    const room = w - h * 1.12, px = h * 0.56; x.font = px + 'px ' + FONT; x.textAlign = 'left'; x.textBaseline = 'middle'; x.fillStyle = fg; const tw = x.measureText(name).width; x.translate(h * 0.5, h * 0.03); x.scale(Math.min(1.15, room / tw), 1); x.fillText(name, 0, 0); x.restore();
  }
  // 소매에 붙는 것 (512 × 256): 왼쪽 칸은 한쪽 소매, 오른쪽 칸은 다른 소매. 위에 엠블럼(리그 마크), 아래에 후원사
  function patches(T) {
    const cv = mk(512, 256), x = cv.getContext('2d'), I = INFO[T.id]; if (!I) return cv;
    emblem(x, T, 128, 84, 80); sponsor(x, I.ads[0], 128, 210, 222, 66);
    x.save(); x.translate(384, 84); poly0(x, [[-62, -62], [62, -62], [62, 20], [0, 74], [-62, 20]], '#ffffff'); poly0(x, [[-55, -55], [55, -55], [55, 17], [0, 65], [-55, 17]], '#12355f'); x.fillStyle = '#ffffff'; x.beginPath(); x.arc(0, 8, 24, 0, 7); x.fill(); x.strokeStyle = '#d2222f'; x.lineWidth = 3; [-1, 1].forEach((s) => { x.beginPath(); x.arc(s * 29, 8, 20, s > 0 ? 2.2 : -0.94, s > 0 ? 4.08 : 0.94); x.stroke(); });
    x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#ffd34d'; x.font = '19px ' + FONT; x.fillText('카드 야구', 0, -36); x.restore();
    sponsor(x, I.ads[1], 384, 210, 222, 66); return cv;
  }
  // 모자 · 헬멧에 붙는 그림
  const badge = (T) => { const cv = mk(256, 256), x = cv.getContext('2d'); emblem(x, T, 128, 128, 124); return cv; };
  const adCard = (T, i) => { const cv = mk(256, 128), x = cv.getContext('2d'); if (INFO[T.id]) sponsor(x, INFO[T.id].ads[i], 128, 64, 246, 76); return cv; };

  // 천 한 장. suit: 주름과 그늘만 있는 회색 그림
  function cloth(T, suit) {
    const u = of(T), cv = mk(1024, 1024), x = cv.getContext('2d'), FC = 186, BC = 545;
    const line = (pts, w, col) => { x.beginPath(); pts.forEach((q, i) => (q.length === 4 ? x.quadraticCurveTo(q[0], q[1], q[2], q[3]) : i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1]))); x.lineWidth = w; x.strokeStyle = col; x.stroke(); };
    const poly = (pts, col) => { x.beginPath(); pts.forEach((q, i) => (i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1]))); x.closePath(); x.fillStyle = col; x.fill(); };
    x.fillStyle = u.body; x.fillRect(0, 0, 700, 436); x.fillStyle = u.sleeve; x.fillRect(700, 0, 324, 436); x.fillStyle = u.pants; x.fillRect(0, 436, 1024, 588);
    // 세로줄
    if (u.pin) {
      const pin = (x0, x1, c, st, y0, y1) => { for (let q = c % st; q < x1; q += st) if (q >= x0) { x.fillStyle = u.pin; x.fillRect(q - 1.4, y0, 2.8, y1 - y0); } };
      pin(0, 400, FC + 14, 28, 0, 436); pin(400, 700, BC + 11.5, 23, 0, 436); pin(700, 1024, 832, 24, 0, 436); if (u.pantPin) pin(0, 1024, 12, 24, 436, 1024);
    }
    // 어깨부터 이어지는 다른 색 소매
    if (u.raglan) {
      poly([[138, 0], [140, 24], [64, 176], [0, 176], [0, 0]], u.sleeve); poly([[234, 0], [232, 24], [306, 176], [400, 176], [400, 0]], u.sleeve);
      poly([[500, 0], [503, 58], [448, 196], [400, 196], [400, 0]], u.sleeve); poly([[592, 0], [588, 58], [646, 196], [700, 196], [700, 0]], u.sleeve);
      [[[140, 24], [64, 176]], [[232, 24], [306, 176]], [[503, 58], [448, 196]], [[588, 58], [646, 196]]].forEach((q) => line(q, 3, u.edge));
    }
    // 옆판
    if (u.panel) {
      [[[0, 150], [48, 168], [60, 280], [44, 436], [0, 436]], [[400, 150], [322, 168], [310, 280], [326, 436], [400, 436]], [[400, 160], [442, 178], [466, 280], [456, 436], [400, 436]], [[700, 160], [650, 178], [628, 280], [638, 436], [700, 436]]].forEach((p) => poly(p, u.panel));
      [[[48, 168], [60, 280], [44, 436]], [[322, 168], [310, 280], [326, 436]], [[442, 178], [466, 280], [456, 436]], [[650, 178], [628, 280], [638, 436]]].forEach((p) => line(p, 4, u.pipe));
    }
    if (u.mark === 'wave') [[0, 62, 1], [400, 318, -1], [400, 462, 1], [700, 634, -1]].forEach(([e, b, s]) => { for (let j = 0; j < 2; j++) { x.beginPath(); x.moveTo(e, 160); for (let y = 160; y <= 436; y += 4) x.lineTo(b - s * (j * 14 + 6) + Math.sin(y * 0.09 + j) * 7, y); x.lineTo(e, 436); x.closePath(); x.fillStyle = j ? '#07485a' : '#ffffff'; x.fill(); } });
    if (u.mark === 'claw') [[0, 1], [400, -1], [400, 1], [700, -1]].forEach(([e, s], n) => { const e0 = n === 0 ? 14 : n === 1 ? 356 : n === 2 ? 434 : 672; for (let i = 0; i < 4; i++) { const y = 200 + i * 34, l = 46 - (i % 2) * 14; poly([[e0 - s * 14, y - 8], [e0 + s * l * 0.5, y - 2], [e0 + s * l, y + 9], [e0 + s * l * 0.45, y + 8], [e0 - s * 14, y + 6]], u.sleeve); } });
    // 단추 줄 · 목둘레
    const dk = 'rgba(0,0,0,.2)';
    line([[FC - 9, 60], [FC - 9, 420]], 1.6, dk); line([[FC + 9, 60], [FC + 9, 420]], 1.6, dk);
    line([[FC - 11, 70], [FC - 11, 420]], 4, u.pipe); line([[FC + 11, 70], [FC + 11, 420]], 4, u.pipe);
    line([[134, 0], [146, 74, FC - 8, 76]], 15, u.pipe); line([[239, 0], [228, 74, FC + 8, 76]], 15, u.pipe); line([[496, 42], [BC, 74, 596, 42]], 13, u.pipe);
    for (let y = 96; y < 336; y += 40) { x.beginPath(); x.arc(FC, y, 3.6, 0, 7); x.fillStyle = '#ecebe6'; x.fill(); x.lineWidth = 1; x.strokeStyle = 'rgba(0,0,0,.45)'; x.stroke(); }
    // 소매 끝 줄 · 팀 표시
    [[745, 255, 835, 205, 918, 257], [745, 418, 835, 382, 927, 418]].forEach((c) => {
      let o = 2; u.cuff.forEach((col, i) => { const w = i ? 5 : 10; o += w / 2; line([[c[0] - 12, c[1] + 6 - o], [c[2], c[3] + 4 - o, c[4] + 12, c[5] + 6 - o]], w, col); o += w / 2 + 2.5; });
    });
    // 벨트: 윗옷 아래를 바지에 넣어 입은 모습. 벨트 아래는 바지 색
    const hem = (pts, lo) => { x.beginPath(); pts(0); lo.forEach((q) => x.lineTo(q[0], q[1])); x.closePath(); x.fillStyle = u.pants; x.fill(); };
    hem((d) => { x.moveTo(0, 371 + d); x.quadraticCurveTo(FC, 329 + d, 400, 372 + d); }, [[400, 436], [0, 436]]);
    hem((d) => { x.moveTo(400, 369 + d); x.lineTo(700, 369 + d); }, [[700, 436], [400, 436]]);
    if (u.pantPin) { x.fillStyle = u.pin; for (let q = 10; q < 400; q += 28) x.fillRect(q, 372, 2.6, 64); for (let q = 404; q < 700; q += 23) x.fillRect(q, 372, 2.6, 64); }
    line([[0, 370], [FC, 328, 400, 371]], 19, u.belt); line([[400, 368], [700, 368]], 19, u.belt);
    line([[0, 361], [FC, 319, 400, 362]], 1.5, 'rgba(0,0,0,.35)'); line([[400, 359], [700, 359]], 1.5, 'rgba(0,0,0,.35)');
    [52, 120, 252, 322].forEach((q) => { const f = (q - FC) / FC; x.fillStyle = u.pants; x.fillRect(q - 4, 337 + f * f * 20, 8, 25); });
    [450, 500, BC, 592, 642].forEach((q) => { x.fillStyle = u.pants; x.fillRect(q - 4, 356, 8, 25); });
    x.lineWidth = 3.4; x.strokeStyle = '#d9d5c8'; x.strokeRect(FC - 13, 341, 26, 16); x.fillStyle = '#d9d5c8'; x.fillRect(FC - 1, 347, 13, 3);
    line([[FC, 362], [FC, 420]], 1.4, 'rgba(0,0,0,.25)');
    // 바지 옆줄
    if (u.side) {
      const A = [[181, 440], [204, 560], [200, 640], [204, 720], [209, 780], [212, 840], [210, 900], [200, 960], [196, 1024]], B = [[591, 440], [597, 540], [590, 600], [583, 650], [604, 720], [609, 780], [612, 840], [620, 900], [625, 960], [628, 1024]];
      [A, B].forEach((p) => { line(p, 13, u.side); if (u.side2) line(p, 4, u.side2); });
      [[16, 1], [354, -1], [437, 1], [663, -1]].forEach(([q]) => { x.fillStyle = u.side; x.fillRect(q - 7, 380, 14, 56); if (u.side2) { x.fillStyle = u.side2; x.fillRect(q - 2, 380, 4, 56); } });
    }
    // 주름과 그늘
    if (suit) {
      const s2 = mk(1024, 1024), y = s2.getContext('2d'); y.drawImage(suit, 0, 0, 1024, 1024);
      y.drawImage(suit, 0, 372, 700, 20, 0, 388, 700, 44);      // 티셔츠 밑단의 짙은 띠를 지운다
      y.drawImage(suit, 60, 540, 290, 20, 20, 440, 340, 104); y.drawImage(suit, 455, 540, 290, 20, 440, 440, 330, 104);      // 청바지 허리의 짙은 띠도
      x.globalCompositeOperation = 'multiply'; x.drawImage(s2, 0, 0); x.globalCompositeOperation = 'source-over';
    }
    return cv;
  }

  // 글자 한 장 (512 × 512): 위 절반은 가슴 (팀 이름과 작은 번호), 아래 절반은 등 (선수 이름과 큰 번호)
  function label(T, num, name) {
    const u = of(T), cv = mk(512, 512), x = cv.getContext('2d');
    x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round';
    const put = (str, cx, cy, px, max, o = {}) => {      // sx: 천 위에서 한 칸의 가로세로 비가 달라 생기는 눌림을 바로잡는다
      x.save(); x.translate(cx, cy); x.font = px + 'px ' + FONT; const w = x.measureText(str).width, k = Math.min(1, max / w); x.scale(k * (o.sx || 1), 1); if (o.skew) x.transform(1, o.skew, 0, 1, 0, 0);
      x.lineWidth = o.lw || px * 0.12; x.strokeStyle = o.edge || u.edge; if (o.lw !== 0) x.strokeText(str, 0, 0); x.fillStyle = o.col || u.num; x.fillText(str, 0, 0); x.restore();
    };
    // 가슴 글자: 가운데가 살짝 높은 활 모양
    const W = u.word, px = W.length > 6 ? 76 : 92; x.font = px + 'px ' + FONT;
    const gap = W.length > 6 ? 3 : 7, ws = [...W].map((c) => x.measureText(c).width + gap), tot = ws.reduce((a, b) => a + b, 0), k = Math.min(1, 440 / tot);
    [0, 1].forEach((pass) => { let q = -tot / 2; [...W].forEach((c, i) => { const m = (q + ws[i] / 2) * k, f = m / 220; x.save(); x.translate(256 + m, 76 + f * f * 24); x.rotate(f * 0.16); x.scale(k, 1); if (pass) { x.fillStyle = u.ltr; x.fillText(c, 0, 0); } else { x.lineWidth = 15; x.strokeStyle = u.edge; x.strokeText(c, 0, 0); } x.restore(); q += ws[i]; }); });
    x.save(); x.translate(112, 190); x.scale(1.22, 1); emblem(x, T, 0, 0, 60); x.restore();      // 가슴의 팀 마크
    if (num != null) { put(String(num), 392, 188, 84, 120); put(String(num), 256, 415, 196, 330); }
    if (name) put(name, 256, 290, 50, 360, { lw: u.ltr === u.num ? 0 : 7, col: u.ltr, edge: u.edge });
    return cv;
  }
  return { KIT, of, cloth, label, patches, badge, adCard, fontReady: () => ready };
})();
