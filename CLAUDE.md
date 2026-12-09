# AI 실험실 (AI_lab) 프로젝트 규칙

## 저장·배포
- 이 프로젝트는 Google Drive("AI 작업 허브")에 복사하지 않는다. 전역 CLAUDE.md의 Drive 복사 규칙은 이 프로젝트에 적용하지 않는다.
- 배포는 두 곳에 한다: GitHub Pages(`docs/` 그대로)와 Apps Script(`npm run deploy:gas`).
- 배포 당일 전까지는 아무 데도 올리지 않는다. GitHub push와 저장소 만들기, `clasp push`, `npm run deploy:gas`는 사용자가 요청할 때만 한다. git 커밋은 로컬에서만 한다.
- 모든 파일은 이 폴더(AI_lab) 안에만 만든다.

## 폴더 역할
- `docs/`: **원본.** 사람은 여기만 수정한다. GitHub Pages 배포 폴더다.
- `src/`: **생성물.** `npm run build:gas`가 `docs/`에서 자동으로 만들고, Apps Script로 푸시된다. 직접 수정하지 않는다. git에 올리지 않는다.
- `scripts/`: 변환 스크립트(`build-gas.mjs`)와 로컬 미리보기 서버(`dev-server.mjs`)가 있다.
- `test/`: 모델 비교 테스트용. Apps Script에 올리지 않는다.
- `NOTES.local.md`: 저장소에 올리지 않을 정보(scriptId, 편집기 주소)를 적는 곳이다. git에 올리지 않는다.

## 코드 작성 원칙
- 원본은 `docs/`만 수정한다. `src/`는 생성물이다.
- 화면 코드는 Apps Script 전용 기능에 의존하지 않는다. 구글 시트 저장 같은 Apps Script 전용 기능은 `google.script.run`이 있을 때만 동작하게 분기한다. `main.js`의 `isAppsScript()`를 쓴다.
- 파일 경로는 상대 경로로 쓴다. 예: `css/style.css`, `data/x.json`. 맨 앞에 `/`를 붙이지 않아야 GitHub Pages 하위 주소(`/ai-lab/`)에서도 동작한다.
- 미리 계산한 JSON은 `docs/data/`에 두고, `main.js`의 `loadData('이름')`으로 읽는다. 두 환경 모두에서 동작한다.
- Apps Script에서는 JS 파일끼리 `import`할 수 없다. 로컬 JS 파일은 각각 따로 동작하게 짜고, `index.html`에 `<script src="js/...">`로 하나씩 넣는다. CDN 라이브러리를 `import`하는 것은 괜찮다.
- 외부 라이브러리(Transformers.js 등)는 CDN으로 불러온다.

## 작업 방식
- 코드에는 한국어 주석으로 각 부분이 무엇을 하는지 짧게 설명한다.
- 단계마다 끝나면 짧게 보고하고, 다음 단계로 넘어가기 전에 확인을 받는다.
