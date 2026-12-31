// data.js — 팀, 등급, 선수 카드, 구종 데이터와 공용 도우미
'use strict';

/* ---------- 공용 도우미 ---------- */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const smooth = (t) => t * t * (3 - 2 * t);
function gauss(mean = 0, sd = 1) {
  let u = 0, v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
// 같은 씨앗이면 항상 같은 난수열 (선수 외모, 상대 팀 명단에 사용)
function seeded(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------- 팀 ---------- */
const TEAMS = [
  { id: 'seoul',   full: '서울 스카이즈',  city: '서울', nick: '스카이즈',  abbr: 'SKY', cap: 'S', c1: '#3aa6ff', c2: '#0e2c6c', c3: '#ffffff', str: 62 },
  { id: 'gwangju', full: '광주 돌핀즈',   city: '광주', nick: '돌핀즈',   abbr: 'DOL', cap: 'D', c1: '#14c6b4', c2: '#07485a', c3: '#eafffa', str: 58 },
  { id: 'daegu',   full: '대구 타이거즈',  city: '대구', nick: '타이거즈',  abbr: 'TIG', cap: 'T', c1: '#ff8a1c', c2: '#1b1512', c3: '#fff1d6', str: 66 },
  { id: 'busan',   full: '부산 킹즈',    city: '부산', nick: '킹즈',    abbr: 'KGS', cap: 'K', c1: '#e3273f', c2: '#4b0b17', c3: '#ffd866', str: 60 },
  { id: 'daejeon', full: '대전 사이언즈',  city: '대전', nick: '사이언즈',  abbr: 'SCI', cap: 'Z', c1: '#8c5cf7', c2: '#23124f', c3: '#baff4d', str: 56 },
];
const teamById = (id) => TEAMS.find((t) => t.id === id);

// 팀 엠블럼 (직접 그린 SVG)
function emblemSVG(team, size = 64) {
  const { c1, c2, c3 } = team;
  let glyph = '';
  if (team.id === 'seoul') {
    glyph = `<circle cx="44" cy="22" r="9" fill="#ffd866"/>
      <g fill="${c3}"><circle cx="24" cy="38" r="9"/><circle cx="34" cy="32" r="11"/><circle cx="44" cy="39" r="8"/><rect x="24" y="38" width="20" height="9" rx="2"/></g>`;
  } else if (team.id === 'gwangju') {
    glyph = `<path d="M10 40 C16 20 38 14 54 26 C46 26 42 30 40 34 C36 44 24 48 14 44 L8 50 L10 40Z" fill="${c3}"/>
      <path d="M30 20 L38 10 L40 22Z" fill="${c3}"/><circle cx="44" cy="27" r="1.8" fill="${c2}"/>
      <path d="M8 54 Q16 48 24 54 T40 54 T56 54" stroke="${c3}" stroke-width="3" fill="none" stroke-linecap="round" opacity=".7"/>`;
  } else if (team.id === 'daegu') {
    glyph = `<g stroke="${c3}" stroke-width="6" stroke-linecap="round" fill="none">
      <path d="M18 14 Q14 32 22 50"/><path d="M32 12 Q28 32 36 52"/><path d="M46 14 Q42 32 50 50"/></g>`;
  } else if (team.id === 'busan') {
    glyph = `<path d="M12 46 L10 22 L22 32 L32 14 L42 32 L54 22 L52 46Z" fill="${c3}"/>
      <rect x="12" y="48" width="40" height="6" rx="2" fill="${c3}"/>
      <circle cx="10" cy="20" r="3" fill="${c3}"/><circle cx="32" cy="12" r="3" fill="${c3}"/><circle cx="54" cy="20" r="3" fill="${c3}"/>`;
  } else {
    glyph = `<g stroke="${c3}" stroke-width="2.6" fill="none">
      <ellipse cx="32" cy="32" rx="24" ry="9"/><ellipse cx="32" cy="32" rx="24" ry="9" transform="rotate(60 32 32)"/><ellipse cx="32" cy="32" rx="24" ry="9" transform="rotate(120 32 32)"/></g>
      <circle cx="32" cy="32" r="5" fill="${c3}"/>`;
  }
  return `<svg class="emblem" width="${size}" height="${size}" viewBox="0 0 64 64" aria-hidden="true">
    <circle cx="32" cy="32" r="31" fill="${c2}"/><circle cx="32" cy="32" r="27" fill="${c1}"/>${glyph}</svg>`;
}

/* ---------- 등급 ---------- */
const GRADES = {
  L: { key: 'L', name: '레전드', rank: 4, w: 3 },
  S: { key: 'S', name: '초희귀', rank: 3, w: 9 },
  R: { key: 'R', name: '희귀',  rank: 2, w: 22 },
  C: { key: 'C', name: '일반',  rank: 1, w: 30 },
};
const BAT_STATS = ['파워', '수비', '주력'];
const PIT_STATS = ['구속', '제구', '변화'];

/* ---------- 구종 ----------
   bx: 글러브 쪽(+)으로 휘는 정도, by: 위(+)/아래(-)로 움직이는 정도 (스트라이크존 절반 폭 = 1) */
const PITCH_TYPES = {
  FF: { name: '포심',   spd: 1.00, bx: 0.00,  by: 0.16,  col: '#ff5d5d', fast: 1 },
  FT: { name: '투심',   spd: 0.97, bx: -0.26, by: -0.08, col: '#ff8f45', fast: 1 },
  FC: { name: '커터',   spd: 0.95, bx: 0.24,  by: -0.04, col: '#ffbe0b', fast: 1 },
  SI: { name: '싱커',   spd: 0.95, bx: -0.30, by: -0.32, col: '#f4a261', fast: 1 },
  SL: { name: '슬라이더', spd: 0.90, bx: 0.48,  by: -0.20, col: '#4dabf7' },
  SW: { name: '스위퍼',  spd: 0.86, bx: 0.74,  by: -0.08, col: '#3bc9db' },
  CU: { name: '커브',   spd: 0.80, bx: 0.20,  by: -0.74, col: '#9775fa' },
  SV: { name: '슬러브',  spd: 0.83, bx: 0.44,  by: -0.48, col: '#748ffc' },
  CH: { name: '체인지업', spd: 0.86, bx: -0.24, by: -0.42, col: '#51cf66' },
  FK: { name: '포크',   spd: 0.88, bx: 0.00,  by: -0.72, col: '#20c997' },
  SP: { name: '스플리터', spd: 0.91, bx: -0.06, by: -0.54, col: '#38d9a9' },
  KN: { name: '너클볼',  spd: 0.72, bx: 0.00,  by: -0.30, col: '#e599f7', wob: 1 },
};

/* ---------- 선수 카드 ----------
   타자 s = [파워, 수비, 주력], 투수 s = [구속, 제구, 변화]
   look = { skin, hair, hc(머리색), eyes, brow, mouth, extra } — 없으면 id로 자동 생성 */
const BATTERS = [
  // 레전드
  { id: 'b01', name: '박상희', g: 'L', hand: 'R', no: 10, s: [97, 84, 80], look: { skin: 1, hair: 1, hc: 0, eyes: 1, brow: 1, mouth: 1, extra: 1 } },
  { id: 'b02', name: '김서진', g: 'L', hand: 'L', no: 7,  s: [88, 93, 95], look: { skin: 0, hair: 2, hc: 2, eyes: 4, brow: 0, mouth: 0, extra: 0 } },
  { id: 'b03', name: '배준서', g: 'L', hand: 'R', no: 52, s: [93, 90, 78], look: { skin: 2, hair: 0, hc: 0, eyes: 3, brow: 1, mouth: 2, extra: 3 } },
  { id: 'b19', name: '국태윤', g: 'L', hand: 'L', no: 5,  s: [92, 91, 88], look: { skin: 0, hair: 4, hc: 4, eyes: 0, brow: 1, mouth: 1, extra: 0 } },
  // 초희귀
  { id: 'b04', name: '장건수', g: 'S', hand: 'R', no: 25, s: [90, 70, 62], look: { skin: 2, hair: 5, hc: 0, eyes: 1, brow: 2, mouth: 4, extra: 1 } },
  { id: 'b05', name: '박수지', g: 'S', hand: 'L', no: 3,  s: [74, 88, 91], look: { skin: 0, hair: 3, hc: 1, eyes: 4, brow: 0, mouth: 1, extra: 0 } },
  { id: 'b06', name: '임준서', g: 'S', hand: 'R', no: 16, s: [82, 81, 76], look: { skin: 1, hair: 2, hc: 0, eyes: 0, brow: 0, mouth: 0, extra: 2 } },
  { id: 'b07', name: '나이준', g: 'S', hand: 'L', no: 1,  s: [78, 76, 89], look: { skin: 1, hair: 1, hc: 3, eyes: 3, brow: 1, mouth: 2, extra: 0 } },
  { id: 'b20', name: '도재윤', g: 'S', hand: 'R', no: 23, s: [85, 79, 73], look: { skin: 3, hair: 0, hc: 0, eyes: 3, brow: 2, mouth: 2, extra: 4 } },
  // 희귀
  { id: 'b08', name: '최도윤', g: 'R', hand: 'R', no: 44, s: [79, 62, 58] },
  { id: 'b09', name: '한지호', g: 'R', hand: 'R', no: 6,  s: [61, 80, 74] },
  { id: 'b10', name: '오민재', g: 'R', hand: 'L', no: 13, s: [70, 68, 70] },
  { id: 'b11', name: '서하람', g: 'R', hand: 'R', no: 9,  s: [58, 72, 84] },
  { id: 'b12', name: '윤태경', g: 'R', hand: 'R', no: 33, s: [74, 73, 55] },
  { id: 'b21', name: '구민성', g: 'R', hand: 'L', no: 17, s: [66, 75, 68] },
  // 일반
  { id: 'b13', name: '강우진', g: 'C', hand: 'R', no: 50, s: [66, 50, 48] },
  { id: 'b14', name: '문시우', g: 'C', hand: 'L', no: 4,  s: [45, 66, 62] },
  { id: 'b15', name: '정다온', g: 'C', hand: 'R', no: 8,  s: [52, 55, 68] },
  { id: 'b16', name: '홍예준', g: 'C', hand: 'R', no: 27, s: [58, 58, 50] },
  { id: 'b17', name: '신유찬', g: 'C', hand: 'L', no: 2,  s: [48, 52, 71] },
  { id: 'b18', name: '권하준', g: 'C', hand: 'R', no: 36, s: [55, 60, 54] },
  { id: 'b22', name: '변지후', g: 'C', hand: 'R', no: 24, s: [60, 52, 56] },
];
const PITCHERS = [
  // 레전드
  { id: 'p01', name: '류하늘', g: 'L', hand: 'R', no: 11, s: [97, 86, 88], pitches: ['FF', 'SL', 'FK', 'CU'], look: { skin: 1, hair: 4, hc: 0, eyes: 3, brow: 1, mouth: 2, extra: 0 } },
  { id: 'p02', name: '차민혁', g: 'L', hand: 'L', no: 21, s: [88, 95, 90], pitches: ['FF', 'CH', 'FC', 'CU'], look: { skin: 0, hair: 0, hc: 1, eyes: 0, brow: 0, mouth: 0, extra: 2 } },
  { id: 'p03', name: '서도현', g: 'L', hand: 'R', no: 99, s: [92, 84, 96], pitches: ['FT', 'SW', 'SP', 'CH'], look: { skin: 2, hair: 1, hc: 6, eyes: 1, brow: 2, mouth: 4, extra: 0 } },
  { id: 'p19', name: '마선우', g: 'L', hand: 'L', no: 34, s: [94, 89, 88], pitches: ['FF', 'SV', 'FK', 'CH'], look: { skin: 1, hair: 2, hc: 5, eyes: 1, brow: 0, mouth: 0, extra: 0 } },
  // 초희귀
  { id: 'p04', name: '고은찬', g: 'S', hand: 'R', no: 19, s: [91, 72, 78], pitches: ['FF', 'SL', 'SP'] },
  { id: 'p05', name: '남궁빈', g: 'S', hand: 'L', no: 29, s: [80, 86, 82], pitches: ['FF', 'CU', 'CH', 'SI'] },
  { id: 'p06', name: '백시온', g: 'S', hand: 'R', no: 47, s: [76, 82, 90], pitches: ['SI', 'SL', 'CH'] },
  { id: 'p07', name: '진서우', g: 'S', hand: 'R', no: 18, s: [85, 80, 76], pitches: ['FF', 'FC', 'CU'] },
  { id: 'p20', name: '여준혁', g: 'S', hand: 'R', no: 45, s: [88, 76, 80], pitches: ['FF', 'SW', 'FK'], look: { skin: 2, hair: 5, hc: 0, eyes: 2, brow: 1, mouth: 3, extra: 0 } },
  // 희귀
  { id: 'p08', name: '유건우', g: 'R', hand: 'R', no: 41, s: [84, 62, 66], pitches: ['FF', 'SL', 'FK'] },
  { id: 'p09', name: '표지안', g: 'R', hand: 'L', no: 15, s: [70, 78, 72], pitches: ['FF', 'SV', 'CH'] },
  { id: 'p10', name: '엄태오', g: 'R', hand: 'R', no: 31, s: [74, 70, 78], pitches: ['FT', 'CU', 'SP'] },
  { id: 'p11', name: '길서준', g: 'R', hand: 'R', no: 49, s: [66, 74, 80], pitches: ['FF', 'KN', 'CU'] },
  { id: 'p12', name: '방은호', g: 'R', hand: 'L', no: 28, s: [78, 66, 68], pitches: ['FF', 'FC', 'SL'] },
  { id: 'p21', name: '석민준', g: 'R', hand: 'R', no: 20, s: [72, 76, 70], pitches: ['FT', 'SL', 'CH'] },
  // 일반
  { id: 'p13', name: '편도진', g: 'C', hand: 'R', no: 54, s: [72, 52, 50], pitches: ['FF', 'SL'] },
  { id: 'p14', name: '양로운', g: 'C', hand: 'R', no: 39, s: [60, 64, 56], pitches: ['FF', 'CU', 'CH'] },
  { id: 'p15', name: '주이든', g: 'C', hand: 'L', no: 57, s: [64, 58, 60], pitches: ['FF', 'SL', 'CH'] },
  { id: 'p16', name: '탁승우', g: 'C', hand: 'R', no: 43, s: [68, 50, 58], pitches: ['FT', 'FK'] },
  { id: 'p17', name: '설하진', g: 'C', hand: 'R', no: 61, s: [56, 66, 62], pitches: ['SI', 'CU'] },
  { id: 'p18', name: '봉현서', g: 'C', hand: 'L', no: 65, s: [62, 56, 54], pitches: ['FF', 'CU'] },
  { id: 'p22', name: '천유빈', g: 'C', hand: 'L', no: 59, s: [58, 62, 64], pitches: ['FF', 'SV'] },
];
BATTERS.forEach((p) => { p.kind = 'bat'; });
PITCHERS.forEach((p) => { p.kind = 'pit'; });
const ALL_CARDS = [...BATTERS, ...PITCHERS];
const cardById = (id) => ALL_CARDS.find((c) => c.id === id);

// id로 외모를 자동 생성 (카드마다 다르게, 매번 같게)
function lookOf(p) {
  if (p.look) return p.look;
  const r = seeded(hashStr('look:' + (p.id || p.name)));
  const hcPool = [0, 0, 0, 1, 1, 2, 3, 4, 5];
  return {
    skin: Math.floor(r() * 4), hair: Math.floor(r() * 6), hc: hcPool[Math.floor(r() * hcPool.length)],
    eyes: Math.floor(r() * 5), brow: Math.floor(r() * 3), mouth: Math.floor(r() * 5),
    extra: r() < 0.45 ? 1 + Math.floor(r() * 4) : 0,
  };
}

/* ---------- 핫존 · 콜드존 ----------
   스트라이크존을 3×3 아홉 칸으로 나눈다 (포수 쪽에서 본 모습: 0 = 왼쪽 위, 2 = 오른쪽 위, 8 = 오른쪽 아래).
   타자마다 잘 치는 칸(핫존 1)과 못 치는 칸(콜드존 -1)이 정해져 있다. 선수 id로 만들어 언제나 같다.
   좋아하는 자리 하나를 중심으로 핫존이 모이고, 거기서 먼 칸이 콜드존이 된다. 등급이 높을수록 핫존이 많고 콜드존이 적다 */
const ZONE_PLAN = { 4: [4, 1], 3: [3, 2], 2: [2, 2], 1: [2, 3] };   // 등급 → [핫존 칸 수, 콜드존 칸 수]
const zoneCache = new Map();
function zonesOf(p) {
  const key = p.id || p.name;
  if (zoneCache.has(key)) return zoneCache.get(key);
  const avg = (p.s[0] + p.s[1] + p.s[2]) / 3;
  const tier = p.g ? GRADES[p.g].rank : avg >= 78 ? 4 : avg >= 66 ? 3 : avg >= 55 ? 2 : 1;
  const [nHot, nCold] = ZONE_PLAN[tier], r = seeded(hashStr('zone:' + key));
  const core = Math.floor(r() * 9), dist = (i) => Math.hypot(i % 3 - core % 3, Math.floor(i / 3) - Math.floor(core / 3));
  const near = [...Array(9).keys()].map((i) => [i, i === core ? -9 : dist(i) + r() * 0.9]).sort((a, b) => a[1] - b[1]).map((x) => x[0]);
  const z = Array(9).fill(0);
  near.slice(0, nHot).forEach((i) => { z[i] = 1; });
  near.slice(nHot).map((i) => [i, -dist(i) + r() * 0.9]).sort((a, b) => a[1] - b[1]).slice(0, nCold).forEach((x) => { z[x[0]] = -1; });
  zoneCache.set(key, z);
  return z;
}
// 공이 지나간 자리(zx, zy: 존 가장자리가 ±1)가 몇 번째 칸인지. 존 밖이면 -1
function zoneCell(zx, zy) {
  if (Math.abs(zx) > 1.03 || Math.abs(zy) > 1.03) return -1;
  return clamp(Math.floor((1 - zy) * 1.5), 0, 2) * 3 + clamp(Math.floor((zx + 1) * 1.5), 0, 2);
}

/* ---------- 상대 팀 명단 (카드와 겹치지 않는 가상 선수) ---------- */
const SURNAMES = ['김', '이', '박', '최', '정', '강', '조', '윤', '장', '임', '한', '오', '서', '신', '권', '황', '안', '송', '전', '홍', '고', '손', '배', '백', '허'];
const GIVEN = ['민규', '서율', '도하', '예성', '시온', '하민', '주안', '지율', '지헌', '준영', '건호', '현수', '우석', '선호', '유성', '연준', '은성', '정민', '민호', '현민',
  '시후', '이안', '승민', '지완', '승호', '유건', '준희', '수현', '태민', '재하', '한울', '지운', '윤호', '시원', '동하', '재민', '민석', '지석', '태현', '성준'];
const POSITIONS = ['유격수', '중견수', '포수', '2루수', '3루수', '우익수', '좌익수', '1루수', '지명타자'];
const POS_SHORT = { 유격수: 'SS', 중견수: 'CF', 포수: 'C', '2루수': '2B', '3루수': '3B', 우익수: 'RF', 좌익수: 'LF', '1루수': '1B', 지명타자: 'DH' };

function cpuRoster(teamId) {
  const team = teamById(teamId);
  const r = seeded(hashStr('roster:' + teamId));
  const used = new Set(ALL_CARDS.map((c) => c.name).concat(['최정민', '황정민']));   // 카드 선수와 겹치는 이름, 널리 알려진 실제 인물과 같은 이름은 쓰지 않는다
  const name = () => {
    for (let i = 0; i < 50; i++) {
      const n = SURNAMES[Math.floor(r() * SURNAMES.length)] + GIVEN[Math.floor(r() * GIVEN.length)];
      if (!used.has(n) && n[0] !== n[1]) { used.add(n); return n; }   // "이이안" "한한울" 처럼 성과 이름 첫 글자가 같은 이름은 부르기 어려워서 뺀다
    }
    return '선수' + Math.floor(r() * 99);
  };
  const st = (bias) => Math.round(clamp(team.str + bias + (r() - 0.5) * 26, 36, 93));
  const nums = new Set();
  const no = () => { let n; do { n = 1 + Math.floor(r() * 68); } while (nums.has(n)); nums.add(n); return n; };
  // 타순별 성향: 1~2번 발 빠른 타자, 3~5번 장타자
  const shape = [[-8, 4, 14], [-4, 6, 8], [10, 0, 0], [16, -4, -8], [10, -2, -4], [2, 2, 0], [-2, 4, 2], [-6, 8, -2], [-8, 6, 6]];
  const batters = shape.map((sh, i) => {
    const nm = name();
    return { id: teamId + '-b' + i, name: nm, no: no(), hand: r() < 0.3 ? 'L' : 'R', kind: 'bat', s: [st(sh[0]), st(sh[1]), st(sh[2])] };
  });
  const fastPool = ['FF', 'FT'], brkPool = ['SL', 'CU', 'CH', 'FK', 'FC', 'SP', 'SI', 'SV'];
  const pitches = [fastPool[Math.floor(r() * 2)]];
  while (pitches.length < 3 + (r() < 0.4 ? 1 : 0)) {
    const b = brkPool[Math.floor(r() * brkPool.length)];
    if (!pitches.includes(b)) pitches.push(b);
  }
  const pitcher = { id: teamId + '-p0', name: name(), no: no(), hand: r() < 0.3 ? 'L' : 'R', kind: 'pit', s: [st(6), st(4), st(4)], pitches };
  // 후보 선수: 타자 3명(한 방이 있는 타자 · 발 빠른 타자 · 고른 타자)과 투수 3명. 선발보다 조금 약하다.
  // 앞에서 만든 선수들이 달라지지 않게 맨 뒤에 만든다 (같은 씨앗이면 앞의 난수열은 그대로다)
  const bench = [[8, -8, -6], [-10, 2, 12], [-2, 2, 0]].map((sh, i) => (
    { id: teamId + '-s' + i, name: name(), no: no(), hand: r() < 0.3 ? 'L' : 'R', kind: 'bat', s: [st(sh[0] - 4), st(sh[1] - 4), st(sh[2] - 4)] }));
  const pen = [0, 1, 2].map((i) => {
    const ps = [fastPool[Math.floor(r() * 2)]];
    while (ps.length < 2 + (r() < 0.5 ? 1 : 0)) { const b = brkPool[Math.floor(r() * brkPool.length)]; if (!ps.includes(b)) ps.push(b); }
    return { id: teamId + '-r' + i, name: name(), no: no(), hand: r() < 0.3 ? 'L' : 'R', kind: 'pit', s: [st(4), st(-2), st(0)], pitches: ps };
  });
  // 마무리 투수: 후보 투수 가운데 능력치 합이 가장 높은 투수 (나머지 둘은 중간계투)
  const total = (x) => x.s[0] + x.s[1] + x.s[2];
  const closer = pen.slice().sort((a, b) => total(b) - total(a))[0].id;
  return { batters, pitcher, bench, pen, closer };
}

/* ---------- 선수팩 ---------- */
function weightedDraw(pool, n) {
  const bag = pool.slice(), out = [];
  while (out.length < n && bag.length) {
    const total = bag.reduce((a, c) => a + GRADES[c.g].w, 0);
    let x = Math.random() * total, k = 0;
    for (; k < bag.length; k++) { x -= GRADES[bag[k].g].w; if (x <= 0) break; }
    out.push(bag.splice(Math.min(k, bag.length - 1), 1)[0]);
  }
  return out;
}
// 후보 선수 선물: 아직 없는 카드 가운데 타자 nBat 명과 투수 nPit 명 (일반·희귀 등급부터). owned: { 카드id: … }
function drawBenchGift(owned, nBat, nPit) {
  const take = (pool, n) => {
    const free = pool.filter((c) => !owned[c.id]), out = [];
    for (const gk of ['C', 'R', 'S', 'L']) {
      const bag = free.filter((c) => c.g === gk);
      while (out.length < n && bag.length) out.push(bag.splice(Math.floor(Math.random() * bag.length), 1)[0]);
    }
    return out;
  };
  return [...take(BATTERS, nBat), ...take(PITCHERS, nPit)].map((c) => c.id);
}
// 첫 선수팩: 타자 9명 + 투수 1명, 초희귀 이상 타자 1명 보장
function drawStarterPack() {
  let bats = weightedDraw(BATTERS, 9);
  if (!bats.some((b) => GRADES[b.g].rank >= 3)) {
    const top = BATTERS.filter((b) => b.g === 'S' && !bats.includes(b));
    const weakest = bats.slice().sort((a, b) => GRADES[a.g].rank - GRADES[b.g].rank)[0];
    bats[bats.indexOf(weakest)] = pick(top);
  }
  const pit = weightedDraw(PITCHERS, 1)[0];
  const all = [...bats, pit];
  all.sort((a, b) => GRADES[a.g].rank - GRADES[b.g].rank || (a.kind === 'pit') - (b.kind === 'pit'));
  return all.map((c) => c.id);
}

/* ---------- 상점 선수팩 ----------
   odds: 카드 한 장이 각 등급으로 나올 확률(%). min: 이 등급 이상이 한 장은 꼭 나온다. 이미 가진 선수가 나오면 DUP_COINS만큼 코인으로 돌려준다 */
const DUP_COINS = { L: 400, S: 150, R: 60, C: 30 };
const SHOP_PACKS = [
  { key: 'basic',   name: '일반 선수팩',  en: 'BASIC PACK',   n: 3, price: 300,  odds: { L: 2,  S: 10, R: 33, C: 55 }, min: null, c1: '#7c8db5', c2: '#27304f', c3: '#e8eeff' },
  { key: 'premium', name: '고급 선수팩',  en: 'PREMIUM PACK', n: 5, price: 800,  odds: { L: 5,  S: 18, R: 42, C: 35 }, min: 'R',  c1: '#4d8dff', c2: '#102a6e', c3: '#d6e6ff' },
  { key: 'legend',  name: '레전드 선수팩', en: 'LEGEND PACK',  n: 5, price: 2000, odds: { L: 12, S: 30, R: 40, C: 18 }, min: 'S',  c1: '#ffc533', c2: '#8a4a00', c3: '#fff3c4' },
];
function drawShopPack(pack) {
  const out = [], keys = ['L', 'S', 'R', 'C'];
  const roll = (ok) => {
    const ks = keys.filter(ok), total = ks.reduce((a, k) => a + pack.odds[k], 0);
    let x = Math.random() * total;
    for (const k of ks) { x -= pack.odds[k]; if (x <= 0) return k; }
    return ks[ks.length - 1];
  };
  const need = pack.min ? GRADES[pack.min].rank : 0;
  for (let i = 0; i < pack.n; i++) {
    // 마지막 한 장: 아직 보장 등급이 안 나왔으면 그 등급 이상에서만 뽑는다
    const force = need && i === pack.n - 1 && !out.some((c) => GRADES[c.g].rank >= need);
    const gk = roll((k) => !force || GRADES[k].rank >= need);
    const kind = Math.random() < 0.65 ? 'bat' : 'pit';   // 타자가 조금 더 자주 나온다 (타순은 아홉 자리, 선발 투수는 한 자리)
    let pool = ALL_CARDS.filter((c) => c.g === gk && c.kind === kind && !out.includes(c));
    if (!pool.length) pool = ALL_CARDS.filter((c) => c.g === gk && !out.includes(c));
    if (!pool.length) pool = ALL_CARDS.filter((c) => !out.includes(c));
    out.push(pick(pool));
  }
  out.sort((a, b) => GRADES[a.g].rank - GRADES[b.g].rank);   // 좋은 카드가 나중에 나오게
  return out.map((c) => c.id);
}
