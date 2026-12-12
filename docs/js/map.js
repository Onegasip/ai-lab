// map.js: 단어의 지도 체험 부품 (미리 계산한 data/wordmap.json을 쓴다)
// - wordMap: 4장 단어 지도. 단어를 누르면 가장 가까운 이웃 3개가 선으로 이어진다
// - wordHunt: 4장 숨은 단어 찾기. 지도에서 가까우면 "뜨겁다", 멀면 "차갑다"

const aiLab = (window.aiLab ??= {});
aiLab.widgets ??= {};

const GROUP_COLORS = { 동물: 1, 과일: 3, 탈것: 4, 날씨: 5 }; // 종류별 점 색 (style.css의 --piece-번호)
const SVG = 'http://www.w3.org/2000/svg';

/**
 * 지도 하나를 그린다. 상자 크기가 바뀌면 자리를 다시 잡는다.
 * @param {Array} words 지도에 놓을 단어 ({ word, group, x, y })
 * @param {object} options onPick: 단어를 눌렀을 때 할 일, zoom: 단어가 적을 때 빈 곳이 줄도록 여백을 넓게 쓸지
 */
function drawMap(words, { onPick, zoom } = {}) {
  const box = aiLab.make('div', `map ${zoom ? 'map-zoom' : ''}`);
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('aria-hidden', 'true');
  box.append(svg);

  // 점 + 글자 하나가 버튼 하나다
  const spots = new Map();
  words.forEach((w, i) => {
    const el = aiLab.make(onPick ? 'button' : 'span', 'spot');
    if (onPick) {
      el.type = 'button';
      el.addEventListener('click', () => onPick(w.word));
    }
    el.style.setProperty('--color', `var(--piece-${GROUP_COLORS[w.group]})`);
    el.style.setProperty('--order', i);
    el.append(aiLab.make('span', 'spot-dot'), aiLab.make('span', 'spot-name', w.word));
    box.append(el);
    spots.set(w.word, { el, w, x: 0, y: 0 });
  });

  let lines = []; // [{ from, to, label }]
  function drawLines() {
    svg.replaceChildren();
    for (const label of box.querySelectorAll('.map-value')) label.remove();
    for (const { from, to, label } of lines) {
      const a = spots.get(from);
      const b = spots.get(to);
      const line = document.createElementNS(SVG, 'line');
      for (const [key, value] of Object.entries({ x1: a.x, y1: a.y, x2: b.x, y2: b.y })) line.setAttribute(key, value);
      svg.append(line);
      if (label) {
        const tag = aiLab.make('span', 'map-value', label);
        tag.style.left = `${(a.x + b.x) / 2}px`;
        tag.style.top = `${(a.y + b.y) / 2}px`;
        box.append(tag);
      }
    }
  }

  // 좌표(-1~1)를 상자 크기에 맞춘 뒤, 글자가 겹치는 단어끼리 조금씩 밀어낸다
  function place() {
    const W = box.clientWidth;
    const H = box.clientHeight;
    if (!W || !H) return;
    const list = [...spots.values()];
    const size = (key) => {
      const values = words.map((w) => w[key]);
      return [Math.min(...values), Math.max(...values)];
    };
    const [x0, x1] = size('x');
    const [y0, y1] = size('y');
    // 적은 단어를 크게 볼 때는 가로세로 비율을 지켜서 거리가 달라 보이지 않게 한다
    const padX = zoom ? 60 : 30;
    const padY = zoom ? 40 : 18;
    let scaleX = (W - padX * 2) / (x1 - x0);
    let scaleY = (H - padY * 2) / (y1 - y0);
    if (zoom) scaleX = scaleY = Math.min(scaleX, scaleY);
    for (const s of list) {
      s.x = W / 2 + (s.w.x - (x0 + x1) / 2) * scaleX;
      s.y = H / 2 - (s.w.y - (y0 + y1) / 2) * scaleY;
      s.width = s.el.offsetWidth;
      s.height = s.el.offsetHeight;
    }
    for (let round = 0; round < 400; round++) {
      let touching = false;
      for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
        const a = list[i];
        const b = list[j];
        const overX = (a.width + b.width) / 2 + 2 - Math.abs(a.x - b.x);
        const overY = (a.height + b.height) / 2 + 1 - Math.abs(a.y - b.y);
        if (overX <= 0 || overY <= 0) continue;
        touching = true;
        // 덜 겹친 방향으로 반씩 물러난다
        if (overX < overY) {
          const push = (a.x < b.x ? -1 : 1) * overX / 2;
          a.x += push; b.x -= push;
        } else {
          const push = (a.y < b.y ? -1 : 1) * overY / 2;
          a.y += push; b.y -= push;
        }
      }
      for (const s of list) { // 상자 밖으로 나가지 않게
        s.x = Math.min(Math.max(s.x, s.width / 2 + 2), W - s.width / 2 - 2);
        s.y = Math.min(Math.max(s.y, s.height / 2 + 2), H - s.height / 2 - 2);
      }
      if (!touching) break;
    }
    // 그래도 겹치는 단어가 남으면, 하나씩 확인하면서 가장 가까운 빈자리로 옮긴다
    const placed = [];
    const free = (s, x, y) => x >= s.width / 2 + 2 && x <= W - s.width / 2 - 2 && y >= s.height / 2 + 2 && y <= H - s.height / 2 - 2
      && placed.every((o) => Math.abs(o.x - x) >= (o.width + s.width) / 2 || Math.abs(o.y - y) >= (o.height + s.height) / 2);
    for (const s of list) {
      const { x, y } = s;
      search: for (let far = 0; far < Math.max(W, H); far += 3) {
        for (let turn = 0; turn < 24; turn++) {
          const nx = x + far * Math.cos((turn * Math.PI) / 12);
          const ny = y + far * Math.sin((turn * Math.PI) / 12);
          if (free(s, nx, ny)) {
            s.x = nx;
            s.y = ny;
            break search;
          }
        }
      }
      placed.push(s);
    }
    for (const s of list) {
      s.el.style.left = `${s.x}px`;
      s.el.style.top = `${s.y}px`;
    }
    drawLines();
  }
  new ResizeObserver(place).observe(box);
  // 글꼴이 늦게 오면 글자 폭이 달라지므로 다시 놓는다
  document.fonts?.ready.then(place);

  return {
    box,
    spots,
    place,
    // 단어 하나에서 다른 단어들로 선을 긋고, 관계없는 단어는 흐리게 한다
    connect(next, focus) {
      lines = next;
      const linked = new Set(next.flatMap((l) => [l.from, l.to]));
      for (const [word, { el }] of spots) {
        el.classList.toggle('focus', word === focus);
        el.classList.toggle('linked', linked.has(word) && word !== focus);
        el.classList.toggle('dim', !!focus && !linked.has(word));
      }
      drawLines();
    },
  };
}

// 종류별 색 설명
function drawLegend(words) {
  const legend = aiLab.make('p', 'legend');
  for (const group of new Set(words.map((w) => w.group))) {
    const item = aiLab.make('span', 'legend-item', group);
    item.style.setProperty('--color', `var(--piece-${GROUP_COLORS[group]})`);
    legend.append(item);
  }
  return legend;
}

// ── 부품 1: 단어 지도 ────────────────────────────────
// only: 이 단어들만 보여 준다. links: 처음부터 이어 둘 선 [[단어, 단어, 비슷한 정도]]
aiLab.widgets.wordMap = (block, setDone) => {
  const box = aiLab.make('div', 'map-box');
  (async () => {
    const data = await aiLab.waitFor(box, () => aiLab.loadData('wordmap'), '지도를 펼치고 있어요…');
    const words = block.only ? data.words.filter((w) => block.only.includes(w.word)) : data.words;
    const byWord = new Map(data.words.map((w) => [w.word, w]));
    const status = aiLab.make('p', 'map-status');
    status.setAttribute('aria-live', 'polite');
    const map = drawMap(words, {
      zoom: !!block.only,
      onPick: block.only ? null : (word) => {
        const { neighbors } = byWord.get(word);
        map.connect(neighbors.map((to) => ({ from: word, to })), word);
        aiLab.setText(status, `**${word}**의 이웃: ${neighbors.join(', ')}`);
        setDone(true);
      },
    });
    if (block.only) {
      box.replaceChildren(map.box);
      map.connect(block.links.map(([from, to]) => ({ from, to, label: data.similarity[`${from}-${to}`].toFixed(2) })));
    } else {
      aiLab.setText(status, '단어를 하나 눌러 보세요.');
      box.replaceChildren(map.box, status, drawLegend(words));
    }
    map.place();
  })();
  return box;
};

// ── 부품 2: 숨은 단어 찾기 ────────────────────────────
// puzzles: [{ answer: 숨은 단어, show: 처음부터 이름을 보여 줄 단어들 }]
// 이름이 없는 점도 단어 목록에 있는 단어다. 맞히려고 적은 단어가 그중 하나면 이름이 나타난다
aiLab.widgets.wordHunt = (block) => {
  const box = aiLab.make('div', 'map-box');
  (async () => {
    const { words } = await aiLab.waitFor(box, () => aiLab.loadData('wordmap'), '지도를 펼치고 있어요…');
    const byWord = new Map(words.map((w) => [w.word, w]));

    function start(number) {
      const { answer, show } = block.puzzles[number];
      const map = drawMap(words);
      for (const [word, { el }] of map.spots) {
        if (word === answer) {
          el.classList.add('secret');
          el.querySelector('.spot-name').textContent = '?';
        } else if (!show.includes(word)) {
          el.classList.add('nameless');
        }
      }
      const form = aiLab.make('form', 'splitter-form');
      const input = aiLab.make('input', 'splitter-input hunt-input');
      input.type = 'text';
      input.maxLength = 8;
      input.autocomplete = 'off';
      input.placeholder = '어떤 단어일까요?';
      input.setAttribute('aria-label', '숨은 단어');
      const submit = aiLab.make('button', 'btn choice', '확인');
      submit.type = 'submit';
      form.append(input, submit);
      const status = aiLab.setText(aiLab.make('p', 'map-status'), `${number + 1}번째 문제: **?** 자리에 있는 단어를 맞혀 보세요.`);
      status.setAttribute('aria-live', 'polite');

      const finish = (text) => {
        const spot = map.spots.get(answer).el;
        spot.classList.add('found');
        spot.querySelector('.spot-name').textContent = answer;
        map.place();
        aiLab.setText(status, text);
        // 다음 문제가 있으면 입력창 자리에 버튼을 보여 준다
        const more = number + 1 < block.puzzles.length;
        const row = aiLab.make('div', 'choice-row');
        row.append(aiLab.makeButton('btn choice', more ? '다음 문제' : '처음 문제부터 다시', () => start(more ? number + 1 : 0)));
        form.replaceWith(row);
        giveUp.remove();
      };

      let tries = 0;
      const giveUp = aiLab.makeButton('link-button', '정답 보기', () => finish(`숨은 단어는 **${answer}**${aiLab.josa(answer, '이었어요/였어요')}.`));
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const guess = input.value.trim();
        if (!guess) return;
        input.value = '';
        input.focus({ preventScroll: true });
        if (guess === answer) return finish(`정답! 숨은 단어는 **${answer}**${aiLab.josa(answer, '이었어요/였어요')}.`);
        // 지도에 없는 단어도 한 번 해 본 것으로 센다. 세 번 해 보면 입력창 아래 줄에 정답 보기 버튼이 나온다
        if (++tries === 3) form.after(giveUp);
        const target = byWord.get(answer);
        const word = byWord.get(guess);
        if (!word) {
          aiLab.setText(status, `"${guess}"${aiLab.josa(guess, '은/는')} 이 지도에 없는 단어예요. 다른 단어를 적어 보세요.`);
          return;
        }
        // 지도 위 거리로 판정한다 (지도 전체 폭이 약 2)
        const far = Math.hypot(word.x - target.x, word.y - target.y);
        const heat = far < 0.3 ? ['hot', '뜨겁다! 아주 가까워요'] : far < 0.65 ? ['warm', '따뜻하다. 조금 더 가까이'] : ['cold', '차갑다. 멀리 있어요'];
        const spot = map.spots.get(guess).el;
        spot.classList.remove('nameless');
        spot.classList.add(heat[0]);
        map.place();
        aiLab.setText(status, `"${guess}"${aiLab.josa(guess, '은/는')} **${heat[1]}.**`);
      });
      box.replaceChildren(map.box, status, form);
      map.place();
    }
    start(0);
  })();
  return box;
};
