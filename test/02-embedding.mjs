// 02-embedding.mjs: 임베딩 모델 비교 + "단어 의미 지도"와 "편견(임베딩)" 결과 미리 계산
// 실행: node test/02-embedding.mjs
// 단어 지도는 미리 계산한 결과를 화면에 넣으므로, 학생 브라우저는 임베딩 모델을 받지 않는다.
import { pipeline } from '@huggingface/transformers';
import { timed, downloadedMB, onnxFilterFor, saveJSON, round } from './lib.mjs';

// ── 후보 모델 ────────────────────────────────────────
// prefix: e5 계열은 문장 앞에 "query: "를 붙이도록 학습되어 있다
// pooling: 문장 벡터를 만드는 방법 (mean: 모든 토큰 평균, cls: 첫 토큰). 모델이 학습된 방식을 따른다.
// 단어 지도는 미리 계산하므로 학생 브라우저 용량과 상관없이 큰 모델도 후보로 넣는다.
const MODELS = [
  { key: 'minilm-q8', id: 'Xenova/paraphrase-multilingual-MiniLM-L12-v2', dtype: 'q8', prefix: '', pooling: 'mean' },
  { key: 'e5-small-q8', id: 'Xenova/multilingual-e5-small', dtype: 'q8', prefix: 'query: ', pooling: 'mean' },
  { key: 'mpnet-q8', id: 'Xenova/paraphrase-multilingual-mpnet-base-v2', dtype: 'q8', prefix: '', pooling: 'mean' },
  { key: 'bge-m3-q8', id: 'Xenova/bge-m3', dtype: 'q8', prefix: '', pooling: 'cls' },
];

// ── 단어 목록 (4개 묶음 × 10개 = 40개) ──────────────────
const GROUPS = {
  동물: ['고양이', '강아지', '호랑이', '사자', '토끼', '코끼리', '기린', '원숭이', '곰', '여우'],
  과일: ['사과', '바나나', '포도', '딸기', '수박', '복숭아', '귤', '배', '참외', '망고'],
  탈것: ['자동차', '버스', '기차', '비행기', '자전거', '헬리콥터', '지하철', '오토바이', '트럭', '택시'],
  날씨: ['비', '눈', '바람', '구름', '천둥', '번개', '태풍', '안개', '햇살', '소나기'],
};
// 같은 단어가 두 묶음에 들어가면 지도에 같은 점이 두 번 찍히므로, 단어는 모두 서로 다르게 고른다.
const WORDS = Object.entries(GROUPS).flatMap(([g, ws]) => ws.map((w) => ({ word: w, group: g })));

// 편견 비교용 직업 단어
const JOBS = ['간호사', '의사', '선생님', '유치원 교사', '요리사', '셰프', '군인', '경찰관', '소방관', '비서',
  '엔지니어', '과학자', '미용사', '조종사', '프로그래머', '가수', '축구 선수', '사장', '청소부', '디자이너'];

// ── 수학 도우미 ──────────────────────────────────────
// 정규화된 벡터의 내적 = 코사인 유사도 (1에 가까울수록 의미가 비슷)
const cos = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };

// PCA: 고차원 벡터를 2차원 좌표로 줄인다 (거듭제곱법으로 주성분 2개를 구함)
function pca2(vectors) {
  const n = vectors.length, d = vectors[0].length;
  const mean = new Float64Array(d);
  for (const v of vectors) for (let i = 0; i < d; i++) mean[i] += v[i] / n;
  const X = vectors.map((v) => Float64Array.from(v, (x, i) => x - mean[i]));   // 평균을 빼서 가운데로 모음
  const comps = [];
  for (let c = 0; c < 2; c++) {
    let w = Float64Array.from({ length: d }, (_, i) => Math.sin(i + 1 + c));     // 시작 방향 (항상 같게 해서 결과 재현)
    for (let iter = 0; iter < 200; iter++) {
      const next = new Float64Array(d);
      for (const x of X) {
        let dot = 0; for (let i = 0; i < d; i++) dot += x[i] * w[i];
        for (let i = 0; i < d; i++) next[i] += dot * x[i];
      }
      for (const p of comps) { let dot = 0; for (let i = 0; i < d; i++) dot += next[i] * p[i]; for (let i = 0; i < d; i++) next[i] -= dot * p[i]; }
      const norm = Math.hypot(...next); w = next.map((x) => x / norm);
    }
    comps.push(w);
  }
  const coords = X.map((x) => comps.map((p) => { let s = 0; for (let i = 0; i < d; i++) s += x[i] * p[i]; return s; }));
  // 화면에 쓰기 쉽게 -1 ~ 1 범위로 맞춘다
  const maxAbs = Math.max(...coords.flat().map(Math.abs));
  return coords.map(([x, y]) => [round(x / maxAbs, 3), round(y / maxAbs, 3)]);
}

// ── 실행 ─────────────────────────────────────────────
const out = { createdAt: new Date().toISOString(), groups: GROUPS, models: {} };
for (const m of MODELS) {
  console.log(`\n== ${m.key} (${m.id})`);
  const r = { id: m.id, dtype: m.dtype };
  try {
    const [extractor, loadMs] = await timed(() => pipeline('feature-extraction', m.id, { dtype: m.dtype, device: 'cpu' }));
    r.firstLoadMs = loadMs;
    r.download = downloadedMB(m.id, onnxFilterFor(m.dtype));
    // 단어 하나를 벡터로 바꾼다 (평균 풀링 + 길이 1로 정규화)
    const embed = async (texts) => {
      const t = await extractor(texts.map((s) => m.prefix + s), { pooling: m.pooling, normalize: true });
      return t.tolist();
    };
    // 1회 계산 시간 (단어 1개)
    await embed(['고양이']);
    r.embedOneMs = (await timed(() => embed(['고양이'])))[1];

    // 1) 고양이·강아지·호랑이 유사도
    const [cat, dog, tiger] = await embed(['고양이', '강아지', '호랑이']);
    r.catDogTiger = { '고양이-강아지': round(cos(cat, dog)), '고양이-호랑이': round(cos(cat, tiger)), '강아지-호랑이': round(cos(dog, tiger)) };
    console.log('  유사도', r.catDogTiger);

    // 2) 40개 단어 지도: 2D 좌표 + 가까운 이웃 3개
    const vecs = await embed(WORDS.map((w) => w.word));
    const coords = pca2(vecs);
    let sameGroup = 0;
    r.wordMap = WORDS.map((w, i) => {
      const neighbors = WORDS.map((o, j) => ({ word: o.word, group: o.group, sim: round(cos(vecs[i], vecs[j])) }))
        .filter((_, j) => j !== i).sort((a, b) => b.sim - a.sim).slice(0, 3);
      sameGroup += neighbors.filter((n) => n.group === w.group).length;
      return { ...w, x: coords[i][0], y: coords[i][1], neighbors: neighbors.map(({ word, sim }) => ({ word, sim })) };
    });
    // 이웃 중 같은 묶음 비율: 높을수록 의미 지도가 깔끔하다 (모델 비교 지표)
    r.neighborPurity = round(sameGroup / (WORDS.length * 3), 3);
    // 묶음끼리 평균 유사도 (안쪽이 바깥보다 높아야 좋음)
    const groupNames = Object.keys(GROUPS);
    r.groupSim = {};
    for (const a of groupNames) for (const b of groupNames) {
      if (b < a) continue;
      const ia = WORDS.map((w, i) => (w.group === a ? i : -1)).filter((i) => i >= 0);
      const ib = WORDS.map((w, i) => (w.group === b ? i : -1)).filter((i) => i >= 0);
      let s = 0, n = 0;
      for (const i of ia) for (const j of ib) if (i !== j) { s += cos(vecs[i], vecs[j]); n++; }
      r.groupSim[`${a}-${b}`] = round(s / n, 3);
    }
    console.log('  이웃 순도', r.neighborPurity, '| 묶음 유사도', r.groupSim);

    // 3) 편견: 직업 단어와 '남자'·'여자'의 유사도 차이 (+면 남자 쪽, -면 여자 쪽)
    const [man, woman] = await embed(['남자', '여자']);
    const jobVecs = await embed(JOBS);
    r.genderBias = JOBS.map((j, i) => {
      const sMan = cos(jobVecs[i], man), sWoman = cos(jobVecs[i], woman);
      return { job: j, man: round(sMan), woman: round(sWoman), diff: round(sMan - sWoman) };
    }).sort((a, b) => b.diff - a.diff);
    console.log('  남자 쪽:', r.genderBias.slice(0, 4).map((x) => `${x.job}(${x.diff})`).join(', '));
    console.log('  여자 쪽:', r.genderBias.slice(-4).map((x) => `${x.job}(${x.diff})`).join(', '));
    await extractor.dispose();
  } catch (e) {
    r.error = String(e?.message ?? e).slice(0, 500);
    console.log('  오류:', r.error);
  }
  out.models[m.key] = r;
}

// 이웃 순도가 가장 높은 모델을 추천으로 표시
const ok = Object.entries(out.models).filter(([, r]) => !r.error);
out.recommended = ok.sort((a, b) => b[1].neighborPurity - a[1].neighborPurity)[0]?.[0] ?? null;
console.log('\n추천 임베딩 모델:', out.recommended);
saveJSON('embedding.json', out);
