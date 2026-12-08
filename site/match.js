// 지원금 하나가 사용자 답에 맞는지 판정한다. 브라우저 안에서만 돈다.
import { SIDO, SIGUNGU } from './codes.js';
import { periodStatus, seoulToday, PERIOD_RANK } from './period.js';

const BIZ_TAGS = ['JA1101', 'JA1102', 'JA1103'];

function regionOk(item, a) {
  if (!item.sido) return true; // 전국, 또는 지역을 모르는 경우
  if (item.sido !== a.sido) return false;
  return !item.sigungu || item.sigungu === a.sigungu;
}

export function matchItem(item, a, opts = {}) {
  const badges = [];
  if (!regionOk(item, a)) return { ok: false, badges };
  // 사업자 전용 지원금은 가게·창업 상황을 고른 사람에게만 보여 준다
  // (사업자 보기에서는 누구에게나 보여 준다)
  if (item.aud === 'b' && !opts.business && !(a.tags ?? []).some((t) => BIZ_TAGS.includes(t))) return { ok: false, badges };
  if (!item.sido && item.regionKnown === false) badges.push('지역 확인 필요');

  const c = item.cond;
  if (!c) {
    badges.push('조건 확인 필요');
    return { ok: true, badges };
  }

  if (c.gender && a.gender && !c.gender.includes(a.gender)) return { ok: false, badges };

  if (typeof a.age === 'number') {
    if (c.ageMin !== null && a.age < c.ageMin) return { ok: false, badges };
    if (c.ageMax !== null && a.age > c.ageMax) return { ok: false, badges };
  }

  if (c.income) {
    if (a.income) {
      if (!c.income.includes(a.income)) return { ok: false, badges };
    } else {
      badges.push('소득 조건 있음');
    }
  }

  // 제한이 걸린 상황 그룹 중 하나라도 해당하면 보여 준다. 다 맞지는 않으면 표시를 붙인다.
  // (정부 데이터가 그룹 사이를 "모두 해당"으로 쓰는지 "하나라도"로 쓰는지 불분명해서 놓치지 않는 쪽을 택했다)
  const tags = a.tags ?? [];
  const limited = Object.values(c.groups ?? {}).filter((codes) => codes.length > 0);
  const hit = limited.filter((codes) => codes.some((code) => tags.includes(code))).length;
  if (limited.length > 0 && hit === 0) return { ok: false, badges };
  if (hit < limited.length) badges.push('조건 확인 필요');

  return { ok: true, badges };
}

export function regionsFrom(items) {
  const sets = Object.fromEntries(SIDO.map((s) => [s, new Set(SIGUNGU[s] ?? [])]));
  for (const it of items) {
    if (it.sido && it.sigungu && sets[it.sido]) sets[it.sido].add(it.sigungu);
  }
  return Object.fromEntries(
    Object.entries(sets).map(([sido, set]) => [sido, [...set].sort((x, y) => x.localeCompare(y, 'ko'))]),
  );
}

// 지원유형을 세 가지로 나눈다: 돈으로 직접 받는 것, 보험, 그 밖.
// 깎아 주는 것(감면)과 빌려주는 것(융자)은 "그 밖"이다.
export function supportKind(type) {
  const parts = String(type ?? '').split('||').map((p) => p.trim());
  if (parts.some((p) => /^현금/.test(p) && !/\((감면|융자|보험)/.test(p))) return 'cash';
  if (parts.some((p) => /보험/.test(p))) return 'insurance';
  return 'other';
}

export function isCash(type) {
  return supportKind(type) === 'cash';
}

const KIND_RANK = { cash: 0, insurance: 1, other: 2 };

// 개인용 목록과 사업자용 목록 중 어디에 들어가는가. 구분이 없으면 개인용으로 본다.
export function audienceOf(item) {
  const aud = item.aud ?? 'p';
  return { personal: aud.includes('p'), business: aud.includes('b') };
}

// 생활에 얼마나 급한 분야인가 (제작자의 판단). 생계·주거·의료가 가장 높다.
const FIELD_NEED = {
  '생활안정': 3, '주거·자립': 3, '보건·의료': 3,
  '임신·출산': 2.5, '보육·교육': 2.5, '보호·돌봄': 2.5,
  '고용·창업': 2,
  '농림축산어업': 1, '문화·환경': 1,
  '행정·안전': 0.5,
};

// 정렬 점수: 사람들이 많이 찾아본 것(조회수)이 먼저, 그다음 급한 분야.
// 정부 데이터에 신청 건수는 없어서 조회수를 대신 쓴다. 조회수는 10배 늘 때마다 1점.
export function needScore(item) {
  const views = Number(item.views);
  const popularity = Math.log10((Number.isFinite(views) && views > 0 ? views : 0) + 1);
  return popularity + (FIELD_NEED[item.field] ?? 1) * 0.4;
}

// 내가 고른 시·군·구 → 시·도 → 전국 → 지역 모름
function regionRank(it) {
  if (it.sigungu) return 0;
  if (it.sido) return 1;
  return it.regionKnown === false ? 3 : 2;
}

// 결과 순서: 돈으로 받는 지원 → 보험 → 그 밖.
// 묶음 안에서는 내가 고른 지역이 먼저. 그 안에서 지금 신청 기간인 것(마감이 가까운 순)
// → 언제나 신청 → 날짜 모름 → 기간 지남. 여기까지 같으면 많이 찾아보고 급한 것(needScore)부터.
export function sortResults(rows, today = seoulToday()) {
  const key = (r) => {
    const p = periodStatus(r.it.deadline, today);
    const end = p.end ? p.end.y * 10000 + p.end.m * 100 + p.end.d : 0;
    return [KIND_RANK[supportKind(r.it.type)], regionRank(r.it), PERIOD_RANK[p.status], end, -needScore(r.it), r.m.badges.length];
  };
  return rows
    .map((r, i) => ({ r, i, k: key(r) }))
    .sort((a, b) => {
      for (let n = 0; n < a.k.length; n++) if (a.k[n] !== b.k[n]) return a.k[n] - b.k[n];
      return a.i - b.i;
    })
    .map((x) => x.r);
}
