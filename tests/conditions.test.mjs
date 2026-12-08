import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeConditions, GROUPS } from '../pipeline/conditions.mjs';

const EMPTY_GROUPS = { family: [], household: [], school: [], work: [], farm: [], biz: [] };

test('조건 행이 없으면 null', () => {
  assert.equal(normalizeConditions(undefined), null);
  assert.equal(normalizeConditions(null), null);
});

test('빈 행은 제한 없음', () => {
  assert.deepEqual(normalizeConditions({ 서비스ID: 'A' }), {
    gender: null, ageMin: null, ageMax: null, income: null, groups: EMPTY_GROUPS,
  });
});

test('성별: 둘 다 Y면 제한 없음, 한쪽만 Y면 그 성별', () => {
  assert.equal(normalizeConditions({ JA0101: 'Y', JA0102: 'Y' }).gender, null);
  assert.deepEqual(normalizeConditions({ JA0102: 'Y' }).gender, ['F']);
  assert.deepEqual(normalizeConditions({ JA0101: 'Y', JA0102: 'N' }).gender, ['M']);
});

test('나이 범위', () => {
  const c = normalizeConditions({ JA0110: 19, JA0111: 34 });
  assert.equal(c.ageMin, 19);
  assert.equal(c.ageMax, 34);
  const s = normalizeConditions({ JA0110: '65', JA0111: '999' });
  assert.equal(s.ageMin, 65);
  assert.equal(s.ageMax, null);
});

test('나이 0~999 또는 빈 값은 제한 없음', () => {
  for (const row of [{ JA0110: 0, JA0111: 999 }, { JA0110: '', JA0111: '' }, { JA0110: null }, { JA0110: 'abc' }]) {
    const c = normalizeConditions(row);
    assert.equal(c.ageMin, null);
    assert.equal(c.ageMax, null);
  }
});

test('소득: 전부 Y 또는 전부 아님이면 제한 없음', () => {
  const all = { JA0201: 'Y', JA0202: 'Y', JA0203: 'Y', JA0204: 'Y', JA0205: 'Y' };
  assert.equal(normalizeConditions(all).income, null);
  assert.equal(normalizeConditions({}).income, null);
  assert.deepEqual(normalizeConditions({ JA0201: 'Y', JA0202: 'Y' }).income, ['JA0201', 'JA0202']);
});

test('그룹: 일부만 Y면 그 코드, 전부 Y면 제한 없음', () => {
  assert.deepEqual(normalizeConditions({ JA0412: 'Y' }).groups.household, ['JA0412']);
  const allHousehold = Object.fromEntries(GROUPS.household.map((c) => [c, 'Y']));
  assert.deepEqual(normalizeConditions(allHousehold).groups.household, []);
  assert.deepEqual(normalizeConditions({ JA0327: 'Y', JA0326: 'Y' }).groups.work, ['JA0326', 'JA0327']);
});

test('법인·업종 코드는 무시한다', () => {
  assert.deepEqual(normalizeConditions({ JA2101: 'Y', JA2201: 'Y' }).groups, EMPTY_GROUPS);
});

test('나이 끝값이 0이거나 시작보다 작으면 제한 없음으로 본다', () => {
  const zero = normalizeConditions({ JA0110: 0, JA0111: 0 });
  assert.equal(zero.ageMin, null);
  assert.equal(zero.ageMax, null);
  const open = normalizeConditions({ JA0110: 65, JA0111: 0 });
  assert.equal(open.ageMin, 65);
  assert.equal(open.ageMax, null);
  assert.equal(normalizeConditions({ JA0110: 40, JA0111: 20 }).ageMax, null);
});

test('조건 그룹의 모든 코드는 화면에 고를 수 있는 선택지가 있다', async () => {
  const { TAG_CODES } = await import('../site/codes.js');
  for (const code of Object.values(GROUPS).flat()) {
    assert.ok(TAG_CODES.includes(code), `${code}에 해당하는 선택지가 없음`);
  }
});
