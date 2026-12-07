# AI 실험실 (AI_lab) 프로젝트 규칙

## 저장·배포
- 이 프로젝트는 Google Drive("AI 작업 허브")에 복사하지 않는다. 전역 CLAUDE.md의 Drive 복사 규칙은 이 프로젝트에 적용하지 않는다.
- 배포는 clasp로 Apps Script에만 한다.
- 모든 파일은 이 폴더(AI_lab) 안에만 만든다.

## 폴더 역할
- `src/`: Apps Script로 푸시되는 앱 코드 (`.clasp.json`의 rootDir)
- `test/`: 모델 비교 테스트용. Apps Script에 올리지 않는다.

## 작업 방식
- 코드에는 한국어 주석으로 각 부분이 무엇을 하는지 짧게 설명한다.
- 단계마다 끝나면 짧게 보고하고, 다음 단계로 넘어가기 전에 확인을 받는다.
