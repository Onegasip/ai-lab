// kogpt2-speed.mjs: KoGPT2 변환판 두 개의 20토큰 이어 쓰기 속도를 5번씩 재서 비교한다
import { CANDIDATES, loadModel } from './03-nextword.mjs';
import { timed } from './lib.mjs';
for (const key of ['kogpt2-sunbyeolsa-q8', 'kogpt2-coomind-q8']) {
  const { tok, model } = await loadModel(CANDIDATES[key]);
  const inputs = tok('옛날 옛적에');
  const ms = [];
  for (let i = 0; i < 6; i++) ms.push((await timed(() => model.generate({ ...inputs, max_new_tokens: 20, do_sample: false })))[1]);
  console.log(key, '20토큰(ms):', ms.slice(1).join(', '), '(첫 회 제외)');
  await model.dispose();
}
