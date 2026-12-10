// finale.js: 8~9장 체험 부품
// - offlineTry: 8장 와이파이를 끄고도 대답하는지 해 보기
// - flipCards: 9장 정리 카드가 하나씩 뒤집히기
// - freeLab: 9장 자유 실험실 (조각 / 다음 말 / 온도 탭)

const aiLab = (window.aiLab ??= {});
aiLab.widgets ??= {};

// ── 부품 1: 와이파이를 끄고 해 보기 (선택) ─────────────
aiLab.widgets.offlineTry = (block) => {
  const box = aiLab.make('div', 'play');
  const open = aiLab.makeButton('link-button', block.openLabel, () => {
    // 지금 인터넷에 이어져 있는지 보여 준다
    const net = aiLab.make('p', 'net');
    const showNet = () => {
      net.classList.toggle('off', !navigator.onLine);
      net.textContent = navigator.onLine ? '지금 인터넷: 연결됨' : '지금 인터넷: 끊김';
    };
    showNet();
    // 페이지를 떠나면 더 이상 듣지 않는다
    const watch = new AbortController();
    for (const name of ['online', 'offline']) {
      addEventListener(name, () => (box.isConnected ? showNet() : watch.abort()), { signal: watch.signal });
    }
    const result = aiLab.make('div', 'play-area');
    result.setAttribute('aria-live', 'polite');
    let turn = 0;
    const ask = aiLab.makeButton('btn choice', '{AI}에게 다음 말 물어보기', async () => {
      ask.disabled = true;
      const prompt = block.prompts[turn++ % block.prompts.length];
      try {
        await aiLab.waitFor(result, aiLab.model.languageModel, '{AI:이/가} 머릿속을 준비하고 있어요…');
        const list = await aiLab.waitFor(result, () => aiLab.model.wordCandidates(prompt), '{AI:이/가} 다음 말을 생각하고 있어요…');
        const sentence = aiLab.make('p', 'sentence', `${prompt} `);
        sentence.append(aiLab.make('span', 'blank filled', list[0].word));
        result.replaceChildren(sentence, aiLab.setText(aiLab.make('p', 'reply'), navigator.onLine
          ? '대답했어요! 이번에는 와이파이를 끄고 다시 물어보세요.'
          : '인터넷이 끊겨도 {AI:은/는} 대답할 수 있어요!'));
      } catch (e) {
        console.error(e);
      }
      ask.disabled = false;
    });
    const row = aiLab.make('div', 'choice-row');
    row.append(ask);
    box.replaceChildren(aiLab.setText(aiLab.make('p', 'text'), block.intro), net, row, result);
    aiLab.reveal(box);
  });
  box.append(open);
  return box;
};

// ── 부품 2: 정리 카드 ────────────────────────────────
aiLab.widgets.flipCards = (block, setDone) => {
  const list = aiLab.make('ol', 'flips');
  const cards = block.items.map((text, i) => {
    const card = aiLab.make('li', 'flip');
    const inner = aiLab.make('div', 'flip-inner');
    const front = aiLab.make('div', 'flip-face flip-front', String(i + 1));
    front.setAttribute('aria-hidden', 'true');
    front.style.setProperty('--color', `var(--piece-${(i % 6) + 1})`);
    const back = aiLab.make('div', 'flip-face flip-back');
    back.append(aiLab.make('strong', 'flip-number', String(i + 1)), aiLab.setText(aiLab.make('span'), text));
    back.style.setProperty('--color', `var(--piece-${(i % 6) + 1})`);
    inner.append(front, back);
    card.append(inner);
    list.append(card);
    return card;
  });
  (async () => {
    // 읽을 시간을 두고 하나씩 뒤집는다. 카드를 누르면 바로 뒤집힌다
    for (const card of cards) card.addEventListener('click', () => card.classList.add('open'));
    const quick = aiLab.reducedMotion();
    for (const card of cards) {
      await aiLab.wait(quick ? 0 : 900);
      if (!list.isConnected) return;
      card.classList.add('open');
    }
    await aiLab.wait(quick ? 0 : 600);
    if (list.isConnected) setDone(true);
  })();
  return list;
};

// ── 부품 3: 자유 실험실 ──────────────────────────────
// 세 도구를 탭으로 나눈다. 도구는 3장, 5장, 6장에서 쓴 부품을 그대로 쓴다
const TOOLS = [
  { name: '조각', idea: '조각이 가장 많이 나오는 짧은 문장을 찾아보세요.', make: () => aiLab.widgets.tokenSplitter({ placeholder: '아무 문장이나 적어 보세요' }, () => {}) },
  { name: '다음 말', idea: '{AI:이/가} 엉뚱한 말을 하게 만드는 문장을 찾아보세요.', make: () => aiLab.widgets.wordChain({ start: '우리 학교 급식은', editable: true }, () => {}) },
  { name: '온도', idea: '온도를 바꿔 가장 재미있는 이야기를 만들어 보세요.', make: () => aiLab.widgets.temperature({ prompt: '어느 날 고양이가', editable: true }, () => {}) },
];
aiLab.widgets.freeLab = () => {
  const box = aiLab.make('div', 'lab');
  const tabs = aiLab.make('div', 'lab-tabs');
  tabs.setAttribute('role', 'tablist');
  const panel = aiLab.make('div', 'lab-panel');
  panel.setAttribute('role', 'tabpanel');
  const buttons = TOOLS.map((tool) => {
    const tab = aiLab.makeButton('lab-tab', tool.name, () => {
      for (const other of buttons) other.setAttribute('aria-selected', String(other === tab));
      panel.replaceChildren(aiLab.setText(aiLab.make('p', 'text'), tool.idea), tool.make());
    });
    tab.setAttribute('role', 'tab');
    tabs.append(tab);
    return tab;
  });
  box.append(tabs, panel);
  buttons[0].click();
  return box;
};
