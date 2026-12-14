// The goal-post gauge and the small trend line used in each row.
import { s } from './dom.js';
import { gaugePositions } from './model.js';

const percent = (fraction) => `${(3 + fraction * 94).toFixed(1)}%`;

export function gauge(measurement, label) {
  const at = gaugePositions(measurement.value, measurement.limits);
  if (!at) return null;
  const out = measurement.flag === 'high' || measurement.flag === 'low';
  const post = (x) => x !== null && s('line', { class: 'post', x1: percent(x), x2: percent(x), y1: 3, y2: 21 });
  return s('svg', { width: '100%', height: 24, role: 'img', 'aria-label': label },
    s('line', { class: 'track', x1: '0', x2: '100%', y1: 12, y2: 12 }),
    s('line', { class: 'between', x1: percent(at.low ?? 0), x2: percent(at.high ?? 1), y1: 12, y2: 12 }),
    post(at.low),
    post(at.high),
    s('circle', { class: out ? 'dot out' : 'dot', cx: percent(at.value), cy: 12, r: 6 }),
  );
}

export function sparkline(series) {
  if (series.length < 2) return null;
  const values = series.map((m) => m.value);
  const min = Math.min(...values);
  const range = Math.max(...values) - min || 1;
  const points = values.map((v, i) => `${(i / (values.length - 1)) * 96 + 2},${22 - ((v - min) / range) * 18}`);
  return s('svg', { width: 100, height: 24, 'aria-hidden': 'true' }, s('polyline', { class: 'spark', points: points.join(' ') }));
}
