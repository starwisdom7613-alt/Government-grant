import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fetchAll } from '../pipeline/fetch.mjs';

// 가짜 API: total 건을 perPage씩 나눠 준다
function fakeApi(total, { failFirst = 0, shortBy = 0 } = {}) {
  const calls = [];
  let fails = failFirst;
  const impl = async (url) => {
    calls.push(String(url));
    if (fails > 0) {
      fails--;
      return { ok: false, status: 500, json: async () => ({}) };
    }
    const u = new URL(url);
    const page = Number(u.searchParams.get('page'));
    const perPage = Number(u.searchParams.get('perPage'));
    const start = (page - 1) * perPage;
    const n = Math.max(0, Math.min(perPage, total - shortBy - start));
    const data = Array.from({ length: n }, (_, i) => ({ 서비스ID: `S${start + i}` }));
    return {
      ok: true,
      status: 200,
      json: async () => ({ page, perPage, totalCount: total, currentCount: n, data }),
    };
  };
  return { impl, calls };
}

const quick = { key: 'K', retryDelayMs: 0 };

test('모든 페이지를 받아 합친다', async () => {
  const { impl, calls } = fakeApi(2500);
  const rows = await fetchAll('serviceList', { ...quick, fetchImpl: impl });
  assert.equal(rows.length, 2500);
  assert.equal(calls.length, 3);
  assert.ok(calls[0].startsWith('https://api.odcloud.kr/api/gov24/v3/serviceList?'));
  for (const [i, c] of calls.entries()) {
    assert.ok(c.includes(`page=${i + 1}`));
    assert.ok(c.includes('serviceKey=K'));
  }
  assert.equal(new Set(rows.map((r) => r.서비스ID)).size, 2500);
});

test('일시적인 오류는 다시 시도한다', async () => {
  const { impl } = fakeApi(10, { failFirst: 1 });
  const rows = await fetchAll('serviceList', { ...quick, fetchImpl: impl });
  assert.equal(rows.length, 10);
});

test('세 번 연속 실패하면 멈춘다', async () => {
  const { impl, calls } = fakeApi(10, { failFirst: 99 });
  await assert.rejects(fetchAll('serviceList', { ...quick, fetchImpl: impl }), /HTTP 500/);
  assert.equal(calls.length, 3);
});

test('받은 수가 전체 수와 다르면 incomplete 오류', async () => {
  const { impl } = fakeApi(2500, { shortBy: 300 });
  await assert.rejects(fetchAll('serviceList', { ...quick, fetchImpl: impl }), /incomplete/);
});

test('0건이면 empty 오류', async () => {
  const { impl } = fakeApi(0);
  await assert.rejects(fetchAll('serviceList', { ...quick, fetchImpl: impl }), /empty/);
});

test('오류 메시지에 인증키가 들어가지 않는다', async () => {
  const { impl } = fakeApi(10, { failFirst: 99 });
  await assert.rejects(
    fetchAll('serviceList', { key: 'SECRETKEY', retryDelayMs: 0, fetchImpl: impl }),
    (e) => !String(e.message).includes('SECRETKEY'),
  );
});
