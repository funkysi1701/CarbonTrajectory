import { icon } from './icons.js';

export const names = { electricity: 'Electricity', gas: 'Natural gas', driving: 'Driving' };
export const categories = Object.keys(names);
export const coverageLabel = ({ covered, expected }) =>
  covered < expected ? `Partial · ${covered}/${expected}` : 'Unverified';
export const num = (n, digits = 1) => n.toLocaleString('en-GB', { maximumFractionDigits: digits });
export const kg = (n) => n.toLocaleString('en-GB', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
export const money = (n) =>
  n == null ? '—' : n.toLocaleString('en-GB', { style: 'currency', currency: 'GBP' });
export const dateLabel = (date, short = false) =>
  new Date(date).toLocaleString('en-GB', {
    month: short ? 'short' : 'long',
    year: short ? undefined : 'numeric',
    timeZone: 'UTC',
  });
export function shift(month, n) {
  const d = new Date(month);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 10);
}
export const symbol = (c) => `<span class="symbol ${c}">${icon(c, 21)}</span>`;
const colours = { electricity: '#7668dc', gas: '#f59e49', driving: '#109d82' };
const find = (s, c) => s?.lines.find((l) => l.category === c);
const comparable = (s, prev) =>
  prev && !s.incomplete && !prev.incomplete &&
  s.lines.length === prev.lines.length && s.lines.every((l) => find(prev, l.category));

function difference(value, previous) {
  const delta = value - previous;
  const amount = previous === 0 ? kg(value) + ' kg' : num(Math.abs(delta / previous) * 100) + '%';
  const direction = delta > 0 ? 'Increase' : delta < 0 ? 'Decrease' : 'No change';
  return `<span class="delta ${delta > 0 ? 'up' : ''}" aria-label="${direction} · ${amount}">${delta ? icon(delta < 0 ? 'fall' : 'rise', 14) : ''} ${amount}</span>`;
}

function monthComparison(current, previous) {
  const changes = new Map();
  let now = 0, before = 0;
  for (const line of current.lines) {
    const prior = find(previous, line.category);
    if (!prior || prior.coverage || line.coverage) continue;
    changes.set(line.category, difference(line.kg, prior.kg));
    now += line.kg;
    before += prior.kg;
  }
  if (!changes.size) return { changes };
  const [first, second] = changes.keys();
  const scope = changes.size === categories.length ? '' :
    names[first] + (second ? ' and ' + second : '') + ' only';
  return { changes, total: difference(now, before), scope };
}

function chart(series) {
  const width = 620,
    height = 158,
    max = Math.max(...series.map((r) => r.data?.kg || 0), 1);
  const step = 10 ** Math.floor(Math.log10(max / 4)) / 4;
  const tick = Math.ceil(max / 4 / step) * step;
  const points = series.map(({ data, date }, i) => ({
    x: (width * i) / (series.length - 1),
    y: data ? height * (1 - data.kg / (tick * 4)) : null,
    data,
    date,
  }));
  let curves = '',
    markers = '',
    path = '',
    start = 0;
  for (const [i, p] of points.entries()) {
    if (!p.data) continue;
    const prev = points[i - 1];
    if (!prev?.data) {
      start = p.x;
      path = `M${p.x} ${p.y}`;
    } else {
      const h = (p.x - prev.x) * 0.36;
      path += ` C${prev.x + h} ${prev.y},${p.x - h} ${p.y},${p.x} ${p.y}`;
    }
    if (!points[i + 1]?.data)
      curves += `<path d="${path} V${height} H${start}Z" fill="url(#wash)"/>
          <path d="${path}" fill="none" stroke="#06967d" stroke-width="3" vector-effect="non-scaling-stroke"/>`;
    const detail = p.data.incomplete ? ' (check coverage)' : p.data.lines.length < 3 ? ' (partial)' : '';
    markers += `<button class="point ${i === points.length - 1 ? 'last' : ''}" style="left:${(p.x / width) * 100}%;top:${(p.y / height) * 100}%" data-do="month" data-value="${p.date}" aria-label="${dateLabel(p.date)} · ${kg(p.data.kg)} kg CO₂e${detail}"><span>${dateLabel(p.date, true)} · ${kg(p.data.kg)} kg${detail}</span></button>`;
  }
  return `<div class="plot">
        ${Array.from({ length: 5 }, (_, i) => `<div class="gridline" style="bottom:${i * 25}%"><span>${num(tick * i, 5)}</span></div>`).join('')}
        <svg viewBox="0 0 ${width} ${height}" width="100%" height="100%" preserveAspectRatio="none" aria-hidden="true">
          <defs><linearGradient id="wash" x2="0" y2="1"><stop stop-color="#40c6a0" stop-opacity=".34"/><stop offset="1" stop-color="#40c6a0" stop-opacity=".025"/></linearGradient></defs>
          ${curves}
        </svg>${markers}
        <div class="axis ${points.length === 12 ? 'annual' : ''}">${points.map((p) => `<span>${dateLabel(p.date, true)}</span>`).join('')}</div>
    </div>`;
}

function breakdown(s) {
  let start = 0;
  const arcs = s.lines.map((line) => {
    const size = s.kg ? (100 * line.kg) / s.kg : 0;
    const gap = Math.min(0.85, size / 3);
    const arc = `<circle cx="100" cy="100" r="89" fill="none" stroke="${colours[line.category]}"
         stroke-width="19" pathLength="100" stroke-dasharray="${size - gap} 100" stroke-dashoffset="${-start - gap / 2}" />`;
    start += size;
    return arc;
  });
  return `<section class="card breakdown"><h2>Emissions breakdown</h2>
      <div class="ring"><img src="landscape.svg" alt=""><svg viewBox="0 0 200 200" aria-hidden="true">
       <circle cx="100" cy="100" r="89" fill="none" stroke="#eef3f2" stroke-width="19"/>${arcs.join('')}</svg></div>
      ${s.lines
        .map(
          (l) => `<div class="legend"><i style="background:${colours[l.category]}"></i>${names[l.category]}
        <b>${kg(l.kg)} kg</b><span>${s.kg ? num((l.kg / s.kg) * 100, 0) : 0}%</span></div>`,
        )
        .join('')}
    </section>`;
}

export function dashboard(s, history, range) {
  const end = s.usage.month,
    prev = history.get(shift(end, -1)),
    year = history.get(shift(end, -12));
  const series = Array.from({ length: range }, (_, i) => {
    const date = shift(end, i - range + 1);
    return { date, data: history.get(date) };
  });
  const { changes, total, scope } = monthComparison(s, prev);
  const monthly = total
    ? `${total} vs last month${scope ? ` · ${scope}` : ''}`
    : prev ? 'No matching complete categories last month' : s.lines.length + ' of 3 categories recorded';
  return `<div class="panels"><section class="card trend">
      <div class="row"><h2>Emissions trend</h2><div class="tabs">${[6, 12].map((n) => `<button data-do="range" data-value="${n}" aria-pressed="${range === n}">${n}M</button>`).join('')}</div></div>
      <div class="big">${kg(s.kg)} <span>kg CO₂e</span></div>
      <div class="comparison">${monthly}${comparable(s, year) && year.kg > 0 ? difference(s.kg, year.kg) + ' vs last year' : ''}</div>
      ${chart(series)}
    </section>${breakdown(s)}</div>
    <section class="card statement">
      <div class="row"><h2>Monthly statement</h2><button class="link" data-do="edit">${icon('edit', 16)} Edit usage</button></div>
      <table><thead><tr><th>Category</th><th>Usage</th><th>Cost</th><th>Emissions</th><th class="change">vs last month</th></tr></thead>
      <tbody>${categories
        .map((c) => {
          const l = find(s, c);
          return `<tr><td><button class="detail" data-do="${l ? 'about' : 'edit'}">${symbol(c)}<span>${names[c]}${l?.estimated ? '<small>Estimated</small>' : ''}${l?.coverage ? `<small>${coverageLabel(l.coverage)}</small>` : ''}</span></button></td>
         <td>${l ? num(l.quantity, 3) + ' ' + l.unit : '—'}</td><td>${money(l?.cost)}</td>
         <td>${l ? kg(l.kg) + ' kg' : '—'}</td><td class="change">${changes.get(c) ?? '—'}</td></tr>`;
        })
        .join('')}</tbody>
      <tfoot><tr><td>Tracked total</td><td></td><td>${money(s.cost)}</td><td>${kg(s.kg)} kg</td><td class="change">${total ?? '—'}${scope ? `<small>${scope}</small>` : ''}</td></tr></tfoot>
      </table>
      ${s.cost == null || s.lines.length < 3 ? '<p class="hint">Only recorded categories are included. A dash means usage or price data is missing.</p>' : ''}
    </section>`;
}
