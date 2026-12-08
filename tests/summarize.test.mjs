import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summarizeOne, updateSummaries } from '../pipeline/summarize.mjs';

const GOOD = {
  line: '무주택 청년에게 월 20만원',
  who: '19~34세 무주택 청년',
  amount: '월 최대 20만원, 24개월',
  deadline: '상시 신청',
  where: '복지로',
};

// 가짜 Claude API
function fakeClaude(reply) {
  const calls = [];
  const impl = async (url, init) => {
    calls.push({ url: String(url), init });
    const r = typeof reply === 'function' ? reply(calls.length) : reply;
    if (r.status) return { ok: false, status: r.status, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => ({ content: [{ type: 'text', text: r.text }] }) };
  };
  return { impl, calls };
}

const svc = (id, updated = '2026-12-01') => ({
  서비스ID: id, 서비스명: `지원금 ${id}`, 수정일시: updated,
  지원대상: '청년', 선정기준: '무주택', 지원내용: '월 20만원', 신청방법: '온라인', 신청기한: '상시',
});

test('정상 응답은 다섯 항목 요약이 된다', async () => {
  const { impl, calls } = fakeClaude({ text: JSON.stringify(GOOD) });
  const s = await summarizeOne(svc('A'), { apiKey: 'k', fetchImpl: impl });
  assert.deepEqual(s, GOOD);
  assert.equal(calls[0].url, 'https://api.anthropic.com/v1/messages');
  assert.equal(calls[0].init.headers['x-api-key'], 'k');
  assert.equal(calls[0].init.headers['anthropic-version'], '2023-06-01');
  const body = JSON.parse(calls[0].init.body);
  assert.equal(body.model, 'claude-haiku-5-5');
  assert.ok(body.messages[0].content.includes('지원금 A'));
});

test('코드 블록으로 감싼 JSON도 읽는다', async () => {
  const { impl } = fakeClaude({ text: '```json\n' + JSON.stringify(GOOD) + '\n```' });
  assert.deepEqual(await summarizeOne(svc('A'), { apiKey: 'k', fetchImpl: impl }), GOOD);
});

test('수정일시가 같으면 다시 부르지 않고, 다르면 다시 부른다', async () => {
  const { impl, calls } = fakeClaude({ text: JSON.stringify(GOOD) });
  const cache = { A: { updated: '2026-12-01', summary: GOOD }, B: { updated: '2026-11-01', summary: GOOD } };
  const r = await updateSummaries([svc('A'), svc('B')], cache, { apiKey: 'k', fetchImpl: impl });
  assert.equal(calls.length, 1);
  assert.equal(r.made, 1);
  assert.equal(r.cache.B.updated, '2026-12-01');
});

test('키가 없으면 아무것도 부르지 않는다', async () => {
  const { impl, calls } = fakeClaude({ text: JSON.stringify(GOOD) });
  const cache = { A: { updated: 'old', summary: GOOD } };
  const r = await updateSummaries([svc('A'), svc('B')], cache, { fetchImpl: impl });
  assert.equal(calls.length, 0);
  assert.equal(r.made, 0);
  assert.deepEqual(r.cache, cache);
});

test('max만큼만 만들고 나머지는 다음 실행으로 남긴다', async () => {
  const { impl, calls } = fakeClaude({ text: JSON.stringify(GOOD) });
  const services = ['A', 'B', 'C', 'D', 'E'].map((id) => svc(id));
  const r = await updateSummaries(services, {}, { apiKey: 'k', fetchImpl: impl, max: 2 });
  assert.equal(calls.length, 2);
  assert.equal(r.made, 2);
  assert.equal(Object.keys(r.cache).length, 2);
});

for (const [name, reply] of [
  ['JSON이 아닌 응답', { text: '죄송하지만 요약할 수 없습니다.' }],
  ['HTTP 500', { status: 500 }],
  ['항목 누락', { text: JSON.stringify({ line: '한 줄' }) }],
  ['너무 긴 한 줄 요약', { text: JSON.stringify({ ...GOOD, line: '가'.repeat(61) }) }],
  ['문자열이 아닌 항목', { text: JSON.stringify({ ...GOOD, who: ['청년'] }) }],
]) {
  test(`${name}: 그 건만 실패로 세고 계속한다`, async () => {
    const { impl } = fakeClaude((n) => (n === 1 ? reply : { text: JSON.stringify(GOOD) }));
    const r = await updateSummaries([svc('A'), svc('B')], {}, { apiKey: 'k', fetchImpl: impl, concurrency: 1 });
    assert.equal(r.failed, 1);
    assert.equal(r.made, 1);
    assert.equal(r.cache.A.summary, undefined);
    assert.equal(r.cache.A.failed, true);
    assert.deepEqual(r.cache.B.summary, GOOD);
  });
}

test('없어진 지원금의 요약은 캐시에서 지운다', async () => {
  const { impl } = fakeClaude({ text: JSON.stringify(GOOD) });
  const cache = { GONE: { updated: 'x', summary: GOOD }, A: { updated: '2026-12-01', summary: GOOD } };
  const r = await updateSummaries([svc('A')], cache, { apiKey: 'k', fetchImpl: impl });
  assert.deepEqual(Object.keys(r.cache), ['A']);
});

test('연속으로 계속 실패하면 일찍 멈추고 aborted로 알린다', async () => {
  const { impl, calls } = fakeClaude({ status: 401 });
  const services = Array.from({ length: 100 }, (_, i) => svc(`S${i}`));
  const r = await updateSummaries(services, {}, { apiKey: 'bad', fetchImpl: impl, concurrency: 1, retryDelayMs: 0 });
  assert.equal(r.aborted, true);
  assert.equal(r.made, 0);
  assert.ok(calls.length <= 25, `호출 ${calls.length}회`);
});

test('429는 잠시 뒤 다시 시도한다', async () => {
  const { impl, calls } = fakeClaude((n) => (n === 1 ? { status: 429 } : { text: JSON.stringify(GOOD) }));
  const r = await updateSummaries([svc('A')], {}, { apiKey: 'k', fetchImpl: impl, retryDelayMs: 0 });
  assert.equal(r.made, 1);
  assert.equal(calls.length, 2);
  assert.equal(r.aborted, false);
});

test('지난번에 실패한 건은 뒤로 미뤄 새 건이 먼저 요약된다', async () => {
  const { impl, calls } = fakeClaude({ text: JSON.stringify(GOOD) });
  const cache = { A: { updated: '2026-12-01', failed: true } };
  const r = await updateSummaries([svc('A'), svc('B')], cache, { apiKey: 'k', fetchImpl: impl, max: 1, concurrency: 1 });
  assert.equal(calls.length, 1);
  assert.ok(JSON.parse(calls[0].init.body).messages[0].content.includes('지원금 B'));
  assert.deepEqual(r.cache.B.summary, GOOD);
  const again = await updateSummaries([svc('A'), svc('B')], r.cache, { apiKey: 'k', fetchImpl: impl, concurrency: 1 });
  assert.deepEqual(again.cache.A.summary, GOOD);
  assert.equal(again.cache.A.failed, undefined);
});

test('short(금액 한 마디)는 있으면 담고, 없어도 실패가 아니다', async () => {
  const withShort = fakeClaude({ text: JSON.stringify({ ...GOOD, short: '월 최대 20만원' }) });
  assert.equal((await summarizeOne(svc('A'), { apiKey: 'k', fetchImpl: withShort.impl })).short, '월 최대 20만원');
  const without = fakeClaude({ text: JSON.stringify(GOOD) });
  assert.equal('short' in (await summarizeOne(svc('A'), { apiKey: 'k', fetchImpl: without.impl })), false);
});

test('short가 너무 길거나 글자가 아니면 버리고 나머지는 살린다', async () => {
  const long = fakeClaude({ text: JSON.stringify({ ...GOOD, short: '가'.repeat(17) }) });
  assert.deepEqual(await summarizeOne(svc('A'), { apiKey: 'k', fetchImpl: long.impl }), GOOD);
  const bad = fakeClaude({ text: JSON.stringify({ ...GOOD, short: 123 }) });
  assert.deepEqual(await summarizeOne(svc('A'), { apiKey: 'k', fetchImpl: bad.impl }), GOOD);
});
