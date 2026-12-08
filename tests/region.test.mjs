import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRegion, SIDO } from '../pipeline/region.mjs';

const NATIONAL = { sido: null, sigungu: null, regionKnown: true };

const cases = [
  ['중앙행정기관', '보건복지부', NATIONAL],
  ['공공기관', '한국장학재단', NATIONAL],
  ['지방자치단체', '서울특별시 강남구', { sido: '서울특별시', sigungu: '강남구', regionKnown: true }],
  ['지방자치단체', '경기도 수원시 장안구', { sido: '경기도', sigungu: '수원시', regionKnown: true }],
  ['지방자치단체', '세종특별자치시', { sido: '세종특별자치시', sigungu: null, regionKnown: true }],
  ['지방자치단체', '서울특별시 강남구 보건소', { sido: '서울특별시', sigungu: '강남구', regionKnown: true }],
  ['교육청', '경기도교육청', { sido: '경기도', sigungu: null, regionKnown: true }],
  ['지방자치단체', '강원도 춘천시', { sido: '강원특별자치도', sigungu: '춘천시', regionKnown: true }],
  ['지방자치단체', '전라북도 전주시', { sido: '전북특별자치도', sigungu: '전주시', regionKnown: true }],
  ['지방자치단체', '부산광역시', { sido: '부산광역시', sigungu: null, regionKnown: true }],
  ['지방자치단체', '충청북도 괴산군', { sido: '충청북도', sigungu: '괴산군', regionKnown: true }],
  ['지방자치단체', '알수없는기관', { sido: null, sigungu: null, regionKnown: false }],
  ['지방자치단체', '', { sido: null, sigungu: null, regionKnown: false }],
  ['교육청', '서울특별시교육청 강남서초교육지원청', { sido: '서울특별시', sigungu: null, regionKnown: true }],
];

for (const [type, name, want] of cases) {
  test(`${type} / ${name || '(빈 값)'}`, () => {
    assert.deepEqual(parseRegion(type, name), want);
  });
}

test('기관 유형이 비어 있어도 이름이 시·도로 시작하면 그 지역', () => {
  assert.deepEqual(parseRegion(undefined, '제주특별자치도 서귀포시'), {
    sido: '제주특별자치도', sigungu: '서귀포시', regionKnown: true,
  });
});

test('시·도는 17개', () => {
  assert.equal(SIDO.length, 17);
});
