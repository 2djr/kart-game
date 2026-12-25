// Neon Functions에서 도는 게임 서버. 게임 규칙은 Code.gs 그대로이고, 화면은 GitHub Pages가 내려 준다.
// Neon은 서버를 여러 개 켜거나 껐다 켤 수 있어서 방 상태와 기록을 메모리가 아니라 Neon의 Postgres에 둔다.
const vm = require('vm'), zlib = require('zlib'), { Pool } = require('pg'), open = require('./open');
const PAGE = 'https://2djr.github.io/kart-game/';
const API = ['submitScore', 'getScores', 'poll', 'adminState', 'watchState', 'adminStart', 'adminLobby', 'adminSet', 'adminClear', 'practiceStart'];
const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
pool.on('error', () => {});
let ready;
const init = () => ready || (ready = pool.query(
  'CREATE TABLE IF NOT EXISTS kart_kv (k text PRIMARY KEY, v text NOT NULL, exp bigint NOT NULL);' +
  'ALTER TABLE kart_kv ADD COLUMN IF NOT EXISTS seq bigint NOT NULL DEFAULT 0;' +
  'CREATE SEQUENCE IF NOT EXISTS kart_seq; CREATE INDEX IF NOT EXISTS kart_kv_seq ON kart_kv (seq);' +
  'CREATE TABLE IF NOT EXISTS kart_scores (id serial PRIMARY KEY, r jsonb NOT NULL)').catch(e => { ready = null; throw e; }));

// 저장소에서 읽는 양(Neon 전송량에 들어감)을 줄이려고, 이 서버가 본 상태를 mem에 들고 있다가 그 뒤 바뀐 줄(seq가 더 큰 줄)만 읽는다.
// 쓸 때마다 seq가 커지고 요청은 잠금으로 한 줄로 서므로, 서버가 여러 개여도 seq 순서가 곧 바뀐 순서다. 지운 것은 exp 0인 줄로 남겨 다른 서버가 알게 한다.
let mem = null, last = 0, synced = 0;
const KEEP = 600000;   // 기한 지난 줄을 저장소에 남겨 두는 시간. 이보다 오래 쉰 서버는 처음부터 다시 읽는다

// --- Code.gs가 쓰는 구글 서비스 흉내. cur는 지금 처리 중인 요청 ---
let cur;
const FOREVER = 9e15, alive = k => { const e = mem.get(k); return !!e && e.exp > cur.now; };
const put = (k, v, exp) => { mem.set(k, { v: String(v), exp }); cur.dirty.add(k); };
const del = k => { if (mem.has(k)) put(k, '', 0); };
const cache = {
  get: k => alive(k) ? mem.get(k).v : null,
  put: (k, v, ttl) => put(k, v, cur.now + (ttl || 600) * 1000),
  remove: del, removeAll: ks => ks.forEach(del),
  getAll: ks => Object.fromEntries(ks.filter(alive).map(k => [k, mem.get(k).v])),
};
const sheet = { appendRow: r => { cur.rows.push(r); cur.added.push(r); }, getDataRange: () => ({ getValues: () => cur.rows }) };
const book = { getId: () => 'neon', getSheets: () => [sheet] };
const ctx = vm.createContext({
  CacheService: { getScriptCache: () => cache },
  PropertiesService: { getScriptProperties: () => ({ getProperty: k => cache.get('prop:' + k), setProperty: (k, v) => put('prop:' + k, v, FOREVER) }) },
  LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },   // 요청마다 저장소 잠금을 잡으므로 따로 필요 없음
  SpreadsheetApp: { create: () => book, openById: () => book },
});
vm.runInContext(require('./Code.gs'), ctx);   // build-site.js가 Code.gs를 글자 그대로 묶어 넣는다
if (process.env.ADMIN_PW) ctx.ADMIN_PW = process.env.ADMIN_PW;

// 요청 하나: 잠금 잡고 바뀐 것만 읽기 → Code.gs 함수 실행 → 바뀐 것만 쓰기. 잠금 덕에 서버가 여러 개여도 한 번에 한 요청씩 처리된다.
async function run(fn, args) {
  await init();
  const c = await pool.connect(), now = Date.now(), scores = fn === 'submitScore' || fn === 'getScores';
  try {
    const full = !mem || now - synced > KEEP / 2;
    const got = await c.query('BEGIN; SELECT pg_advisory_xact_lock(7421); SELECT k, v, exp, seq FROM kart_kv WHERE ' + (full ? 'exp > ' + now : 'seq > ' + last) +
      (scores ? '; SELECT r FROM kart_scores ORDER BY id' : ''));
    if (full) { mem = new Map(); last = 0; }
    for (const r of got[2].rows) { mem.set(r.k, { v: r.v, exp: +r.exp }); last = Math.max(last, +r.seq); }
    synced = now;
    cur = { now, dirty: new Set(), rows: scores ? got[3].rows.map(r => r.r) : [], added: [] };
    const st = cur, r = ctx[fn](...args), up = [...st.dirty];   // 여기는 기다림 없이 한 번에 끝나므로 다른 요청과 섞이지 않는다
    if (up.length) { const w = await c.query("WITH u AS (INSERT INTO kart_kv (k, v, exp, seq) SELECT k, v, exp, nextval('kart_seq') FROM unnest($1::text[], $2::text[], $3::bigint[]) AS t(k, v, exp) " +
      'ON CONFLICT (k) DO UPDATE SET v = excluded.v, exp = excluded.exp, seq = excluded.seq RETURNING seq) SELECT max(seq) AS m FROM u',
      [up, up.map(k => mem.get(k).v), up.map(k => mem.get(k).exp)]); last = Math.max(last, +w.rows[0].m); }
    if (Math.random() < 0.01) { await c.query('DELETE FROM kart_kv WHERE exp <= $1', [now - KEEP]); for (const [k, e] of mem) if (e.exp <= now - KEEP) mem.delete(k); }   // 가끔 청소
    if (st.added.length) await c.query('INSERT INTO kart_scores (r) SELECT jsonb_array_elements($1::jsonb)', [JSON.stringify(st.added)]);
    await c.query('COMMIT');
    return r;
  } catch (e) { mem = null; await c.query('ROLLBACK').catch(() => {}); throw e; } finally { c.release(); }   // 실패하면 mem을 믿을 수 없으니 다음에 처음부터 읽는다
}

module.exports = async req => {
  const u = new URL(req.url), head = { 'access-control-allow-origin': '*', 'cache-control': 'no-store' };   // 쿠키를 쓰지 않으므로 어느 주소에서 불러도 됨
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...head, 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400' } });
  if (u.pathname === '/healthz') return new Response('ok', { headers: head });
  const fn = u.pathname.startsWith('/api/') ? u.pathname.slice(5) : '';
  if (req.method !== 'POST' || !API.includes(fn)) return Response.redirect(PAGE + u.search, 302);
  let out;
  try {
    if (!open.allowed(fn, u.searchParams.get('key'), ctx.ADMIN_PW, Date.now())) throw new Error(open.text);   // 기간 밖: 저장소를 읽기 전에 거절
    const body = await req.text();
    if (body.length > 20000) throw new Error('요청이 너무 큽니다.');
    const args = JSON.parse(body || '[]');
    if (!Array.isArray(args)) throw new Error('잘못된 요청입니다.');
    const r = await run(fn, args);
    out = { ok: true, r: r === undefined ? null : r };
  } catch (e) { out = { ok: false, e: String(e && e.message || e) }; }
  const text = JSON.stringify(out); head['content-type'] = 'application/json';
  // 큰 응답(학생이 많을 때의 위치 목록)은 압축해서 보냄: Neon 무료 전송량(한 달 5GB)을 아낀다
  if (text.length < 600 || !/gzip/.test(req.headers.get('accept-encoding') || '')) return new Response(text, { headers: head });
  return new Response(zlib.gzipSync(text, { level: 1 }), { headers: { ...head, 'content-encoding': 'gzip' } });
};
module.exports.close = () => pool.end();
