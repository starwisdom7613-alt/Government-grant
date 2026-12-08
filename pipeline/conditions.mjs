// supportConditions 한 행(코드별 Y 표시)을 사이트가 쓰는 조건 모양으로 바꾼다.
export const INCOME = ['JA0201', 'JA0202', 'JA0203', 'JA0204', 'JA0205'];

export const GROUPS = {
  family: ['JA0301', 'JA0302', 'JA0303'],
  household: ['JA0401', 'JA0402', 'JA0403', 'JA0404', 'JA0411', 'JA0412', 'JA0413', 'JA0414'],
  school: ['JA0317', 'JA0318', 'JA0319', 'JA0320'],
  work: ['JA0326', 'JA0327', 'JA0328', 'JA0329', 'JA0330'],
  farm: ['JA0313', 'JA0314', 'JA0315', 'JA0316'],
  biz: ['JA1101', 'JA1102', 'JA1103'],
};

const yes = (row, code) => String(row[code] ?? '').trim().toUpperCase() === 'Y';

// 전부 해당이거나 전부 해당 없음이면 "제한 없음"으로 본다
function restricted(row, codes) {
  const on = codes.filter((c) => yes(row, c));
  return on.length === 0 || on.length === codes.length ? null : on;
}

function age(value) {
  if (value === null || value === undefined || String(value).trim() === '') return null;
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 ? n : null;
}

export function normalizeConditions(row) {
  if (!row || typeof row !== 'object') return null;

  const male = yes(row, 'JA0101');
  const female = yes(row, 'JA0102');
  const gender = male === female ? null : [male ? 'M' : 'F'];

  let ageMin = age(row.JA0110);
  let ageMax = age(row.JA0111);
  if (ageMin !== null && ageMin <= 0) ageMin = null;
  // 0이나 시작 나이보다 작은 끝 나이는 "비워 둠"으로 본다
  if (ageMax !== null && (ageMax >= 150 || ageMax <= 0 || (ageMin !== null && ageMax < ageMin))) ageMax = null;

  const groups = {};
  for (const [name, codes] of Object.entries(GROUPS)) groups[name] = restricted(row, codes) ?? [];

  return { gender, ageMin, ageMax, income: restricted(row, INCOME), groups };
}
