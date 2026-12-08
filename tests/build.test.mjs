import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, existsSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { assemble, checkSafe, writeSite } from '../pipeline/build.mjs';
import { sample } from '../pipeline/sample.mjs';

const fx = JSON.parse(readFileSync(new URL('./fixtures/gov24.json', import.meta.url), 'utf8'));
const SUMMARY = { line: '무주택 청년에게 월 20만원', who: '청년', amount: '월 20만원', deadline: '공고 시', where: '복지로' };
const cache = { A001: { updated: '2026-12-01 10:00:00', summary: SUMMARY } };
const NOW = new Date('2026-12-08T03:00:00+09:00');

const built = () => assemble(fx.list, fx.detail, fx.conditions, cache, NOW);
const item = (id) => built().index.items.find((i) => i.id === id);
const detail = (id) => built().details.find((d) => d.id === id);

test('목록 항목의 기본 모양', () => {
  assert.deepEqual(item('A001'), {
    id: 'A001', name: '청년월세 지원', field: '주거·자립', type: '현금',
    org: '국토교통부', sido: null, sigungu: null, regionKnown: true,
    line: '무주택 청년에게 월 20만원', deadline: '공고 시',
    cond: {
      gender: null, ageMin: 19, ageMax: 34, income: ['JA0201', 'JA0202'],
      groups: { family: [], household: ['JA0412'], school: [], work: [], farm: [], biz: [] },
    },
    aud: 'p',
    views: 12345,
  });
});

test('한 줄 요약: 캐시 → 서비스목적요약 → 지원내용 앞 60자', () => {
  assert.equal(item('A001').line, '무주택 청년에게 월 20만원');
  assert.equal(item('B002').line, '출산 가정을 축하하고 양육 부담을 덜어줍니다');
  assert.equal(item('C003').line.length, 60);
  assert.ok(fx.list[2].지원내용.startsWith(item('C003').line));
});

test('수정일시가 캐시와 다르면 옛 요약을 쓰지 않는다', () => {
  const stale = { A001: { updated: '2026-01-01', summary: SUMMARY } };
  const r = assemble(fx.list, fx.detail, fx.conditions, stale, NOW);
  assert.equal(r.index.items[0].line, '청년의 주거비 부담을 덜어줍니다');
  assert.equal(r.details[0].summary, null);
});

test('지역이 들어간다', () => {
  assert.equal(item('B002').sido, '서울특별시');
  assert.equal(item('B002').sigungu, '강남구');
  assert.equal(item('D004').regionKnown, false);
});

test('조건 행이 없으면 cond는 null', () => {
  assert.equal(item('C003').cond, null);
});

test('상세: 요약, 원문, 신청 주소', () => {
  const d = detail('A001');
  assert.deepEqual(d.summary, SUMMARY);
  assert.equal(d.raw.구비서류, '임대차계약서, 통장 사본');
  assert.equal(d.raw.지원대상, '19~34세 무주택 청년');
  assert.equal(d.applyUrl, 'https://www.bokjiro.go.kr');
  assert.equal(d.detailUrl, 'https://www.gov.kr/portal/rcvfvrSvc/dtlEx/A001');
  assert.equal(d.updated, '2026-12-01');
});

test('상세 행이 없어도 목록 정보로 상세를 만든다', () => {
  const d = detail('C003');
  assert.equal(d.summary, null);
  assert.equal(d.applyUrl, null);
  assert.equal(d.raw.지원대상, '부산 시민');
  assert.equal(d.raw.구비서류, '');
});

test('https가 아닌 주소는 버린다', () => {
  assert.equal(detail('C003').detailUrl, null);
  assert.equal(detail('B002').applyUrl, null);
});

test('기준일은 한국 시간 날짜', () => {
  assert.equal(built().meta.updatedAt, '2026-12-08');
  const lateUtc = assemble(fx.list, [], [], {}, new Date('2026-12-08T16:30:00Z'));
  assert.equal(lateUtc.meta.updatedAt, '2026-12-09');
  assert.equal(built().meta.count, 4);
});

test('서비스ID가 없거나 겹치는 행은 한 번만 들어간다', () => {
  const list = [...fx.list, fx.list[0], { 서비스명: 'ID 없음' }];
  assert.equal(assemble(list, [], [], {}, NOW).index.items.length, 4);
});

test('checkSafe: 절반 아래로 줄면 멈춘다', () => {
  assert.throws(() => checkSafe(10000, 4000), /shrunk/);
  assert.doesNotThrow(() => checkSafe(null, 30));
  assert.doesNotThrow(() => checkSafe(10000, 9000));
  assert.doesNotThrow(() => checkSafe(10000, 5000));
});

test('writeSite: index, meta, 상세 파일을 쓰고 옛 파일은 지운다', () => {
  const dir = join(mkdtempSync(join(tmpdir(), 'jw-')), 'data');
  mkdirSync(join(dir, 'detail'), { recursive: true });
  writeFileSync(join(dir, 'detail', 'OLD.json'), '{}');
  writeSite(dir, built());
  assert.equal(JSON.parse(readFileSync(join(dir, 'index.json'), 'utf8')).items.length, 4);
  assert.equal(JSON.parse(readFileSync(join(dir, 'meta.json'), 'utf8')).updatedAt, '2026-12-08');
  assert.equal(JSON.parse(readFileSync(join(dir, 'detail', 'A001.json'), 'utf8')).name, '청년월세 지원');
  assert.equal(existsSync(join(dir, 'detail', 'OLD.json')), false);
});

test('writeSite: 이상한 서비스ID는 파일 이름으로 쓰지 않는다', () => {
  const dir = join(mkdtempSync(join(tmpdir(), 'jw-')), 'data');
  const r = assemble([{ ...fx.list[0], 서비스ID: '../../evil' }, fx.list[1]], [], [], {}, NOW);
  assert.equal(r.index.items.length, 1);
  writeSite(dir, r);
  assert.equal(existsSync(join(dir, 'detail', 'B002.json')), true);
});

test('견본 데이터: 30건이고 여러 경우를 담는다', () => {
  const r = assemble(sample.list, sample.detail, sample.conditions, {}, NOW);
  const items = r.index.items;
  assert.equal(items.length, 30);
  assert.ok(items.some((i) => i.sido === null && i.regionKnown));
  assert.ok(items.some((i) => i.sido && !i.sigungu));
  assert.ok(items.some((i) => i.sigungu));
  assert.ok(items.some((i) => i.cond === null));
  assert.ok(items.some((i) => i.cond?.income));
  assert.ok(items.every((i) => i.line && i.name && i.field));
});

test('checkCoverage: 0건이면 멈춘다', async () => {
  const { checkCoverage } = await import('../pipeline/build.mjs');
  const r = assemble([{ svcId: 'A' }, { svcId: 'B' }], [], [], {}, NOW);
  assert.throws(() => checkCoverage(2, 2, 2, r), /no usable rows/);
});

test('checkCoverage: 받은 목록보다 훨씬 적게 남으면 멈춘다 (같은 페이지가 반복된 경우)', async () => {
  const { checkCoverage } = await import('../pipeline/build.mjs');
  const repeated = Array.from({ length: 10 }, () => fx.list[0]);
  const r = assemble(repeated, fx.detail, fx.conditions, {}, NOW);
  assert.throws(() => checkCoverage(10, 2, 2, r), /lost rows/);
});

test('checkCoverage: 조건이 거의 안 붙으면 멈춘다', async () => {
  const { checkCoverage } = await import('../pipeline/build.mjs');
  const conds = fx.conditions.map((c) => ({ ...c, 서비스ID: undefined, svcId: c.서비스ID }));
  const r = assemble(fx.list, fx.detail, conds, {}, NOW);
  assert.throws(() => checkCoverage(4, 2, 2, r), /conditions not joined/);
});

test('checkCoverage: 정상 데이터는 통과한다', async () => {
  const { checkCoverage } = await import('../pipeline/build.mjs');
  assert.doesNotThrow(() => checkCoverage(4, 2, 2, built()));
});

test('요약에 실패했다는 표시만 있는 캐시는 요약 없음으로 본다', () => {
  const failed = { A001: { updated: '2026-12-01 10:00:00', failed: true } };
  const r = assemble(fx.list, fx.detail, fx.conditions, failed, NOW);
  assert.equal(r.details[0].summary, null);
  assert.equal(r.index.items[0].line, '청년의 주거비 부담을 덜어줍니다');
});

test('목록 항목에 금액 한 마디(short)가 요약에 있을 때만 들어간다', () => {
  const c = { A001: { updated: '2026-12-01 10:00:00', summary: { ...SUMMARY, short: '월 최대 20만원' } } };
  const r = assemble(fx.list, fx.detail, fx.conditions, c, NOW);
  assert.equal(r.index.items[0].short, '월 최대 20만원');
  assert.equal('short' in r.index.items[1], false);
  assert.equal('short' in item('A001'), false);
});

test('견본 데이터는 금액 한 마디를 담고 있다', () => {
  const r = assemble(sample.list, sample.detail, sample.conditions, sample.cache, NOW);
  assert.ok(r.index.items.filter((i) => i.short).length >= 25);
  assert.ok(r.index.items.every((i) => !i.short || i.short.length <= 16));
});

test('사용자구분으로 개인용(p)·사업자용(b)을 나눈다', () => {
  assert.equal(item('A001').aud, 'p');
  assert.equal(item('B002').aud, 'p');
  assert.equal(item('C003').aud, 'b');
  assert.equal(item('D004').aud, 'pb');
});

test('사용자구분이 비었거나 모르는 값이면 aud를 넣지 않는다', () => {
  const list = [{ ...fx.list[0], 사용자구분: '' }, { ...fx.list[1], 사용자구분: '기타' }, { ...fx.list[2], 사용자구분: undefined }];
  const r = assemble(list, [], [], {}, NOW);
  assert.ok(r.index.items.every((i) => !('aud' in i)));
});

test('견본 데이터는 모두 개인용이다', () => {
  const r = assemble(sample.list, sample.detail, sample.conditions, sample.cache, NOW);
  assert.ok(r.index.items.every((i) => i.aud === 'p'));
});

test('조회수를 views로 담는다. 숫자가 아니거나 음수면 0', () => {
  assert.equal(item('A001').views, 12345);
  assert.equal(item('B002').views, 678);
  assert.equal(item('C003').views, 0);
  assert.equal(item('D004').views, 0);
});
