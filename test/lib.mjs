// lib.mjs: 모든 테스트 스크립트가 같이 쓰는 도우미 함수 모음
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { env } from '@huggingface/transformers';

// ── 경로 ─────────────────────────────────────────────
export const TEST_DIR = path.dirname(fileURLToPath(import.meta.url));
export const CACHE_DIR = path.join(TEST_DIR, '.cache');      // 내려받은 모델 (git 제외)
export const RESULTS_DIR = path.join(TEST_DIR, 'results');   // 결과 JSON (git에 올림)

// 모델을 test/.cache에 저장하고, 로컬 모델 폴더는 쓰지 않는다 (항상 Hugging Face에서 받음)
env.cacheDir = CACHE_DIR + path.sep;
env.allowLocalModels = false;

// ── 시간 재기 ────────────────────────────────────────
// 함수를 실행하고 [결과, 걸린 시간(ms)]을 돌려준다
export async function timed(fn) {
  const t0 = performance.now();
  const result = await fn();
  return [result, Math.round(performance.now() - t0)];
}

// ── 용량 재기 ────────────────────────────────────────
// 캐시에서 해당 모델 폴더의 파일 용량(MB)을 센다.
// onnxFilter: 이번 dtype에 해당하는 onnx 파일만 고르는 함수 (같은 모델의 다른 dtype 파일은 빼고 센다)
export function downloadedMB(modelId, onnxFilter = () => true) {
  const dir = path.join(CACHE_DIR, ...modelId.split('/'));
  if (!fs.existsSync(dir)) return null;
  let bytes = 0;
  const files = [];
  const walk = (d) => {
    for (const f of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, f.name);
      if (f.isDirectory()) { walk(p); continue; }
      const rel = path.relative(dir, p).replace(/\\/g, '/');
      // onnx 폴더 안의 파일은 이번 dtype 것만 센다
      if (rel.startsWith('onnx/') && !onnxFilter(rel)) continue;
      bytes += fs.statSync(p).size;
      files.push(rel);
    }
  };
  walk(dir);
  return { mb: +(bytes / 1e6).toFixed(1), files };
}

// dtype에 맞는 onnx 파일 이름 끝부분 (transformers.js v3 규칙)
const DTYPE_SUFFIX = { fp32: '', fp16: '_fp16', q8: '_quantized', int8: '_int8', uint8: '_uint8', q4: '_q4', q4f16: '_q4f16', bnb4: '_bnb4' };
// 예: dtype q4 → "model_q4.onnx", "model_q4.onnx_data"만 고르는 함수
export function onnxFilterFor(dtype) {
  const suf = DTYPE_SUFFIX[dtype] ?? '';
  return (rel) => new RegExp(`^onnx/[a-z_]+?${suf}\\.onnx(_data(_\\d+)?)?$`).test(rel)
    && !(suf === '' && /_(fp16|quantized|int8|uint8|q4|q4f16|bnb4)\.onnx/.test(rel));
}

// ── 확률 계산 ────────────────────────────────────────
// 로짓(점수) 배열을 확률로 바꾼다 (softmax). temperature로 나눈 뒤 계산한다.
export function softmax(logits, temperature = 1) {
  let max = -Infinity;
  for (const v of logits) if (v / temperature > max) max = v / temperature;
  const exps = new Float64Array(logits.length);
  let sum = 0;
  for (let i = 0; i < logits.length; i++) { exps[i] = Math.exp(logits[i] / temperature - max); sum += exps[i]; }
  for (let i = 0; i < exps.length; i++) exps[i] /= sum;
  return exps;
}

// 확률이 큰 순서로 k개의 [토큰 번호, 확률]을 고른다
export function topK(probs, k) {
  const best = [];
  for (let i = 0; i < probs.length; i++) {
    if (best.length < k || probs[i] > best[best.length - 1][1]) {
      best.push([i, probs[i]]);
      best.sort((a, b) => b[1] - a[1]);
      if (best.length > k) best.pop();
    }
  }
  return best;
}

// 텐서의 마지막 위치 로짓을 일반 배열로 꺼낸다 (logits 모양: [1, 글자수, 어휘수])
export function lastLogits(logitsTensor) {
  const [, seq, vocab] = logitsTensor.dims;
  const data = logitsTensor.data;
  const out = new Float32Array(vocab);
  const start = (seq - 1) * vocab;
  for (let i = 0; i < vocab; i++) out[i] = Number(data[start + i]); // fp16 모델도 숫자로 바꿔 담는다
  return out;
}

// ── 결과 저장 ────────────────────────────────────────
export function saveJSON(name, data) {
  fs.mkdirSync(RESULTS_DIR, { recursive: true });
  const file = path.join(RESULTS_DIR, name);
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n', 'utf8');
  console.log(`저장: test/results/${name}`);
}

// 결과 JSON을 읽는다 (없으면 null)
export function loadJSON(name) {
  const file = path.join(RESULTS_DIR, name);
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
}

// 소수점 자리 맞추기
export const round = (x, d = 4) => +Number(x).toFixed(d);

// 깨진 글자(바이트 조각) 표시 문자가 들어 있는지
export const isBroken = (s) => s.includes('�');
