// main.js: 브라우저에서 실행되는 JavaScript
// - GitHub Pages(일반 웹)와 Apps Script 두 곳에서 똑같이 동작해야 한다.
// - Apps Script에서는 파일끼리 import할 수 없으므로, 다른 로컬 js 파일을 import하지 않는다.
//   (CDN 라이브러리 import는 괜찮다. 예: Transformers.js)
// 나중에 Transformers.js(AI 계산)를 여기서 CDN으로 불러올 예정이다.

/**
 * 지금 Apps Script 웹앱 안에서 실행 중인지 확인한다.
 * 구글 시트 저장처럼 Apps Script 전용 기능은 이 값이 true일 때만 실행한다.
 */
function isAppsScript() {
  return typeof google !== 'undefined' && !!(google.script && google.script.run);
}

/**
 * 미리 계산해 둔 결과 JSON(docs/data/이름.json)을 읽는다.
 * - Apps Script: build-gas가 페이지 안에 <script type="application/json" id="data-이름">으로 넣어 두므로 그걸 읽는다.
 * - GitHub Pages·로컬: data/이름.json 파일을 상대 경로로 가져온다.
 * @param {string} name 확장자(.json)를 뺀 파일 이름
 */
async function loadData(name) {
  // 페이지 안에 끼워 넣은 데이터가 있으면 그것을 쓴다 (Apps Script)
  const embedded = document.getElementById(`data-${name}`);
  if (embedded) return JSON.parse(embedded.textContent);

  // 없으면 파일로 가져온다 (GitHub Pages·로컬 서버)
  const res = await fetch(`data/${name}.json`);
  if (!res.ok) throw new Error(`데이터를 불러오지 못했습니다: data/${name}.json (${res.status})`);
  return res.json();
}

// 나중에 다른 코드에서 쓰기 위해 전역에 올려 둔다 (지금은 사용처가 없어서 경고를 막는 용도도 겸함)
window.aiLab = { isAppsScript, loadData };

// 페이지가 잘 불러와졌는지 개발자 도구 콘솔에서 확인하기 위한 표시
console.log(`AI의 대화법 뼈대가 불러와졌습니다. (실행 환경: ${isAppsScript() ? 'Apps Script' : '일반 웹'})`);
