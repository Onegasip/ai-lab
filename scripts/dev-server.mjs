// dev-server.mjs: docs/ 폴더를 내 컴퓨터에서만 보는 간단한 웹 서버
// 실행: npm run dev  → 브라우저에서 http://localhost:8000 열기 (끄기: Ctrl + C)
// (file://로 열면 모듈 스크립트와 fetch가 막히므로 로컬 서버가 필요하다)

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PORT = Number(process.env.PORT) || 8000;
const HOST = '127.0.0.1'; // 내 컴퓨터에서만 접속 가능 (같은 와이파이의 다른 기기에서는 안 보임)
const DOCS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs');

// 확장자별로 브라우저에 알려 줄 파일 종류
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
};

http.createServer((req, res) => {
  // 주소에서 파일 경로를 꺼낸다 (끝이 /이면 index.html)
  let urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (urlPath.endsWith('/')) urlPath += 'index.html';
  const file = path.join(DOCS, urlPath);

  // 안전장치: docs/ 밖의 파일은 보여 주지 않는다
  if (!file.startsWith(DOCS + path.sep)) {
    res.writeHead(403).end('Forbidden');
    return;
  }

  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end(`없는 파일: ${urlPath}`);
      return;
    }
    // 수정한 내용이 바로 보이도록 캐시하지 않게 한다
    res.writeHead(200, {
      'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    res.end(data);
  });
}).listen(PORT, HOST, () => {
  console.log(`docs/ 미리보기: http://localhost:${PORT}  (끄기: Ctrl + C)`);
});
