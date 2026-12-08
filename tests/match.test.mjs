import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchItem, regionsFrom } from '../site/match.js';

const OPEN = { gender: null, ageMin: null, ageMax: null, income: null,
  groups: { family: [], household: [], school: [], work: [], farm: [], biz: [] } };
const cond = (over = {}) => ({ ...OPEN, ...over, groups: { ...OPEN.groups, ...(over.groups ?? {}) } });
const item = (over = {}) => ({
  id: 'X', name: 'x', sido: null, sigungu: null, regionKnown: true, cond: cond(), ...over,
});
const me = (over = {}) => ({
  sido: '서울특별시', sigungu: '강남구', age: 34, gender: 'F', tags: [], income: null, ...over,
});
const ok = (i, a) => matchItem(i, a).ok;
const badges = (i, a) => matchItem(i, a).badges;

test('전국 지원금은 어디 살아도 해당', () => {
  assert.equal(ok(item(), me()), true);
  assert.deepEqual(badges(item(), me()), []);
});

test('시·도 지원금: 같은 시·도만 해당', () => {
  assert.equal(ok(item({ sido: '서울특별시' }), me()), true);
  assert.equal(ok(item({ sido: '부산광역시' }), me()), false);
});

test('시·군·구 지원금: 같은 시·군·구만 해당', () => {
  assert.equal(ok(item({ sido: '서울특별시', sigungu: '강남구' }), me()), true);
  assert.equal(ok(item({ sido: '서울특별시', sigungu: '서초구' }), me()), false);
  assert.equal(ok(item({ sido: '경기도', sigungu: '강남구' }), me()), false);
});

test('시·군·구를 고르지 않은 사람은 시·도 지원금까지만', () => {
  const sejong = me({ sido: '세종특별자치시', sigungu: null });
  assert.equal(ok(item({ sido: '세종특별자치시' }), sejong), true);
  assert.equal(ok(item({ sido: '서울특별시', sigungu: '강남구' }), me({ sigungu: null })), false);
});

test('지역을 모르는 지원금은 빼지 않고 표시한다', () => {
  const r = matchItem(item({ regionKnown: false }), me());
  assert.equal(r.ok, true);
  assert.deepEqual(r.badges, ['지역 확인 필요']);
});

test('조건 정보가 없는 지원금은 빼지 않고 표시한다', () => {
  const r = matchItem(item({ cond: null }), me());
  assert.equal(r.ok, true);
  assert.deepEqual(r.badges, ['조건 확인 필요']);
});

test('조건 정보가 없어도 지역이 다르면 빠진다', () => {
  assert.equal(ok(item({ cond: null, sido: '부산광역시' }), me()), false);
});

test('성별 제한', () => {
  assert.equal(ok(item({ cond: cond({ gender: ['F'] }) }), me()), true);
  assert.equal(ok(item({ cond: cond({ gender: ['M'] }) }), me()), false);
});

test('나이 제한: 양 끝 포함', () => {
  const youth = item({ cond: cond({ ageMin: 19, ageMax: 34 }) });
  assert.equal(ok(youth, me({ age: 34 })), true);
  assert.equal(ok(youth, me({ age: 19 })), true);
  assert.equal(ok(youth, me({ age: 35 })), false);
  assert.equal(ok(youth, me({ age: 18 })), false);
  const senior = item({ cond: cond({ ageMin: 65 }) });
  assert.equal(ok(senior, me({ age: 70 })), true);
  assert.equal(ok(senior, me({ age: 64 })), false);
  assert.equal(ok(item({ cond: cond({ ageMax: 8 }) }), me({ age: 0 })), true);
});

test('소득을 모르면 거르지 않고 표시한다', () => {
  const r = matchItem(item({ cond: cond({ income: ['JA0201'] }) }), me({ income: null }));
  assert.equal(r.ok, true);
  assert.deepEqual(r.badges, ['소득 조건 있음']);
});

test('소득을 고르면 구간으로 판정한다', () => {
  const low = item({ cond: cond({ income: ['JA0201', 'JA0202'] }) });
  assert.equal(ok(low, me({ income: 'JA0202' })), true);
  assert.deepEqual(badges(low, me({ income: 'JA0202' })), []);
  assert.equal(ok(low, me({ income: 'JA0204' })), false);
  assert.equal(ok(item(), me({ income: 'JA0205' })), true);
});

test('상황 그룹: 제한이 있으면 하나 이상 해당해야 한다', () => {
  const noHome = item({ cond: cond({ groups: { household: ['JA0412'] } }) });
  assert.equal(ok(noHome, me({ tags: ['JA0412'] })), true);
  assert.equal(ok(noHome, me({ tags: [] })), false);
  assert.equal(ok(noHome, me({ tags: ['JA0404'] })), false);
  const either = item({ cond: cond({ groups: { household: ['JA0403', 'JA0411'] } }) });
  assert.equal(ok(either, me({ tags: ['JA0411'] })), true);
});

test('상황 그룹이 여러 개일 때: 하나라도 해당하면 빼지 않고, 다 맞지 않으면 표시한다', () => {
  const both = item({ cond: cond({ groups: { household: ['JA0412'], work: ['JA0326'] } }) });
  assert.deepEqual(matchItem(both, me({ tags: ['JA0412', 'JA0326'] })), { ok: true, badges: [] });
  assert.deepEqual(matchItem(both, me({ tags: ['JA0412'] })), { ok: true, badges: ['조건 확인 필요'] });
  assert.equal(ok(both, me({ tags: [] })), false);
  assert.equal(ok(both, me({ tags: ['JA0404'] })), false);
});

test('아무 상황도 고르지 않아도 제한 없는 지원금은 해당', () => {
  assert.equal(ok(item(), me({ tags: [] })), true);
});

test('사업자 전용 지원금은 가게·창업 상황을 고른 사람에게만 보인다', () => {
  const biz = item({ aud: 'b' });
  assert.equal(ok(biz, me({ tags: [] })), false);
  assert.equal(ok(biz, me({ tags: ['JA0412'] })), false);
  assert.equal(ok(biz, me({ tags: ['JA1102'] })), true);
  assert.equal(ok(biz, me({ tags: ['JA1101'] })), true);
});

test('개인용, 겸용, 구분을 모르는 지원금은 그대로 보인다', () => {
  assert.equal(ok(item({ aud: 'p' }), me()), true);
  assert.equal(ok(item({ aud: 'pb' }), me()), true);
  assert.equal(ok(item(), me()), true);
});

test('사업자 전용이어도 다른 조건은 그대로 따진다', () => {
  const biz = item({ aud: 'b', sido: '부산광역시' });
  assert.equal(ok(biz, me({ tags: ['JA1102'] })), false);
});

test('사업자 보기에서는 가게·창업 상황을 안 골라도 사업자 지원금이 해당된다', () => {
  const biz = item({ aud: 'b' });
  assert.equal(matchItem(biz, me({ tags: [] }), { business: true }).ok, true);
  assert.equal(matchItem(item({ aud: 'b', sido: '부산광역시' }), me(), { business: true }).ok, false);
});

test('audienceOf: 개인용·사업자용 어느 쪽 목록에 들어가는지', async () => {
  const { audienceOf } = await import('../site/match.js');
  assert.deepEqual(audienceOf({ aud: 'p' }), { personal: true, business: false });
  assert.deepEqual(audienceOf({ aud: 'b' }), { personal: false, business: true });
  assert.deepEqual(audienceOf({ aud: 'pb' }), { personal: true, business: true });
  assert.deepEqual(audienceOf({}), { personal: true, business: false });
});

test('regionsFrom: 17개 시·도와 전국 시·군·구가 항상 있다', () => {
  const r = regionsFrom([]);
  assert.equal(Object.keys(r).length, 17);
  assert.equal(r['서울특별시'].length, 25);
  assert.ok(r['서울특별시'].includes('종로구'));
  assert.ok(r['충청북도'].includes('괴산군'));
  assert.deepEqual(r['세종특별자치시'], []);
  assert.deepEqual(r['제주특별자치도'], ['서귀포시', '제주시']);
});

test('regionsFrom: 데이터에만 있는 시·군·구도 더하고 가나다순으로 둔다', () => {
  const r = regionsFrom([
    item({ sido: '서울특별시', sigungu: '새로생긴구' }),
    item({ sido: '서울특별시', sigungu: '강남구' }),
    item(),
  ]);
  assert.equal(r['서울특별시'].length, 26);
  assert.equal(r['서울특별시'].filter((g) => g === '강남구').length, 1);
  assert.deepEqual(r['서울특별시'], [...r['서울특별시']].sort((x, y) => x.localeCompare(y, 'ko')));
});
