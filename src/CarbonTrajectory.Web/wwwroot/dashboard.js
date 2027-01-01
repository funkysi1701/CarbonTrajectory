import { comparePeriods, differenceLabel } from './comparisons.js';
import { icon } from './icons.js';
import { readingKey, sourceLabel } from './records.js';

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
function difference(value, previous, unit = 'kg') {
  const label = differenceLabel(value, previous, unit, num);
  return `<span class="delta ${value > previous ? 'up' : ''}">${label}</span>`;
}

function comparisonSummary(rows) {
  if (!rows.length) return '';
  const sum = key => rows.reduce((total, row) => total + row[key].kg, 0);
  const scope = rows.length === categories.length ? '' : ' · ' + rows.map(r => names[r.category]).join(' and ') + ' only';
  return difference(sum('now'), sum('before')) + scope;
}

function usageChange(row) {
  if (!row) return '—';
  const { now, before, unit } = row;
  const quantity = now.quantity == null ? 'Units differ' : difference(now.quantity, before.quantity, unit);
  const miles = unit === 'litres' && now.miles != null && before.miles != null
    ? `<small>Miles ${differenceLabel(now.miles, before.miles, 'miles', num)}</small>` : '';
  const cost = now.cost != null && before.cost != null
    ? `<small>Cost ${now.cost > before.cost ? '+' : ''}${money(now.cost - before.cost)}</small>` : '';
  return `${quantity}${miles}<small>CO₂e ${differenceLabel(now.kg, before.kg, 'kg', num)}</small>${cost}`;
}

function rolling(history, end) {
  const year = offset => Array.from({ length: 12 }, (_, i) => history.get(shift(end, offset + i - 11)));
  const rows = comparePeriods(year(0), year(-12));
  const period = offset => dateLabel(shift(end, offset - 11)) + ' – ' + dateLabel(shift(end, offset));
  const cell = (data, unit) => `<td>${data.quantity == null ? 'Mixed units' : num(data.quantity) + ' ' + unit}
    <small>${kg(data.kg)} kg CO₂e · ${money(data.cost)}</small></td>`;
  return `<section class="card statement history">
    <div class="row"><h2>Rolling 12 months</h2>${rows.length ? `<span>CO₂e ${comparisonSummary(rows)}</span>` : ''}</div>
    ${rows.length ? `<div class="scroll"><table><thead><tr><th>Category</th><th>${period(-12)}</th><th>${period(0)}</th><th>Change</th></tr></thead>
      <tbody>${rows.map(row => `<tr><td>${names[row.category]}</td>${cell(row.before, row.unit)}${cell(row.now, row.unit)}
      <td>${usageChange(row)}</td></tr>`).join('')}</tbody></table></div>` : ''}
    <p class="hint">${rows.length ? 'Only categories complete in both years are included.' :
      'Record 24 consecutive months for at least one category to compare the last two years.'}</p></section>`;
}

function sameMonth(history, end) {
  const months = [...history.values()].filter(s => s.usage.month <= end && s.usage.month.slice(5) === end.slice(5));
  if (months.length < 2) return '';
  const cell = line => !line ? '—' : line.coverage ? coverageLabel(line.coverage) :
    `${num(line.quantity)} ${line.unit}<small>${kg(line.kg)} kg CO₂e · ${money(line.cost)}</small>
    <small>${num(line.factor, 6)} kg CO₂e/${line.unit === 'litres' ? 'litre' : line.unit === 'miles' ? 'mile' : 'kWh'}</small>`;
  return `<section class="card statement history"><div class="row"><h2>${dateLabel(end).split(' ')[0]} across years</h2></div>
    <div class="scroll"><table><thead><tr><th>Year</th>${categories.map(c => `<th>${names[c]}</th>`).join('')}</tr></thead>
    <tbody>${months.reverse().map(s => `<tr><td><button class="link" data-do="month" data-value="${s.usage.month}">${s.usage.month.slice(0, 4)}</button>
    <small>${s.factors.year} v${s.factors.version}${s.fallback ? ' fallback' : ''}</small></td>
    ${categories.map(c => `<td>${cell(find(s, c))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    <p class="hint">Emission factors can change each year even when usage stays the same.</p></section>`;
}

function chart(series) {
  const width = 620,
    height = 158,
    max = Math.max(...series.flatMap(r => [r.data?.kg || 0, r.prior?.kg || 0]), 1);
  const step = 10 ** Math.floor(Math.log10(max / 4)) / 4;
  const tick = Math.ceil(max / 4 / step) * step;
  const points = series.map(({ data, date }, i) => ({
    x: (width * i) / (series.length - 1),
    y: data ? height * (1 - data.kg / (tick * 4)) : null,
    data,
    date,
  }));
  const overlay = series.map(({ prior }, i) => {
    if (!prior) return '';
    const { x } = points[i];
    const y = height * (1 - prior.kg / (tick * 4));
    const previous = series[i - 1]?.prior;
    return `${previous ? `<line x1="${points[i-1].x}" y1="${height * (1 - previous.kg / (tick * 4))}" x2="${x}" y2="${y}"
      stroke="#7668dc" stroke-width="2" stroke-dasharray="5 4" vector-effect="non-scaling-stroke"/>` : ''}
      <circle cx="${x}" cy="${y}" r="3" fill="#7668dc"/>`;
  }).join('');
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
          ${curves}${overlay}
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

export function dashboard(s, history, range, offset = 12) {
  const end = s.usage.month,
    previous = history.get(shift(end, -offset));
  const series = Array.from({ length: range }, (_, i) => {
    const date = shift(end, i - range + 1);
    const data = history.get(date);
    const prior = history.get(shift(date, -12));
    // Plot paired totals only where both cover the same complete categories.
    const same = data && prior && !data.incomplete && !prior.incomplete &&
      data.lines.length === prior.lines.length && data.lines.every(l => find(prior, l.category));
    return { date, data, prior: same ? prior : null };
  });
  const rows = comparePeriods([s], [previous]);
  const label = dateLabel(shift(end, -offset));
  const summary = comparisonSummary(rows);
  const comparison = summary ? `vs ${label} ${summary}` :
    previous ? `No matching complete categories in ${label}` : `No records for ${label}`;
  return `<div class="panels"><section class="card trend">
      <div class="row"><h2>Emissions trend</h2><div class="tabs">${[6, 12].map((n) => `<button data-do="range" data-value="${n}" aria-pressed="${range === n}">${n}M</button>`).join('')}</div></div>
      <div class="big">${kg(s.kg)} <span>kg CO₂e</span></div>
      <div class="comparison">${comparison}</div>
      ${series.some(r => r.prior) ? '<small class="chart-key">Solid · Selected period &nbsp; <b>Dashed · One year earlier</b> · Matching coverage</small>' : ''}
      ${chart(series)}
    </section>${breakdown(s)}</div>
    <section class="card statement">
      <div class="row statement-tools"><h2>Monthly statement</h2>
        <div class="tabs">${[12, 1].map(n => `<button data-do="compare" data-value="${n}" aria-pressed="${offset === n}">vs last ${n === 12 ? 'year' : 'month'}</button>`).join('')}</div><button class="link" data-do="edit">${icon('edit', 16)} Edit usage</button></div>
      <table><thead><tr><th>Category</th><th>Usage</th><th>Cost</th><th>Emissions</th><th class="change">vs ${label}</th></tr></thead>
      <tbody>${categories
        .map((c) => {
          const l = find(s, c);
          const change = usageChange(rows.find(r => r.category === c));
          const source = l ? sourceLabel(s.usage, readingKey(l)) : '';
          return `<tr><td><button class="detail" data-do="${l ? 'about' : 'edit'}">${symbol(c)}<span>${names[c]}${l ? `<small>${source}</small>` : ''}${l?.unit === 'miles' ? '<small>Estimated emissions</small>' : ''}${l?.coverage ? `<small>${coverageLabel(l.coverage)}</small>` : ''}</span></button></td>
         <td>${l ? num(l.quantity, 3) + ' ' + l.unit : '—'}${change === '—' ? '' : `<span class="mobile-change">${change}</span>`}</td><td>${money(l?.cost)}</td>
         <td>${l ? kg(l.kg) + ' kg' : '—'}</td><td class="change">${change}</td></tr>`;
        })
        .join('')}</tbody>
      <tfoot><tr><td colspan="2">Tracked household emissions</td><td>${money(s.cost)}</td><td>${kg(s.kg)} kg</td><td class="change">${summary || '—'}</td></tr></tfoot>
      </table>
      ${s.cost == null || s.lines.length < 3 ? '<p class="hint">Only recorded categories are included. A dash means usage or price data is missing.</p>' : ''}
    </section>${sameMonth(history, end)}${rolling(history, end)}<div id="weather"></div>`;
}
