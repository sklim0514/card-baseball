// ui.js — 화면 흐름: 시작, 튜토리얼, 선수팩, 로비, 선수단, 상점, 리그, 결과
'use strict';

const UI = (() => {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  let st = Store.state, current = 'scr-title', toastTimer = 0, gameOpts = null;
  let flow = 0, modalClose = null;   // flow: 화면이 바뀔 때마다 오르는 번호 (늦게 끝난 일이 지난 화면을 건드리지 않게)
  const myTeam = () => teamById(st.team);
  const TUT_COINS = 500, SEASON_REWARD = [1500, 900, 600, 400, 300];

  /* ---------- 공통 ---------- */
  function show(id) {
    current = id; flow++;
    $$('.screen').forEach((s) => s.classList.toggle('on', s.id === id));
    $('#bg').style.display = id === 'scr-game' ? 'none' : '';
    Sfx.songStop(0.3); clearTimeout(songTimer);
    if (id !== 'scr-game') drawBg();
    window.scrollTo(0, 0);
  }
  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.hidden = false; t.classList.remove('show'); void t.offsetWidth; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 2200);
  }
  // 간단한 대화상자. [data-v] 버튼을 누르면 그 값으로 닫힌다. o.sticky면 바깥을 눌러도 닫히지 않는다
  function modal(html, wire, o = {}) {
    const m = $('#modal');
    m.innerHTML = `<div class="modal-box" role="dialog" aria-modal="true">${html}</div>`;
    m.hidden = false;
    return new Promise((res) => {
      const close = (v) => { if (modalClose !== close) return; modalClose = null; m.hidden = true; m.innerHTML = ''; m.onclick = null; res(v); };
      modalClose = close;
      m.onclick = (e) => {
        if (e.target === m) { if (!o.sticky) close(null); return; }
        const b = e.target.closest('[data-v]'); if (b && !b.disabled) close(b.dataset.v);
      };
      if (wire) wire($('.modal-box', m), close);
      // 첫 버튼에 초점을 주되, 창이 화면보다 길어도 맨 위(제목)부터 보이게 한다
      const first = $('button', m); if (first) first.focus({ preventScroll: true });
      m.scrollTop = 0;
    });
  }
  function drawBg() {
    const c = $('#bg'), w = window.innerWidth, h = window.innerHeight, d = Math.min(2, window.devicePixelRatio || 1);
    if (!w || !h) return;
    c.width = Math.round(w * d); c.height = Math.round(h * d);
    const x = c.getContext('2d'); x.setTransform(d, 0, 0, d, 0, 0);
    Field.setSize(w, h); Field.setCam(1);
    if (!G3.fieldImage(x, w, h, d)) Field.draw(x, { time: 0 });
  }
  function drawChibi(canvas, card, team, scale, dx = 0) {
    const x = canvas.getContext('2d');
    x.save(); x.translate(canvas.width / 2 + dx, canvas.height - 6); x.scale(scale, scale);
    Art.cardFigure(x, card, team, 1.7);
    x.restore();
  }
  function drawTitleArt() {
    const c = $('#titleArt'), x = c.getContext('2d');
    x.clearRect(0, 0, c.width, c.height);
    [['b04', 'busan', 2.25], ['p02', 'gwangju', 2.4], ['b01', 'seoul', 2.75], ['p01', 'daegu', 2.4], ['b05', 'daejeon', 2.25]].forEach(([id, tid, sc], i) => {
      const card = cardById(id);
      x.save(); x.translate(110 + i * 170, 292); x.scale(sc, sc);
      Art.cardFigure(x, card, teamById(tid), 1.7);
      x.restore();
    });
  }
  const tagOf = (c) => (c.kind === 'pit'
    ? c.pitches.map((k) => PITCH_TYPES[k].name).join(' · ')
    : ['장타형 타자', '수비형 타자', '주루형 타자'][c.s.indexOf(Math.max(...c.s))]);

  // 핫존·콜드존 표: 스트라이크존 아홉 칸 (포수 쪽에서 본 모습). 빨강 = 핫존, 파랑 = 콜드존
  function zoneHTML(card, cls = '') {
    const z = zonesOf(card), n = (v) => z.filter((x) => x === v).length;
    return `<span class="hz${cls ? ' ' + cls : ''}" role="img" aria-label="핫존 ${n(1)}칸, 콜드존 ${n(-1)}칸">${z.map((v) => `<i class="${v > 0 ? 'h' : v < 0 ? 'c' : ''}"></i>`).join('')}</span>`;
  }
  // 선수 카드
  function cardEl(id, opts = {}) {
    const base = cardById(id), p = st.owned[id] ? Store.live(id) : base, team = myTeam() || TEAMS[0];
    const names = base.kind === 'bat' ? BAT_STATS : PIT_STATS;
    const el = document.createElement(opts.button ? 'button' : 'div');
    if (opts.button) el.type = 'button';
    el.className = `card g-${base.g}` + (opts.cls ? ' ' + opts.cls : '');
    el.dataset.id = id;
    el.innerHTML = `
      <div class="card-top"><span class="card-grade">${GRADES[base.g].name}</span><span class="card-role">${base.kind === 'bat' ? '타자' : '투수'} · ${base.hand === 'L' ? '좌' : '우'}${base.kind === 'bat' ? '타' : '투'}</span></div>
      <div class="card-art"><canvas width="300" height="240"></canvas><span class="card-no">${base.no}</span>${base.kind === 'bat' ? zoneHTML(base) : ''}${opts.badge ? `<span class="card-badge">${esc(opts.badge)}</span>` : ''}</div>
      <div class="card-name">${esc(base.name)}</div>
      <ul class="card-stats">${names.map((n, i) => `<li><span>${n}</span><i><u style="width:${p.s[i]}%"></u></i><b>${p.s[i]}</b></li>`).join('')}</ul>
      ${opts.season ? recOf(id) : ''}
      <div class="card-tag">${esc(tagOf(base))}</div>`;
    Art.cardArt($('canvas', el), base, team);
    return el;
  }
  // 카드 자세히 보기: 3D 선수가 천천히 좌우로 돌고, 손가락으로 밀어 돌려 볼 수 있다
  function spinCard(cv, card) {
    if (!cv || !G3.on()) return;
    const team = myTeam() || TEAMS[0], t0 = performance.now();
    let own = 0, drag = null;
    const tick = (now) => {
      if (!cv.isConnected || !G3.on()) return;
      requestAnimationFrame(tick);
      Art.cardArt(cv, card, team, drag ? own : own + Math.sin((now - t0) / 1000 * 1.1) * 0.42);
    };
    cv.style.touchAction = 'none'; cv.style.cursor = 'grab';
    cv.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, own }; try { cv.setPointerCapture(e.pointerId); } catch (err) { /* 무시 */ } });
    cv.addEventListener('pointermove', (e) => { if (drag) own = clamp(drag.own + (e.clientX - drag.x) * 0.014, -0.85, 0.85); });
    const up = () => { drag = null; };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    requestAnimationFrame(tick);
  }
  function topbar(sel, o = {}) {
    const t = myTeam();
    const team = Store.user()
      ? `<button type="button" class="tb-team tb-acct" data-act="account" aria-label="계정 · ${esc(who())}">${emblemSVG(t, 34)}<span><b>${esc(t.full)}</b><small>${esc(who())} 감독 ▸</small></span></button>`
      : `<div class="tb-team">${emblemSVG(t, 34)}<b>${esc(t.full)}</b></div>`;
    $(sel).innerHTML = `
      ${o.back ? '<button type="button" class="tb-back" data-go="lobby">◀ 로비</button>' : team}
      <h1 class="tb-title">${esc(o.title || '')}</h1>
      <div class="tb-right"><span class="coins"><i class="coin"></i><b>${st.coins.toLocaleString('ko-KR')}</b></span>
      ${o.install && canInstall() ? '<button type="button" class="tb-btn tb-install" data-act="install" aria-label="앱 설치">⬇<span class="lbl"> 설치</span></button>' : ''}
      <button type="button" class="tb-btn" data-act="sound">${st.sound ? '소리 켬' : '소리 끔'}</button><claude-share></claude-share></div>`;
  }

  /* ---------- 앱으로 설치 ----------
     인터넷 주소로 열었을 때만 "설치" 버튼을 보여 준다 (Claude 안에서는 설치할 수 없고, 이미 앱으로 열었으면 필요 없다). 버튼은 어느 브라우저에서나 보인다.
     · 크롬·엣지·삼성 인터넷: 브라우저가 주는 설치 창을 띄운다 (진짜 앱처럼 깔린다).
     · 카카오톡 같은 앱 안의 화면: 설치 기능이 아예 없다 → 버튼을 누르면 바깥 브라우저(안드로이드는 크롬, 아이폰은 사파리)로 넘어가서 이어 설치한다.
     · 브레이브·파이어폭스 같은 안드로이드 브라우저: 홈 화면 바로가기만 만들어 준다 → 크롬으로 넘어가서 설치한다 (바로가기만 원하면 그것도 고를 수 있다).
     · 아이폰·아이패드: 웹 페이지가 설치 창을 띄울 수 없다 → 사파리의 "홈 화면에 추가" 순서를 알려 준다.
     넘어간 쪽에서는 주소 끝의 ?install=1 을 보고 설치를 바로 이어 간다 (resumeInstall) */
  let installEvt = null, installed = false;
  const inApp = () => (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  const canInstall = () => !installed && window.self === window.top && !window.claude && /^https?:$/.test(location.protocol) && !inApp();
  const isIOS = () => !/Android|Windows/i.test(navigator.userAgent) && (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));   // 아이패드는 맥이라고 알려 오므로 터치가 되는 맥이면 아이패드로 본다
  const installBtns = () => { $$('[data-act="install"]').forEach((b) => { b.hidden = !canInstall(); }); };
  const SHARE_ICON = '<svg class="ico" viewBox="0 0 24 24" width="20" height="20" role="img" aria-label="공유"><path d="M12 15V3M8 7l4-4 4 4M8 10H6.5A1.5 1.5 0 0 0 5 11.5v8A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5v-8a1.5 1.5 0 0 0-1.5-1.5H16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  // 지금 어떤 브라우저인가. chrome 은 "진짜 크롬"일 때만 참이다 (브레이브·웨일·앱 안의 화면도 크롬이라고 알려 오기 때문에 이름표(brands)를 먼저 본다)
  function browser() {
    const ua = navigator.userAgent, ios = isIOS(), android = /Android/i.test(ua);
    const brands = ((navigator.userAgentData && navigator.userAgentData.brands) || []).map((b) => b.brand).join(' | ');
    const kakao = /KAKAOTALK/i.test(ua), line = /\bLine\//i.test(ua);
    const inapp = kakao || line || /NAVER\(|Instagram|FBAN|FBAV|FB_IAB|DaumApps|BAND\/|everytimeApp|; wv\)/i.test(ua) || /Android WebView/i.test(brands);
    const brave = !!(navigator.brave && navigator.brave.isBrave) || /Brave/i.test(brands);
    const samsung = /SamsungBrowser/i.test(ua), firefox = /Firefox|FxiOS/i.test(ua);
    const other = brave || firefox || /EdgA|EdgiOS|OPR\/|OPT\/|Whale|DuckDuckGo|Vivaldi|YaBrowser|MiuiBrowser/i.test(ua);
    const chrome = !inapp && !other && !samsung && (brands ? /Google Chrome/i.test(brands) : /Chrome\/|CriOS/.test(ua));
    const safari = !inapp && !other && !samsung && /Safari\//.test(ua) && !/Chrome|Chromium|CriOS|Edg\//.test(ua);
    return { ios, android, kakao, line, inapp, brave, samsung, firefox, chrome, safari };
  }
  const pageUrl = () => location.origin + location.pathname;
  // 바깥 브라우저에서 이 게임을 여는 주소: chrome 안드로이드 크롬 · kakao 카카오톡이 여는 기본 브라우저(아이폰에서 쓴다) · line 라인이 여는 기본 브라우저 · safari 아이폰 사파리
  function outUrl(kind) {
    const to = pageUrl() + '?install=1';
    if (kind === 'kakao') return 'kakaotalk://web/openExternal?url=' + encodeURIComponent(to);
    if (kind === 'line') return to + '&openExternalBrowser=1';
    if (kind === 'safari') return 'x-safari-' + to;
    return `intent://${location.host}${location.pathname}?install=1#Intent;scheme=${location.protocol.replace(':', '')};package=com.android.chrome;end`;
  }
  const howList = (list) => `<ol class="how">${list.map((x) => `<li>${x}</li>`).join('')}</ol>`;
  const copyBox = () => `<div class="url-box"><code>${esc(pageUrl())}</code><button type="button" class="btn small ghost" id="copyUrl">주소 복사</button></div>`;
  function wireCopy(box) {
    const b = $('#copyUrl', box); if (!b) return;
    b.onclick = async () => {
      try { await navigator.clipboard.writeText(pageUrl()); b.textContent = '복사했어요'; }
      catch (e) { const r = document.createRange(); r.selectNodeContents($('code', box)); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); b.textContent = '주소를 길게 눌러 복사'; }
    };
  }
  const AFTER_INSTALL = '<p class="note">설치한 앱을 처음 열면 한 번 더 로그인해야 할 수 있어요. 게임 기록은 계정에 저장되어 있어서 그대로 이어져요.</p>';
  // 브라우저의 설치 창을 띄운다 (버튼을 누른 바로 그때만 띄울 수 있다)
  async function askInstall() {
    const e = installEvt; installEvt = null;
    try { e.prompt(); const r = await e.userChoice; if (r && r.outcome === 'accepted') { installed = true; toast('설치했어요. 홈 화면에서 열 수 있어요'); } } catch (err) { /* 무시 */ }
    installBtns();
  }
  // 설치 창을 띄울 수 없는 브라우저: 그 브라우저에서 직접 설치하는 순서를 알려 준다
  function installGuide(B) {
    let title = '앱으로 설치하기', how;
    if (B.ios && B.safari) {
      title = '아이폰·아이패드에 설치하기';
      how = howList([`사파리의 <b>공유 버튼</b> ${SHARE_ICON} 을 눌러요. 화면 아래(아이패드는 위)에 있고, 안 보이면 <b>⋯</b> 버튼을 먼저 눌러요.`, '목록을 아래로 내려 <b>홈 화면에 추가</b>를 눌러요.', '오른쪽 위의 <b>추가</b>를 누르면 홈 화면에 "카드 야구" 아이콘이 생겨요.']);
    } else if (B.ios) {
      title = '아이폰·아이패드에 설치하기';
      how = howList([`이 브라우저의 <b>공유 버튼</b> ${SHARE_ICON} 을 눌러 <b>홈 화면에 추가</b>가 있으면 그것을 눌러요.`, '없으면 아래 주소를 복사해서 <b>사파리</b>에서 열어요.', '사파리에서 공유 버튼 → <b>홈 화면에 추가</b> → <b>추가</b>를 누르면 돼요.']) + copyBox();
    } else if (B.android && B.samsung) {
      how = howList(['화면 아래의 <b>메뉴(≡)</b>를 눌러요.', '<b>현재 페이지 추가</b>를 누르고 <b>홈 화면</b>을 골라요. (<b>앱 설치</b>가 보이면 그것을 눌러도 돼요.)', '<b>추가</b>를 누르면 홈 화면에 아이콘이 생겨요.']);
    } else if (B.android && B.firefox) {
      how = howList(['주소창 옆의 <b>메뉴(⋮)</b>를 눌러요.', '<b>홈 화면에 추가</b>(또는 <b>설치</b>)를 눌러요.', '<b>추가</b>를 누르면 홈 화면에 아이콘이 생겨요.']);
    } else if (B.android) {
      how = howList(['브라우저의 <b>메뉴(⋮)</b>를 눌러요.', '<b>앱 설치</b> 또는 <b>홈 화면에 추가</b>를 눌러요.', '<b>설치</b>를 누르면 홈 화면에 아이콘이 생겨요.']) + '<p class="note">메뉴에 <b>앱 열기</b>가 보이면 이미 설치된 거예요. 홈 화면의 아이콘으로 열면 돼요.</p>';
    } else if (B.safari) {
      title = '맥에 설치하기';
      how = howList(['화면 맨 위 메뉴 막대에서 <b>파일</b> → <b>Dock에 추가</b>를 눌러요.', '<b>추가</b>를 누르면 Dock에 아이콘이 생겨요.']);
    } else if (B.firefox) {
      title = '컴퓨터에 설치하기';
      how = '<p class="inst">파이어폭스는 앱으로 설치하는 기능이 없어요. 아래 주소를 <b>크롬</b>이나 <b>엣지</b>(맥은 <b>사파리</b>도 돼요)에서 열고 위쪽의 설치 버튼을 누르면 설치할 수 있어요.</p>' + copyBox();
    } else {
      title = '컴퓨터에 설치하기';
      how = howList(['주소창 오른쪽 끝의 <b>설치 아이콘</b>을 눌러요.', '안 보이면 브라우저 메뉴(⋮)에서 <b>앱으로 설치</b>(또는 "카드 야구 리그 설치")를 눌러요.']) + '<p class="note">이미 설치했다면 그 앱을 열면 돼요.</p>';
    }
    return modal(`<h3>${title}</h3>${how}${AFTER_INSTALL}<div class="modal-actions"><button type="button" class="btn" data-v="ok">확인</button></div>`, wireCopy);
  }
  // 카카오톡 같은 앱 안의 화면: 여기서는 설치할 수 없으니 바깥 브라우저로 넘어가서 설치한다
  function installOutside(B) {
    const app = B.kakao ? '카카오톡' : '이 앱', dest = B.ios ? '사파리' : '크롬', to = B.ios ? '사파리로' : '크롬으로';
    // 안드로이드는 크롬을 바로 부른다 (카카오톡에게 맡기면 기본 브라우저가 열려서, 기본이 브레이브인 폰에서는 브레이브로 가 버린다). 아이폰의 카카오톡은 카카오톡이 사파리를 열어 준다
    const first = B.line ? 'line' : B.android ? 'chrome' : B.kakao ? 'kakao' : 'safari';
    return modal(`<h3>${dest}에서 설치하기</h3>
      <p class="inst">${app} 안의 화면에서는 앱을 설치할 수 없어요. 아래 버튼을 누르면 <b>${to}</b> 넘어가서 바로 설치할 수 있어요.</p>
      <div class="modal-actions col"><a class="btn" href="${esc(outUrl(first))}">${dest}에서 열기</a></div>
      <p class="note">넘어가지 않으면 이 화면의 메뉴(⋮ 또는 공유 버튼)에서 <b>다른 브라우저로 열기</b>를 누르거나, 아래 주소를 복사해서 ${dest}에 붙여 넣어요.</p>${copyBox()}
      <div class="modal-actions"><button type="button" class="btn ghost" data-v="ok">닫기</button></div>`, wireCopy);
  }
  // 브레이브·파이어폭스 같은 안드로이드 브라우저: 홈 화면 바로가기만 만든다. 크롬에서 열면 진짜 앱처럼 깔린다
  async function installViaChrome(B) {
    const name = B.brave ? '브레이브' : B.firefox ? '파이어폭스' : '이 브라우저';
    const v = await modal(`<h3>크롬에서 설치하기</h3>
      <p class="inst">${name}는 홈 화면에 <b>바로가기</b>만 만들어 줘요. <b>크롬</b>에서 열면 진짜 앱처럼 설치돼요.</p>
      <div class="modal-actions col"><a class="btn" href="${esc(outUrl('chrome'))}">크롬에서 설치하기</a>
        <button type="button" class="btn ghost" data-v="here">여기에 바로가기만 추가</button>
        <button type="button" class="btn ghost" data-v="ok">닫기</button></div>
      <p class="note">크롬으로 넘어가지 않으면 아래 주소를 복사해서 크롬에 붙여 넣어요.</p>${copyBox()}`, wireCopy);
    if (v === 'here') return installEvt ? askInstall() : installGuide(B);
  }
  function install() {
    const B = browser();
    if (B.inapp) return installOutside(B);
    if (B.android && !B.chrome && !B.samsung) return installViaChrome(B);
    if (installEvt) return askInstall();
    return installGuide(B);
  }
  // 다른 브라우저에서 "설치"를 눌러 넘어왔다(?install=1): 첫 화면에서 설치를 바로 이어 간다
  async function resumeInstall() {
    const B = browser(), ready = () => current === 'scr-title' && $('#modal').hidden && canInstall();
    if (!ready()) return;
    const prompts = B.chrome || B.samsung || (!B.android && !B.ios && !B.firefox && !B.safari && !B.inapp);   // 설치 창을 띄워 주는 브라우저
    if (!prompts) return install();
    for (let t = 0; t < 4000 && !installEvt; t += 200) await new Promise((r) => setTimeout(r, 200));   // 브라우저가 "설치할 수 있다"고 알려 줄 때까지 잠깐 기다린다
    if (!ready()) return;
    if (!installEvt) return installGuide(B);
    const v = await modal(`<h3>앱 설치하기</h3><p class="inst">아래 버튼을 누르면 홈 화면에 <b>앱으로 설치</b>돼요.</p>
      <div class="modal-actions"><button type="button" class="btn" data-v="go">설치하기</button><button type="button" class="btn ghost" data-v="no">나중에</button></div>`);
    if (v === 'go' && installEvt) askInstall();
  }

  /* ---------- 시작 ---------- */
  const who = () => st.nick || (Store.user() || {}).id || '';
  function titleNote() {
    const n = $('#titleNote');
    if (Store.online()) {
      if (!Store.user()) { n.textContent = '로그인하면 어느 기기에서나 이어서 할 수 있어요'; return; }
      n.innerHTML = `${esc(who())} 감독님, ${st.team && st.tutorial.done ? '이어서 할 수 있어요' : '환영해요'}. <button type="button" class="link" data-act="account">계정</button>`;
      return;
    }
    if (st.team && st.tutorial.done) n.innerHTML = `${esc(myTeam().full)} 감독님, 이어서 할 수 있어요. <button type="button" class="link" id="btnReset">처음부터 다시 하기</button>`;
    else n.textContent = '처음이라면 튜토리얼부터 차근차근 알려 드려요';
  }
  function enter() {
    if (st.tutorial.done) return lobby();
    if (!st.team) return tutWelcome();
    if (!st.starter) return tutPack();
    return tutLineup();
  }

  /* ---------- 튜토리얼 ---------- */
  const tutHTML = (html) => { show('scr-tut'); $('#tut').innerHTML = html; $('#tut').scrollTop = 0; };
  function tutWelcome() {
    tutHTML(`<div class="panel center">
      <p class="kicker">튜토리얼</p>
      <h2 class="welcome">환영합니다</h2>
      <p class="desc">감독님, 카드 야구 리그에 오신 걸 환영해요.<br>팀을 정하고, 선수팩을 뜯고, 리그 우승에 도전해 보세요.</p>
      <ol class="steps"><li>팀 정하기</li><li>선수팩 뜯기</li><li>라인업 확인</li><li>타격 연습</li><li>투구 연습</li></ol>
      <button type="button" class="btn big" id="next">다음</button></div>`);
    $('#next').onclick = () => { Sfx.click(); tutTeam(); };
  }
  function tutTeam() {
    let sel = null;
    tutHTML(`<div class="panel wide">
      <p class="kicker">튜토리얼 1 / 5</p><h2>팀을 정하세요</h2>
      <p class="desc">어느 팀의 감독이 될까요? 선수들이 이 팀 유니폼을 입어요.</p>
      <div class="teams" role="radiogroup" aria-label="팀 선택">${TEAMS.map((t) => `
        <button type="button" class="team" role="radio" aria-checked="false" data-id="${t.id}" style="--c1:${t.c1};--c2:${t.c2};--c3:${t.c3}">
          <canvas width="150" height="170"></canvas>${emblemSVG(t, 44)}<b>${esc(t.city)}</b><span>${esc(t.nick)}</span></button>`).join('')}</div>
      <button type="button" class="btn big" id="next" disabled>팀을 골라 주세요</button></div>`);
    const sample = cardById('b06');
    $$('.team').forEach((b) => {
      drawChibi($('canvas', b), sample, teamById(b.dataset.id), 1.5, -4);
      b.onclick = () => {
        sel = b.dataset.id; Sfx.click();
        $$('.team').forEach((o) => { const on = o === b; o.classList.toggle('on', on); o.setAttribute('aria-checked', on); });
        const n = $('#next'); n.disabled = false; n.textContent = `${teamById(sel).full}(으)로 결정`;
      };
    });
    $('#next').onclick = () => { if (!sel) return; st.team = sel; Store.save(true); Sfx.click(); tutPack(); };
  }

  function tutPack() {
    const t = myTeam();
    packScene({
      kicker: '튜토리얼 2 / 5', title: '선수 10명 패키지를 뜯으세요', tone: t, en: 'PLAYER PACK', count: '선수 10명',
      onOpen: () => { const ids = drawStarterPack(); Store.grantPack(ids); Store.save(true); return ids; },
      then: tutReveal,
    });
  }
  // 선수팩 뜯기 (튜토리얼과 상점이 함께 쓴다). o: { kicker, title, tone: 팩 색, en, count, onOpen: 뜯긴 순간 할 일, then: 그 뒤에 이어질 화면 }
  function packScene(o) {
    const t = myTeam(), c = o.tone;
    const strip = '<div class="strip"><span class="cut">✂</span><b>뜯는 곳</b><span class="arrows">▶ ▶ ▶</span></div>';
    tutHTML(`<div class="panel center duo duo-pack">
      <p class="kicker">${esc(o.kicker)}</p><h2>${esc(o.title)}</h2>
      <p class="desc">팩 위쪽 <b>뜯는 곳</b>을 왼쪽에서 오른쪽으로 쭉 밀어 주세요.</p>
      <div class="pack-stage"><div class="pack" id="pack" style="--c1:${c.c1};--c2:${c.c2};--c3:${c.c3}">
        <div class="pack-glow"></div>
        <div class="pack-peek"><i></i><i></i><i></i></div>
        <div class="pack-body"><div class="pack-label">${emblemSVG(t, 70)}<strong>선수팩</strong><span>${esc(o.en)}</span><em>${esc(o.count)}</em></div><div class="pack-crimp"></div></div>
        <div class="pack-top">${strip}</div>
        <div class="pack-top torn" aria-hidden="true">${strip}</div>
      </div></div>
      <button type="button" class="btn ghost" id="packAuto">눌러서 뜯기</button></div>`);
    const pack = $('#pack'), my = flow;
    G3.pack(pack, { c1: c.c1, c2: c.c2, c3: c.c3, en: o.en, count: o.count, cap: t.cap });      // 3D 로 그릴 수 있으면 봉지를 입체로 바꾼다
    let p = 0, drag = false, done = false;
    const open = () => {
      if (done) return; done = true; Sfx.rip();
      pack.classList.add('open'); $('#packAuto').disabled = true;
      const got = o.onOpen();
      setTimeout(() => { if (my === flow) o.then(got); }, 1500);
    };
    const setP = (v) => {
      if (done || v <= p) return;
      if (Math.floor(v * 10) > Math.floor(p * 10)) Sfx.tear();
      p = Math.min(1, v); pack.style.setProperty('--p', p.toFixed(3)); pack.classList.add('tearing');
      if (p >= 0.96) open();
    };
    const move = (e) => {
      const r = pack.getBoundingClientRect(), x = (e.clientX - r.left) / r.width;
      setP(Math.min(x + 0.03, p + 0.4));   // 뜯긴 자리에서 이어서 뜯긴다 (빠르게 밀어도 끊기지 않게)
    };
    const finish = () => {
      const t0 = performance.now(), from = p;
      const step = (now) => { setP(lerp(from, 1, Math.min(1, (now - t0) / (650 * (1 - from) + 120)))); if (!done) requestAnimationFrame(step); };
      requestAnimationFrame(step);
    };
    const up = () => { if (drag && p >= 0.55) finish(); drag = false; };   // 절반 넘게 뜯었으면 나머지는 저절로
    pack.addEventListener('pointerdown', (e) => { drag = true; try { pack.setPointerCapture(e.pointerId); } catch (err) { /* 무시 */ } move(e); e.preventDefault(); });
    pack.addEventListener('pointermove', (e) => { if (drag) move(e); });
    pack.addEventListener('pointerup', up);
    pack.addEventListener('pointercancel', () => { drag = false; });
    $('#packAuto').onclick = finish;
  }

  const tutReveal = (ids) => revealScene(ids.map((id) => ({ id })), { kicker: '튜토리얼 2 / 5', then: () => tutSummary(ids) });
  // 카드를 한 장씩 뒤집어 보기. items: [{ id, … }], o: { kicker, note(item): 뒤집었을 때 덧붙일 말, then }
  function revealScene(items, o) {
    const t = myTeam(), n = items.length;
    let i = 0, flipped = false;
    tutHTML(`<div class="panel center duo duo-rv">
      <p class="kicker">${esc(o.kicker)}</p><h2>어떤 선수가 나올까요?</h2>
      <div class="rv-stage" id="rvStage"><button type="button" class="flip" id="flip" aria-label="카드 뒤집기"><span class="flip-in">
        <span class="flip-back cardback" style="--c1:${t.c1};--c2:${t.c2};--c3:${t.c3}">${emblemSVG(t, 84)}<b>선수팩</b></span>
        <span class="flip-front" id="rvFront"></span></span></button></div>
      <p class="rv-hint"><span id="rvHint">카드를 눌러 뒤집으세요</span> <b id="rvCount">1 / ${n}</b></p>
      <div class="rv-tray" id="rvTray"></div>
      <button type="button" class="btn ghost" id="rvAll">모두 열기</button></div>`);
    const flip = $('#flip'), stage = $('#rvStage');
    const load = () => {
      flipped = false; flip.classList.remove('flipped'); stage.className = 'rv-stage';
      const f = $('#rvFront'); f.innerHTML = ''; f.appendChild(cardEl(items[i].id));
      $('#rvHint').textContent = '카드를 눌러 뒤집으세요'; $('#rvCount').textContent = `${i + 1} / ${n}`;
    };
    flip.onclick = () => {
      const c = cardById(items[i].id);
      if (!flipped) {
        flipped = true; flip.classList.add('flipped'); stage.classList.add('glow-' + c.g);
        Sfx.flip(); Sfx.reveal(GRADES[c.g].rank);
        const note = o.note ? o.note(items[i]) + ' · ' : '';
        $('#rvHint').textContent = note + (i === n - 1 ? '눌러서 마무리' : '눌러서 다음 카드');
      } else {
        const th = document.createElement('i'); th.className = 'thumb g-' + c.g; th.textContent = c.name; $('#rvTray').appendChild(th);
        i++; Sfx.click();
        if (i >= n) o.then(); else load();
      }
    };
    $('#rvAll').onclick = () => { Sfx.click(); o.then(); };
    load();
  }
  function tutSummary(ids) {
    tutHTML(`<div class="panel wide">
      <p class="kicker">튜토리얼 2 / 5</p><h2>새 선수 10명이 합류했어요</h2>
      <p class="desc">타자 9명과 선발 투수 1명이에요. 카드 그림 아래 숫자가 능력치이고, 100이 최고예요.</p>
      <div class="cards" id="sumGrid"></div>
      <button type="button" class="btn big" id="next">다음</button></div>`);
    const grid = $('#sumGrid');
    ids.slice().reverse().forEach((id) => grid.appendChild(cardEl(id)));
    $('#next').onclick = () => { Sfx.click(); tutLineup(); };
  }
  function tutLineup() {
    const r = Game.userRoster();
    tutHTML(`<div class="panel wide">
      <p class="kicker">튜토리얼 3 / 5</p><h2>라인업을 확인하세요</h2>
      <p class="desc">타순과 수비 위치는 자동으로 짜 두었어요. 타순은 나중에 선수단 화면에서 바꿀 수 있어요.</p>
      <dl class="statguide">
        <div><dt>파워</dt><dd>높을수록 타구가 멀리 날아가 홈런이 잘 나와요</dd></div>
        <div><dt>수비</dt><dd>상대 타구를 잡아 아웃으로 만들어요</dd></div>
        <div><dt>주력</dt><dd>내야 안타를 만들고 한 베이스 더 달려요</dd></div>
        <div><dt>구속 · 제구 · 변화</dt><dd>투수 공의 빠르기, 정확도, 변화구가 꺾이는 정도예요</dd></div>
        <div><dt>핫존 · 콜드존</dt><dd>타자마다 잘 치는 곳(빨간 칸)과 못 치는 곳(파란 칸)이 달라요</dd></div>
      </dl>
      <ol class="lineup">${r.batters.map((b, i) => `<li><span class="ord">${i + 1}</span><b>${esc(b.name)}</b><em>${b.pos}</em><span class="nums">파워 ${b.s[0]} · 수비 ${b.s[1]} · 주력 ${b.s[2]}</span></li>`).join('')}
        <li class="pit"><span class="ord">P</span><b>${esc(r.pitcher.name)}</b><em>선발 투수</em><span class="nums">구속 ${r.pitcher.s[0]} · 제구 ${r.pitcher.s[1]} · 변화 ${r.pitcher.s[2]}</span></li></ol>
      <button type="button" class="btn big" id="next">타격 연습 하러 가기</button></div>`);
    $('#next').onclick = () => { Sfx.click(); tutBat(); };
  }
  function practice(mode, text, isDone, next) {
    show('scr-game');
    const coach = $('#coach'); coach.hidden = false;
    let ended = false; const prog = { n: 0, hits: 0 }, my = flow;
    const paint = () => { coach.innerHTML = `${text(prog)}<button type="button" class="btn small ghost" id="skip">건너뛰기</button>`; };
    const end = () => { if (ended || my !== flow) return; ended = true; Game.stop(); coach.hidden = true; next(); };
    coach.onclick = (e) => { if (e.target.id === 'skip') { Sfx.click(); end(); } };
    paint();
    Game.start({
      state: Game.practiceState(st.team, mode), practice: mode,
      onEvent: (name, d) => {
        if (ended || (mode === 'pitch' && d.mine) || (mode === 'bat' && !d.mine)) return;
        prog.n++; if (d.kind === 'inplay' || d.kind === 'foul') prog.hits++;
        paint();
        if (isDone(prog)) setTimeout(end, d.kind === 'inplay' ? 4600 : 1500);
      },
    });
  }
  function tutBat() {
    practice('bat', (p) => `<p class="kicker">튜토리얼 4 / 5 · 타격 연습</p>
      <p>공이 <b>스트라이크존</b>(흰 네모)에 들어오는 순간, 둥근 <b>스윙</b> 버튼을 누르세요.<span class="kbd-tip"> 키보드는 스페이스바예요.</span></p>
      <p class="goal">공 맞히기 <b>${Math.min(p.hits, 2)} / 2</b></p>`, (p) => p.hits >= 2 || p.n >= 12, tutPitch);
  }
  function tutPitch() {
    practice('pitch', (p) => `<p class="kicker">튜토리얼 5 / 5 · 투구 연습</p>
      <p>① 왼쪽에서 <b>구종</b>을 고르고 ② 화면을 <b>드래그</b>해 던질 곳을 정한 뒤 ③ <b>던지기</b> 버튼을 누르세요. <b>파란 칸</b>(콜드존)을 노리면 타자가 치기 어려워요.</p>
      <p class="goal">공 던지기 <b>${Math.min(p.n, 3)} / 3</b></p>`, (p) => p.n >= 3, tutDone);
  }
  function tutDone() {
    st.tutorial.done = true; st.coins += TUT_COINS; st.league = League.create(1); Store.save(true);
    Sfx.fanfare();
    tutHTML(`<div class="panel center">
      <p class="kicker">튜토리얼 완료</p><h2 class="welcome">준비 끝!</h2>
      <p class="reward"><i class="coin"></i><b>${TUT_COINS}</b> 코인을 받았어요</p>
      <p class="desc">이제 <b>리그 모드</b>에서 첫 경기를 시작해 보세요. 경기는 9회까지이고, 중간에 꺼도 이어서 할 수 있어요.<br>경기가 끝나면 코인을 받고, 코인으로 선수 능력치를 올릴 수 있어요.</p>
      <button type="button" class="btn big" id="next">로비로</button></div>`);
    $('#next').onclick = () => { Sfx.click(); lobby(); };
  }

  /* ---------- 로비 ---------- */
  const gameLine = (g) => `${g.inn}회${g.half ? '말' : '초'} · ${teamById(g.teams[0]).city} ${g.R[0]} : ${g.R[1]} ${teamById(g.teams[1]).city}`;
  function lobby() {
    if (!st.league) st.league = League.create(1);
    const up = upcoming(), next = up.m || null;
    if (up.end) return up.end === 'season' ? seasonEnd() : postEnd();
    show('scr-lobby'); topbar('#lobbyBar', { install: true });
    const t = myTeam(), me = League.standings(st.league).find((r) => r.team.id === st.team);
    const opp = next ? teamById(next.h === st.team ? next.a : next.h) : null;
    $('#lobby').innerHTML = `
      <section class="hero" style="--c1:${t.c1};--c2:${t.c2};--c3:${t.c3}">
        <div class="hero-txt"><p class="kicker">시즌 ${st.league.season} · ${st.league.post ? '가을야구' : `현재 ${me.rank}위`}${st.champs && st.champs.length ? ` · 우승 ${st.champs.length}회` : ''}</p><h2>${esc(t.full)}</h2>
          <p class="rec"><b>${me.w}</b>승 <b>${me.l}</b>패 <b>${me.d}</b>무</p>
          <div class="hero-btns"><button type="button" class="song-btn" data-act="song">♪ 응원가 듣기</button><button type="button" class="song-btn" data-act="cast">중계 설정</button><button type="button" class="song-btn gift-btn" data-act="daily">오늘의 미션<i class="gift-n" data-daily${Daily.ready() ? '' : ' hidden'}>${Daily.ready()}</i></button>${Store.user() ? '<button type="button" class="song-btn gift-btn" data-act="gifts">선물함<i class="gift-n" hidden></i></button>' : ''}</div></div>
        <canvas id="heroArt" width="560" height="270" aria-hidden="true"></canvas>
      </section>
      <div class="menu">
        <button type="button" class="mcard primary" data-go="league"><b>리그 모드</b><span>${st.game ? '이어하기 · ' + esc(gameLine(st.game)) : `${next.post ? esc(Post.title(next)) : '다음 경기'} · ${next.h === st.team ? '홈' : '원정'} vs ${esc(opp.full)}`}</span></button>
        <button type="button" class="mcard" data-go="roster"><b>선수단</b><span>카드 · 능력치 · 타순 바꾸기</span></button>
        <button type="button" class="mcard" data-go="shop"><b>상점</b><span>선수팩 사기 · 새 선수 영입</span></button>
        <button type="button" class="mcard" data-go="stats"><b>기록</b><span>타율 · 방어율 · 순위</span></button>
        ${G3.supported() ? `<button type="button" class="view-sw" data-act="view">화면 <b>${st.flat ? '2D' : '3D'}</b> · 누르면 ${st.flat ? '3D' : '2D'}로 바꿔요</button>` : ''}
      </div>`;
    // 대표 선수 3명
    const ids = Object.keys(st.owned).sort((a, b) => GRADES[cardById(b).g].rank - GRADES[cardById(a).g].rank).slice(0, 3);
    const hx = $('#heroArt').getContext('2d');
    [1, 0, 2].forEach((k, i) => {
      if (!ids[k]) return;
      const c = cardById(ids[k]), sc = k === 0 ? 2.45 : 2.0;
      hx.save(); hx.translate(280 + (i - 1) * 165, 264); hx.scale(sc, sc);
      Art.cardFigure(hx, c, t, 1.7); hx.restore();
    });
    gifts();
  }

  /* ---------- 선수단 ---------- */
  const GRADE_KEYS = ['L', 'S', 'R', 'C'];
  let rosterView = 'all';   // 'all' 한꺼번에 | 'grade' 등급별로 나눠서
  function roster(tab = 'mine') {
    show('scr-roster'); topbar('#rosterBar', { back: true, title: '선수단' });
    const owned = (c) => !!st.owned[c.id], mine = ALL_CARDS.filter(owned), byGrade = rosterView === 'grade';
    const bench = mine.filter((c) => !st.lineup.includes(c.id) && c.id !== st.starter).sort((a, b) => GRADES[b.g].rank - GRADES[a.g].rank);
    const closer = Store.closer();   // 마무리 투수 (없으면 null)
    const roleOf = (id) => { const i = st.lineup.indexOf(id); return i >= 0 ? `${i + 1}번` : id === st.starter ? '선발' : id === closer ? '마무리' : cardById(id).kind === 'pit' ? '계투' : '후보'; };
    const mineEl = (c) => cardEl(c.id, { button: true, badge: roleOf(c.id), season: true });
    const anyEl = (c) => cardEl(c.id, owned(c) ? { button: true, season: true } : { cls: 'dim', badge: '미보유', season: true });
    $('#roster').innerHTML = `
      <div class="rost-head">
        <div class="tabs" role="tablist"><button type="button" role="tab" aria-selected="${tab === 'mine'}" data-tab="mine">내 선수 ${mine.length}명</button>
          <button type="button" role="tab" aria-selected="${tab === 'all'}" data-tab="all">전체 카드 ${mine.length} / ${ALL_CARDS.length}</button></div>
        ${tab === 'mine' ? '<button type="button" class="btn small auto-btn" data-auto>자동 라인업</button>' : ''}
        <div class="viewsw" role="group" aria-label="보기 방식"><span>보기</span>
          <button type="button" aria-pressed="${!byGrade}" data-view="all">한꺼번에</button><button type="button" aria-pressed="${byGrade}" data-view="grade">등급별</button></div>
      </div>
      <p class="hint">${tab === 'mine' ? '카드 아래 두 줄은 이번 시즌 기록이에요(하고 있는 경기도 바로 들어가요). 카드를 누르면 더 자세한 기록을 보고, 코인으로 능력치를 올리고, 타순과 선발 투수를 바꿀 수 있어요. 후보 선수는 경기 중에 <b>교체</b> 버튼으로 넣을 수 있어요.' : '아직 없는 카드는 어둡게 보여요. 상점에서 선수팩을 사면 모을 수 있어요.'}</p>
      <div class="rost-body" id="grid"></div>`;
    const body = $('#grid');
    // 제목이 붙은 카드 묶음
    const group = (title, sub, cards, make, cls = '', empty = '') => {
      const sec = document.createElement('section');
      sec.className = 'gsec' + (cls ? ' ' + cls : '');
      sec.innerHTML = `<h2 class="ghead"><b>${esc(title)}</b><span>${esc(sub)}</span></h2>${cards.length ? '<div class="cards"></div>' : `<p class="hint">${esc(empty)}</p>`}`;
      cards.forEach((c) => $('.cards', sec).appendChild(make(c)));
      body.appendChild(sec);
    };
    if (byGrade) {
      GRADE_KEYS.forEach((k) => {
        const all = ALL_CARDS.filter((c) => c.g === k), have = all.filter(owned);
        if (tab === 'mine') group(GRADES[k].name, `${have.length}명`, have, mineEl, 'g-' + k, '아직 없어요. 상점에서 선수팩을 뜯어 보세요.');
        else group(GRADES[k].name, `${have.length} / ${all.length}장`, all, anyEl, 'g-' + k);
      });
    } else if (tab === 'mine') {
      group('선발 라인업', '타자 9명 · 투수 1명', [...st.lineup, st.starter].map(cardById), mineEl);
      const bb = bench.filter((c) => c.kind === 'bat'), bp = bench.filter((c) => c.kind === 'pit'), mid = bp.filter((c) => c.id !== closer), cl = bp.filter((c) => c.id === closer);
      group('후보 타자', `${bb.length}명 · 경기 중에 대타로 넣을 수 있어요`, bb, mineEl, '', '후보 타자가 없어요. 상점에서 선수팩을 사면 늘어나요.');
      group('중간계투', `${mid.length}명 · 선발 다음에 올리는 투수예요`, mid, mineEl, '', '중간계투가 없어요. 상점에서 선수팩을 사면 늘어나요.');
      group('마무리 투수', cl.length ? '1명 · 경기의 마지막을 맡겨요' : '불펜 투수가 2명 이상이면 생겨요', cl, mineEl, '', '아직 마무리 투수가 없어요.');
    } else {
      group('타자', `${BATTERS.filter(owned).length} / ${BATTERS.length}장`, BATTERS, anyEl);
      group('투수', `${PITCHERS.filter(owned).length} / ${PITCHERS.length}장`, PITCHERS, anyEl);
    }
    $$('[data-tab]', $('#roster')).forEach((b) => { b.onclick = () => { Sfx.click(); roster(b.dataset.tab); }; });
    $$('[data-view]', $('#roster')).forEach((b) => { b.onclick = () => { Sfx.click(); rosterView = b.dataset.view; roster(tab); }; });
    $$('[data-auto]', $('#roster')).forEach((b) => { b.onclick = () => { Sfx.click(); autoLineup(tab); }; });
    body.onclick = (e) => { const c = e.target.closest('button.card'); if (c) { Sfx.click(); detail(c.dataset.id, tab); } };
  }
  // 자동 라인업: 가장 좋은 선수로 짠 라인업을 먼저 보여 주고, 좋다고 하면 바꾼다
  async function autoLineup(tab) {
    const best = Store.bestLineup();
    if (best.lineup.length !== 9 || !best.starter) return toast('선수가 모자라서 자동으로 짤 수 없어요');
    if (Store.lineupIsBest(best)) return toast('지금 라인업이 이미 가장 좋아요');
    const row = (id, ord, names, was) => {
      const p = Store.live(id);
      return `<li><span class="ord">${ord}</span><b>${esc(p.name)}</b><em>${names.map((n, i) => `${n} ${p.s[i]}`).join(' · ')}</em>${was ? `<i class="tag${was === '새로' ? ' now' : ''}">${was}</i>` : ''}</li>`;
    };
    // 지금 자리와 견준 표시: 후보에서 올라오면 "새로", 타순만 바뀌면 "3번에서"
    const was = (id, i) => { const j = st.lineup.indexOf(id); return j < 0 ? '새로' : j !== i ? `${j + 1}번에서` : ''; };
    const out = st.lineup.filter((id) => !best.lineup.includes(id)).map((id) => Store.live(id).name);   // 타순에서 빠지는 타자들
    const v = await modal(`<p class="kicker">자동 라인업</p><h3>가장 좋은 선수로 짤까요?</h3>
      <p class="inst">능력치 합이 높은 타자 9명과 선발 투수${best.closer ? ', 그다음으로 좋은 투수를 마무리로 골랐어요' : '예요'}. <b>1·2번</b>은 발 빠른 타자, <b>3·4·5번</b>은 힘 좋은 타자로 놓았어요.</p>
      <ol class="pick-list sub-list auto-list">${best.lineup.map((id, i) => row(id, i + 1, BAT_STATS, was(id, i))).join('')}${row(best.starter, '선', PIT_STATS, best.starter !== st.starter ? '새로' : '')}${best.closer ? row(best.closer, '마', PIT_STATS, best.closer !== Store.closer() ? '새로' : '') : ''}</ol>
      ${out.length ? `<p class="note">후보로 가는 타자: ${out.map(esc).join(', ')}</p>` : ''}
      ${st.game ? '<p class="note">하던 경기에는 그때의 선수 그대로 나가요. 바꾼 내용은 다음 경기부터예요.</p>' : ''}
      <div class="modal-actions"><button type="button" class="btn ghost" data-v="">취소</button><button type="button" class="btn" data-v="ok">이대로 정하기</button></div>`);
    if (v !== 'ok') return;
    if (Store.autoLineup()) toast('가장 좋은 선수로 라인업을 짰어요');
    if (current === 'scr-roster') roster(tab);
  }
  function detail(id, tab) {
    const base = cardById(id), bat = base.kind === 'bat', names = bat ? BAT_STATS : PIT_STATS;
    modal('', (box) => {
      let picking = false;   // 후보 타자를 누구 자리에 넣을지 고르는 중
      const paint = () => {
        const p = Store.live(id), idx = st.lineup.indexOf(id);
        const role = idx >= 0
          ? `<div class="order"><span>타순 <b>${idx + 1}번</b></span><button type="button" class="btn small ghost" data-ord="-1" ${idx === 0 ? 'disabled' : ''}>앞으로</button><button type="button" class="btn small ghost" data-ord="1" ${idx === 8 ? 'disabled' : ''}>뒤로</button></div>`
          : bat ? '<div class="order"><span>후보 타자</span><button type="button" class="btn small" data-pick="1">타순에 넣기</button></div>'
            : id === st.starter ? '<div class="order"><span><b>선발 투수</b>로 나가요</span></div>'
              : Store.pitRole(id) === 'closer' ? '<div class="order"><span><b>마무리 투수</b>예요</span><button type="button" class="btn small ghost" data-starter="1">선발 투수로</button></div>'
                : `<div class="order"><span>중간계투</span><button type="button" class="btn small" data-starter="1">선발 투수로</button>${Store.relievers().length >= 2 ? '<button type="button" class="btn small ghost" data-closer="1">마무리 투수로</button>' : ''}</div>`;
        const side = picking
          ? `<p>누구 자리에 넣을까요? 그 선수는 후보가 돼요.</p>
            <ol class="pick-list">${st.lineup.map((lid, i) => { const q = Store.live(lid); return `<li><button type="button" data-slot="${i}"><span class="ord">${i + 1}</span><b>${esc(q.name)}</b><em>파워 ${q.s[0]} · 수비 ${q.s[1]} · 주력 ${q.s[2]}</em></button></li>`; }).join('')}</ol>
            <button type="button" class="btn ghost" data-pick="0">취소</button>`
          : `<p class="have"><i class="coin"></i><b>${st.coins.toLocaleString('ko-KR')}</b> 코인 보유</p>
            <ul class="ups">${names.map((n, i) => {
              const cost = Store.upgradeCost(p.s[i]);
              return `<li><span>${n}</span><b>${p.s[i]}</b>${p.s[i] >= 100 ? '<em>최대</em>' : `<button type="button" class="btn small" data-up="${i}" ${st.coins < cost ? 'disabled' : ''}>+1 <i class="coin"></i>${cost}</button>`}</li>`;
            }).join('')}</ul>
            ${bat ? `<div class="hzbox">${zoneHTML(base, 'big')}<p><b class="hot">빨간 칸 · 핫존</b> 여기로 오는 공은 잘 맞고 멀리 가요<br><b class="cold">파란 칸 · 콜드존</b> 여기로 오는 공은 잘 못 쳐요</p></div>` : ''}
            ${role}
            ${st.game ? '<p class="note">하던 경기에는 그때의 선수와 능력치 그대로 나가요. 바꾼 내용은 다음 경기부터예요.</p>' : ''}
            <button type="button" class="btn ghost" data-v="close">닫기</button>`;
        box.innerHTML = `<div class="detail${picking ? ' picking' : ''}"><div class="detail-card"></div><div class="detail-side">
          <h3>${esc(base.name)} <small>${GRADES[base.g].name}</small></h3>${picking ? '' : seasonLine(id)}${side}</div></div>`;
        $('.detail-card', box).appendChild(cardEl(id)); spinCard($('.detail-card canvas', box), cardById(id));
      };
      box.onclick = (e) => {
        const hit = (k) => e.target.closest(`[data-${k}]`);
        const up = hit('up'), ord = hit('ord'), pk = hit('pick'), slot = hit('slot');
        if (up) { if (Store.upgrade(id, +up.dataset.up)) { Daily.count('up'); Store.save(); Sfx.coin(); paint(); } else toast('코인이 부족해요'); }
        if (ord) {
          const i = st.lineup.indexOf(id), j = i + (+ord.dataset.ord);
          if (j >= 0 && j < 9) { [st.lineup[i], st.lineup[j]] = [st.lineup[j], st.lineup[i]]; Store.save(true); Sfx.click(); paint(); }
        }
        if (pk) { picking = pk.dataset.pick === '1'; Sfx.click(); paint(); }
        if (slot && Store.setLineup(+slot.dataset.slot, id)) { picking = false; Sfx.click(); paint(); toast(`${+slot.dataset.slot + 1}번 타순에 넣었어요`); }
        if (hit('starter') && Store.setStarter(id)) { Sfx.click(); paint(); toast('선발 투수로 정했어요'); }
        if (hit('closer') && Store.setCloser(id)) { Sfx.click(); paint(); toast('마무리 투수로 정했어요'); }
      };
      paint();
    }).then(() => { if (current === 'scr-roster') roster(tab); });
  }

  /* ---------- 상점 ---------- */
  const won = (n) => Number(n).toLocaleString('ko-KR');
  function shop() {
    show('scr-shop'); topbar('#shopBar', { back: true, title: '상점' });
    const own = Object.keys(st.owned).length;
    $('#shop').innerHTML = `
      <p class="hint">코인으로 선수팩을 사서 새 선수를 영입하세요. 지금까지 모은 카드는 ${own} / ${ALL_CARDS.length}장이에요.</p>
      <div class="shop">${SHOP_PACKS.map((p) => {
        const lack = p.price - st.coins;
        return `<article class="spack" style="--c1:${p.c1};--c2:${p.c2};--c3:${p.c3}">
          <div class="spack-art" aria-hidden="true"><i></i><b>선수팩</b><span>${esc(p.en)}</span></div>
          <h2>${esc(p.name)}</h2>
          <p class="spack-n">선수 ${p.n}명${p.min ? ` · <b>${GRADES[p.min].name} 이상 1명 보장</b>` : ''}</p>
          <ul class="odds" aria-label="카드 한 장이 각 등급으로 나올 확률">${GRADE_KEYS.map((k) => `<li class="g-${k}"><span>${GRADES[k].name}</span><b>${p.odds[k]}%</b></li>`).join('')}</ul>
          <button type="button" class="btn" data-buy="${p.key}" ${lack > 0 ? 'disabled' : ''}><i class="coin"></i>${won(p.price)}</button>
          ${lack > 0 ? `<p class="spack-lack">${won(lack)} 코인이 더 필요해요</p>` : ''}
        </article>`;
      }).join('')}</div>
      <p class="hint">이미 가진 선수가 나오면 코인으로 돌려받아요 (${GRADE_KEYS.map((k) => `${GRADES[k].name} ${DUP_COINS[k]}`).join(' · ')}). 코인은 리그 경기를 하면 모여요.</p>`;
    $('#shop').onclick = (e) => { const b = e.target.closest('[data-buy]'); if (b && !b.disabled) buy(b.dataset.buy); };
  }
  async function buy(key) {
    const p = SHOP_PACKS.find((x) => x.key === key), my = flow;
    Sfx.click();
    const v = await modal(`<h3>${esc(p.name)}을 살까요?</h3>
      <p>선수 ${p.n}명이 들어 있어요. <i class="coin"></i>${won(p.price)} 코인을 쓰고, ${won(st.coins - p.price)} 코인이 남아요.</p>
      <div class="modal-actions"><button type="button" class="btn ghost" data-v="no">아니요</button><button type="button" class="btn" data-v="yes">사기</button></div>`);
    if (v !== 'yes' || my !== flow) return;
    const got = Store.buyPack(key);   // 이때 코인을 내고 카드를 받는다. 뜯는 화면은 그 뒤의 연출
    if (!got) { toast('코인이 부족해요'); return shop(); }
    Sfx.coin();
    packScene({ kicker: '상점', title: `${p.name}을 뜯으세요`, tone: p, en: p.en, count: `선수 ${p.n}명`, onOpen: () => got, then: shopReveal });
  }
  function shopReveal(got) {
    revealScene(got, { kicker: '상점', note: (x) => (x.dup ? `이미 있는 선수 · 코인 +${x.back}` : '새 선수!'), then: () => shopSummary(got) });
  }
  function shopSummary(got) {
    const fresh = got.filter((x) => !x.dup).length, dup = got.length - fresh, back = got.reduce((a, x) => a + x.back, 0);
    tutHTML(`<div class="panel wide">
      <p class="kicker">상점</p><h2>${fresh ? `새 선수 ${fresh}명이 합류했어요` : '이번에는 모두 이미 있는 선수였어요'}</h2>
      <p class="desc">${fresh ? '새 선수는 <b>선수단</b>에서 카드를 눌러 타순에 넣거나 선발 투수로 정할 수 있어요. ' : ''}${dup ? `이미 있는 선수 ${dup}명은 <b>${won(back)} 코인</b>으로 돌려받았어요.` : ''}</p>
      <div class="cards" id="sumGrid"></div>
      <div class="panel-actions"><button type="button" class="btn ghost" data-go="roster">선수단으로</button><button type="button" class="btn big" data-go="shop">상점으로</button></div></div>`);
    const grid = $('#sumGrid');
    got.slice().reverse().forEach((x) => grid.appendChild(cardEl(x.id, { badge: x.dup ? `+${x.back} 코인` : '새 선수' })));
  }

  /* ---------- 리그 ---------- */
  const pct3 = (r) => (r.w + r.l ? r.pct.toFixed(3) : '-');
  /* ---------- 난이도 ---------- */
  const LEVELS = { easy: ['쉬움', 0.8, '공이 조금 느리고 맞히기 쉬워요'], normal: ['보통', 1, '기본 난이도예요'], hard: ['어려움', 1.3, '공이 빠르고 상대 타자가 잘 쳐요'] };
  const levelOf = () => (LEVELS[st.level] ? st.level : 'normal');
  const levelsHTML = () => { const k = levelOf(), L = LEVELS[k]; return `<span>난이도</span>${Object.keys(LEVELS).map((v) => `<button type="button" data-lv="${v}" aria-pressed="${v === k}">${LEVELS[v][0]}</button>`).join('')}<small>${L[2]} · 경기 코인 ${L[1]}배</small>`; };
  // 다음에 할 일: { m: 다음 경기 } · { end: 'season' 정규 시즌이 끝남 | 'post' 가을야구가 끝남 } · 하던 경기가 있으면 {}
  function upcoming() {
    if (st.game) return {};
    const lg = st.league, m = League.advance(lg, st.team) || (lg.post ? Post.next(lg, st.team) : null);
    return m ? { m } : { end: lg.post ? 'post' : 'season' };
  }
  function bracketHTML(P) {
    const tm = (id, s) => `<span class="tm${s && s.win === id ? ' win' : ''}">${emblemSVG(teamById(id), 22)}${esc(teamById(id).nick)}</span>`;
    return `<ol class="bracket">${Post.NAMES.map((name, k) => {
      const s = P.series[k], need = k === 0 ? '4위는 1승(1승을 안고 시작), 5위는 2승이 필요해요' : k === 3 ? '7판 4승제' : '3판 2승제';
      if (!s) return `<li class="wait"><b>${name}</b><div class="vs2">${tm(P.seeds[3 - k])}<i>:</i><span>${Post.NAMES[k - 1]} 승리 팀</span></div><small>${need}</small></li>`;
      return `<li class="${s.win ? '' : 'now'}"><b>${name}</b><div class="vs2">${tm(s.hi, s)}<i>${s.w[0]} : ${s.w[1]}</i>${tm(s.lo, s)}</div><small>${s.games.length ? s.games.map((x, i) => `${i + 1}차전 ${esc(teamById(x.a).city)} ${x.as}:${x.hs} ${esc(teamById(x.h).city)}`).join(' · ') + (k === 0 ? ' · 4위는 1승을 안고 시작했어요' : '') : need}</small></li>`;
    }).join('')}</ol>`;
  }
  const streak = (r) => (r.st ? r.sn + { W: '승', L: '패', D: '무' }[r.st] : '-');
  function standingsHTML(rows) {
    return `<div class="tblwrap"><table class="rank"><thead><tr><th>순위</th><th class="l">팀</th><th>경기</th><th>승</th><th>패</th><th>무</th><th>승률</th><th>게임차</th><th>연속</th></tr></thead><tbody>
      ${rows.map((r) => `<tr class="${r.team.id === st.team ? 'me' : ''}"><td>${r.rank}</td><td class="l"><span class="tm">${emblemSVG(r.team, 24)}${esc(r.team.full)}</span></td><td>${r.g}</td><td>${r.w}</td><td>${r.l}</td><td>${r.d}</td><td>${pct3(r)}</td><td>${r.rank === 1 || r.gb === 0 ? '-' : r.gb.toFixed(1)}</td><td>${streak(r)}</td></tr>`).join('')}
      </tbody></table></div>`;
  }
  function league() {
    const lg = st.league, up = upcoming(), next = up.m || null;
    if (up.end) return up.end === 'season' ? seasonEnd() : postEnd();
    Store.save();
    show('scr-league'); topbar('#leagueBar', { back: true, title: `${lg.post ? '가을야구' : '리그 모드'} · 시즌 ${lg.season}` });
    const g = st.game, away = teamById(g ? g.teams[0] : next.a), home = teamById(g ? g.teams[1] : next.h);
    const mine = [];
    lg.rounds.forEach((rd) => rd.games.forEach((x) => { if (x.hs !== null && (x.h === st.team || x.a === st.team)) mine.push(x); }));
    const recent = mine.slice(-5).reverse().map((x) => {
      const home2 = x.h === st.team, my = home2 ? x.hs : x.as, op = home2 ? x.as : x.hs, r = my > op ? '승' : my < op ? '패' : '무';
      return `<li><em class="r-${my > op ? 'w' : my < op ? 'l' : 'd'}">${r}</em><span>${home2 ? '홈' : '원정'} vs ${esc(teamById(home2 ? x.a : x.h).full)}</span><b>${my} : ${op}</b></li>`;
    }).join('');
    $('#league').innerHTML = `
      <section class="nextgame">
        <p class="kicker">${g ? '진행 중인 경기' : '다음 경기'} · ${lg.post ? esc(Post.title(g ? g.post : next)) : `남은 경기 ${League.myGamesLeft(lg, st.team)}`}</p>
        <div class="matchup"><div class="mt">${emblemSVG(away, 56)}<b>${esc(away.full)}</b><span>원정</span></div>
          <div class="vsbig">${g ? `${g.R[0]} : ${g.R[1]}<small>${g.inn}회${g.half ? '말' : '초'}</small>` : 'VS'}</div>
          <div class="mt">${emblemSVG(home, 56)}<b>${esc(home.full)}</b><span>홈</span></div></div>
        <button type="button" class="btn big" id="play">${g ? '이어하기' : '경기 시작'}</button>
        <div class="levels" id="levels">${levelsHTML()}</div>
      </section>
      ${lg.post ? `<section><h2 class="sec">가을야구 대진</h2>${bracketHTML(lg.post)}</section>` : ''}
      <section><h2 class="sec">${lg.post ? '정규 시즌 최종 순위' : '순위'}</h2>${standingsHTML(League.standings(lg))}
        <p class="hint">승률은 승 ÷ (승 + 패)로 계산해요. 9회까지 동점이면 연장을 11회까지 하고, 그래도 같으면 무승부예요. 시즌이 끝나면 순위대로 가을야구를 해요.</p></section>
      <section><div class="stat-head"><h2 class="sec">팀 기록</h2><button type="button" class="btn small ghost" data-go="stats">선수 기록 보기</button></div>${teamStatsHTML(Stats.table(liveLg()), true)}</section>
      ${recent ? `<section><h2 class="sec">최근 내 경기</h2><ul class="recent">${recent}</ul></section>` : ''}`;
    $('#play').onclick = () => { Sfx.unlock(); Sfx.click(); playLeague(); };
    $('#levels').onclick = (e) => { const b = e.target.closest('[data-lv]'); if (!b) return; st.level = b.dataset.lv; Sfx.click(); Store.save(); $('#levels').innerHTML = levelsHTML(); };
  }
  /* ---------- 기록 ---------- */
  const f3 = (x) => Stats.f3(x), f2 = (x) => Stats.f2(x);
  // [열쇠, 머리글, 적는 법, 기본 정렬(−1 큰 것부터 · 1 작은 것부터)]
  const BAT_COLS = [['avg', '타율', (r) => f3(r.avg), -1], ['g', '경기'], ['pa', '타석'], ['ab', '타수'], ['h', '안타'], ['d', '2루타'], ['t', '3루타'], ['hr', '홈런'], ['rbi', '타점'], ['r', '득점'], ['bb', '볼넷'], ['so', '삼진'], ['sb', '도루'], ['cs', '도루 실패'],
    ['obp', '출루율', (r) => f3(r.obp), -1], ['slg', '장타율', (r) => f3(r.slg), -1], ['ops', 'OPS', (r) => f3(r.ops), -1]];
  const PIT_COLS = [['era', '방어율', (r) => f2(r.era), 1], ['g', '경기'], ['w', '승'], ['l', '패'], ['sv', '세이브'], ['hd', '홀드'], ['outs', '이닝', (r) => Stats.ip(r.outs)], ['so', '탈삼진'], ['bb', '볼넷'], ['h', '피안타'], ['hr', '피홈런'], ['r', '실점'], ['er', '자책점'],
    ['whip', 'WHIP', (r) => f2(r.whip), 1]];
  let statsTab = 'team', statsScope = 'mine';
  const statsSort = { bat: 'avg', pit: 'era' };
  const tmCell = (t) => `<span class="tm">${emblemSVG(t, 22)}${esc(t.full)}</span>`;
  // 팀 기록 표. brief: 리그 화면에 넣는 간추린 표
  function teamStatsHTML(rows, brief) {
    if (!rows.some((r) => r.g)) return '<p class="hint">아직 기록이 없어요. 경기를 하면 팀과 선수의 기록이 쌓여요.</p>';
    const me = (r) => (r.team.id === st.team ? 'me' : ''), rk = (n) => n || '-';
    const byAvg = rows.slice().sort((a, b) => (a.avgRank || 9) - (b.avgRank || 9)), byEra = rows.slice().sort((a, b) => (a.eraRank || 9) - (b.eraRank || 9));
    if (brief) return `<div class="tblwrap"><table class="rank stat"><thead><tr><th class="l">팀</th><th>경기</th><th>타율</th><th>홈런</th><th>득점</th><th>방어율</th><th>실점</th><th>탈삼진</th></tr></thead><tbody>
      ${byAvg.map((r) => `<tr class="${me(r)}"><td class="l">${tmCell(r.team)}</td><td>${r.g}</td><td class="key">${f3(r.bat.avg)}</td><td>${r.bat.hr}</td><td>${r.bat.r}</td><td class="key">${f2(r.pit.era)}</td><td>${r.pit.r}</td><td>${r.pit.so}</td></tr>`).join('')}
      </tbody></table></div>`;
    return `<h2 class="sec">팀 타격</h2><div class="tblwrap"><table class="rank stat"><thead><tr><th>순위</th><th class="l">팀</th><th>타율</th><th>경기</th><th>타수</th><th>안타</th><th>2루타</th><th>3루타</th><th>홈런</th><th>득점</th><th>볼넷</th><th>삼진</th><th>출루율</th><th>장타율</th><th>OPS</th></tr></thead><tbody>
      ${byAvg.map((r) => { const b = r.bat; return `<tr class="${me(r)}"><td>${rk(r.avgRank)}</td><td class="l">${tmCell(r.team)}</td><td class="key">${f3(b.avg)}</td><td>${r.g}</td><td>${b.ab}</td><td>${b.h}</td><td>${b.d}</td><td>${b.t}</td><td>${b.hr}</td><td>${b.r}</td><td>${b.bb}</td><td>${b.so}</td><td>${f3(b.obp)}</td><td>${f3(b.slg)}</td><td>${f3(b.ops)}</td></tr>`; }).join('')}
      </tbody></table></div>
      <h2 class="sec">팀 투구</h2><div class="tblwrap"><table class="rank stat"><thead><tr><th>순위</th><th class="l">팀</th><th>방어율</th><th>경기</th><th>이닝</th><th>실점</th><th>자책점</th><th>피안타</th><th>피홈런</th><th>볼넷</th><th>탈삼진</th><th>WHIP</th></tr></thead><tbody>
      ${byEra.map((r) => { const q = r.pit; return `<tr class="${me(r)}"><td>${rk(r.eraRank)}</td><td class="l">${tmCell(r.team)}</td><td class="key">${f2(q.era)}</td><td>${r.g}</td><td>${Stats.ip(q.outs)}</td><td>${q.r}</td><td>${q.er}</td><td>${q.h}</td><td>${q.hr}</td><td>${q.bb}</td><td>${q.so}</td><td>${f2(q.whip)}</td></tr>`; }).join('')}
      </tbody></table></div>`;
  }
  // 선수 기록 표 (머리글을 누르면 그 기록 순서로 다시 줄을 세운다)
  function playerStatsHTML(kind, list) {
    const cols = kind === 'bat' ? BAT_COLS : PIT_COLS, key = statsSort[kind], col = cols.find((c) => c[0] === key) || cols[0], dir = col[3] || -1;
    const val = (r) => (r[key] == null ? (dir < 0 ? -1 : 1e9) : r[key]);
    const rows = list.slice().sort((a, b) => (key === 'avg' || key === 'era' ? b.qual - a.qual : 0) || dir * (val(a) - val(b)) || b.g - a.g);
    if (!rows.length) return '<p class="hint">아직 기록이 없어요. 경기를 하면 선수마다 기록이 쌓여요.</p>';
    let n = 0;
    return `<div class="tblwrap"><table class="rank stat"><thead><tr><th>순위</th><th class="l">선수</th>${cols.map((c) => `<th class="sortable" data-sort="${c[0]}" ${c[0] === key ? 'aria-sort="' + (dir < 0 ? 'descending' : 'ascending') + '"' : ''}>${c[1]}</th>`).join('')}</tr></thead><tbody>
      ${rows.map((r) => `<tr class="${r.team.id === st.team ? 'me' : ''}${r.qual ? '' : ' unq'}"><td>${++n}</td><td class="l"><span class="tm">${emblemSVG(r.team, 22)}${esc(r.name)}${r.qual ? '' : '<small>*</small>'}</span></td>${cols.map((c) => `<td class="${c[0] === key ? 'key' : ''}">${c[2] ? c[2](r) : r[c[0]]}</td>`).join('')}</tr>`).join('')}
      </tbody></table></div>`;
  }
  function statsPage(tab = statsTab) {
    statsTab = tab;
    if (!st.league) st.league = League.create(1);
    const lg = st.league, mine = statsScope === 'mine', rec = lg.rec[st.team], played = rec.w + rec.l + rec.d, kept = (lg.stats && lg.stats[st.team] ? lg.stats[st.team].g : 0);
    show('scr-stats'); topbar('#statsBar', { back: true, title: '기록' });   // 좁은 화면에서 제목이 잘리지 않게 짧게 (시즌은 아래에 적는다)
    const tabs = [['team', '팀 기록'], ['bat', '타자 기록'], ['pit', '투수 기록']].map(([k, n]) => `<button type="button" role="tab" aria-selected="${tab === k}" data-tab="${k}">${n}</button>`).join('');
    const scope = tab === 'team' ? '' : `<div class="viewsw"><button type="button" aria-pressed="${mine}" data-scope="mine">내 팀</button><button type="button" aria-pressed="${!mine}" data-scope="all">리그 전체</button></div>`;
    const now = liveLg(), body = tab === 'team' ? teamStatsHTML(Stats.table(now)) : playerStatsHTML(tab, Stats.players(now, mine ? st.team : null)[tab]);
    const note = tab === 'team' ? '타율 = 안타 ÷ 타수 · 방어율 = 자책점 × 9 ÷ 이닝 · 출루율 = (안타 + 볼넷) ÷ 타석 · 장타율 = 루타 ÷ 타수 · OPS = 출루율 + 장타율 · WHIP = (볼넷 + 피안타) ÷ 이닝'
      : tab === 'bat' ? '머리글을 누르면 그 기록 순서로 볼 수 있어요. * 는 규정 타석(팀 경기 수 × 3.1)을 아직 못 채운 선수예요.'
        : '머리글을 누르면 그 기록 순서로 볼 수 있어요. * 는 규정 이닝(팀 경기 수 × 1)을 아직 못 채운 선수예요. 실책으로 나간 주자의 득점은 자책점에 넣지 않아요.';
    $('#stats').innerHTML = `
      <div class="rost-head"><div class="tabs" role="tablist">${tabs}</div>${scope}</div>
      ${body}
      <p class="hint">${note}</p>
      <p class="hint">시즌 ${lg.season} 기록이에요.${now !== lg ? ' 지금 하고 있는 경기의 기록도 바로 들어가요(승패는 경기가 끝나면 붙어요).' : ''} 다른 팀끼리의 경기도 9회를 자동으로 진행해서 기록을 쌓아요.${kept < played ? ` 기록은 이 기능이 생긴 뒤의 경기부터 쌓여서, 내 팀은 ${played}경기 가운데 ${kept}경기만 들어 있어요.` : ''}</p>`;
    $$('[data-tab]', $('#stats')).forEach((b) => { b.onclick = () => { Sfx.click(); statsPage(b.dataset.tab); }; });
    $$('[data-scope]', $('#stats')).forEach((b) => { b.onclick = () => { Sfx.click(); statsScope = b.dataset.scope; statsPage(tab); }; });
    $$('[data-sort]', $('#stats')).forEach((b) => { b.onclick = () => { Sfx.click(); statsSort[tab] = b.dataset.sort; statsPage(tab); }; });
  }
  /* 하고 있는 경기의 기록도 바로 보여 준다 (경기가 끝나야 시즌 기록에 합쳐지지만, 그 전에도 화면에는 더해서 적는다. 승패만 경기가 끝난 뒤에 붙는다) */
  const liveBox = () => { const g = st.game; return g && g.box && g.ros && g.teams && !g.post ? g : null; };      // 가을야구 경기는 시즌 기록에 넣지 않는다
  // 하고 있는 경기의 기록지에서 내 선수의 줄 (없으면 null)
  function liveRow(id) {
    const g = liveBox(); if (!g) return null;
    const t = g.teams.indexOf(st.team); if (t < 0) return null;
    const i = g.ros[t].batters.findIndex((b) => b.id === id);
    if (i >= 0) return g.box.bat[t][i];
    if (g.ros[t].pitcher.id === id) return g.box.pit[t];
    const gone = (g.box.out ? g.box.out[t] : []).concat(g.box.pre ? g.box.pre[t] : []).find((x) => x.id === id);   // 바뀌어 나간 선수
    return gone ? gone.row : null;
  }
  // 하고 있는 경기까지 더한 시즌 기록 (기록 화면과 리그 화면의 표에 쓴다. 저장된 기록은 건드리지 않는다)
  function liveLg() {
    const lg = st.league, g = liveBox();
    if (!lg || !g || !g.box.bat.some((tm) => tm.some((row) => row[1]))) return lg;
    const copy = { stats: JSON.parse(JSON.stringify(lg.stats || {})) };
    Stats.merge(copy, { teams: g.teams, ids: Stats.idsOf(g), box: g.box, R: [0, 0] });
    return Object.assign({}, lg, { stats: copy.stats });
  }
  // 내 팀에서 뛴 이번 시즌 기록 (없으면 null)
  function myRec(id) {
    const c = cardById(id), lg = st.league;
    if (!st.owned[id] || !lg) return null;
    const row = liveRow(id), r = c.kind === 'bat' ? Stats.batOf(lg, st.team, id, row) : Stats.pitOf(lg, st.team, id, row);
    return (c.kind === 'bat' ? r.pa : r.g || r.outs || r.h || r.bb) ? r : null;
  }
  // 선수단 카드에 적는 이번 시즌 기록 두 줄: 타자는 타율 / 홈런·타점, 투수는 방어율 / 승패·삼진(세이브나 홀드가 있으면 그것) (아직 뛴 적이 없으면 –)
  function recOf(id) {
    const r = myRec(id), n = (v) => `<b>${r ? v : '–'}</b>`;
    const rows = cardById(id).kind === 'bat'
      ? [['타율', r && r.ab ? f3(r.avg) : '–'], [`홈런 ${n(r && r.hr)}`, `타점 ${n(r && r.rbi)}`]]
      : [['방어율', r && r.outs ? f2(r.era) : '–'], [r ? `<b>${r.w}</b>승 <b>${r.l}</b>패` : '승패 <b>–</b>', r && r.sv ? `세이브 ${n(r.sv)}` : r && r.hd ? `홀드 ${n(r.hd)}` : `삼진 ${n(r && r.so)}`]];
    return `<div class="card-rec"><p><span>${rows[0][0]}</span><b>${rows[0][1]}</b></p><p><span>${rows[1][0]}</span><span>${rows[1][1]}</span></p></div>`;
  }
  // 선수 상세 창에 적는 이번 시즌 기록
  function seasonLine(id) {
    const r = myRec(id);
    if (!r) return st.league && ((st.league.stats && st.league.stats[st.team]) || liveBox()) && st.owned[id] ? '<p class="season">이번 시즌에는 아직 경기에 나가지 않았어요.</p>' : '';
    const cells = cardById(id).kind === 'bat'
      ? [['타율', f3(r.avg), 1], ['출루율', f3(r.obp)], ['장타율', f3(r.slg)], ['OPS', f3(r.ops)], ['경기', r.g], ['타수', r.ab], ['안타', r.h], ['2루타', r.d], ['3루타', r.t], ['홈런', r.hr], ['타점', r.rbi], ['득점', r.r], ['볼넷', r.bb], ['삼진', r.so]]
      : [['방어율', f2(r.era), 1], ['WHIP', f2(r.whip)], ['승', r.w], ['패', r.l], ['세이브', r.sv], ['홀드', r.hd], ['경기', r.g], ['이닝', Stats.ip(r.outs)], ['탈삼진', r.so], ['볼넷', r.bb], ['피안타', r.h], ['피홈런', r.hr], ['실점', r.r], ['자책점', r.er]];
    return `<div class="season"><p>이번 시즌 기록</p><dl class="recs">${cells.map(([k, v, key]) => `<div${key ? ' class="key"' : ''}><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl></div>`;
  }
  // 경기 결과 화면에 적는 오늘 내 팀의 기록 (시즌 기록에 더한 뒤에 부른다)
  function boxHTML(g) {
    if (!g.box) return '';
    const t = g.me, lg = st.league, rs = g.ros[t], box = g.box, diff = g.R[t] - g.R[1 - t];
    const line = (ord, name, id, row) => {
      const r = Stats.bat(row), sn = Stats.batOf(lg, st.team, id);
      return `<tr${ord ? '' : ' class="sub"'}><td>${ord}</td><td class="l">${ord ? '' : '↳ '}${esc(name)}</td><td>${r.ab}</td><td>${r.h}</td><td>${r.hr}</td><td>${r.rbi}</td><td>${r.r}</td><td>${r.bb}</td><td>${r.so}</td><td class="key">${f3(sn.avg)}</td></tr>`;
    };
    // 타순마다: 먼저 나온 선수부터, 바뀌어 들어온 선수는 그 아래에 들여 적는다
    const gone = box.out ? box.out[t] : [];
    const rows = rs.batters.map((bt, i) => gone.filter((x) => x.slot === i).map((x) => ({ id: x.id, name: Stats.nameOf(st.team, x.id), row: x.row })).concat({ id: bt.id, name: bt.name, row: box.bat[t][i] })
      .map((x, k) => line(k ? '' : i + 1, x.name, x.id, x.row)).join('')).join('');
    const pits = (box.pre ? box.pre[t] : []).map((x) => ({ id: x.id, name: Stats.nameOf(st.team, x.id), row: x.row })).concat({ id: rs.pitcher.id, name: rs.pitcher.name, row: box.pit[t] });
    const got = Stats.decided(box, t, diff), rf = Stats.relief(box, t, diff);
    const plines = pits.map((x, k) => {
      const q = Stats.pit(x.row), sp = Stats.pitOf(lg, st.team, x.id);
      return `투수 <b>${esc(x.name)}</b> · ${Stats.ip(q.outs)}이닝 ${q.r}실점(${q.er}자책) · 탈삼진 ${q.so} · 볼넷 ${q.bb}${k === got ? (diff > 0 ? ' · 승리 투수' : ' · 패전 투수') : k === rf.sv ? ' · 세이브' : rf.hd.includes(k) ? ' · 홀드' : ''} · 시즌 방어율 <b>${f2(sp.era)}</b>`;
    }).join('<br>');
    return `<div class="tblwrap"><table class="rank stat box"><thead><tr><th>타순</th><th class="l">오늘의 타자</th><th>타수</th><th>안타</th><th>홈런</th><th>타점</th><th>득점</th><th>볼넷</th><th>삼진</th><th>시즌 타율</th></tr></thead><tbody>${rows}</tbody></table></div>
      <p class="season">${plines}${g.boxPart ? '<br>이어서 한 경기라서 기록지는 이어 한 뒤의 것만 적혔어요.' : ''}</p>`;
  }
  function playLeague() {
    if (!st.game) {
      const up = upcoming(), m = up.m;
      if (!m) return up.end === 'season' ? seasonEnd() : postEnd();
      st.game = Game.newState(m.a, m.h, st.team, m.post ? 99 : 0); if (m.post) st.game.post = { k: m.k, n: m.n, hi: st.league.post.series[m.k].hi, w: st.league.post.series[m.k].w.slice() };      // 가을야구는 승부가 날 때까지
      Store.save(true);
    }
    show('scr-game'); $('#coach').hidden = true;
    gameOpts = { state: st.game, onSave: () => Store.save(), onEnd: onGameEnd, onEvent: missionEvent, league: st.league, level: levelOf(), replay: st.replay !== false };
    Game.start(gameOpts);
  }
  // 경기에서 일어난 일을 오늘의 미션에 센다
  function missionEvent(name, d) {
    if (name === 'pitch') {
      if (d.mine && d.end === 'BB') Daily.count('bb');
      if (!d.mine && d.end === 'K') Daily.count('k');
      const r = d.res; if (!r || !d.mine) return;
      if (r.type === 'HIT' || r.type === 'HR') Daily.count('hit');
      if (r.type === 'HR') Daily.count('hr'); if (r.type === 'HIT' && r.nb >= 2) Daily.count('xb');
      if (r.runs) Daily.count('run', r.runs);
      if (r.bunt && (r.sacB || r.type === 'HIT')) Daily.count('bunt');
    } else if (name === 'steal') { if (d.mine && d.ok) Daily.count('sb'); }
    else if (name === 'half' && !d.bat && !d.runs) Daily.count('zero');
  }
  function onGameEnd(g) {
    const my = g.me, op = 1 - my, diff = g.R[my] - g.R[op], kind = diff > 0 ? 'W' : diff < 0 ? 'L' : 'D';
    const items = [[{ W: '승리 보상', L: '경기 참가 보상', D: '무승부 보상' }[kind], { W: 300, L: 100, D: 150 }[kind]],
      [`득점 ${g.R[my]}점`, g.R[my] * 10], [`안타 ${g.stat.hits}개`, g.stat.hits * 8], [`홈런 ${g.stat.hr}개`, g.stat.hr * 40], [`삼진 ${g.stat.k}개`, g.stat.k * 10]];
    if (g.post && kind === 'W') items.push(['가을야구 승리', 200]);
    const lvk = Game.LV_KEYS[g.lv == null ? 1 : g.lv], mul = LEVELS[lvk][1], base = items.reduce((a, c) => a + c[1], 0);
    if (mul !== 1) items.push([`난이도 ${LEVELS[lvk][0]} ${mul}배`, Math.round(base * mul) - base]);
    Daily.count('play'); if (kind === 'W') Daily.count('win');
    const total = items.reduce((a, c) => a + c[1], 0);
    if (g.post) Post.record(st.league, { teams: g.teams, ids: Stats.idsOf(g), box: g.box, R: g.R });      // 가을야구 기록은 시즌 기록과 따로 쌓는다
    else if (g.box) Stats.merge(st.league, { teams: g.teams, ids: Stats.idsOf(g), box: g.box, R: g.R });   // 오늘 기록을 시즌 기록에 더한다
    st.coins += total; if (!g.post) League.report(st.league, st.team, g.R[1], g.R[0]); st.game = null; gameOpts = null; Store.save(true);
    show('scr-result');
    if (kind === 'W') Sfx.fanfare(); else Sfx.coin();
    const tA = teamById(g.teams[0]), tH = teamById(g.teams[1]);
    const cols = Math.max(9, g.inn), done = g.post ? st.league.post.series[g.post.k] : null, ready = Daily.ready();
    const row = (sd, t) => `<tr><td class="l">${esc(t.city)}</td>${Array.from({ length: cols }, (_, i) => `<td>${g.line[sd][i] == null ? (sd === 1 && i === cols - 1 ? 'X' : '') : g.line[sd][i]}</td>`).join('')}<td class="tot">${g.R[sd]}</td><td class="tot">${g.H[sd]}</td><td class="tot">${g.E[sd]}</td><td class="tot">${g.B[sd]}</td></tr>`;
    $('#result').innerHTML = `
      <div class="panel center res-${kind}">
        <p class="kicker">${g.post ? esc(Post.title(g.post)) + ' · ' : ''}경기 종료${g.inn > 9 ? ` · 연장 ${g.inn}회` : ''}</p>
        <h2 class="welcome">${{ W: '승리!', L: '패배', D: '무승부' }[kind]}</h2>
        ${done ? `<p class="desc">${esc(teamById(done.hi).nick)} <b>${done.w[0]} : ${done.w[1]}</b> ${esc(teamById(done.lo).nick)}${done.win ? ` · ${esc(teamById(done.win).full)} ${g.post.k === 3 ? '우승!' : '다음 단계 진출!'}` : ''}</p>` : ''}
        <div class="matchup"><div class="mt">${emblemSVG(tA, 52)}<b>${esc(tA.full)}</b></div><div class="vsbig">${g.R[0]} : ${g.R[1]}</div><div class="mt">${emblemSVG(tH, 52)}<b>${esc(tH.full)}</b></div></div>
        <div class="tblwrap"><table class="linescore"><thead><tr><th class="l">팀</th>${Array.from({ length: cols }, (_, i) => `<th>${i + 1}</th>`).join('')}<th class="tot">R</th><th class="tot">H</th><th class="tot">E</th><th class="tot">B</th></tr></thead><tbody>${row(0, tA)}${row(1, tH)}</tbody></table></div>
        ${boxHTML(g)}
        <ul class="earn">${items.filter((x) => x[1] > 0).map((x) => `<li><span>${x[0]}</span><b>+${x[1]}</b></li>`).join('')}<li class="sum"><span>받은 코인</span><b><i class="coin"></i>${total}</b></li></ul>
        ${ready ? `<p class="desc">오늘의 미션 ${ready}개를 끝냈어요. 로비의 <b>오늘의 미션</b>에서 코인을 받으세요.</p>` : ''}
        <button type="button" class="btn big" id="next">확인</button></div>`;
    $('#next').onclick = () => { Sfx.click(); league(); };
  }
  // 상을 받은 선수의 그림 (내 카드든 상대 팀 선수든)
  function playerOf(teamId, id) { const c = cardById(id); if (c) return c; const r = cpuRoster(teamId); return r.batters.concat(r.pitcher, r.bench, r.pen).find((x) => x.id === id) || null; }
  function mvpHTML(title, m) { return m ? `<div class="mvp"><canvas width="184" height="224" data-mvp aria-hidden="true"></canvas><div><p class="kicker">${title}</p><h4>${esc(m.name)}</h4><p>${esc(teamById(m.team).full)}</p><p>${m.line}</p></div></div>` : ''; }
  function drawMvp(box, m) {
    const cv = $('[data-mvp]', box), p = m && playerOf(m.team, m.id); if (!cv || !p) return;
    const x = cv.getContext('2d'); x.save(); x.translate(92 + (m.kind === 'bat' ? (p.hand === 'L' ? -14 : 14) : 0), 216); x.scale(1.95, 1.95); Art.cardFigure(x, Object.assign({ kind: m.kind }, p), teamById(m.team), 1.7); x.restore();
  }
  // 정규 시즌이 끝났다: 순위 보상과 시상식, 그리고 가을야구가 시작된다
  async function seasonEnd() {
    const lg = st.league, rows = League.standings(lg), me = rows.find((r) => r.team.id === st.team), reward = SEASON_REWARD[me.rank - 1], season = lg.season;
    const ranks = rows.map((r) => r.team.id), mvp = Awards.mvp(lg, ranks), titles = Awards.titles(lg), own = (x) => x && x.team === st.team, prize = own(mvp) ? 500 : 0, tp = titles.filter(own).length * 100;
    st.coins += reward + prize + tp; Post.create(lg); Store.save(true);
    show('scr-league'); topbar('#leagueBar', { back: true, title: `시즌 ${season} 종료` }); $('#league').innerHTML = '';
    if (me.rank === 1) Sfx.fanfare();
    const my = flow;
    await modal(`<p class="kicker">시즌 ${season} 정규 시즌 최종 순위</p><h3 class="bigrank">${me.rank === 1 ? '정규 시즌 1위!' : me.rank + '위'}</h3>
      <p>${esc(myTeam().full)} · ${me.w}승 ${me.l}패 ${me.d}무</p>${standingsHTML(rows)}
      ${mvpHTML('정규 시즌 MVP', mvp)}
      <ul class="titles">${titles.map((x) => `<li class="${own(x) ? 'me' : ''}"><em>${x.name}</em><b>${esc(x.who)}</b><span>${x.val}</span></li>`).join('')}</ul>
      <p class="reward"><i class="coin"></i><b>${reward + prize + tp}</b> 코인${prize || tp ? ` (순위 ${reward}${prize ? ` · MVP ${prize}` : ''}${tp ? ` · 개인 타이틀 ${tp}` : ''})` : ' 시즌 보상'}</p>
      <p class="inst">이제 <b>가을야구</b>예요. ${['한국시리즈로 바로 갑니다. 네 번 먼저 이기면 우승이에요!', '플레이오프부터 시작해요.', '준플레이오프부터 시작해요.', '와일드카드 결정전부터예요. 1승만 하면 올라가요.', '와일드카드 결정전부터예요. 두 번 이겨야 올라가요.'][me.rank - 1]}</p>
      <div class="modal-actions"><button type="button" class="btn" data-v="ok">가을야구 시작</button></div>`, (box) => drawMvp(box, mvp));
    if (my === flow) league();
  }
  // 가을야구가 끝났다: 우승 팀, 한국시리즈 MVP, 보상. 그다음 새 시즌
  let champRaf = 0;
  function postEnd() {
    const lg = st.league, P = lg.post, me = Post.mine(P, st.team), champ = teamById(P.champ), season = lg.season, fin = P.series[3];
    const inKs = fin.hi === st.team || fin.lo === st.team, reward = me.champ ? 3000 : inKs ? 1200 : me.won * 300, prize = P.mvp && P.mvp.team === st.team ? 300 : 0;
    if (me.champ) st.champs = (st.champs || []).concat(season);
    st.coins += reward + prize; st.league = League.create(season + 1); Store.save(true);
    show('scr-result');
    const L = Math.max(...fin.w), lo = Math.min(...fin.w);
    $('#result').innerHTML = `<div class="panel center res-${me.champ ? 'W' : 'D'}">
      <p class="kicker">시즌 ${season} 한국시리즈 · ${L}승 ${lo}패</p><h2 class="welcome">${me.champ ? '우승!' : `${esc(champ.full)} 우승`}</h2>
      <canvas id="champCv" width="960" height="460" aria-label="우승 트로피"></canvas>
      ${me.champ ? `<p class="desc">${esc(champ.full)}가 한국시리즈 정상에 올랐어요. 축하해요, 감독님!</p>` : `<p class="desc">${me.lost ? `우리 팀은 ${Post.NAMES[me.lost.k]}에서 멈췄어요. 다음 시즌에 다시 도전해요.` : ''}</p>`}
      ${mvpHTML('한국시리즈 MVP', P.mvp)}
      <div>${bracketHTML(P)}</div>
      ${reward + prize ? `<p class="reward"><i class="coin"></i><b>${reward + prize}</b> 코인 가을야구 보상</p>` : ''}
      <button type="button" class="btn big" id="next">시즌 ${season + 1} 시작</button></div>`;
    drawMvp($('#result'), P.mvp); champShow($('#champCv'), champ, P, me.champ);
    if (me.champ) { Sfx.fanfare(); Sfx.cheer(3); setTimeout(() => { if (current === 'scr-result') Sfx.cheer(3); }, 2600); }
    $('#next').onclick = () => { Sfx.click(); cancelAnimationFrame(champRaf); league(); };
  }
  // 우승 장면: 선수 넷이 트로피를 둘러싸고 꽃가루가 날린다
  function champShow(cv, team, P, mine) {
    const W = cv.width, H = cv.height, x = cv.getContext('2d'), back = document.createElement('canvas'); back.width = W; back.height = H;
    const b = back.getContext('2d'), g = b.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#0a1233'); g.addColorStop(1, team.c1); b.fillStyle = g; b.fillRect(0, 0, W, H);
    b.save(); b.translate(W / 2, H * 0.42); b.fillStyle = 'rgba(255,236,170,.10)'; for (let i = 0; i < 14; i++) { b.rotate(Math.PI / 7); b.beginPath(); b.moveTo(0, 0); b.lineTo(-60, -700); b.lineTo(60, -700); b.fill(); } b.restore();
    b.fillStyle = 'rgba(0,0,0,.35)'; b.fillRect(0, H - 34, W, 34);
    const r = mine ? null : cpuRoster(team.id), list = mine ? st.lineup.slice().sort((p, q) => GRADES[cardById(q).g].rank - GRADES[cardById(p).g].rank).slice(0, 3).map(cardById).concat(cardById(st.starter)) : r.batters.slice(0, 3).concat(r.pitcher);
    [[125, 0], [300, 1], [660, 3], [835, 2]].forEach(([px, k]) => { const p = list[k]; if (!p) return; b.save(); b.translate(px, H - 22); b.scale(3.05, 3.05); Art.cardFigure(b, Object.assign({ kind: k === 3 ? 'pit' : 'bat' }, p), team, 1.7); b.restore(); });
    // 트로피
    b.save(); b.translate(W / 2, H - 30);
    const gold = (x0, x1) => { const q = b.createLinearGradient(x0, 0, x1, 0); [[0, '#8a5a06'], [0.22, '#ffe9a0'], [0.42, '#f0b323'], [0.62, '#fff6cf'], [0.8, '#d3920f'], [1, '#6f4703']].forEach(([o, c]) => q.addColorStop(o, c)); return q; };
    b.fillStyle = '#1a1410'; b.fillRect(-72, -42, 144, 42); b.fillStyle = '#2c221a'; b.fillRect(-60, -58, 120, 16);
    b.fillStyle = gold(-44, 44); b.fillRect(-46, -36, 92, 22); b.fillStyle = '#3b2600'; b.font = '13px "Black Han Sans", sans-serif'; b.textAlign = 'center'; b.textBaseline = 'middle'; b.fillText('CHAMPIONS', 0, -24);
    b.fillStyle = gold(-26, 26); b.beginPath(); b.moveTo(-34, -58); b.quadraticCurveTo(-8, -78, -11, -128); b.lineTo(11, -128); b.quadraticCurveTo(8, -78, 34, -58); b.fill();
    b.strokeStyle = gold(-118, 118); b.lineWidth = 11; [-1, 1].forEach((s) => { b.beginPath(); b.moveTo(s * 66, -262); b.bezierCurveTo(s * 130, -268, s * 122, -176, s * 42, -160); b.stroke(); });
    b.fillStyle = gold(-76, 76); b.beginPath(); b.moveTo(-76, -286); b.bezierCurveTo(-74, -190, -46, -138, 0, -126); b.bezierCurveTo(46, -138, 74, -190, 76, -286); b.fill();
    b.fillStyle = '#8a5a06'; b.beginPath(); b.ellipse(0, -286, 76, 13, 0, 0, 6.3); b.fill(); b.fillStyle = gold(-76, 76); b.beginPath(); b.ellipse(0, -289, 76, 12, 0, 0, 6.3); b.fill(); b.fillStyle = '#6d4604'; b.beginPath(); b.ellipse(0, -288, 64, 8.5, 0, 0, 6.3); b.fill();
    Art.drawBall(b, 0, -312, 31, 2.4);
    b.restore();
    const cols = [team.c1, team.c2, team.c3, '#ffd43b', '#ffffff', '#ff6b6b'], conf = Array.from({ length: 130 }, () => ({ x: Math.random() * W, y: Math.random() * H - H, v: 70 + Math.random() * 110, a: Math.random() * 6.3, s: 7 + Math.random() * 9, c: pick(cols), w: 1 + Math.random() * 3 }));
    let last = performance.now();
    const paint = (now) => {
      if (!cv.isConnected || current !== 'scr-result') return;
      const dt = Math.min(0.05, (now - last) / 1000), t = now / 1000; last = now; x.drawImage(back, 0, 0);
      const gl = x.createRadialGradient(W / 2, H * 0.4, 10, W / 2, H * 0.4, 190); gl.addColorStop(0, `rgba(255,240,180,${0.16 + 0.07 * Math.sin(t * 3)})`); gl.addColorStop(1, 'rgba(255,240,180,0)'); x.fillStyle = gl; x.fillRect(0, 0, W, H);
      conf.forEach((c) => { c.y += c.v * dt; if (c.y > H + 12) { c.y = -12; c.x = Math.random() * W; } x.save(); x.translate(c.x + Math.sin(t * c.w + c.a) * 18, c.y); x.rotate(t * c.w + c.a); x.fillStyle = c.c; x.fillRect(-c.s / 2, -c.s * 0.25, c.s, c.s * 0.5 * Math.abs(Math.cos(t * c.w * 1.7 + c.a)) + 1); x.restore(); });
      champRaf = requestAnimationFrame(paint);
    };
    cancelAnimationFrame(champRaf); paint(last);
  }
  /* ---------- 오늘의 미션 ---------- */
  function dailyBox() {
    return modal('', (box) => {
      const paint = (got) => {
        const list = Daily.view(), left = list.filter((v) => !v.got).length;
        box.innerHTML = `<p class="kicker">오늘의 미션</p><h3>${got ? `코인 ${nf(got)}개를 받았어요!` : left ? '목표를 채우고 코인을 받아요' : '오늘 미션을 모두 끝냈어요!'}</h3>
          <ul class="miss">${list.map((v, i) => `<li><div><b>${v.text}</b> <em>코인 ${v.coin} · ${v.n}/${v.goal}</em></div><div class="bar"><i style="width:${Math.round(v.n / v.goal * 100)}%"></i></div>${v.got ? '<span class="ok">받음</span>' : `<button type="button" class="btn small" data-claim="${i}"${v.done ? '' : ' disabled'}>받기</button>`}</li>`).join('')}</ul>
          <p class="note">세 개를 모두 받으면 코인 ${Daily.ALL}개를 더 드려요. 미션은 밤 12시에 바뀌고, 리그와 가을야구 경기에서 한 것을 세어요.</p>
          <div class="modal-actions"><button type="button" class="btn ghost" data-v="">닫기</button></div>`;
      };
      box.onclick = (e) => {
        const b = e.target.closest('[data-claim]'); if (!b || b.disabled) return;
        const got = Daily.claim(+b.dataset.claim); if (!got) return;
        Sfx.coin(); paint(got);
        if (current === 'scr-lobby') { topbar('#lobbyBar', { install: true }); const n = $('[data-daily]'), k = Daily.ready(); if (n) { n.textContent = k; n.hidden = !k; } }
      };
      paint(0);
    });
  }

  /* ---------- 경기 중 메뉴 ---------- */
  async function gameMenu() {
    if (current !== 'scr-game' || !gameOpts || !$('#modal').hidden) return;
    Game.stop();
    for (;;) {
      const v = await modal(`<h3>경기 메뉴</h3><p>경기는 공 하나마다 자동으로 저장돼요. 지금 나가도 이어서 할 수 있어요.</p>
        <div class="modal-actions col"><button type="button" class="btn" data-v="go">계속하기</button>
        <button type="button" class="btn ghost" data-v="sound">${st.sound ? '소리 끄기' : '소리 켜기'}</button>
        <button type="button" class="btn ghost" data-v="cast">중계 설정</button>
        ${G3.supported() ? `<button type="button" class="btn ghost" data-v="view">${st.flat ? '3D 화면으로 보기' : '2D 화면으로 보기'}</button>` : ''}
        <button type="button" class="btn ghost" data-v="level">난이도: ${LEVELS[levelOf()][0]}</button>
        <button type="button" class="btn ghost" data-v="replay">${st.replay !== false ? '다시보기 끄기' : '다시보기 켜기'}</button>
        <button type="button" class="btn ghost" data-v="exit">로비로 나가기</button></div>`);
      if (v === 'level') { const ks = Object.keys(LEVELS); st.level = ks[(ks.indexOf(levelOf()) + 1) % 3]; if (gameOpts) gameOpts.level = st.level; Sfx.click(); Store.save(); toast(`난이도 ${LEVELS[st.level][0]} · ${LEVELS[st.level][2]}`); continue; }
      if (v === 'replay') { st.replay = st.replay === false; if (gameOpts) gameOpts.replay = st.replay; Sfx.click(); Store.save(); continue; }
      if (v === 'sound') { toggleSound(); continue; }
      if (v === 'view') { toggleView(); continue; }
      if (v === 'cast') { await castPanel(); continue; }
      if (!gameOpts || current !== 'scr-game') return;   // 그 사이 서버 저장을 불러와 경기를 떠났다
      if (v === 'exit') { Store.save(true); gameOpts = null; return lobby(); }
      return Game.start(gameOpts);
    }
  }
  /* ---------- 경기 중 선수 교체: 대타 · 대주자 · 투수 교체 ---------- */
  async function gameSub() {
    if (current !== 'scr-game' || !gameOpts || !$('#modal').hidden || !Game.subInfo()) return;
    Sfx.click(); Game.stop();
    const done = await subPanel();
    if (!gameOpts || current !== 'scr-game') return;   // 그 사이 서버 저장을 불러와 경기를 떠났다
    gameOpts.sub = done; Game.start(gameOpts);
  }
  // 바꿨으면 그 내용({ kind, out, in, … }), 그냥 닫았으면 null
  function subPanel() {
    const first = Game.subInfo();
    let tab = first.batting ? 'bat' : 'pit', out = first.batting ? first.cur : -1, pick = null;   // out: 뺄 타자의 타순(아직이면 -1) · pick: 넣을 선수(고르면 한 번 더 묻는다)
    return modal('', (box, close) => {
      const paint = () => {
        const I = Game.subInfo(), lg = st.league;
        const avg = (q) => f3(Stats.batOf(lg, st.team, q.id, liveRow(q.id)).avg), era = (q) => f2(Stats.pitOf(lg, st.team, q.id, liveRow(q.id)).era);
        const tag = (i) => (i === I.cur ? ' <i class="tag now">지금 타석</i>' : I.bases.indexOf(i) >= 0 ? ` <i class="tag now">${I.bases.indexOf(i) + 1}루 주자</i>` : '');
        const grade = (q) => (q.g ? ` <i class="tag">${GRADES[q.g].name}</i>` : '');
        const role = (q) => (q.id === I.closer ? ' <i class="tag now">마무리</i>' : ' <i class="tag">중간계투</i>');
        const batLi = (q) => `<li><button type="button" data-in="${esc(q.id)}"><span class="ord">${q.hand === 'L' ? '좌' : '우'}</span><b>${esc(q.name)}${grade(q)}</b><em>파워 ${q.s[0]} · 수비 ${q.s[1]} · 주력 ${q.s[2]} · 타율 ${avg(q)}</em></button></li>`;
        const pitLi = (q) => `<li><button type="button" data-in="${esc(q.id)}"><span class="ord">${q.hand === 'L' ? '좌' : '우'}</span><b>${esc(q.name)}${grade(q)}${role(q)}</b><em>구속 ${q.s[0]} · 제구 ${q.s[1]} · 변화 ${q.s[2]} · 방어율 ${era(q)} · ${q.pitches.map((c) => PITCH_TYPES[c].name).join(', ')}</em></button></li>`;
        let body;
        if (pick) {
          const q = (tab === 'pit' ? I.pen : I.bench).find((x) => x.id === pick), from = tab === 'pit' ? I.pitcher : I.batters[out];
          const what = tab === 'pit' ? '투수를 바꿀까요?' : out === I.cur ? '대타를 낼까요?' : I.bases.indexOf(out) >= 0 ? '대주자를 낼까요?' : '선수를 바꿀까요?';
          body = `<p class="sub-ask"><b>${esc(from.name)}</b> → <b>${esc(q.name)}</b><br>${what}</p><p class="note">${esc(from.name)} 선수는 이 경기에 다시 나올 수 없어요.</p>
            <div class="modal-actions"><button type="button" class="btn ghost" data-pick="">다시 고르기</button><button type="button" class="btn" data-swap="1">바꾸기</button></div>`;
        } else {
          if (tab === 'pit') {
            body = `<p class="sub-now">지금 투수 <b>${esc(I.pitcher.name)}</b> · 투구수 ${I.pc}${I.tired > 0 ? ' · <span class="warn">지쳤어요</span>' : ''}</p>`
              + (I.pen.length ? `<p class="inst">누구를 올릴까요?</p><ol class="pick-list sub-list">${I.pen.map(pitLi).join('')}</ol>` : '<p class="hint">불펜 투수가 없어요. 상점에서 선수팩을 사면 늘어나요.</p>');
          } else if (out < 0) {
            body = `<p class="inst">누구를 뺄까요?</p><ol class="pick-list sub-list">${I.batters.map((q, i) => `<li><button type="button" data-out="${i}"><span class="ord">${i + 1}</span><b>${esc(q.name)}${tag(i)}</b><em>${esc(q.pos)} · 파워 ${q.s[0]} · 수비 ${q.s[1]} · 주력 ${q.s[2]}</em></button></li>`).join('')}</ol>`;
          } else {
            body = `<p class="sub-now">${out + 1}번 <b>${esc(I.batters[out].name)}</b>${tag(out)} 대신 넣을 선수 · <button type="button" class="link" data-out="-1">다른 타자 고르기</button></p>`
              + (I.bench.length ? `<ol class="pick-list sub-list">${I.bench.map(batLi).join('')}</ol>` : '<p class="hint">후보 타자가 없어요. 상점에서 선수팩을 사면 늘어나요.</p>');
          }
          body = `<div class="tabs" role="tablist"><button type="button" role="tab" aria-selected="${tab === 'bat'}" data-tab="bat">타자 교체</button><button type="button" role="tab" aria-selected="${tab === 'pit'}" data-tab="pit">투수 교체</button></div>
            ${body}<p class="note">나간 선수는 이 경기에 다시 나올 수 없어요.</p>
            <div class="modal-actions"><button type="button" class="btn ghost" data-v="">경기로 돌아가기</button></div>`;
        }
        box.innerHTML = `<h3>선수 교체</h3>${body}`;
      };
      box.onclick = (e) => {
        const hit = (k) => e.target.closest(`[data-${k}]`);
        const tb = hit('tab'), o = hit('out'), inn = hit('in'), pk = hit('pick');
        if (tb) { tab = tb.dataset.tab; pick = null; Sfx.click(); paint(); }
        else if (o) { out = +o.dataset.out; Sfx.click(); paint(); }
        else if (inn) { pick = inn.dataset.in; Sfx.click(); paint(); }
        else if (pk) { pick = null; Sfx.click(); paint(); }
        else if (hit('swap')) { const x = Game.sub(tab, pick, out); if (x) { Sfx.click(); Store.save(true); close(x); } else { pick = null; paint(); } }
      };
      paint();
    }, { sticky: true }).then((v) => (v && typeof v === 'object' ? v : null));
  }
  // 후보 선수 선물 (한 번만): 로비에 들어올 때 준다
  // 로비에 들어왔을 때 주는 선물: 후보 선수, 그다음 코인 (창을 하나씩 차례로). 저장해 둔 게임 확인이 끝난 뒤에만 준다
  async function gifts() {
    if (!Store.settled() || current !== 'scr-lobby' || !$('#modal').hidden) return;
    const shown = benchGift(); if (shown) await shown;
    const shown2 = coinGift(); if (shown2) await shown2;
    inboxCheck();
  }
  /* ---------- 선물함: 관리자가 보낸 선물을 수령 버튼으로 받는다 ---------- */
  const nf = (n) => n.toLocaleString('ko-KR');
  let giftShown = '';   // 이미 한 번 띄워 보여 준 선물들 (로비에 올 때마다 다시 띄우지 않게)
  function giftBadge() { const b = $('.gift-n:not([data-daily])'); if (!b) return; const n = Store.pendingGifts().length; b.textContent = n; b.hidden = !n; }
  // 로비에 왔을 때: 서버의 선물함을 확인한다 (1분에 한 번). 새 선물이 있으면 선물함을 띄운다
  async function inboxCheck(tries) {
    giftBadge();
    const r = await Store.checkGifts(false);
    if (!r || current !== 'scr-lobby') return;
    // 접속하자마자 로비에 오면 서버의 게임을 아직 확인하는 중일 수 있다: 조금 뒤에 다시 본다
    if (r.wait) { if ((tries || 0) < 5) setTimeout(() => { if (current === 'scr-lobby') inboxCheck((tries || 0) + 1); }, 3000); return; }
    giftBadge();
    if (r.cut > 0) {
      topbar('#lobbyBar', { install: true });
      if ($('#modal').hidden) await modal(`<p class="kicker">코인 조정</p><h3>코인이 ${nf(r.cut)}개 줄었어요</h3><p class="inst">관리자가 코인을 조정했어요.</p>
        <div class="modal-actions"><button type="button" class="btn" data-v="ok">확인</button></div>`);
    }
    const key = r.pending.map((g) => g.id).join();
    if (r.pending.length && key !== giftShown && current === 'scr-lobby' && $('#modal').hidden) { giftShown = key; giftBox(); }
  }
  // 로비의 선물함 버튼: 서버를 바로 확인하고 연다
  async function giftOpen() {
    await Store.checkGifts(true);
    giftBadge(); giftShown = Store.pendingGifts().map((g) => g.id).join();
    if ($('#modal').hidden) giftBox();
  }
  function giftBox() {
    const day = (t) => (t ? ' · ' + new Date(t).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' }) : '');
    return modal('', (box) => {
      const paint = (got) => {
        const list = Store.pendingGifts();
        box.innerHTML = `<p class="kicker">선물함</p><h3>${got ? `코인 ${nf(got)}개를 받았어요!` : list.length ? '선물이 도착했어요!' : '받을 선물이 없어요'}</h3>
          ${list.length ? `<ul class="gift-list">${list.map((g) => `<li><div><b>${esc(g.title)}</b><em><i class="coin"></i>코인 ${nf(g.coins)}${day(g.at)}</em></div><button type="button" class="btn small" data-claim="${esc(g.id)}">수령</button></li>`).join('')}</ul>`
    : `<p class="inst">${got ? '선물을 모두 받았어요.' : '새 선물이 오면 여기에서 받을 수 있어요.'}</p>`}
          <div class="modal-actions">${list.length > 1 ? '<button type="button" class="btn" data-claim="*">모두 받기</button>' : ''}<button type="button" class="btn${list.length ? ' ghost' : ''}" data-v="">닫기</button></div>`;
      };
      box.onclick = (e) => {
        const b = e.target.closest('[data-claim]'); if (!b) return;
        const ids = b.dataset.claim === '*' ? Store.pendingGifts().map((g) => g.id) : [b.dataset.claim];
        let sum = 0;
        ids.forEach((id) => { const g = Store.claimGift(id); if (g) sum += g.coins; });
        if (sum) { Sfx.coin(); if (current === 'scr-lobby') topbar('#lobbyBar', { install: true }); giftBadge(); }
        paint(sum);
      };
      paint(0);
    });
  }
  /* ---------- 관리자: 다른 사람에게 선물 보내기 ----------
     관리자는 남의 저장을 읽기만 하고(사람 찾기), 선물은 서버의 선물함에 적는다. 받는 사람의 기기가 그것을 읽어 간다.
     서버 규칙이 이것을 허락해야 하므로, 규칙이 아직 예전 것이면 붙여 넣을 규칙을 보여 준다 */
  const RULES = (uid) => `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    // 관리자 계정 (따옴표 안은 관리자의 "사용자 UID")
    function isAdmin() {
      return request.auth != null && request.auth.uid == '${uid}';
    }
    // 저장 문서: 본인만 읽고 쓴다. 관리자는 읽기만 한다
    match /saves/{uid} {
      allow read: if request.auth != null && (request.auth.uid == uid || isAdmin());
      allow create, update: if request.auth != null && request.auth.uid == uid
        && request.resource.data.keys().hasOnly(['v', 'updatedAt', 'id', 'nick', 'json'])
        && request.resource.data.json is string
        && request.resource.data.json.size() < 200000;
    }
    // 선물함: gifts/all 은 모두에게, gifts/{uid} 는 그 사람에게 주는 선물. 관리자만 적는다
    match /gifts/{who} {
      allow read: if request.auth != null && (who == 'all' || who == request.auth.uid || isAdmin());
      allow create, update: if isAdmin()
        && request.resource.data.keys().hasOnly(['v', 'updatedAt', 'json'])
        && request.resource.data.json is string
        && request.resource.data.json.size() < 50000;
    }
  }
}`;
  function adminGifts() {
    const u = Store.user();
    if (!u || !Store.isAdmin()) return null;
    const ERR = { network: '인터넷 연결을 확인해 주세요', session: '다시 로그인해 주세요', busy: '오늘 서버 사용량이 다 찼어요. 내일 다시 해 주세요', 'bad-id': '아이디는 영문 소문자, 숫자, 밑줄로 4~16자예요', 'bad-amount': `코인은 1부터 ${nf(Store.GIFT_MAX)}까지의 숫자로 넣어 주세요` };
    const when = (t) => (t ? new Date(t).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-');
    let to = 'all', who = null, people = null, sent = [], msg = '', bad = false, denied = false, showRules = false, busy = false, ask = null;
    const draft = { fid: '', title: '', coins: '' };
    return modal('', (box) => {
      const target = () => (to === 'all' ? 'all' : who && who.uid);
      const rulesHTML = () => `<p class="inst">${denied ? '아직 서버 규칙이 바뀌지 않아서 선물을 보낼 수 없어요. ' : ''}<b>Firebase 콘솔 → Firestore Database → 규칙</b>에 아래 내용을 통째로 붙여 넣고 <b>게시</b>를 눌러 주세요. 관리자 고유번호는 이미 들어 있어요.</p>
        <textarea class="rules" readonly rows="7" aria-label="서버 규칙">${esc(RULES(u.uid))}</textarea>
        <div class="modal-actions"><button type="button" class="btn" data-copy>규칙 복사하기</button>${denied ? '<button type="button" class="btn ghost" data-retry>다시 확인</button>' : '<button type="button" class="btn ghost" data-rules>규칙 닫기</button>'}</div>`;
      const oneHTML = () => (who
        ? `<p class="admin-now"><b class="who">${esc(who.nick || who.id)}</b> <em>${esc(who.id)}</em> · 지금 코인 <b>${nf(who.coins)}</b> <button type="button" class="btn small ghost" data-other>다른 사람</button></p>
           <p class="note">코인은 그 사람이 마지막으로 저장한 때(${when(who.updatedAt)})의 것이에요.</p>`
        : `<form class="nick-form" data-form="find" novalidate><label class="fld"><span>받는 사람 아이디</span><input name="fid" type="text" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="16" value="${esc(draft.fid)}"></label><button type="submit" class="btn small">찾기</button></form>
           ${people ? `<ul class="pick-list sub-list who-list">${people.map((p) => `<li><button type="button" data-who="${esc(p.id)}"><b>${esc(p.nick || p.id)}</b><em>${esc(p.id)} · 마지막 저장 ${when(p.updatedAt)}</em></button></li>`).join('') || '<li class="note">아직 가입한 사람이 없어요.</li>'}</ul>` : '<div><button type="button" class="btn small ghost" data-people>사람 목록 보기</button></div>'}`);
      const coinTxt = (n) => (n > 0 ? `코인 ${nf(n)}개` : `코인 ${nf(-n)}개 줄이기`);
      const formHTML = () => (ask
        ? `<div class="sub-ask"><p><b>${esc(to === 'all' ? '모두' : who.nick || who.id)}</b>에게 <b>${coinTxt(ask.coins)}</b></p><p class="inst">${ask.coins > 0 ? `"${esc(ask.title || '관리자 선물')}" 선물을 보낼까요? 받는 사람이 선물함에서 <b>수령</b>을 눌러 받아요.` : '코인을 줄일까요? 그 사람이 다음에 로비에 올 때 바로 줄어들어요.'}</p>
            <div class="modal-actions"><button type="button" class="btn ghost" data-no>취소</button><button type="button" class="btn" data-yes${busy ? ' disabled' : ''}>${ask.coins > 0 ? '보내기' : '줄이기'}</button></div></div>`
        : `<form class="gift-form" data-form="send" novalidate>
            <label class="fld"><span>선물 이름</span><input name="gtitle" type="text" autocomplete="off" maxlength="20" placeholder="${to === 'all' ? '새해 기념 선물' : '관리자 선물'}" value="${esc(draft.title)}"></label>
            <label class="fld"><span>코인</span><input name="gcoins" type="text" inputmode="numeric" autocomplete="off" maxlength="9" placeholder="200" value="${esc(draft.coins)}"></label>
            <div class="modal-actions"><button type="submit" class="btn">${to === 'all' ? '모두에게 보내기' : '선물 보내기'}</button>${to === 'one' ? '<button type="button" class="btn ghost" data-cut>코인 줄이기</button>' : ''}</div></form>`);
      const sentHTML = () => `<section class="admin"><p class="kicker">${to === 'all' ? '모두에게 보낸 선물' : '이 사람에게 보낸 선물'}</p>
        ${sent.length ? `<ul class="gift-list">${sent.map((g) => `<li><div><b>${esc(g.title)}</b><em>${g.coins > 0 ? '코인 ' + nf(g.coins) : '코인 −' + nf(-g.coins)} · ${when(g.at)}${to === 'one' ? (who.taken.includes(g.id) ? ' · 받음' : ' · 아직 안 받음') : ''}</em></div><button type="button" class="btn small ghost" data-recall="${esc(g.id)}">거두기</button></li>`).join('')}</ul>`
    : `<p class="note">${busy ? '불러오는 중이에요…' : '보낸 선물이 없어요.'}</p>`}</section>`;
      const paint = () => {
        const ready = to === 'all' || who;
        box.innerHTML = `<h3>선물 보내기</h3>
          ${denied || showRules ? rulesHTML() : `
          <div class="tabs" role="tablist"><button type="button" role="tab" aria-selected="${to === 'all'}" data-to="all">모두에게</button><button type="button" role="tab" aria-selected="${to === 'one'}" data-to="one">한 사람에게</button></div>
          ${to === 'one' ? oneHTML() : '<p class="inst">가입한 모든 사람의 선물함에 들어가요. 각자 <b>수령</b>을 눌러 받아요.</p>'}
          ${ready ? formHTML() : ''}`}
          <p class="auth-msg${bad ? ' bad' : ''}" role="status"${msg ? '' : ' hidden'}>${esc(msg)}</p>
          ${!denied && !showRules && ready ? sentHTML() : ''}
          <div class="modal-actions">${denied || showRules ? '' : '<button type="button" class="btn small ghost" data-rules>서버 규칙 보기</button>'}<button type="button" class="btn ghost" data-v="">닫기</button></div>`;
      };
      const say = (t, isBad) => { msg = t; bad = !!isBad; };
      const oops = (e) => { if (e && e.code === 'denied') { denied = true; msg = ''; } else say(ERR[e && e.code] || '서버와 연결하지 못했어요. 잠시 뒤에 다시 해 주세요', true); };
      // 지금 고른 받는 사람(또는 모두)에게 보낸 선물 목록을 다시 읽는다
      const load = async () => {
        const tg = target(); sent = [];
        if (!tg) return paint();
        busy = true; paint();
        try { const list = await Store.adminGifts(tg); if (target() === tg) { sent = list; denied = false; } } catch (e) { oops(e); }
        busy = false; paint();
      };
      const find = async (id) => {
        say('찾는 중이에요…'); paint();
        try {
          const r = await Store.adminFind(id);
          if (!r) say('그 아이디로 저장된 게임이 없어요', true); else { who = r; ask = null; say(''); }
        } catch (e) { oops(e); }
        if (who) load(); else paint();
      };
      const listPeople = async () => {
        say('불러오는 중이에요…'); paint();
        try { people = await Store.adminList(); say(''); } catch (e) { oops(e); }
        paint();
      };
      const askSend = (sign) => {
        const t = draft.coins.replace(/[,\s]/g, ''), n = Number(t);
        if (!/^\d{1,9}$/.test(t) || !n || n > Store.GIFT_MAX) { say(ERR['bad-amount'], true); return paint(); }
        ask = { coins: sign * n, title: draft.title.trim() }; say(''); paint();
      };
      const send = async () => {
        if (!ask || busy) return;
        const a = ask, tg = target();
        busy = true; paint();
        try {
          await Store.adminSend(tg, a.coins, a.title);
          Sfx.coin(); ask = null; draft.title = ''; draft.coins = '';
          say(a.coins > 0 ? `${to === 'all' ? '모두' : who.nick || who.id}에게 코인 ${nf(a.coins)}개를 보냈어요` : `코인 ${nf(-a.coins)}개를 줄이도록 해 두었어요`);
        } catch (e) { oops(e); }
        busy = false; load();
      };
      const recall = async (id) => {
        const tg = target();
        try { await Store.adminRecall(tg, id); say('선물을 거뒀어요'); } catch (e) { oops(e); }
        load();
      };
      const copyRules = async () => {
        const ta = $('.rules', box);
        try { await navigator.clipboard.writeText(ta.value); say('규칙을 복사했어요. 콘솔에 붙여 넣고 게시를 눌러 주세요'); }
        catch (e) { ta.focus(); ta.select(); say('위 글을 모두 선택했어요. 길게 눌러(또는 Ctrl+C로) 복사해 주세요'); }
        paint();
      };
      box.addEventListener('input', (e) => { const n = e.target.name; if (n === 'fid') draft.fid = e.target.value; if (n === 'gtitle') draft.title = e.target.value; if (n === 'gcoins') draft.coins = e.target.value; });
      box.addEventListener('submit', (e) => {
        e.preventDefault();
        if (e.target.dataset.form === 'find') find(draft.fid); else if (e.target.dataset.form === 'send') askSend(1);
      });
      box.onclick = (e) => {
        const hit = (k) => e.target.closest(`[data-${k}]`);
        let b;
        if ((b = hit('to'))) { if (b.dataset.to !== to) { to = b.dataset.to; ask = null; say(''); Sfx.click(); load(); } }
        else if (hit('people')) listPeople();
        else if ((b = hit('who'))) find(b.dataset.who);
        else if (hit('other')) { who = null; ask = null; sent = []; say(''); paint(); }
        else if (hit('cut')) askSend(-1);
        else if (hit('yes')) send();
        else if (hit('no')) { ask = null; paint(); }
        else if ((b = hit('recall'))) recall(b.dataset.recall);
        else if (hit('copy')) copyRules();
        else if (hit('retry')) { denied = false; say(''); load(); }
        else if (hit('rules')) { showRules = !showRules; say(''); paint(); }
      };
      load();
    });
  }
  // 코인 선물 (Claude 안에서 열었을 때만 한 번)
  function coinGift() {
    if (st.coinGift || current !== 'scr-lobby' || !$('#modal').hidden) return null;
    const n = Store.giftCoins(); if (!n) return null;
    topbar('#lobbyBar', { install: true }); Sfx.coin();
    return modal(`<p class="kicker">코인 선물</p><h3>코인 ${n.toLocaleString('ko-KR')}개를 받았어요!</h3>
      <p class="inst"><b>상점</b>에서 선수팩을 사거나, <b>선수단</b>에서 선수 능력치를 올리는 데 쓸 수 있어요.</p>
      <div class="modal-actions"><button type="button" class="btn" data-v="ok">확인</button></div>`);
  }
  function benchGift() {
    if (st.benchGift || !st.starter || !$('#modal').hidden) return null;
    const ids = Store.giftBench(); if (!ids.length) return null;
    const nb = ids.filter((id) => cardById(id).kind === 'bat').length, np = ids.length - nb;
    Sfx.coin();
    return modal(`<p class="kicker">새 선수 합류</p><h3>후보 선수가 왔어요!</h3>
      <p class="inst">${[nb && `후보 타자 <b>${nb}명</b>`, np && `후보 투수 <b>${np}명</b>`].filter(Boolean).join('과 ')}이 팀에 들어왔어요. 경기 중에 <b>교체</b> 버튼을 누르면 대타를 내거나 투수를 바꿀 수 있어요. 투수는 공을 많이 던지면 지치니까, 지치면 바꿔 주세요.</p>
      <div class="cards gift"></div><div class="modal-actions"><button type="button" class="btn" data-v="ok">확인</button></div>`, (box) => { ids.forEach((id) => $('.gift', box).appendChild(cardEl(id))); });
  }
  // 3D 화면(기본)과 2D 화면을 오간다. 고른 것은 저장한 게임에 함께 남는다
  function syncView() { const was = G3.pref(); G3.setPref(!st.flat); if (was !== G3.pref()) { drawTitleArt(); if (current !== 'scr-game') drawBg(); } }
  function toggleView() { st.flat = !st.flat; syncView(); Store.save(); Sfx.click(); toast(st.flat ? '2D 화면으로 바꿨어요' : '3D 화면으로 바꿨어요'); }
  function toggleSound() { st.sound = !st.sound; Sfx.set(st.sound); Cast.set(st.sound); syncView(); Store.save(); if (st.sound) Sfx.click(); else songBtn(false); }
  /* ---------- 중계 설정: 켜고 끄기, 캐스터·해설위원 목소리 고르기 ---------- */
  function castPanel() {
    let seen = '', watch = 0;
    const opt = (v, cur, text) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(text)}</option>`;
    const html = () => {
      const c = Cast.info();
      const pickV = (key, auto) => `<select data-pref="${key}" aria-label="목소리">${opt('', c[key], auto ? `자동 (${auto})` : '자동')}${c.voices.map((v) => opt(v.name, c[key], v.label)).join('')}</select>`;
      const tog = (key) => `<button type="button" class="btn ghost small" data-c="${key}" aria-pressed="${c[key]}">${c[key] ? '켜져 있어요' : '꺼져 있어요'}</button>`;
      const dev = !c.ai && c.supported;   // 기기 목소리를 고르는 줄을 보여 줄지
      seen = c.voice;
      return `<h3>중계 설정</h3>
        <p>캐스터와 해설위원이 경기를 중계해요. 하는 말은 경기 화면 맨 아래에 자막으로도 나와요.</p>
        ${c.ai ? (c.voice === 'loading' ? '<p class="note">AI 목소리를 받는 중이에요. 다 받을 때까지는 기기 목소리로 중계해요.</p>' : c.voice === 'fail' ? '<p class="note">AI 목소리를 받지 못해서 기기 목소리로 중계하고 있어요. 인터넷이 연결되면 다음 경기 때 다시 받아요.</p>' : '')
    : !c.supported ? '<p class="note">이 브라우저는 글자를 소리로 읽지 못해서, 기기 목소리로는 자막만 나와요.</p>'
      : c.voices.length ? '' : '<p class="note">이 기기에서 한국어 음성을 찾지 못했어요. 기기 설정의 글자 읽어주기(TTS)에서 한국어 음성을 받으면 여기에 나타나요.</p>'}
        <div class="cast-rows">
          <div class="cast-row"><b>중계</b>${tog('on')}</div>
          <div class="cast-row"><b>자막</b>${tog('cap')}</div>
          <div class="cast-row"><b>목소리</b><select data-pref="ai" aria-label="목소리 종류">${opt('1', c.ai ? '1' : '', 'AI 목소리 (추천)')}${opt('', c.ai ? '1' : '', '기기 목소리')}</select></div>
          ${c.ai ? '<div class="cast-row"><b>들어보기</b><button type="button" class="btn ghost small" data-c="pbp">캐스터</button><button type="button" class="btn ghost small" data-c="col">해설위원</button></div>' : ''}
          ${dev ? `<div class="cast-row"><b>캐스터</b>${pickV('pbp', c.auto.pbp)}<button type="button" class="btn ghost small" data-c="pbp">들어보기</button></div>
          <div class="cast-row"><b>해설위원</b>${pickV('col', c.auto.col)}<button type="button" class="btn ghost small" data-c="col">들어보기</button></div>
          <div class="cast-row"><b>목소리 높이</b><select data-pref="tone" aria-label="목소리 높이">${opt('', c.tone, `자동 (${c.auto.tone === 'n' ? '그대로' : '낮게'})`)}${opt('n', c.tone, '그대로')}${opt('l', c.tone, '낮게')}${opt('x', c.tone, '더 낮게')}</select></div>` : ''}
        </div>
        <p class="hint">${c.ai ? 'AI 목소리는 사람이 녹음한 것이 아니라, AI(Supertonic 3)로 만든 음성이에요.' : dev ? '이 기기에 들어 있는 한국어 음성을 쓰고, 남자 목소리가 있으면 그것부터 골라요.' : ''} 소리를 꺼도 자막은 나와요.</p>
        <div class="modal-actions"><button type="button" class="btn" data-v="ok">닫기</button></div>`;
    };
    return modal(html(), (box) => {
      const paint = () => { box.innerHTML = html(); };
      watch = setInterval(() => { if (Cast.info().voice !== seen) paint(); }, 500);   // AI 목소리를 다 받으면 안내를 바꾼다
      box.onchange = (e) => { const s = e.target.closest('[data-pref]'); if (s) { Cast.setPref(s.dataset.pref, s.value); paint(); } };
      box.onclick = (e) => {
        const b = e.target.closest('[data-c]'); if (!b) return;
        const k = b.dataset.c;
        if (k === 'on' || k === 'cap') { Cast.setPref(k, !Cast.info()[k]); Sfx.click(); if (Game.active) Game.capBar(); return paint(); }
        Cast.unlock();
        const went = Cast.demo(k);
        if (!went) return toast('소리가 꺼져 있어요. 먼저 소리를 켜 주세요');
        if (went === 'loading') return toast('AI 목소리를 받는 중이에요. 잠시 뒤에 다시 눌러 주세요');
        setTimeout(() => { if (Cast.works === false && !$('#modal').hidden) toast('이 화면에서는 목소리가 나오지 않아요. 크롬이나 사파리에서 열어 주세요'); }, 700);
      };
    }).then((v) => { clearInterval(watch); Cast.hush(); return v; });
  }
  // 중계가 하는 말을 경기 화면 아래 자막 줄에 적는다 (role 이 없으면 말이 끝난 것). AI 로 만든 목소리로 말할 때는 그렇다고 밝혀 둔다
  Cast.caption((role, text) => {
    const el = $('#cap'); if (!el) return;
    const say = $('.cap-say', el);
    $('.cap-ai', el).hidden = !Cast.aiOn;
    el.className = 'cap' + (role === 'col' ? ' col' : role ? '' : ' idle');
    el.firstElementChild.textContent = role === 'col' ? '해설' : role ? '캐스터' : '중계';
    say.textContent = text || '';
    if (text) { say.classList.remove('in'); void say.offsetWidth; say.classList.add('in'); }
  });
  // 로비에서 우리 팀 응원가 미리 듣기
  let songTimer = 0;
  function songBtn(playing) { clearTimeout(songTimer); const b = $('.song-btn'); if (b) { b.textContent = playing ? '■ 응원가 멈추기' : '♪ 응원가 듣기'; b.classList.toggle('on', !!playing); } }
  function toggleSong() {
    if (Sfx.songOn) { Sfx.songStop(0.3); return songBtn(false); }
    if (!st.sound) return toast('소리가 꺼져 있어요. 오른쪽 위 버튼으로 켜 주세요');
    Sfx.unlock();
    const info = Sfx.song(st.team, { vol: 0.9 });
    if (!info) return;
    songBtn(true); toast(`♪ ${info.lyric}`);
    songTimer = setTimeout(() => songBtn(false), info.secs * 1000);
  }

  /* ---------- 로그인·계정 ---------- */
  const AUTH_MSG = {
    'bad-id': '아이디는 영문 소문자와 숫자 4~16자로 정해 주세요',
    'id-taken': '이미 있는 아이디예요. 다른 아이디로 정해 주세요',
    'bad-login': '아이디 또는 비밀번호가 맞지 않아요',
    'weak-password': '비밀번호는 6자 이상으로 정해 주세요',
    'too-many': '시도가 너무 많았어요. 잠시 후에 다시 해 주세요',
    network: '인터넷 연결을 확인하고 다시 해 주세요',
    'not-ready': '로그인 서버 설정이 아직 끝나지 않았어요',
    disabled: '사용이 중지된 계정이에요',
    denied: '서버가 저장을 열어 주지 않았어요. 잠시 후에 다시 해 주세요',
    busy: '오늘 서버 사용량이 다 찼어요. 내일 다시 해 주세요',
    session: '다시 로그인해 주세요',
  };
  const authMsg = (e) => AUTH_MSG[e && e.code] || '잠시 문제가 생겼어요. 다시 해 주세요';
  const NICK_MSG = '닉네임은 2~10자로 정해 주세요';
  const cleanNick = (v) => String(v || '').replace(/\s+/g, ' ').trim();
  const nickOK = (n) => { const len = Array.from(n).length; return len >= 2 && len <= 10; };
  const SYNC_TXT = { saved: '서버에 저장됨', pending: '곧 서버에 저장돼요', waiting: '인터넷 연결을 기다리는 중이에요', error: '서버 저장에 문제가 있어요', none: '-' };

  // 로그인·회원가입 창 → 로그인했으면 어떻게 이어졌는지('server' 등), 닫았으면 빈 값
  function authModal() {
    return modal(`
      <form class="auth" novalidate>
        <div class="auth-tabs" role="tablist">
          <button type="button" role="tab" data-tab="in" aria-selected="true">로그인</button>
          <button type="button" role="tab" data-tab="up" aria-selected="false">회원가입</button></div>
        <label class="fld"><span>아이디</span><input name="aid" type="text" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" maxlength="16" placeholder="영문 소문자·숫자 4~16자"></label>
        <label class="fld"><span>비밀번호</span><input name="apw" type="password" autocomplete="current-password" maxlength="64" placeholder="6자 이상"></label>
        <label class="fld" data-up hidden><span>비밀번호 확인</span><input name="apw2" type="password" autocomplete="new-password" maxlength="64" placeholder="한 번 더"></label>
        <label class="fld" data-up hidden><span>닉네임</span><input name="anick" type="text" autocomplete="nickname" maxlength="10" placeholder="2~10자 · 나중에 바꿀 수 있어요"></label>
        <p class="auth-hint" data-in>한 번 로그인하면 로그아웃할 때까지 이 기기에서 자동으로 로그인돼요.</p>
        <p class="auth-hint" data-up hidden>비밀번호를 잊으면 되찾을 수 없어요. 꼭 기억해 두세요.</p>
        <p class="auth-msg bad" role="alert" hidden></p>
        <div class="modal-actions"><button type="button" class="btn ghost" data-v="">닫기</button><button type="submit" class="btn">로그인</button></div>
      </form>`, (box, close) => {
      const f = $('form', box), el = f.elements, msg = $('.auth-msg', box), go = $('[type=submit]', box), shut = $('[data-v]', box);
      let mode = 'in', busy = false;
      const say = (t) => { msg.textContent = t || ''; msg.hidden = !t; };
      const label = () => (mode === 'up' ? '가입하고 시작' : '로그인');
      const setMode = (m) => {
        mode = m; say('');
        $$('[role=tab]', box).forEach((b) => b.setAttribute('aria-selected', b.dataset.tab === m));
        $$('[data-up]', box).forEach((x) => { x.hidden = m !== 'up'; });
        $$('[data-in]', box).forEach((x) => { x.hidden = m !== 'in'; });
        el.apw.autocomplete = m === 'up' ? 'new-password' : 'current-password';
        go.textContent = label();
      };
      $$('[role=tab]', box).forEach((b) => { b.onclick = () => { if (!busy) { Sfx.click(); setMode(b.dataset.tab); } }; });
      f.onsubmit = async (e) => {
        e.preventDefault();
        if (busy) return;
        const id = Cloud.normId(el.aid.value), pw = el.apw.value, nick = cleanNick(el.anick.value);
        if (!Cloud.validId(id)) return say(AUTH_MSG['bad-id']);
        if (pw.length < 6) return say(AUTH_MSG['weak-password']);
        if (mode === 'up' && pw !== el.apw2.value) return say('비밀번호 확인이 서로 달라요');
        if (mode === 'up' && !nickOK(nick)) return say(NICK_MSG);
        busy = true; go.disabled = shut.disabled = true; go.textContent = '확인하는 중…'; say('');
        try { close(mode === 'up' ? await Store.signUp(id, pw, nick) : await Store.signIn(id, pw)); }
        catch (ex) { busy = false; go.disabled = shut.disabled = false; go.textContent = label(); say(authMsg(ex)); }
      };
    }, { sticky: true });
  }
  async function login() {
    const r = await authModal();
    if (!r) return false;
    st = Store.state; Sfx.set(st.sound); Cast.set(st.sound); syncView(); titleNote();
    toast(r === 'moved' ? '이 기기에서 하던 게임을 계정으로 옮겼어요' : r === 'server' ? '저장된 게임을 불러왔어요' : `${who()} 감독님, 환영해요`);
    return true;
  }
  // 로그인 전에 이 기기에서 하던 게임이 따로 남아 있으면, 계정의 게임과 둘 중 하나를 고르게 한다
  async function pickGame() {
    const old = Store.aside();
    if (!old) return;
    const line = (g) => `${esc((teamById(g.team) || {}).full || '저장된 게임')} · 코인 ${Number(g.coins || 0).toLocaleString('ko-KR')}${g.league ? ` · 시즌 ${esc(g.league.season)}` : ''}`;
    const v = await modal(`<h3>어느 게임으로 이어 할까요?</h3>
      <p>이 기기에 로그인 전에 하던 게임이 있어요. 계정에는 하나만 남길 수 있고, 고르지 않은 쪽은 지워져요.</p>
      <dl class="acct"><dt>계정</dt><dd>${st.team ? line(st) : '아직 시작하지 않은 새 게임'}</dd><dt>이 기기</dt><dd>${line(old)}</dd></dl>
      <div class="modal-actions col"><button type="button" class="btn ghost" data-v="account">계정의 게임으로</button>
        <button type="button" class="btn ghost" data-v="device">이 기기의 게임으로</button></div>`, null, { sticky: true });
    if (!v) return;   // 고르지 않고 닫혔으면 다음에 다시 묻는다
    if (Store.settleAside(v === 'device')) { st = Store.state; Sfx.set(st.sound); Cast.set(st.sound); syncView(); titleNote(); toast('이 기기의 게임을 계정으로 옮겼어요'); }
  }
  // 닉네임이 아직 없을 때 (정해야 넘어간다)
  function nickModal() {
    return modal(`<form class="auth" novalidate><h3>닉네임을 정해 주세요</h3><p>게임에서 불릴 이름이에요. 나중에 계정 창에서 바꿀 수 있어요.</p>
      <label class="fld"><span>닉네임</span><input name="anick" type="text" autocomplete="nickname" maxlength="10" placeholder="2~10자"></label>
      <p class="auth-msg bad" role="alert" hidden></p>
      <div class="modal-actions"><button type="submit" class="btn">정하기</button></div></form>`, (box, close) => {
      const f = $('form', box), msg = $('.auth-msg', box);
      f.onsubmit = (e) => {
        e.preventDefault();
        const n = cleanNick(f.elements.anick.value);
        if (!nickOK(n)) { msg.textContent = NICK_MSG; msg.hidden = false; return; }
        Store.setNick(n); close(n);
      };
    }, { sticky: true });
  }
  const repaintName = () => { titleNote(); if (current === 'scr-lobby') topbar('#lobbyBar', { install: true }); };
  // 계정 창: 닉네임 바꾸기, 로그아웃
  async function account() {
    const u = Store.user();
    if (!u || Game.active) return;
    const num = (n) => n.toLocaleString('ko-KR');
    // 관리자 계정에만 보이는 코인 조절 (자기 코인을 늘리거나 줄인다)
    const admin = !Store.isAdmin() ? '' : `<section class="admin"><p class="kicker">관리자 · 코인 조절</p>
      <p class="admin-now">지금 코인 <b class="adm-coins">${num(st.coins)}</b></p>
      <div class="admin-btns">${[-10000, -1000, 1000, 10000].map((d) => `<button type="button" class="btn small ghost" data-coin="${d}">${d > 0 ? '+' : '−'}${num(Math.abs(d))}</button>`).join('')}</div>
      <form class="nick-form coin-form" novalidate><label class="fld"><span>코인 수 직접 정하기</span><input name="acoins" type="text" inputmode="numeric" autocomplete="off" maxlength="8" value="${st.coins}"></label>
        <button type="submit" class="btn small">정하기</button></form>
      <button type="button" class="btn small" data-v="gifts">다른 사람에게 선물 보내기</button></section>`;
    const v = await modal(`<h3>계정</h3>
      <dl class="acct"><dt>아이디</dt><dd>${esc(u.id)}</dd><dt>저장</dt><dd>${SYNC_TXT[Store.status()] || '-'}</dd></dl>
      <form class="nick-form" novalidate><label class="fld"><span>닉네임</span><input name="anick" type="text" autocomplete="nickname" maxlength="10" value="${esc(st.nick)}" placeholder="2~10자"></label>
        <button type="submit" class="btn small">바꾸기</button></form>
      ${admin}
      <p class="auth-msg" role="status" hidden></p>
      <div class="modal-actions col"><button type="button" class="btn" data-v="">닫기</button>
        <button type="button" class="btn ghost" data-v="logout">로그아웃</button>
        ${st.tutorial.done ? '<button type="button" class="btn ghost" data-v="reset">처음부터 다시 하기</button>' : ''}</div>`, (box) => {
      const f = $('form', box), msg = $('.auth-msg', box);
      const say = (t, bad) => { msg.textContent = t; msg.hidden = false; msg.classList.toggle('bad', !!bad); };
      f.onsubmit = (e) => {
        e.preventDefault();
        const n = cleanNick(f.elements.anick.value);
        if (!nickOK(n)) return say(NICK_MSG, true);
        if (n === st.nick) return say('지금 쓰는 닉네임이에요');
        Store.setNick(n); f.elements.anick.value = n; repaintName(); Sfx.click(); say(`닉네임을 ${n}(으)로 바꿨어요`);
      };
      const cf = $('.coin-form', box);
      if (cf) {
        const put = (n) => {
          if (!Store.setCoins(n)) return say('코인을 바꾸지 못했어요', true);
          $('.adm-coins', box).textContent = num(st.coins); cf.elements.acoins.value = st.coins; repaintName(); Sfx.coin(); say(`코인을 ${num(st.coins)}개로 맞췄어요`);
        };
        box.addEventListener('click', (e) => { const b = e.target.closest('[data-coin]'); if (b) put(st.coins + Number(b.dataset.coin)); });
        cf.onsubmit = (e) => {
          e.preventDefault();
          const t = cf.elements.acoins.value.replace(/[,\s]/g, '');
          if (!/^\d{1,8}$/.test(t)) return say('0부터 99,999,999까지의 숫자를 넣어 주세요', true);
          put(Number(t));
        };
      }
    });
    if (v === 'logout') return logout();
    if (v === 'reset') return askReset();
    if (v === 'gifts') return adminGifts();
  }
  async function logout() {
    toast('로그아웃하는 중이에요');
    if (!(await Store.signOut(false))) {
      const v = await modal(`<h3>아직 서버에 올리지 못한 진행이 있어요</h3><p>인터넷이 연결된 뒤에 로그아웃하면 그대로 이어서 할 수 있어요. 지금 로그아웃하면 서버에 올리지 못한 진행은 사라져요.</p>
        <div class="modal-actions"><button type="button" class="btn ghost" data-v="no">취소</button><button type="button" class="btn danger" data-v="yes">그래도 로그아웃</button></div>`);
      if (v !== 'yes') return;
      await Store.signOut(true);
    }
    st = Store.state; Sfx.set(st.sound); Cast.set(st.sound); syncView(); show('scr-title'); titleNote(); toast('로그아웃했어요');
  }
  async function askReset() {
    const v = await modal(`<h3>처음부터 다시 할까요?</h3><p>지금까지 모은 선수 카드, 코인, 리그 기록이 모두 지워져요. 되돌릴 수 없어요.</p>
      <div class="modal-actions"><button type="button" class="btn ghost" data-v="no">아니요</button><button type="button" class="btn danger" data-v="yes">모두 지우고 다시 시작</button></div>`);
    if (v !== 'yes') return;
    Store.reset(); st = Store.state;
    if (current !== 'scr-title') show('scr-title');
    titleNote(); toast('새 게임으로 준비했어요');
  }
  // 하던 경기를 그대로 두고 떠난다 (서버 저장을 불러왔거나 로그인이 풀렸을 때)
  function leaveGame() { if (current === 'scr-game') Game.stop(); gameOpts = null; if (modalClose) modalClose(null); }

  /* ---------- 연결 ---------- */
  function wire() {
    let starting = false;
    $('#btnStart').onclick = async () => {
      if (starting) return;
      Sfx.unlock(); Sfx.click();
      if (Store.online()) {
        starting = true;
        try {
          if (!Store.user()) { if (!(await login())) return; }
          else if (!Store.ready()) {
            // 로그인은 돼 있는데 이 기기에 사본이 없다 → 서버에서 가져와야 시작할 수 있다
            toast('저장된 게임을 불러오는 중이에요');
            try { await Store.attach(); } catch (e) { toast(authMsg(e)); return; }
            st = Store.state; Sfx.set(st.sound); Cast.set(st.sound); syncView(); titleNote();
          }
          await pickGame();
          if (!st.nick) { await nickModal(); titleNote(); }
        } finally { starting = false; }
        if (!Store.user()) return;
      }
      enter();
    };
    $('#gMenu').onclick = gameMenu;
    $('#gSub').onclick = gameSub;
    document.addEventListener('click', async (e) => {
      const go = e.target.closest('[data-go]'), act = e.target.closest('[data-act]');
      if (go) { Sfx.unlock(); Sfx.click(); ({ lobby, league, shop, roster: () => roster('mine'), stats: () => statsPage() })[go.dataset.go](); }
      if (act && act.dataset.act === 'song') toggleSong();
      if (act && act.dataset.act === 'cast') { Sfx.unlock(); Sfx.click(); castPanel(); }
      if (act && act.dataset.act === 'sound') { toggleSound(); act.textContent = st.sound ? '소리 켬' : '소리 끔'; }
      if (act && act.dataset.act === 'view') { Sfx.unlock(); toggleView(); const again = { 'scr-lobby': lobby, 'scr-league': league, 'scr-shop': shop, 'scr-roster': () => roster('mine'), 'scr-stats': () => statsPage() }[current]; if (again) again(); }
      if (act && act.dataset.act === 'account') { Sfx.unlock(); Sfx.click(); account(); }
      if (act && act.dataset.act === 'daily') { Sfx.unlock(); Sfx.click(); dailyBox(); }
      if (act && act.dataset.act === 'gifts') { Sfx.unlock(); Sfx.click(); giftOpen(); }
      if (act && act.dataset.act === 'install') { Sfx.unlock(); Sfx.click(); install(); }
      if (e.target.id === 'btnReset') askReset();
    });
    // 첫 터치에 목소리를 깨워 둔다 (그래야 경기 중에 스스로 말할 수 있는 기기가 있다)
    ['pointerdown', 'keydown'].forEach((ev) => document.addEventListener(ev, () => Cast.unlock(), { capture: true, passive: true }));
    document.addEventListener('visibilitychange', () => {
      Sfx.pause(document.hidden); Cast.pause(document.hidden); if (document.hidden) songBtn(false); if (document.hidden && Game.active) gameMenu();
      // 서버 저장: 화면이 가려질 때 바로 올리고, 돌아오면 다른 기기에서 더 진행했는지 확인한다
      if (document.hidden) Store.flush(); else Store.refresh();
    });
    window.addEventListener('pagehide', () => Store.flush());
    // 설치: 브라우저가 설치할 수 있다고 알려 주면 그 창을 쥐고 있다가 "설치" 버튼을 누를 때 띄운다
    window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; installBtns(); });
    window.addEventListener('appinstalled', () => { installEvt = null; installed = true; installBtns(); });
    try { window.matchMedia('(display-mode: standalone)').addEventListener('change', installBtns); } catch (e) { /* 무시 */ }
    installBtns();
    // 다른 브라우저에서 넘어왔으면(?install=1) 주소를 깨끗이 하고 설치를 이어 간다
    try {
      const qs = new URLSearchParams(location.search);
      if (qs.has('install')) { history.replaceState(null, '', location.pathname + location.hash); setTimeout(resumeInstall, 700); }
    } catch (e) { /* 무시 */ }
    window.addEventListener('online', () => Store.refresh(true));
    let rz = 0;
    window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (current !== 'scr-game') drawBg(); }, 120); });
  }
  function boot(hot) {
    st = Store.load(); Sfx.set(st.sound); Cast.set(st.sound); syncView();
    wire(); drawTitleArt(); drawBg(); titleNote();
    // 사람 모델 파일이 다 오면 선수 그림을 다시 그린다
    G3.whenReady(() => { drawTitleArt(); const again = { 'scr-lobby': lobby, 'scr-roster': () => roster('mine') }[current]; if (again && $('#modal').hidden) again(); });
    // 로그인 계정: 다른 기기에서 저장한 게임이 서버에 있으면 그것으로 바꾼다
    Store.onServer = () => {
      st = Store.state; Sfx.set(st.sound); Cast.set(st.sound); syncView(); titleNote();
      if (current === 'scr-title') return;
      leaveGame(); enter(); toast('다른 기기에서 저장한 게임을 불러왔어요');
    };
    Store.onSignedOut = () => { leaveGame(); st = Store.state; show('scr-title'); titleNote(); toast('다시 로그인해 주세요'); };
    Store.refresh(true);
    Store.onSettled = () => { if (current === 'scr-lobby') gifts(); };   // 로비에서 기다리고 있었으면 이제 선물을 준다
    Store.initCloud(() => !Game.active, () => {
      st = Store.state; Sfx.set(st.sound); Cast.set(st.sound); syncView(); titleNote();
      if (current !== 'scr-title') enter();
      toast('저장해 둔 게임을 불러왔어요');
    });
    try { if (window.claude && window.claude.hot) window.claude.hot.snapshot(() => ({ screen: current })); } catch (e) { /* 무시 */ }
    // Claude 밖에서(인터넷 주소나 홈 화면 앱으로) 열었을 때: 게임 파일을 기기에 저장해 두어 인터넷 없이도 실행되게 한다
    try {
      if ('serviceWorker' in navigator && window.isSecureContext && window.self === window.top && !window.claude) {
        navigator.serviceWorker.register('sw.js').catch(() => {});
        // 처음 연 날에는 저장 기능이 켜지기 전에 글꼴을 이미 받아 버리므로, 받은 글꼴 주소를 알려 주어 따로 저장하게 한다
        const keepFonts = () => navigator.serviceWorker.ready.then((reg) => {
          const urls = performance.getEntriesByType('resource').map((e) => e.name).filter((u) => /^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(u));
          if (reg.active && urls.length) reg.active.postMessage({ type: 'keep', urls });
        }).catch(() => {});
        if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => setTimeout(keepFonts, 1500)); else setTimeout(keepFonts, 4000);
      }
    } catch (e) { /* 무시 */ }
    // 새 버전으로 바뀌며 다시 열렸을 때: 하던 화면으로
    if (hot && hot.screen && hot.screen !== 'scr-title' && st.team) {
      if (hot.screen === 'scr-game' && st.game && st.tutorial.done) playLeague(); else enter();
    }
  }
  return { boot, show, get screen() { return current; } };
})();

if (window.claude && window.claude.hot && window.claude.hot.ready) window.claude.hot.ready((d) => UI.boot(d || {}));
else UI.boot((window.claude && window.claude.hot && window.claude.hot.data) || {});
