// field.js — 야구장과 카메라
// 좌표(피트): 홈플레이트가 원점, +X = 1루 쪽, +Y = 중견수 쪽, +Z = 위
'use strict';

const Field = (() => {
  let W = 800, H = 500, pad = 0, padTop = 0;
  const cam = { X: 0, yaw: 0, cw: 1, sw: 0, D: 11, H: 4.3, tilt: 0, f: 800, cx: 400, cy: 150, st: 0, ct: 1, t: 0 };
  // 스트라이크존: 절반 폭, 중심 높이, 절반 높이 (피트)
  const ZONE = { hw: 0.83, cz: 2.5, hh: 0.95 };
  const BASES = [[0, 0], [63.64, 63.64], [0, 127.28], [-63.64, 63.64]];
  const MOUND = [0, 60.5];
  const WALL_H = 10, MAXDEG = 62;
  // 수비 위치
  const POS_XY = {
    투수: [0, 60.5], 포수: [0, -4], '1루수': [58, 82], '2루수': [30, 138], 유격수: [-30, 138], '3루수': [-58, 82],
    좌익수: [-142, 262], 중견수: [0, 318], 우익수: [142, 262],
  };

  function bound(deg) {
    const a = Math.abs(deg);
    return a <= 45 ? 400 - 75 * Math.pow(a / 45, 1.7) : 325 - (a - 45) * 9.2;
  }
  const polar = (deg, r) => [r * Math.sin(deg * Math.PI / 180), r * Math.cos(deg * Math.PI / 180)];

  const ARC = [];
  for (let d = -MAXDEG; d <= MAXDEG + 0.01; d += 4) ARC.push(d);
  // 관중 점
  const crowd = [];
  (function () {
    const r = seeded(20261228);
    const cols = ['#f5f1e6', '#ffd166', '#ef476f', '#4cc9f0', '#b8f2a6', '#c9b6ff', '#ff9f43', '#8d99ae', '#e9ecef', '#6c757d'];
    for (let i = 0; i < 1100; i++) {
      const deg = (r() * 2 - 1) * MAXDEG, u = r();
      const p = polar(deg, bound(deg) + 7 + u * 68);
      crowd.push({ x: p[0], y: p[1], z: WALL_H + 3 + u * 46, c: cols[Math.floor(r() * cols.length)], ph: r() * 6.28 });
    }
    crowd.sort((a, b) => b.y - a.y);
  })();
  const stars = [];
  (function () { const r = seeded(77); for (let i = 0; i < 70; i++) stars.push([r(), r(), 0.4 + r() * 1.1, r()]); })();

  // pad: 화면 아래쪽에서 조작 버튼이 차지하는 높이. 타석(타자의 발)이 그보다 위에 오게 카메라를 잡는다
  // top: 화면 위쪽에서 연습 안내 상자가 차지하는 높이. 자리가 모자라면 장면을 줄여 투수와 타자의 머리가 그 아래로 오게 한다
  function setSize(w, h, bottomPad, topPad) { W = w; H = h; pad = bottomPad || 0; padTop = topPad || 0; }
  function pitchCam() {
    // 위로는 전광판, 아래로는 홈플레이트까지 보이게. 세로 화면에서는 타자가 들어오게 넓게 잡고 조작 버튼 위로 올린다.
    const tall = H > W * 1.15;
    const need = H > W * 0.85 ? pad : 0, top = padTop;   // 가로로 넓은 화면에서는 버튼이 양쪽 구석에 있어, 타자를 옆으로 비켜 세운다 (game.js drawBatter)
    let ppf = clamp(Math.min(W / (tall ? 7.1 : 7.4), (H - 20) / 7.25, (H - 20 - need) / 6.65), 34, 96), room = Infinity;
    if (top) {
      // 발밑에서 머리까지: 투수는 4.65칸, 타자는 그림 98칸(game.js drawBatter의 크기 u에 따라 달라진다)
      const tallest = () => Math.max(4.65, 98 * clamp((W / 2 / ppf - 1) / 59, 0.042, 0.056));
      for (let i = 0; i < 4; i++) ppf = Math.max(34, Math.min(ppf, (H - need - top) / tallest(), (H - top) / (tallest() + 0.6)));
      room = Math.max(0, H - top - (tallest() + 0.6) * ppf);
    }
    const lift = Math.max(Math.min(tall ? clamp(H - ppf * 7.25 - 20, 0, H * 0.12) : 0, room), need - ppf * 0.6);
    return { D: 11, H: 4.3, tilt: 0, f: ppf * 11, cx: W / 2, cy: H - ppf * 4.9 - lift };
  }
  function fieldCam() {
    const f = Math.min(W / 1.36, H / 1.0);
    return { D: 120, H: 170, tilt: 0.6, f, cx: W / 2, cy: H * 0.5 + 0.0675 * f };
  }
  // t: 0 = 투구 시점, 1 = 구장 전체 시점
  function setCam(t) {
    const a = pitchCam(), b = fieldCam(), u = smooth(clamp(t, 0, 1));
    for (const k of ['D', 'H', 'tilt', 'f', 'cx', 'cy']) cam[k] = lerp(a[k], b[k], u);
    cam.X = 0; cam.yaw = 0; cam.cw = 1; cam.sw = 0;
    cam.st = Math.sin(cam.tilt); cam.ct = Math.cos(cam.tilt); cam.t = u;
  }
  // 다시보기: 카메라를 eye 에 두고 at 을 화면 가운데에 본다. view: 화면의 짧은 쪽에 담을 폭 (at 이 있는 거리에서, 피트)
  function lookAt(eye, at, view) {
    const dx = at[0] - eye[0], dy = at[1] - eye[1], dh = Math.max(Math.hypot(dx, dy), 0.1), dist = Math.hypot(dh, at[2] - eye[2]);
    cam.X = eye[0]; cam.D = -eye[1]; cam.H = eye[2]; cam.yaw = Math.atan2(dx, dy); cam.cw = Math.cos(cam.yaw); cam.sw = Math.sin(cam.yaw);
    cam.tilt = Math.atan2(eye[2] - at[2], dh); cam.st = Math.sin(cam.tilt); cam.ct = Math.cos(cam.tilt);
    cam.f = Math.min(W, H) * dist / view; cam.cx = W / 2; cam.cy = H / 2; cam.t = 0;
  }
  function cs(X, Y, Z) {
    const ax = X - cam.X, ay = Y + cam.D, rx = ax * cam.cw - ay * cam.sw, ry = ax * cam.sw + ay * cam.cw, rz = Z - cam.H;
    return [rx, ry * cam.st + rz * cam.ct, ry * cam.ct - rz * cam.st];
  }
  function proj(X, Y, Z = 0) {
    const c = cs(X, Y, Z), d = Math.max(c[2], 0.05), k = cam.f / d;
    return { x: cam.cx + c[0] * k, y: cam.cy - c[1] * k, k, d: c[2] };
  }
  // 다각형 경로 (카메라 뒤로 넘어가는 부분은 잘라낸다)
  function path(ctx, pts) {
    const NEAR = 1.2, q = pts.map((p) => cs(p[0], p[1], p[2] || 0)), out = [];
    for (let i = 0; i < q.length; i++) {
      const a = q[i], b = q[(i + 1) % q.length], ain = a[2] >= NEAR, bin = b[2] >= NEAR;
      if (ain) out.push(a);
      if (ain !== bin) { const t = (NEAR - a[2]) / (b[2] - a[2]); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, NEAR]); }
    }
    if (out.length < 3) return false;
    ctx.beginPath();
    out.forEach((c, i) => { const k = cam.f / c[2], x = cam.cx + c[0] * k, y = cam.cy - c[1] * k; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
    ctx.closePath(); return true;
  }
  const fill = (ctx, pts, col) => { if (path(ctx, pts)) { ctx.fillStyle = col; ctx.fill(); } };
  const circle = (cx, cy, r, n = 22) => { const a = []; for (let i = 0; i < n; i++) { const t = i / n * Math.PI * 2; a.push([cx + Math.cos(t) * r, cy + Math.sin(t) * r, 0]); } return a; };
  const lineQuad = (x1, y1, x2, y2, w) => {
    const dx = x2 - x1, dy = y2 - y1, l = Math.hypot(dx, dy) || 1, nx = -dy / l * w / 2, ny = dx / l * w / 2;
    return [[x1 + nx, y1 + ny, 0], [x2 + nx, y2 + ny, 0], [x2 - nx, y2 - ny, 0], [x1 - nx, y1 - ny, 0]];
  };

  /* opts: { time, board:{l, r, hr}, cheer(0..1) } */
  function draw(ctx, opts = {}) {
    const time = opts.time || 0;
    const horizon = clamp(cam.cy - cam.f * Math.tan(cam.tilt), -50, H);
    // 밤하늘
    const sky = ctx.createLinearGradient(0, 0, 0, Math.max(horizon, 1));
    sky.addColorStop(0, '#050816'); sky.addColorStop(0.6, '#0d1740'); sky.addColorStop(1, '#27357a');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, Math.max(horizon, 0) + 1);
    if (horizon > 30) {
      for (const s of stars) {
        const tw = 0.5 + 0.5 * Math.sin(time * 1.3 + s[3] * 20);
        ctx.fillStyle = 'rgba(255,255,255,' + (0.25 + 0.5 * tw * s[3]).toFixed(2) + ')';
        ctx.fillRect(s[0] * W, s[1] * horizon * 0.8, s[2], s[2]);
      }
    }
    // 구장 밖
    ctx.fillStyle = '#10152b'; ctx.fillRect(0, horizon, W, H - horizon);

    // 잔디 바닥
    const park = ARC.map((d) => { const p = polar(d, bound(d) + 2); return [p[0], p[1], 0]; });
    park.push([112, -4, 0], [58, -54, 0], [0, -68, 0], [-58, -54, 0], [-112, -4, 0]);
    fill(ctx, park, '#1e8648');
    // 잔디 줄무늬
    for (let r0 = 26, i = 0; r0 < 400; r0 += 26, i++) {
      if (i % 2) continue;
      const pts = [];
      ARC.forEach((d) => { const p = polar(d, Math.min(r0 + 26, bound(d))); pts.push([p[0], p[1], 0]); });
      for (let j = ARC.length - 1; j >= 0; j--) { const d = ARC[j], p = polar(d, Math.min(r0, bound(d))); pts.push([p[0], p[1], 0]); }
      fill(ctx, pts, '#23934f');
    }
    // 워닝 트랙
    {
      const pts = [];
      ARC.forEach((d) => { const p = polar(d, bound(d) + 2); pts.push([p[0], p[1], 0]); });
      for (let j = ARC.length - 1; j >= 0; j--) { const d = ARC[j], p = polar(d, bound(d) - 13); pts.push([p[0], p[1], 0]); }
      fill(ctx, pts, '#b98150');
    }
    // 내야 흙
    {
      const pts = [[0, -3, 0], [90.2, 90.2, 0]];
      for (let a = 18.2; a <= 161.9; a += 7.2) pts.push([Math.cos(a * Math.PI / 180) * 95, 60.5 + Math.sin(a * Math.PI / 180) * 95, 0]);
      pts.push([-90.2, 90.2, 0]);
      fill(ctx, pts, '#c68d55');
      fill(ctx, circle(0, 0, 13), '#c68d55');
      fill(ctx, [[0, 9, 0], [55, 64, 0], [0, 119, 0], [-55, 64, 0]], '#218d4b');
      fill(ctx, circle(0, 60.5, 9.5), '#cf9a62');
      fill(ctx, circle(63.6, 63.6, 8), '#c68d55'); fill(ctx, circle(-63.6, 63.6, 8), '#c68d55'); fill(ctx, circle(0, 127.3, 8), '#c68d55');
      fill(ctx, circle(0, 0, 11.5), '#cf9a62');
    }
    // 파울 라인, 타석, 베이스
    const chalk = 'rgba(255,255,255,.92)';
    fill(ctx, lineQuad(2, 2, 229.8, 229.8, 0.55), chalk); fill(ctx, lineQuad(-2, 2, -229.8, 229.8, 0.55), chalk);
    [-1, 1].forEach((s) => {
      const x1 = s * 1.25, x2 = s * 5.2;
      [[x1, -3, x2, -3], [x2, -3, x2, 3], [x2, 3, x1, 3], [x1, 3, x1, -3]].forEach((l) => fill(ctx, lineQuad(l[0], l[1], l[2], l[3], 0.22), chalk));
    });
    fill(ctx, [[-0.71, 0.75, 0], [0.71, 0.75, 0], [0.71, 0.05, 0], [0, -0.66, 0], [-0.71, 0.05, 0]], '#ffffff');
    fill(ctx, [[-1.5, 60.2, 0.7], [1.5, 60.2, 0.7], [1.5, 60.9, 0.7], [-1.5, 60.9, 0.7]], '#ffffff');
    [[63.64, 63.64], [0, 127.28], [-63.64, 63.64]].forEach(([bx, by]) => fill(ctx, [[bx, by - 1.6, 0], [bx + 1.6, by, 0], [bx, by + 1.6, 0], [bx - 1.6, by, 0]], '#ffffff'));

    // 담장과 관중석
    for (let i = 0; i < ARC.length - 1; i++) {
      const d0 = ARC[i], d1 = ARC[i + 1];
      const a = polar(d0, bound(d0) + 2), b = polar(d1, bound(d1) + 2);
      const a2 = polar(d0, bound(d0) + 78), b2 = polar(d1, bound(d1) + 78);
      fill(ctx, [[a[0], a[1], WALL_H], [b[0], b[1], WALL_H], [b2[0], b2[1], 60], [a2[0], a2[1], 60]], i % 2 ? '#1a2247' : '#1e2850');
      fill(ctx, [[a[0], a[1], 0], [b[0], b[1], 0], [b[0], b[1], WALL_H], [a[0], a[1], WALL_H]], i % 2 ? '#0f4a37' : '#125540');
      fill(ctx, [[a[0], a[1], WALL_H - 0.9], [b[0], b[1], WALL_H - 0.9], [b[0], b[1], WALL_H], [a[0], a[1], WALL_H]], '#ffd43b');
      fill(ctx, [[a2[0], a2[1], 60], [b2[0], b2[1], 60], [b2[0], b2[1], 66], [a2[0], a2[1], 66]], '#2b376b');
    }
    // 관중
    const cheer = opts.cheer || 0;
    for (const c of crowd) {
      const jump = cheer ? Math.max(0, Math.sin(time * 9 + c.ph)) * 2.6 * cheer : 0;
      const p = proj(c.x, c.y, c.z + jump);
      if (p.d < 2 || p.x < -4 || p.x > W + 4) continue;
      const s = Math.max(1.2, p.k * 2.3);
      ctx.fillStyle = c.c; ctx.fillRect(p.x - s / 2, p.y - s, s, s * 1.25);
    }
    // 파울 폴
    [-45, 45].forEach((d) => {
      const p = polar(d, bound(d) + 2), a = proj(p[0], p[1], 0), b = proj(p[0], p[1], 46);
      ctx.strokeStyle = '#ffd43b'; ctx.lineWidth = Math.max(1.5, a.k * 1); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    });
    // 조명탑
    [-52, -24, 24, 52].forEach((d) => {
      const p = polar(d, bound(d) + 84), a = proj(p[0], p[1], 60), b = proj(p[0], p[1], 128);
      if (a.d < 2) return;
      ctx.strokeStyle = '#3b4780'; ctx.lineWidth = Math.max(1.5, a.k * 3); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      const bw = b.k * 40, bh = b.k * 16;
      const gl = ctx.createRadialGradient(b.x, b.y, 1, b.x, b.y, bw * 2.2);
      gl.addColorStop(0, 'rgba(255,248,214,.5)'); gl.addColorStop(1, 'rgba(255,248,214,0)');
      ctx.fillStyle = gl; ctx.fillRect(b.x - bw * 2.2, b.y - bw * 2.2, bw * 4.4, bw * 4.4);
      ctx.fillStyle = '#2b376b'; ctx.fillRect(b.x - bw / 2 - 1, b.y - bh / 2 - 1, bw + 2, bh + 2);
      ctx.fillStyle = '#fffbe0';
      const n = 5, cw = bw / n;
      for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) ctx.fillRect(b.x - bw / 2 + i * cw + cw * 0.15, b.y - bh / 2 + j * bh / 2 + bh * 0.08, cw * 0.7, bh * 0.34);
    });
    // 중견수 뒤 대형 전광판
    {
      const tl = proj(-64, 484, 104), br = proj(64, 484, 64);
      const bw = br.x - tl.x, bh = br.y - tl.y;
      if (tl.d > 2 && bw > 20) {
        ctx.fillStyle = '#0a0d1a'; ctx.fillRect(tl.x - 3, tl.y - 3, bw + 6, bh + 6);
        ctx.strokeStyle = '#3b4780'; ctx.lineWidth = 2; ctx.strokeRect(tl.x - 3, tl.y - 3, bw + 6, bh + 6);
        const bd = opts.board;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        if (bd && bd.hr) {
          const on = Math.floor(time * 6) % 2 === 0;
          ctx.fillStyle = on ? '#ffd43b' : '#ff6b6b';
          ctx.font = `900 ${Math.max(7, bh * 0.42)}px "Black Han Sans", sans-serif`;
          ctx.fillText('HOME RUN', tl.x + bw / 2, tl.y + bh / 2);
        } else if (bd) {
          ctx.fillStyle = '#ffb41f'; ctx.font = `900 ${Math.max(6, bh * 0.3)}px Doto, monospace`;
          ctx.fillText(bd.l, tl.x + bw * 0.25, tl.y + bh * 0.3); ctx.fillText(bd.r, tl.x + bw * 0.75, tl.y + bh * 0.3);
          ctx.fillStyle = '#fff'; ctx.font = `900 ${Math.max(7, bh * 0.44)}px Doto, monospace`;
          ctx.fillText(bd.ls + '  :  ' + bd.rs, tl.x + bw / 2, tl.y + bh * 0.7);
        }
      }
    }
  }

  // 스트라이크존 좌표(−1..1) ↔ 화면
  function zoneToScreen(zx, zy) { return proj(zx * ZONE.hw, 0, ZONE.cz + zy * ZONE.hh); }
  function screenToZone(x, y) {
    const k = cam.f / cam.D;
    return { zx: (x - cam.cx) / k / ZONE.hw, zy: ((cam.cy - y) / k + cam.H - ZONE.cz) / ZONE.hh };
  }
  const zoneWorld = (zx, zy) => [zx * ZONE.hw, 0, ZONE.cz + zy * ZONE.hh];
  const basePos = (i) => BASES[i % 4];
  // 주루 경로 위의 위치 (0 = 홈, 1 = 1루 ... 4 = 홈)
  function pathPos(b) {
    const i = Math.floor(clamp(b, 0, 3.999)), u = clamp(b, 0, 4) - i, a = BASES[i % 4], c = BASES[(i + 1) % 4];
    return [lerp(a[0], c[0], u), lerp(a[1], c[1], u)];
  }

  return { cam, setSize, setCam, lookAt, proj, draw, bound, polar, zoneToScreen, screenToZone, zoneWorld, basePos, pathPos, ZONE, BASES, MOUND, POS_XY, size: () => [W, H] };
})();
