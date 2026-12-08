// 공고문처럼 한 덩어리로 붙은 긴 글을 읽기 좋은 문단으로 나눈다.
const BULLETS = '○●■□▶▷◆◇※◦•‣∙';
const BULLET_ANYWHERE = new RegExp(`[${BULLETS}]`, 'g');
const LEADING_MARK = new RegExp(`^(?:[${BULLETS}·*]|-(?=\\s))\\s*`);
// "1. " "2) " 같은 번호. "2026. 1. 1." 같은 날짜는 건드리지 않는다.
const NUMBERED = /(?<![\d.]\s*)(?<=^|\s)\d{1,2}[.)]\s+(?=\S)/g;
const SENTENCE_END = /(?<=[다요음임함됨까]\.)\s+/;

export function splitText(value) {
  const text = String(value ?? '').replace(/\r/g, '');
  const out = [];
  for (const rawLine of text.split('\n')) {
    const pieces = rawLine.replace(BULLET_ANYWHERE, '\n').replace(NUMBERED, '\n').split('\n');
    for (let piece of pieces) {
      piece = piece.trim().replace(LEADING_MARK, '').trim();
      if (!piece) continue;
      if (piece.length > 100) out.push(...piece.split(SENTENCE_END).map((s) => s.trim()).filter(Boolean));
      else out.push(piece);
    }
  }
  return out;
}

// "현금||서비스(의료)" 같은 지원유형을 "현금 · 의료 서비스"처럼 읽기 좋게 바꾼다.
export function typeLabel(type) {
  const parts = String(type ?? '').split('||').map((p) => p.trim()).filter(Boolean).map((p) => {
    const m = p.match(/^(현금|서비스|기타)\(([^)]+)\)$/);
    if (!m) return p;
    return m[1] === '서비스' ? `${m[2]} 서비스` : m[2];
  });
  return [...new Set(parts)].join(' · ');
}

function safeUrl(value) {
  try {
    const u = new URL(String(value ?? ''));
    return u.protocol === 'https:' && u.hostname.includes('.') ? u : null;
  } catch {
    return null;
  }
}

// 상세 화면의 버튼. 정부24의 "그 지원금 전용 페이지"를 먼저, 기관 대표 사이트를 그다음에 둔다.
export function applyLinks(detail) {
  const gov = safeUrl(detail?.detailUrl);
  const site = safeUrl(detail?.applyUrl);
  const links = [];
  if (gov) links.push({ url: String(detail.detailUrl).trim(), label: '정부24에서 신청·확인하기', primary: true });
  if (site && site.href !== gov?.href) {
    links.push({ url: String(detail.applyUrl).trim(), label: `신청 사이트 열기 (${site.hostname.replace(/^www\./, '')})`, primary: !gov });
  }
  return links;
}

// 지역번호가 있는 번호(02-123-4567), 대표번호(1566-9009)
const PHONE = /(?:\(?0\d{1,2}\)?\s*[-.\s]\s*|\(0\d{1,2}\)\s*)\d{3,4}\s*[-.\s]\s*\d{4}|1[3-9]\d{2}\s*[-.]\s*\d{4}/;
// 110, 129, 1350 같은 짧은 상담번호는 칸 전체가 그 번호일 때만 인정한다
const SHORT_PHONE = /^1\d{2,3}$/;

// 문의처 글("부서/번호||부서/번호")에서 전화 걸 수 있는 곳을 뽑는다.
export function contacts(value, fallbackName = '') {
  const out = [];
  const seen = new Set();
  for (const part of String(value ?? '').split('||')) {
    const text = part.trim();
    if (!text) continue;
    let match = text.match(PHONE)?.[0] ?? null;
    if (!match) {
      const last = text.split('/').pop().replace(/[☎\s]/g, '');
      if (SHORT_PHONE.test(last)) match = last;
    }
    if (!match) continue;
    const tel = match.replace(/\D/g, '');
    if (seen.has(tel)) continue;
    seen.add(tel);
    const phone = match.replace(/[()]/g, ' ').trim().split(/[-.\s]+/).filter(Boolean).join('-');
    const name = text.replace(match, '').replace(/[☎/|:,\s]+$/g, '').replace(/^[☎/|:,\s]+/g, '').trim();
    out.push({ name: name || fallbackName, phone, tel });
  }
  return out;
}
