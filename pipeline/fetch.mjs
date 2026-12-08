// 공공데이터포털 「대한민국 공공서비스(혜택) 정보」 API를 끝 페이지까지 받는다.
const BASE = 'https://api.odcloud.kr/api/gov24/v3';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchPage(endpoint, page, { key, fetchImpl, perPage, retryDelayMs }) {
  const url = new URL(`${BASE}/${endpoint}`);
  url.searchParams.set('page', String(page));
  url.searchParams.set('perPage', String(perPage));
  url.searchParams.set('returnType', 'JSON');
  url.searchParams.set('serviceKey', key);

  let lastError;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetchImpl(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = await res.json();
      if (!body || !Array.isArray(body.data)) throw new Error('bad response shape');
      return body;
    } catch (e) {
      // 인증키가 담긴 URL은 메시지에 넣지 않는다
      lastError = new Error(`${endpoint} page ${page}: ${e.message}`);
      if (attempt < 3) await sleep(retryDelayMs * attempt);
    }
  }
  throw lastError;
}

export async function fetchAll(endpoint, opts) {
  const o = { fetchImpl: globalThis.fetch, perPage: 1000, retryDelayMs: 2000, ...opts };
  if (!o.key) throw new Error('missing key');

  const first = await fetchPage(endpoint, 1, o);
  const total = Number(first.totalCount) || 0;
  if (total === 0) throw new Error(`${endpoint}: empty`);

  const rows = [...first.data];
  const pages = Math.ceil(total / o.perPage);
  for (let page = 2; page <= pages; page++) {
    const body = await fetchPage(endpoint, page, o);
    rows.push(...body.data);
  }
  if (rows.length !== total) {
    throw new Error(`${endpoint}: incomplete (${rows.length}/${total})`);
  }
  return rows;
}
