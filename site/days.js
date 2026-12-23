// Dates for the tracker, always in local time.
export const dayKey = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const shift = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

export function streaks(log, now) {
  const done = d => !!log[dayKey(d)]?.done;
  let current = 0;
  // Today still counts as open until midnight, so a streak survives until then.
  for (let d = done(now) ? now : shift(now, -1); done(d); d = shift(d, -1)) current++;
  const keys = Object.keys(log).filter(k => log[k].done).sort();
  let best = 0, run = 0, last;
  for (const k of keys) {
    const [y, m, n] = k.split('-').map(Number), d = new Date(y, m - 1, n);
    run = last && dayKey(shift(last, 1)) === k ? run + 1 : 1;
    best = Math.max(best, run); last = d;
  }
  return { current, best, total: keys.length };
}

// The month's days, Monday first, with blanks before the 1st.
export function monthCells(first) {
  const y = first.getFullYear(), m = first.getMonth(), n = new Date(y, m + 1, 0).getDate();
  return [...Array((new Date(y, m, 1).getDay() + 6) % 7).fill(null), ...Array.from({ length: n }, (_, i) => new Date(y, m, i + 1))];
}
