// Neon Functions에 한 번만 올리는 파일. 게임 서버 코드는 GitHub Pages의 server.json에서 내려받아 돌린다(build-site.js가 만든다).
// 그래서 GitHub main에 올리기만 하면 1분쯤 뒤 새 서버 코드로 바뀌고, Neon에 다시 올릴 필요가 없다. 방 상태는 Postgres에 있어 바뀌어도 이어진다.
import { createRequire } from 'module';
const PAGE = 'https://2djr.github.io/kart-game/', require = createRequire(import.meta.url);
let ver = '', handler = null, checked = 0, loading = null;
async function load() {
  const v = (await (await fetch(PAGE + 'ver?' + Date.now())).text()).trim();
  if (!/^[0-9a-f]{8}$/.test(v) || v === ver) return;
  const files = await (await fetch(PAGE + 'server.json?' + v)).json(), m = { exports: {} };
  new Function('module', 'exports', 'require', files['server.js'])(m, m.exports, require);
  if (handler && handler.close) handler.close().catch(() => {});
  handler = m.exports; ver = v;
}
export default {
  async fetch(req) {
    if (!handler || Date.now() - checked > 60000) {   // 1분에 한 번 새 버전이 있는지 본다
      checked = Date.now(); loading = loading || load().catch(e => console.error(e)).finally(() => { loading = null; });
      if (!handler) await loading;
    }
    return handler ? handler(req) : new Response('server not ready', { status: 503, headers: { 'access-control-allow-origin': '*' } });
  },
};
