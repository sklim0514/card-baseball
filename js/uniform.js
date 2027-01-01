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
  try { document.fonts.load('40px "Black Han Sans"', '0123456789SKIEDOLPHNTGRCZ' + (typeof ALL_CARDS === 'undefined' ? '' : ALL_CARDS.map((c) => c.name).join(''))).then((f) => { ready = f.length > 0; }); } catch (e) { /* 글꼴이 없으면 기본 글꼴 */ }
  const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

  // 소매에 붙이는 팀 표시
  function mark(x, k, cx, cy, s, u) {
    x.save(); x.translate(cx, cy); x.scale(s, s); x.lineWidth = 2.4; x.lineJoin = 'round'; x.lineCap = 'round';
    if (k === 'cloud') { x.fillStyle = '#3aa6ff'; [[-8, 3, 6], [0, -2, 9], [9, 3, 6]].forEach(([a, b, r]) => { x.beginPath(); x.arc(a, b, r, 0, 7); x.fill(); }); x.fillRect(-8, 3, 17, 6); x.fillStyle = '#ffd866'; x.beginPath(); x.arc(9, -8, 4, 0, 7); x.fill(); }
    if (k === 'wave') { x.strokeStyle = '#ffffff'; for (let j = 0; j < 3; j++) { x.beginPath(); for (let i = -14; i <= 14; i++) x.lineTo(i, j * 6 - 6 + Math.sin(i * 0.7) * 2); x.stroke(); } }
    if (k === 'claw') { x.fillStyle = '#f47a16'; [-9, -3, 3, 9].forEach((a) => { x.beginPath(); x.moveTo(a + 2, -12); x.quadraticCurveTo(a + 3, 0, a - 3, 12); x.quadraticCurveTo(a - 2, 0, a - 1.6, -12); x.fill(); }); }
    if (k === 'crown') { x.fillStyle = '#ffd866'; x.beginPath(); x.moveTo(-13, 9); x.lineTo(-15, -7); x.lineTo(-7, 0); x.lineTo(0, -11); x.lineTo(7, 0); x.lineTo(15, -7); x.lineTo(13, 9); x.closePath(); x.fill(); x.fillStyle = '#4b0b17'; x.fillRect(-12, 4, 24, 2); }
    if (k === 'atom') { x.strokeStyle = '#baff4d'; x.lineWidth = 1.8; for (let i = 0; i < 3; i++) { x.beginPath(); x.ellipse(0, 0, 14, 5, i * Math.PI / 3, 0, 7); x.stroke(); } x.fillStyle = '#fff'; x.beginPath(); x.arc(0, 0, 3, 0, 7); x.fill(); }
    x.restore();
  }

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
    if (u.mark) { mark(x, u.mark, 832, 176, 1.25, u); mark(x, u.mark, 834, 336, 1.25, u); }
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
    if (num != null) { put(String(num), 392, 188, 84, 120); put(String(num), 256, 415, 196, 330); }
    if (name) put(name, 256, 290, 50, 360, { lw: u.ltr === u.num ? 0 : 7, col: u.ltr, edge: u.edge });
    return cv;
  }
  return { KIT, of, cloth, label, fontReady: () => ready };
})();
