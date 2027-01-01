import { names, symbol, num, money, dateLabel, shift } from './dashboard.js';
import { ukTime } from './energy.js';
import { routines, sources, shortlist, snapshot, weatherFor } from './action-trials.js';
import { renderReviews } from './action-review.js';
import { safe, addDays, pretty, prediction, ask } from './action-ui.js';

const statuses = ['Consider', 'Already done', 'Impractical', 'Skip', 'Dismissed'];
const id = o => JSON.stringify([o.device, o.start, o.end]);
const select = (name, label, options, value) => `<label>${label}<select name="${name}">${options.map(v =>
  `<option${value === v ? ' selected' : ''}>${v}</option>`).join('')}</select></label>`;
const number = (name, label, value, step = 'any', required = false) =>
  `<label>${label}<input name="${name}" type="number" min="0" max="1000000" step="${step}" value="${safe(value)}" ${required ? 'required' : ''}></label>`;

function editor({ category: c, line }, context, prefs) {
  const { devices, weather, month, statement } = context;
  const saved = prefs[c] ?? {};
  const same = prefs.month === month;
  const input = (key, label, step) => number(c + key, label, same ? saved[key] : null, step);
  const hdd = weatherFor(month, weather);
  const needed = c === 'driving' ? 'litres and mileage' : 'billed kWh';
  const evidence = !line || line.coverage ? (line ? 'Incomplete' : 'Missing') + ' · Add ' + needed :
    `${num(line.quantity, 3)} ${line.unit}${c === 'driving' && line.unit === 'litres' && statement.usage.miles != null ?
      ' · ' + num(statement.usage.miles) + ' miles' : ''} · ${num(line.kg, 2)} kg CO₂e${line.estimated ? ' (estimated)' : ''}`;
  const device = devices.findIndex(o => id(o) === saved.deviceKey);
  const questions = c === 'electricity' ? `
    <label>Idle window<select name="device">
      <option value="">Choose a measurement</option>
      ${devices.map((o, i) => `<option value="${i}" ${i === device ? 'selected' : ''}>${safe(o.device)} · ${o.start.replace('T',' ')} · ${num(o.kwh, 5)} kWh</option>`).join('')}
    </select></label>
    <small>Use similar idle hours. Exclude use moved to another time. <a class="link" href="#ledger">Measure a device</a></small>
    <div class="fields">${input('remaining', 'Sleep kWh per window')}${input('count', 'Days per month', 1)}</div>` :
    c === 'driving' ? `
    <label>Recurring return trip<input name="trip" maxlength="80" placeholder="e.g. Library" value="${safe(saved.trip)}"></label>
    <small>Use a trip you can replace in the same car as the fuel record.</small>
    <div class="fields">${input('distance', 'Miles per return trip')}${input('count', 'Trips per month', 1)}</div>` : `
    <small>${hdd.hdd > 0 ? num(hdd.hdd) + ' heating degree days · ' + hdd.source : 'No usable heating degree days'} · <a class="link" href="#overview">Weather details</a></small>
    <div class="fields">${number('gasother', 'Non-heating kWh/day', saved.other ?? weather.other)}
    ${input('target', 'Trial heating kWh/HDD')}</div>
    <label class="check"><input type="checkbox" name="comparable" ${same && saved.comparable ? 'checked' : ''}>From a comparable trial with comfortable heating</label>`;
  return `<section class="card routine" data-category="${c}">
    <h2>${symbol(c)}${names[c]}</h2><p>${evidence}</p>
    <b>${routines[c].title}</b>
    ${select(c + 'status', 'Can this routine change?', statuses, saved.status)}
    <label class="reason">Reason<input name="${c}reason" maxlength="140" value="${safe(saved.reason)}"></label>
    <fieldset>${questions}
      <details><summary>Costs and effort</summary>
        <div class="fields">${number(c + 'upfront', 'Upfront (£)', saved.upfront ?? 0, 'any', true)}
        ${number(c + 'extraMonthly', 'Extra £/month', saved.extraMonthly ?? 0, 'any', true)}</div>
        ${select(c + 'difficulty', 'Effort', ['Unspecified','Easy','Moderate','Hard'], saved.difficulty)}
      </details>
    </fieldset>
  </section>`;
}

function readPreferences(form, context) {
  const f = form.elements;
  const prefs = { budget: f.budget.valueAsNumber, month: context.month };
  for (const c of Object.keys(routines)) {
    const status = f[c + 'status'].value;
    const inputs = prefs[c] = { status, reason: ['Dismissed','Impractical'].includes(status) ? f[c + 'reason'].value.trim() : '',
      difficulty: f[c + 'difficulty'].value };
    for (const key of ['upfront','extraMonthly','remaining','distance','count','other','target']) {
      const field = f[c + key];
      if (field) inputs[key] = field.value === '' ? null : field.valueAsNumber;
    }
  }
  const observation = context.devices[f.device.value];
  if (observation) prefs.electricity.deviceKey = id(observation);
  prefs.gas.comparable = f.comparable.checked;
  prefs.driving.trip = f.trip.value.trim();
  return prefs;
}

function resultCard(action, index, heading, date) {
  const { category, inputs, option, problem } = action;
  const routine = routines[category];
  return `<article class="card candidate ${index === 0 ? 'best' : ''}">
    <small>${heading}</small><h2>${routine.title}</h2>
    ${option ? prediction(action, option) : `<p>${problem}</p>`}
    <p><b>First step</b> · ${option ? routine.step : routine.measure}</p>
    <small>${routine.check}</small>
    <p>${money(inputs.upfront)} upfront · ${money(inputs.extraMonthly)}/month · Effort ${inputs.difficulty.toLowerCase()} · Review ${pretty(date)}</p>
    <div class="row"><button type="button" class="primary" data-choose="${index}">${option ? 'Plan this change' : 'Plan measurement'}</button>
    <button type="button" class="link" data-decline="${category}">Dismiss</button></div>
  </article>`;
}

function defaultStart(action, { month, today }) {
  const earliest = action.option ? shift(month, 1) : month;
  return { earliest, start: today < earliest ? earliest : today };
}

function results({ ranked, measure, excluded }, ctx) {
  const review = action => addDays(defaultStart(action, ctx).start, 7);
  const top = ranked[0];
  const rankReason = !top ? 'No supported savings within budget yet.' :
    ranked.length === 1 ? 'This is the only change with a supported saving within budget.' :
    top.option.reductionKg === ranked[1].option.reductionKg ? 'The leading estimates are tied. Choose the best fit for your routine.' :
    'The first choice has the largest estimated carbon saving among feasible changes within budget.';
  return `<h2>${top ? 'Recommended change' : 'What to measure next'}</h2>
    <p>${rankReason} Each estimate covers one month like ${dateLabel(ctx.month)}. Compare separately.
    Net savings deduct extra running costs. Missing prices leave savings unknown.</p>
    ${ranked.map((a,i) => resultCard(a, i, i ? 'Alternative' : 'First choice', review(a))).join('')}
    ${measure.length ? '<h2>Measurement trials · savings unknown</h2>' : ''}
    ${measure.map((a,i) => resultCard(a, i + ranked.length, 'Measure first', review(a))).join('')}
    ${excluded.map(({category, reason, inputs}) => `<p>${names[category]} · ${reason}${inputs.reason ? ' · ' + safe(inputs.reason) : ''}</p>`).join('')}
    ${!top && !measure.length ? '<p>All routines are excluded. Revisit the choices below or try a different routine in Scenarios.</p>' : ''}
    <button type="button" class="link" id="change-routines">Edit assumptions ↓</button>`;
}

function choose(ctx, action, budget) {
  const routine = routines[action.category];
  const step = action.option ? routine.step : routine.measure;
  const { earliest, start } = defaultStart(action, ctx);
  const f = ask(ctx, routine.title, `
    <label>First step<input name="step" required maxlength="240" value="${safe(step)}"></label>
    <label>Schedule<input name="schedule" required maxlength="160" placeholder="Which days and times?"></label>
    <div class="fields">
      <label>Start<input type="date" name="startDate" min="${earliest}" value="${start}" required></label>
      <label>Review<input type="date" name="reviewDate" required></label>
    </div>
    <small>${routine.check}</small>
    <button class="primary">Save action</button>`, fields => {
    const commitment = { step: fields.step.value.trim(), schedule: fields.schedule.value.trim(),
      startDate: fields.startDate.value, reviewDate: fields.reviewDate.value };
    if (!commitment.step || !commitment.schedule) throw Error('Add a first step and schedule.');
    const plan = snapshot(action, ctx.statement, ctx.month, budget, commitment);
    ctx.save({ plans: [...ctx.book.plans, plan] }, 'Action saved');
  });
  f.startDate.onchange = () => {
    if (!f.startDate.value) return;
    f.reviewDate.min = addDays(f.startDate.value, 1);
    f.reviewDate.value = addDays(f.startDate.value, 7);
  };
  f.startDate.onchange();
}

export function renderActions(root, ctx) {
  ctx.today = ukTime(Date.now()).slice(0, 10);
  const prefs = ctx.book.actionPreferences ?? {};
  const ordered = sources(ctx.statement);
  const largest = ordered.find(item => item.line?.kg > 0 && !item.line.coverage);
  root.innerHTML = `<div id="commitments"></div>
    <section id="shortlist" aria-live="polite" tabindex="-1" hidden></section>
    <form id="routines">
      <div class="row">
        <div><h2>${largest ? names[largest.category] + ' is the largest source with complete readings' : 'Start with a measurement'}</h2>
        <p>Based on ${dateLabel(ctx.month)}. Missing readings may change the order.<br>
        Choose what fits your household. Leave unknown amounts blank for a measurement trial.</p></div>
        ${number('budget', 'Upfront budget (£)', prefs.budget ?? 0, 'any', true)}
      </div>
      <div class="routine-grid">${ordered.map(source => editor(source, ctx, prefs)).join('')}</div>
      <div class="row"><button class="primary">Compare actions</button>
      <a href="#scenarios" class="link">Explore other scenarios</a></div>
      <p role="alert"></p>
    </form>`;
  renderReviews(root.querySelector('#commitments'), ctx);
  const form = root.querySelector('#routines');
  const output = root.querySelector('#shortlist');
  const alert = form.querySelector('[role=alert]');
  let revision = 0;
  form.oninput = () => {
    revision++;
    output.hidden = true;
    alert.textContent = '';
    for (const card of form.querySelectorAll('.routine')) {
      const c = card.dataset.category;
      const status = form.elements[c + 'status'].value;
      const fields = card.querySelector('fieldset');
      fields.hidden = fields.disabled = status !== 'Consider';
      card.querySelector('.reason').hidden = !['Dismissed','Impractical'].includes(status);
      form.elements[c + 'reason'].required = status === 'Dismissed';
    }
  };
  form.oninput();
  form.onsubmit = async event => {
    event.preventDefault();
    event.stopPropagation();
    const current = ++revision;
    alert.textContent = '';
    try {
      const choices = readPreferences(form, ctx);
      for (const c of Object.keys(routines)) {
        if (choices[c].status === 'Dismissed' && !choices[c].reason) throw Error('Add a reason for dismissing ' + names[c] + '.');
      }
      ctx.save({ actionPreferences: choices });
      ctx.book.actionPreferences = choices;
      const inputs = { ...choices, electricity: { ...choices.electricity,
        observation: ctx.devices[form.elements.device.value] } };
      const list = await shortlist(ctx.statement, inputs, ctx.weather, ctx.calculate);
      if (revision !== current || !root.isConnected) return;
      const actions = [...list.ranked, ...list.measure];
      output.innerHTML = results(list, ctx);
      output.hidden = false;
      output.focus();
      output.scrollIntoView();
      output.querySelector('#change-routines').onclick = () => form.scrollIntoView();
      for (const btn of output.querySelectorAll('[data-choose]'))
        btn.onclick = () => choose(ctx, actions[btn.dataset.choose], choices.budget);
      for (const btn of output.querySelectorAll('[data-decline]')) {
        const c = btn.dataset.decline;
        btn.onclick = () => ask(ctx, 'Dismiss this suggestion', `
          <label>Reason<input name="reason" required maxlength="140"></label>
          <button class="primary">Dismiss and compare again</button>`, f => {
          if (!f.reason.value.trim()) throw Error('Add a reason.');
          form.elements[c + 'status'].value = 'Dismissed';
          form.elements[c + 'reason'].value = f.reason.value.trim();
          form.oninput();
          form.requestSubmit();
        });
      }
    } catch (error) {
      if (revision === current) alert.textContent = error.message;
    }
  };
}
