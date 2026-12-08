import { test } from 'node:test';
import assert from 'node:assert/strict';
import { periodStatus } from '../site/period.js';
import { sortResults } from '../site/match.js';

const TODAY = { y: 2026, m: 12, d: 8 };
const st = (text, today = TODAY) => periodStatus(text, today).status;

test('오늘이 신청 기간 안이면 open, 끝나는 날도 알려 준다', () => {
  assert.deepEqual(periodStatus('2026.1.1.~2026.12.10.', TODAY), { status: 'open', end: { y: 2026, m: 12, d: 10 } });
  assert.equal(st('2026. 2. 2.~12. 30.(예산 집행상황에 따라 변경될 수 있음)'), 'open');
  assert.equal(st('2026.12.08~2026.12.08'), 'open');
  assert.equal(st('2026년 11월 22일~12월 22일'), 'open');
  assert.equal(st('2026. 4. 1. ~ 2027. 3. 31.'), 'open');
});

test('여러 기간 중 하나라도 오늘을 포함하면 open', () => {
  assert.equal(st('(3분기) 2026.6.30.(화)~7.15.(수) / (4분기) 2026.11.30.(월)~12.15.(화)'), 'open');
});

test('연도가 없으면 해마다 돌아오는 기간으로 본다', () => {
  assert.equal(st('○ 정기신청 : 5.1.~5.31.', { y: 2026, m: 5, d: 20 }), 'open');
  assert.equal(st('매년 12월 1일 ~ 12월 31일'), 'open');
  assert.equal(st('11.20.~1.20.'), 'open');
  assert.equal(st('11.20.~1.20.', { y: 2027, m: 1, d: 5 }), 'open');
});

test('기간이 지났으면 closed, 아직이면 upcoming', () => {
  assert.equal(st('2026.02.25.~2026.06.30.'), 'closed');
  assert.equal(st('2025.04.01~2026.03.31'), 'closed');
  assert.equal(st('2027.1.2.~2027.1.31.'), 'upcoming');
  assert.equal(st('○ 정기신청 : 5.1.~5.31.'), 'closed');
});

test('상시·수시·연중은 always', () => {
  for (const t of ['상시신청', '수시', '연중', '연 중', '연중 신청 가능(단, 사업예산 소진 시 지원 불가)', '상시 신청(예산 소진 시 조기 종료될 수 있으며…)']) {
    assert.equal(st(t), 'always', t);
  }
});

test('날짜를 알 수 없는 글은 unknown', () => {
  for (const t of ['공고에 따름', '접수기관 별 상이', '분만일로부터 6개월 이내', '2025.10.~12월 중 신청', '24년 3월, 4월 모집 예정', '사업연도 2월말까지', '', undefined]) {
    assert.equal(st(t), 'unknown', String(t));
  }
});

test('말이 안 되는 날짜는 무시한다', () => {
  assert.equal(st('13.40.~15.99.'), 'unknown');
  assert.equal(st('제96조 5.1.~0.0.'), 'unknown');
});

test('sortResults: 지금 신청 기간인 것 → 언제나 신청 → 날짜 모름 → 지난 것', () => {
  const r = (id, deadline, type = '현금') => ({ it: { id, type, deadline, sido: null, sigungu: null }, m: { ok: true, badges: [] } });
  const sorted = sortResults([
    r('closed', '2026.02.25.~2026.06.30.'),
    r('always', '상시신청'),
    r('unknown', '공고에 따름'),
    r('open-late', '2026.1.1.~2026.12.31.'),
    r('open-soon', '2026.12.1.~2026.12.10.'),
    r('service-open', '2026.12.1.~2026.12.20.', '서비스'),
  ], TODAY).map((x) => x.it.id);
  assert.deepEqual(sorted, ['open-soon', 'open-late', 'always', 'unknown', 'closed', 'service-open']);
});

test('sortResults: 같은 묶음 안에서는 내가 고른 지역이 먼저, 그 안에서 신청 기간 순서', () => {
  const r = (id, deadline, sido, sigungu, type = '현금') => ({
    it: { id, type, deadline, sido: sido ?? null, sigungu: sigungu ?? null, regionKnown: true }, m: { ok: true, badges: [] },
  });
  const sorted = sortResults([
    r('national-open', '2026.12.1.~2026.12.10.'),
    r('national-always', '상시신청'),
    r('sido-always', '상시신청', '서울특별시'),
    r('sido-open', '2026.12.1.~2026.12.20.', '서울특별시'),
    r('gu-unknown', '공고에 따름', '서울특별시', '강남구'),
    r('gu-open', '2026.12.1.~2026.12.31.', '서울특별시', '강남구'),
    r('service-gu-open', '2026.12.1.~2026.12.31.', '서울특별시', '강남구', '서비스'),
  ], TODAY).map((x) => x.it.id);
  assert.deepEqual(sorted, [
    'gu-open', 'gu-unknown', 'sido-open', 'sido-always', 'national-open', 'national-always', 'service-gu-open',
  ]);
});

test('sortResults: 지역을 모르는 지원금은 전국 지원금 뒤', () => {
  const r = (id, regionKnown) => ({ it: { id, type: '현금', deadline: '상시', sido: null, sigungu: null, regionKnown }, m: { ok: true, badges: [] } });
  assert.deepEqual(sortResults([r('unknown', false), r('national', true)], TODAY).map((x) => x.it.id), ['national', 'unknown']);
});

test('needScore: 조회수가 많을수록, 생활에 급한 분야일수록 높다', async () => {
  const { needScore } = await import('../site/match.js');
  assert.ok(needScore({ views: 100000, field: '문화·환경' }) > needScore({ views: 100, field: '문화·환경' }));
  assert.ok(needScore({ views: 1000, field: '생활안정' }) > needScore({ views: 1000, field: '문화·환경' }));
  assert.ok(needScore({ views: 50000, field: '문화·환경' }) > needScore({ views: 500, field: '생활안정' }));
  assert.equal(needScore({}), needScore({ views: 0, field: '없는 분야' }));
  assert.ok(Number.isFinite(needScore({ views: 'abc', field: undefined })));
});

test('sortResults: 같은 조건이면 조회수 많고 필요한 것부터', () => {
  const r = (id, views, field = '생활안정') => ({
    it: { id, type: '현금', deadline: '상시신청', field, views, sido: null, sigungu: null, regionKnown: true }, m: { ok: true, badges: [] },
  });
  const sorted = sortResults([r('low', 10), r('high', 90000), r('mid', 3000), r('mid-culture', 3000, '문화·환경')], TODAY).map((x) => x.it.id);
  assert.deepEqual(sorted, ['high', 'mid', 'mid-culture', 'low']);
});

test('sortResults: 조회수는 지역·신청 기간 순서를 넘지 못한다', () => {
  const r = (id, views, deadline, sido) => ({
    it: { id, type: '현금', deadline, field: '생활안정', views, sido: sido ?? null, sigungu: null, regionKnown: true }, m: { ok: true, badges: [] },
  });
  const sorted = sortResults([
    r('national-popular', 999999, '상시신청'),
    r('national-open', 5, '2026.12.1.~2026.12.31.'),
    r('local-quiet', 1, '상시신청', '서울특별시'),
  ], TODAY).map((x) => x.it.id);
  assert.deepEqual(sorted, ['local-quiet', 'national-open', 'national-popular']);
});
