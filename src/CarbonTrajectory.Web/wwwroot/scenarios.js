import { names, symbol, kg, money, dateLabel, num, shift } from './dashboard.js';
import { firstReport, planCard, reduction, payback } from './goals.js';

const labels = { electricity: 'Use less electricity', gas: 'Use less gas', driving: 'Walk or cycle instead' };
const input = (key, label, value, max = 1000000) =>
  `<label>${label}<input type="number" name="${key}" step="any" value="${value}" min="0" max="${max}" required></label>`;

function editor({ category: c, unit }) {
  return `<div class="scenario" role="group" aria-label="${labels[c]}">
    <div><b>${symbol(c)}${labels[c]}</b><small data-base="${c}"></small></div>
    ${input(c, 'Reduction', 10, 100)}
    <label>Unit<select name="${c}Unit"><option>%</option><option>${unit}</option>
      ${unit === 'litres' ? '<option>miles</option>' : ''}</select></label>
    ${input(c + 'Up', 'Upfront (£)', c === 'driving' ? 120 : 0)}
    ${input(c + 'Extra', 'Extra £/month', 0)}
    <label>Difficulty<select name="${c}Difficulty"><option>Unspecified</option>
      <option>Easy</option><option>Moderate</option><option>Hard</option></select></label>
  </div>`;
}

export function scenarios(statement, plans, history = new Map([[statement.usage.month, statement]]), end = statement.usage.month) {
  const card = (plan, latest) => planCard(plan, history, end, labels[plan.option.change.category], latest);
  const last = plans.at(-1);
  const earlier = plans.slice(0, -1).reverse();
  const saved = (last ? card(last, true) : '') + (earlier.length
    ? `<details><summary>Earlier plans (${earlier.length})</summary>${earlier.map(p => card(p, false)).join('')}</details>`
    : '');
  if (!statement) return saved;
  const complete = statement.lines.filter(l => !l.coverage);
  if (!complete.length) return saved + '<button class="primary" data-do="edit">Edit usage</button>';
  return `${saved}<form id="options" class="card">
    <div class="row"><h2>Compare changes</h2>${input('budget', 'Upfront budget (£)', 500)}</div>
    <p>Each change starts from the same baseline. Enter 0 to skip an action.</p>
    <label class="check" hidden><input type="checkbox" name="estimate">Use my own annual usage estimates</label>
    <div id="estimates" hidden>
      <p>Enter annual totals for the selected actions. These use the selected month's prices and factors and stay separate from your ledger.</p>
      <div class="fields">${complete.map(({ category, unit }) =>
        input(category + 'Annual', names[category] + ' (' + unit + '/year)', '', 12000000) +
        (unit === 'litres' ? input('annualMiles', 'Same car (miles/year)', '', 12000000) : '')).join('')}</div>
    </div>
    <p id="period" aria-live="polite"></p>
    ${complete.map(editor).join('')}
    <small id="driving-note"></small>
    <div class="row actions">
      <label>Rank by<select name="sort"><option>Carbon saved</option><option>Money saved</option></select></label>
      <label class="check"><input type="checkbox" name="affordable">Within budget only</label>
      <button class="primary">Compare options</button>
    </div>
    <p role="alert"></p>
  </form>
  <div class="plan-start">
    <label>Plan start date<input type="date" name="startDate" required min="${shift(end, 1)}" value="${shift(end, 1)}" aria-describedby="report-start"></label>
    <p id="report-start" aria-live="polite"></p>
  </div>
  <section id="results" aria-live="polite"></section>`;
}

export function setupScenarios(form, statement, history) {
  const end = statement.usage.month;
  const startDate = document.querySelector('[name=startDate]');
  startDate.oninput = () => {
    document.querySelector('#report-start').textContent = startDate.validity.valid
      ? `First report · ${dateLabel(firstReport(startDate.value))}. Reporting starts with the first full calendar month on or after your start date.`
      : `Choose a date from ${dateLabel(shift(end, 1))} onwards.`;
  };
  startDate.oninput();
  const year = Array.from({ length: 12 }, (_, i) => history.get(shift(end, -i)));
  const rows = statement.lines.filter(l => !l.coverage).map(line => {
    const lines = year.map(s => s?.lines.find(l => l.category === line.category));
    const annual = lines.every(l => l && !l.coverage && l.unit === line.unit);
    return { ...line, annual, annualQuantity: annual && lines.reduce((sum, l) => sum + l.quantity, 0) };
  });
  const annualMiles = year.every(s => s?.usage.miles != null)
    ? year.reduce((sum, s) => sum + s.usage.miles, 0) : null;
  const fields = form.elements;
  function update() {
    const active = row => fields[row.category].valueAsNumber > 0;
    const selected = rows.filter(active);
    const fullYear = (selected.length ? selected : rows).every(row => row.annual);
    fields.estimate.parentElement.hidden = fullYear;
    fields.estimate.disabled = fullYear;
    const estimate = !fullYear && fields.estimate.checked;
    form.querySelector('#estimates').hidden = !estimate;
    form.querySelector('#period').textContent = estimate ? 'Reductions apply to your estimated year.' :
      fullYear ? `Annual reductions · ${dateLabel(shift(end, -11))} to ${dateLabel(end)}` :
      `Monthly reductions · ${dateLabel(end)} only. Annual comparisons need 12 complete months in matching units for every selected action.`;
    for (const row of rows) {
      const c = row.category;
      const annual = fields[c + 'Annual'];
      annual.disabled = annual.parentElement.hidden = !estimate || !active(row);
      const quantity = estimate ? annual.valueAsNumber : fullYear ? row.annualQuantity : row.quantity;
      const unit = fields[c + 'Unit'].value;
      fields[c].max = unit === '%' ? 100 : 12000000;
      let hint = Number.isFinite(quantity) ? num(quantity, 4) + ' ' + row.unit : '';
      if (c === 'driving') {
        let note = 'Mileage alone estimates emissions using an average petrol car. Fuel cost is unknown.';
        if (row.unit === 'litres') {
          fields.annualMiles.disabled = fields.annualMiles.parentElement.hidden = annual.disabled;
          fields.annualMiles.required = unit === 'miles';
          const miles = estimate ? fields.annualMiles.valueAsNumber : fullYear ? annualMiles : statement.usage.miles;
          if (miles > 0) hint += ' · ' + num(miles) + ' miles';
          note = miles > 0 ? 'We assume constant fuel use for the same car. Litres avoided = total litres ÷ total miles × miles replaced.' :
            'To reduce miles, supply mileage for the same car across the whole period with a positive total. You can also reduce litres or a percentage.';
        }
        form.querySelector('#driving-note').textContent = note;
      }
      form.querySelector(`[data-base="${c}"]`).textContent = active(row) ? hint : 'Skipped';
    }
  }
  form.oninput = event => {
    update();
    form.querySelector('[role=alert]').textContent = '';
    document.querySelector('#results').innerHTML = '<p>Compare options to refresh the estimates.</p>';
    if (['sort', 'affordable'].includes(event.target.name)) form.requestSubmit();
  };
  update();
  form.requestSubmit();
}

export function readChanges(fields, end) {
  const changes = Object.keys(names)
    .filter(c => Number(fields.get(c)) > 0)
    .map(category => {
      const unit = fields.get(category + 'Unit');
      const value = Number(fields.get(category));
      const change = {
        category,
        ...(unit === '%' ? { percent: value } : { quantity: value, unit }),
        upfront: Number(fields.get(category + 'Up')),
        extraMonthly: Number(fields.get(category + 'Extra')),
        difficulty: fields.get(category + 'Difficulty'),
      };
      if (fields.has('estimate')) {
        change.estimate = { quantity: Number(fields.get(category + 'Annual')) };
        if (category === 'driving' && fields.get('annualMiles'))
          change.estimate.miles = Number(fields.get('annualMiles'));
      }
      return change;
    });
  if (!changes.length) throw Error('Choose a positive reduction for at least one category.');
  return { end, budget: Number(fields.get('budget')), changes };
}

const cost = value => value == null ? 'Unknown' : money(value);
export function rankedOptions(options, fields) {
  const visible = options.filter(o => !fields.has('affordable') || o.affordable);
  if (fields.get('sort') === 'Money saved') {
    visible.sort((a, b) => b.affordable - a.affordable ||
      (b.netSavings ?? -Infinity) - (a.netSavings ?? -Infinity));
  }
  return visible;
}

export function comparisonTable(baseline, options, months) {
  const row = (label, base, value) => `<tr><th scope="row">${label}</th><td>${base}</td>${
    options.map((o, i) => `<td>${value(o, i)}</td>`).join('')}</tr>`;
  const usage = activity => `${num(activity.quantity, 3)} ${activity.unit}${
    activity.miles == null ? '' : `<small>${num(activity.miles, 3)} miles</small>`}`;
  return `<div class="scroll"><table aria-label="Independent changes compared with baseline">
    <thead><tr><th>Action</th><th>Baseline</th>${options.map(({ change: c }) =>
      `<th>${labels[c.category]}<small>Reduce by ${reduction(c)}</small></th>`).join('')}</tr></thead>
    <tbody>
    ${baseline.activities.map((a, i) => row(names[a.category] + (a.estimated ? ' (est.)' : ''),
      usage(a), o => {
        const after = o.after.activities[i];
        const avoided = o.change.category === a.category
          ? `<small>${num(a.quantity - after.quantity, 3)} ${a.unit} saved</small>` : '';
        return usage(after) + avoided;
      })).join('')}
    ${row('Emissions (kg CO₂e)', kg(baseline.kg), o => kg(o.after.kg))}
    ${row('Variable cost', cost(baseline.cost), o => cost(o.after.cost))}
    ${row('Upfront cost', money(0), o => money(o.change.upfront))}
    ${row('Extra running cost', money(0), o => money(o.change.extraMonthly * months))}
    ${row('Saved (kg CO₂e)', '—', o => kg(o.reductionKg))}
    ${row('Net savings', '—', o => cost(o.netSavings))}
    ${months === 12 ? row('First-year cash benefit', '—', o => cost(o.firstYearBenefit)) +
      row('Simple payback', '—', payback) : ''}
    ${row('Difficulty', '—', o => o.change.difficulty)}
    </tbody><tfoot>${row('Budget', '—', (o, i) => o.affordable ?
      `<button class="primary" data-index="${i}" aria-label="Save plan · ${labels[o.change.category]}">Save plan</button>` :
      'Over budget')}</tfoot>
  </table></div>`;
}

export function showOptions(comparison, fields, save) {
  const { months, baseline, householdEstimate } = comparison;
  const options = rankedOptions(comparison.options, fields);
  const results = document.querySelector('#results');
  const period = householdEstimate ? 'Household estimate · annual' : months === 12 ? '12-month' : 'Monthly';
  results.innerHTML = `<section class="card"><h2>${period} comparison</h2>
    ${options.length ? `<p>Totals cover the categories shown. Each reduction applies proportionally across the period. Net savings deduct extra running costs. Missing prices can leave costs unknown.</p>
      <small class="scroll-hint" hidden>Scroll sideways to see the full comparison.</small>
      ${comparisonTable(baseline, options, months)}
      <p>${months === 12 ? 'First-year cash benefit deducts the upfront cost from net savings. Payback assumes annual savings continue.' :
        'One month may be seasonal. First-year cash benefit and payback need annual savings.'}</p>` :
      '<p>No changes fit this budget. Increase the budget or clear “Within budget only” to see all options.</p>'}
    </section>`;
  const table = results.querySelector('.scroll');
  if (table && table.scrollWidth > table.clientWidth) results.querySelector('.scroll-hint').hidden = false;
  const startDate = document.querySelector('[name=startDate]');
  results.querySelectorAll('button').forEach(b => b.onclick = () => {
    if (startDate.reportValidity()) save(options[Number(b.dataset.index)], startDate.value);
  });
}
