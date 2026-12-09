// 06-word-candidates.mjs: "다음 말 고르기" 후보를 글자 조각이 아닌 단어로 만들어 보기 (KoGPT2)
// 실행: node test/06-word-candidates.mjs
// 방법:
//   1) 문장 다음에 올 조각(토큰) 상위 15개를 고른다.
//   2) 조각마다, 단어가 끝날 때까지(다음 조각이 띄어쓰기로 시작하거나 문장부호·줄바꿈이 나올 때까지)
//      가장 확률 높은 조각을 이어 붙인다.
//   3) 단어 확률 = 이어 붙인 조각 확률의 곱. 같은 단어가 여러 번 나오면 확률을 더한다.
//   4) 띄어쓰기만 있는 조각(▁)은 단독 후보로 쓰지 않고, 다음 조각과 합쳐 한 단어로 만든다.
import { CANDIDATES, loadModel, tensorOf } from './03-nextword.mjs';
import { softmax, topK, lastLogits, saveJSON, round } from './lib.mjs';

const LM_KEY = 'kogpt2-sunbyeolsa-q8';
// 대결용 문장 4개 + 바꿀 후보로 시험해 볼 문장들
const BATTLE = ['오늘 점심으로', '옛날 옛적에', '우리 반 친구들은', '하늘이 갑자기'];
const EXTRA = ['비가 와서 우산을', '배가 고파서', '생일 선물로', '겨울이 되면', '강아지가 꼬리를', '아침에 일어나서', '시험이 끝나고', '엄마가 저녁으로'];

const FIRST_K = 15;      // 처음 고를 조각 수
const MAX_PIECES = 5;    // 한 단어에 붙일 최대 조각 수

const { tok, model } = await loadModel(CANDIDATES[LM_KEY]);
const vocab = tok.model.vocab;
const enc = (t) => Array.from(tok.encode(t)).map(Number);
const SPACE = '▁';

// 조각 종류 판별
const isSpaceOnly = (id) => vocab[id] === SPACE;                                  // 띄어쓰기만
const startsWord = (id) => vocab[id]?.startsWith(SPACE) && vocab[id] !== SPACE;   // 새 단어 시작
const isSpecial = (id) => /^<.*>$/.test(vocab[id] ?? '');                          // <unk>, </s> 같은 특수 조각
const hasBreak = (id) => /[\n\p{P}]/u.test(tok.decode([id]));                      // 줄바꿈·문장부호 포함
const isOnlyPunct = (id) => /^[\p{P}\s]*$/u.test(tok.decode([id]));                // 문장부호·공백뿐

// 문장(조각 번호 목록) 다음 조각의 확률
async function nextProbs(ids) {
  const out = await model({ input_ids: tensorOf(ids), attention_mask: tensorOf(ids.map(() => 1)) });
  return softmax(lastLogits(out.logits));
}

async function wordCandidates(prompt, k = 5) {
  const base = enc(prompt);
  const p0 = await nextProbs(base);
  const words = new Map();
  for (const [first, pFirst] of topK(p0, FIRST_K)) {
    if (isSpecial(first) || (!isSpaceOnly(first) && isOnlyPunct(first))) continue;   // 문장부호·줄바꿈 후보는 뺀다
    const ids = [first];
    const pieces = [{ piece: vocab[first], prob: round(pFirst) }];
    let prob = pFirst;
    for (let s = 0; s < MAX_PIECES; s++) {
      const p = await nextProbs([...base, ...ids]);
      const [[nxt, pn]] = topK(p, 1);                       // 가장 확률 높은 다음 조각
      const onlySpace = ids.every(isSpaceOnly);              // 지금까지 띄어쓰기뿐이면 아직 단어가 시작 안 됨
      if (isSpecial(nxt)) break;
      if (!onlySpace && (startsWord(nxt) || isSpaceOnly(nxt))) break;   // 다음 단어가 시작되면 끝
      if (onlySpace && (isOnlyPunct(nxt) && !isSpaceOnly(nxt))) break;
      ids.push(nxt); prob *= pn;
      pieces.push({ piece: vocab[nxt], prob: round(pn) });
      if (hasBreak(nxt)) break;                              // "졌다."처럼 문장부호가 붙은 조각까지 붙이고 끝
    }
    // 화면용 단어: 줄바꿈 앞까지, 끝의 문장부호·공백 제거
    const word = tok.decode(ids).split('\n')[0].replace(/[\p{P}\s]+$/u, '').trim();
    if (!word) continue;
    const prev = words.get(word);
    if (prev) { prev.prob += prob; if (prob > prev.bestPathProb) Object.assign(prev, { pieces, bestPathProb: prob }); }
    else words.set(word, { word, prob, pieces, bestPathProb: prob });
  }
  const list = [...words.values()].sort((a, b) => b.prob - a.prob).slice(0, k);
  // 상위 5개끼리 합이 100%가 되도록 다시 계산한 비율 (화면 막대그래프용)
  const sum = list.reduce((a, b) => a + b.prob, 0);
  return list.map(({ word, prob, pieces }) => ({ word, prob: round(prob, 5), share: round(prob / sum, 3), pieces }));
}

const out = { createdAt: new Date().toISOString(), model: CANDIDATES[LM_KEY].id, method: '조각 확률의 곱, 같은 단어는 합산', battle: {}, extra: {} };
for (const [group, prompts] of [['battle', BATTLE], ['extra', EXTRA]]) {
  for (const p of prompts) {
    out[group][p] = await wordCandidates(p);
    console.log(`${group} "${p}" →`, out[group][p].map((w) => `${w.word}(${(w.prob * 100).toFixed(2)}%)`).join(', '));
  }
}
await model.dispose();
saveJSON('word-candidates.json', out);
