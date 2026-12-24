// Index.html에 끼워 넣는 google.script.run 흉내. base는 게임 서버 주소('' 이면 같은 서버)
// 요청에 Content-Type을 따로 달지 않는다: 다른 주소의 서버로 보낼 때 브라우저가 확인 요청을 한 번 더 보내지 않게
module.exports = base => `<script>
(function () {
  function mk(ok, fail) { return new Proxy({}, { get: function (_, n) {
    if (n === 'withSuccessHandler') return function (f) { return mk(f, fail); };
    if (n === 'withFailureHandler') return function (f) { return mk(ok, f); };
    return function () {
      fetch(${JSON.stringify(base)} + '/api/' + n, { method: 'POST', body: JSON.stringify([].slice.call(arguments)) })
        .then(function (r) { return r.json(); })
        .then(function (j) { if (j.ok) { if (ok) ok(j.r); } else if (fail) fail(new Error(j.e)); }, function (e) { if (fail) fail(e); });
    };
  } }); }
  window.google = { script: { run: mk(), url: { getLocation: function (cb) {
    var q = {}; new URLSearchParams(location.search).forEach(function (v, k) { q[k] = v; }); cb({ parameter: q });
  } } } };
})();
</script>`;
