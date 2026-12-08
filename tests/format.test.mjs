import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitText } from '../site/format.js';
import { isCash, supportKind, sortResults } from '../site/match.js';
import { typeLabel } from '../site/format.js';

test('줄바꿈마다 문단을 나눈다', () => {
  assert.deepEqual(splitText('첫째 줄\n둘째 줄\r\n\n셋째 줄'), ['첫째 줄', '둘째 줄', '셋째 줄']);
});

test('글머리 기호 앞에서 나누고 기호는 뗀다', () => {
  assert.deepEqual(splitText('○ 월 20만원 지원 ○ 최대 24개월 ※ 소득 기준 있음'), ['월 20만원 지원', '최대 24개월', '소득 기준 있음']);
  assert.deepEqual(splitText('- 생계비\n- 의료비\n· 주거비'), ['생계비', '의료비', '주거비']);
  assert.deepEqual(splitText('1. 대상 확인 2. 신청서 제출'), ['대상 확인', '신청서 제출']);
});

test('숫자 사이의 점이나 빼기는 나누지 않는다', () => {
  assert.deepEqual(splitText('월 78.3만원~199.46만원 지원'), ['월 78.3만원~199.46만원 지원']);
  assert.deepEqual(splitText('19~34세 무주택 청년 (2024-2026)'), ['19~34세 무주택 청년 (2024-2026)']);
});

test('긴 글은 문장이 끝나는 곳에서 나눈다', () => {
  const long = `${'가'.repeat(70)}합니다. ${'나'.repeat(70)}지원한다. 끝입니다.`;
  assert.equal(splitText(long).length, 3);
  assert.deepEqual(splitText('짧은 글입니다. 나누지 않아요.'), ['짧은 글입니다. 나누지 않아요.']);
});

test('빈 값은 빈 배열', () => {
  assert.deepEqual(splitText(''), []);
  assert.deepEqual(splitText(undefined), []);
  assert.deepEqual(splitText('  \n ○ \n'), []);
});

test('isCash: 돈으로 받는 지원만 참', () => {
  for (const t of ['현금', '현금||이용권', '현금(장학금)']) assert.equal(isCash(t), true, t);
  for (const t of ['현금(감면)', '현금(융자)', '현금(보험)', '이용권', '서비스', '현물', '', undefined]) assert.equal(isCash(t), false, String(t));
});

test('supportKind: 현금, 보험, 그 밖으로 나눈다', () => {
  assert.equal(supportKind('현금'), 'cash');
  assert.equal(supportKind('현금(장학금)'), 'cash');
  assert.equal(supportKind('현금||현금(보험)'), 'cash');
  assert.equal(supportKind('현금(보험)'), 'insurance');
  assert.equal(supportKind('현금(보험)||서비스(의료)'), 'insurance');
  assert.equal(supportKind('현금(감면)||현금(융자)'), 'other');
  assert.equal(supportKind('이용권'), 'other');
  assert.equal(supportKind(undefined), 'other');
});

test('sortResults: 현금 다음에 보험, 그다음 나머지', () => {
  const r = (id, type) => ({ it: { id, type, sido: null, sigungu: null }, m: { ok: true, badges: [] } });
  const sorted = sortResults([r('service', '서비스'), r('insurance', '현금(보험)'), r('cash', '현금'), r('loan', '현금(융자)')]).map((x) => x.it.id);
  assert.deepEqual(sorted, ['cash', 'insurance', 'service', 'loan']);
});

test('typeLabel: 세로줄로 이어진 유형을 읽기 좋게 바꾼다', () => {
  assert.equal(typeLabel('현금||이용권'), '현금 · 이용권');
  assert.equal(typeLabel('현금(보험)'), '보험');
  assert.equal(typeLabel('현금(감면) || 현금(융자)'), '감면 · 융자');
  assert.equal(typeLabel('서비스(의료)||기타(교육)||기타'), '의료 서비스 · 교육 · 기타');
  assert.equal(typeLabel('현금||현금'), '현금');
  assert.equal(typeLabel(''), '');
  assert.equal(typeLabel(undefined), '');
});

test('sortResults: 돈으로 받는 지원이 맨 위, 그 안에서는 우리 동네가 먼저', () => {
  const r = (id, type, sido, badges = []) => ({ it: { id, type, sido: sido ?? null, sigungu: null }, m: { ok: true, badges } });
  const sorted = sortResults([
    r('service-national', '서비스'),
    r('cash-national', '현금'),
    r('service-local', '서비스', '서울특별시'),
    r('cash-local', '현금', '서울특별시'),
    r('cash-national-badge', '현금', null, ['소득 조건 있음']),
    r('loan', '현금(융자)'),
  ]).map((x) => x.it.id);
  assert.deepEqual(sorted, ['cash-local', 'cash-national', 'cash-national-badge', 'service-local', 'service-national', 'loan']);
});
