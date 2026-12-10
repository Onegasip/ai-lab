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

// KoGPT2 본체 (약 126MB). 5장부터 쓴다
const languageModel = () => once('languageModel', async () => {
  const { AutoModelForCausalLM } = await library();
  return AutoModelForCausalLM.from_pretrained(KOREAN, { dtype: 'q8', device: 'wasm' });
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

aiLab.model = { preload, tokenizers, languageModel };
