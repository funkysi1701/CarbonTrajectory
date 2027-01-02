import { dateLabel, num, money } from './dashboard.js';
import { ask, pretty, safe, prediction } from './action-ui.js';
import { routines, matchesWindow, logDay, trialProgress, monthlyReview } from './action-trials.js';

function logForm(ctx, plan, save) {
  const { category, inputs } = plan.action;
  const base = inputs.observation;
  const f = ask(ctx, 'Log a trial day', `
    <div class="fields">
      <label>Date<input type="date" name="day" min="${plan.startDate}" max="${ctx.today}" value="${ctx.today}" required></label>
      <label>What happened?<select name="outcome"><option>Done</option><option>Skipped</option><option>Different routine</option></select></label>
    </div>
    ${category === 'driving' ? '<label>Return trips replaced<input name="trips" type="number" min="1" required></label>' : ''}
    ${base ? `<label>Same routine and hours<select name="reading"></select></label>
      <small>Save a repeat reading for ${safe(base.device)} in Ledger. Only matching UK hours starting on this date appear.</small>` : ''}
    <label>Notes or barriers<input name="notes" maxlength="240"></label>
    <small>Saving a day again replaces its previous entry.</small>
    <button class="primary">Save day</button>`, fields => {
    const log = { date: fields.day.value, status: fields.outcome.value, notes: fields.notes.value.trim() };
    if (log.status === 'Done') {
      if (fields.trips) log.trips = fields.trips.valueAsNumber;
      if (fields.reading?.value) log.window = windows[fields.reading.value];
    }
    save(logDay(plan, log, ctx.today), 'Trial day saved');
  });
  let windows;
  f.outcome.onchange = () => {
    const field = f.reading ?? f.trips;
    if (field) field.disabled = field.parentElement.hidden = f.outcome.value !== 'Done';
  };
  f.day.onchange = () => {
    const prior = plan.logs.find(l => l.date === f.day.value);
    f.outcome.value = prior?.status ?? 'Done';
    f.notes.value = prior?.notes ?? '';
    if (f.trips) f.trips.value = prior?.trips ?? '';
    if (base) {
      windows = ctx.devices.filter(w => w.start.slice(0, 10) === f.day.value && matchesWindow(base, w));
      if (prior?.window) windows.unshift(prior.window);
      f.reading.innerHTML = '<option value="">No matching reading</option>' + windows.map((w, i) =>
        `<option value="${i}">${num(w.kwh, 6)} kWh · ${w.start.slice(11)} – ${w.end.slice(11)}${prior?.window === w ? ' (logged)' : ''}</option>`).join('');
      if (prior?.window) f.reading.value = '0';
    }
    f.outcome.onchange();
  };
  f.day.onchange();
}

const delta = n => n === 0 ? 'no change' : num(Math.abs(n), 5) + ' kWh ' + (n < 0 ? 'more' : 'less');
const count = (n, label) => n + ' ' + label + (n === 1 ? '' : 's');
function record(plan, stats) {
  const { category, inputs, evidence } = plan.action;
  let detail = '';
  if (category === 'electricity' && inputs.observation) {
    detail = `<p>${count(stats.matched, 'matched window')} · ${count(stats.missing, 'missing reading')}
      ${stats.unreported == null ? '' : ' · ' + count(stats.unreported, 'day') + ' unreported'}</p>
      ${stats.matched ? `<p>Observed ${delta(stats.observed)} across matched windows.
        ${stats.predicted == null ? '' : 'Predicted ' + delta(stats.predicted) + ' for those windows.'}</p>` :
        '<small>No matching readings yet. Save a repeat window in Ledger and select it when logging the day.</small>'}`;
  } else if (category === 'driving') {
    detail = `<p>${count(stats.trips, 'return trip')} replaced${stats.miles == null ? '' : ' · ' + num(stats.miles, 3) + ' miles'}
      ${plan.option ? `· estimated ${num(stats.miles * evidence.petrol / evidence.miles, 3)} litres avoided.
        Planned ${count(inputs.count, 'trip')} over a month.` : ''}</p>`;
  }
  return `<h3>Trial log</h3>
    <p>${stats.done} done · ${stats.skipped} skipped · ${stats.changed} with a different routine</p>
    ${detail}
    ${plan.logs.length ? `<details><summary>Days and barriers</summary>
      ${plan.logs.map(l => `<p>${pretty(l.date)} · ${l.status}${l.trips ? ' · ' + count(l.trips, 'trip') : ''}
        ${l.window ? ' · ' + num(l.window.kwh, 6) + ' kWh' : ''} ${safe(l.notes)}</p>`).join('')}</details>` : ''}`;
}

function household(report, month) {
  const { gap, baseline, actual, target, unit, flags, heating } = report;
  return `<h3>Monthly household use · ${dateLabel(month)}</h3>
    ${gap ? `<p>${gap}</p>` : `
    <p>Baseline ${num(baseline, 4)} ${unit}${target == null ? '' : ' · Predicted ' + num(target, 4) + ' ' + unit}
       · Recorded ${num(actual, 4)} ${unit}</p>
    ${heating ? `<p>Heating went from ${num(heating.original, 4)} to ${num(heating.intensity, 4)} kWh/HDD.
      At this month’s weather, observed ${delta(heating.observed)}.
      ${heating.predicted == null ? '' : 'Predicted ' + delta(heating.predicted) + '.'}</p>` : ''}
    <small>${flags.join(' · ')}</small>`}
    <small>Other routines, weather and month length can change household totals. A difference alone cannot show the cause.</small>`;
}

function reviewForm(ctx, plan, stats, report, save) {
  ask(ctx, 'Review this action', `
    <label>Decision<select name="decision"><option>Keep</option><option>Adapt</option><option>Stop</option><option>Try another</option></select></label>
    <label>What did you learn? What comes next?<input name="notes" maxlength="240"></label>
    <small>Keep marks the routine as already done. Stop or try another skips it. Adapt lets you change the assumptions below.</small>
    <button class="primary">Save review</button>`, fields => {
    const decision = fields.decision.value;
    const review = { decision, date: ctx.today, notes: fields.notes.value.trim(), stats, report, month: ctx.month };
    const status = decision === 'Keep' ? 'Already done' : decision === 'Adapt' ? 'Consider' : 'Skip';
    save({ ...plan, reviews: [...plan.reviews, review] }, 'Review saved', status);
  });
}

export function renderReviews(root, ctx) {
  const plans = ctx.book.plans;
  const actions = plans.map((plan, index) => ({ plan, index })).filter(item => item.plan.action).reverse();
  for (const { plan, index } of actions) {
    const { action, option, reviews } = plan;
    const { category, step, schedule, reviewDate, inputs } = action;
    const stats = trialProgress(plan);
    const report = ctx.month.slice(0, 7) === ctx.today.slice(0, 7)
      ? { gap: 'This month is still in progress. Check again after the month ends.' }
      : monthlyReview(plan, ctx.history, ctx.weather, ctx.month);
    const started = plan.startDate <= ctx.today;
    const item = document.createElement('details');
    item.className = 'card commitment';
    item.open = !root.childElementCount;
    item.innerHTML = `<summary>${routines[category].title} · ${reviews.at(-1)?.decision ?? 'Review ' + pretty(reviewDate)}</summary>
      <p>${safe(step)} ${safe(schedule)}</p>
      <small>Start ${pretty(plan.startDate)} · Review ${pretty(reviewDate)} · ${option ? 'One-month prediction based on' : 'Reference month'} ${dateLabel(plan.month)}</small>
      ${option ? prediction(action, option) : `<p>Measurement trial · no prediction. ${safe(action.problem)}
        <a class="link" href="#ledger">Check the ledger</a> and compare actions again with the new readings.</p>`}
      <small>${money(inputs.upfront)} upfront · ${money(inputs.extraMonthly)}/month · ${inputs.difficulty} effort</small>
      ${record(plan, stats)}
      ${household(report, ctx.month)}
      ${reviews.map(r => `<p><b>${pretty(r.date)} · ${r.decision}</b> ${safe(r.notes)}</p>`).join('')}
      <div class="row">
        <button class="primary" data-log ${started ? '' : 'disabled'}>Log day</button>
        <button class="link" data-review>Review action</button>
      </div>`;
    root.append(item);
    function save(updated, message, status) {
      const patch = { plans: plans.map((p, i) => i === index ? updated : p) };
      if (status) {
        const prefs = ctx.book.actionPreferences ?? {};
        patch.actionPreferences = { ...prefs, [category]: { ...prefs[category], status, reason: '' } };
      }
      ctx.save(patch, message);
    }
    item.querySelector('[data-log]').onclick = () => logForm(ctx, plan, save);
    item.querySelector('[data-review]').onclick = () => reviewForm(ctx, plan, stats, report, save);
  }
}
