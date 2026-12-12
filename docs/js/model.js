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
  received = 0; // 다시 받을 때는 0%부터 센다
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
// 토크나이저 받기에 실패해도 본체는 이어서 받는다. 실패해도 실제로 쓰는 화면에서 다시 시도한다
async function preload() {
  for (const [name, load] of [['토크나이저', tokenizers], ['KoGPT2', languageModel]]) {
    try {
      await load();
    } catch (e) {
      console.warn(`${name} 미리 받기에 실패했습니다. 필요한 화면에서 다시 시도합니다.`, e);
    }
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
// (setTimeout은 창이 가려져 있으면 1초씩 늦어지므로 메시지로 대신한다)
const breathe = () => new Promise((resolve) => {
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = () => { port1.close(); resolve(); };
  port2.postMessage(0);
});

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
const NOT_FOR_KIDS = /자살|살인|살해|죽이|죽여|피살|처형|폭행|전사자|삼풍|세월호|인종차별|요부|기생|매춘|창녀|알몸|나체|술집|샴페인|시체|시신|성폭|성관계|성매매|성추행|성희롱|섹스|강간|마약|음란|포르노|도박|학살|테러|새끼|씨발|지랄|소주|맥주|담배|(^|\s)술(\s|을|이|에|집|$)|대통령|박근혜|이명박|문재인|노무현|김대중|박정희|전두환|윤석열|이재명|김정은|김정일|김일성/;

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

/**
 * 여러 줄의 다음 조각을 한꺼번에 계산한다. 앞에서 계산한 기억(past)을 다시 써서 새 조각만 계산하므로 빠르다.
 * @param {number[][]} rows 줄마다 새로 넣을 조각 번호들 (모든 줄의 길이가 같아야 한다)
 * @param {object|null} past 앞 단계의 기억
 * @param {number} pastLength 기억에 들어 있는 조각 수
 * @param {number} k 줄마다 돌려줄 조각 수
 */
async function nextPieces(rows, past, pastLength, k) {
  const { Tensor } = await library();
  const model = await languageModel();
  const count = rows.length;
  const length = rows[0].length;
  const out = await model({
    input_ids: new Tensor('int64', BigInt64Array.from(rows.flat(), BigInt), [count, length]),
    attention_mask: new Tensor('int64', new BigInt64Array(count * (pastLength + length)).fill(1n), [count, pastLength + length]),
    ...(past ? { past_key_values: past } : {}),
  });
  const size = out.logits.dims[2];
  const tops = rows.map((_, i) => {
    const end = (i + 1) * length * size;
    return topProbs(out.logits.data.subarray(end - size, end), k);
  });
  // 다음 단계에서 쓸 기억을 꺼내 둔다
  const memory = {};
  for (const [key, value] of Object.entries(out)) {
    if (key.startsWith('present')) memory[key.replace('present', 'past_key_values')] = value;
  }
  await breathe();
  return { tops, memory };
}

// 기억에서 필요한 줄만 골라 새 기억을 만든다 (같은 줄을 여러 번 골라도 된다)
async function pickRows(memory, picks) {
  const { Tensor } = await library();
  const result = {};
  for (const [key, value] of Object.entries(memory)) {
    const [, ...shape] = value.dims;
    const size = shape.reduce((a, b) => a * b, 1);
    const data = new Float32Array(size * picks.length);
    picks.forEach((row, i) => data.set(value.data.subarray(row * size, (row + 1) * size), i * size));
    result[key] = new Tensor('float32', data, [picks.length, ...shape]);
  }
  return result;
}

/**
 * 문장 다음에 올 단어 후보 5개를 확률이 큰 순서로 돌려준다.
 * word: 화면에 보여 줄 단어, prob: 실제 확률, share: 후보끼리의 비율(합 1),
 * add: 문장 뒤에 그대로 붙일 글자(띄어쓰기 포함), ends: 이 단어로 문장이 끝나는지
 * chain이 true면(문장 이어 만들기) 이미 나온 단어와 앞 단어에 붙는 조각은 후보에서 뺀다
 */
const candidateCache = new Map();
function wordCandidates(prompt, { chain = false } = {}) {
  const key = `${chain}|${prompt}`;
  if (!candidateCache.has(key)) {
    const promise = inLine(() => findCandidates(prompt, chain));
    candidateCache.set(key, promise);
    promise.catch(() => candidateCache.delete(key));
  }
  return candidateCache.get(key);
}

async function findCandidates(prompt, chain) {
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
  const { tops, memory } = await nextPieces([base], null, 0, FIRST_K);
  const all = tops[0]
    .filter(([id]) => !isSpecial(id) && (isSpaceOnly(id) || !isOnlyPunct(id))) // 문장부호·줄바꿈 후보는 뺀다
    .filter(([id]) => !chain || vocab[id].startsWith(SPACE))
    .map(([id, prob]) => ({ ids: [id], prob }));

  // 아직 단어가 끝나지 않은 후보들을 한 조각씩 함께 늘려 간다
  let growing = all;
  let past = growing.length ? await pickRows(memory, growing.map(() => 0)) : null;
  for (let step = 0; step < MAX_PIECES && growing.length; step++) {
    const result = await nextPieces(growing.map((c) => [c.ids.at(-1)]), past, base.length + step, 1);
    const still = []; // 계속 늘릴 후보의 줄 번호
    growing.forEach((c, i) => {
      const [[next, nextProb]] = result.tops[i];
      const onlySpace = c.ids.every(isSpaceOnly); // 띄어쓰기뿐이면 아직 단어가 시작되지 않았다
      if (isSpecial(next)) return;
      if (!onlySpace && (startsWord(next) || isSpaceOnly(next))) return; // 다음 단어가 시작되면 끝
      if (onlySpace && isOnlyPunct(next) && !isSpaceOnly(next)) return;
      c.ids.push(next);
      c.prob *= nextProb;
      if (!hasBreak(next)) still.push(i); // "졌다."처럼 문장부호가 붙은 조각까지 붙이고 끝
    });
    growing = still.map((i) => growing[i]);
    if (growing.length) past = await pickRows(result.memory, still);
  }

  // 같은 단어끼리 확률을 더한다
  const used = new Set(chain ? prompt.split(/\s+/).map((w) => w.replace(/[\p{P}]+$/u, '')) : []);
  const words = new Map();
  for (const { ids, prob } of all) {
    // 화면용 단어: 줄바꿈 앞까지, 끝의 문장부호·공백은 뗀다
    const line = aiLab.normalJamo(decode(ids)).split('\n')[0].trim();
    const word = line.replace(/[\p{P}\s]+$/u, '');
    if (!word || /\p{S}/u.test(word) || used.has(word) || NOT_FOR_KIDS.test(word)) continue;
    const before = words.get(word);
    const item = { word, prob, bestPath: prob, add: (vocab[ids[0]].startsWith(SPACE) ? ' ' : '') + line, ends: /[.?!]$/.test(line) };
    if (!before) words.set(word, item);
    else if (prob > before.bestPath) words.set(word, { ...item, prob: prob + before.prob });
    else before.prob += prob;
  }
  const list = [...words.values()].sort((x, y) => y.prob - x.prob).slice(0, 5);
  const sum = list.reduce((total, w) => total + w.prob, 0);
  return list.map((w) => ({ ...w, share: w.prob / sum }));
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
      // 문장부호로 시작하는 문장은 읽기 어색하므로 다시 쓴다
      if (text.length >= 4 && !/^[\p{P}\p{S}]/u.test(text.replace(/^['"‘“]/, '')) && !NOT_FOR_KIDS.test(text)) return text;
    }
    return '…';
  });
}

aiLab.model = { preload, tokenizers, languageModel, percent, wordCandidates, continueText };
