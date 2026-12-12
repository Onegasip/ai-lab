// words.js: 다음 말 고르기와 온도 체험 부품 (KoGPT2를 실제로 돌린다)
// - wordBattle: 5장 다음 말 맞히기 대결
// - wordChain: 5장 후보를 눌러 문장 이어 만들기
// - threeWrites: 6장 같은 앞부분을 세 번 이어 쓰기
// - temperature: 6장 온도를 바꿔 가며 세 번 이어 쓰기

const aiLab = (window.aiLab ??= {});
aiLab.widgets ??= {};

const WAIT_MODEL = '{AI:이/가} 머릿속을 준비하고 있어요…'; // 모델을 아직 다 못 받았을 때의 문구
const MAX_PROMPT = 30; // 학생이 쓸 수 있는 글자 수

// 확률을 짧게 적는다 (29.5%, 0.76%, 0.1%보다 작음)
function percentText(p) {
  const n = p * 100;
  if (n < 0.1) return '0.1% 미만';
  return `${n < 1 ? n.toFixed(2) : n.toFixed(1)}%`;
}

/**
 * 후보 막대를 그린다. 막대 길이는 후보끼리의 비율, 작은 글씨는 실제 확률이다.
 * @param {Array} list [{ label, share, prob }]
 * @param {object} options onPick(번호): 막대를 눌렀을 때, mine: 학생이 고른 말
 */
function drawBars(list, { onPick, mine } = {}) {
  const bars = aiLab.make('div', 'bars');
  list.forEach((w, i) => {
    const row = aiLab.make(onPick ? 'button' : 'div', `bar-row ${w.label === mine ? 'mine' : ''}`);
    if (onPick) {
      row.type = 'button';
      row.addEventListener('click', () => onPick(i));
    }
    const track = aiLab.make('span', 'bar-track');
    const fill = aiLab.make('span', 'bar-fill');
    fill.style.setProperty('--share', w.share);
    fill.style.setProperty('--color', `var(--piece-${i + 1})`);
    track.append(fill);
    row.append(aiLab.make('span', 'bar-word', w.label), track, aiLab.make('span', 'bar-prob', percentText(w.prob)));
    bars.append(row);
  });
  return bars;
}
const barsNote = () => aiLab.setText(aiLab.make('p', 'note'), '막대: 후보 5개끼리의 비율 · 숫자: {AI:이/가} 계산한 확률');

// 글자 입력창과 버튼 한 줄을 만든다
function makeForm({ value = '', placeholder, label, button }) {
  const form = aiLab.make('form', 'splitter-form');
  const input = aiLab.make('input', 'splitter-input hunt-input');
  input.type = 'text';
  input.maxLength = MAX_PROMPT;
  input.autocomplete = 'off';
  input.value = value;
  input.placeholder = placeholder;
  input.setAttribute('aria-label', label);
  const submit = aiLab.make('button', 'btn choice', button);
  submit.type = 'submit';
  form.append(input, submit);
  return { form, input, submit };
}

// 뒤에서 미리 계산해 둔다 (결과는 model.js가 기억한다)
aiLab.warmUp = async (prompts) => {
  try {
    for (const prompt of prompts) await aiLab.model.wordCandidates(prompt);
  } catch (e) {
    console.warn('미리 계산하지 못했습니다. 화면에서 다시 시도합니다.', e);
  }
};

// ── 부품 1: 다음 말 맞히기 대결 ───────────────────────
// rounds: [{ text: 문장 앞부분, hints: 골라서 누를 수 있는 말 }]
aiLab.widgets.wordBattle = (block, setDone) => {
  const box = aiLab.make('div', 'play');
  const { rounds } = block;
  let first = 0;  // 1순위와 같았던 횟수
  let inside = 0; // 후보 안에 있었던 횟수

  function start(number) {
    const { text, hints } = rounds[number];
    const count = aiLab.make('p', 'note', `${number + 1} / ${rounds.length}`);
    const sentence = aiLab.make('p', 'sentence', `${text} `);
    const blank = aiLab.make('span', 'blank', '　');
    sentence.append(blank);
    const hintRow = aiLab.make('div', 'choice-row');
    for (const hint of hints) hintRow.append(aiLab.makeButton('btn choice', hint, () => answer(hint)));
    const { form, input } = makeForm({ placeholder: '직접 써도 좋아요', label: '다음에 올 말', button: '이 말로!' });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      // 여러 낱말을 쓰면 첫 낱말만 비교한다
      const word = input.value.trim().split(/\s+/)[0].replace(/[\p{P}]+$/u, '');
      if (word) answer(word);
      else input.focus();
    });
    const area = aiLab.make('div', 'play-area');
    area.append(hintRow, form);
    box.replaceChildren(count, sentence, area);

    let answered = false; // 한 문장에 한 번만 채점한다 (빠르게 두 번 눌러도 점수가 두 번 오르지 않게)
    async function answer(word) {
      if (answered) return;
      answered = true;
      for (const el of area.querySelectorAll('button, input')) el.disabled = true;
      blank.textContent = word;
      blank.classList.add('filled');
      await aiLab.waitFor(area, aiLab.model.languageModel, WAIT_MODEL);
      const list = (await aiLab.waitFor(area, () => aiLab.model.wordCandidates(text), '{AI:이/가} 다음 말을 생각하고 있어요…'))
        .map((w) => ({ ...w, label: w.word }));
      if (!box.isConnected) return;
      const rank = list.findIndex((w) => w.word === word);
      if (rank === 0) first++;
      if (rank > 0) inside++;
      const reply = rank === 0 ? '통했다! 나도 그걸 골랐어.' : rank > 0 ? '오, 나도 그 말을 생각하긴 했어!' : '그건 내가 생각 못 한 말이네!';
      const bubble = aiLab.make('p', 'bubble ai', reply);
      const row = aiLab.make('div', 'choice-row');
      const last = number + 1 === rounds.length;
      row.append(aiLab.makeButton('btn choice', last ? '점수 보기' : '다음 문장', last ? finish : () => start(number + 1)));
      area.replaceChildren(drawBars(list, { mine: word }), barsNote(), bubble, row);
    }
  }

  // 네 문장을 마치면 점수를 보여 준다
  function finish() {
    const miss = rounds.length - first - inside;
    const score = aiLab.make('div', 'score');
    for (const [label, n] of [['1순위와 통한 말', first], ['후보 안에 있던 말', inside], ['{AI:이/가} 생각 못 한 말', miss]]) {
      const item = aiLab.make('div', 'score-item');
      item.append(aiLab.make('strong', 'score-number', String(n)), aiLab.setText(aiLab.make('span'), label));
      score.append(item);
    }
    box.replaceChildren(aiLab.setText(aiLab.make('p', 'big'), `${rounds.length}번 중 ${first}번 통했어요!`), score);
    setDone(true);
  }
  start(0);
  // 학생이 고르는 동안 네 문장을 미리 계산해 둔다
  aiLab.warmUp(rounds.map((r) => r.text));
  return box;
};

// ── 부품 2: 후보를 눌러 문장 만들기 ────────────────────
// start: 시작하는 말, editable: 시작하는 말을 학생이 바꿀 수 있는지 (자유 실험실)
const MAX_PICKS = 12; // 이만큼 이으면 문장이 안 끝나도 멈춘다
aiLab.widgets.wordChain = (block, setDone) => {
  const box = aiLab.make('div', 'play');
  const sentence = aiLab.make('p', 'sentence chain');
  sentence.setAttribute('aria-live', 'polite');
  const area = aiLab.make('div', 'play-area');
  let turn = 0; // 새로 시작하면 앞서 하던 계산 결과는 버린다

  async function start(begin) {
    const mine = ++turn;
    let text = begin;
    let picks = 0;
    sentence.replaceChildren(aiLab.make('strong', '', begin));
    area.replaceChildren();
    await aiLab.waitFor(area, aiLab.model.languageModel, WAIT_MODEL);

    async function step() {
      area.classList.add('busy');
      for (const btn of area.querySelectorAll('button')) btn.disabled = true;
      // 막대가 이미 있으면 그 자리에서 흐리게 두고, 처음이면 문구를 보여 준다
      const load = () => aiLab.model.wordCandidates(text, { chain: true });
      const list = area.querySelector('.bars') ? await load() : await aiLab.waitFor(area, load, '{AI:이/가} 다음 말을 생각하고 있어요…');
      if (mine !== turn || !box.isConnected) return;
      area.classList.remove('busy');
      if (!list.length) return end();
      const row = aiLab.make('div', 'choice-row');
      if (picks) row.append(aiLab.makeButton('link-button', '처음부터 다시', () => start(begin)));
      area.replaceChildren(drawBars(list.map((w) => ({ ...w, label: w.add.trim() })), { onPick: (i) => pick(list[i]) }), barsNote(), row);
    }
    function pick(w) {
      if (w.add.startsWith(' ')) sentence.append(' ');
      const piece = aiLab.make('span', 'chain-piece', w.add.trim());
      piece.style.setProperty('--color', `var(--piece-${(picks % 6) + 1})`);
      sentence.append(piece);
      text += w.add;
      if (++picks >= 3) setDone(true);
      if (w.ends || picks >= MAX_PICKS) end(w.ends);
      else step().catch(fail);
    }
    function end(done) {
      setDone(true);
      const row = aiLab.make('div', 'choice-row');
      row.append(aiLab.makeButton('btn choice', '새 문장 만들기', () => start(begin)));
      area.replaceChildren(aiLab.make('p', 'reply', done ? '문장 하나가 완성됐어요!' : '여기까지 이어 봤어요!'), row);
    }
    await step();
  }
  function fail(e) {
    console.error(e);
    area.classList.remove('busy');
    area.replaceChildren(aiLab.make('p', 'loading', '계산하다가 문제가 생겼어요.'), aiLab.makeButton('btn choice', '다시 하기', () => start(block.start).catch(fail)));
  }

  if (block.editable) {
    const { form, input } = makeForm({ value: block.start, placeholder: '시작하는 말', label: '시작하는 말', button: '시작' });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const begin = input.value.trim();
      if (begin) start(begin).catch(fail);
    });
    box.append(form);
  }
  box.append(sentence, area);
  start(block.start).catch(fail);
  return box;
};

// ── 세 번 이어 쓰기 (6장) ────────────────────────────
// 종이 세 장을 만들고, 온도에 맞춰 차례로 채운다
function makePapers() {
  const papers = aiLab.make('div', 'papers');
  papers.setAttribute('aria-live', 'polite');
  return papers;
}
async function writeThree(papers, status, prompt, temperature) {
  const sheets = [1, 2, 3].map(() => aiLab.make('p', 'paper waiting'));
  papers.replaceChildren(...sheets);
  await aiLab.waitFor(status, aiLab.model.languageModel, WAIT_MODEL);
  for (const [i, sheet] of sheets.entries()) {
    if (!papers.isConnected) return; // 다른 페이지로 넘어갔으면 그만 쓴다
    status.replaceChildren(aiLab.setText(aiLab.make('p', 'loading'), `{AI:이/가} 쓰는 중… (${i + 1}/3)`));
    const text = await aiLab.model.continueText(prompt, temperature);
    sheet.classList.remove('waiting');
    sheet.append(aiLab.make('strong', '', prompt), ` ${text}${/[.?!]$/.test(text) ? '' : '…'}`);
  }
  status.replaceChildren();
}

// ── 부품 3: 세 번 쓰기 ───────────────────────────────
aiLab.widgets.threeWrites = (block, setDone) => {
  const box = aiLab.make('div', 'play');
  const papers = makePapers();
  const status = aiLab.make('div', 'play-status');
  const button = aiLab.makeButton('btn choice', '세 번 쓰기', async () => {
    button.disabled = true;
    try {
      await writeThree(papers, status, block.prompt, block.temperature);
      button.textContent = '다시 세 번 쓰기';
      setDone(true);
    } catch (e) {
      console.error(e);
      // 다 못 쓴 빈 종이는 치우고, 오류 문구와 함께 버튼도 다시 보여 준다 (버튼이 사라지면 다시 해 볼 수 없다)
      for (const sheet of papers.querySelectorAll('.paper.waiting')) sheet.remove();
      status.replaceChildren(aiLab.make('p', 'loading', '쓰다가 문제가 생겼어요. 다시 눌러 주세요.'), button);
    }
    button.disabled = false;
  });
  status.append(button);
  // 쓰는 동안에는 버튼 자리에 진행 상황을, 다 쓰면 다시 버튼을 보여 준다
  new MutationObserver(() => { if (!status.firstChild) status.append(button); }).observe(status, { childList: true });
  box.append(papers, status);
  return box;
};

// ── 부품 4: 온도 ─────────────────────────────────────
const TEMPERATURES = [
  // 결과는 주사위라서 매번 달라진다. 그래서 "~하기 쉬워요"처럼 경향으로 설명한다
  { value: 0.2, name: '낮게', note: '흔한 말이 뽑히기 쉬워서 비슷한 문장이 자주 나와요. 막대도 1등만 길어졌어요.' },
  { value: 0.8, name: '중간', note: '조금씩 다른, 그럴듯한 문장이 나오기 쉬워요.' },
  { value: 1.6, name: '높게', note: '드문 말도 자주 뽑혀서 엉뚱하거나 뜻을 알기 어려운 문장이 나오기 쉬워요. 막대 길이가 비슷해졌어요.' },
];
aiLab.widgets.temperature = (block, setDone) => {
  const box = aiLab.make('div', 'play temperature');
  let prompt = block.prompt;
  let chosen = TEMPERATURES[block.editable ? 1 : 0];
  let busy = false;
  const tried = new Set(); // 세 번 쓰기를 해 본 온도

  // 온도 단계 버튼
  const row = aiLab.make('div', 'choice-row steps');
  const steps = TEMPERATURES.map((t) => {
    const btn = aiLab.makeButton('btn choice', `${t.name} ${t.value}`, () => {
      chosen = t;
      papers.replaceChildren();
      note.textContent = '';
      update();
    });
    row.append(btn);
    return btn;
  });
  const barArea = aiLab.make('div', 'play-area');
  const papers = makePapers();
  const note = aiLab.make('p', 'map-status');
  const status = aiLab.make('div', 'play-status');
  const write = aiLab.makeButton('btn choice', '세 번 쓰기', async () => {
    lock(true);
    note.textContent = '';
    try {
      await writeThree(papers, status, prompt, chosen.value);
      tried.add(chosen);
      if (!block.editable) {
        // 자유 실험실에서는 설명을 붙이지 않는다
        // 온도 두 개 이상을 견주어 봐야 다음으로 간다 (한 온도만 보면 차이를 알 수 없다)
        note.textContent = tried.size >= 2 ? chosen.note : `${chosen.note} 이번엔 다른 온도도 눌러 보세요.`;
      }
      if (block.editable || tried.size >= 2) setDone(true);
    } catch (e) {
      console.error(e);
      for (const sheet of papers.querySelectorAll('.paper.waiting')) sheet.remove();
      note.textContent = '쓰다가 문제가 생겼어요. 다시 눌러 주세요.';
    }
    lock(false);
  });

  // 쓰는 동안에는 온도도 바꿀 수 없게 잠근다
  function lock(on) {
    busy = on;
    for (const btn of [...steps, ...box.querySelectorAll('form button')]) btn.disabled = on;
    if (!on) status.replaceChildren(write);
  }

  // 온도에 맞춰 첫 단어 후보 막대를 다시 그린다
  let words = null;
  function update() {
    steps.forEach((btn, i) => {
      const on = TEMPERATURES[i] === chosen;
      btn.classList.toggle('chosen', on);
      btn.setAttribute('aria-pressed', String(on));
    });
    if (!words) return;
    // 확률을 (1 / 온도) 제곱하면 온도를 적용한 비율이 된다
    const powered = words.map((w) => w.prob ** (1 / chosen.value));
    const sum = powered.reduce((a, b) => a + b, 0);
    const shares = powered.map((p) => p / sum);
    const fills = barArea.querySelectorAll('.bar-fill');
    if (fills.length === words.length) {
      // 막대가 이미 있으면 길이만 부드럽게 바꾼다
      fills.forEach((el, i) => el.style.setProperty('--share', shares[i]));
      barArea.querySelectorAll('.bar-prob').forEach((el, i) => { el.textContent = `${Math.round(shares[i] * 100)}%`; });
    } else {
      // 막대는 후보 5개끼리만 견준 것이고, 실제로 쓸 때는 5개 밖의 말도 뽑힌다는 것을 알려 준다
      barArea.replaceChildren(
        drawBars(words.map((w, i) => ({ label: w.word, share: shares[i], prob: w.prob }))),
        aiLab.make('p', 'note', '첫 단어 후보 5개끼리의 비율 · 온도가 높을수록 이 5개 밖의 말도 자주 뽑혀요'),
      );
      update();
    }
  }
  async function loadWords() {
    words = null;
    const now = prompt;
    await aiLab.waitFor(barArea, aiLab.model.languageModel, WAIT_MODEL);
    const list = await aiLab.waitFor(barArea, () => aiLab.model.wordCandidates(now), '{AI:이/가} 후보를 고르고 있어요…');
    if (now !== prompt) return;
    words = list;
    barArea.replaceChildren();
    update();
  }

  if (block.editable) {
    const { form, input } = makeForm({ value: prompt, placeholder: '시작하는 말', label: '시작하는 말', button: '바꾸기' });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (busy || !input.value.trim()) return;
      prompt = input.value.trim();
      papers.replaceChildren();
      note.textContent = '';
      loadWords().catch(console.error);
    });
    box.append(form);
  }
  status.append(write);
  box.append(row, barArea, status, papers, note);
  update();
  loadWords().catch(console.error);
  return box;
};
