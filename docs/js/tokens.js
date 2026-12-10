// tokens.js: 3장 "조각으로 읽기" 체험 부품
// - tokenSplitter: 학생이 쓴 문장을 KoGPT2 토크나이저로 쪼갠다
// - tokenCompare: 같은 문장을 한국어 AI와 영어 AI가 어떻게 쪼개는지 나란히 보여 준다

const aiLab = (window.aiLab ??= {});
aiLab.widgets ??= {};

const MAX_LENGTH = 30; // 학생이 입력할 수 있는 글자 수 (휴대폰에서도 조각이 한 화면에 들어오는 길이)
const COLORS = 6; // 조각 색 개수 (style.css의 --piece-1 ~ --piece-6)

// ── 쪼개기 ───────────────────────────────────────────
// 토크나이저가 "ㅋ", "ㅠ"를 모양이 다른 옛 자모 글자로 바꾸므로, 화면에는 평소 쓰는 글자로 되돌려 보여 준다
const CONSONANTS = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const normalJamo = (text) => text
  .replace(/[\u1100-\u1112]/g, (ch) => CONSONANTS[ch.charCodeAt(0) - 0x1100])
  .replace(/[\u1161-\u1175]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x1161 + 0x314f));

/**
 * 한국어 AI(KoGPT2): 조각마다 { text, id, gap }을 만든다.
 * 이 토크나이저는 띄어쓰기를 조각 앞의 "▁"로 표시한다. gap이 true면 앞에 띄어쓰기가 있다는 뜻.
 */
function splitKorean(tok, sentence) {
  const ids = Array.from(tok.encode(sentence, { add_special_tokens: false }));
  const raw = tok.model.convert_ids_to_tokens(ids);
  return ids.map((id, i) => {
    const gap = raw[i].startsWith('▁');
    let text = normalJamo(raw[i].replace(/^▁/, ''));
    if (id === tok.model.unk_token_id) text = '?';  // AI가 모르는 글자 (그림 문자 등)
    else if (!text) text = '␣';                     // 띄어쓰기만 있는 조각
    return { text, id, gap: gap && i > 0 };
  });
}

/**
 * 영어 AI(GPT-2): 한글 한 글자를 여러 조각으로 나누므로 조각 하나만 보면 글자가 깨진다(�).
 * 글자가 완성될 때까지 조각을 모아 { text, count, gap } 묶음으로 만든다.
 */
function splitEnglish(tok, sentence) {
  const groups = [];
  let buffer = [];
  for (const id of tok.encode(sentence, { add_special_tokens: false })) {
    buffer.push(id);
    const text = tok.decode(buffer, { clean_up_tokenization_spaces: false });
    if (text.includes('\uFFFD')) continue; // 아직 글자가 완성되지 않음
    groups.push({ text: text.trim() || '␣', count: buffer.length, gap: text.startsWith(' ') });
    buffer = [];
  }
  return groups;
}

// ── 조각 블록 그리기 ─────────────────────────────────
// 조각 하나. 글자가 길수록 블록도 커진다
function makePiece(text, order) {
  const piece = aiLab.make('span', 'piece', text);
  piece.style.setProperty('--len', Math.min([...text].length, 4));
  piece.style.setProperty('--order', order);
  piece.style.setProperty('--color', `var(--piece-${(order % COLORS) + 1})`);
  return piece;
}

// 한국어 AI의 조각 줄. showIds가 true면 블록 아래에 번호를 붙인다
function drawKorean(pieces, showIds) {
  const row = aiLab.make('div', 'pieces');
  pieces.forEach((p, i) => {
    const cell = aiLab.make('span', `cell ${p.gap ? 'gap' : ''}`);
    cell.append(makePiece(p.text, i));
    if (showIds) cell.append(aiLab.make('span', 'piece-id', String(p.id)));
    row.append(cell);
  });
  return row;
}

// 영어 AI의 조각 줄. 여러 조각으로 나뉜 글자는 한 글자를 세로로 잘라 묶어서 보여 준다
function drawEnglish(groups) {
  const row = aiLab.make('div', 'pieces');
  let order = 0;
  for (const g of groups) {
    const cell = aiLab.make('span', `cell ${g.gap ? 'gap' : ''}`);
    if (g.count === 1) {
      cell.append(makePiece(g.text, order++));
    } else {
      const group = aiLab.make('span', 'sliced');
      group.setAttribute('role', 'img');
      group.setAttribute('aria-label', g.text);
      group.style.setProperty('--count', g.count);
      for (let i = 0; i < g.count; i++) {
        const slice = makePiece('', order++);
        slice.classList.add('slice');
        slice.style.setProperty('--index', i);
        slice.append(aiLab.make('span', 'slice-text', g.text));
        group.append(slice);
      }
      cell.append(group, aiLab.make('span', 'slice-label', `${g.count}조각`));
    }
    row.append(cell);
  }
  return row;
}

// 붙어 있던 조각들이 잠깐 떠 있다가 '톡' 하고 떨어지게 한다
async function playSplit(rows) {
  if (!aiLab.reducedMotion()) await aiLab.wait(700);
  for (const row of rows) row.classList.add('split');
  if (aiLab.reducedMotion()) return;
  // 마지막 조각까지 다 떨어질 때까지 기다린다 (style.css의 조각당 지연 시간 50ms와 맞춤)
  const count = Math.max(...rows.map((row) => row.querySelectorAll('.piece').length));
  await aiLab.wait(Math.min(count, 20) * 50 + 450);
}

// ── 토크나이저 기다리기 ──────────────────────────────
// 아직 덜 받았으면 box에 짧은 로딩 문구를 보여 주고, 실패하면 다시 시도 버튼을 보여 준다
async function waitForTokenizers(box) {
  for (;;) {
    // 이미 받아 둔 경우에는 문구가 깜빡이지 않도록 조금 늦게 보여 준다
    const timer = setTimeout(() => {
      box.replaceChildren(aiLab.setText(aiLab.make('p', 'loading'), '{AI:이/가} 쪼갤 준비를 하고 있어요…'));
      aiLab.reveal(box);
    }, 150);
    try {
      return await aiLab.model.tokenizers();
    } catch (e) {
      console.warn('토크나이저를 받지 못했습니다.', e);
      clearTimeout(timer);
      await new Promise((retry) => {
        box.replaceChildren(
          aiLab.make('p', 'loading', '준비물을 받지 못했어요. 인터넷 연결을 확인해 주세요.'),
          aiLab.makeButton('btn choice', '다시 해 보기', retry),
        );
        aiLab.reveal(box);
      });
    } finally {
      clearTimeout(timer);
    }
  }
}

// ── 부품 1: 문장 쪼개기 ──────────────────────────────
aiLab.widgets.tokenSplitter = (block, setDone) => {
  const box = aiLab.make('div', 'splitter');
  const form = aiLab.make('form', 'splitter-form');
  const input = aiLab.make('input', 'splitter-input');
  input.type = 'text';
  input.maxLength = MAX_LENGTH;
  input.placeholder = block.placeholder;
  input.autocomplete = 'off';
  input.setAttribute('aria-label', '쪼갤 문장');
  const submit = aiLab.make('button', 'btn choice', '쪼개기');
  submit.type = 'submit';
  // 입력창 오른쪽 끝에 "0/30"처럼 글자 수를 보여 준다
  const field = aiLab.make('div', 'splitter-field');
  const counter = aiLab.make('span', 'splitter-counter', `0/${MAX_LENGTH}`);
  input.addEventListener('input', () => {
    // 한글을 조합하는 동안에는 잠깐 제한을 넘을 수 있어서, 숫자는 최대값까지만 보여 준다
    const length = Math.min(input.value.length, MAX_LENGTH);
    counter.textContent = `${length}/${MAX_LENGTH}`;
    counter.classList.toggle('full', length === MAX_LENGTH);
  });
  field.append(input, counter);
  form.append(field, submit);
  const result = aiLab.make('div', 'splitter-result');
  result.setAttribute('aria-live', 'polite');

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const sentence = input.value.slice(0, MAX_LENGTH).trim();
    if (!sentence) {
      result.replaceChildren(aiLab.make('p', 'loading', '쪼갤 말을 먼저 적어 주세요.'));
      input.focus();
      return;
    }
    submit.disabled = true;
    const { korean } = await waitForTokenizers(result);
    const pieces = splitKorean(korean, sentence);
    const row = drawKorean(pieces, true);
    const count = aiLab.make('p', 'piece-count', `${pieces.length}조각`);
    count.style.visibility = 'hidden'; // 자리는 잡아 두고, 다 쪼개진 뒤에 보여 준다
    result.replaceChildren(row, count);
    aiLab.reveal(result);
    await playSplit([row]);
    count.style.visibility = '';
    submit.disabled = false;
    setDone(true);
  });

  if (block.openLabel) {
    // 선택 활동: 버튼을 눌러야 펼쳐진다
    const open = aiLab.makeButton('link-button', block.openLabel, () => {
      open.remove();
      box.append(aiLab.setText(aiLab.make('p', 'text'), block.intro), form, result);
      input.focus({ preventScroll: true });
      aiLab.reveal(box);
    });
    box.append(open);
  } else {
    box.append(form, result);
  }
  return box;
};

// ── 부품 2: 두 AI 비교 ───────────────────────────────
aiLab.widgets.tokenCompare = (block, setDone) => {
  const box = aiLab.make('div', 'compare-box');
  (async () => {
    const { korean, english } = await waitForTokenizers(box);
    const koreanPieces = splitKorean(korean, block.text);
    const englishGroups = splitEnglish(english, block.text);
    const sides = [
      { name: '{AI} (한국어 AI)', row: drawKorean(koreanPieces, false), count: koreanPieces.length },
      { name: '영어 AI', row: drawEnglish(englishGroups), count: englishGroups.reduce((sum, g) => sum + g.count, 0) },
    ];
    const compare = aiLab.make('div', 'compare');
    for (const side of sides) {
      const panel = aiLab.make('div', 'compare-side');
      side.countEl = aiLab.make('p', 'piece-count', `${side.count}조각`);
      side.countEl.style.visibility = 'hidden';
      panel.append(aiLab.setText(aiLab.make('p', 'compare-name'), side.name), side.row, side.countEl);
      compare.append(panel);
    }
    box.replaceChildren(compare);
    aiLab.reveal(box);
    await playSplit(sides.map((s) => s.row));
    for (const side of sides) side.countEl.style.visibility = '';
    setDone(true);
  })();
  return box;
};
