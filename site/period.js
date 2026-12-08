// 신청기한 글("2026.1.1.~2026.12.10.", "상시신청", "공고에 따름" …)을 읽어
// 오늘 신청할 수 있는지 판단한다.
const DATE = String.raw`(?:(\d{4})\s*[.년]\s*)?(\d{1,2})\s*[.월]\s*(\d{1,2})\s*[.일]?(?:\s*\([^)]{1,3}\))?`;
const RANGE = new RegExp(`${DATE}\\s*[~∼〜～]\\s*${DATE}`, 'g');
const ALWAYS = /상시|수시|연\s*중/;

const num = (d) => d.y * 10000 + d.m * 100 + d.d;
const valid = (m, d) => m >= 1 && m <= 12 && d >= 1 && d <= 31;

export function seoulToday(now = new Date()) {
  const [y, m, d] = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(now).split('-').map(Number);
  return { y, m, d };
}

// 글 안의 기간들을 오늘 기준의 실제 날짜 범위로 바꾼다
function ranges(text, today) {
  const out = [];
  for (const m of text.matchAll(RANGE)) {
    const [sy, sm, sd, ey, em, ed] = m.slice(1, 7).map((v) => (v === undefined ? null : Number(v)));
    if (!valid(sm, sd) || !valid(em, ed)) continue;
    const wraps = em * 100 + ed < sm * 100 + sd; // 11월~1월처럼 해를 넘김
    if (sy !== null) {
      const endYear = ey ?? (wraps ? sy + 1 : sy);
      out.push({ start: { y: sy, m: sm, d: sd }, end: { y: endYear, m: em, d: ed } });
    } else {
      // 연도가 없으면 해마다 돌아오는 기간으로 본다
      for (const y of wraps ? [today.y - 1, today.y] : [today.y]) {
        out.push({ start: { y, m: sm, d: sd }, end: { y: ey ?? (wraps ? y + 1 : y), m: em, d: ed } });
      }
    }
  }
  return out.filter((r) => num(r.end) >= num(r.start));
}

export function periodStatus(deadline, today = seoulToday()) {
  const text = String(deadline ?? '');
  const t = num(today);
  const all = ranges(text, today);

  const open = all.filter((r) => num(r.start) <= t && t <= num(r.end)).sort((a, b) => num(a.end) - num(b.end));
  if (open.length > 0) return { status: 'open', end: open[0].end };
  if (ALWAYS.test(text)) return { status: 'always' };
  const upcoming = all.filter((r) => num(r.start) > t).sort((a, b) => num(a.start) - num(b.start));
  if (upcoming.length > 0) return { status: 'upcoming', start: upcoming[0].start };
  if (all.length > 0) return { status: 'closed' };
  return { status: 'unknown' };
}

export const PERIOD_RANK = { open: 0, always: 1, upcoming: 2, unknown: 2, closed: 3 };
