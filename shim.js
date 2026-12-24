// Index.html에 끼워 넣는 google.script.run 흉내. base는 게임 서버 주소('' 이면 같은 서버)
// 요청에 Content-Type을 따로 달지 않는다: 다른 주소의 서버로 보낼 때 브라우저가 확인 요청을 한 번 더 보내지 않게
const open = require('./open');
module.exports = base => `<script>
(function () {
  // 여는 기간(open.js) 밖이면 안내만 보여 주고 게임과 서버 연결을 켜지 않는다. 관리자와 시험용 주소는 통과
  var q = new URLSearchParams(location.search), key = q.get('test') || '', now = Date.now();
  if (!(now >= ${open.from} && now < ${open.to}) && !q.get('admin') && !key) {
    var d = document.createElement('div'); d.textContent = ${JSON.stringify(open.text)};
    d.style.cssText = 'position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;background:#051844;color:#fff;font:700 32px sans-serif;text-align:center';
    document.documentElement.appendChild(d); window.stop(); return;
  }
  function mk(ok, fail) { return new Proxy({}, { get: function (_, n) {
    if (n === 'withSuccessHandler') return function (f) { return mk(f, fail); };
    if (n === 'withFailureHandler') return function (f) { return mk(ok, f); };
    return function () {
      var body = JSON.stringify([].slice.call(arguments));
      // 서버가 잠깐 바쁘다고 하면(429, 503) 조금 뒤 두 번까지 다시 보낸다
      (function go(left) { return fetch(${JSON.stringify(base)} + '/api/' + n + (key ? '?key=' + encodeURIComponent(key) : ''), { method: 'POST', body: body }).then(function (r) {
        if ((r.status === 429 || r.status === 503) && left) return new Promise(function (ok) { setTimeout(ok, 600); }).then(function () { return go(left - 1); });
        return r.json(); }); })(2)
        .then(function (j) { if (j.ok) { if (ok) ok(j.r); } else if (fail) fail(new Error(j.e)); }, function (e) { if (fail) fail(e); });
    };
  } }); }
  window.google = { script: { run: mk(), url: { getLocation: function (cb) {
    var q = {}; new URLSearchParams(location.search).forEach(function (v, k) { q[k] = v; }); cb({ parameter: q });
  } } } };
})();
</script>`;
