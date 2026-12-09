// check-env.mjs: Transformers.js가 Node에서 제대로 불러와지는지 확인하는 짧은 점검
import { AutoTokenizer, env } from '@huggingface/transformers';
import fs from 'node:fs';

env.cacheDir = new URL('./.cache/', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1'); // 모델을 test/.cache에 저장
const pkg = JSON.parse(fs.readFileSync(new URL('./node_modules/@huggingface/transformers/package.json', import.meta.url)));
console.log('transformers.js', pkg.version, '| cacheDir', env.cacheDir);
const tok = await AutoTokenizer.from_pretrained('Xenova/gpt2');
console.log(tok.tokenize('I love you'));
const ort = await import('onnxruntime-node');
console.log('onnxruntime-node OK', Object.keys(ort).length > 0);
