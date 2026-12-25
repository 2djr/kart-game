// 번개 카트 그랑프리 - Render(Node) 서버
// 구글 앱스 스크립트용 Code.gs를 그대로 읽어 실행합니다. 게임 규칙은 Code.gs 한 곳에만 있습니다.
const http = require('http'), fs = require('fs'), path = require('path'), vm = require('vm'), zlib = require('zlib'), crypto = require('crypto');
const here = f => path.join(__dirname, f);

// --- Code.gs가 쓰는 구글 서비스 흉내 (메모리 저장) ---
const store = {}, props = {};
const alive = k => store[k] && store[k].exp > Date.now();
const cache = {
  get: k => alive(k) ? store[k].v : null,
  put: (k, v, ttl) => { store[k] = { v: String(v), exp: Date.now() + (ttl || 600) * 1000 }; },
  remove: k => { delete store[k]; },
  removeAll: ks => ks.forEach(k => delete store[k]),
  getAll: ks => Object.fromEntries(ks.filter(alive).map(k => [k, store[k].v])),
};
setInterval(() => { for (const k in store) if (!alive(k)) delete store[k]; }, 60000).unref();

// shortcut: 기록은 scores.json 파일에 저장, Render 무료 서버는 재시작하면 파일이 지워짐. 기록을 오래 남기려면 유료 디스크나 DB로 바꿀 것.
const SCORES = here('scores.json');
let rows = [['이름', '기록(ms)', '날짜', '트랙 번호', '코스 버전']];
try { rows = JSON.parse(fs.readFileSync(SCORES, 'utf8')); } catch (e) {}
const sheet = {
  appendRow: r => { rows.push(r); fs.writeFile(SCORES, JSON.stringify(rows), () => {}); },
  getDataRange: () => ({ getValues: () => rows }),
};
const book = { getId: () => 'local', getSheets: () => [sheet] };

const ctx = vm.createContext({
  CacheService: { getScriptCache: () => cache },
  PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] || null, setProperty: (k, v) => { props[k] = v; } }) },
  LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },   // Node는 한 번에 한 요청만 처리하므로 잠금이 필요 없음
  SpreadsheetApp: { create: () => book, openById: () => book },
});
vm.runInContext(fs.readFileSync(here('Code.gs'), 'utf8'), ctx);
if (process.env.ADMIN_PW) ctx.ADMIN_PW = process.env.ADMIN_PW;   // Render 환경 변수로 관리자 비밀번호 설정
else console.warn('ADMIN_PW 환경 변수가 없어 Code.gs의 기본 비밀번호를 씁니다. 꼭 설정하세요.');

// 브라우저에서 부를 수 있는 함수 (앱스 스크립트처럼 _로 끝나는 함수와 doGet은 숨김)
const API = ['submitScore', 'getScores', 'poll', 'adminState', 'watchState', 'adminStart', 'adminLobby', 'adminSet', 'adminClear', 'practiceStart'];

// 게임을 GitHub Pages와 Neon으로 옮긴 뒤(neon-url.txt에 주소가 적힌 뒤)에는 Render로 온 사람을 새 주소로 보내기만 한다
const PAGE = 'https://2djr.github.io/kart-game/';
const MOVED = !!process.env.RENDER && !!fs.readFileSync(here('neon-url.txt'), 'utf8').trim();
const SHIM = require('./shim')(''), open = require('./open');
const art = fs.readFileSync(here('apex.webp'));
const coast = fs.readFileSync(here('coast.webp'));
const page = zlib.gzipSync(fs.readFileSync(here('Index.html'), 'utf8').replace('<head>', '<head>\n' + SHIM), { level: 9 });   // 한 번만 압축해 둠
// 전송량 절약: 바뀌지 않은 파일은 다시 보내지 않음(ETag, 304). 그림은 브라우저가 일주일 보관.
const tag = b => '"' + crypto.createHash('sha1').update(b).digest('hex').slice(0, 16) + '"';
const FILES = {
  '/': { body: page, head: { 'Content-Type': 'text/html; charset=utf-8', 'Content-Encoding': 'gzip', 'Cache-Control': 'no-cache', ETag: tag(page) } },
  '/apex.webp': { body: art, head: { 'Content-Type': 'image/webp', 'Cache-Control': 'public, max-age=604800', ETag: tag(art) } },
  '/coast.webp': { body: coast, head: { 'Content-Type': 'image/webp', 'Cache-Control': 'public, max-age=604800', ETag: tag(coast) } },
};

http.createServer((req, res) => {
  const send = (code, type, body) => { res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' }); res.end(body); };
  const url = req.url.split('?')[0];
  if (MOVED && req.method === 'GET' && url === '/') { res.writeHead(302, { Location: PAGE + req.url.slice(1) }); return res.end(); }
  const f = req.method === 'GET' && FILES[url];
  if (f) {
    if (req.headers['if-none-match'] === f.head.ETag) { res.writeHead(304, f.head); return res.end(); }
    res.writeHead(200, f.head); return res.end(f.body);
  }
  // 큰 응답(학생이 많을 때의 위치 목록)은 압축해서 보냄
  const json = o => { const b = JSON.stringify(o);
    if (b.length < 600 || !/gzip/.test(req.headers['accept-encoding'] || '')) return send(200, 'application/json', b);
    res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Encoding': 'gzip', 'Cache-Control': 'no-store' }); res.end(zlib.gzipSync(b, { level: 1 })); };
  if (req.method === 'GET' && url === '/healthz') return send(200, 'text/plain', 'ok');
  const fn = url.startsWith('/api/') ? url.slice(5) : '';
  if (req.method !== 'POST' || !API.includes(fn)) return send(404, 'text/plain', 'not found');
  let body = '', big = false;
  req.on('data', c => { body += c; if (body.length > 20000) { big = true; req.destroy(); } });   // 너무 큰 요청은 끊음
  req.on('end', () => {
    if (big) return;
    try {
      const args = JSON.parse(body || '[]');
      if (!Array.isArray(args)) throw new Error('잘못된 요청입니다.');
      if (!open.allowed(fn, new URLSearchParams(req.url.split('?')[1] || '').get('key'), ctx.ADMIN_PW, Date.now())) throw new Error(open.text);
      const r = ctx[fn](...args);
      json({ ok: true, r: r === undefined ? null : r });
    } catch (e) { send(200, 'application/json', JSON.stringify({ ok: false, e: String(e && e.message || e) })); }
  });
}).listen(process.env.PORT || 3000, () => console.log('번개 카트 그랑프리 서버 시작'));
