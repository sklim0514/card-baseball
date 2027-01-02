// art.js — 2등신 캐릭터(직접 디자인)와 카드 그림
// 좌표: 발 가운데가 (0,0), 위쪽이 -y, 키가 약 100
'use strict';

const Art = (() => {
  const SKIN = ['#ffe2c6', '#f9cfa6', '#eab586', '#c98f62'];
  const HAIR = ['#1e1c24', '#3b2619', '#6d4428', '#dba63f', '#c8402f', '#3d72d8', '#e6e6ee'];
  const OUT = '#1a1728';

  const ell = (ctx, x, y, rx, ry, rot = 0) => { ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2); };
  const fs = (ctx, fill, lw) => {
    ctx.fillStyle = fill; ctx.fill();
    if (lw) { ctx.lineWidth = lw; ctx.strokeStyle = OUT; ctx.stroke(); }
  };
  // 팔다리: 굵은 선 + 외곽선
  function limb(ctx, x1, y1, x2, y2, w, col, lw) {
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
    ctx.lineWidth = w + lw * 2; ctx.strokeStyle = OUT; ctx.stroke();
    ctx.lineWidth = w; ctx.strokeStyle = col; ctx.stroke();
  }
  // 키프레임 보간: kf(t, [[t0, v0], [t1, v1], ...]) — v는 숫자 또는 [x, y]
  function kf(t, keys) {
    if (t <= keys[0][0]) return keys[0][1];
    for (let i = 1; i < keys.length; i++) {
      if (t <= keys[i][0]) {
        const a = keys[i - 1], b = keys[i];
        const u = smooth((t - a[0]) / (b[0] - a[0]));
        return Array.isArray(a[1]) ? [lerp(a[1][0], b[1][0], u), lerp(a[1][1], b[1][1], u)] : lerp(a[1], b[1], u);
      }
    }
    return keys[keys.length - 1][1];
  }

  function drawBat(ctx, hx, hy, ang, len, lw, col = '#e9c27d') {
    ctx.save(); ctx.translate(hx, hy); ctx.rotate(ang);
    ctx.beginPath();
    ctx.moveTo(-6, -1.7); ctx.lineTo(len * 0.42, -2.3);
    ctx.quadraticCurveTo(len * 0.7, -4.6, len - 4, -4.6); ctx.quadraticCurveTo(len, -4.6, len, 0);
    ctx.quadraticCurveTo(len, 4.6, len - 4, 4.6); ctx.quadraticCurveTo(len * 0.7, 4.6, len * 0.42, 2.3);
    ctx.lineTo(-6, 1.7); ctx.closePath(); fs(ctx, col, lw);
    ell(ctx, -7, 0, 2, 3.3); fs(ctx, col, lw);
    ctx.restore();
  }
  function drawGlove(ctx, x, y, lw, flip) {
    ctx.save(); ctx.translate(x, y); if (flip) ctx.scale(-1, 1);
    ctx.beginPath(); ctx.moveTo(-7, -2); ctx.bezierCurveTo(-9, -12, 7, -13, 8, -3);
    ctx.bezierCurveTo(10, 4, 5, 9, -1, 8.5); ctx.bezierCurveTo(-6, 8, -8, 3, -7, -2); ctx.closePath();
    fs(ctx, '#a8632b', lw);
    ctx.strokeStyle = '#6e3d16'; ctx.lineWidth = 1.1;
    ctx.beginPath(); ctx.moveTo(-2, -9); ctx.lineTo(-1.2, -1); ctx.moveTo(3, -9.5); ctx.lineTo(3, -1); ctx.stroke();
    ctx.restore();
  }
  function drawBall(ctx, x, y, r, lw) {
    ell(ctx, x, y, r, r); fs(ctx, '#ffffff', lw);
    ctx.strokeStyle = '#e03131'; ctx.lineWidth = Math.max(0.5, r * 0.22);
    ctx.beginPath(); ctx.arc(x - r * 1.1, y, r, -0.7, 0.7); ctx.stroke();
    ctx.beginPath(); ctx.arc(x + r * 1.1, y, r, Math.PI - 0.7, Math.PI + 0.7); ctx.stroke();
  }

  function drawBrow(ctx, L, cx, ey, inn) {
    ctx.strokeStyle = '#2a2433'; ctx.lineWidth = 2.6;
    ctx.beginPath();
    if (L.brow === 1) { ctx.moveTo(cx - inn * 5.5, ey - 11.5); ctx.lineTo(cx + inn * 4.5, ey - 8.2); }
    else if (L.brow === 2) { ctx.moveTo(cx - 5, ey - 8.6); ctx.quadraticCurveTo(cx, ey - 12.6, cx + 5, ey - 8.6); }
    else { ctx.moveTo(cx - 4.6, ey - 9.8); ctx.lineTo(cx + 4.6, ey - 9.8); }
    ctx.stroke();
  }
  function drawEye(ctx, L, cx, ey, inn) {
    if (L.eyes === 2) {
      ctx.beginPath(); ctx.arc(cx, ey + 3, 5, Math.PI * 1.12, Math.PI * 1.88);
      ctx.lineWidth = 2.5; ctx.strokeStyle = OUT; ctx.stroke();
    } else if (L.eyes === 3) {
      ctx.beginPath(); ctx.moveTo(cx - 5.8, ey - 2); ctx.lineTo(cx + 5.8, ey - 2);
      ctx.bezierCurveTo(cx + 5.6, ey + 5.6, cx - 5.6, ey + 5.6, cx - 5.8, ey - 2); ctx.closePath();
      ctx.fillStyle = OUT; ctx.fill();
      ctx.fillStyle = '#fff'; ell(ctx, cx - 1.8, ey - 0.2, 1.6, 1.3); ctx.fill();
      ctx.beginPath(); ctx.moveTo(cx - inn * 7, ey - 3.4); ctx.lineTo(cx + inn * 6.4, ey - 1.6);
      ctx.lineWidth = 2; ctx.strokeStyle = OUT; ctx.stroke();
    } else if (L.eyes === 4) {
      ell(ctx, cx, ey, 5.3, 6.9); ctx.fillStyle = OUT; ctx.fill();
      ell(ctx, cx, ey + 1.2, 3.6, 4.6); ctx.fillStyle = '#8a5a2e'; ctx.fill();
      ell(ctx, cx, ey + 1.2, 1.9, 2.5); ctx.fillStyle = OUT; ctx.fill();
      ctx.fillStyle = '#fff'; ell(ctx, cx - 1.9, ey - 2.6, 2, 2); ctx.fill(); ell(ctx, cx + 2, ey + 2.6, 1, 1); ctx.fill();
    } else {
      const big = L.eyes === 0;
      ell(ctx, cx, ey, big ? 4.7 : 4.4, big ? 6.1 : 5.4); ctx.fillStyle = OUT; ctx.fill();
      ctx.fillStyle = '#fff'; ell(ctx, cx - 1.5, ey - 2.3, 1.7, 1.7); ctx.fill(); ell(ctx, cx + 1.6, ey + 2.2, 0.9, 0.9); ctx.fill();
      if (!big) {
        ctx.beginPath(); ctx.moveTo(cx - inn * 6, ey - 6.6); ctx.lineTo(cx + inn * 5, ey - 3.4);
        ctx.lineWidth = 2.2; ctx.strokeStyle = OUT; ctx.stroke();
      }
    }
  }
  function drawMouth(ctx, L, hx, my) {
    ctx.lineWidth = 2; ctx.strokeStyle = OUT;
    if (L.mouth === 1) {
      ctx.beginPath(); ctx.moveTo(hx - 6.5, my - 1.5); ctx.lineTo(hx + 6.5, my - 1.5);
      ctx.quadraticCurveTo(hx, my + 8.5, hx - 6.5, my - 1.5); ctx.closePath();
      ctx.fillStyle = '#8c2334'; ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.fillRect(hx - 4.4, my - 0.8, 8.8, 2);
    } else if (L.mouth === 2) {
      ctx.beginPath(); ctx.moveTo(hx - 4.5, my + 1.2); ctx.quadraticCurveTo(hx + 2, my + 3, hx + 6.5, my - 1.6); ctx.stroke();
    } else if (L.mouth === 3) {
      ell(ctx, hx, my + 1, 2.5, 3.1); ctx.fillStyle = '#8c2334'; ctx.fill(); ctx.stroke();
    } else if (L.mouth === 4) {
      ctx.beginPath(); ctx.moveTo(hx - 7, my - 0.6); ctx.quadraticCurveTo(hx, my + 4.2, hx + 7, my - 0.6); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(hx - 7, my - 2); ctx.lineTo(hx - 7.6, my + 0.6); ctx.moveTo(hx + 7, my - 2); ctx.lineTo(hx + 7.6, my + 0.6); ctx.stroke();
    } else {
      ctx.beginPath(); ctx.arc(hx, my - 3, 5.6, Math.PI * 0.18, Math.PI * 0.82); ctx.stroke();
    }
  }
  function drawFace(ctx, L, hx, hy) {
    const ey = hy + 8;
    const eyes = [hx - 11, hx + 11];
    eyes.forEach((cx) => drawBrow(ctx, L, cx, ey, cx < hx ? 1 : -1));
    eyes.forEach((cx) => drawEye(ctx, L, cx, ey, cx < hx ? 1 : -1));
    // 볼터치
    ctx.fillStyle = 'rgba(255,110,110,.3)';
    ell(ctx, hx - 18, hy + 14, 5.4, 3.3); ctx.fill(); ell(ctx, hx + 18, hy + 14, 5.4, 3.3); ctx.fill();
    drawMouth(ctx, L, hx, hy + 17);
    // 꾸밈
    if (L.extra === 1) {
      // 볼에 붙인 별 스티커
      ctx.beginPath();
      for (let i = 0; i < 10; i++) { const r = i % 2 ? 1.9 : 4.3, a = -Math.PI / 2 + i * Math.PI / 5; ctx.lineTo(hx - 18 + Math.cos(a) * r, hy + 13.4 + Math.sin(a) * r); }
      ctx.closePath(); ctx.fillStyle = '#ffd43b'; ctx.fill(); ctx.lineWidth = 1.1; ctx.strokeStyle = OUT; ctx.stroke();
    } else if (L.extra === 2) {
      ctx.lineWidth = 1.7; ctx.strokeStyle = '#22202b';
      eyes.forEach((cx) => { ell(ctx, cx, ey, 7.8, 7.8); ctx.fillStyle = 'rgba(255,255,255,.16)'; ctx.fill(); ctx.stroke(); });
      ctx.beginPath(); ctx.moveTo(hx - 3.2, ey - 1); ctx.lineTo(hx + 3.2, ey - 1); ctx.stroke();
    } else if (L.extra === 3) {
      ctx.save(); ctx.translate(hx + 1, hy + 12.5); ctx.rotate(-0.22);
      ctx.beginPath(); ctx.roundRect(-5.5, -2, 11, 4, 1.6); ctx.fillStyle = '#f6e7c8'; ctx.fill();
      ctx.lineWidth = 0.9; ctx.strokeStyle = '#b89b6a'; ctx.stroke(); ctx.restore();
    } else if (L.extra === 4) {
      ctx.fillStyle = 'rgba(150,84,48,.6)';
      [[-20, 11], [-16, 13.4], [-13, 10.6], [20, 11], [16, 13.4], [13, 10.6]].forEach(([dx, dy]) => { ell(ctx, hx + dx, hy + dy, 0.9, 0.9); ctx.fill(); });
    }
  }

  function drawFrontHair(ctx, L, hx, hy, hair, lw) {
    if (L.hair === 5) {
      ctx.strokeStyle = hair; ctx.globalAlpha = 0.55; ctx.lineWidth = 2.6;
      [-1, 1].forEach((s) => { ctx.beginPath(); ctx.moveTo(hx + s * 26.4, hy - 5); ctx.lineTo(hx + s * 25.4, hy + 3.5); ctx.stroke(); });
      ctx.globalAlpha = 1; return;
    }
    [-1, 1].forEach((s) => {
      ctx.beginPath(); ctx.moveTo(hx + s * 27.6, hy - 7);
      if (L.hair === 4) { ctx.quadraticCurveTo(hx + s * 31, hy + 10, hx + s * 26, hy + 21); ctx.lineTo(hx + s * 21.5, hy + 8); ctx.lineTo(hx + s * 21.5, hy - 5); }
      else { ctx.quadraticCurveTo(hx + s * 30.5, hy + 4, hx + s * 24, hy + 10); ctx.lineTo(hx + s * 21.5, hy - 5); }
      ctx.closePath(); fs(ctx, hair, lw);
      if (L.hair === 1) {
        ctx.beginPath(); ctx.moveTo(hx + s * 27, hy - 9); ctx.lineTo(hx + s * 37.5, hy - 3); ctx.lineTo(hx + s * 28, hy + 0);
        ctx.lineTo(hx + s * 35.5, hy + 8.5); ctx.lineTo(hx + s * 25, hy + 7); ctx.closePath(); fs(ctx, hair, lw);
      }
    });
    if (L.hair === 2) {
      ctx.beginPath(); ctx.moveTo(hx - 23, hy - 6);
      [[-17, 3.2], [-11.5, -2], [-5.5, 4], [0.5, -2], [7, 3.4], [13, -2], [19, 2.6], [23, -6]].forEach(([dx, dy]) => ctx.lineTo(hx + dx, hy + dy));
      ctx.closePath(); fs(ctx, hair, lw);
    }
  }

  // 모자(cap) 또는 헬멧(helmet). flap: 헬멧 귀 덮개 방향(±1)
  function drawHeadgear(ctx, T, hx, hy, kind, lw, flap) {
    const dome = T.c2, brim = T.c1;
    const helmet = kind === 'helmet';
    const w = helmet ? 29.6 : 28.6;
    if (helmet && flap) { ell(ctx, hx + flap * 26.5, hy + 1.5, 7.6, 10.4); fs(ctx, dome, lw); }
    ctx.beginPath(); ctx.moveTo(hx - w, hy - 5);
    ctx.bezierCurveTo(hx - w - 2.4, hy - 37, hx + w + 2.4, hy - 37, hx + w, hy - 5);
    ctx.quadraticCurveTo(hx, hy - 11.5, hx - w, hy - 5); ctx.closePath(); fs(ctx, dome, lw);
    // 챙
    const bw = helmet ? 21 : 25, bd = helmet ? 1.2 : 3.6;
    ctx.beginPath(); ctx.moveTo(hx - bw, hy - 6.8); ctx.quadraticCurveTo(hx, hy - 13, hx + bw, hy - 6.8);
    ctx.quadraticCurveTo(hx + bw + 2, hy - 2.4, hx + bw - 5, hy - 1.2); ctx.quadraticCurveTo(hx, hy + bd, hx - bw + 5, hy - 1.2);
    ctx.quadraticCurveTo(hx - bw - 2, hy - 2.4, hx - bw, hy - 6.8); ctx.closePath(); fs(ctx, helmet ? dome : brim, lw);
    // 로고
    ctx.fillStyle = T.c3; ctx.font = '900 13px "Arial Black", Arial, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(T.cap, hx, hy - 19);
    if (helmet) { ctx.fillStyle = 'rgba(255,255,255,.34)'; ell(ctx, hx - 13, hy - 22, 8.5, 4, -0.55); ctx.fill(); }
    else { ell(ctx, hx, hy - 28.6, 2.3, 1.4); fs(ctx, brim, lw * 0.7); }
  }

  /* 앞모습 캐릭터
     o = { look, team, pose:{hL,hR,fL,fR,dy,lean}, head:'cap'|'helmet', flap, num, bat:{x,y,ang,len}, glove:'L'|'R', ball:'L'|'R', lw, shadow } */
  function chibi(ctx, o) {
    const L = o.look, T = o.team, lw = o.lw || 1.8;
    const P = Object.assign({ hL: [-21, -22], hR: [21, -22], fL: [-9, 0], fR: [9, 0], dy: 0, lean: 0 }, o.pose || {});
    const skin = SKIN[L.skin], hair = HAIR[L.hc], UF = Uniform.of(T), PANTS = UF.pants, jersey = UF.body, trim = UF.belt;
    const dy = P.dy, lx = P.lean, hx = lx, hy = -68 + dy;
    ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    if (o.shadow !== false) { ctx.fillStyle = 'rgba(0,0,0,.26)'; ell(ctx, 0, 1, 23, 5); ctx.fill(); }

    // 뒤로 넘긴 머리
    if (L.hair === 4) {
      ctx.beginPath(); ctx.moveTo(hx - 29, hy - 8); ctx.quadraticCurveTo(hx - 38, hy + 22, hx - 23, hy + 33);
      ctx.lineTo(hx + 23, hy + 33); ctx.quadraticCurveTo(hx + 38, hy + 22, hx + 29, hy - 8); ctx.closePath(); fs(ctx, hair, lw);
    } else if (L.hair === 3) {
      ctx.beginPath(); ctx.moveTo(hx + 20, hy - 16); ctx.quadraticCurveTo(hx + 51, hy - 20, hx + 45, hy + 8);
      ctx.quadraticCurveTo(hx + 43, hy + 22, hx + 33, hy + 24); ctx.quadraticCurveTo(hx + 39, hy + 4, hx + 24, hy - 2); ctx.closePath(); fs(ctx, hair, lw);
    }
    // 다리와 신발
    const hipY = -17 + dy;
    limb(ctx, -6 + lx * 0.5, hipY, P.fL[0], P.fL[1] - 4.5, 10, PANTS, lw);
    limb(ctx, 6 + lx * 0.5, hipY, P.fR[0], P.fR[1] - 4.5, 10, PANTS, lw);
    ell(ctx, P.fL[0] - 1.5, P.fL[1] - 3.2, 7.6, 4.2); fs(ctx, trim, lw);
    ell(ctx, P.fR[0] + 1.5, P.fR[1] - 3.2, 7.6, 4.2); fs(ctx, trim, lw);
    // 몸통
    const ty = -43 + dy;
    ctx.beginPath(); ctx.moveTo(-15 + lx, ty + 4); ctx.quadraticCurveTo(-16 + lx, ty, -10 + lx, ty);
    ctx.lineTo(10 + lx, ty); ctx.quadraticCurveTo(16 + lx, ty, 15 + lx, ty + 4);
    ctx.lineTo(13 + lx * 0.5, hipY + 3); ctx.quadraticCurveTo(lx * 0.5, hipY + 7, -13 + lx * 0.5, hipY + 3); ctx.closePath();
    fs(ctx, jersey, lw);
    ctx.fillStyle = trim; ctx.fillRect(-12.4 + lx * 0.5, hipY - 1.4, 24.8, 3.2);
    ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(lx, ty + 10); ctx.lineTo(lx * 0.5, hipY - 1.4); ctx.stroke();
    if (o.num != null) {
      ctx.fillStyle = UF.num; ctx.font = '900 8.5px Arial, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(o.num), lx * 0.7 + 7, ty + 17);
    }
    if (o.bat) drawBat(ctx, o.bat.x, o.bat.y + dy, o.bat.ang, o.bat.len || 62, lw);
    // 팔
    const arm = (side, hand) => {
      const sx = side * 14 + lx, sy = ty + 7;
      limb(ctx, sx, sy, hand[0], hand[1], 7.4, skin, lw);
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(lerp(sx, hand[0], 0.52), lerp(sy, hand[1], 0.52));
      ctx.lineWidth = 7.4; ctx.strokeStyle = jersey; ctx.stroke();
      ell(ctx, hand[0], hand[1], 4.7, 4.7); fs(ctx, skin, lw);
    };
    arm(-1, P.hL); arm(1, P.hR);
    // 머리
    ell(ctx, hx - 27.6, hy + 4, 4.6, 5.6); fs(ctx, skin, lw);
    ell(ctx, hx + 27.6, hy + 4, 4.6, 5.6); fs(ctx, skin, lw);
    ell(ctx, hx, hy, 28, 25.5); fs(ctx, skin, lw);
    drawFace(ctx, L, hx, hy);
    drawFrontHair(ctx, L, hx, hy, hair, lw);
    drawHeadgear(ctx, T, hx, hy, o.head || 'cap', lw, o.flap);
    // 손에 든 것
    if (o.glove) { const h = o.glove === 'L' ? P.hL : P.hR; drawGlove(ctx, h[0], h[1], lw, o.glove === 'L'); }
    if (o.ball) { const h = o.ball === 'L' ? P.hL : P.hR; drawBall(ctx, h[0], h[1] - 1, 3.7, lw * 0.8); }
    ctx.restore();
  }

  /* ================= 관절 캐릭터 =================
     몸과 머리를 돌려서(도 단위) 옆모습·뒷모습까지 그린다. 경기 장면의 투수와 타자가 쓴다.
     왼손잡이는 부르는 쪽에서 좌우를 뒤집고 o.mir = true 를 넘긴다 (글자만 다시 뒤집는다).
     o = { look, team, num, head:'cap'|'helmet', pose, bat:{at,v,lay,trail}, glove:'L'|'R', ball:'L'|'R', mitts, lw, shadow, mir }
     pose = {
       hip:[x,y], chest:[x,y], hd:[x,y](머리 중심·생략 가능), tilt(머리 기울기),
       yb 몸 방향: 0 정면 · +90 오른쪽을 봄 · -90 왼쪽을 봄 · ±180 등,  yh 머리 방향(-80..80),
       hL,hR 손 · fL,fR 발바닥  (L/R 은 캐릭터 자신의 왼쪽/오른쪽),
       eL,eR 팔꿈치가 향하는 쪽 [x,y] · kL,kR 무릎이 향하는 쪽 · tL,tR 발 기울기,
       aL,aR 팔 그리는 순서: 'b' 몸 뒤 · 'm' 몸 앞 · 'f' 머리 앞,  legF 몸통 앞에 그릴 다리,
       sL,sR 다리 길이 비율(카메라 쪽으로 뻗으면 짧아 보인다), zoom
     } */
  const rad = (d) => d * Math.PI / 180;
  const LEG = 14.5, ARM = 15, HEAD = 0.78, HEAD_UP = 25.5 * HEAD - 1.5;   // 서 있을 때 골반 -32, 가슴 -56
  const SLEEVE = 0.56;     // 소매가 덮는 위팔 길이 비율
  const mix = (a, b, t) => {
    const p = (c, i) => parseInt(c.slice(1 + i * 2, 3 + i * 2), 16);
    return 'rgb(' + [0, 1, 2].map((i) => Math.round(lerp(p(a, i), p(b, i), t))).join(',') + ')';
  };
  // 두 마디 관절: a→b 를 길이 l1, l2 로 잇는다. 꺾이는 점은 pref 방향 쪽을 고르고, 모자라면 늘인다
  function ik(a, b, l1, l2, pref) {
    const dx = b[0] - a[0], dy = b[1] - a[1];
    let d = Math.hypot(dx, dy) || 0.001;
    if (d > l1 + l2 - 0.02) { const k = (d + 0.02) / (l1 + l2); l1 *= k; l2 *= k; }
    const ux = dx / d, uy = dy / d;
    d = Math.max(d, Math.abs(l1 - l2) + 0.02);
    const al = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - al * al));
    const s = (-uy * pref[0] + ux * pref[1]) >= 0 ? 1 : -1;
    return [a[0] + ux * al - uy * h * s, a[1] + uy * al + ux * h * s];
  }
  function limb2(ctx, a, j, b, w, col1, col2, lw) {
    ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(j[0], j[1]); ctx.lineTo(b[0], b[1]);
    ctx.lineWidth = w + lw * 2; ctx.strokeStyle = OUT; ctx.stroke();
    ctx.lineWidth = w; ctx.strokeStyle = col2; ctx.stroke();
    if (col1 !== col2) { ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(j[0], j[1]); ctx.strokeStyle = col1; ctx.stroke(); }
  }

  // 고개를 돌린 머리. th: 라디안(+ 오른쪽을 봄). 머리 중심이 (0,0)이고 크기는 앞모습 머리와 같다
  function headYaw(ctx, L, T, th, kind, lw, mir) {
    const skin = SKIN[L.skin], hair = HAIR[L.hc], helmet = kind === 'helmet';
    const st = Math.sin(th), ct = Math.cos(th), as = Math.abs(st), sg = st < 0 ? -1 : 1;
    const az = (deg) => { const a = rad(deg) + th; return { x: 28 * Math.sin(a), c: Math.cos(a) }; };   // 얼굴 위의 한 점을 돌린 자리
    const sq = (c) => clamp(c * 1.08, 0.42, 1);
    const fr = (fn) => { ctx.save(); ctx.scale(sg, 1); fn(-28 * ct); ctx.restore(); };   // 오른쪽을 보는 기준으로 그리기 (xe: 보이는 쪽 귀)

    // 뒤로 늘어진 머리
    if (L.hair === 4) {
      const mb = 1 + as * 0.1, mf = 1 - as * 0.8, mL = sg > 0 ? mb : mf, mR = sg > 0 ? mf : mb;
      ctx.beginPath(); ctx.moveTo(-29 * mL, -8); ctx.quadraticCurveTo(-38 * mL, 22, -23 * mL, 33);
      ctx.lineTo(23 * mR, 33); ctx.quadraticCurveTo(38 * mR, 22, 29 * mR, -8); ctx.closePath(); fs(ctx, hair, lw);
    } else if (L.hair === 3) {
      const pf = clamp(ct * 0.85 - st * 0.95, -1.2, 1.2);
      ctx.beginPath(); ctx.moveTo(20 * pf, -16); ctx.quadraticCurveTo(51 * pf, -20, 45 * pf, 8);
      ctx.quadraticCurveTo(43 * pf, 22, 33 * pf, 24); ctx.quadraticCurveTo(39 * pf, 4, 24 * pf, -2); ctx.closePath(); fs(ctx, hair, lw);
    }
    // 가장자리에 걸친 귀
    [az(-90), az(90)].forEach((e) => { if (e.c <= 0.2 && e.c > -0.35) { ell(ctx, e.x * 0.986, 4, 4.6, 5.6); fs(ctx, skin, lw); } });
    // 코 (옆에서 볼 때만 살짝)
    if (as > 0.45) { ell(ctx, sg * (26.4 + (as - 0.45) * 3.4), 9.5, 3.1, 2.7); fs(ctx, skin, lw); }
    ell(ctx, 0, 0, 28, 25.5); fs(ctx, skin, lw);
    if (as > 0.45) { ell(ctx, sg * 25.4, 9.5, 2.7, 2.1); ctx.fillStyle = skin; ctx.fill(); }

    // 옆머리·뒷머리
    if (as > 0.15) fr((xe) => {
      ctx.save(); ell(ctx, 0, 0, 28, 25.5); ctx.clip();
      ctx.beginPath(); ctx.moveTo(xe + 13, -30); ctx.lineTo(xe + 12, -9); ctx.lineTo(xe + 7.5, 3.5);
      ctx.lineTo(xe + 2.5, 5.5); ctx.quadraticCurveTo(xe - 2, 16, -32, 20); ctx.lineTo(-32, -30); ctx.closePath();
      ctx.fillStyle = L.hair === 5 ? mix(hair, skin, 0.55) : hair; ctx.fill();
      if (L.hair !== 5) { ctx.lineWidth = lw * 0.7; ctx.strokeStyle = OUT; ctx.stroke(); }
      ctx.restore();
    });

    // 얼굴
    ctx.save(); ell(ctx, 0, 0, 27.2, 24.7); ctx.clip();
    const seen = [];
    [-23, 23].forEach((d) => {
      const e = az(d); if (e.c < 0.3) return;
      const inn = d < 0 ? 1 : -1, x = e.x * 0.93, k = sq(e.c);
      seen.push([x, k]);
      ctx.save(); ctx.translate(x, 0); ctx.scale(k, 1);
      drawBrow(ctx, L, 0, 8, inn); drawEye(ctx, L, 0, 8, inn);
      if (L.extra === 2) { ell(ctx, 0, 8, 7.8, 7.8); ctx.fillStyle = 'rgba(255,255,255,.16)'; ctx.fill(); ctx.lineWidth = 1.7; ctx.strokeStyle = '#22202b'; ctx.stroke(); }
      ctx.restore();
    });
    ctx.fillStyle = 'rgba(255,110,110,.3)';
    [-40, 40].forEach((d) => { const e = az(d); if (e.c > 0.2) { ell(ctx, e.x * 0.9, 14, 5.4 * sq(e.c), 3.3); ctx.fill(); } });
    ctx.save(); ctx.translate(28 * st * 0.62, 0); ctx.scale(clamp(ct * 1.05, 0.5, 1), 1); drawMouth(ctx, L, 0, 17); ctx.restore();
    if (L.extra === 1) {
      const e = az(-40);
      if (e.c > 0.25) {
        ctx.save(); ctx.translate(e.x * 0.9, 13.4); ctx.scale(sq(e.c), 1); ctx.beginPath();
        for (let i = 0; i < 10; i++) { const r = i % 2 ? 1.9 : 4.3, a = -Math.PI / 2 + i * Math.PI / 5; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
        ctx.closePath(); ctx.fillStyle = '#ffd43b'; ctx.fill(); ctx.lineWidth = 1.1; ctx.strokeStyle = OUT; ctx.stroke(); ctx.restore();
      }
    } else if (L.extra === 2) {
      ctx.lineWidth = 1.7; ctx.strokeStyle = '#22202b'; ctx.beginPath();
      if (seen.length === 2) { ctx.moveTo(seen[0][0] + 7.8 * seen[0][1], 7); ctx.lineTo(seen[1][0] - 7.8 * seen[1][1], 7); }
      else if (seen.length === 1) { ctx.moveTo(seen[0][0] - sg * 7.8 * seen[0][1], 7); ctx.lineTo(-sg * 28 * ct, 5); }   // 안경다리
      ctx.stroke();
    } else if (L.extra === 3) {
      const e = az(2);
      if (e.c > 0.3) {
        ctx.save(); ctx.translate(e.x * 0.66 + 1, 12.5); ctx.scale(sq(e.c), 1); ctx.rotate(-0.22);
        ctx.beginPath(); ctx.roundRect(-5.5, -2, 11, 4, 1.6); ctx.fillStyle = '#f6e7c8'; ctx.fill();
        ctx.lineWidth = 0.9; ctx.strokeStyle = '#b89b6a'; ctx.stroke(); ctx.restore();
      }
    } else if (L.extra === 4) {
      ctx.fillStyle = 'rgba(150,84,48,.6)';
      [-36, 36].forEach((d) => {
        const e = az(d); if (e.c < 0.3) return;
        [[-3.7, 11], [0.3, 13.4], [3.3, 10.6]].forEach(([dx, y]) => { ell(ctx, e.x * 0.9 + dx * sq(e.c), y, 0.9, 0.9); ctx.fill(); });
      });
    }
    ctx.restore();

    // 보이는 쪽 귀
    if (as > 0.2) fr((xe) => {
      ell(ctx, xe, 4.5, 4.8 * clamp(as * 1.15, 0.6, 1), 5.9); fs(ctx, skin, lw);
      ctx.beginPath(); ctx.arc(xe + 0.6, 4.8, 2.4, Math.PI * 0.55, Math.PI * 1.45); ctx.lineWidth = lw * 0.7; ctx.strokeStyle = 'rgba(120,70,50,.55)'; ctx.stroke();
    });
    // 앞머리
    if (L.hair !== 5) {
      [-1, 1].forEach((s) => {
        const e = az(s * 80); if (e.c < -0.3 || e.c > 0.4) return;
        ctx.beginPath(); ctx.moveTo(s * 27.6, -7);
        if (L.hair === 4) { ctx.quadraticCurveTo(s * 31, 10, s * 26, 21); ctx.lineTo(s * 21.5, 8); ctx.lineTo(s * 21.5, -5); }
        else { ctx.quadraticCurveTo(s * 30.5, 4, s * 24, 10); ctx.lineTo(s * 21.5, -5); }
        ctx.closePath(); fs(ctx, hair, lw);
        if (L.hair === 1) {
          ctx.beginPath(); ctx.moveTo(s * 27, -9); ctx.lineTo(s * 37.5, -3); ctx.lineTo(s * 28, 0);
          ctx.lineTo(s * 35.5, 8.5); ctx.lineTo(s * 25, 7); ctx.closePath(); fs(ctx, hair, lw);
        }
      });
      if (L.hair === 1 && as > 0.4) fr(() => {     // 뒤통수의 삐죽 머리
        ctx.beginPath(); ctx.moveTo(-26, -6); ctx.lineTo(-37, 0); ctx.lineTo(-27.5, 3);
        ctx.lineTo(-35, 11); ctx.lineTo(-24, 12); ctx.closePath(); fs(ctx, hair, lw);
      });
      if (L.hair === 2) {
        const pts = [[-23, -6], [-17, 3.2], [-11.5, -2], [-5.5, 4], [0.5, -2], [7, 3.4], [13, -2], [19, 2.6], [23, -6]];
        ctx.beginPath();
        pts.forEach(([x, y], i) => { const xx = 28 * Math.sin(clamp(Math.asin(x / 28) + th, -1.35, 1.35)); if (i) ctx.lineTo(xx, y); else ctx.moveTo(xx, y); });
        ctx.closePath(); fs(ctx, hair, lw);
      }
    }

    // 모자·헬멧
    const w = helmet ? 29.6 : 28.6, dome = T.c2, brimC = helmet ? T.c2 : T.c1;
    const yBk = -5 + as * (helmet ? 12 : 7);     // 뒤쪽은 더 깊이 덮는다
    const yL = sg > 0 ? yBk : -5, yR = sg > 0 ? -5 : yBk;
    if (helmet && as > 0.2) fr((xe) => { ell(ctx, xe + 1, 4, 8.6, 11.2); fs(ctx, dome, lw); });   // 귀 덮개
    ctx.beginPath(); ctx.moveTo(-w, yL);
    ctx.bezierCurveTo(-w - 2.4, -37, w + 2.4, -37, w, yR);
    ctx.quadraticCurveTo(st * 14, -11.5 + as * 5, -w, yL); ctx.closePath(); fs(ctx, dome, lw);
    const bw = helmet ? 21 : 25, ext = helmet ? 9 : 14, bd = helmet ? 1.2 : 3.6;
    const x1 = st * 26 - ct * bw, x2 = st * 26 + ct * bw, x3 = st * (28 + ext);
    const bl = Math.min(x1, x2, x3), br = Math.max(x1, x2, x3), bc = (bl + br) / 2, hw = Math.max(6, (br - bl) / 2);
    ctx.beginPath(); ctx.moveTo(bc - hw, -6.8); ctx.quadraticCurveTo(bc, -13 + as * 5, bc + hw, -6.8);
    ctx.quadraticCurveTo(bc + hw + 2, -2.4, bc + hw - 5, -1.2); ctx.quadraticCurveTo(bc, bd * (1 - as * 0.6), bc - hw + 5, -1.2);
    ctx.quadraticCurveTo(bc - hw - 2, -2.4, bc - hw, -6.8); ctx.closePath(); fs(ctx, brimC, lw);
    if (ct > 0.5) {
      ctx.save(); ctx.translate(28 * st * 0.72, -19); ctx.scale(ct * (mir ? -1 : 1), 1);
      ctx.fillStyle = T.c3; ctx.font = '900 13px "Arial Black", Arial, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(T.cap, 0, 0); ctx.restore();
    }
    if (helmet) { ctx.fillStyle = 'rgba(255,255,255,.34)'; ell(ctx, -13 * ct - st * 4, -22, 8.5, 4, -0.55 * (sg > 0 || as < 0.3 ? 1 : -1)); ctx.fill(); }
    else { ell(ctx, st * 4, -28.6, 2.3, 1.4); fs(ctx, brimC, lw * 0.7); }
  }

  function figure(ctx, o) {
    const L = o.look, T = o.team, lw = o.lw || 1.8, P = o.pose, HS = o.hs || HEAD;
    const skin = SKIN[L.skin], UF = Uniform.of(T), PANTS = UF.pants, jersey = UF.body, trim = UF.belt;
    const H = P.hip, C = P.chest;
    const yb = rad(P.yb || 0), cb = Math.cos(yb), sb = Math.sin(yb), acb = Math.abs(cb), yh = rad(clamp(P.yh || 0, -80, 80));
    ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    if (o.shadow !== false) { ctx.fillStyle = 'rgba(0,0,0,.26)'; ell(ctx, (P.fL[0] + P.fR[0]) / 2, 1.5, 16 + Math.abs(P.fL[0] - P.fR[0]) * 0.55, 5); ctx.fill(); }
    if (P.zoom) ctx.scale(P.zoom, P.zoom);
    // 몸통 축 (가슴 → 골반)
    let ux = H[0] - C[0], uy = H[1] - C[1]; const ul = Math.hypot(ux, uy) || 1; ux /= ul; uy /= ul;
    const at = (b, n, u) => [b[0] + uy * n + ux * u, b[1] - ux * n + uy * u];   // n: 옆으로, u: 골반 쪽으로
    const wS = lerp(8.5, 14.5, acb), wH = lerp(8, 12.5, acb);
    const side = [['L', 1], ['R', -1]];

    const legs = side.map(([k, s]) => {
      const f = P['f' + k], an = [f[0], f[1] - 4.5], a = at(H, s * 6.5 * cb, 1.5), ls = LEG * (P['s' + k] || 1);
      return { k, s, f, an, a, d: -s * sb, kn: ik(a, an, ls, ls, P['k' + k] || [acb < 0.94 ? (sb < 0 ? -1 : 1) : s, -0.2]) };
    }).sort((p, q) => p.d - q.d);
    const drawLeg = (g) => {
      limb2(ctx, g.a, g.kn, g.an, 9.6, PANTS, PANTS, lw);
      ctx.beginPath(); ctx.moveTo(lerp(g.kn[0], g.an[0], 0.45), lerp(g.kn[1], g.an[1], 0.45)); ctx.lineTo(g.an[0], g.an[1]);
      ctx.lineCap = 'butt'; ctx.lineWidth = 9.6; ctx.strokeStyle = UF.side || UF.belt; ctx.stroke(); ctx.lineCap = 'round';   // 양말
      ctx.save(); ctx.translate(g.f[0], g.f[1] - 3.2); ctx.rotate(P['t' + g.k] || 0);
      ell(ctx, sb * 3 + (1 - Math.abs(sb)) * g.s * 1.5, 0, lerp(6.8, 8.3, Math.abs(sb)), 4.2); fs(ctx, trim, lw); ctx.restore();
    };

    const arms = side.map(([k, s]) => {
      const a = at(C, s * 13 * cb, 4.5), h = P['h' + k], la = ARM * (P['r' + k] || 1), d = -s * sb;
      let el = ik(a, h, la, la, P['e' + k] || [-sb * 0.6 + s * cb * 0.6, 1]);
      const j = P['j' + k], w = P['w' + k] == null ? 1 : P['w' + k];      // 팔꿈치 자리를 직접 정한 자세 (w 만큼 섞는다)
      if (j && w > 0) el = [lerp(el[0], j[0], w), lerp(el[1], j[1], w)];
      return { k, s, a, h, d, el, lay: P['a' + k] || (d > 0.25 ? 'f' : d < -0.25 ? 'b' : 'm') };
    }).sort((p, q) => p.d - q.d);
    // 팔: 어깨의 둥근 소매(유니폼) → 맨살 위팔·팔꿈치 → 아래팔 → 손. 몸통과 색이 달라 팔이 따로 보인다
    const seg = (p, q, w, col) => { ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.lineWidth = w; ctx.strokeStyle = col; ctx.stroke(); };
    const drawArms = (lay) => arms.forEach((g) => {
      if (g.lay !== lay) return;
      const a = g.a, dx = g.el[0] - a[0], dy = g.el[1] - a[1], dl = Math.hypot(dx, dy) || 1;
      const on = (f, add) => [a[0] + dx * f + dx / dl * (add || 0), a[1] + dy * f + dy / dl * (add || 0)];
      limb2(ctx, a, g.el, g.h, 6.6, skin, skin, lw);
      ell(ctx, a[0], a[1], 4.6 + lw, 4.6 + lw); ctx.fillStyle = OUT; ctx.fill();
      ctx.lineCap = 'butt';
      seg(a, on(SLEEVE, lw * 0.9), 9.2 + lw * 2, OUT);
      seg(a, on(SLEEVE), 9.2, UF.sleeve);
      seg(on(SLEEVE - 0.17), on(SLEEVE), 9.2, UF.cuff[0]);
      ctx.lineCap = 'round';
      ell(ctx, a[0], a[1], 4.6, 4.6); ctx.fillStyle = UF.sleeve; ctx.fill();
      ell(ctx, g.h[0], g.h[1], 4.7, 4.7); fs(ctx, o.mitts ? UF.mitts : skin, lw);
      if (o.glove === g.k) drawGlove(ctx, g.h[0], g.h[1], lw, sb <= 0);
      if (o.ball === g.k) drawBall(ctx, g.h[0], g.h[1] - 1, 3.7, lw * 0.8);
    });

    const text = (str, p, px, k) => {
      ctx.save(); ctx.translate(p[0], p[1]); ctx.rotate(Math.atan2(-ux, uy)); ctx.scale((o.mir ? -1 : 1) * k, 1);
      ctx.fillStyle = UF.num; ctx.font = '900 ' + px + 'px "Arial Black", Arial, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(str, 0, 0); ctx.restore();
    };
    const drawTorso = () => {
      const mv = (p) => ctx.moveTo(p[0], p[1]), ln = (p) => ctx.lineTo(p[0], p[1]), qd = (c, p) => ctx.quadraticCurveTo(c[0], c[1], p[0], p[1]);
      ctx.beginPath(); mv(at(C, -(wS + 1), 4)); qd(at(C, -(wS + 2), 0), at(C, -(wS - 5), 0)); ln(at(C, wS - 5, 0)); qd(at(C, wS + 2, 0), at(C, wS + 1, 4));
      ln(at(H, wH, 3)); qd(at(H, 0, 7.5), at(H, -wH, 3)); ctx.closePath(); fs(ctx, jersey, lw);
      // 바지 윗부분과 벨트
      ctx.beginPath(); mv(at(H, -wH + 0.2, 1)); ln(at(H, wH - 0.2, 1)); ln(at(H, wH, 3)); qd(at(H, 0, 7.5), at(H, -wH, 3)); ctx.closePath(); ctx.fillStyle = PANTS; ctx.fill();
      ctx.beginPath(); mv(at(H, -wH + 0.1, 1)); ln(at(H, -wH, 3)); qd(at(H, 0, 7.5), at(H, wH, 3)); ln(at(H, wH - 0.1, 1)); ctx.lineWidth = lw; ctx.strokeStyle = OUT; ctx.stroke();
      ctx.beginPath(); mv(at(H, -wH + 1, 0)); ln(at(H, wH - 1, 0)); ctx.lineCap = 'butt'; ctx.lineWidth = 3.2; ctx.strokeStyle = trim; ctx.stroke(); ctx.lineCap = 'round';
      if (cb > 0.25) {          // 앞: 단추 줄과 가슴 번호
        const a0 = at(C, sb * wS * 0.9, 9), a1 = at(H, sb * wH * 0.9, -1.6);
        ctx.beginPath(); mv(a0); ln(a1); ctx.lineWidth = 1; ctx.strokeStyle = UF.pipe; ctx.stroke();
        if (o.num != null && cb > 0.6) text(String(o.num), at(C, sb * wS * 0.9 + 6.5 * cb, 16.5), 8.5, cb);
      } else if (cb < -0.25) {  // 등 번호
        if (o.num != null) text(String(o.num), at(C, -sb * wS * 0.45, 14), 12.5, clamp(-cb * 1.15, 0.4, 1));
      } else {                  // 옆: 소매 이음선
        ctx.beginPath(); mv(at(C, -sb * wS * 0.55, 3)); ln(at(H, -sb * wH * 0.55, -1.6)); ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(255,255,255,.28)'; ctx.stroke();
      }
    };
    const drawBatNow = (lay) => {
      const b = o.bat; if (!b || (b.lay || 'f') !== lay) return;
      if (b.trail && b.trail.length > 1) {      // 스윙 잔상
        ctx.beginPath();
        b.trail.forEach((q, i) => { if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); });
        for (let i = b.trail.length - 1; i >= 0; i--) ctx.lineTo(b.trail[i][2], b.trail[i][3]);
        ctx.closePath(); ctx.fillStyle = 'rgba(255,255,255,' + (b.fade == null ? 0.3 : b.fade).toFixed(3) + ')'; ctx.fill();
      }
      drawBat(ctx, b.at[0], b.at[1], Math.atan2(b.v[1], b.v[0]), Math.max(12, Math.hypot(b.v[0], b.v[1])), lw, b.col || '#e9c27d');
    };

    drawArms('b');
    drawBatNow('b');
    legs.forEach((g) => { if (P.legF !== g.k) drawLeg(g); });
    drawTorso();
    legs.forEach((g) => { if (P.legF === g.k) drawLeg(g); });
    drawArms('m');
    const hu = 25.5 * HS - 1.5;
    const hd = P.hd ? [P.hd[0], P.hd[1] - (hu - HEAD_UP)] : [C[0] - ux * hu + Math.sin(yh) * 2, C[1] - uy * hu];
    ctx.save(); ctx.translate(hd[0], hd[1]); if (P.tilt) ctx.rotate(P.tilt); ctx.scale(HS, HS);
    headYaw(ctx, L, T, yh, o.head || 'cap', lw / HS, o.mir);
    ctx.restore();
    drawBatNow('f');
    arms.forEach((g) => { if (P['hf' + g.k] && g.lay !== 'f') { ell(ctx, g.h[0], g.h[1], 4.7, 4.7); fs(ctx, o.mitts ? UF.mitts : skin, lw); } });   // 방망이를 쥔 건너편 손
    drawArms('f');
    ctx.restore();
  }

  /* ---------- 투구 동작 ----------
     오른손 투수 기준 (왼손은 좌우를 뒤집어 그린다). t: 0..1, RELEASE 에서 공이 손을 떠난다.
     세트(옆모습) → 글러브를 얼굴 앞으로 올림 → 앞다리 들기 → 내딛으며 몸을 연다 → 던지기 → 마무리 */
  const RELEASE = 0.7;
  const PX = -9;      // 투수판의 3루 쪽(오른손 기준)에 서서, 내딛으면서 가운데로 온다
  function pitchSide(t) {
    const K = (keys) => { const v = kf(t, keys); return [v[0] + PX, v[1]]; }, N = (keys) => kf(t, keys);
    const chest = K([[0, [-1.5, -56]], [0.18, [1.5, -56.5]], [0.4, [3, -56.5]], [0.57, [14, -46]], [RELEASE, [17.5, -44]], [0.84, [19.5, -39.5]], [1, [14, -49]]]);
    const ho = N([[0, [-1.5, -18.5]], [0.4, [-1, -18.5]], [0.57, [0.5, -18.5]], [RELEASE, [2.5, -18]], [0.84, [2, -16]], [1, [0.5, -18.5]]]);
    return {
      clip: ['pitch', t],
      yb: N([[0, -90], [0.2, -92], [0.4, -104], [0.5, -84], [0.57, -52], [0.66, -10], [RELEASE, 4], [0.84, 26], [1, 8]]),
      yh: N([[0, -60], [0.2, -60], [0.4, -42], [0.57, -16], [0.68, 0], [1, 0]]),
      hip: K([[0, [0, -32]], [0.18, [1, -32]], [0.4, [1.5, -32.5]], [0.57, [13, -23]], [RELEASE, [14, -22.5]], [0.84, [15, -22]], [1, [13, -25.5]]]),
      chest, hd: [chest[0] + ho[0], chest[1] + ho[1]],
      tilt: N([[0, 0], [0.57, 0], [RELEASE, 0.14], [0.84, 0.1], [1, 0]]),
      fR: K([[0, [2, 0]], [0.57, [2, 0]], [RELEASE, [1, -1.5]], [0.84, [-4, -11]], [1, [0, 1]]]),                                     // 축발
      fL: K([[0, [-4, 1.5]], [0.14, [5, 1]], [0.24, [2, -2]], [0.4, [-12, -20]], [0.48, [-8, -12]], [0.57, [27, 6]], [1, [26, 5]]]),   // 내딛는 발
      kL: [t < 0.5 ? -1 : 1, -0.2], kR: [-1, t < 0.55 ? -0.2 : 0.2],
      tL: N([[0.24, 0], [0.4, -0.5], [0.5, -0.2], [0.57, 0]]),
      sR: N([[0.5, 1], [0.57, 0.66], [RELEASE, 0.66], [0.84, 0.82], [1, 1]]), sL: N([[0.5, 1], [0.57, 0.9], [1, 0.95]]),
      legF: t > 0.22 && t < 0.52 ? 'L' : null,
      hL: K([[0, [-17.5, -50]], [0.18, [-25, -63]], [0.3, [-23.5, -61]], [0.4, [-13, -51.5]], [0.48, [-19, -50]], [0.57, [33, -45]], [0.64, [26, -39]], [RELEASE, [21.5, -37]], [0.84, [24, -32]], [1, [31, -25]]]),   // 글러브
      hR: K([[0, [-15.5, -49.5]], [0.18, [-23, -61]], [0.3, [-22, -59.5]], [0.4, [-11.5, -51]], [0.48, [-1, -33]], [0.57, [-9, -60]], [0.64, [-11, -69]], [RELEASE, [-7, -72]], [0.76, [12, -44]], [0.84, [31, -15]], [1, [-4, -25]]]),   // 공 쥔 손
      aR: t < 0.62 ? 'b' : 'f', aL: t < 0.8 ? 'f' : 'm',
      eR: t > 0.5 && t < 0.72 ? [-1, 0.5] : null,
      rL: N([[0.48, 1], [0.57, 0.62], [RELEASE, 0.75], [1, 0.8]]), rR: N([[0.84, 1], [1, 0.78]]),      // 글러브 낀 팔은 홈 쪽으로 뻗었다가 가슴에 붙이므로 짧아 보인다
      zoom: N([[0.45, 1], [RELEASE, 1.07], [1, 1.07]]),
    };
  }

  /* ---------- 타격 동작 ----------
     오른손 타자 기준: 홈플레이트가 오른쪽, 포수 뒤에서 보므로 몸의 옆면이 보인다 (왼손은 좌우를 뒤집어 그린다).
     준비 자세는 실제 타격 기본기를 따른다: 두 손은 뒤쪽 어깨 높이, 방망이는 어깨 위로 45도쯤 눕히고, 팔꿈치는 아래로 내린다.
     ld: 0 서 있음 → 1 앞발 들고 손을 뒤로 → 2 내딛고 준비,  sw: 0 → 0.6 맞는 순간 → 1 마무리,
     cy: 맞히는 높이(캐릭터 좌표),  time: 초 (서 있을 때 방망이를 살짝 흔든다) */
  const BAT_LEN = 48;
  function batSide(q) {
    const bk = q.bunt || 0, sw = bk > 0 ? 0.6 * bk : q.sw || 0, ld = clamp(bk > 0 ? 2 : q.ld || 0, 0, 2), t = q.time || 0;      // bunt: 번트 자세 (0 → 1, 방망이를 플레이트 위로 눕혀 내민다)
    const lift = ld <= 1 ? ld : 2 - ld, back = Math.min(ld, 1), plant = Math.max(0, ld - 1);
    const wag = sw > 0 ? 0 : 1 - back, w1 = Math.sin(t * 3.1) * wag, w2 = Math.sin(t * 1.9 + 1) * wag;
    const cy = clamp(q.cy == null ? -43 : q.cy, -60, -27);
    const K = (keys) => kf(sw, keys);
    // 손(아래 손)과 방망이. 방망이는 수평면에서 도는 각도 psi(0 = 플레이트 쪽, 90 = 카메라 쪽)와 세운 각도 eps 로 정한다
    const Gs = (s) => kf(s, [[0, [6 - back * 2 + w1 * 0.5, -47 - back * 1.5 + w2 * 0.5]], [0.3, [4, -45]], [0.45, [11, -41 + (cy + 43) * 0.5]], [0.6, [25, cy]], [0.8, [32, Math.min(cy, -50) - 6]], [1, [-9, -60]]]);
    const Vs = (s) => {
      const p = rad(kf(s, [[0, 140 + back * 3 + w1 * 4], [0.3, 100], [0.45, 46], [0.6, 0], [0.8, -70], [1, -165]]));
      const e = rad(kf(s, [[0, 50 - back * 3 + w2 * 3], [0.3, 24], [0.45, 8], [0.6, 0], [0.8, 30], [1, 38]]));
      return [Math.cos(e) * Math.cos(p), -Math.sin(e) + Math.cos(e) * Math.sin(p) * 0.2];
    };
    const G = Gs(sw), v = Vs(sw);
    // 3D 로 그릴 때 쓰는 방망이의 진짜 방향 (x 플레이트 쪽, y 위, z 카메라 쪽)
    const p3 = rad(kf(sw, [[0, 140 + back * 3 + w1 * 4], [0.3, 100], [0.45, 46], [0.6, 0], [0.8, -70], [1, -165]])), e3 = rad(kf(sw, [[0, 50 - back * 3 + w2 * 3], [0.3, 24], [0.45, 8], [0.6, 0], [0.8, 30], [1, 38]]));
    const chest = K([[0, [3 - back * 2 + plant * 1.5, -52 + w2 * 0.6]], [0.3, [5, -51.5]], [0.6, [7, -52.5]], [1, [6, -54.5]]]);
    const hold = K([[0, 1], [0.26, 0]]);      // 준비 자세의 팔 모양을 얼마나 지키는가
    const pose = {
      yb: K([[0, 88 - back * 6], [0.3, 98], [0.6, 126], [1, 134]]),
      yh: K([[0, 60], [0.6, 66], [1, 72]]),
      hip: K([[0, [-1 - back * 2 + plant * 2, -28.5 + w2 * 0.5]], [0.3, [0, -28.5]], [0.6, [2, -29.5]], [1, [3, -30.5]]]),
      chest,
      fR: K([[0, [-6, 2]], [0.6, [-5, 2]], [1, [-4.5, 2]]]),                                // 뒷발 (카메라 쪽)
      fL: K([[0, [7 + plant * 3 - lift, -2 - lift * 7]], [0.3, [10, -2]], [1, [10, -2]]]),    // 앞발
      kR: [1, K([[0, -0.2], [0.6, 0.5], [1, 0.6]])], kL: [1, -0.2],
      tR: K([[0, 0], [0.6, 0.5], [1, 0.65]]),
      hL: G, hR: [G[0] + v[0] * 4.5, G[1] + v[1] * 4.5],
      aR: sw < 0.84 ? 'f' : 'm', aL: 'b', hfL: sw < 0.4,                    // 앞팔(왼팔)은 몸 건너편이라 몸통 뒤로 가고, 방망이 쥔 손만 보인다
      jR: [chest[0] - 9.5 - back, chest[1] + 11.5 - back], wR: hold,        // 뒤팔 팔꿈치는 45도쯤 아래·뒤로
      jL: [chest[0] + 3.5, chest[1] + 13], wL: hold,
      rR: K([[0.3, 1], [0.45, 0.72], [0.6, 1]]),                            // 휘두르는 중간에는 팔이 이쪽을 향해 짧아 보인다
      eR: [K([[0, -0.3], [0.6, 0.15], [0.8, 0.8], [1, 1]]), K([[0, 1], [0.6, 1], [1, -0.25]])], eL: [0.2, 1],
    };
    const bat = { at: [G[0] - v[0] * 2, G[1] - v[1] * 2], v: [v[0] * BAT_LEN, v[1] * BAT_LEN], lay: sw < 0.84 ? 'f' : 'b', d3: [Math.cos(e3) * Math.cos(p3), Math.sin(e3), Math.cos(e3) * Math.sin(p3)] };
    if (bk > 0) { bat.slide = bk; pose.hR = [G[0] + v[0] * lerp(4.5, 19, bk), G[1] + v[1] * lerp(4.5, 19, bk)]; }      // 위 손은 방망이 가운데로 올려 잡는다
    else if (sw > 0.2 && sw < 0.97) {
      bat.trail = [];
      for (let i = 0; i < 9; i++) {
        const s = sw - i * 0.045; if (s < 0.14) break;
        const g = Gs(s), d = Vs(s);
        bat.trail.push([g[0] + d[0] * BAT_LEN, g[1] + d[1] * BAT_LEN, g[0] + d[0] * BAT_LEN * 0.42, g[1] + d[1] * BAT_LEN * 0.42]);
      }
      bat.fade = 0.26 * clamp(1 - Math.abs(sw - 0.58) * 3.2, 0, 1);
    }
    pose.clip = ['swing', sw, t];
    return { pose, bat, head: 'helmet', mitts: '#f2f2f2' };
  }

  /* ---------- 앞모습 포즈 ---------- */
  const READY = { hL: [-22, -21], hR: [22, -21], fL: [-13, 0], fR: [13, 0], dy: 3, lean: 0 };
  // 땅볼을 줍는 자세 (k: 0 서 있음 → 1 허리를 깊이 숙이고 글러브를 땅에 댄다)
  const scoopPose = (k) => ({ hL: [lerp(-22, -6, k), lerp(-21, -7, k)], hR: [lerp(22, 6, k), lerp(-21, -7, k)], fL: [lerp(-13, -16, k), 0], fR: [lerp(13, 16, k), 0], dy: 3 + 7 * k, lean: 0, bend: k });
  const STAND = { hL: [-20, -22], hR: [20, -22], fL: [-9, 0], fR: [9, 0], dy: 0, lean: 0 };
  function runPose(phase) {
    const s = Math.sin(phase), c = Math.cos(phase);
    return { clip: ['run', phase], hL: [-19, -27 + s * 7], hR: [19, -27 - s * 7], fL: [-8, Math.min(0, -c * 7)], fR: [8, Math.min(0, c * 7)], dy: Math.abs(s) * -1.5, lean: 0 };
  }
  /* ---------- 카드 속 선수 ----------
     타자: 가슴이 보이는 쪽에서 본 준비 자세 (두 손은 뒤쪽 어깨, 방망이는 어깨 위로 45도, 앞팔은 가슴 앞을 가로지른다)
     투수: 공을 뒤로 들어 올리고 글러브를 앞으로 내민 순간.  왼손잡이는 좌우를 뒤집는다 */
  const CARD_BAT = (() => {
    const chest = [-1, -53], v = [-0.62, -0.78], top = [-16.4, -53.5], G = [top[0] - v[0] * 4.5, top[1] - v[1] * 4.5];
    return {
      pose: {
        yb: 12, yh: 36, hip: [0, -30], chest, fR: [-12.5, 0], fL: [12.5, 0], kR: [-1, -0.2], kL: [1, -0.2],
        hR: top, hL: G, aR: 'f', aL: 'm', jR: [-22, -40.5], eL: [0, 1], rL: 0.86,
      },
      bat: { at: [G[0] - v[0] * 2, G[1] - v[1] * 2], v: [v[0] * 46, v[1] * 46], lay: 'f' },
      head: 'helmet', mitts: '#f2f2f2',
    };
  })();
  const cardSpec = (card) => (card.kind === 'bat' ? CARD_BAT : { pose: Object.assign(pitchSide(0.63), { zoom: 1 }), glove: 'L', ball: 'R' });
  // yaw: 3D 로 그릴 때 몸을 돌리는 각도(라디안). 3D 를 쓰지 않으면 2D 그림으로 그린다
  function cardFigure(ctx, card, team, lw, yaw) {
    const left = card.hand === 'L';
    const o = cardSpec(card);
    // 3D 사람 모델이 있으면 타자 카드는 실제 사람의 준비 자세를 쓴다 (계산한 자세는 먼 쪽 팔이 몸에 묻혀 끊겨 보였다)
    const real = card.kind === 'bat' && typeof G3 !== 'undefined' && G3.hasModels && G3.hasModels();
    if (typeof G3 !== 'undefined' && G3.cardFigure(ctx, card, team, real ? batSide({ ld: 0, sw: 0, cy: null, time: 0.6 }) : o, (yaw || 0) + (real ? (card.hand === 'L' ? 1.0 : -1.0) : 0))) return;      // 앞쪽 비스듬히 보이게 돌린다
    ctx.save(); if (left) ctx.scale(-1, 1);
    if (card.kind !== 'bat') ctx.translate(-4, 0);
    figure(ctx, Object.assign({ look: lookOf(card), team, num: card.no, lw: lw || 1.7, hs: 0.9, mir: left }, o));
    ctx.restore();
  }

  /* ---------- 카드 그림 ---------- */
  const GRADE_BG = {
    L: ['#fff6c2', '#ffb72e', '#8a4a00'],
    S: ['#f6e3ff', '#b266f5', '#3a0f6b'],
    R: ['#dcefff', '#4a90f0', '#0c2a66'],
    C: ['#f1f3f6', '#9aa7b8', '#38445a'],
  };
  function cardArt(canvas, card, team, yaw) {
    const ctx = canvas.getContext('2d'), w = canvas.width, h = canvas.height;
    const [c0, c1, c2] = GRADE_BG[card.g];
    const g = ctx.createRadialGradient(w / 2, h * 0.42, 4, w / 2, h * 0.5, w * 0.8);
    g.addColorStop(0, c0); g.addColorStop(0.5, c1); g.addColorStop(1, c2);
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    // 방사형 광선
    ctx.save(); ctx.translate(w / 2, h * 0.45); ctx.fillStyle = 'rgba(255,255,255,' + (card.g === 'C' ? 0.07 : 0.15) + ')';
    for (let i = 0; i < 12; i++) {
      ctx.rotate(Math.PI / 6); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-w * 0.09, -w); ctx.lineTo(w * 0.09, -w); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    // 바닥
    ctx.fillStyle = team.c2; ctx.globalAlpha = 0.55; ell(ctx, w / 2, h * 1.02, w * 0.62, h * 0.16); ctx.fill(); ctx.globalAlpha = 1;
    // 캐릭터
    const sc = h / 112;
    ctx.save(); ctx.translate(w / 2 + (card.kind === 'bat' ? (card.hand === 'L' ? -9 : 9) * sc : 0), h * 0.965); ctx.scale(sc, sc);
    cardFigure(ctx, card, team, 1.7, yaw);
    ctx.restore();
  }

  return { chibi, figure, pitchSide, batSide, runPose, cardFigure, cardArt, drawBall, READY, scoopPose, STAND, RELEASE, BAT_LEN, kf, ik, SKIN, HAIR, face: drawFace };
})();
