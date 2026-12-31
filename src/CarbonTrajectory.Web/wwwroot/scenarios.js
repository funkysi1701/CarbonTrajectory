import { names, symbol, kg, money, dateLabel, num, shift } from './dashboard.js';

const labels = { electricity: 'Use less electricity', gas: 'Use less gas', driving: 'Walk or cycle instead' };
const input = (key, label, value, max = 1000000) =>
  `<label>${label}<input type="number" name="${key}" step="any" value="${value}" min="0" max="${max}" required></label>`;

export function scenarios(statement, plans) {
  const last = plans.at(-1);
  const complete = statement.lines.filter(l => !l.coverage);
  return `${last ? progress(last, statement) : ''}
     ${
       plans.length > 1
         ? `<details><summary>Earlier plans (${plans.length - 1})</summary>${plans
             .slice(0, -1)
             .reverse()
             .map((plan) => progress(plan, statement, false))
             .join('')}</details>`
         : ''
     }
     ${!complete.length ? '<button class="primary" data-do="edit">Edit usage</button>' : `<form id="options" class="card">
       <div class="row"><h2>Compare changes</h2>${input('budget', 'Upfront budget (£)', 500)}</div>
       <p>Compare each change independently. Use the share of your driving you could replace or the energy you could save.</p>
       ${complete
         .map(
           ({ category: c }) => `<div class="scenario">
        <b>${symbol(c)}${labels[c]}</b>${input(c, 'Reduction (%)', 10, 100)}
        ${input(c + 'Up', 'Upfront (£)', c === 'driving' ? 120 : 0)}
        ${input(c + 'Extra', 'Extra £/month', 0)}</div>`,
         )
         .join('')}
       <div class="row actions">
        <label>Rank by<select name="sort"><option>Carbon saved</option><option>Money saved</option></select></label>
        <button class="primary">Compare options</button>
       </div>
     </form><section id="results" aria-live="polite"></section>`}`;
}
function progress(plan, current, latest = true) {
  const { category, percent } = plan.option.change;
  const baseline = plan.baseline.lines.find((l) => l.category === category);
  const line = current.lines.find((l) => l.category === category);
  const start = shift(plan.month, 1);
  const target = baseline.quantity * (1 - percent / 100);
  return `<section class="card saved"><h2>${latest ? 'Latest plan' : 'Earlier plan'} · ${labels[category]}</h2>
      <p>Expected ${plan.months === 12 ? 'annual' : 'monthly'} savings of ${kg(plan.option.reductionKg)} kg CO₂e${plan.option.netSavings == null ? '' : ' and ' + money(plan.option.netSavings)} · ${money(plan.option.change.upfront)} upfront</p>
      <p>From ${dateLabel(start)}, aim for ${percent}% less than ${dateLabel(plan.month)}.
      Baseline ${num(baseline.quantity)} ${baseline.unit} · Target ${num(target)} ${baseline.unit}.</p>
      ${
        current.usage.month >= start && !line?.coverage && line?.unit === baseline.unit
          ? `<b>${dateLabel(current.usage.month)} · ${num(line.quantity)} ${line.unit}, ${line.quantity === target ? 'on' : num(Math.abs(line.quantity - target)) + ' ' + line.unit + (line.quantity > target ? ' above' : ' below')} target</b>`
          : `Select a month from ${dateLabel(start)} with ${names[category].toLowerCase()} recorded in ${baseline.unit} to check progress.`
      }
    </section>`;
}
export function readChanges(fields, end) {
  const changes = Object.keys(names)
    .filter((c) => fields.has(c) && Number(fields.get(c)) > 0)
    .map((category) => ({
      category,
      percent: Number(fields.get(category)),
      upfront: Number(fields.get(category + 'Up')),
      extraMonthly: Number(fields.get(category + 'Extra')),
    }));
  if (!changes.length) throw Error('Choose a positive reduction for at least one category.');
  return { end, budget: Number(fields.get('budget')), changes };
}
export function showOptions(form, comparison, fields, save) {
  const { months, options } = comparison;
  const results = document.querySelector('#results');
  if (fields.get('sort') === 'Money saved') {
    options.sort(
      (a, b) => b.affordable - a.affordable || (b.netSavings ?? -Infinity) - (a.netSavings ?? -Infinity),
    );
  }
  results.innerHTML = `<h2>${months === 12 ? '12-month' : 'Monthly'} savings</h2>
      <p>${months === 12 ? 'Based on the 12 months ending in the selected month.' : 'Using this month only. Record 12 consecutive months for annual savings.'} Payback assumes the same savings continue. Missing prices leave costs unknown.</p>
      ${options
        .map(
          (o, i) => `<div class="card scenario">
       <b>${labels[o.change.category]} · ${o.change.percent}%</b>
       <span>${kg(o.reductionKg)} kg CO₂e<small>Carbon saved</small></span>
       <span>${money(o.netSavings)}<small>Net savings</small></span>
       <span>${o.netSavings == null ? '—' : o.paybackMonths === null ? 'None' : o.paybackMonths === 0 ? 'Immediate' : num(o.paybackMonths) + ' months'}<small>Payback</small></span>
       ${o.affordable ? `<button data-index="${i}">Save plan</button>` : '<small>Over budget</small>'}</div>`,
        )
        .join('')}`;
  form.oninput = () => {
    results.innerHTML = '<p>Compare options to refresh the estimates.</p>';
  };
  results
    .querySelectorAll('button')
    .forEach((b) => (b.onclick = () => save(options[Number(b.dataset.index)])));
}
