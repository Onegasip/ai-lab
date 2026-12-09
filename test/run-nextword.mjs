// run-nextword.mjs: 다음 말 후보 모델을 하나씩 따로 측정한다 (하나가 실패해도 다음으로 넘어감)
// 실행: node test/run-nextword.mjs [후보키 ...]   (인자가 없으면 전체)
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { CANDIDATES } from './03-nextword.mjs';

const script = fileURLToPath(new URL('./03-nextword.mjs', import.meta.url));
const keys = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(CANDIDATES);
for (const k of keys) {
  // 모델마다 새 프로세스로 실행, 최대 25분 (다운로드 포함)
  const r = spawnSync(process.execPath, [script, k], { stdio: 'inherit', timeout: 25 * 60 * 1000 });
  if (r.status !== 0) console.log(`!! ${k} 실패 (종료 코드 ${r.status}, 신호 ${r.signal})`);
}
console.log('== 전체 완료');
