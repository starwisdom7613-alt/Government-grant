// 정부 데이터를 받아 사이트가 읽는 정적 JSON(site/data/)을 만든다.
import { readFileSync, writeFileSync, mkdirSync, rmSync, renameSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchAll } from './fetch.mjs';
import { parseRegion } from './region.mjs';
import { normalizeConditions } from './conditions.mjs';
import { updateSummaries } from './summarize.mjs';

const SAFE_ID = /^[A-Za-z0-9_-]{1,64}$/;

const text = (v) => (v === null || v === undefined ? '' : String(v).trim());
const httpsOnly = (v) => (/^https:\/\/[^\s]+$/i.test(text(v)) ? text(v) : null);
const firstLine = (v, n) => text(v).replace(/\s+/g, ' ').slice(0, n);

// 사용자구분(개인, 가구, 소상공인, 법인/시설/단체 …)을 개인용 p, 사업자용 b로 줄인다
function audience(value) {
  const v = text(value);
  const personal = /개인|가구/.test(v);
  const business = /소상공인|법인|시설|단체|기업|사업자/.test(v);
  return `${personal ? 'p' : ''}${business ? 'b' : ''}`;
}

function seoulDate(now) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(now);
}

export function assemble(list, details, conds, cache, now) {
  const detailById = new Map(details.map((d) => [d.서비스ID, d]));
  const condById = new Map(conds.map((c) => [c.서비스ID, c]));
  const seen = new Set();
  const items = [];
  const outDetails = [];

  for (const svc of list) {
    const id = text(svc.서비스ID);
    if (!SAFE_ID.test(id) || seen.has(id)) continue;
    seen.add(id);

    const hasDetail = detailById.has(id);
    const d = detailById.get(id) ?? {};
    const cached = cache[id];
    const summary = cached && cached.updated === svc.수정일시 && cached.summary ? cached.summary : null;
    const region = parseRegion(svc.소관기관유형, svc.소관기관명);

    items.push({
      id,
      name: text(svc.서비스명),
      field: text(svc.서비스분야) || '기타',
      type: text(svc.지원유형),
      org: text(svc.소관기관명),
      ...region,
      line: summary?.line || firstLine(svc.서비스목적요약, 80) || firstLine(svc.지원내용, 60) || text(svc.서비스명),
      deadline: firstLine(svc.신청기한, 60),
      cond: normalizeConditions(condById.get(id)),
      ...(summary?.short ? { short: summary.short } : {}),
      ...(audience(svc.사용자구분) ? { aud: audience(svc.사용자구분) } : {}),
      views: Number.isFinite(Number(svc.조회수)) && Number(svc.조회수) > 0 ? Math.floor(Number(svc.조회수)) : 0,
    });

    outDetails.push({
      id,
      name: text(svc.서비스명),
      summary,
      raw: {
        지원대상: text(svc.지원대상 ?? d.지원대상),
        선정기준: text(svc.선정기준 ?? d.선정기준),
        지원내용: text(svc.지원내용 ?? d.지원내용),
        신청방법: text(svc.신청방법 ?? d.신청방법),
        신청기한: text(svc.신청기한 ?? d.신청기한),
        구비서류: text(d.구비서류),
        문의처: text(d.문의처 ?? svc.전화문의),
      },
      applyUrl: httpsOnly(d.온라인신청사이트URL),
      detailUrl: httpsOnly(svc.상세조회URL),
      org: text(svc.소관기관명),
      updated: text(svc.수정일시).slice(0, 10),
      hasDetail,
    });
  }

  return {
    index: { items },
    details: outDetails,
    meta: { updatedAt: seoulDate(now), count: items.length },
  };
}

export function checkSafe(prevCount, newCount) {
  if (typeof prevCount === 'number' && prevCount > 0 && newCount < prevCount * 0.5) {
    throw new Error(`shrunk: ${prevCount} → ${newCount}. 반쪽 데이터로 덮어쓰지 않고 멈춥니다.`);
  }
}

// 데이터 모양이 달라져 조용히 빈 사이트가 되는 일을 막는다
export function checkCoverage(listLen, detailLen, condLen, built) {
  const items = built.index.items;
  if (items.length === 0) throw new Error('no usable rows: 목록에서 쓸 수 있는 지원금이 0건입니다. 데이터 모양이 바뀌었을 수 있습니다.');
  if (items.length < listLen * 0.9) {
    throw new Error(`lost rows: 받은 ${listLen}건 중 ${items.length}건만 남았습니다. 같은 페이지가 반복됐거나 서비스ID가 이상합니다.`);
  }
  const withCond = items.filter((i) => i.cond !== null).length;
  if (condLen > 0 && withCond < Math.min(condLen, items.length) * 0.5) {
    throw new Error(`conditions not joined: 조건 ${condLen}건 중 ${withCond}건만 지원금과 연결됐습니다.`);
  }
  const withDetail = built.details.filter((d) => d.hasDetail).length;
  if (detailLen > 0 && withDetail < Math.min(detailLen, items.length) * 0.5) {
    throw new Error(`details not joined: 상세 ${detailLen}건 중 ${withDetail}건만 지원금과 연결됐습니다.`);
  }
}

// 임시 폴더에 다 쓴 뒤 한 번에 바꿔치기한다
export function writeSite(dir, built) {
  const tmp = `${dir}.tmp`;
  rmSync(tmp, { recursive: true, force: true });
  mkdirSync(join(tmp, 'detail'), { recursive: true });
  writeFileSync(join(tmp, 'index.json'), JSON.stringify(built.index));
  writeFileSync(join(tmp, 'meta.json'), JSON.stringify(built.meta));
  for (const d of built.details) {
    writeFileSync(join(tmp, 'detail', `${d.id}.json`), JSON.stringify(d));
  }
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dirname(dir), { recursive: true });
  renameSync(tmp, dir);
}

async function previousCount(siteUrl) {
  if (!siteUrl) return null;
  try {
    const res = await fetch(`${siteUrl.replace(/\/$/, '')}/data/meta.json`);
    if (!res.ok) return null;
    const meta = await res.json();
    return meta.sample ? null : Number(meta.count) || null;
  } catch {
    return null;
  }
}

async function main() {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const outDir = join(root, 'site', 'data');
  const cachePath = join(root, 'data', 'summaries.json');
  const key = process.env.DATA_GO_KR_KEY;
  const useSample = process.argv.includes('--sample') || !key;

  if (useSample) {
    const { sample } = await import('./sample.mjs');
    const built = assemble(sample.list, sample.detail, sample.conditions, sample.cache, new Date());
    built.meta.sample = true;
    writeSite(outDir, built);
    console.log(`견본 데이터 ${built.meta.count}건으로 만들었습니다.`);
    return;
  }

  const list = await fetchAll('serviceList', { key });
  const detail = await fetchAll('serviceDetail', { key });
  const conditions = await fetchAll('supportConditions', { key });
  console.log(`받음: 목록 ${list.length}, 상세 ${detail.length}, 조건 ${conditions.length}`);

  const oldCache = existsSync(cachePath) ? JSON.parse(readFileSync(cachePath, 'utf8')) : {};

  // 돈이 드는 요약을 하기 전에 데이터가 멀쩡한지 먼저 본다
  const draft = assemble(list, detail, conditions, oldCache, new Date());
  checkCoverage(list.length, detail.length, conditions.length, draft);
  checkSafe(await previousCount(process.env.SITE_URL), draft.meta.count);

  const max = Number(process.env.MAX_SUMMARIES ?? 1500);
  const { cache, made, failed, aborted } = await updateSummaries(list, oldCache, {
    apiKey: process.env.ANTHROPIC_API_KEY,
    max: Number.isFinite(max) && max >= 0 ? max : 1500,
  });
  writeFileSync(cachePath, JSON.stringify(cache));
  console.log(`쉬운 요약: 새로 ${made}건, 실패 ${failed}건`);

  const built = assemble(list, detail, conditions, cache, new Date());
  writeSite(outDir, built);
  // 요약이 통째로 실패했으면 사이트는 올리되, 워크플로 마지막 단계가 실패로 알리게 표시를 남긴다
  const flag = join(root, '.summary-failed');
  rmSync(flag, { force: true });
  if (aborted || (failed > 0 && made === 0)) {
    writeFileSync(flag, `쉬운 요약이 ${failed}건 연속으로 실패했습니다. ANTHROPIC_API_KEY와 사용 한도를 확인하세요.\n`);
    console.log('::warning::쉬운 요약이 모두 실패했습니다. ANTHROPIC_API_KEY와 사용 한도를 확인하세요.');
  }
  console.log(`사이트 데이터 ${built.meta.count}건, 기준일 ${built.meta.updatedAt}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e) => {
    console.error(`실패: ${e.message}`);
    process.exit(1);
  });
}
