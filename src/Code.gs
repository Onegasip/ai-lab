/**
 * Code.gs: 서버 쪽(Apps Script) 코드
 * AI 계산은 학생 브라우저에서 하므로, 서버는 HTML 페이지를 만들어 보내는 일만 한다.
 */

/**
 * 웹앱 주소로 접속하면 Apps Script가 자동으로 부르는 함수.
 * index.html을 "템플릿"으로 읽어서, 그 안의 <?!= include('...') ?> 부분을 실행한 뒤 페이지로 돌려준다.
 */
function doGet() {
  return HtmlService.createTemplateFromFile('index')
    .evaluate()                                  // 템플릿 안의 스크립틀릿(<? ?>)을 실행해 완성된 HTML로 만든다
    .setTitle('AI 실험실')                         // 브라우저 탭에 보일 제목
    .addMetaTag('viewport', 'width=device-width, initial-scale=1'); // 태블릿·휴대폰 화면 크기에 맞추기
}

/**
 * 다른 HTML 파일(style.html, script.html)의 내용을 문자열로 가져오는 함수.
 * index.html에서 <?!= include('style') ?> 처럼 불러 써서 파일을 나눠 관리할 수 있게 한다.
 * @param {string} filename 확장자(.html)를 뺀 파일 이름
 * @return {string} 그 파일의 HTML 내용
 */
function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}
