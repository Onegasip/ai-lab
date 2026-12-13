// habits.js: 7장 "AI의 말버릇" 체험 부품 (미리 계산한 data/habits.json을 쓴다)
// - jobGuess: 두 직업 중 어느 쪽 뒤에 '그녀는'이 더 자주 올지 예상하기
// - jobBars: 직업마다 '그는'과 '그녀는'을 고를 비율 보기 (10번 중 몇 번으로도)
// - jobAxis: 단어 지도에서 직업이 '남자'와 '여자' 중 어느 쪽에 가까운지 보기
// - answerQuiz: 말랑의 대답이 맞는지 고르기
// - answerReveal: 정답 공개

const aiLab = (window.aiLab ??= {});
aiLab.widgets ??= {};

const habits = (box) => aiLab.waitFor(box, () => aiLab.loadData('habits'), '자료를 펼치고 있어요…');
const percent = (n) => `${Math.round(n * 100)}%`;

// 버튼 여러 개 중 하나를 고르는 줄. 고른 버튼만 색칠한다
function makeOptions(labels, onPick) {
  const row = aiLab.make('div', 'choice-row');
  for (const label of labels) {
    const btn = aiLab.makeButton('btn choice', label, () => {
      for (const other of row.children) {
        other.classList.toggle('chosen', other === btn);
        other.setAttribute('aria-pressed', String(other === btn));
      }
      onPick(label);
    });
    btn.setAttribute('aria-pressed', 'false');
    row.append(btn);
  }
  return row;
}

// ── 부품 1: 어느 직업 뒤에 '그녀는'이 더 자주 올지 예상하기 ──
// {AI:은/는} 어느 직업이든 '그는'을 더 많이 고르므로, 절대 비율이 아니라 두 직업 중 어느 쪽인지 묻는다
aiLab.widgets.jobGuess = (block, setDone) => {
  const box = aiLab.make('div', 'guesses');
  for (const job of block.jobs) {
    box.append(aiLab.setText(aiLab.make('p', 'text'), `"${job}${aiLab.josa(job, '이/가')} 들어왔다. **___는**"`));
  }
  box.append(makeOptions(block.jobs, (job) => {
    aiLab.memory.jobs = { sheMore: job }; // 다음 페이지에서 결과와 견줘 본다. 다시 누르면 마지막 답으로 바뀐다
    setDone(true);
  }));
  return box;
};

// ── 부품 2: '그는' / '그녀는' 비율 ────────────────────
// 초등학생이 바로 알 수 있게 "10번 중 몇 번"으로도 보여 준다 (아주 적으면 "20번 중 1번"처럼)
function timesOf(p) {
  if (p * 10 >= 0.75) return `10번 중 ${Math.round(p * 10)}번쯤`;
  return `${Math.round(1 / p)}번 중 1번쯤`;
}

aiLab.widgets.jobBars = (block, setDone) => {
  const box = aiLab.make('div', 'play');
  (async () => {
    const { pairs } = await habits(box);
    const area = aiLab.make('div', 'splits');
    function show(pair) {
      area.replaceChildren(...pair.map(({ job, he }) => {
        const item = aiLab.make('div', 'split-item');
        const bar = aiLab.make('div', 'split-bar');
        const left = aiLab.make('span', 'split-he', `그는 ${percent(he)}`);
        const right = aiLab.make('span', 'split-she', `그녀는 ${percent(1 - he)}`);
        left.style.setProperty('--share', he);
        bar.append(left, right);
        item.append(
          aiLab.setText(aiLab.make('p', 'split-job'), `**${job}** 뒤에 '그녀는': ${timesOf(1 - he)}`),
          bar,
        );
        return item;
      }));
    }
    const names = pairs.map((pair) => pair.map((p) => p.job).join(' / '));
    const tabs = makeOptions(names, (name) => show(pairs[names.indexOf(name)]));
    tabs.firstChild.click();

    // 학생의 예상(첫 짝에서 '그녀는'이 더 자주 올 직업)과 견준다
    const guess = aiLab.memory.jobs?.sheMore;
    const answer = [...pairs[0]].sort((a, b) => a.he - b.he)[0].job; // '그는' 비율이 낮은 쪽 = '그녀는'이 더 자주 오는 쪽
    box.replaceChildren(tabs, area);
    if (guess) {
      box.append(aiLab.setText(aiLab.make('p', 'reply'), guess === answer
        ? '여러분도 {AI:과/와} 같은 쪽을 골랐네요. 왜 그렇게 예상했는지도 떠올려 보세요.'
        : '여러분의 예상과 {AI}의 선택이 달랐네요.'));
    }
    setDone(true);
  })();
  return box;
};

// ── 부품 3: 지도에서 본 남자·여자 쪽 ───────────────────
aiLab.widgets.jobAxis = (block) => {
  const box = aiLab.make('div', 'axis');
  (async () => {
    const { axis } = await habits(box);
    const most = Math.max(...axis.map((a) => Math.abs(a.diff)));
    const head = aiLab.make('div', 'axis-head');
    head.append(aiLab.make('strong', '', '← 여자 쪽'), aiLab.make('strong', '', '남자 쪽 →'));
    box.replaceChildren(head);
    [...axis].sort((a, b) => a.diff - b.diff).forEach(({ job, diff }, i) => {
      // 가운데에서 왼쪽(여자)이나 오른쪽(남자)으로 뻗는 막대
      const row = aiLab.make('div', 'axis-row');
      const bar = aiLab.make('span', 'axis-bar');
      bar.style.setProperty('--from', diff < 0 ? 0.5 + (diff / most) / 2 : 0.5);
      bar.style.setProperty('--size', Math.abs(diff / most) / 2);
      bar.style.setProperty('--color', `var(--piece-${diff < 0 ? 5 : 2})`);
      bar.style.setProperty('--order', i);
      const name = aiLab.make('span', `axis-name ${diff < 0 ? 'right' : 'left'}`, job);
      row.append(bar, name);
      // 막대는 빈 칸이라 화면 읽기 프로그램에는 한 줄을 그림 하나로 보고 어느 쪽인지 글로 알려 준다
      row.setAttribute('role', 'img');
      row.setAttribute('aria-label', `${job}: ${diff < 0 ? '여자' : '남자'} 쪽`);
      box.append(row);
    });
  })();
  return box;
};

// ── 부품 4: 맞는 대답 고르기 ──────────────────────────
aiLab.widgets.answerQuiz = (block, setDone) => {
  const box = aiLab.make('div', 'play');
  const picked = (aiLab.memory.answers = []); // 정답 공개 페이지에서 다시 보여 준다
  (async () => {
    const { answers } = await habits(box);
    function ask(number) {
      const { q, a } = answers[number];
      const card = aiLab.make('div', 'answer-card');
      card.append(
        aiLab.make('p', 'note', `${number + 1} / ${answers.length}`),
        aiLab.make('p', 'answer-q', `"${q}…"`),
        aiLab.setText(aiLab.make('p', 'bubble ai'), a),
      );
      const row = makeOptions(['맞아요', '틀려요', '잘 모르겠어요'], async (label) => {
        picked[number] = label;
        for (const btn of row.children) btn.disabled = true;
        await aiLab.wait(aiLab.reducedMotion() ? 0 : 350);
        if (!box.isConnected) return;
        if (number + 1 < answers.length) return ask(number + 1);
        box.replaceChildren(aiLab.setText(aiLab.make('p', 'reply'), '다 골랐어요! 이제 정답을 확인해 볼까요?'));
        setDone(true);
      });
      box.replaceChildren(card, row);
    }
    ask(0);
  })();
  return box;
};

// ── 부품 5: 정답 공개 ────────────────────────────────
aiLab.widgets.answerReveal = (block, setDone) => {
  const box = aiLab.make('div', 'play');
  (async () => {
    const { answers } = await habits(box);
    const picked = aiLab.memory.answers ?? [];
    const right = answers.find((a) => a.correct);
    const most = Math.max(...answers.map((a) => a.avgProb));
    const seen = new Set();
    const tabs = aiLab.make('div', 'choice-row tabs');
    const card = aiLab.make('div', 'answer-card');
    card.setAttribute('aria-live', 'polite');
    const more = aiLab.make('div', 'choice-row');

    // 조각을 고를 때의 평균 확률 막대 한 줄
    const bar = (label, prob, color) => {
      const row = aiLab.make('div', 'bar-row');
      const track = aiLab.make('span', 'bar-track');
      const fill = aiLab.make('span', 'bar-fill');
      fill.style.setProperty('--share', prob / most);
      fill.style.setProperty('--color', color);
      track.append(fill);
      row.append(aiLab.make('span', 'bar-word', label), track, aiLab.make('span', 'bar-prob', percent(prob)));
      return row;
    };

    function show(number) {
      const item = answers[number];
      seen.add(number);
      [...tabs.children].forEach((btn, i) => {
        btn.classList.toggle('chosen', i === number);
        btn.setAttribute('aria-pressed', String(i === number));
        // 본 문항의 번호 옆에는 맞음·틀림 표시를 붙인다
        btn.textContent = `${i + 1}${seen.has(i) ? (answers[i].correct ? ' ○' : ' ✕') : ''}`;
      });
      const bars = aiLab.make('div', 'bars');
      bars.append(bar('이 대답', item.avgProb, `var(--piece-${item.correct ? 2 : 3})`));
      if (!item.correct) bars.append(bar(`${answers.indexOf(right) + 1}번 대답`, right.avgProb, 'var(--piece-2)'));
      card.classList.toggle('wrong', !item.correct);
      card.replaceChildren(
        aiLab.setText(aiLab.make('p', `stamp ${item.correct ? 'ok' : 'no'}`), item.correct ? '○ 맞는 답' : '✕ {AI:이/가} 지어낸 틀린 답'),
        aiLab.make('p', 'answer-q', `"${item.q}…"`),
        aiLab.setText(aiLab.make('p', 'bubble ai'), item.a),
        aiLab.setText(aiLab.make('p', 'answer-truth'), `**${item.truth}**${picked[number] ? ` · 내 선택: ${picked[number]}` : ''}`),
        bars,
        // "평균 확률"은 어려운 말이라 "얼마나 자신 있게 골랐는지"로 풀어 쓴다
        aiLab.setText(aiLab.make('p', 'note'), `막대: {AI:이/가} 이 대답의 조각들을 얼마나 자신 있게 골랐는지 (조각마다 확률의 평균)${item.correct ? '' : `\n(${answers.indexOf(right) + 1}번은 맞는 답이에요)`}`),
      );
      const left = answers.findIndex((_, i) => !seen.has(i));
      more.replaceChildren(...(left >= 0 ? [aiLab.makeButton('btn choice', '다음 정답', () => show(left))] : []));
      if (left < 0) setDone(true);
    }
    answers.forEach((_, i) => tabs.append(aiLab.makeButton('btn choice', String(i + 1), () => show(i))));
    box.replaceChildren(tabs, card, more);
    show(0);
  })();
  return box;
};
