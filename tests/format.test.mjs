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

test('applyLinks: 그 지원금의 정부24 페이지가 첫 번째, 기관 사이트가 두 번째', async () => {
  const { applyLinks } = await import('../site/format.js');
  const links = applyLinks({ applyUrl: 'https://www.hometax.go.kr', detailUrl: 'https://plus.gov.kr/portal/x?svcId=1' });
  assert.deepEqual(links, [
    { url: 'https://plus.gov.kr/portal/x?svcId=1', label: '정부24에서 신청·확인하기', primary: true },
    { url: 'https://www.hometax.go.kr', label: '신청 사이트 열기 (hometax.go.kr)', primary: false },
  ]);
});

test('applyLinks: 하나만 있으면 그것이 큰 버튼', async () => {
  const { applyLinks } = await import('../site/format.js');
  assert.deepEqual(applyLinks({ applyUrl: null, detailUrl: 'https://plus.gov.kr/a' }), [
    { url: 'https://plus.gov.kr/a', label: '정부24에서 신청·확인하기', primary: true },
  ]);
  assert.deepEqual(applyLinks({ applyUrl: 'https://www.bokjiro.go.kr/apply', detailUrl: null }), [
    { url: 'https://www.bokjiro.go.kr/apply', label: '신청 사이트 열기 (bokjiro.go.kr)', primary: true },
  ]);
});

test('applyLinks: https가 아니거나 이상한 주소는 버린다', async () => {
  const { applyLinks } = await import('../site/format.js');
  assert.deepEqual(applyLinks({ applyUrl: 'javascript:alert(1)', detailUrl: 'http://plus.gov.kr/a' }), []);
  assert.deepEqual(applyLinks({ applyUrl: 'https://', detailUrl: undefined }), []);
  assert.deepEqual(applyLinks(null), []);
});

test('applyLinks: 두 주소가 같으면 한 번만', async () => {
  const { applyLinks } = await import('../site/format.js');
  assert.equal(applyLinks({ applyUrl: 'https://plus.gov.kr/a', detailUrl: 'https://plus.gov.kr/a' }).length, 1);
});

test('contacts: "부서/전화번호" 모양에서 이름과 번호를 뽑는다', async () => {
  const { contacts } = await import('../site/format.js');
  assert.deepEqual(contacts('해양수산부 수산정책실 어선안전정책과/051-773-5555'), [
    { name: '해양수산부 수산정책실 어선안전정책과', phone: '051-773-5555', tel: '0517735555' },
  ]);
});

test('contacts: 여러 곳이 ||로 이어져 있으면 각각 뽑고 같은 번호는 한 번만', async () => {
  const { contacts } = await import('../site/format.js');
  assert.deepEqual(contacts('보건복지상담센터/129||주민센터/02-123-4567||콜센터/129').map((c) => c.phone), ['129', '02-123-4567']);
});

test('contacts: 대표번호, 괄호 지역번호, 띄어 쓴 번호도 읽는다', async () => {
  const { contacts } = await import('../site/format.js');
  assert.equal(contacts('고용노동부 고객상담센터/1350')[0].tel, '1350');
  assert.equal(contacts('주택도시기금 1566-9009')[0].phone, '1566-9009');
  assert.equal(contacts('구청 복지과 (02)2345-6789')[0].tel, '0223456789');
  assert.equal(contacts('군청/043 - 830 - 3114')[0].tel, '0438303114');
  assert.equal(contacts('☎ 044-200-5114')[0].phone, '044-200-5114');
});

test('contacts: 전화번호가 없으면 빈 배열', async () => {
  const { contacts } = await import('../site/format.js');
  assert.deepEqual(contacts('해당지역 지자체(세무서)/관할 세무서'), []);
  assert.deepEqual(contacts('2026년 1월 15일 34세 이하 300만원'), []);
  assert.deepEqual(contacts(''), []);
  assert.deepEqual(contacts(undefined), []);
});

test('contacts: 이름이 없으면 기본 이름을 쓴다', async () => {
  const { contacts } = await import('../site/format.js');
  assert.deepEqual(contacts('044-200-5114', '국토교통부'), [{ name: '국토교통부', phone: '044-200-5114', tel: '0442005114' }]);
});
