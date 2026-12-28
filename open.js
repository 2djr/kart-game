// 게임을 여는 기간: 한국 시간 2026-12-28 00:00 ~ 24:00 (하루). 바꾸려면 여기만 고친다. 항상 열려면 from을 0, to를 Infinity로.
// 기간 밖에는 학생 화면에 안내만 보이고 서버에 묻지 않는다. 서버도 저장소를 읽기 전에 거절한다.
// 관리자 페이지(?admin=1)는 언제나 열리고, 미리 시험할 때는 주소 끝에 ?test=관리자비밀번호 를 붙이면 학생 화면도 열린다.
// 2026-12-28부터 끝나는 날 없이 계속 열어 둠. 닫으려면 to를 0으로, 기간을 두려면 시각을 적는다 (예: Date.UTC(2026, 11, 27, 15) = 한국 시간 12월 28일 0시)
const from = 0, to = Infinity, text = '서비스가 종료되었어요';
module.exports = { from, to, text, allowed: (fn, key, pw, now) => (now >= from && now < to) || fn.startsWith('admin') || (!!key && key === pw) };
