import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodeState, decodeState, viewOf } from '../site/state.js';

const REGIONS = { 서울특별시: ['강남구', '서초구'], 세종특별자치시: [], 경기도: ['수원시'] };
const FULL = { sido: '서울특별시', sigungu: '강남구', age: 34, gender: 'F', tags: ['JA0302', 'JA0412'], income: 'JA0203' };

test('답을 담았다가 그대로 꺼낸다', () => {
  assert.deepEqual(decodeState(encodeState(FULL), REGIONS), FULL);
});

test('해시는 #으로 시작하고 물음표 주소가 아니다', () => {
  const h = encodeState(FULL);
  assert.ok(h.startsWith('#'));
  assert.ok(!h.includes('?'));
});

test('일부만 답한 상태도 왕복한다', () => {
  const partial = { sido: '세종특별자치시', age: 70 };
  assert.deepEqual(decodeState(encodeState(partial), REGIONS), partial);
  assert.deepEqual(decodeState(encodeState({}), REGIONS), {});
});

test('소득 "잘 모르겠어요"(null)와 아직 안 고름을 구분한다', () => {
  assert.equal(decodeState(encodeState({ ...FULL, income: null }), REGIONS).income, null);
  assert.equal('income' in decodeState(encodeState({ sido: '경기도' }), REGIONS), false);
});

test('건너뛴 상황(빈 배열)도 왕복한다', () => {
  assert.deepEqual(decodeState(encodeState({ ...FULL, tags: [] }), REGIONS).tags, []);
});

test('화면 이름과 상세 번호를 같이 담는다', () => {
  const h = encodeState(FULL, { view: 'detail', id: 'A001' });
  assert.deepEqual(viewOf(h), { view: 'detail', id: 'A001' });
  assert.deepEqual(decodeState(h, REGIONS), FULL);
  assert.deepEqual(viewOf(''), { view: null, id: null });
  assert.deepEqual(viewOf('#v=<script>&d=../../x'), { view: null, id: null });
});

for (const [name, hash, want] of [
  ['깨진 인코딩', '#%%%', {}],
  ['빈 해시', '', {}],
  ['숫자가 아닌 나이', '#a=abc', {}],
  ['음수 나이', '#a=-1', {}],
  ['너무 큰 나이', '#a=200', {}],
  ['소수 나이', '#a=3.5', {}],
  ['없는 시·도', '#s=' + encodeURIComponent('없는도') + '&a=30', { age: 30 }],
  ['없는 시·군·구', '#s=' + encodeURIComponent('서울특별시') + '&g=' + encodeURIComponent('없는구'), { sido: '서울특별시' }],
  ['시·도 없이 시·군·구만', '#g=' + encodeURIComponent('강남구'), {}],
  ['모르는 성별', '#x=Q&a=30', { age: 30 }],
  ['모르는 상황 코드는 버린다', '#t=JA0302.EVIL.JA9999', { tags: ['JA0302'] }],
  ['모르는 소득 코드', '#i=JA9999', {}],
]) {
  test(`잘못된 링크 — ${name}: 오류 없이 그 항목만 뺀다`, () => {
    assert.deepEqual(decodeState(hash, REGIONS), want);
  });
}
