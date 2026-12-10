# AI의 대화법

초등 고학년부터 중학생까지 쓰는 AI 원리 체험 웹앱입니다. AI 계산은 학생 브라우저에서 Transformers.js v3로 실행합니다.

원본 코드는 `docs/` 한 곳에서만 관리하고, 두 곳에 배포합니다.

| 배포처 | 방법 | 주소 |
|---|---|---|
| GitHub Pages | `docs/` 폴더를 그대로 배포 | https://onegasip.github.io/ai-lab/ (배포 당일부터) |
| Apps Script 웹앱 | `docs/`를 변환해 `src/`를 만든 뒤 clasp로 푸시 | https://script.google.com/macros/s/AKfycbzqhzifq0i2Y99GHbOjcNRbU2_-3nhoT48yBS5XA25V5vUM9HfaiDYqGMiT5jpH29QROQ/exec |
| Apps Script 테스트용 | `clasp push`만 해도 바로 바뀜. 편집 권한이 있는 사람만 열 수 있음 | https://script.google.com/macros/s/AKfycbw4ay2oNfRjInzhWf3cMSQeWh2xgFEZJNxMuYfzFI9e/dev |

## 폴더 구조

```
AI_lab/
├── docs/                 ← 원본. 사람은 여기만 수정한다. GitHub Pages 배포 폴더
│   ├── index.html
│   ├── css/style.css
│   ├── js/main.js        ← isAppsScript(), loadData() 도우미 포함
│   ├── data/             ← 미리 계산한 결과 JSON
│   └── .nojekyll         ← GitHub Pages가 파일을 가공하지 않고 그대로 내보내게 하는 표시
├── src/                  ← 자동 생성물. 직접 수정하지 않는다 (git 제외)
├── scripts/
│   ├── build-gas.mjs     ← docs → src 변환
│   └── dev-server.mjs    ← 내 컴퓨터에서 docs/ 미리보기
├── test/                 ← 모델 비교 테스트 (배포하지 않음)
├── package.json          ← npm 명령 모음
├── .clasp.json           ← clasp 설정 (git 제외, 복구 방법은 NOTES.local.md)
└── NOTES.local.md        ← 개인 메모 (git 제외)
```

### docs → src 변환 규칙 (`npm run build:gas`)

| docs/ | src/ |
|---|---|
| `css/이름.css` | `style_이름.html` (`<style>`로 감쌈) |
| `js/이름.js` | `script_이름.html` (`<script>`로 감쌈, `type="module"` 등 속성 유지) |
| `data/이름.json` | `data_이름.html` (`<script type="application/json" id="data-이름">`) |
| `index.html` | `index.html` (`<link>`, `<script src>`를 `<?!= include('...') ?>`로 바꿈) |
| (없음) | `Code.gs`, `appsscript.json` (V8, Asia/Seoul, 실행: 배포한 사용자) |

웹앱 접근 권한은 `scripts/build-gas.mjs` 맨 위의 `WEBAPP_ACCESS`에서 바꿉니다.

## 처음 한 번 준비

```bash
npm install -g @google/clasp   # clasp 설치 (현재 3.4.1)
clasp login                    # 브라우저에서 Google 계정 승인
```
- Apps Script API를 켜야 합니다: https://script.google.com/home/usersettings
- `.clasp.json`이 없으면 `NOTES.local.md`에 적어 둔 내용으로 다시 만듭니다.

## 평소 작업 (내 노트북에서만)

```bash
# 1. docs/ 안의 파일을 수정한다

# 2. 브라우저로 확인한다 → http://localhost:8000 (끄기: Ctrl + C)
npm run dev

# 3. (선택) Apps Script용 변환이 잘 되는지 확인한다 → src/에 파일이 생긴다
npm run build:gas

# 4. 로컬에 커밋한다
git add -A
git commit -m "변경 내용"
```

## 수정 → 두 곳 배포 (배포 당일 이후)

```bash
git add -A && git commit -m "변경 내용"
git push                 # GitHub Pages: 1~2분 뒤 자동으로 반영
npm run deploy:gas       # Apps Script: 변환 → clasp push → 기존 배포 갱신 (주소 그대로)
```

- `deploy:gas`는 `clasp update-deployment`로 **기존 배포**를 갱신하므로 `/exec` 주소가 바뀌지 않습니다.
  `clasp create-deployment`를 쓰면 주소가 다른 새 배포가 생기니 쓰지 마세요.
- 배포 목록은 `clasp list-deployments`로 확인합니다.

## 배포 당일 할 일

> 시작하기 전에 `NOTES.local.md`의 "배포 당일 주의"를 먼저 읽으세요.
>
> **순서: GitHub Pages를 먼저 올린 뒤(1~2번) Apps Script를 배포(3~4번)합니다.**
> Apps Script에는 그림 파일을 올릴 수 없어서, 그림은 GitHub Pages 주소(`https://onegasip.github.io/ai-lab/img/`)에서 불러옵니다.
> GitHub Pages가 먼저 열려 있지 않으면 Apps Script 화면에서 그림이 안 나옵니다.
> GitHub Pages 주소가 바뀌면 `docs/js/main.js` 맨 위 설정의 `IMG_BASE_APPS_SCRIPT`도 바꿉니다.

**1. GitHub 저장소 만들기와 push**

```bash
gh auth status                          # 로그인 확인
git branch -m master main               # 브랜치 이름을 main으로 바꾸기 (Pages 설정에 맞춤)
gh repo create ai-lab --public --source . --remote origin --push
```

**2. GitHub Pages 설정 (main 브랜치의 /docs 폴더)**

```bash
gh api -X POST repos/{owner}/ai-lab/pages -f "source[branch]=main" -f "source[path]=/docs"
```
- 명령이 안 되면 저장소 웹페이지에서 **Settings → Pages**로 갑니다.
  Source를 "Deploy from a branch"로 고르고, Branch를 `main`, 폴더를 `/docs`로 정한 뒤 Save를 누릅니다.

**3. Apps Script 접근 권한을 '모든 사용자'로 변경**
- `scripts/build-gas.mjs` 맨 위의 `WEBAPP_ACCESS`를 바꿉니다.
  - `'ANYONE_ANONYMOUS'`: 모든 사용자 (로그인 없이 누구나, 학생용으로 추천)
  - `'ANYONE'`: Google 계정이 있는 모든 사용자 (학생이 로그인해야 함)
- 바꾼 뒤 커밋합니다.

**4. Apps Script 배포**

```bash
npm run deploy:gas
```

**5. 두 주소 확인**
- 시크릿 창(로그인 안 된 상태)에서 두 주소를 모두 열고, "AI의 대화법 / 준비 중"이 보이는지 확인합니다.
  - GitHub Pages: https://onegasip.github.io/ai-lab/ (처음에는 1~2분 걸릴 수 있음)
  - Apps Script: 위 표의 `/exec` 주소
- 개발자 도구(F12) 콘솔에서 "실행 환경: 일반 웹" 또는 "실행 환경: Apps Script"가 맞게 나오는지도 봅니다.

## test/ 실행 방법

`file://`로 열면 모듈(`<script type="module">`) 로딩이 막힐 수 있으므로 로컬 서버로 엽니다.

```bash
npm --prefix test install          # 처음 한 번: Node 테스트용 패키지 설치
node test/01-tokenizer.mjs         # Node 측정 스크립트 (01~05, 자세한 건 test/model-test-report.md 7장)

cd test
python -m http.server 8000
# 크롬에서 http://localhost:8000/browser-bench.html  (브라우저 속도·WebGPU 측정)
```

## 다음에 할 일

- [x] **단계 3: 모델 비교 테스트** (2026-12-09 완료)
  - Node 측정 스크립트 `test/01-tokenizer.mjs` ~ `test/05-export.mjs`, 크롬 측정 페이지 `test/browser-bench.html`
  - 결과: `test/model-test-report.md` (추천: 다음 말·조각 KoGPT2 q8, 학생 1명당 약 154MB / 단어 지도 bge-m3 미리 계산)
  - 시나리오용 결과: `test/results/app-data.json`, 요약 `test/results/scenario-summary.md`
