// main.js: 설정값 + 장면 엔진
// - data/scenes.json을 읽어서 페이지, 선택지, 반응, 버튼, 챕터 동그라미를 그린다.
// - GitHub Pages(일반 웹)와 Apps Script 두 곳에서 똑같이 동작해야 한다.
// - Apps Script에서는 로컬 js 파일끼리 import할 수 없으므로, window.aiLab에 올려서 함께 쓴다.

const aiLab = (window.aiLab ??= {});

// ── 설정값 (바꿀 일이 있으면 여기만 고친다) ─────────────
const CONFIG = {
  // AI 이름. 여기만 바꾸면 화면 전체의 이름과 조사(은/는, 이/가…)가 함께 바뀐다
  AI_NAME: '말랑',
  // 그림 폴더. 일반 웹에서는 같은 사이트의 img/를 쓴다
  IMG_BASE: 'img/',
  // Apps Script에는 그림 파일을 올릴 수 없어서 build-gas가 그림을 페이지 안에 넣는다 (getImage 참고).
  // 페이지 안에 없는 그림만 아래 GitHub Pages 주소에서 불러온다 (Pages를 올린 뒤에만 보인다)
  IMG_BASE_APPS_SCRIPT: 'https://onegasip.github.io/ai-lab/img/',
};

// ── 실행 환경과 데이터 읽기 ──────────────────────────
/**
 * 지금 Apps Script 웹앱 안에서 실행 중인지 확인한다.
 * 구글 시트 저장처럼 Apps Script 전용 기능은 이 값이 true일 때만 실행한다.
 */
function isAppsScript() {
  return typeof google !== 'undefined' && !!(google.script && google.script.run);
}

/**
 * 미리 계산해 둔 결과 JSON(docs/data/이름.json)을 읽는다.
 * - Apps Script: build-gas가 페이지 안에 <script type="application/json" id="data-이름">으로 넣어 두므로 그걸 읽는다.
 * - GitHub Pages·로컬: data/이름.json 파일을 상대 경로로 가져온다.
 * @param {string} name 확장자(.json)를 뺀 파일 이름
 */
const loadedData = new Map();
function loadData(name) {
  // 한 번 읽은 데이터는 기억해 둔다 (인터넷이 끊겨도 다시 볼 수 있게)
  if (!loadedData.has(name)) {
    const promise = readData(name);
    loadedData.set(name, promise);
    promise.catch(() => loadedData.delete(name));
  }
  return loadedData.get(name);
}

async function readData(name) {
  // 페이지 안에 끼워 넣은 데이터가 있으면 그것을 쓴다 (Apps Script)
  const embedded = document.getElementById(`data-${name}`);
  if (embedded) return JSON.parse(embedded.textContent);

  // 없으면 파일로 가져온다 (GitHub Pages·로컬 서버)
  const res = await fetch(`data/${name}.json`);
  if (!res.ok) throw new Error(`데이터를 불러오지 못했습니다: data/${name}.json (${res.status})`);
  return res.json();
}

// ── 글자 처리 (이름, 조사, 굵은 글씨) ──────────────────
/**
 * 낱말의 받침에 맞는 조사를 고른다.
 * @param {string} word 낱말 (예: "말랑")
 * @param {string} pair "받침 있을 때/없을 때" 순서의 조사 짝 (예: "은/는", "이/가", "과/와", "을/를", "으로/로")
 */
function josa(word, pair) {
  const [withFinal, withoutFinal] = pair.split('/');
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  // 한글이 아니면 받침이 없는 것으로 본다
  if (!(code >= 0 && code <= 11171)) return withoutFinal;
  const final = code % 28; // 0이면 받침 없음, 8이면 ㄹ 받침
  // "으로/로"는 ㄹ 받침일 때도 "로"를 쓴다 (예: 연필로)
  if (final === 8 && withFinal === '으로') return withoutFinal;
  return final ? withFinal : withoutFinal;
}

// {AI} → 이름, {AI:은/는} → 이름 + 맞는 조사
function fillName(text) {
  return text.replace(/\{AI(?::([^}]+))?\}/g, (_, pair) => CONFIG.AI_NAME + (pair ? josa(CONFIG.AI_NAME, pair) : ''));
}

// 글을 요소에 넣는다. **글자**는 굵게 (HTML로 해석하지 않아서 안전하다)
function setText(el, text) {
  el.replaceChildren();
  fillName(text).split('**').forEach((part, i) => {
    if (part) el.append(i % 2 ? make('strong', '', part) : part);
  });
  return el;
}

// 글자 조각을 화면에 보여 줄 때 쓰는 도우미
// 토크나이저가 "ㅋ", "ㅠ"를 모양이 다른 옛 자모 글자로 바꾸므로, 화면에는 평소 쓰는 글자로 되돌려 보여 준다
const CONSONANTS = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const normalJamo = (text) => text
  .replace(/[\u1100-\u1112]/g, (ch) => CONSONANTS[ch.charCodeAt(0) - 0x1100])
  .replace(/[\u1161-\u1175]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x1161 + 0x314f));

// ── 화면 도우미 ──────────────────────────────────────
// 태그와 클래스를 정해 요소를 만든다
function make(tag, className = '', text = '') {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text) el.textContent = text;
  return el;
}

// 누르는 버튼을 만든다
function makeButton(className, label, onClick) {
  const btn = setText(make('button', className), label);
  btn.type = 'button';
  btn.addEventListener('click', onClick);
  return btn;
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// 새로 나온 내용이 화면 밖에 있으면 보이는 곳까지 부드럽게 내려 준다
function reveal(el) {
  requestAnimationFrame(() => el.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' }));
}

/**
 * 준비물(모델, 데이터)이 올 때까지 기다린다.
 * 아직 덜 받았으면 box에 짧은 로딩 문구를 보여 주고, 실패하면 다시 시도 버튼을 보여 준다.
 * @param {Element} box 문구를 보여 줄 곳
 * @param {Function} load 준비물을 주는 함수 (Promise를 돌려준다)
 * @param {string} message 로딩 문구
 */
async function waitFor(box, load, message) {
  for (;;) {
    let showing = null;
    // 이미 받아 둔 경우에는 문구가 깜빡이지 않도록 조금 늦게 보여 준다
    const timer = setTimeout(() => {
      const text = setText(make('p', 'loading'), message);
      box.replaceChildren(text);
      reveal(box);
      // 큰 모델을 받는 중이면 몇 %인지도 보여 준다
      showing = setInterval(() => {
        const percent = load === aiLab.model.languageModel ? aiLab.model.percent() : 0;
        // 다 받은 뒤에도 모델을 여는 데 시간이 걸리므로, 100%에서 멈춘 것처럼 보이지 않게 문구를 바꾼다
        if (percent >= 100) setText(text, '{AI:이/가} 머릿속을 깨우고 있어요…');
        else if (percent) setText(text, `${message} ${percent}%`);
      }, 300);
    }, 150);
    try {
      return await load();
    } catch (e) {
      console.warn('준비물을 받지 못했습니다.', e);
      clearTimeout(timer);
      clearInterval(showing);
      await new Promise((retry) => {
        box.replaceChildren(
          make('p', 'loading', '준비물을 받지 못했어요. 인터넷 연결을 확인해 주세요.'),
          makeButton('btn choice', '다시 해 보기', retry),
        );
        reveal(box);
      });
    } finally {
      clearTimeout(timer);
      clearInterval(showing);
    }
  }
}

// 그림은 한 번 받은 요소를 기억해 두고 다시 쓴다 (페이지를 넘겨도 깜빡이지 않고, 인터넷이 끊겨도 보인다)
const images = new Map();
function getImage(file) {
  const old = images.get(file);
  if (!old || (old.complete && !old.naturalWidth)) { // 처음이거나, 전에 받기에 실패한 그림
    const img = make('img');
    // Apps Script: build-gas가 페이지 안에 넣어 둔 그림(data URI)이 있으면 그것을 쓴다
    const embedded = document.getElementById(`img-${file}`);
    img.src = embedded ? JSON.parse(embedded.textContent) : (isAppsScript() ? CONFIG.IMG_BASE_APPS_SCRIPT : CONFIG.IMG_BASE) + file;
    images.set(file, img);
  }
  return images.get(file);
}

// 다음에 나올 그림과 데이터를 미리 받아 둔다
function preloadAssets() {
  for (const chapter of chapters) for (const page of chapter.pages) for (const b of page.blocks) {
    for (const file of b.files ?? (b.file ? [b.file] : [])) getImage(file);
  }
  for (const name of ['wordmap', 'habits']) loadData(name).catch((e) => console.warn(e));
}

// ── 블록 그리기 ──────────────────────────────────────
// 블록 함수는 (블록 데이터, setDone)을 받아 요소를 돌려준다.
// 학생이 눌러야 하는 블록은 GATES에 있고, 끝나면 setDone(true)를 불러야 아래 내용이 나온다.
const GATES = new Set(['choices', 'chat', 'button', 'widget']);

// ── 학생이 고른 답 기억하기 ──────────────────────────
// choices 블록에 key가 있으면 고른 답을 aiLab.memory[key]에 넣고, 그 답을 쓰는 문장(byChoice)에 알린다
const MEMORY_EVENT = 'ailab-memory';
function remember(key, value) {
  aiLab.memory[key] = value;
  document.dispatchEvent(new CustomEvent(MEMORY_EVENT, { detail: { key } }));
}

/**
 * 고른 답에 따라 바뀌는 문장 (text 블록의 byChoice)
 * byChoice: { key, texts: { 고른 답: 문장 }, default: 고른 답이 없을 때(챕터를 건너뛴 경우) 문장 }
 * 같은 화면에서 선택지를 바꿔 누르면 문장도 바로 바뀐다.
 */
function choiceText(el, { key, texts, default: fallback }) {
  const update = () => setText(el, texts[aiLab.memory[key]] ?? fallback ?? '');
  const onChange = (e) => {
    if (!el.isConnected) document.removeEventListener(MEMORY_EVENT, onChange); // 떠난 페이지의 문장은 더 듣지 않는다
    else if (e.detail.key === key) update();
  };
  document.addEventListener(MEMORY_EVENT, onChange);
  update();
  return el;
}

const BLOCKS = {
  // 큰 제목
  title: (b) => setText(make('h1', 'title'), b.text),
  // 문단. byChoice가 있으면 학생이 고른 답에 따라 문장이 바뀐다
  text: (b) => b.byChoice ? choiceText(make('p', 'text'), b.byChoice) : setText(make('p', 'text'), b.text),
  // 한 줄 강조
  big: (b) => setText(make('p', 'big'), b.text),

  // AI가 하는 말 (말풍선)
  say: (b) => setText(make('p', 'bubble ai say'), b.text),
  // 화면 아래 작은 글씨 (출처 표기)
  credit: (b) => setText(make('p', 'credit'), b.text),
  // 꼭 알려야 하는 짧은 안내 (예: 내려받기 용량). 테두리 있는 작은 상자로 보여 준다
  notice: (b) => setText(make('p', 'notice'), b.text),

  // 그림. 파일이 없으면 점선 상자에 파일 이름과 설명을 보여 준다
  image(b) {
    const box = make('figure', `picture ${b.size === 'small' ? 'picture-small' : ''}`);
    const desc = fillName(b.desc);
    const img = getImage(b.file);
    img.alt = desc;
    const showEmpty = () => {
      const empty = make('div', 'picture-empty');
      empty.append(make('strong', '', `img/${b.file}`), make('span', '', desc));
      box.replaceChildren(empty);
    };
    box.append(img);
    if (img.complete && !img.naturalWidth) showEmpty(); // 이미 받기에 실패한 그림
    else img.addEventListener('error', showEmpty, { once: true });
    return box;
  },

  // 두 방식을 나란히 견주는 표. 칸 제목 위에 그림을 하나씩 둔다
  compareTable(b) {
    const table = make('table', 'compare-table');
    const head = table.createTHead().insertRow();
    head.append(make('td'));
    b.heads.forEach((text, i) => {
      const cell = make('th');
      cell.scope = 'col';
      cell.append(BLOCKS.image({ file: b.files[i], desc: b.descs[i] }), setText(make('span'), text));
      head.append(cell);
    });
    const body = table.createTBody();
    for (const [name, ...cells] of b.rows) {
      const row = body.insertRow();
      const title = make('th', '', name);
      title.scope = 'row';
      row.append(title, ...cells.map((text) => make('td', '', text)));
    }
    return table;
  },

  // 외계어 예시 카드
  cards(b) {
    const list = make('ul', 'cards');
    for (const item of b.items) {
      const card = make('li', 'card');
      card.append(make('strong', 'card-word', item.word), make('span', 'card-meaning', item.meaning));
      list.append(card);
    }
    return list;
  },

  // 선택지. 누르면 바로 아래에 반응이 나오고, 반응 안에 또 선택지가 있을 수 있다
  // key가 있으면 마지막에 고른 답(선택지의 value, 없으면 label)을 기억한다
  choices(b, setDone) {
    const box = make('div', 'choices');
    const row = make('div', 'choice-row');
    const after = make('div', 'reply-area');
    after.setAttribute('aria-live', 'polite');
    box.append(row, after);
    for (const opt of b.options) {
      const btn = makeButton('btn choice', opt.label, () => {
        // 고른 버튼만 색칠한다. 다른 선택지를 다시 눌러 볼 수도 있다
        for (const other of row.children) {
          other.classList.toggle('chosen', other === btn);
          other.setAttribute('aria-pressed', String(other === btn));
        }
        if (b.key) remember(b.key, opt.value ?? opt.label);
        // 반응이 따로 없는 선택지도 있다 (다음 페이지에서 답을 보여 줄 때)
        after.replaceChildren(...(opt.reply ? [setText(make('p', 'reply'), opt.reply)] : []));
        if (opt.options) {
          // 이어지는 선택지까지 골라야 끝난다
          setDone(false);
          after.append(BLOCKS.choices({ options: opt.options }, setDone));
          reveal(after);
        } else {
          reveal(after);
          setDone(true);
        }
      });
      btn.setAttribute('aria-pressed', 'false');
      row.append(btn);
    }
    return box;
  },

  // 미리 준비한 AI 대화. min번 주고받으면 다음 버튼이 나온다
  chat(b, setDone) {
    const box = make('div', 'chat');
    const log = make('div', 'chat-log');
    log.setAttribute('aria-live', 'polite');
    const row = make('div', 'choice-row');
    const bubble = (who, text) => {
      const el = setText(make('p', `bubble ${who}`), text);
      log.append(el);
      log.scrollTop = log.scrollHeight;
      return el;
    };
    bubble('ai', b.greeting);
    let count = 0;
    for (const opt of b.options) {
      const btn = makeButton('btn choice', opt.q, async () => {
        btn.remove(); // 한 번 한 질문은 목록에서 뺀다
        for (const other of row.children) other.disabled = true;
        bubble('me', opt.q);
        // 생각하는 것처럼 점 세 개를 잠깐 보여 준 뒤 대답한다
        const answer = bubble('ai', '…');
        answer.classList.add('typing');
        await wait(700);
        answer.classList.remove('typing');
        setText(answer, opt.a);
        log.scrollTop = log.scrollHeight;
        for (const other of row.children) other.disabled = false;
        if (++count >= b.min) setDone(true);
      });
      row.append(btn);
    }
    box.append(log, row);
    return box;
  },

  // 누르면 다음 블록이 나오는 버튼 (같은 페이지 안에서 한 단계 더 보여 줄 때)
  button(b, setDone) {
    const btn = makeButton('btn choice', b.label, () => {
      btn.disabled = true;
      btn.classList.add('chosen');
      setDone(true);
    });
    const row = make('div', 'choice-row');
    row.append(btn);
    return row;
  },

  // 체험 부품. 실제 내용은 다른 js 파일이 aiLab.widgets에 등록한다 (예: tokens.js)
  widget(b, setDone) {
    const create = aiLab.widgets?.[b.name];
    if (!create) throw new Error(`등록되지 않은 체험 부품입니다: ${b.name}`);
    return create(b, setDone);
  },
};

/**
 * 블록을 위에서부터 그리다가, 학생이 눌러야 하는 블록을 만나면 멈춘다.
 * 그 블록이 끝나면 나머지를 이어서 그리고, 끝까지 그리면 onEnd를 부른다.
 */
function renderBlocks(container, blocks, onEnd) {
  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i];
    if (!BLOCKS[block.type]) throw new Error(`모르는 블록 종류입니다: ${block.type}`);
    if (!GATES.has(block.type)) {
      container.append(BLOCKS[block.type](block));
      continue;
    }
    // 이 블록 다음에 나올 내용이 들어갈 자리
    const rest = make('div', 'rest');
    let opened = false;
    const setDone = (done) => {
      if (done && !opened) {
        opened = true;
        renderBlocks(rest, blocks.slice(i + 1), onEnd);
        if (rest.isConnected && rest.firstElementChild) reveal(rest.firstElementChild);
      } else if (!done && opened) {
        opened = false;
        rest.replaceChildren();
        // 이미 떠난 페이지라면 지금 페이지의 다음 버튼을 건드리지 않는다
        if (container.isConnected) nextArea.replaceChildren();
      }
    };
    container.append(BLOCKS[block.type](block, setDone), rest);
    // 안 해도 되는 블록(optional)은 바로 다음으로 넘어간다
    if (block.optional) setDone(true);
    return;
  }
  onEnd();
}

// ── 장면 엔진 ────────────────────────────────────────
const stage = document.getElementById('stage');
const nextArea = document.getElementById('next-area');
const dots = document.getElementById('dots');
const curtain = document.getElementById('curtain');

let chapters = [];            // scenes.json의 챕터 목록
let current = { c: 0, p: 0 }; // 지금 챕터와 페이지 (0부터 센다)
const visited = new Set();    // 가 본 챕터
let moving = false;           // 페이지가 바뀌는 중인지 (버튼 두 번 눌림 방지)
let pageId = 0;               // 페이지를 그릴 때마다 1씩 늘린다 (떠난 페이지의 늦은 결과를 걸러 낸다)

// 페이지를 떠날 때 실행할 일 (scenes.json의 onNext)
const ACTIONS = {
  preload: () => {
    preloadAssets();
    aiLab.model.preload();
  },
  // 5장 대결과 6장에서 쓸 문장을 미리 계산해 둔다
  warmUpBattle: () => aiLab.warmUp(['강아지가 꼬리를', '비가 와서 우산을', '우리 반 친구들은', '하늘이 갑자기']),
  warmUpStory: () => aiLab.warmUp(['옛날 옛적에']),
};

// 아직 만들지 않은 챕터에 보여 줄 페이지
function comingSoon(c) {
  return {
    blocks: [
      { type: 'big', text: `${c + 1}장 「${chapters[c].title}」` },
      { type: 'text', text: '이 장은 아직 만드는 중이에요.' },
    ],
    next: '처음으로',
    goTo: { c: 0, p: 0 },
  };
}

// 이 페이지 다음에 갈 곳을 정한다
function nextOf(page) {
  if (page.goTo) return page.goTo;
  if (current.p + 1 < chapters[current.c].pages.length) return { c: current.c, p: current.p + 1 };
  return { c: (current.c + 1) % chapters.length, p: 0 };
}

// 페이지 하나를 그린다
function renderPage() {
  const page = chapters[current.c].pages[current.p] ?? comingSoon(current.c);
  const el = make('section', 'page');
  const id = ++pageId;
  nextArea.replaceChildren();
  renderBlocks(el, page.blocks, () => {
    // 앞 페이지의 체험이 늦게 끝난 경우: 지금 페이지의 다음 버튼을 열지 않는다
    if (id !== pageId) return;
    // 모든 블록이 끝나면 다음 페이지 버튼이 나온다
    const next = makeButton('btn next', page.next, () => {
      if (moving) return;
      if (page.onNext) ACTIONS[page.onNext]();
      go(nextOf(page));
    });
    nextArea.replaceChildren(next);
  });
  stage.replaceChildren(el);
  stage.scrollTop = 0;
}

// 챕터 동그라미를 그린다. 아직 안 간 챕터도 눌러서 바로 갈 수 있다 (안 간 챕터는 옅게 보인다)
function renderDots() {
  dots.replaceChildren(...chapters.map((chapter, c) => {
    const dot = make('button', 'dot');
    dot.type = 'button';
    dot.title = `${c + 1}. ${chapter.title}`;
    dot.setAttribute('aria-label', dot.title);
    dot.dataset.n = c + 1; // 동그라미 안에 장 번호를 보여 준다 (style.css)
    if (!visited.has(c)) dot.classList.add('unseen');
    if (c === current.c) {
      dot.classList.add('now');
      dot.setAttribute('aria-current', 'step');
    }
    dot.addEventListener('click', () => {
      if (c === current.c) return; // 지금 장을 다시 누르면 읽던 페이지를 그대로 둔다
      // 첫 화면의 '알아보러 가기'를 건너뛰고 왔어도 그림과 모델을 받기 시작한다 (이미 받는 중이면 다시 받지 않는다)
      if (c > 0) ACTIONS.preload();
      go({ c, p: 0 });
    });
    return dot;
  }));
}

// 지금 위치를 바꾸고 화면을 새로 그린다
function show(target) {
  current = target;
  visited.add(current.c);
  renderDots();
  renderPage();
  stage.focus({ preventScroll: true });
}

// 같은 챕터 안에서 페이지가 바뀔 때: 살짝 옅어졌다가 나타난다
async function turnPage(target) {
  document.body.classList.add('leaving');
  try {
    await wait(reducedMotion() ? 0 : 220);
    show(target);
  } finally {
    document.body.classList.remove('leaving');
  }
}

// 챕터가 바뀔 때: 색깔 막이 화면을 덮고 챕터 제목을 보여 준 뒤 걷힌다
// (시간은 style.css의 .curtain 애니메이션 길이와 맞춘다)
// covered: 처음 열 때처럼 덮는 움직임 없이, 이미 덮인 막에서 시작한다
async function turnChapter(target, { covered = false } = {}) {
  curtain.style.setProperty('--color', `var(--piece-${target.c % 6 + 1})`);
  curtain.className = covered ? 'curtain covered' : 'curtain closing';
  curtain.hidden = false;
  curtain.replaceChildren(
    make('p', 'curtain-number', `${target.c + 1}장`),
    make('p', 'curtain-title', chapters[target.c].title),
  );
  try {
    await wait(covered ? 1200 : 1500);   // (덮기 0.45초 +) 제목 읽는 시간
    show(target);
    curtain.className = 'curtain opening';
    await wait(450);    // 걷히기
  } finally {
    curtain.hidden = true;
    curtain.replaceChildren();
  }
}

// 다른 페이지로 넘어간다. 챕터가 바뀌면 다른 연출을 쓴다
async function go(target) {
  if (moving) return;
  moving = true;
  try {
    // 움직임을 줄이도록 설정한 사람에게는 막을 보여 주지 않는다
    if (target.c !== current.c && !reducedMotion()) await turnChapter(target);
    else await turnPage(target);
  } finally {
    moving = false;
  }
}

// ── 시작 ─────────────────────────────────────────────
// 다른 js 파일이 쓰는 기능을 올려 둔다. memory는 페이지를 넘겨도 기억할 것(학생이 고른 답)을 담는 곳
Object.assign(aiLab, { CONFIG, isAppsScript, loadData, josa, fillName, setText, normalJamo, make, makeButton, wait, reducedMotion, reveal, waitFor, go, remember, memory: {} });

try {
  chapters = (await loadData('scenes')).chapters;
  const first = { c: 0, p: 0 };
  visited.add(0);
  renderDots(); // 막이 덮인 동안에도 아래 챕터 띠가 비어 보이지 않게 먼저 그린다
  if (reducedMotion()) {
    show(first);
  } else {
    // 처음 열 때도 다른 장으로 넘어갈 때처럼 1장 제목 막을 보여 준 뒤 걷는다
    moving = true;
    try {
      await turnChapter(first, { covered: true });
    } finally {
      moving = false;
    }
  }
} catch (e) {
  console.error(e);
  stage.replaceChildren(make('p', 'text', '화면을 불러오지 못했어요. 새로고침해 주세요.'));
}
