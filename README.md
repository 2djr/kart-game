# APEX KART

## GitHub Pages + Neon으로 옮기기 (Render 전송량 한도 때문에)

화면과 그림은 GitHub Pages(https://2djr.github.io/kart-game/)가, 게임 서버는 Neon Functions가 맡습니다. 방 상태와 기록은 Neon의 Postgres에 둡니다.

1. GitHub 저장소 **Settings > Pages** 에서 Source를 **GitHub Actions** 로 바꿉니다. 그 뒤 main에 올릴 때마다 `.github/workflows/pages.yml`이 `build-site.js`로 화면을 올립니다. 여기까지만 해도 혼자 연습은 됩니다.
2. Neon에 이 게임용 프로젝트를 새로 만들고(무료 한도는 프로젝트마다 따로입니다. 지역은 Singapore), `neon-boot.mjs`를 함수로 한 번 올립니다. 예: `neon functions deploy kart --src neon-boot.mjs --env ADMIN_PW=선생님암호`. `DATABASE_URL`은 Neon이 넣어 줍니다. 표는 서버가 알아서 만듭니다.
3. 함수 주소(`https://...neon.tech`)를 `neon-url.txt`에 한 줄로 적어 main에 올립니다. 그러면 Pages 화면이 그 서버에 연결되고, Render 주소로 온 사람은 새 주소로 넘어갑니다.

그 뒤로는 main에 올리기만 하면 됩니다. `neon-boot.mjs`가 Pages의 `server.json`(`neon.js`와 `Code.gs`를 묶은 것)을 내려받아 돌리고, 새 버전은 1분쯤 뒤 반영됩니다.

## Render에 올리는 방법

이 폴더(`render`)의 파일만 있으면 됩니다. 구글 앱스 스크립트 버전과 같은 게임이고, 대기실, 관리자 페이지, 동시 출발, 팀전, 기록판이 모두 그대로 동작합니다.

| 파일 | 역할 |
|---|---|
| `server.js` | Render에서 도는 서버 |
| `Code.gs` | 게임 규칙 (서버가 이 파일을 읽어서 씁니다. 지우면 안 됩니다) |
| `Index.html` | 게임 화면 |
| `apex.webp` | 시작 화면 배경 (Node 서버와 함께 배포) |
| `coast.webp` | 부산 해안도로 파노라마 |
| `package.json`, `render.yaml` | Render 설정 |

## 1. GitHub에 올리기

Render는 GitHub 저장소에서 파일을 가져갑니다.

1. [github.com](https://github.com)에 로그인하고 오른쪽 위 **+** → **New repository**를 누릅니다.
2. 이름을 정하고(예: `kart-game`) **Private**을 고른 뒤 **Create repository**를 누릅니다.
3. 만들어진 화면에서 **uploading an existing file**을 누릅니다.
4. 이 폴더의 파일 5개(`server.js`, `Code.gs`, `Index.html`, `package.json`, `render.yaml`)를 끌어다 놓고 **Commit changes**를 누릅니다. 폴더째가 아니라 파일들을 올려서, 저장소 첫 화면에 `server.js`가 바로 보여야 합니다.

## 2. Render에서 서비스 만들기

1. [dashboard.render.com](https://dashboard.render.com)에 GitHub 계정으로 로그인합니다.
2. **New** → **Web Service**를 누르고 방금 만든 저장소를 고릅니다. (저장소가 안 보이면 GitHub 연결 설정에서 그 저장소 접근을 허용해 주세요.)
3. 아래처럼 입력합니다.
   - Language: **Node**
   - Build Command: `npm install`
   - Start Command: `node server.js`
   - Region: **Singapore** (한국에서 가장 가까워 핑이 가장 낮습니다. 만든 뒤에는 바꿀 수 없습니다)
   - Instance Type: **Free**
4. **Environment Variables**에 하나를 추가합니다.
   - Key: `ADMIN_PW`
   - Value: 선생님만 아는 관리자 비밀번호
5. **Deploy Web Service**를 누릅니다. 1~2분 뒤 위쪽에 `https://이름.onrender.com` 주소가 생깁니다.

### 더 쉬운 방법: Blueprint

저장소에 `render.yaml`이 들어 있어서 설정을 직접 입력하지 않아도 됩니다.

1. Render에서 **New** → **Blueprint**를 누르고 저장소를 고릅니다.
2. Blueprint 이름을 아무거나 적습니다.
3. `ADMIN_PW` 값을 묻는 칸에 관리자 비밀번호를 넣습니다.
4. **Deploy Blueprint**를 누릅니다.

Blueprint로 만들면 지역이 자동으로 Singapore로 정해집니다. Blueprint와 Web Service는 만드는 방법만 다르고 같은 서버라서 핑은 같습니다.

## 3. 사용하기

- 학생: `https://이름.onrender.com`
- 선생님(관리자): 첫 화면의 관리자 버튼을 누르거나 `https://이름.onrender.com/?admin=1`로 들어가 `ADMIN_PW`에 넣은 비밀번호를 입력합니다.

## 꼭 알아 둘 점 (무료 요금제)

- **수업 전에 미리 한 번 접속해 두세요.** 무료 서버는 15분 동안 아무도 안 쓰면 잠들고, 다시 깨어나는 데 1분쯤 걸립니다. ([Render 무료 요금제 안내](https://render.com/docs/free))
- **기록판은 서버가 재시작하면 지워집니다.** 잠들었다 깨어날 때와 새로 배포할 때 초기화됩니다. 기록을 오래 남기고 싶으면 구글 앱스 스크립트 버전(구글 시트에 저장)을 쓰거나 알려 주세요.
- 서버가 재시작하면 대기실 접속도 초기화되므로 학생들이 다시 입장하면 됩니다.

## 게임을 고쳤을 때

GitHub 저장소에서 바뀐 파일(보통 `Index.html`)을 같은 이름으로 다시 올리면 Render가 자동으로 새로 배포합니다.
