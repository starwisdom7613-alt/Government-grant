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
