// 03-nextword.mjs: "다음 말 고르기"용 언어 모델 비교
// 실행: node test/03-nextword.mjs <후보키>     (후보키 목록은 인자 없이 실행하면 나온다)
// 모델 하나만 측정하고 results/nextword-bench.json에 합쳐 저장한다 (메모리 부족·오류가 다른 모델에 번지지 않게).
import { AutoTokenizer, AutoModelForCausalLM } from '@huggingface/transformers';
import { timed, downloadedMB, onnxFilterFor, softmax, topK, lastLogits, saveJSON, loadJSON, round, isBroken } from './lib.mjs';

// ── 후보 모델 ────────────────────────────────────────
// ext: onnx 가중치가 별도 파일(.onnx_data)로 나뉘어 있으면 true
export const CANDIDATES = {
  'smollm2-135m-q4':      { id: 'onnx-community/SmolLM2-135M-ONNX', dtype: 'q4', ext: true, kind: 'base' },
  'smollm2-135m-q8':      { id: 'onnx-community/SmolLM2-135M-ONNX', dtype: 'q8', ext: true, kind: 'base' },
  'kogpt2-sunbyeolsa-q8': { id: 'Sunbyeolsa/kogpt2-ko-onnx', dtype: 'q8', kind: 'base' },
  'kogpt2-coomind-q8':    { id: 'coomind/kogpt2-base-v2-onnx', dtype: 'q8', kind: 'base' },
  'gemma3-270m-it-q4':    { id: 'onnx-community/gemma-3-270m-it-ONNX', dtype: 'q4', ext: true, kind: 'instruct' },
  'gemma3-270m-it-q4f16': { id: 'onnx-community/gemma-3-270m-it-ONNX', dtype: 'q4f16', ext: true, kind: 'instruct' },
  'qwen2.5-0.5b-q4f16':   { id: 'onnx-community/Qwen2.5-0.5B', dtype: 'q4f16', kind: 'base' },
  'qwen2.5-0.5b-q8':      { id: 'onnx-community/Qwen2.5-0.5B', dtype: 'q8', kind: 'base' },
  'qwen2.5-0.5b-it-q4f16':{ id: 'onnx-community/Qwen2.5-0.5B-Instruct', dtype: 'q4f16', kind: 'instruct' },
  'qwen2.5-0.5b-it-q8':   { id: 'onnx-community/Qwen2.5-0.5B-Instruct', dtype: 'q8', kind: 'instruct' },
  'qwen3-0.6b-q4f16':     { id: 'onnx-community/Qwen3-0.6B-ONNX-OPT', dtype: 'q4f16', ext: true, kind: 'base+think' },
};

// 다음 말 후보를 볼 문장 (시나리오 2)
export const PROMPTS = ['오늘 점심으로', '옛날 옛적에', '우리 반 친구들은', '하늘이 갑자기'];

// ── 모델 불러오기 ────────────────────────────────────
export async function loadModel(c) {
  const tok = await AutoTokenizer.from_pretrained(c.id);
  const model = await AutoModelForCausalLM.from_pretrained(c.id, {
    dtype: c.dtype,
    device: 'cpu',
    ...(c.ext ? { use_external_data_format: true } : {}),
  });
  return { tok, model };
}

// 문장을 넣고 마지막 위치의 로짓을 얻는다 (모델 1회 계산)
export async function nextLogits(tok, model, text) {
  const inputs = tok(text);
  const out = await model(inputs);
  return lastLogits(out.logits);
}

/**
 * 다음 토큰 후보 상위 k개와 확률.
 * 토큰 하나가 한글 글자의 일부(바이트 조각)라서 깨져 보이면,
 * 가장 그럴듯한 다음 토큰을 최대 3개 더 붙여서 읽을 수 있는 글자로 완성해 함께 기록한다.
 */
export async function topCandidates(tok, model, text, k = 5) {
  const probs = softmax(await nextLogits(tok, model, text));
  const list = [];
  for (const [id, p] of topK(probs, k)) {
    const token = tok.decode([id], { skip_special_tokens: false });
    const raw = tok.model.vocab?.[id] ?? null;           // 토크나이저 내부 표기 (예: ▁ = 띄어쓰기)
    const item = { token, raw, prob: round(p) };
    if (isBroken(token)) {
      let ids = [id];
      for (let step = 0; step < 3 && isBroken(tok.decode(ids)); step++) {
        const fullIds = [...Array.from(tok.encode(text)), ...ids];
        const out = await model({ input_ids: tensorOf(fullIds), attention_mask: tensorOf(fullIds.map(() => 1)) });
        const l = lastLogits(out.logits);
        let best = 0;
        for (let i = 1; i < l.length; i++) if (l[i] > l[best]) best = i;
        ids.push(best);
      }
      item.completed = tok.decode(ids);   // 이어 붙여 완성한 글자
      item.brokenAlone = true;            // 토큰 하나만으로는 깨진다
    }
    list.push(item);
  }
  return list;
}

// 숫자 배열을 모델 입력 텐서로 만든다
import { Tensor } from '@huggingface/transformers';
export const tensorOf = (arr) => new Tensor('int64', BigInt64Array.from(arr.map(BigInt)), [1, arr.length]);

// ── 단독 실행 (측정) ─────────────────────────────────
const isMain = process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop());
if (isMain) {
  const key = process.argv[2];
  if (!key || !CANDIDATES[key]) {
    console.log('후보키:', Object.keys(CANDIDATES).join(' '));
    process.exit(key ? 1 : 0);
  }
  const c = CANDIDATES[key];
  const entry = { key, ...c, measuredAt: new Date().toISOString() };
  console.log(`== ${key} (${c.id}, ${c.dtype})`);
  try {
    // 1) 첫 로딩: 다운로드(없을 때) + 준비
    const [{ tok, model }, firstMs] = await timed(() => loadModel(c));
    entry.firstLoadMs = firstMs;
    entry.download = downloadedMB(c.id, onnxFilterFor(c.dtype));
    console.log(`  첫 로딩 ${firstMs}ms, 용량 ${entry.download?.mb}MB`);
    await model.dispose();

    // 2) 캐시 로딩: 이미 받은 파일로 다시 준비
    const [loaded, cacheMs] = await timed(() => loadModel(c));
    entry.cacheLoadMs = cacheMs;
    console.log(`  캐시 로딩 ${cacheMs}ms`);
    const m = loaded.model;

    // 3) 1회 계산 시간 (워밍업 1번 뒤 3번 재서 가운데 값)
    await nextLogits(tok, m, PROMPTS[0]);
    const times = [];
    for (let i = 0; i < 3; i++) times.push((await timed(() => nextLogits(tok, m, PROMPTS[0])))[1]);
    entry.forwardMs = times.sort((a, b) => a - b)[1];
    console.log(`  1회 계산 ${entry.forwardMs}ms`);

    // 4) 20토큰 이어 쓰기 속도 (탐욕적: 항상 1등 토큰)
    const inputs = tok(PROMPTS[1]);
    const [gen, genMs] = await timed(() => m.generate({ ...inputs, max_new_tokens: 20, do_sample: false, repetition_penalty: 1.2 }));
    const newIds = Array.from(gen[0].data).slice(inputs.input_ids.dims[1]).map(Number);
    entry.generate20 = { ms: genMs, tokensPerSec: round(newIds.length / (genMs / 1000), 1), text: tok.decode(Array.from(gen[0].data).map(Number), { skip_special_tokens: true }) };
    console.log(`  20토큰 ${genMs}ms → ${entry.generate20.text}`);

    // 5) 문장별 다음 토큰 상위 5개
    entry.top5 = {};
    for (const p of PROMPTS) {
      entry.top5[p] = await topCandidates(tok, m, p);
      console.log(`  "${p}" →`, entry.top5[p].map((x) => `${JSON.stringify(x.completed ?? x.token)}/${x.raw}(${(x.prob * 100).toFixed(1)}%)`).join(', '));
    }
    await m.dispose();
  } catch (e) {
    entry.error = String(e?.message ?? e).slice(0, 500);
    console.log('  오류:', entry.error);
  }
  entry.memoryMB = Math.round(process.memoryUsage().rss / 1e6);

  // 기존 결과에 합쳐 저장
  const all = loadJSON('nextword-bench.json') ?? { results: {} };
  all.results[key] = entry;
  all.updatedAt = new Date().toISOString();
  saveJSON('nextword-bench.json', all);
}
