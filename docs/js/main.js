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
  // Apps Script에는 그림 파일을 올릴 수 없어서 GitHub Pages에 올린 그림을 불러온다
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
async function loadData(name) {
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

// ── 블록 그리기 ──────────────────────────────────────
// 블록 함수는 (블록 데이터, setDone)을 받아 요소를 돌려준다.
// 학생이 눌러야 하는 블록은 GATES에 있고, 끝나면 setDone(true)를 불러야 아래 내용이 나온다.
const GATES = new Set(['choices', 'chat', 'button', 'widget']);

const BLOCKS = {
  // 큰 제목
  title: (b) => setText(make('h1', 'title'), b.text),
  // 문단
  text: (b) => setText(make('p', 'text'), b.text),
  // 한 줄 강조
  big: (b) => setText(make('p', 'big'), b.text),

  // 그림. 파일이 없으면 점선 상자에 파일 이름과 설명을 보여 준다
  image(b) {
    const box = make('figure', `picture ${b.size === 'small' ? 'picture-small' : ''}`);
    const desc = fillName(b.desc);
    const img = make('img');
    img.alt = desc;
    img.addEventListener('error', () => {
      const empty = make('div', 'picture-empty');
      empty.append(make('strong', '', `img/${b.file}`), make('span', '', desc));
      box.replaceChildren(empty);
    });
    img.src = (isAppsScript() ? CONFIG.IMG_BASE_APPS_SCRIPT : CONFIG.IMG_BASE) + b.file;
    box.append(img);
    return box;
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
        after.replaceChildren(setText(make('p', 'reply'), opt.reply));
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
        nextArea.replaceChildren();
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

let chapters = [];            // scenes.json의 챕터 목록
let current = { c: 0, p: 0 }; // 지금 챕터와 페이지 (0부터 센다)
const visited = new Set();    // 가 본 챕터
let moving = false;           // 페이지가 바뀌는 중인지 (버튼 두 번 눌림 방지)

// 페이지를 떠날 때 실행할 일 (scenes.json의 onNext)
const ACTIONS = {
  preload: () => aiLab.model.preload(),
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
  nextArea.replaceChildren();
  renderBlocks(el, page.blocks, () => {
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

// 챕터 동그라미를 그린다. 가 본 챕터만 누를 수 있다
function renderDots() {
  dots.replaceChildren(...chapters.map((chapter, c) => {
    const dot = make('button', 'dot');
    dot.type = 'button';
    dot.title = `${c + 1}. ${chapter.title}`;
    dot.setAttribute('aria-label', dot.title);
    dot.disabled = !visited.has(c);
    if (c === current.c) {
      dot.classList.add('now');
      dot.setAttribute('aria-current', 'step');
    }
    dot.addEventListener('click', () => go({ c, p: 0 }));
    return dot;
  }));
}

// 다른 페이지로 부드럽게 넘어간다
async function go(target) {
  if (moving) return;
  moving = true;
  document.body.classList.add('leaving');
  await wait(reducedMotion() ? 0 : 220);
  current = target;
  visited.add(current.c);
  try {
    renderDots();
    renderPage();
    stage.focus({ preventScroll: true });
  } finally {
    document.body.classList.remove('leaving');
    moving = false;
  }
}

// ── 시작 ─────────────────────────────────────────────
// 다른 js 파일이 쓰는 기능을 올려 둔다
Object.assign(aiLab, { CONFIG, isAppsScript, loadData, josa, fillName, setText, make, makeButton, wait, reducedMotion, reveal });

try {
  chapters = (await loadData('scenes')).chapters;
  visited.add(0);
  renderDots();
  renderPage();
} catch (e) {
  console.error(e);
  stage.replaceChildren(make('p', 'text', '화면을 불러오지 못했어요. 새로고침해 주세요.'));
}
