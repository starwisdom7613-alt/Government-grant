// 사용자 답을 주소의 # 뒤에만 담는다. # 뒤는 서버로 전송되지 않는다.
import { TAG_CODES, INCOME_CODES } from './codes.js';

const VIEWS = ['region', 'age', 'tags', 'income', 'results', 'detail'];
const UNKNOWN_INCOME = '0';

export function encodeState(a, extra = {}) {
  const p = new URLSearchParams();
  if (a.sido) p.set('s', a.sido);
  if (a.sido && a.sigungu) p.set('g', a.sigungu);
  if (typeof a.age === 'number') p.set('a', String(a.age));
  if (a.gender) p.set('x', a.gender);
  if (Array.isArray(a.tags)) p.set('t', a.tags.join('.'));
  if (a.income === null) p.set('i', UNKNOWN_INCOME);
  else if (a.income) p.set('i', a.income);
  if (extra.view) p.set('v', extra.view);
  if (extra.id) p.set('d', extra.id);
  return `#${p.toString()}`;
}

function params(hash) {
  try {
    return new URLSearchParams(String(hash ?? '').replace(/^#/, ''));
  } catch {
    return new URLSearchParams();
  }
}

export function decodeState(hash, regions) {
  const p = params(hash);
  const out = {};

  const sido = p.get('s');
  if (sido && Object.hasOwn(regions, sido)) {
    out.sido = sido;
    const sigungu = p.get('g');
    if (sigungu && regions[sido].includes(sigungu)) out.sigungu = sigungu;
  }

  const rawAge = p.get('a');
  if (rawAge !== null && /^\d{1,3}$/.test(rawAge)) {
    const age = Number(rawAge);
    if (age <= 120) out.age = age;
  }

  const gender = p.get('x');
  if (gender === 'M' || gender === 'F') out.gender = gender;

  if (p.has('t')) {
    out.tags = p.get('t').split('.').filter((code) => TAG_CODES.includes(code));
  }

  const income = p.get('i');
  if (income === UNKNOWN_INCOME) out.income = null;
  else if (INCOME_CODES.includes(income)) out.income = income;

  return out;
}

export function viewOf(hash) {
  const p = params(hash);
  const view = VIEWS.includes(p.get('v')) ? p.get('v') : null;
  const id = /^[A-Za-z0-9_-]{1,64}$/.test(p.get('d') ?? '') ? p.get('d') : null;
  return { view, id: view === 'detail' ? id : null };
}
