import { dateLabel, kg, money, num, shift } from './dashboard.js';
import { factorDetails } from './records.js';
import { savedTrial } from './evidence.js';

export function firstReport(startDate) {
  const month = startDate.slice(0, 7) + '-01';
  return startDate === month ? month : shift(month, 1);
}

export function reduction(change) {
  return change.percent != null ? num(change.percent, 4) + '%' : num(change.quantity, 4) + ' ' + change.unit;
}

export function payback(option) {
  if (option.netSavings == null) return 'Unknown';
  if (option.paybackMonths == null) return 'None';
  return option.paybackMonths === 0 ? 'Immediate' : num(option.paybackMonths) + ' months';
}

const lineFor = (statement, category) => statement?.lines.find(l => l.category === category);
const price = (quantity, line) => quantity === 0 ? 0 : line.unitPrice == null ? null : quantity * line.unitPrice;

// Read only the saved statements for targets. Ledger corrections affect reported values only.
export function goalProgress(plan, history, end) {
  const { change, effectivePercent } = plan.option;
  const { category, estimate } = change;
  const percent = effectivePercent ?? change.percent;
  const startDate = plan.startDate ?? shift(plan.month, 1);
  const start = firstReport(startDate);
  const reference = lineFor(plan.baseline, category);
  const seasonal = plan.months === 12 && !estimate && plan.period?.length === 12;
  const byMonth = new Map((plan.period ?? []).map(s => [s.usage.month.slice(5), s]));
  function targetFor(month) {
    const source = seasonal ? byMonth.get(month.slice(5)) : plan.baseline;
    const line = lineFor(source, category);
    if (!line || line.coverage || line.unit !== reference.unit) return null;
    const quantity = estimate ? estimate.quantity / 12 : line.quantity;
    const target = quantity * (100 - percent) / 100;
    return { source: source.usage.month, quantity, target, kg: target * line.factor, cost: price(target, line) };
  }

  const rows = [];
  const totals = { count: 0, quantity: 0, kg: 0, cost: 0 };
  for (let month = start; month <= end; month = shift(month, 1)) {
    const base = targetFor(month);
    const actual = lineFor(history.get(month), category);
    const issue = !base ? 'No compatible saved baseline' : !actual ? 'Missing reading' :
      actual.coverage ? 'Incomplete reading' : actual.unit !== reference.unit ? 'Incompatible units' : null;
    if (issue) {
      rows.push({ month, base, issue });
      continue;
    }
    const delta = actual.quantity - base.target;
    const kgDelta = actual.kg - base.kg;
    const costDelta = actual.cost == null || base.cost == null ? null : actual.cost - base.cost;
    rows.push({ month, base, actual, delta, kgDelta, costDelta });
    totals.count++;
    totals.quantity += delta;
    totals.kg += kgDelta;
    totals.cost = totals.cost == null || costDelta == null ? null : totals.cost + costDelta;
  }
  return { startDate, start, seasonal, percent, unit: reference.unit, rows, totals, first: targetFor(start) };
}

const quantity = (value, unit) => num(value, 3) + ' ' + unit;
const signed = (value, format) => (value > 0 ? '+' : '') + format(value);
function difference(value, unit) {
  if (Math.abs(value) < 1e-9) return 'On target';
  return quantity(Math.abs(value), unit) + (value > 0 ? ' above target' : ' below target');
}

function assumptions(plan, progress) {
  const { option, month, months } = plan;
  const { change } = option;
  const { estimate } = change;
  const { seasonal, unit, percent } = progress;
  const annual = months === 12;
  const statements = seasonal ? plan.period : [plan.baseline];
  const lines = statements.map(s => lineFor(s, change.category));
  const factors = new Set(statements.map((s, i) => factorDetails(s, lines[i])).filter(Boolean));
  const usage = estimate ? estimate.quantity :
    lines.every(l => l && !l.coverage && l.unit === unit) ? lines.reduce((total, l) => total + l.quantity, 0) : null;
  const miles = estimate ? estimate.miles : unit === 'litres' && statements.every(s => s.usage.miles != null)
    ? statements.reduce((total, s) => total + s.usage.miles, 0) : null;
  const period = estimate ? 'Household estimate · annual usage using prices and factors from ' + dateLabel(month) :
    seasonal ? dateLabel(shift(month, -11)) + ' to ' + dateLabel(month) : 'Single month · ' + dateLabel(month);
  const method = estimate ? 'The estimated annual total is split evenly across 12 months.' :
    seasonal ? 'Each month uses the same calendar month in the saved year.' :
    'The single saved month sets a fixed target for every report.';
  const driving = change.category !== 'driving' ? '' : unit === 'miles' ?
    ' Mileage uses the average petrol car factor. Fuel cost is unknown.' :
    ' Driving is tracked in litres. Journey savings assume constant fuel use per mile for one car.';
  const cost = value => value == null ? 'Unknown' : money(value);
  const item = (name, value) => `<div><dt>${name}</dt><dd>${value}</dd></div>`;
  return `<details class="assumptions"><summary>Saved plan details</summary>
    <p>${period}. ${method} ${change.quantity != null && seasonal ?
      'The annual reduction is allocated in proportion to each month’s saved usage.' : ''}${driving}</p>
    <dl>
      ${item('Reduction', reduction(change) + (annual ? ' per year' : ' per month'))}
      ${item('Difficulty', change.difficulty ?? 'Unspecified')}
      ${item('Upfront budget', cost(plan.budget))}
      ${item('Upfront cost', cost(change.upfront))}
      ${item('Extra per month', cost(change.extraMonthly))}
      ${item('Expected CO₂e saved', kg(option.reductionKg) + ' kg' + (annual ? '/year' : '/month'))}
      ${item('Expected net savings', cost(option.netSavings) + (option.netSavings == null ? '' : annual ? '/year' : '/month'))}
      ${item('Simple payback', annual || option.paybackMonths != null ? payback(option) : 'Needs annual savings')}
    </dl>
    ${usage == null ? '' : `<p>${estimate ? 'Estimated year' : seasonal ? 'Saved year' : 'Saved month'} · ${quantity(usage, unit)}${miles != null ? ' · ' + quantity(miles, 'miles') : ''}
      · Target ${quantity(usage * (100 - percent) / 100, unit)}</p>`}
    ${savedTrial(plan.trial)}
    ${factors.size ? `<b>Saved factors</b>${[...factors].join('')}` : ''}
    </details>`;
}

function plot(rows, unit) {
  const visible = rows.slice(-12);
  const max = Math.max(...visible.flatMap(r => [r.base?.target ?? 0, r.actual?.quantity ?? 0])) || 1;
  const height = value => 100 * value / max + '%';
  return `<div class="goal-chart">
    <small><b>Reported</b> · <strong>Target</strong> (${unit}) · ${dateLabel(visible[0].month)} – ${dateLabel(visible.at(-1).month)}</small>
    <div class="goal-bars">
      ${[0, .5, 1].map(f => `<small class="goal-tick" style="bottom:${100 * f}%">${num(max * f)}</small>`).join('')}
      ${visible.map(({ month, base, actual, issue }) => {
      const detail = dateLabel(month) + ' · ' + (issue ?? quantity(actual.quantity, unit)) +
        (base ? ' · Target ' + quantity(base.target, unit) : '');
      return `<div role="img" title="${detail}" aria-label="${detail}">
        ${actual ? `<i style="height:${height(actual.quantity)}"></i>` : '<em>–</em>'}
        ${base ? `<span style="bottom:${height(base.target)}"></span>` : ''}
        <small>${dateLabel(month, true)}</small></div>`;
    }).join('')}</div>
  </div>`;
}

function reports({ rows, totals, unit }) {
  const count = totals.count;
  const cost = value => value == null ? 'Unknown' : signed(value, money);
  const carbon = value => signed(value, kg) + ' kg CO₂e';
  return `<div class="goal-progress">
    ${rows.length > 1 ? plot(rows, unit) : ''}
    <p><b>Reported minus target · ${count} of ${rows.length} months</b><br>
      ${count ? `${signed(totals.quantity, v => quantity(v, unit))} · ${carbon(totals.kg)} · Variable cost ${cost(totals.cost)}` : 'No comparable readings yet.'}</p>
    <details><summary>Monthly reports</summary>
      <div class="scroll"><table><thead><tr><th>Month</th><th>Target</th><th>Reported</th><th>Usage difference</th>
        <th>CO₂e difference</th><th>Cost difference</th></tr></thead>
      <tbody>${rows.slice().reverse().map(r => `<tr>
        <td>${dateLabel(r.month)}</td><td>${r.base ? quantity(r.base.target, unit) : '—'}</td>
        ${r.issue ? `<td colspan="4">${r.issue}</td>` : `<td>${quantity(r.actual.quantity, unit)}${r.actual.estimated ? ' (est.)' : ''}</td>
          <td>${difference(r.delta, unit)}</td><td>${carbon(r.kgDelta)}</td><td>${cost(r.costDelta)}</td>`}
      </tr>`).join('')}</tbody></table></div>
      <p>Targets use saved factors and prices. Reports use each bill’s factors and prices. A missing price leaves the cumulative cost difference unknown. Extra running costs are excluded.</p>
    </details>
    <small>Weather, travel, prices and factor changes can affect the results. Differences alone cannot show what caused them.</small>
  </div>`;
}

export function planCard(plan, history, end, label, latest) {
  const progress = goalProgress(plan, history, end);
  const { rows, startDate, start, unit, first, percent } = progress;
  const current = rows.at(-1);
  const base = current ? current.base : first;
  const startLabel = new Date(startDate).toLocaleDateString('en-GB', { dateStyle: 'long', timeZone: 'UTC' });
  const method = plan.option.change.estimate ? 'Household estimate · monthly average' :
    progress.seasonal ? 'Saved ' + dateLabel(base?.source ?? plan.month) : 'Single-month baseline · ' + dateLabel(plan.month);
  return `<section class="card saved">
    <div class="row"><h2>${latest ? 'Latest plan' : 'Earlier plan'} · ${label}</h2><small>Starts ${startLabel} · First report ${dateLabel(start)}</small></div>
    <p>${method} · ${num(percent, 4)}% less</p>
    <div class="goal-reading"><b>${dateLabel(current?.month ?? start)}</b>
      ${base ? `<span>Baseline ${quantity(base.quantity, unit)}</span><span>Target ${quantity(base.target, unit)}</span>` : ''}
      ${current?.actual ? `<span>Reported ${quantity(current.actual.quantity, unit)}</span>
        <b>${difference(current.delta, unit)}</b>` : `<b>${current?.issue ?? 'First target'}</b>`}
    </div>
    ${assumptions(plan, progress)}
    ${current ? reports(progress) : `<small>Select a month from ${dateLabel(start)} to check progress.</small>`}
  </section>`;
}
