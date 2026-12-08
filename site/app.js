// 화면 흐름: 질문 4개 → 결과 → 상세. 모든 판정은 이 브라우저 안에서 한다.
import { matchItem, regionsFrom, supportKind, sortResults, audienceOf } from './match.js';
import { splitText, typeLabel, applyLinks, contacts } from './format.js';
import { periodStatus } from './period.js';
import { encodeState, decodeState, viewOf } from './state.js';
import { TAG_SECTIONS, INCOME_OPTIONS, MEDIAN_INCOME } from './codes.js';

const app = document.getElementById('app');
const STEPS = ['region', 'age', 'tags', 'income'];
const PAGE_SIZE = 30;

let items = [];
let regions = {};
let answers = {};
let currentView = null;

// 결과 화면에서 보던 자리: 고른 분야, 펼친 개수, 스크롤 위치.
// 카드에 들어갔다 나와도, 새로 고침해도 그대로 돌아오게 이 기기에만 잠깐 기억한다.
const PLACE_KEY = 'jw-place';
const freshPlace = (key) => ({ key, tab: 'p', filter: null, shown: PAGE_SIZE, y: 0, x: 0 });
let place = freshPlace(null);
try {
  const saved = JSON.parse(sessionStorage.getItem(PLACE_KEY) ?? 'null');
  if (saved && typeof saved === 'object' && typeof saved.key === 'string') {
    place = {
      key: saved.key,
      tab: saved.tab === 'b' ? 'b' : 'p',
      filter: typeof saved.filter === 'string' ? saved.filter : null,
      shown: Number.isInteger(saved.shown) && saved.shown >= PAGE_SIZE ? saved.shown : PAGE_SIZE,
      y: Number(saved.y) > 0 ? Number(saved.y) : 0,
      x: Number(saved.x) > 0 ? Number(saved.x) : 0,
    };
  }
} catch { /* 기억해 둔 게 없거나 저장소를 못 쓰면 처음부터 */ }
function savePlace() {
  try {
    sessionStorage.setItem(PLACE_KEY, JSON.stringify(place));
  } catch { /* 저장을 못 해도 화면은 그대로 쓴다 */ }
}

// --- 작은 도구 ---------------------------------------------------------

// 글자는 항상 textContent로 넣는다. 원문을 HTML로 해석하지 않는다.
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (v === true) node.setAttribute(k, '');
    else node.setAttribute(k, v);
  }
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    node.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return node;
}

const won = (n) => `${Math.round(n / 10000).toLocaleString('ko-KR')}만원`;

function go(view, extra = {}) {
  const next = encodeState(answers, { view, ...extra });
  if (next === location.hash) render();
  else location.hash = next;
}

function firstMissing(a) {
  if (!a.sido || ((regions[a.sido] ?? []).length > 0 && !a.sigungu)) return 'region';
  if (typeof a.age !== 'number' || !a.gender) return 'age';
  if (!Array.isArray(a.tags)) return 'tags';
  if (!('income' in a)) return 'income';
  return null;
}

function show(...nodes) {
  // replaceChildren은 null을 "null" 글자로 바꾸므로 미리 걸러 낸다
  const view = el('div', { class: 'view' }, nodes.flat(Infinity).filter((n) => n !== null && n !== undefined && n !== false));
  app.replaceChildren(view);
  window.scrollTo(0, 0);
  const h1 = app.querySelector('h1');
  if (h1) {
    h1.tabIndex = -1;
    h1.focus({ preventScroll: true });
  }
}

const topAction = document.getElementById('top-action');
function setTopAction(node) {
  topAction.replaceChildren(...(node ? [node] : []));
}

function stepHeader(view, title, lead) {
  const n = STEPS.indexOf(view) + 1;
  setTopAction(null);
  return [
    el('div', { class: 'progress', role: 'img', 'aria-label': `질문 ${STEPS.length}개 중 ${n}번째` },
      STEPS.map((_, i) => el('i', { class: i < n ? 'on' : null }))),
    el('p', { class: 'step', text: `질문 ${n}` }),
    el('h1', { text: title }),
    lead ? el('p', { class: 'lead', text: lead }) : null,
  ];
}

function backButton(view) {
  const i = STEPS.indexOf(view);
  if (i <= 0) return null;
  return el('button', { class: 'ghost', type: 'button', text: '이전', onclick: () => go(STEPS[i - 1]) });
}

// --- 질문 화면 ----------------------------------------------------------

function viewRegion() {
  const sido = el('select', { id: 'sido' },
    el('option', { value: '', text: '시·도를 골라 주세요' }),
    Object.keys(regions).map((s) => el('option', { value: s, text: s, selected: s === answers.sido })),
  );
  const sigungu = el('select', { id: 'sigungu' });
  const sigunguWrap = el('div', {}, el('label', { class: 'field', for: 'sigungu', text: '시·군·구' }), sigungu);
  const next = el('button', { class: 'primary', type: 'button', text: '다음' });

  function fillSigungu() {
    const list = regions[sido.value] ?? [];
    sigungu.replaceChildren(
      el('option', { value: '', text: '시·군·구를 골라 주세요' }),
      ...list.map((g) => el('option', { value: g, text: g, selected: g === answers.sigungu })),
    );
    sigunguWrap.hidden = list.length === 0;
    check();
  }
  // 시·군·구가 있는 지역은 골라야 넘어간다. 안 고르면 동네 지원금이 조용히 빠진다.
  function check() {
    const list = regions[sido.value] ?? [];
    next.disabled = !sido.value || (list.length > 0 && !sigungu.value);
  }
  sigungu.addEventListener('change', check);
  sido.addEventListener('change', () => {
    answers.sigungu = undefined;
    fillSigungu();
  });
  next.addEventListener('click', () => {
    answers = { ...answers, sido: sido.value, sigungu: sigungu.value || undefined };
    go('age');
  });
  fillSigungu();

  show(
    ...stepHeader('region', '어디 사세요?', '질문 네 개면 끝나요. 받을 수 있는 지원금을 쉬운 말로 알려 드릴게요.'),
    el('label', { class: 'field', for: 'sido', text: '시·도' }), sido,
    sigunguWrap,
    el('div', { class: 'actions' }, next),
  );
}

function viewAge() {
  const age = el('input', {
    id: 'age', type: 'number', inputmode: 'numeric', min: '0', max: '120',
    value: typeof answers.age === 'number' ? String(answers.age) : '', autocomplete: 'off',
  });
  let gender = answers.gender ?? null;
  const next = el('button', { class: 'primary', type: 'button', text: '다음' });
  const buttons = [['F', '여성'], ['M', '남성']].map(([code, label]) =>
    el('button', {
      class: 'choice', type: 'button', text: label, 'aria-pressed': String(gender === code),
      onclick: () => {
        gender = code;
        buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(['F', 'M'][i] === code)));
        check();
      },
    }));

  const parsed = () => (/^\d{1,3}$/.test(age.value.trim()) && Number(age.value) <= 120 ? Number(age.value) : null);
  function check() {
    next.disabled = parsed() === null || !gender;
  }
  age.addEventListener('input', check);
  next.addEventListener('click', () => {
    answers = { ...answers, age: parsed(), gender };
    go('tags');
  });
  check();

  show(
    ...stepHeader('age', '나이와 성별은요?', '만 나이로 적어 주세요.'),
    el('label', { class: 'field', for: 'age', text: '만 나이' }),
    el('div', { class: 'age-row' }, age, el('span', { text: '세' })),
    el('p', { class: 'field', id: 'gender-label', text: '성별' }),
    el('div', { class: 'choices two', role: 'group', 'aria-labelledby': 'gender-label' }, buttons),
    el('div', { class: 'actions' }, backButton('age'), next),
  );
}

function viewTags() {
  const picked = new Set(answers.tags ?? []);
  const next = el('button', { class: 'primary', type: 'button' });
  const label = () => {
    next.textContent = picked.size === 0 ? '해당 없어요' : `${picked.size}개 골랐어요`;
  };
  const sections = TAG_SECTIONS.flatMap((section) => [
    el('p', { class: 'group-title', text: section.title }),
    el('div', { class: 'choices' }, section.tags.map(([code, text]) => {
      const b = el('button', {
        class: 'choice', type: 'button', text, 'aria-pressed': String(picked.has(code)),
        onclick: () => {
          if (picked.has(code)) picked.delete(code);
          else picked.add(code);
          b.setAttribute('aria-pressed', String(picked.has(code)));
          label();
        },
      });
      return b;
    })),
  ]);
  next.addEventListener('click', () => {
    answers = { ...answers, tags: [...picked] };
    go('income');
  });
  label();

  show(
    ...stepHeader('tags', '해당하는 걸 모두 골라 주세요', '많이 고를수록 더 많은 지원금을 찾아 드려요. 없으면 넘어가도 돼요.'),
    ...sections,
    el('div', { class: 'actions' }, backButton('tags'), next),
  );
}

function incomeTable() {
  const bands = [0.5, 0.75, 1, 2];
  return el('details', { class: 'help' },
    el('summary', { text: `내 소득이 어디에 해당하는지 보기 (${MEDIAN_INCOME.year}년 기준)` }),
    el('p', { text: '우리 집 식구 수에 맞는 줄에서, 한 달 소득이 들어가는 칸을 찾으세요.' }),
    el('table', {},
      el('thead', {}, el('tr', {},
        el('th', { text: '식구 수' }), ...bands.map((b) => el('th', { text: `${b * 100}%` })))),
      el('tbody', {}, MEDIAN_INCOME.byHousehold.map((base, i) => el('tr', {},
        el('td', { text: `${i + 1}명` }), ...bands.map((b) => el('td', { text: won(base * b) })))))),
    el('p', { text: '실제 심사는 재산까지 합친 "소득인정액"으로 해요. 정확한 값은 복지로 모의계산에서 확인할 수 있어요.' }),
  );
}

function viewIncome() {
  const pick = (income) => () => {
    answers = { ...answers, income };
    go('results');
  };
  show(
    ...stepHeader('income', '소득은 어느 정도인가요?', '몰라도 괜찮아요. 모르면 소득 조건이 있는 지원금에 표시만 해 드려요.'),
    el('div', { class: 'choices stack' },
      el('button', {
        class: 'choice', type: 'button', text: '잘 모르겠어요',
        'aria-pressed': String('income' in answers && answers.income === null), onclick: pick(null),
      }),
      INCOME_OPTIONS.map(([code, text]) => el('button', {
        class: 'choice', type: 'button', text, 'aria-pressed': String(answers.income === code), onclick: pick(code),
      })),
    ),
    incomeTable(),
    el('div', { class: 'actions inline' }, backButton('income')),
  );
}

// --- 결과 ---------------------------------------------------------------

// 개인이 받는 지원(p)과 사업자가 받는 지원(b)을 따로 찾는다
function matched(tab) {
  const business = tab === 'b';
  return sortResults(items
    .filter((it) => (business ? audienceOf(it).business : audienceOf(it).personal))
    .map((it) => ({ it, m: matchItem(it, answers, { business }) }))
    .filter((r) => r.m.ok));
}

function viewCount(n) {
  if (!n) return null;
  return n >= 10000 ? `조회 ${(n / 10000).toFixed(1).replace(/\.0$/, '')}만` : `조회 ${n.toLocaleString('ko-KR')}`;
}

// 긴 글을 문단으로 나눠 보여 준다. 한 문단이면 그냥 글, 여러 문단이면 목록.
function paragraphs(text, cls = 'lines') {
  const parts = splitText(text);
  if (parts.length === 0) return null;
  if (parts.length === 1) return el('p', { class: cls, text: parts[0] });
  return el('ul', { class: `${cls} list` }, parts.map((t) => el('li', { text: t })));
}

function mineLine() {
  const tagNames = TAG_SECTIONS.flatMap((s) => s.tags).filter(([c]) => answers.tags.includes(c)).map(([, t]) => t);
  const where = [answers.sido, answers.sigungu].filter(Boolean).join(' ');
  return [where, `만 ${answers.age}세`, answers.gender === 'F' ? '여성' : '남성', ...tagNames].join(' · ');
}

// 신청 기한을 읽어 오늘 신청할 수 있는지 표시한다
function deadlineTag(deadline) {
  if (!deadline) return null;
  const p = periodStatus(deadline);
  if (p.status === 'open') return el('li', { class: 'tag now', text: `지금 신청 기간 · ${p.end.m}.${p.end.d}까지` });
  if (p.status === 'always') return el('li', { class: 'tag open', text: '언제든 신청' });
  if (p.status === 'upcoming') return el('li', { class: 'tag when', text: `${p.start.m}.${p.start.d}부터 신청` });
  if (p.status === 'closed') return el('li', { class: 'tag', text: '신청 기간 지남' });
  const text = deadline.length > 14 ? `${deadline.slice(0, 13)}…` : deadline;
  return el('li', { class: /마감|종료/.test(deadline) ? 'tag' : 'tag when', text });
}

function tagList(it, badges) {
  return el('ul', { class: 'tags' },
    it.sido ? el('li', { class: 'tag place', text: it.sigungu || it.sido }) : null,
    deadlineTag(it.deadline),
    badges.map((b) => el('li', { class: 'tag warn', text: b })),
    it.aud === 'b' ? el('li', { class: 'tag', text: '사업자용' }) : null,
    typeLabel(it.type) ? el('li', { class: 'tag', text: typeLabel(it.type) }) : null,
  );
}

function card({ it, m }) {
  return el('li', {},
    el('a', { class: it.short ? 'card' : 'card plain', href: encodeState(answers, { view: 'detail', id: it.id }) },
      el('h3', { class: 'name', text: it.name }),
      it.short ? el('p', { class: 'short', text: it.short }) : null,
      el('p', { class: 'line', text: it.line }),
      tagList(it, m.badges),
      el('p', { class: 'org', text: [it.org, viewCount(it.views)].filter(Boolean).join(' · ') }),
    ));
}

function viewResults(restore = true) {
  // 답이 바뀌었으면 보던 자리는 버리고 처음부터
  const key = encodeState(answers);
  if (place.key !== key) place = freshPlace(key);
  const lists = { p: matched('p'), b: matched('b') };
  const all = lists[place.tab];
  const fields = [...new Set(all.map((r) => r.it.field))].sort((a, b) => a.localeCompare(b, 'ko'));
  if (place.filter && !fields.includes(place.filter)) place.filter = null;
  const list = place.filter ? all.filter((r) => r.it.field === place.filter) : all;
  if (place.shown > PAGE_SIZE && place.shown - PAGE_SIZE >= list.length) place.shown = PAGE_SIZE;

  setTopAction(el('button', { class: 'link', type: 'button', text: '답 고치기', onclick: () => go('region') }));

  if (lists.p.length === 0 && lists.b.length === 0) {
    show(
      el('p', { class: 'mine', text: mineLine() }),
      el('h1', { text: '조건에 맞는 지원금을 찾지 못했어요' }),
      el('div', { class: 'empty' },
        el('p', { text: '해당하는 상황을 더 고르거나, 소득을 "잘 모르겠어요"로 바꾸면 더 많이 나와요.' }),
        el('button', { class: 'primary', type: 'button', text: '답 고치기', onclick: () => go('tags') })),
    );
    return;
  }

  const copy = el('button', {
    class: 'link', type: 'button', text: '이 결과 링크 복사',
    onclick: async (e) => {
      try {
        await navigator.clipboard.writeText(location.href);
        e.target.textContent = '복사했어요';
      } catch {
        e.target.textContent = '주소창의 주소를 복사해 주세요';
      }
    },
  });

  const tabButton = (tab, label) => el('button', {
    class: 'seg', type: 'button', role: 'tab', 'aria-selected': String(place.tab === tab),
    onclick: () => {
      if (place.tab === tab) return;
      place = { ...freshPlace(key), tab };
      viewResults();
    },
  }, label, el('span', { text: String(lists[tab].length) }));
  const tabs = el('div', { class: 'segs', role: 'tablist', 'aria-label': '누가 받는 지원인지' },
    tabButton('p', '개인이 받는 지원'), tabButton('b', '사업자가 받는 지원'));

  const chip = (label, value, count) => el('button', {
    class: 'choice', type: 'button', text: `${label} ${count}`, 'aria-pressed': String(place.filter === value),
    onclick: () => {
      place.filter = value;
      place.shown = PAGE_SIZE;
      place.y = 0;
      viewResults();
    },
  });

  // 돈으로 받는 지원 → 보험 → 그 밖의 순서로 묶어 보여 준다
  const visible = list.slice(0, place.shown);
  const groups = [['cash', '돈으로 받는 지원'], ['insurance', '보험으로 받는 지원'], ['other', '그 밖의 지원']]
    .map(([kind, title]) => ({
      title,
      total: list.filter((r) => supportKind(r.it.type) === kind).length,
      rows: visible.filter((r) => supportKind(r.it.type) === kind),
    }))
    .filter((g) => g.total > 0);
  const sections = groups.length > 1
    ? groups.filter((g) => g.rows.length > 0).map((g) => [
      el('h2', { class: 'section' }, `${g.title} `, el('span', { text: String(g.total) })),
      el('ul', { class: 'cards' }, g.rows.map(card)),
    ])
    : [el('div', { style: 'height:20px' }), el('ul', { class: 'cards' }, visible.map(card))];

  const rest = list.length - place.shown;
  show(
    el('p', { class: 'mine', text: mineLine() }),
    el('h1', {}, place.tab === 'b' ? '사업자가 받을 수 있는 지원금' : '받을 수 있는 지원금', el('br'), el('span', { class: 'num', text: `${all.length}개` }), '를 찾았어요'),
    el('div', { class: 'tools' }, copy),
    tabs,
    all.length === 0
      ? el('div', { class: 'empty' }, el('p', { style: 'margin:0', text: place.tab === 'b'
        ? '이 지역과 조건에 맞는 사업자 지원을 찾지 못했어요.'
        : '개인이 받는 지원을 찾지 못했어요. 해당하는 상황을 더 골라 보세요.' }))
      : null,
    place.tab === 'b' && all.length > 0
      ? el('p', { class: 'note', style: 'margin-top:12px', text: '소상공인·법인·단체가 받는 지원이에요. 질문 3에서 "자영업"이나 "창업 준비"를 고르면 더 정확해져요.' })
      : null,
    fields.length > 1
      ? el('div', { class: 'filters', role: 'group', 'aria-label': '분야로 거르기' },
        chip('전체', null, all.length),
        fields.map((f) => chip(f, f, all.filter((r) => r.it.field === f).length)))
      : null,
    sections,
    all.length > 0 ? el('p', { class: 'note', text: '같은 조건이면 조회수가 많은 지원금이 먼저 나와요. 받을 가능성이 있는 지원금이고, 실제로 받을 수 있는지는 신청하는 곳에서 심사해요.' }) : null,
    rest > 0
      ? el('div', { class: 'actions' }, el('button', {
        class: 'primary', type: 'button', text: `${Math.min(rest, PAGE_SIZE)}개 더 보기`,
        onclick: () => {
          place.shown += PAGE_SIZE;
          place.y = window.scrollY;
          viewResults();
        },
      }))
      : null,
  );

  // 보던 자리로 돌아간다
  const filters = app.querySelector('.filters');
  if (filters) {
    filters.scrollLeft = place.x;
    filters.addEventListener('scroll', () => { place.x = filters.scrollLeft; }, { passive: true });
  }
  if (restore && place.y > 0) window.scrollTo(0, place.y);
  savePlace();
}
// --- 상세 ---------------------------------------------------------------

async function viewDetail(id) {
  const it = items.find((x) => x.id === id);
  if (!it) {
    go(firstMissing(answers) ?? 'results');
    return;
  }
  setTopAction(null);
  const back = el('button', {
    class: 'link back', type: 'button', text: '목록으로',
    onclick: () => go(firstMissing(answers) ?? 'results'),
  });
  show(back, el('h1', { text: it.name }), el('p', { class: 'loading', text: '불러오고 있어요…' }));

  let d = null;
  try {
    const res = await fetch(`data/detail/${encodeURIComponent(id)}.json`);
    if (res.ok) d = await res.json();
  } catch { /* 아래에서 목록 정보만으로 보여 준다 */ }
  if (viewOf(location.hash).id !== id) return; // 그 사이 다른 화면으로 갔다

  const raw = d?.raw ?? {};
  const s = d?.summary;
  const amount = s?.amount || raw.지원내용 || it.line;
  const rows = [
    ['누가 받나요', s?.who || raw.지원대상],
    ['언제까지 신청하나요', s?.deadline || raw.신청기한 || it.deadline],
    ['어디서 신청하나요', s?.where || raw.신청방법],
  ].filter(([, v]) => v);

  const links = applyLinks(d);
  const phones = contacts(raw.문의처, it.org).slice(0, 2);
  const how = raw.신청방법 || '';
  const visit = /방문/.test(how) && !/온라인|인터넷|누리집|홈페이지/.test(how);
  const rawRows = [['지원대상', raw.지원대상], ['선정기준', raw.선정기준], ['지원내용', raw.지원내용],
    ['신청방법', raw.신청방법], ['신청기한', raw.신청기한], ['구비서류', raw.구비서류], ['문의처', raw.문의처]]
    .filter(([, v]) => v);
  const badges = matchItem(it, { ...answers, tags: answers.tags ?? [] }).badges;

  show(
    back,
    el('h1', { text: it.name }),
    el('p', { class: 'mine', text: it.org }),
    tagList(it, firstMissing(answers) ? [] : badges),
    el('div', { class: 'hero' },
      el('p', { class: 'label', text: '얼마나 받나요' }),
      it.short ? el('p', { class: 'big', text: it.short }) : null,
      paragraphs(amount)),
    el('dl', { class: 'rows' }, rows.map(([k, v]) => el('div', {}, el('dt', { text: k }), el('dd', {}, paragraphs(v))))),
    rawRows.length > 0
      ? el('details', { class: 'raw' },
        el('summary', { text: '공고 원문 보기' }),
        rawRows.map(([k, v]) => [el('h3', { text: k }), paragraphs(v)]))
      : null,
    d?.updated ? el('p', { class: 'note', text: `이 정보가 마지막으로 바뀐 날 ${d.updated}` }) : null,
    visit ? el('p', { class: 'note', text: '이 지원금은 직접 방문해서 신청해요. 가기 전에 문의처에 전화해 준비할 서류를 확인하세요.' }) : null,
    links.length > 1 ? el('p', { class: 'note', text: '정부24 페이지에 이 지원금의 신청 버튼과 자세한 안내가 있어요. 기관 사이트는 대표 화면으로 열려요.' }) : null,
    links.length === 0 && phones.length === 0
      ? el('p', { class: 'note', text: raw.문의처 ? `온라인 신청 주소가 없어요. 문의처: ${raw.문의처.replace(/\|\|/g, ', ')}` : '온라인 신청 주소가 없어요. 가까운 주민센터에 물어보세요.' })
      : el('div', { class: 'actions stack' },
        links.map((l) => el('a', { class: l.primary ? 'primary' : 'ghost', href: l.url, target: '_blank', rel: 'noopener noreferrer', text: l.label })),
        phones.map((c, i) => el('a', { class: links.length === 0 && i === 0 ? 'primary call' : 'ghost call', href: `tel:${c.tel}` },
          el('span', { class: 'call-num', text: `전화 문의 ${c.phone}` }),
          c.name ? el('span', { class: 'call-name', text: c.name }) : null))),
  );
}

// --- 길 찾기 ------------------------------------------------------------

function render() {
  if (currentView === 'results') savePlace();
  answers = decodeState(location.hash, regions);
  const { view, id } = viewOf(location.hash);
  const missing = firstMissing(answers);
  const order = [...STEPS, 'results'];

  if (view === 'detail' && id) {
    currentView = 'detail';
    return viewDetail(id);
  }

  // 아직 답하지 않은 질문보다 뒤 화면은 열지 않는다
  let target = view && view !== 'detail' ? view : missing ?? 'results';
  if (missing && order.indexOf(target) > order.indexOf(missing)) target = missing;

  currentView = target;
  if (target === 'region') return viewRegion();
  if (target === 'age') return viewAge();
  if (target === 'tags') return viewTags();
  if (target === 'income') return viewIncome();
  return viewResults();
}

async function start() {
  try {
    const [indexRes, metaRes] = await Promise.all([fetch('data/index.json'), fetch('data/meta.json')]);
    if (!indexRes.ok || !metaRes.ok) throw new Error('load failed');
    const index = await indexRes.json();
    const meta = await metaRes.json();
    items = Array.isArray(index.items) ? index.items : [];
    regions = regionsFrom(items);
    document.getElementById('asof').textContent =
      `정보 기준일: ${meta.updatedAt} · 신청 전 공식 공고를 꼭 확인하세요`;
    document.getElementById('sample-banner').hidden = !meta.sample;
  } catch {
    app.replaceChildren(
      el('h1', { text: '지원금 정보를 불러오지 못했어요' }),
      el('p', { class: 'lead', text: '인터넷 연결을 확인하고 새로 고침해 주세요.' }),
      el('button', { class: 'primary', type: 'button', text: '새로 고침', onclick: () => location.reload() }),
    );
    return;
  }
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  window.addEventListener('scroll', () => {
    if (currentView === 'results') place.y = window.scrollY;
  }, { passive: true });
  window.addEventListener('pagehide', savePlace);
  window.addEventListener('hashchange', render);
  render();
}

start();
