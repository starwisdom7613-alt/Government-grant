// 소관기관 유형과 이름에서 지원금이 적용되는 지역을 뽑는다.
export const SIDO = [
  '서울특별시', '부산광역시', '대구광역시', '인천광역시', '광주광역시', '대전광역시',
  '울산광역시', '세종특별자치시', '경기도', '강원특별자치도', '충청북도', '충청남도',
  '전북특별자치도', '전라남도', '경상북도', '경상남도', '제주특별자치도',
];

// 옛 이름 → 현재 이름
const ALIASES = { 강원도: '강원특별자치도', 전라북도: '전북특별자치도', 제주도: '제주특별자치도' };

const PREFIXES = [
  ...SIDO.map((s) => [s, s]),
  ...Object.entries(ALIASES),
].sort((a, b) => b[0].length - a[0].length);

const NATIONAL_TYPES = ['중앙행정기관', '공공기관'];

export function parseRegion(orgType, orgName) {
  const name = String(orgName ?? '').trim();
  const type = String(orgType ?? '').trim();

  const hit = PREFIXES.find(([prefix]) => name.startsWith(prefix));
  if (hit) {
    const sido = hit[1];
    const rest = name.slice(hit[0].length).trim();
    let sigungu = null;
    if (type !== '교육청' && !rest.startsWith('교육청')) {
      const first = rest.split(/\s+/)[0] ?? '';
      if (/^[가-힣]+(시|군|구)$/.test(first)) sigungu = first;
    }
    return { sido, sigungu, regionKnown: true };
  }

  if (NATIONAL_TYPES.some((t) => type.includes(t))) {
    return { sido: null, sigungu: null, regionKnown: true };
  }
  return { sido: null, sigungu: null, regionKnown: false };
}
