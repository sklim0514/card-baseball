// cast.js — 캐스터와 해설위원의 중계. 녹음 파일 없이, 기기에 들어 있는 한국어 음성으로 그때그때 읽는다
'use strict';

const Cast = (() => {
  const synth = (typeof window !== 'undefined' && window.speechSynthesis) || null;
  const KEY = 'card-baseball-league.cast.v1';
  // 기기마다 다른 설정이라 계정 저장과 따로 둔다.  pbp·col: 고른 목소리 이름('' 는 자동), tone: 높낮이('' 자동 · n 보통 · l 낮게 · x 더 낮게)
  const prefs = { on: true, pbp: '', col: '', tone: '' };
  try { Object.assign(prefs, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { /* 저장을 못 쓰는 곳이면 기본값 */ }
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch (e) { /* 무시 */ } };

  let sound = true, hidden = false, unlocked = false;
  let voices = [], cur = null, q = [], gap = 0, seq = 0, lastCol = 0, quiet = 0, works = null;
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
  const usable = () => !!synth && sound && !hidden;
  const ok = () => usable() && prefs.on;

  /* ----- 말하기: 한 번에 한 사람만. 급한 말은 끼어들고, 때를 놓친 말은 버린다 ----- */
  function duck(v) {
    clearTimeout(quiet);
    if (v) Sfx.duck(true); else quiet = setTimeout(() => Sfx.duck(false), 350);
  }
  function speak(it) {
    const r = roleOf(it.role), id = ++seq;
    let u;
    try { u = new SpeechSynthesisUtterance(it.text); } catch (e) { return pump(); }
    u.lang = 'ko-KR'; if (r.voice) u.voice = r.voice;
    u.rate = r.rate * (it.hot ? 1.06 : 1); u.pitch = clamp(r.pitch * (it.hot ? 1.07 : 1), 0.1, 2); u.volume = 1;
    const t0 = Date.now();
    const done = () => {
      if (!cur || cur.id !== id) return;
      clearTimeout(cur.wd); clearTimeout(cur.dk); cur = null;
      if (it.text.length >= 8) works = Date.now() - t0 > 250;   // 시작하자마자 끝났다면 소리가 나지 않은 것이다 (말을 못 하는 화면)
      pump();
    };
    const loud = () => { if (cur && cur.id === id) duck(true); };   // 실제로 말이 시작된 뒤에만 관중 소리를 낮춘다
    u.onstart = loud; u.onend = done; u.onerror = done;
    // 끝났다는 신호를 안 주는 기기가 있어서, 말 길이로 어림한 시간이 지나면 다음으로 넘어간다
    cur = { id, u, pri: it.pri, dk: setTimeout(loud, 150), wd: setTimeout(() => { if (cur && cur.id === id) { try { synth.cancel(); } catch (e) { /* 무시 */ } done(); } }, 1600 + it.text.length * 250 / u.rate) };
    said.push((it.role === 'col' ? '해설 ' : '캐스터 ') + it.text); if (said.length > 40) said.shift();
    try { synth.speak(u); } catch (e) { done(); }
  }
  function pump() {
    if (cur || gap) return;
    const now = Date.now();
    q = usable() ? q.filter((x) => x.until >= now && (prefs.on || x.force)) : [];   // 때를 놓친 말은 버린다
    if (!q.length) return duck(false);
    let k = 0;
    for (let i = 1; i < q.length; i++) if (q[i].pri > q[k].pri) k = i;   // 급한 말 먼저, 같으면 먼저 온 말 먼저
    speak(q.splice(k, 1)[0]);
  }
  /* o: { pri 급한 정도(0~4), ttl 이 시간 안에 시작 못 하면 버림(ms), cut 지금 하는 덜 급한 말을 끊고 시작, hot 들뜬 목소리 } */
  function say(role, text, o = {}) {
    if (!(o.force ? usable() : ok()) || !text) return;
    const it = { role, text, pri: o.pri == null ? 1 : o.pri, until: Date.now() + (o.ttl || 1500), hot: !!o.hot, force: !!o.force };
    if (o.cut) {
      q = q.filter((x) => x.pri >= it.pri);
      if (cur && cur.pri < it.pri) {
        clearTimeout(cur.wd); clearTimeout(cur.dk); cur = null;
        try { synth.cancel(); } catch (e) { /* 무시 */ }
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
    q = []; clearTimeout(gap); gap = 0;
    if (cur) { clearTimeout(cur.wd); clearTimeout(cur.dk); cur = null; }
    if (synth) {
      try { synth.cancel(); } catch (e) { /* 무시 */ }
      gap = setTimeout(() => { gap = 0; pump(); }, 90);   // 멈춘 직후 바로 말하면 씹히는 기기가 있다
    }
    clearTimeout(quiet); Sfx.duck(false);
  }
  // 해설위원의 한마디: 너무 자주 끼어들지 않게 간격을 둔다
  function color(text, prob = 1, o = {}) {
    const now = Date.now();
    if (!text || Math.random() > prob || now - lastCol < (o.gap == null ? 9000 : o.gap)) return;
    lastCol = now;
    say('col', text, Object.assign({ pri: 1, ttl: 1800 }, o));
  }

  /* ----- 말 만들기 ----- */
  const batchim = (w) => { const c = String(w).charCodeAt(String(w).length - 1); return c >= 0xAC00 && c <= 0xD7A3 && (c - 0xAC00) % 28 !== 0; };
  const j = (w, a, b) => w + (batchim(w) ? a : b);   // j('김서진', '이', '가')
  const BALLS = ['노 볼', '원 볼', '투 볼', '쓰리 볼'], STRIKES = ['노 스트라이크', '원 스트라이크', '투 스트라이크'], OUTS = ['노 아웃', '원 아웃', '투 아웃'], NUM = ['', '한', '두', '세', '네'];
  const count = (d) => (d.b === 3 && d.s === 2 ? '풀카운트' : `${BALLS[d.b]} ${STRIKES[d.s]}`);
  const inning = (d) => `${d.inn}회${d.half ? '말' : '초'}`;
  const atBat = (d) => (d.half ? d.home : d.away);
  const runners = (b) => (b[0] && b[1] && b[2] ? '만루' : '주자 ' + [b[0] && '1', b[1] && '2', b[2] && '3'].filter(Boolean).join(', ') + '루');
  // 점수. 짧게 말할 때는 앞선 팀 이름을 뺀다 (전광판에 보인다)
  function scoreLine(d, short) {
    const [a, h] = d.R;
    return a === h ? `${a} 대 ${h}, 동점!` : `${Math.max(a, h)} 대 ${Math.min(a, h)}${short ? '.' : `, ${(a > h ? d.away : d.home).nick} 리드.`}`;
  }
  // 핫존·콜드존이 몰린 곳을 말로 (포수 쪽에서 본 아홉 칸. 우타자는 왼쪽 칸이 몸쪽)
  function where(bt, sign) {
    const cells = zonesOf(bt).map((v, i) => (v === sign ? i : -1)).filter((i) => i >= 0);
    if (!cells.length) return '';
    const row = cells.reduce((t, i) => t + Math.floor(i / 3), 0) / cells.length, col = cells.reduce((t, i) => t + i % 3, 0) / cells.length;
    const inside = bt.hand === 'L' ? col > 1.3 : col < 0.7, outside = bt.hand === 'L' ? col < 0.7 : col > 1.3;
    return [inside ? '몸쪽' : outside ? '바깥쪽' : '', row < 0.7 ? '높은' : row > 1.3 ? '낮은' : ''].filter(Boolean).join(' ') || '가운데';
  }
  function batterNote(d) {
    const bt = d.bt, list = [];
    if (bt.s[0] >= 88) list.push('장타력이 좋은 타자입니다.', '한 방이 있는 타자예요.');
    if (bt.s[2] >= 88) list.push('발이 아주 빠른 선수입니다.');
    if (d.order === 4) list.push('4번 타자, 한 방을 조심해야 합니다.');
    else if (d.order === 3 || d.order === 5) list.push('중심 타선입니다. 조심해야죠.');
    else if (d.order >= 7) list.push('하위 타선이지만 방심은 금물입니다.');
    if (d.bases[2] && d.outs < 2) list.push('외야 플라이만 나와도 한 점입니다.');
    else if ((d.bases[1] || d.bases[2]) && d.outs === 2) list.push('투 아웃이지만 득점권입니다.');
    const hot = where(bt, 1), cold = where(bt, -1);
    if (hot && cold && hot !== cold) list.push(`${hot} 공에 강한 타자입니다.`, `${cold} 공에 약점이 있어요.`);
    if (!list.length) list.push('초구부터 나올 수 있습니다.', '볼카운트 싸움이 중요합니다.');
    return pick(list);
  }

  const EV = {
    start(d) {
      say('pbp', pick([`${d.away.nick} 대 ${d.home.nick}, 경기 시작합니다!`, `안녕하십니까. ${d.away.nick} 대 ${d.home.nick}, 플레이볼!`]), { pri: 3, ttl: 4000 });
      lastCol = Date.now();
      say('col', pick(['네, 좋은 승부 기대하겠습니다.', '네, 선취점이 중요한 경기입니다.']), { pri: 3, ttl: 8000 });
    },
    resume(d) { say('pbp', `경기 이어집니다. ${inning(d)}, ${scoreLine(d)}`, { pri: 3, ttl: 3000 }); },
    batter(d) {
      const nm = d.bt.name, full = d.bases[0] && d.bases[1] && d.bases[2], risp = d.bases[1] || d.bases[2];
      let line;
      if (d.lead) line = `${inning(d)}, ${atBat(d).nick} 공격. 선두 타자 ${nm}.`;
      else if (full) line = `만루 찬스! ${d.order}번 타자 ${nm}.`;
      else if (risp) line = pick([`득점권 찬스, ${d.order}번 타자 ${nm}.`, `${OUTS[d.outs]} ${runners(d.bases)}, 타석에는 ${nm}.`]);
      else line = pick([`${d.order}번 타자 ${nm}.`, `타석에는 ${nm}.`, `${OUTS[d.outs]}, ${d.order}번 타자 ${nm}.`]);
      say('pbp', line, { pri: 2, ttl: d.lead ? 9000 : 2800 });
      color(batterNote(d), d.lead ? 0.2 : 0.35);
    },
    pitch(d) {
      const nm = d.bt.name;
      if (d.end === 'K') {
        const line = d.kind === 'called' ? pick(['삼진! 서서 당합니다.', '루킹 삼진!', '스트라이크 아웃!']) : pick(['헛스윙 삼진!', '삼진! 배트가 헛돕니다.', '스윙, 삼진 아웃!']);
        say('pbp', line + (d.outs < 3 && Math.random() < 0.5 ? ` ${OUTS[d.outs]}.` : ''), { pri: 3, cut: true, ttl: 1500, hot: true });
        return color(d.hz < 0 ? '약점을 정확히 찔렀어요.' : d.fast ? pick(['구위로 눌렀습니다.', '공에 힘이 있어요.']) : pick([`${j(d.pname, '이', '가')} 좋았습니다.`, `결정구 ${d.pname}, 완벽했어요.`]), 0.5, { gap: 5000 });
      }
      if (d.end === 'BB') {
        say('pbp', d.scored ? `밀어내기 볼넷! ${scoreLine(d, true)}` : pick([`볼넷. ${nm}, 1루로 나갑니다.`, `볼넷입니다. ${runners(d.bases)}.`]), { pri: 3, cut: true, ttl: 1800 });
        return color(pick(['제구가 흔들립니다.', '볼넷은 늘 화근이 되죠.']), 0.5, { gap: 5000 });
      }
      let line;
      if (d.kind === 'ball') {
        const inside = d.bt.hand === 'L' ? d.zx > 1 : d.zx < -1;
        line = d.zy > 1.03 ? pick(['높은 볼.', '높았습니다, 볼.'])
          : d.zy < -1.03 ? pick(['낮은 볼.', '떨어지는 공, 참아냅니다.'])
            : inside ? pick(['몸쪽 볼.', '몸쪽 깊었습니다, 볼.']) : pick(['바깥쪽 볼.', '바깥쪽, 골라냅니다.']);
      } else if (d.kind === 'called') line = pick(['스트라이크!', '스트라이크, 지켜봅니다.', '꽉 찬 스트라이크!', `${d.pname}, 스트라이크!`]);
      else if (d.kind === 'swinging') line = pick(['헛스윙!', '배트가 헛돕니다!', '헛스윙, 스트라이크!']);
      else line = pick(['파울.', '파울입니다.', '걷어냅니다, 파울.']);
      const key = d.s === 2 || d.b === 3, tell = Math.random() < (d.kind === 'foul' ? (key ? 0.15 : 0.3) : key ? 0.7 : 0.25);
      if (tell) line += ` ${count(d)}.`;
      say('pbp', line, { pri: 1, ttl: 1100 });
      if (tell) return;
      if (d.kind !== 'ball' && d.kind !== 'foul' && d.hz < 0) color('타자가 약한 코스입니다.', 0.3);
      else if (d.fast && d.kmh >= 152 && d.kind !== 'foul') color(`${Math.round(d.kmh)}킬로미터, 빠릅니다.`, 0.3);
      else if (d.b === 3 && d.s === 2) color('풀카운트, 승부구가 들어옵니다.', 0.4);
      else if (d.b === 3) color('타자가 유리한 카운트예요.', 0.3);
      else if (d.s === 2 && d.b <= 1) color('투수가 유리합니다. 유인구 하나.', 0.25);
    },
    contact(d) {
      const r = d.res, f = r.fielder;
      let line;
      if (r.type === 'HR') line = pick(['쳤습니다! 큽니다!', '잘 맞았습니다! 큽니다!', '받아쳤습니다! 쭉쭉 뻗습니다!']);
      else if (r.kind === 'ground') line = r.fielded ? pick([`쳤습니다, ${f} 쪽 땅볼.`, `때렸습니다, ${f} 앞.`]) : '쳤습니다! 빠져나갑니다!';
      else if (d.far) line = pick(['쳤습니다! 큽니다!', `쳤습니다! ${f} 쪽 큰 타구!`]);
      else if (r.kind === 'line') line = pick(['잘 맞은 타구!', `쳤습니다! ${f} 쪽!`]);
      else line = r.kind === 'pop' ? '높이 떴습니다.' : `쳤습니다, ${f} 쪽 뜬공.`;
      say('pbp', line, { pri: 3, cut: true, ttl: 900, hot: true });
    },
    hr() { say('pbp', pick(['넘어갔습니다! 홈런!', '담장을 넘어갑니다! 홈런!', '홈런! 홈런입니다!']), { pri: 4, cut: true, ttl: 1500, hot: true }); },
    result(d) {
      const r = d.res, nm = d.bt.name, f = r.fielder, hz = r.bb.hz;
      const home = r.runs ? ` ${NUM[r.runs]} 점 들어옵니다! ${scoreLine(d, true)}` : '';
      let line, pri = 2;
      if (r.type === 'HR') { line = `${nm}의 ${['', '솔로 홈런', '투런 홈런', '쓰리런 홈런', '만루 홈런'][r.runs]}! ${scoreLine(d)}`; pri = 3; }
      else if (r.type === 'HIT') {
        line = r.nb === 3 ? `3루타! ${nm}, 3루까지!`
          : r.nb === 2 ? pick([`2루타! ${nm}, 2루에 들어갑니다.`, '2루타입니다!'])
            : r.infield ? pick(['내야 안타! 발이 빨랐습니다.', `내야 안타, ${nm} 세이프.`])
              : d.far ? pick([`안타! ${f} 키를 넘어갑니다.`, '안타! 큰 타구가 떨어집니다.'])
                : /익수|중견수/.test(f) ? pick([`안타! ${f} 앞에 떨어집니다.`, `${f} 앞 안타!`, '깨끗한 안타!'])
                  : pick([`안타! ${f} 키를 넘깁니다.`, '안타! 내야를 넘어갑니다.', '깨끗한 안타!']);
        line += home; if (r.runs) pri = 3;
      } else if (r.type === 'E') { line = pick([`실책! ${j(f, '이', '가')} 놓쳤습니다.`, `실책입니다. ${nm}, 1루에 삽니다.`]) + home; if (r.runs) pri = 3; }
      else if (r.dp) line = pick(['병살타! 아웃 두 개!', `${f}에서 2루, 1루! 병살!`]);
      else if (r.sac) { line = `희생플라이! 3루 주자 홈인. ${scoreLine(d, true)}`; pri = 3; }
      else if (r.caught) line = d.far ? `${j(f, '이', '가')} 담장 앞에서 잡았습니다!` : r.kind === 'line' ? `${f} 정면, 직선타 아웃.` : pick([`${j(f, '이', '가')} 잡았습니다, 아웃.`, `${f} 뜬공 아웃.`]);
      else {
        line = f === '1루수' ? '1루수가 직접 밟습니다, 아웃.' : f === '투수' ? '투수 앞 땅볼, 아웃.' : pick([`${f} 잡아서 1루로, 아웃.`, `${f} 땅볼 아웃.`]);
        if (r.runs) { line += ` 그 사이 한 점. ${scoreLine(d, true)}`; pri = 3; }
      }
      if (r.type === 'OUT' && !r.runs && d.outs < 3 && Math.random() < 0.4) line += ` ${OUTS[d.outs]}.`;
      say('pbp', line, { pri, ttl: 3000, hot: r.runs > 0 || r.type === 'HR' });
      if (r.type === 'HR') color(pick(['완벽한 스윙이었습니다.', '실투를 놓치지 않았어요.'].concat(hz > 0 ? ['좋아하는 코스였어요. 놓치지 않죠.'] : [])), 1, { gap: 0, pri: 2, ttl: 6000 });
      else if (r.type === 'HIT' && r.runs) color(pick(['값진 적시타입니다.', '집중력이 돋보입니다.']), 0.7, { gap: 4000, ttl: 4000 });
      else if (r.type === 'HIT' && hz > 0) color('타자가 좋아하는 코스였어요.', 0.5);
      else if (r.type === 'HIT' && r.nb >= 2) color('타구가 정말 빨랐습니다.', 0.5);
      else if (r.type === 'E') color('아쉬운 수비입니다.', 0.7, { gap: 4000 });
      else if (r.dp) color('깔끔한 병살 수비예요.', 0.6, { gap: 4000 });
      else if (r.caught && d.far) color('잘 맞았는데 아쉽습니다.', 0.6);
      else if (r.type === 'OUT' && hz < 0) color('약한 코스를 건드렸어요.', 0.4);
    },
    change(d) {
      say('pbp', pick(['쓰리 아웃, 공수교대.', '쓰리 아웃, 이닝 종료.']) + (d.halfRuns ? ` ${d.prevTeam.nick} ${d.halfRuns}점 냈습니다.` : ''), { pri: 2, ttl: 2600 });
      if (d.three) color('삼자범퇴, 깔끔합니다.', 0.6, { gap: 3000 });
      else if (d.inn >= 7 && Math.abs(d.R[0] - d.R[1]) <= 1) color('한 점 승부, 집중해야 합니다.', 0.5);
      else if (d.prevPc >= 60) color(`투구수 ${d.prevPc}개, 지칠 때가 됐어요.`, 0.4);
    },
    end(d) {
      const [a, h] = d.R, win = a > h ? d.away : d.home, mine = a === h ? 0 : (a > h ? 0 : 1) === d.me ? 1 : -1;
      say('pbp', a === h ? `경기 종료. ${a} 대 ${h}, 무승부입니다.` : `경기 종료! ${Math.max(a, h)} 대 ${Math.min(a, h)}, ${win.nick}의 승리입니다!`, { pri: 4, cut: true, ttl: 3000, hot: true });
      lastCol = Date.now();
      say('col', mine > 0 ? '정말 좋은 경기였습니다.' : mine < 0 ? '아쉽지만 다음 경기가 있습니다.' : '끝까지 팽팽했습니다.', { pri: 4, ttl: 9000 });
      say('pbp', '함께해 주셔서 감사합니다.', { pri: 4, ttl: 15000 });
    },
  };

  return {
    // 소리 전체를 끄면 중계도 함께 꺼진다
    set(v) { sound = !!v; if (!sound) hush(); },
    pause(v) { hidden = !!v; if (hidden) hush(); },
    // 첫 터치 때 한 번 불러 둔다 (그래야 나중에 스스로 말할 수 있는 기기가 있다)
    unlock() {
      if (!synth || unlocked) return;
      unlocked = true; load();
      try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; u.lang = 'ko-KR'; synth.speak(u); } catch (e) { /* 무시 */ }
    },
    event(name, d) { if (!ok() || !EV[name]) return; try { EV[name](d); } catch (e) { /* 중계가 경기를 멈추면 안 된다 */ } },
    hush,
    // 설정 화면용
    info() {
      load();
      const p = roleOf('pbp'), c = roleOf('col');
      return { supported: !!synth, sound, on: prefs.on, pbp: prefs.pbp, col: prefs.col, tone: prefs.tone,
        voices: voices.map((v) => ({ name: v.name, label: label(v) })),
        auto: { pbp: p.voice ? label(p.voice).split(' · ')[0] : '', col: c.voice ? label(c.voice).split(' · ')[0] : '', tone: p.voice && isMale(p.voice) ? 'n' : 'l' } };
    },
    setPref(k, v) { if (!(k in prefs)) return; prefs[k] = k === 'on' ? !!v : String(v || ''); keep(); if (!prefs.on) hush(); },
    demo(role) {
      if (!usable()) return false;
      hush();
      if (role === 'col') say('col', '네, 맞는 순간 넘어갔다고 봤습니다. 완벽한 스윙이었어요.', { pri: 4, ttl: 3000, force: true });
      else say('pbp', '쳤습니다! 큽니다! 담장을 넘어갑니다, 홈런!', { pri: 4, ttl: 3000, hot: true, force: true });
      return true;
    },
    get said() { return said.slice(); },
    get busy() { return !!cur || q.length > 0; },
    // 들어보기를 눌렀는데 소리가 나지 않는 화면인지 (null 은 아직 모름)
    get works() { return works; },
  };
})();
