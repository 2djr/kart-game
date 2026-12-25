// 번개 카트 그랑프리 - 구글 앱스 스크립트 서버 코드
// 게임 화면(Index.html)을 보여 주고, 완주 기록을 구글 시트에 저장합니다.

// ★ 관리자 페이지 비밀번호입니다. 꼭 다른 값으로 바꿔 주세요.
var ADMIN_PW = '1234';

// 트랙 수입니다. Index.html의 트랙 목록(TRACKS) 개수와 같아야 합니다.
var TRACK_COUNT = 6;

function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('번개 카트 그랑프리')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no');
}

// 기록용 시트를 처음 한 번만 자동으로 만들고, 그 뒤로는 같은 시트를 씁니다.
function getSheet_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('SHEET_ID');
  if (id) return SpreadsheetApp.openById(id).getSheets()[0];
  var ss = SpreadsheetApp.create('번개 카트 그랑프리 기록');
  props.setProperty('SHEET_ID', ss.getId());
  var sheet = ss.getSheets()[0];
  sheet.appendRow(['이름', '기록(ms)', '날짜', '트랙 번호', '코스 버전']);
  return sheet;
}

function submitScore(name, ms, track) {
  track = Math.round(num_(track, 0, 9));
  // 학생이 보낸 값은 믿지 않고 검사합니다. (=, + 등으로 시작하면 시트 수식이 되므로 제거)
  name = String(name || '').replace(/^[=+\-@\s]+/, '').slice(0, 12) || '이름없음';
  ms = Math.round(Number(ms));
  if (!(ms >= 20000 && ms <= 3600000)) throw new Error('잘못된 기록입니다.');
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    getSheet_().appendRow([name, ms, new Date(), track, 2]);
  } finally {
    lock.releaseLock();
  }
  return getScores(track);
}

// 이전 경로의 기록은 보존하고 새 코스 순위와 분리합니다.
function getScores(track) {
  track = Math.round(num_(track, 0, 9));
  var rows = getSheet_().getDataRange().getValues().slice(1)
    .filter(function (r) { return Number(r[3]) === track && Number(r[4]) === 2; });
  rows.sort(function (a, b) { return a[1] - b[1]; });
  return rows.slice(0, 10).map(function (r) { return { name: String(r[0]), ms: Number(r[1]) }; });
}

// ---------- 대기실 / 동시 출발 / 관전 ----------
// 방 상태와 학생 위치는 빠른 임시 저장소(CacheService)에 둡니다.

function getRoom_() {
  var cache = CacheService.getScriptCache(), c = cache.get('room');
  var p = c || PropertiesService.getScriptProperties().getProperty('ROOM');
  var room = p ? JSON.parse(p) : { phase: 'lobby', round: 0, startAt: 0 };
  room.ep = room.ep || 0; room.grid = room.grid || []; room.track = room.track || 0; room.team = !!room.team; room.rand = room.rand !== false;   // 예전 버전에서 저장된 값 보정 (랜덤 트랙이 기본)
  if (c) return room;
  cache.put('room', JSON.stringify(room), 21600);
  return room;
}

function setRoom_(room) {
  var s = JSON.stringify(room);
  PropertiesService.getScriptProperties().setProperty('ROOM', s);
  CacheService.getScriptCache().put('room', s, 21600);
  return room;
}

// ---------- 연습방: 학생 몇 명이 방 번호(숫자 4자리)로 모여 선생님 없이 연습 경기를 합니다 ----------
function prCode_(v) { v = String(v || ''); return /^[0-9]{4}$/.test(v) ? v : ''; }

function getPractice_(code) {
  var c = CacheService.getScriptCache().get('room_' + code);
  return c ? JSON.parse(c) : { phase: 'lobby', round: 0, startAt: 0, grid: [], track: 0, team: false, pr: code };
}

// 연습방 학생 아무나 부를 수 있습니다: 그 방에 있는 학생들만 랜덤 트랙에서 동시에 출발합니다.
function practiceStart(id, code, team, track) {
  id = String(id); code = prCode_(code);
  if (!/^[a-z0-9]{8,16}$/.test(id) || !code) throw new Error('잘못된 접속입니다.');
  var cache = CacheService.getScriptCache();
  var members = players_(JSON.parse(cache.get('ids') || '[]')).players.filter(function (p) { return p.pr === code; });
  var grid = members.map(function (p) { return p.id; });
  if (grid.indexOf(id) < 0) throw new Error('연습방에 들어가 있지 않습니다.');
  for (var i = grid.length - 1; i > 0; i--) {
    var j = Math.floor(Math.random() * (i + 1)), t = grid[i]; grid[i] = grid[j]; grid[j] = t;
  }
  // 팀: 학생이 고른 팀을 그대로 쓰고, 고르지 않은 학생은 인원이 적은 팀에 넣습니다.
  var teams = {}, count = [0, 0];
  members.forEach(function (p) { if (p.tm >= 0) { teams[p.id] = p.tm; count[p.tm]++; } });
  grid.forEach(function (g) { if (teams[g] == null) { var t = count[0] <= count[1] ? 0 : 1; teams[g] = t; count[t]++; } });
  var room = getPractice_(code);
  room.teams = teams;
  room.track = Number.isInteger(track) && track >= 0 && track < TRACK_COUNT
    ? track : (room.track + 1 + Math.floor(Math.random() * (TRACK_COUNT - 1))) % TRACK_COUNT;
  room.phase = 'race'; room.round = Date.now(); room.startAt = Date.now() + 6000; room.grid = grid; room.team = !!team;
  cache.remove('traps_' + code);
  cache.put('room_' + code, JSON.stringify(room), 7200);
  return room;
}

function r2_(v) { return Math.round(v * 100) / 100; }
function num_(v, lo, hi) { v = Number(v); return isFinite(v) ? Math.max(lo, Math.min(hi, v)) : 0; }

// 학생 화면이 1.5초마다 부릅니다: 내 위치를 올리고, 방 상태와 다른 학생들 위치를 받아 갑니다.
function poll(id, d) {
  id = String(id);
  if (!/^[a-z0-9]{8,16}$/.test(id)) throw new Error('잘못된 접속입니다.');
  d = d || {};
  var cache = CacheService.getScriptCache(), room = getRoom_();
  var pr = prCode_(d.pr), trapKey = pr ? 'traps_' + pr : 'traps';   // 연습방은 젤리도 따로 둡니다
  if (d.ep != null && d.ep !== room.ep) return { kicked: true };   // 접속 초기화 이전에 들어온 학생
  var me = {
    id: id,
    name: String(d.name || '').replace(/^[=+\-@\s]+/, '').slice(0, 12) || '이름없음',
    // 위치 값은 소수 둘째 자리까지만 둡니다. 보내는 양이 줄고 화면에서는 차이가 없습니다.
    x: r2_(num_(d.x, -1000, 1000)), z: r2_(num_(d.z, -1000, 1000)), h: r2_(num_(d.h, -1e5, 1e5)), v: r2_(num_(d.v, -50, 150)),
    lap: num_(d.lap, -1, 9), idx: r2_(num_(d.idx, 0, 600)), fin: Math.round(num_(d.fin, 0, 3600000)),
    b: d.b ? 1 : 0, s: d.s ? 1 : 0, sp: d.sp ? 1 : 0,
    c: Math.round(num_(d.c, 0, 7)), ch: Math.round(num_(d.ch, 0, 4)),   // 고른 카트 색, 캐릭터
    ping: Math.round(num_(d.ping, 0, 60000)),   // 학생 화면이 잰 서버 왕복 시간(ms)
    pr: pr,            // 들어가 있는 연습방 번호
    tm: d.tm === 0 || d.tm === 1 ? d.tm : -1,   // 연습방에서 직접 고른 팀 (-1은 자동)
    t: Date.now()      // 이 위치가 올라온 시각 (다른 화면이 그 뒤 움직임을 예측하는 데 씀)
  };
  cache.put('p_' + id, JSON.stringify(me), 20);   // 20초 동안 소식이 없으면 나간 것으로 봅니다.
  var got = cache.getAll(['ids', trapKey, 'hit_' + id]);
  var ids = JSON.parse(got.ids || '[]'), traps = JSON.parse(got[trapKey] || '[]');
  if (ids.indexOf(id) < 0 && ids.length < 200) {
    // shortcut: 잠금 없이 명단을 고칩니다. 동시에 들어와 빠져도 다음 poll에서 다시 등록됩니다.
    ids.push(id); cache.put('ids', JSON.stringify(ids), 21600);
  }
  // 물풍선에 맞은 학생에게 전할 표시
  (Array.isArray(d.hits) ? d.hits.slice(0, 5) : []).forEach(function (v) {
    if (/^[a-z0-9]{8,16}$/.test(String(v))) cache.put('hit_' + v, '1', 15);
  });
  if (got['hit_' + id]) cache.remove('hit_' + id);
  // 끈끈이 젤리: 새로 놓은 것 추가, 밟은 것 삭제 (40초 지나면 자동 삭제)
  var add = Array.isArray(d.tr) ? d.tr.slice(0, 3) : [], gone = Array.isArray(d.gone) ? d.gone.slice(0, 10).map(String) : [];
  if (add.length || gone.length) {
    var now = Date.now();
    traps = traps.filter(function (t) { return t.e > now && gone.indexOf(t.id) < 0; });
    add.forEach(function (t) {
      if (/^[a-z0-9_]{1,30}$/.test(String(t.id)) && traps.length < 60)
        traps.push({ id: String(t.id), x: num_(t.x, -1000, 1000), z: num_(t.z, -1000, 1000), e: now + 40000 });
    });
    cache.put(trapKey, JSON.stringify(traps), 600);
  }
  var all = players_(ids).players, res = { now: Date.now(), room: room, players: all, total: all.length, traps: traps, hit: !!got['hit_' + id] };
  if (pr) {   // 연습방: 그 방 학생들과 그 방의 경기 상태만 돌려주고, 선생님 방 상태는 main으로 함께 알려 줍니다
    res.main = room; res.room = getPractice_(pr); res.room.ep = room.ep;
    res.players = all.filter(function (p) { return p.pr === pr; });
  }
  return res;
}

// 명단에서 아직 접속 중인 학생들의 최신 위치를 모읍니다.
function players_(ids) {
  var got = ids.length ? CacheService.getScriptCache().getAll(ids.map(function (i) { return 'p_' + i; })) : {};
  var players = [], alive = [];
  ids.forEach(function (i) { if (got['p_' + i]) { players.push(JSON.parse(got['p_' + i])); alive.push(i); } });
  return { players: players, alive: alive };
}

function checkPw_(pw) { if (String(pw) !== ADMIN_PW) throw new Error('비밀번호가 틀렸습니다.'); }

// 관리자 화면이 1초마다 부릅니다: 방 상태와 접속 중인 학생 전원의 위치.
function adminState(pw) {
  checkPw_(pw);
  return watchState();
}

// 관전 화면이 부릅니다: 비밀번호 없이 보기만 합니다 (경기 시작 같은 조작은 못 함).
function watchState() {
  var cache = CacheService.getScriptCache();
  var ids = JSON.parse(cache.get('ids') || '[]'), r = players_(ids);
  if (r.alive.length !== ids.length) cache.put('ids', JSON.stringify(r.alive), 21600);
  return { now: Date.now(), room: getRoom_(), players: r.players };
}

function adminStart(pw) {
  checkPw_(pw);
  var cache = CacheService.getScriptCache(), room = getRoom_();
  var grid = players_(JSON.parse(cache.get('ids') || '[]')).alive;
  for (var i = grid.length - 1; i > 0; i--) {   // 출발 순서를 무작위로 섞습니다
    var j = Math.floor(Math.random() * (i + 1)), t = grid[i]; grid[i] = grid[j]; grid[j] = t;
  }
  cache.remove('traps');
  // 랜덤 트랙: 직전 경기와 다른 트랙을 고릅니다.
  if (room.rand) room.track = (room.track + 1 + Math.floor(Math.random() * (TRACK_COUNT - 1))) % TRACK_COUNT;
  // 모든 학생 화면이 신호를 받을 시간을 주려고 6초 뒤에 출발시킵니다.
  room.phase = 'race'; room.round++; room.startAt = Date.now() + 6000; room.grid = grid;   // 팀전이면 이 순서의 짝/홀로 팀을 나눕니다
  return setRoom_(room);
}

function adminLobby(pw) {
  checkPw_(pw);
  var room = getRoom_();
  CacheService.getScriptCache().remove('traps');
  room.phase = 'lobby'; room.startAt = 0; room.grid = [];
  return setRoom_(room);
}

// 트랙과 팀전 여부를 바꿉니다. 트랙 번호 -1은 '경기마다 랜덤'입니다.
function adminSet(pw, track, team) {
  checkPw_(pw);
  var room = getRoom_();
  track = Math.round(num_(track, -1, TRACK_COUNT - 1));
  room.rand = track < 0; if (!room.rand) room.track = track;
  room.team = !!team;
  return setRoom_(room);
}

// 접속 초기화: 명단을 비우고, 들어와 있던 학생은 모두 이름 입력 화면으로 돌려보냅니다.
function adminClear(pw) {
  checkPw_(pw);
  var cache = CacheService.getScriptCache(), room = getRoom_();
  var ids = JSON.parse(cache.get('ids') || '[]');
  cache.removeAll(ids.map(function (i) { return 'p_' + i; }).concat(['ids', 'traps']));
  room.phase = 'lobby'; room.startAt = 0; room.grid = []; room.ep++;
  return setRoom_(room);
}
