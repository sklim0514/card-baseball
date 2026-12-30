// cloud.js — 아이디 로그인과 서버 저장 (Firebase를 별도 프로그램 없이 fetch로 쓴다)
'use strict';

const Cloud = (() => {
  const SESSION_KEY = 'card-baseball-league.session.v1';
  // Firebase의 이메일 로그인에 아이디를 맞추기 위한 꼬리표.
  // example.com은 아무도 가질 수 없게 예약된 주소라, 누가 이 주소로 메일을 받아 계정을 가로챌 수 없다.
  const ID_DOMAIN = 'card-baseball.example.com';
  const cfg = (typeof FIREBASE === 'object' && FIREBASE) || {};
  const AUTH = cfg.authUrl || 'https://identitytoolkit.googleapis.com/v1';
  const TOKEN = cfg.tokenUrl || 'https://securetoken.googleapis.com/v1';
  const STORE = cfg.storeUrl || 'https://firestore.googleapis.com/v1';
  const FIELDS = ['v', 'updatedAt', 'id', 'nick', 'json'];
  // 설정이 채워져 있고 Claude 밖에서 열었을 때만 켠다 (Claude 안에서는 Claude 계정 저장을 쓴다)
  const enabled = () => !!(cfg.apiKey && cfg.projectId) && !window.claude;

  class CloudError extends Error {
    constructor(code, detail) { super(code); this.name = 'CloudError'; this.code = code; this.detail = detail || ''; }
  }

  /* ----- 로그인 상태: 로그아웃하기 전까지 이 기기에 남는다 (비밀번호는 어디에도 남기지 않는다) ----- */
  let ses = null;
  try {
    const s = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
    if (s && s.uid && s.id && s.refresh) ses = s;
  } catch (e) { ses = null; }
  function keep() {
    try { if (ses) localStorage.setItem(SESSION_KEY, JSON.stringify(ses)); else localStorage.removeItem(SESSION_KEY); } catch (e) { /* 무시 */ }
  }
  const user = () => (ses ? { uid: ses.uid, id: ses.id } : null);

  async function call(url, init = {}) {
    const ctl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctl ? setTimeout(() => ctl.abort(), 15000) : 0;
    let res;
    try { res = await fetch(url, Object.assign({ cache: 'no-store' }, init, ctl ? { signal: ctl.signal } : null)); }
    catch (e) { throw new CloudError('network'); }
    finally { clearTimeout(timer); }
    let body = null;
    try { body = await res.json(); } catch (e) { body = null; }
    const err = (body && body.error) || {};
    return { ok: res.ok, status: res.status, body, msg: String(err.message || ''), state: String(err.status || '') };
  }

  /* ----- 아이디·비밀번호 ----- */
  const normId = (id) => String(id == null ? '' : id).trim().toLowerCase();
  const validId = (id) => /^[a-z0-9_]{4,16}$/.test(id);
  const AUTH_ERR = {
    EMAIL_EXISTS: 'id-taken', EMAIL_NOT_FOUND: 'bad-login', INVALID_PASSWORD: 'bad-login', INVALID_LOGIN_CREDENTIALS: 'bad-login',
    INVALID_EMAIL: 'bad-id', MISSING_EMAIL: 'bad-id', WEAK_PASSWORD: 'weak-password', MISSING_PASSWORD: 'weak-password',
    TOO_MANY_ATTEMPTS_TRY_LATER: 'too-many', USER_DISABLED: 'disabled',
    OPERATION_NOT_ALLOWED: 'not-ready', PASSWORD_LOGIN_DISABLED: 'not-ready', CONFIGURATION_NOT_FOUND: 'not-ready', ADMIN_ONLY_OPERATION: 'not-ready',
  };
  function authError(r) {
    const code = AUTH_ERR[r.msg.split(/[\s:]/)[0]];
    if (code) return new CloudError(code, r.msg);
    if (/API key/i.test(r.msg) || r.status === 403) return new CloudError('not-ready', r.msg);
    if (r.status === 429) return new CloudError('too-many', r.msg);
    return new CloudError('server', r.msg);
  }
  async function sign(path, rawId, pw) {
    const id = normId(rawId);
    if (!validId(id)) throw new CloudError('bad-id');
    const r = await call(`${AUTH}/accounts:${path}?key=${encodeURIComponent(cfg.apiKey)}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: `${id}@${ID_DOMAIN}`, password: String(pw), returnSecureToken: true }),
    });
    if (!r.ok || !r.body || !r.body.localId || !r.body.refreshToken) throw authError(r);
    ses = { uid: r.body.localId, id, refresh: r.body.refreshToken, token: r.body.idToken || '', exp: Date.now() + (Number(r.body.expiresIn) || 3600) * 1000 };
    keep();
    return user();
  }
  const signUp = (id, pw) => sign('signUp', id, pw);
  const signIn = (id, pw) => sign('signInWithPassword', id, pw);
  function signOut() { ses = null; keep(); }

  // 서버에 보일 출입증(1시간짜리). 다 되어 가면 새로 받는다
  let renewing = null;
  function token() {
    if (!ses) return Promise.reject(new CloudError('session'));
    if (ses.token && Date.now() < ses.exp - 60000) return Promise.resolve(ses.token);
    if (!renewing) {
      const mine = ses;
      renewing = (async () => {
        const r = await call(`${TOKEN}/token?key=${encodeURIComponent(cfg.apiKey)}`, {
          method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(mine.refresh),
        });
        if (r.ok && r.body && r.body.id_token) {
          mine.token = r.body.id_token; mine.refresh = r.body.refresh_token || mine.refresh;
          mine.exp = Date.now() + (Number(r.body.expires_in) || 3600) * 1000;
          if (ses === mine) keep();
          return mine.token;
        }
        // 비밀번호가 바뀌었거나 계정이 지워졌다 → 다시 로그인해야 한다
        if (r.status === 400 && /TOKEN_EXPIRED|USER_DISABLED|USER_NOT_FOUND|INVALID_REFRESH_TOKEN/.test(r.msg)) {
          if (ses === mine) { ses = null; keep(); if (api.onSessionEnd) setTimeout(api.onSessionEnd, 0); }
          throw new CloudError('session', r.msg);
        }
        throw new CloudError(/API key/i.test(r.msg) ? 'not-ready' : 'server', r.msg);
      })();
      const done = () => { renewing = null; };
      renewing.then(done, done);
    }
    return renewing;
  }

  /* ----- 저장 문서: saves/{내 고유번호} ----- */
  const docUrl = () => `${STORE}/projects/${encodeURIComponent(cfg.projectId)}/databases/(default)/documents/saves/${encodeURIComponent(ses.uid)}`;
  function docError(r) {
    if (r.status === 401 || r.state === 'UNAUTHENTICATED') return new CloudError('session', r.msg);
    if (r.status === 403) return new CloudError('denied', r.msg);
    if (r.status === 429 || r.state === 'RESOURCE_EXHAUSTED') return new CloudError('busy', r.msg);
    if (r.status >= 500) return new CloudError('server', r.msg);
    return new CloudError('rejected', r.msg);
  }
  // 출입증이 서버에서 거절되면(시계가 어긋난 경우 등) 한 번만 새로 받아 다시 해 본다
  async function withToken(fn) {
    for (let i = 0; ; i++) {
      const mine = ses, t = await token();
      const r = await fn(t);
      if (r.status === 401 && i === 0 && ses === mine) { mine.exp = 0; continue; }
      return r;
    }
  }

  // 서버에 저장된 내 게임 → { save: 게임|null, rev: 서버가 매긴 판 번호|null }
  async function load() {
    if (!ses) throw new CloudError('session');
    const r = await withToken((t) => call(docUrl(), { headers: { Authorization: 'Bearer ' + t } }));
    if (r.status === 404) {
      if (/database/i.test(r.msg) && /not exist/i.test(r.msg)) throw new CloudError('not-ready', r.msg);
      return { save: null, rev: null };
    }
    if (!r.ok || !r.body) throw docError(r);
    let save = null;
    try { save = JSON.parse(r.body.fields.json.stringValue); } catch (e) { save = null; }
    return { save: save && save.v === 1 ? save : null, rev: r.body.updateTime || null };
  }

  // 내 게임을 서버에 올린다. rev는 내가 마지막으로 본 서버 판 번호(처음이면 null).
  // 그 사이 다른 기기가 저장했으면 덮어쓰지 않고 'conflict'로 알려 준다. 성공하면 새 판 번호를 돌려준다
  async function store(save, rev, opts = {}) {
    if (!ses) throw new CloudError('session');
    const q = FIELDS.map((f) => 'updateMask.fieldPaths=' + f).join('&')
      + (rev ? '&currentDocument.updateTime=' + encodeURIComponent(rev) : '&currentDocument.exists=false');
    const body = JSON.stringify({ fields: {
      v: { integerValue: '1' }, updatedAt: { integerValue: String(Math.round(save.updatedAt) || 0) },
      id: { stringValue: ses.id }, nick: { stringValue: String(save.nick || '') }, json: { stringValue: JSON.stringify(save) },
    } });
    const r = await withToken((t) => call(docUrl() + '?' + q, {
      method: 'PATCH', headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, body, keepalive: !!opts.keepalive,
    }));
    if (r.ok && r.body && r.body.updateTime) return r.body.updateTime;
    if (r.status === 400 || r.status === 404 || r.status === 409 || r.status === 412) throw new CloudError('conflict', r.msg);
    throw docError(r);
  }

  /* ----- 선물함: gifts/all (모두에게 주는 선물), gifts/{고유번호} (한 사람에게 주는 선물) -----
     문서 하나에 선물 목록을 글(json)로 담는다. 적는 것은 관리자만, 읽는 것은 받는 사람과 관리자만 — 서버 규칙이 지킨다.
     게임은 남의 저장을 고치지 않는다: 받는 사람의 기기가 자기 선물함을 읽고, 자기 저장에 코인을 더한다 */
  const docsUrl = () => `${STORE}/projects/${encodeURIComponent(cfg.projectId)}/databases/(default)/documents`;
  const giftUrl = (who) => `${docsUrl()}/gifts/${encodeURIComponent(who)}`;
  // who 의 선물 목록 → { list: [...], rev: 서버가 매긴 판 번호 }  (문서가 아직 없으면 빈 목록)
  async function gifts(who) {
    if (!ses) throw new CloudError('session');
    const r = await withToken((t) => call(giftUrl(who), { headers: { Authorization: 'Bearer ' + t } }));
    if (r.status === 404) return { list: [], rev: null };
    if (!r.ok || !r.body) throw docError(r);
    let list = [];
    try { list = JSON.parse(r.body.fields.json.stringValue); } catch (e) { list = []; }
    return { list: Array.isArray(list) ? list : [], rev: r.body.updateTime || null };
  }
  // 관리자: who 의 선물 목록을 바꿔 적는다. rev 는 방금 읽은 판 번호 (그 사이 달라졌으면 'conflict')
  async function putGifts(who, list, rev) {
    if (!ses) throw new CloudError('session');
    const q = ['v', 'updatedAt', 'json'].map((f) => 'updateMask.fieldPaths=' + f).join('&')
      + (rev ? '&currentDocument.updateTime=' + encodeURIComponent(rev) : '&currentDocument.exists=false');
    const body = JSON.stringify({ fields: { v: { integerValue: '1' }, updatedAt: { integerValue: String(Date.now()) }, json: { stringValue: JSON.stringify(list) } } });
    const r = await withToken((t) => call(giftUrl(who) + '?' + q, { method: 'PATCH', headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, body }));
    if (r.ok && r.body && r.body.updateTime) return r.body.updateTime;
    if (r.status === 400 || r.status === 404 || r.status === 409 || r.status === 412) throw new CloudError('conflict', r.msg);
    throw docError(r);
  }
  // 관리자: 저장 문서를 찾는다 (읽기만 한다). 서버 규칙이 관리자에게만 허락한다
  async function query(structuredQuery) {
    if (!ses) throw new CloudError('session');
    const r = await withToken((t) => call(docsUrl() + ':runQuery', {
      method: 'POST', headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, body: JSON.stringify({ structuredQuery }),
    }));
    if (!r.ok || !Array.isArray(r.body)) throw docError(r);
    return r.body.filter((x) => x && x.document).map((x) => x.document);
  }
  const str = (f) => (f && typeof f.stringValue === 'string' ? f.stringValue : '');
  const brief = (d) => ({ uid: String(d.name || '').split('/').pop(), id: str(d.fields && d.fields.id), nick: str(d.fields && d.fields.nick), updatedAt: Number(d.fields && d.fields.updatedAt && d.fields.updatedAt.integerValue) || 0 });
  // 아이디로 한 사람 → { uid, id, nick, updatedAt, save } | null
  async function findSave(rawId) {
    const id = normId(rawId);
    if (!validId(id)) throw new CloudError('bad-id');
    const docs = await query({ from: [{ collectionId: 'saves' }], where: { fieldFilter: { field: { fieldPath: 'id' }, op: 'EQUAL', value: { stringValue: id } } }, limit: 1 });
    if (!docs.length) return null;
    let save = null;
    try { save = JSON.parse(docs[0].fields.json.stringValue); } catch (e) { save = null; }
    return Object.assign(brief(docs[0]), { save });
  }
  // 최근에 저장한 사람들 (아이디·닉네임·마지막 저장 시각만 받아 온다)
  async function listSaves(n) {
    const docs = await query({
      from: [{ collectionId: 'saves' }], select: { fields: [{ fieldPath: 'id' }, { fieldPath: 'nick' }, { fieldPath: 'updatedAt' }] },
      orderBy: [{ field: { fieldPath: 'updatedAt' }, direction: 'DESCENDING' }], limit: n,
    });
    return docs.map(brief);
  }

  const api = { enabled, user, normId, validId, signUp, signIn, signOut, load, store, gifts, putGifts, findSave, listSaves, onSessionEnd: null };
  return api;
})();
