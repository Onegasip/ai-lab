// build-gas.mjs: docs/(원본)를 Apps Script용 src/로 변환한다.
// 실행: npm run build:gas   (Node 기본 모듈 + 그림 변환에만 test/의 sharp를 빌려 씀. 없어도 동작)
//
// 변환 규칙
//   docs/css/이름.css   → src/style_이름.html   (<style>로 감쌈)
//   docs/js/이름.js     → src/script_이름.html  (<script>로 감쌈, index.html에 적힌 속성 유지)
//   docs/data/이름.json → src/data_이름.html    (<script type="application/json" id="data-이름">)
//   docs/img/이름.png   → src/img_이름.html     (webp data URI, <script type="application/json" id="img-이름.png">)
//                         scenes.json에서 쓰는 그림만 넣는다
//   docs/index.html     → src/index.html        (<link>, <script src>를 <?!= include('...') ?>로 바꿈)
//   + Code.gs, appsscript.json 생성

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

// ── 설정 ─────────────────────────────────────────────
// 웹앱 접근 권한. 배포 당일에 바꾼다.
//   MYSELF: 나만 / DOMAIN: 같은 도메인 / ANYONE: Google 계정이 있는 모든 사용자 / ANYONE_ANONYMOUS: 모든 사용자(로그인 불필요)
const WEBAPP_ACCESS = 'MYSELF';

// ── 경로 준비 ────────────────────────────────────────
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOCS = path.join(ROOT, 'docs');
const SRC = path.join(ROOT, 'src');

// 생성 파일 맨 위에 붙일 안내 문구
const NOTICE = '자동 생성 파일, 직접 수정 금지. docs/를 수정하고 npm run build:gas 실행';
const HTML_NOTICE = `<!-- ${NOTICE} -->`;

// ── 도우미 함수 ──────────────────────────────────────
// 파일을 UTF-8 글자로 읽는다
const read = (p) => fs.readFileSync(p, 'utf8');

// src/ 안에 파일을 쓴다
function write(name, content) {
  fs.writeFileSync(path.join(SRC, name), content, 'utf8');
  console.log(`  생성: src/${name}`);
}

// 폴더 안에서 특정 확장자 파일 목록을 가져온다 (폴더가 없으면 빈 목록)
function listFiles(dir, ext) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => f.endsWith(ext)).sort();
}

// Apps Script 파일 이름으로 쓸 수 있게 글자를 정리한다 (예: "my-chart.v2" → "my_chart_v2")
const safeName = (s) => s.replace(/[^A-Za-z0-9_]/g, '_');

// "css/style.css" 같은 상대 경로에서 앞의 "./"를 떼어 낸다
const normalize = (p) => p.replace(/^\.\//, '');

// ── 1. src/ 비우기 (이전 생성물이 남지 않게) ───────────
// 안전장치: 이 프로젝트의 src 폴더일 때만 지운다
if (path.basename(SRC) !== 'src' || path.dirname(SRC) !== ROOT) {
  throw new Error(`src 경로가 이상합니다: ${SRC}`);
}
fs.rmSync(SRC, { recursive: true, force: true });
fs.mkdirSync(SRC);
console.log('docs/ → src/ 변환을 시작합니다.');

// ── 2. index.html 읽기 ───────────────────────────────
let index = read(path.join(DOCS, 'index.html'));

// 탭 제목: docs/index.html의 <title>을 그대로 쓴다
const titleMatch = index.match(/<title>([\s\S]*?)<\/title>/i);
const title = titleMatch ? titleMatch[1].trim() : 'AI 실험실';

// ── 3. CSS: <link rel="stylesheet" href="css/이름.css"> → include ──
index = index.replace(/<link\b[^>]*>/gi, (tag) => {
  const href = tag.match(/href\s*=\s*["']([^"']+)["']/i)?.[1];
  // 로컬 CSS(css/…)만 바꾸고, CDN 주소 등은 그대로 둔다
  if (!/rel\s*=\s*["']stylesheet["']/i.test(tag) || !href || /^(https?:)?\/\//.test(href)) return tag;
  const rel = normalize(href);
  const file = path.join(DOCS, rel);
  if (!fs.existsSync(file)) throw new Error(`index.html이 가리키는 CSS 파일이 없습니다: docs/${rel}`);
  const name = `style_${safeName(path.basename(rel, '.css'))}`;
  write(`${name}.html`, `${HTML_NOTICE}\n<!-- 원본: docs/${rel} -->\n<style>\n${read(file)}</style>\n`);
  return `<?!= include('${name}') ?>`;
});

// ── 4. JS: <script src="js/이름.js"></script> → include ──
index = index.replace(/<script\b([^>]*)\bsrc\s*=\s*["']([^"']+)["']([^>]*)>\s*<\/script>/gi, (tag, before, src, after) => {
  // CDN 스크립트는 그대로 둔다
  if (/^(https?:)?\/\//.test(src)) return tag;
  const rel = normalize(src);
  const file = path.join(DOCS, rel);
  if (!fs.existsSync(file)) throw new Error(`index.html이 가리키는 JS 파일이 없습니다: docs/${rel}`);
  const code = read(file);
  // JS 안에 </script>가 있으면 페이지가 깨지므로 미리 알린다
  if (/<\/script/i.test(code)) throw new Error(`docs/${rel} 안에 "</script" 글자가 있어 변환할 수 없습니다.`);
  // Apps Script에서는 로컬 파일 import가 안 되므로 경고한다 (CDN import는 괜찮음)
  if (/\bimport\b[^'"]*['"]\.{1,2}\//.test(code)) {
    console.warn(`  경고: docs/${rel}이 다른 로컬 JS를 import합니다. Apps Script에서는 동작하지 않습니다.`);
  }
  const attrs = `${before}${after}`.replace(/\s+/g, ' ').trim(); // type="module" 같은 나머지 속성 유지
  const name = `script_${safeName(path.basename(rel, '.js'))}`;
  write(`${name}.html`, `${HTML_NOTICE}\n<!-- 원본: docs/${rel} -->\n<script${attrs ? ' ' + attrs : ''}>\n${code}</script>\n`);
  return `<?!= include('${name}') ?>`;
});

// ── 5. data/*.json → 페이지 안에 넣을 JSON 조각 ─────────
const dataIncludes = listFiles(path.join(DOCS, 'data'), '.json').map((f) => {
  const base = path.basename(f, '.json');
  const raw = read(path.join(DOCS, 'data', f));
  // JSON이 올바른지 확인하고, "<" 글자를 <로 바꿔 </script>로 페이지가 깨지지 않게 한다
  const json = JSON.stringify(JSON.parse(raw)).replace(/</g, '\\u003c');
  const name = `data_${safeName(base)}`;
  // id는 main.js의 loadData('원래 이름')이 찾는 이름과 같아야 한다
  write(`${name}.html`, `${HTML_NOTICE}\n<!-- 원본: docs/data/${f} -->\n<script type="application/json" id="data-${base}">${json}</script>\n`);
  return `<?!= include('${name}') ?>`;
});

// ── 5-1. 그림 → 페이지 안에 넣을 data URI 조각 ─────────
// Apps Script에는 그림 파일을 올릴 수 없으므로, 장면(scenes.json)에서 쓰는 그림만 글자(base64)로 바꿔 페이지에 넣는다.
// 용량을 줄이려고 webp로 바꾼 사본을 넣는다. docs/img/의 원본은 건드리지 않는다.
// webp 변환에는 test/ 폴더에 이미 설치된 sharp를 빌려 쓴다. 없으면 PNG 그대로 넣는다 (용량이 약 6배 커진다).
const sharp = (() => {
  try {
    return createRequire(path.join(ROOT, 'test', 'package.json'))('sharp');
  } catch {
    console.warn('  경고: sharp를 찾지 못해 그림을 PNG 그대로 넣습니다. (cd test && npm install 후 다시 실행하면 webp로 줄어듭니다)');
    return null;
  }
})();
const WEBP_QUALITY = 75; // webp 화질 (0~100). 낮을수록 작아진다
const usedImages = [...new Set(read(path.join(DOCS, 'data', 'scenes.json')).match(/[\w-]+\.(png|jpe?g|webp)/gi) ?? [])].sort();
const imageIncludes = [];
for (const file of usedImages) {
  const src = path.join(DOCS, 'img', file);
  if (!fs.existsSync(src)) throw new Error(`scenes.json이 가리키는 그림이 없습니다: docs/img/${file}`);
  const bytes = sharp ? await sharp(src).webp({ quality: WEBP_QUALITY }).toBuffer() : fs.readFileSync(src);
  const mime = sharp ? 'image/webp' : `image/${path.extname(file).slice(1).replace('jpg', 'jpeg')}`;
  const name = `img_${safeName(path.basename(file, path.extname(file)))}`;
  // id는 main.js의 getImage()가 찾는 이름(img-원래 파일 이름)과 같아야 한다
  write(`${name}.html`, `${HTML_NOTICE}\n<!-- 원본: docs/img/${file} -->\n<script type="application/json" id="img-${file}">"data:${mime};base64,${bytes.toString('base64')}"</script>\n`);
  imageIncludes.push(`<?!= include('${name}') ?>`);
}

// ── 6. index.html 마무리 ─────────────────────────────
// </head> 바로 앞에: 링크를 iframe 밖(전체 창)에서 열게 하는 <base target="_top"> + 데이터·그림 include
const headExtra = ['<!-- Apps Script 전용으로 build-gas가 추가한 부분 -->', '<base target="_top">', ...dataIncludes, ...imageIncludes]
  .map((s) => `  ${s}\n  `).join('');
index = index.replace(/<\/head>/i, `${headExtra}</head>`);
// 안내 주석은 <!DOCTYPE html> 바로 다음 줄에 넣는다
index = index.replace(/^(<!DOCTYPE html>\s*)/i, `$1${HTML_NOTICE}\n`);
write('index.html', index);

// ── 7. Code.gs 생성 ──────────────────────────────────
write('Code.gs', `// ${NOTICE}
/**
 * Code.gs: 서버 쪽(Apps Script) 코드
 * AI 계산은 학생 브라우저에서 하므로, 서버는 HTML 페이지를 만들어 보내는 일만 한다.
 */

/**
 * 웹앱 주소로 접속하면 Apps Script가 자동으로 부르는 함수.
 * index.html을 템플릿으로 읽어서 <?!= include('...') ?> 부분을 실행한 뒤 페이지로 돌려준다.
 */
function doGet() {
  return HtmlService.createTemplateFromFile('index')
    .evaluate()                                  // 템플릿 안의 스크립틀릿(<? ?>)을 실행해 완성된 HTML로 만든다
    .setTitle(${JSON.stringify(title)})          // 브라우저 탭 제목 (docs/index.html의 <title>)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1'); // 태블릿·휴대폰 화면 크기에 맞추기
}

/**
 * 다른 HTML 파일(style_*, script_*, data_*)의 내용을 문자열로 가져오는 함수.
 * @param {string} filename 확장자(.html)를 뺀 파일 이름
 * @return {string} 그 파일의 HTML 내용
 */
function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}
`);

// ── 8. appsscript.json 생성 (JSON은 주석을 달 수 없어 안내 문구 없음) ──
const manifest = {
  timeZone: 'Asia/Seoul',          // 시간대
  dependencies: {},
  exceptionLogging: 'STACKDRIVER',
  runtimeVersion: 'V8',            // 최신 JavaScript 문법 사용
  webapp: {
    executeAs: 'USER_DEPLOYING',   // 실행: 배포한 사용자
    access: WEBAPP_ACCESS,         // 접근 권한 (맨 위 설정값)
  },
};
write('appsscript.json', JSON.stringify(manifest, null, 2) + '\n');

// ── 9. 용량 확인 ─────────────────────────────────────
// Apps Script는 공식 크기 제한이 문서에 없지만, 프로젝트 약 10MB·파일 하나 약 5MB 근처에서 올리기에 실패했다는 보고가 있다.
// 넉넉하게 아래 값을 넘으면 멈춘다 (넘으면 그림 화질을 낮추거나 다른 방법을 찾는다)
const LIMIT_TOTAL = 5 * 1024 * 1024; // src/ 전체
const LIMIT_FILE = 2 * 1024 * 1024;  // 파일 하나
const sizes = fs.readdirSync(SRC).map((f) => [f, fs.statSync(path.join(SRC, f)).size]).sort((a, b) => b[1] - a[1]);
const total = sizes.reduce((sum, [, size]) => sum + size, 0);
const kb = (n) => `${(n / 1024).toFixed(0)}KB`;
console.log(`용량: src/ 전체 ${kb(total)} (파일 ${sizes.length}개), 가장 큰 파일 ${sizes[0][0]} ${kb(sizes[0][1])}`);
if (total > LIMIT_TOTAL || sizes[0][1] > LIMIT_FILE) {
  throw new Error(`용량이 너무 큽니다 (기준: 전체 ${kb(LIMIT_TOTAL)}, 파일 하나 ${kb(LIMIT_FILE)}). 푸시하지 마세요.`);
}

console.log('완료했습니다.');
