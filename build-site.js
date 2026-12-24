// 게임을 두 곳에 나눠 올릴 파일을 _site에 만든다: 화면과 그림은 GitHub Pages, 게임 서버(server.json)는 Neon Functions가 내려받아 돌린다(neon-boot.mjs)
const fs = require('fs'), path = require('path'), crypto = require('crypto'), here = f => path.join(__dirname, f), out = here('_site');
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out);
for (const f of ['apex.webp', 'coast.webp']) fs.copyFileSync(here(f), path.join(out, f));
// neon-url.txt에 Neon 함수 주소가 적혀 있으면 그 서버에 연결한다. 비어 있으면 서버 없이 혼자 연습만 된다.
const api = fs.readFileSync(here('neon-url.txt'), 'utf8').trim().replace(/\/+$/, '');
const html = fs.readFileSync(here('Index.html'), 'utf8');
fs.writeFileSync(path.join(out, 'index.html'), api ? html.replace('<head>', '<head>\n' + require('./shim')(api)) : html);
const js = require('esbuild').buildSync({ entryPoints: [here('neon.js')], bundle: true, platform: 'node', target: 'node22', format: 'cjs',
  external: ['pg-native'], loader: { '.gs': 'text' }, write: false, logLevel: 'error' }).outputFiles[0].text;
fs.writeFileSync(path.join(out, 'server.json'), JSON.stringify({ 'server.js': js }));
// 버전: 서버 코드가 바뀌면 달라지고, 돌던 서버가 1분 안에 새 코드를 내려받는다
const VER = crypto.createHash('sha1').update(js).digest('hex').slice(0, 8);
fs.writeFileSync(path.join(out, 'ver'), VER);
// 묶은 서버가 켜지는지 본다 (저장소 없이도 되는 /healthz만)
const m = { exports: {} }; new Function('module', 'exports', 'require', js)(m, m.exports, require);
m.exports(new Request('http://x/healthz')).then(r => r.text()).then(t => { if (t !== 'ok') throw new Error('서버가 켜지지 않음'); console.log(VER, api || '(서버 주소 없음: 혼자 연습만)'); return m.exports.close(); })
  .catch(e => { console.error(e); process.exit(1); });
