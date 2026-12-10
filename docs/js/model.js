// model.js: AI 모델 받기
// - 학생 브라우저에서 Transformers.js v3로 실행한다.
// - 실행 장치는 WASM으로 고정한다. WebGPU는 KoGPT2 q8의 결과가 망가지므로 쓰지 않는다 (test/model-test-report.md 6장).
// - 다른 파일에서는 window.aiLab.model로 쓴다.

const aiLab = (window.aiLab ??= {});

const LIBRARY = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1';
const KOREAN = 'Sunbyeolsa/kogpt2-ko-onnx'; // KoGPT2: 한국어 AI
const ENGLISH = 'Xenova/gpt2';              // GPT-2: 영어 AI (토크나이저만 쓴다)

// 한 번 받기 시작한 것은 다시 받지 않도록 기억해 둔다. 실패하면 지워서 다시 시도할 수 있게 한다
const started = new Map();
function once(key, load) {
  if (!started.has(key)) {
    const promise = load();
    started.set(key, promise);
    promise.catch(() => started.delete(key));
  }
  return started.get(key);
}

// Transformers.js 라이브러리
const library = () => once('library', () => import(LIBRARY));

// 토크나이저 2개 (합쳐서 약 6MB). 3장은 이것만 있으면 된다
const tokenizers = () => once('tokenizers', async () => {
  const { AutoTokenizer } = await library();
  const [korean, english] = await Promise.all([
    AutoTokenizer.from_pretrained(KOREAN),
    AutoTokenizer.from_pretrained(ENGLISH),
  ]);
  return { korean, english };
});

let received = 0; // 본체를 받은 정도 (%)
const percent = () => received;

// KoGPT2 본체 (약 126MB). 5장부터 쓴다
const languageModel = () => once('languageModel', async () => {
  const { AutoModelForCausalLM } = await library();
  return AutoModelForCausalLM.from_pretrained(KOREAN, {
    dtype: 'q8',
    device: 'wasm',
    // 모델 파일을 얼마나 받았는지 기억해 둔다 (로딩 문구에 %로 보여 준다)
    progress_callback: (p) => {
      if (p.status === 'progress' && p.file?.endsWith('.onnx')) received = Math.floor(p.progress);
    },
  });
});

// 뒤에서 조용히 미리 받는다. 작은 토크나이저를 먼저, 큰 본체를 나중에 받는다
async function preload() {
  try {
    await tokenizers();
    await languageModel();
    console.log('KoGPT2 준비 완료 (WASM)');
  } catch (e) {
    // 여기서 실패해도 실제로 쓰는 화면에서 다시 시도한다
    console.warn('미리 받기에 실패했습니다. 필요한 화면에서 다시 시도합니다.', e);
  }
}

// ── 계산 순서 지키기 ─────────────────────────────────
// 모델은 한 번에 하나씩만 계산할 수 있으므로 차례대로 줄을 세운다
let line = Promise.resolve();
function inLine(job) {
  const result = line.then(job);
  line = result.catch(() => {});
  return result;
}
// 계산 사이에 화면이 움직일 틈을 준다
const breathe = () => new Promise((resolve) => setTimeout(resolve, 0));

// ── 다음 말 후보 (단어 단위) ──────────────────────────
// test/06-word-candidates.mjs의 방법을 브라우저용으로 옮긴 것
//   1) 다음에 올 조각 상위 15개를 고른다.
//   2) 조각마다 단어가 끝날 때까지 가장 확률 높은 조각을 이어 붙인다.
//   3) 단어 확률 = 이어 붙인 조각 확률의 곱. 같은 단어가 여러 번 나오면 더한다.
//   4) 띄어쓰기만 있는 조각은 다음 조각과 합쳐 한 단어로 만든다.
const FIRST_K = 15;    // 처음 고를 조각 수
const MAX_PIECES = 5;  // 한 단어에 더 붙일 수 있는 조각 수
const SPACE = '▁';

// 어린이에게 보여 주기 알맞지 않은 말. 후보에서는 빼고, 이어 쓴 문장에 나오면 다시 쓴다
const NOT_FOR_KIDS = /자살|살인|살해|시체|시신|성폭|성관계|성매매|성추행|성희롱|섹스|강간|마약|음란|포르노|도박|학살|테러|새끼|씨발|지랄|소주|맥주|담배|(^|\s)술(\s|을|이|에|집|$)|대통령|박근혜|이명박|문재인|노무현|김대중|박정희|전두환|윤석열|이재명|김정은|김정일|김일성/;

// 점수를 확률로 바꾸고, 큰 순서로 k개의 [조각 번호, 확률]을 고른다
function topProbs(logits, k) {
  let max = -Infinity;
  for (const v of logits) if (v > max) max = v;
  let sum = 0;
  const best = [];
  for (let i = 0; i < logits.length; i++) {
    const e = Math.exp(logits[i] - max);
    sum += e;
    if (best.length < k || e > best[best.length - 1][1]) {
      best.push([i, e]);
      best.sort((a, b) => b[1] - a[1]);
      if (best.length > k) best.pop();
    }
  }
  return best.map(([id, e]) => [id, e / sum]);
}

// 조각 번호 목록 뒤에 올 조각 상위 k개
async function nextPieces(ids, k) {
  const { Tensor } = await library();
  const model = await languageModel();
  const tensor = (list) => new Tensor('int64', BigInt64Array.from(list, BigInt), [1, list.length]);
  const { logits } = await model({ input_ids: tensor(ids), attention_mask: tensor(ids.map(() => 1)) });
  const [, length, size] = logits.dims;
  const top = topProbs(logits.data.subarray((length - 1) * size, length * size), k);
  await breathe();
  return top;
}

/**
 * 문장 다음에 올 단어 후보를 확률이 큰 순서로 돌려준다.
 * word: 화면에 보여 줄 단어, prob: 실제 확률, share: 후보끼리의 비율(합 1),
 * add: 문장 뒤에 그대로 붙일 글자(띄어쓰기 포함), ends: 이 단어로 문장이 끝나는지
 */
const candidateCache = new Map();
function wordCandidates(prompt, k = 5) {
  if (!candidateCache.has(prompt)) {
    const promise = inLine(() => findCandidates(prompt));
    candidateCache.set(prompt, promise);
    promise.catch(() => candidateCache.delete(prompt));
  }
  return candidateCache.get(prompt).then((words) => {
    const list = words.slice(0, k);
    const sum = list.reduce((total, w) => total + w.prob, 0);
    return list.map((w) => ({ ...w, share: w.prob / sum }));
  });
}

async function findCandidates(prompt) {
  const { korean: tok } = await tokenizers();
  const vocab = tok.model.vocab;
  const decode = (ids) => tok.decode(ids, { clean_up_tokenization_spaces: false });
  // 조각 종류 구분하기
  const isSpaceOnly = (id) => vocab[id] === SPACE;
  const startsWord = (id) => vocab[id]?.startsWith(SPACE) && vocab[id] !== SPACE;
  const isSpecial = (id) => /^<.*>$/.test(vocab[id] ?? '');
  const hasBreak = (id) => /[\n\p{P}]/u.test(decode([id]));
  const isOnlyPunct = (id) => /^[\p{P}\s]*$/u.test(decode([id]));

  const base = Array.from(tok.encode(prompt), Number);
  const words = new Map();
  for (const [first, firstProb] of await nextPieces(base, FIRST_K)) {
    if (isSpecial(first) || (!isSpaceOnly(first) && isOnlyPunct(first))) continue; // 문장부호·줄바꿈 후보는 뺀다
    const ids = [first];
    let prob = firstProb;
    for (let step = 0; step < MAX_PIECES; step++) {
      const [[next, nextProb]] = await nextPieces([...base, ...ids], 1);
      const onlySpace = ids.every(isSpaceOnly); // 띄어쓰기뿐이면 아직 단어가 시작되지 않았다
      if (isSpecial(next)) break;
      if (!onlySpace && (startsWord(next) || isSpaceOnly(next))) break; // 다음 단어가 시작되면 끝
      if (onlySpace && isOnlyPunct(next) && !isSpaceOnly(next)) break;
      ids.push(next);
      prob *= nextProb;
      if (hasBreak(next)) break; // "졌다."처럼 문장부호가 붙은 조각까지 붙이고 끝
    }
    // 화면용 단어: 줄바꿈 앞까지, 끝의 문장부호·공백은 뗀다
    const line = aiLab.normalJamo(decode(ids)).split('\n')[0].trim();
    const word = line.replace(/[\p{P}\s]+$/u, '');
    if (!word || NOT_FOR_KIDS.test(word)) continue;
    const before = words.get(word);
    const item = { word, prob, bestPath: prob, add: (vocab[first].startsWith(SPACE) ? ' ' : '') + line, ends: /[.?!]$/.test(line) };
    if (!before) words.set(word, item);
    else if (prob > before.bestPath) words.set(word, { ...item, prob: prob + before.prob });
    else before.prob += prob;
  }
  return [...words.values()].sort((a, b) => b.prob - a.prob);
}

// ── 이어 쓰기 (6장 온도) ─────────────────────────────
/**
 * 문장을 이어 쓴다. 온도가 낮으면 흔한 조각만, 높으면 드문 조각도 고른다.
 * 빈 문장이 나오거나 알맞지 않은 말이 나오면 다시 쓴다.
 */
function continueText(prompt, temperature, length = 20) {
  return inLine(async () => {
    const { korean: tok } = await tokenizers();
    const model = await languageModel();
    const inputs = tok(prompt);
    for (let i = 0; i < 6; i++) {
      // top_k: 0 = 모든 조각에서 고르기. 이 값을 넣지 않으면 상위 50개에서만 골라 온도 차이가 줄어든다
      const out = await model.generate({ ...inputs, max_new_tokens: length, do_sample: true, temperature, top_k: 0 });
      await breathe();
      const ids = Array.from(out[0].data, Number).slice(inputs.input_ids.dims[1]);
      const text = aiLab.normalJamo(tok.decode(ids, { skip_special_tokens: true })).replace(/\s+/g, ' ').trim();
      if (text.length >= 4 && !NOT_FOR_KIDS.test(text)) return text;
    }
    return '…';
  });
}

aiLab.model = { preload, tokenizers, languageModel, percent, wordCandidates, continueText };
