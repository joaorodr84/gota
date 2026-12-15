// One test over time. Each date carries its own limits as a vertical bar.
import { h, s } from './dom.js';
import { formatDate, formatNumber, t } from './i18n.js';
import { LABS } from './model.js';

const HEIGHT = 240;
const PAD = { left: 52, right: 24, top: 24, bottom: 32 };

/** Round steps (1, 2 or 5 times a power of ten) covering min to max. */
export function ticks(min, max, count = 4) {
  const raw = (max - min) / count;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].find((m) => m * power >= raw) * power;
  const from = Math.floor(min / step);
  const to = Math.ceil(max / step);
  return Array.from({ length: to - from + 1 }, (_, i) => Number(((from + i) * step).toPrecision(12)));
}

/**
 * `events` are dated things to mark, such as a medicine starting: a numbered line where it falls
 * between the first and last result. The caller lists what each number is.
 */
export function chart(series, title, events = [], marked = []) {
  // Drawn close to its size on screen, so text stays readable on a phone.
  const WIDTH = Math.max(300, Math.min(940, globalThis.innerWidth - 90));
  const numbers = series.flatMap((m) => [m.value, m.limits.low, m.limits.high]).filter((n) => n !== null);
  let min = Math.min(...numbers);
  let max = Math.max(...numbers);
  const margin = (max - min || Math.abs(max) || 1) * 0.12;
  // "< x" is a range that starts at zero, so zero has to be in view.
  const oneSided = series.some((m) => m.limits.low === null && m.limits.high !== null);
  min = oneSided ? Math.min(0, min) : Math.max(min - margin, Math.min(0, min));
  max += margin;
  const steps = ticks(min, max);
  [min, max] = [steps[0], steps.at(-1)];

  const times = series.map((m) => Date.parse(m.date));
  const span = times.at(-1) - times[0];
  const x = (i) => PAD.left + 24 + (span ? (times[i] - times[0]) / span : 0.5) * (WIDTH - PAD.left - PAD.right - 48);
  const y = (v) => PAD.top + (1 - (v - min) / (max - min)) * (HEIGHT - PAD.top - PAD.bottom);

  const tooltip = h('div', { class: 'tooltip', hidden: true });
  const box = h('div', { class: 'chart' });
  const show = (i) => {
    const m = series[i];
    tooltip.textContent = `${formatDate(m.date)} · ${LABS[m.lab]} · ${m.comparator ?? ''}${formatNumber(m.value)} ${m.unit ?? ''}`;
    tooltip.hidden = false;
    const scale = box.clientWidth / WIDTH;
    const half = tooltip.offsetWidth / 2;
    tooltip.style.left = `${Math.min(Math.max(x(i) * scale, half), box.clientWidth - half)}px`;
    tooltip.style.top = `${y(m.value) * scale}px`;
  };
  const hide = () => (tooltip.hidden = true);

  const grid = steps.map((value) => {
    return [
      s('line', { class: 'grid', x1: PAD.left, x2: WIDTH - PAD.right, y1: y(value), y2: y(value) }),
      s('text', { x: PAD.left - 8, y: y(value) + 4, 'text-anchor': 'end' }, formatNumber(value)),
    ];
  });

  // Values worth writing are the latest and those out of range; where two
  // would collide the later one wins, so walk from the end.
  const written = new Set();
  let nextValue = Infinity;
  for (let i = series.length - 1; i >= 0; i -= 1) {
    const worth = i === series.length - 1 || series[i].flag === 'high' || series[i].flag === 'low';
    if (worth && nextValue - x(i) > 28) {
      written.add(i);
      nextValue = x(i);
    }
  }

  // Dates closer than a label's width are not all written out.
  let lastLabel = -Infinity;
  const marks = series.map((m, i) => {
    const { low, high } = m.limits;
    const labelled = x(i) - lastLabel > 80;
    if (labelled) lastLabel = x(i);
    return s('g', {},
      (low !== null || high !== null) &&
        s('rect', { class: 'range', x: x(i) - 6, width: 12, rx: 3, y: y(high ?? max), height: Math.max(2, y(low ?? min) - y(high ?? max)) }),
      labelled && s('text', { x: x(i), y: HEIGHT - 10, 'text-anchor': 'middle' }, formatDate(m.date)),
      written.has(i) &&
        s('text', { class: 'label', x: x(i) + 10, y: y(m.value) - 8 }, formatNumber(m.value)),
    );
  });

  const points = series.map((m, i) => {
    const out = m.flag === 'high' || m.flag === 'low';
    return s('g', { tabindex: 0, 'aria-label': `${formatDate(m.date)}: ${formatNumber(m.value)} ${m.unit ?? ''}${out ? `, ${t(m.flag === 'high' ? 'above' : 'below')}` : ''}`,
      onmouseenter: () => show(i), onmouseleave: hide, onfocus: () => show(i), onblur: hide },
      // A ring around the dates being compared.
      marked.includes(m.date) && s('circle', { class: 'compared', cx: x(i), cy: y(m.value), r: 10 }),
      s('circle', { class: out ? 'dot out' : 'dot', cx: x(i), cy: y(m.value), r: 5 }),
      s('circle', { class: 'hit', cx: x(i), cy: y(m.value), r: 16 }),
    );
  });

  const eventLines = events.map((event, n) => {
    const time = Date.parse(event.date);
    if (!span || time < times[0] || time > times.at(-1)) return null;
    const at = PAD.left + 24 + ((time - times[0]) / span) * (WIDTH - PAD.left - PAD.right - 48);
    return s('g', {},
      s('line', { class: 'event', x1: at, x2: at, y1: PAD.top, y2: HEIGHT - PAD.bottom }),
      s('text', { class: 'label', x: at, y: PAD.top - 8, 'text-anchor': 'middle' }, String(n + 1)),
    );
  });

  box.append(
    s('svg', { viewBox: `0 0 ${WIDTH} ${HEIGHT}`, role: 'group', 'aria-label': title },
      grid,
      marks,
      eventLines,
      s('polyline', { class: 'series', points: series.map((m, i) => `${x(i)},${y(m.value)}`).join(' ') }),
      points,
    ),
    tooltip,
  );
  return box;
}
