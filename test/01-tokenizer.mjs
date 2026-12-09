// 01-tokenizer.mjs: 토크나이저 비교 ("조각 쪼개기" 기능용)
// 실행: node test/01-tokenizer.mjs
// 토크나이저는 모델 본체 없이 tokenizer.json 등 작은 파일만 받는다.
import { AutoTokenizer } from '@huggingface/transformers';
import { timed, downloadedMB, saveJSON, isBroken } from './lib.mjs';

// 비교할 토크나이저 (gpt2가 비교 기준)
const TOKENIZERS = [
  { id: 'Xenova/gpt2', note: '비교 기준 (영어 위주)' },
  { id: 'onnx-community/Qwen2.5-0.5B', note: 'Qwen2.5 계열' },
  { id: 'onnx-community/Qwen3-0.6B-ONNX', note: 'Qwen3 계열' },
  { id: 'Sunbyeolsa/kogpt2-ko-onnx', note: 'KoGPT2 (한국어 전용)' },
  { id: 'onnx-community/gemma-3-270m-it-ONNX', note: 'Gemma 3 (다국어)' },
  { id: 'onnx-community/SmolLM2-135M-ONNX', note: 'SmolLM2 (영어 위주)' },
  { id: 'Xenova/paraphrase-multilingual-MiniLM-L12-v2', note: '임베딩용 (SentencePiece)' },
];

const SENTENCES = ['사랑해', 'I love you', '안녕하세요 오늘은 AI를 배워요'];

/**
 * 사람이 읽을 수 있는 조각으로 묶는다.
 * 바이트 단위 토크나이저는 한글 한 글자(3바이트)를 여러 토큰으로 나누기도 해서,
 * 토큰 하나만 복원하면 "�"가 나온다. 복원이 깨지지 않을 때까지 이웃 토큰을 묶어 한 블록으로 보여 준다.
 */
function readablePieces(tok, ids) {
  const pieces = [];
  let buf = [];
  for (const id of ids) {
    buf.push(id);
    const text = tok.decode(buf, { skip_special_tokens: true, clean_up_tokenization_spaces: false });
    if (!isBroken(text)) { pieces.push({ text, tokenCount: buf.length }); buf = []; }
  }
  if (buf.length) pieces.push({ text: tok.decode(buf), tokenCount: buf.length, broken: true });
  return pieces;
}

const results = [];
for (const { id, note } of TOKENIZERS) {
  console.log(`\n== ${id}`);
  const entry = { id, note };
  try {
    const [tok, loadMs] = await timed(() => AutoTokenizer.from_pretrained(id));
    entry.loadMs = loadMs;
    entry.download = downloadedMB(id, () => false); // 토크나이저 파일만 (onnx 제외)
    entry.vocabSize = tok.model?.vocab?.length ?? tok.model?.tokens_to_ids?.size ?? null;
    entry.sentences = [];
    for (const s of SENTENCES) {
      const [enc, encMs] = await timed(async () => tok.encode(s, { add_special_tokens: false }));
      const ids = Array.from(enc);
      const raw = tok.tokenize(s);                                 // 토크나이저 내부 표기 그대로
      const perToken = ids.map((t) => tok.decode([t]));            // 토큰 하나씩 글자로 복원
      const pieces = readablePieces(tok, ids);                     // 읽을 수 있게 묶은 조각
      const brokenTokens = perToken.filter(isBroken).length;
      entry.sentences.push({ text: s, count: ids.length, ids, raw, perToken, brokenTokens, readable: pieces, encodeMs: encMs });
      console.log(`  "${s}" → ${ids.length}개 | 원문: ${JSON.stringify(raw)} | 하나씩: ${JSON.stringify(perToken)} | 깨짐 ${brokenTokens}`);
    }
  } catch (e) {
    entry.error = String(e?.message ?? e);
    console.log('  오류:', entry.error);
  }
  results.push(entry);
}

saveJSON('tokenizer.json', { createdAt: new Date().toISOString(), sentences: SENTENCES, results });
