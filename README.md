# AI 실험실

초등 고학년~중학생용 AI 원리 체험 웹앱입니다. Google Apps Script 웹앱으로 배포하며,
AI 계산은 학생 브라우저에서 Transformers.js v3로 실행합니다.

## 주소

| 구분 | 주소 |
|---|---|
| Apps Script 편집기 | https://script.google.com/d/SCRIPT_ID/edit |
| 웹앱 (배포본, 접근: 나만) | https://script.google.com/macros/s/AKfycbzqhzifq0i2Y99GHbOjcNRbU2_-3nhoT48yBS5XA25V5vUM9HfaiDYqGMiT5jpH29QROQ/exec |
| 웹앱 (테스트용, 항상 최신 푸시본) | https://script.google.com/macros/s/AKfycbw4ay2oNfRjInzhWf3cMSQeWh2xgFEZJNxMuYfzFI9e/dev |

- `/exec`: "배포"한 버전이 보입니다. 학생에게 줄 주소입니다.
- `/dev`: `clasp push`만 해도 바로 바뀝니다. 편집 권한이 있는 사람(나)만 열 수 있으며, 개발 중 확인용입니다.

## 폴더 구조

```
AI_lab/
├── .clasp.json   ← clasp 설정 (scriptId, rootDir: src)
├── CLAUDE.md     ← 프로젝트 작업 규칙
├── README.md     ← 이 파일
├── test/         ← 모델 비교 테스트 (Apps Script에 올리지 않음)
└── src/          ← 이 폴더만 Apps Script로 푸시됨
    ├── appsscript.json  ← 매니페스트: 시간대, V8 런타임, 웹앱 설정(실행: 배포한 사용자 / 접근: 나만)
    ├── Code.gs          ← doGet()으로 페이지를 만들고, include()로 HTML 파일을 합침
    ├── index.html       ← 페이지 뼈대
    ├── style.html       ← CSS
    └── script.html      ← 브라우저 JavaScript
```

> `appsscript.json`은 JSON 형식이라 주석을 달 수 없어서 설명을 위 표에 적었습니다.

## 준비 (처음 한 번)

```bash
npm install -g @google/clasp   # clasp 설치 (현재 3.4.1)
clasp login                    # 브라우저에서 Google 계정 승인
```
- Apps Script API를 켜야 합니다: https://script.google.com/home/usersettings

## 수정 → 푸시 → 배포 갱신

clasp 3.x 명령 기준입니다. 2.x와 이름이 다르므로 헷갈리면 `clasp --help`를 확인하세요.

```bash
# 1. src/ 안의 파일을 수정한다

# 2. 무엇이 올라갈지 확인 (선택)
clasp show-file-status

# 3. Apps Script로 업로드 → /dev 주소에서 바로 확인 가능
clasp push

# 4. 학생용 /exec 주소에 반영하기: 기존 배포를 새 버전으로 갱신 (주소는 그대로 유지됨)
clasp update-deployment AKfycbzqhzifq0i2Y99GHbOjcNRbU2_-3nhoT48yBS5XA25V5vUM9HfaiDYqGMiT5jpH29QROQ -d "변경 내용 설명"

# 배포 목록 확인
clasp list-deployments
```

- `clasp create-deployment`를 다시 쓰면 **주소가 다른 새 배포**가 생깁니다. 주소를 유지하려면 `update-deployment`를 쓰세요.
- 웹앱 접근 권한(나만 → 도메인/모든 사용자)은 `src/appsscript.json`의 `webapp.access`에서 바꿉니다.
  (`MYSELF`: 나만, `DOMAIN`: 같은 도메인, `ANYONE`: 로그인한 모든 사용자, `ANYONE_ANONYMOUS`: 누구나)

## test/ 실행 방법

`file://`로 열면 모듈(`<script type="module">`) 로딩이 막힐 수 있으므로 로컬 서버로 엽니다.

```bash
cd test
python -m http.server 8000
# 브라우저에서 http://localhost:8000/ai-model-test.html
```

## 다음에 할 일

- [ ] **단계 3: 모델 비교 테스트**
  - `test/ai-model-test.html` 작성 (토크나이저 / 임베딩 / 다음 단어 예측 모델 비교)
  - 측정: 다운로드 용량, 첫 로딩·캐시 로딩 시간, 1회 계산 시간, WebGPU vs WASM, 실제 출력, 오류
  - `test/model-test-report.md`에 결과 정리 (WebGPU 측정은 크롬에서 직접 실행 → 결과 붙여 넣기 칸)
