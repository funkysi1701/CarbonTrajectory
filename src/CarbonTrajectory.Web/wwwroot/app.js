import { icon } from './icons.js';
import { dashboard, names, coverageLabel, dateLabel, shift, num, kg, money } from './dashboard.js';
import { scenarios, setupScenarios, readChanges, showOptions } from './scenarios.js';
import { importOctopus } from './octopus.js';
import { readEntry, setupSources, sourceControls, sourceLabel, readingKey, factorDetails } from './records.js';
import { renderWeather } from './weather.js';
import { renderActions } from './action-view.js';
import { openBackup } from './backup.js';
import { measurements, renderEvidence, setupDeviceTrial } from './evidence.js';

const main = document.querySelector('main'),
  dialog = document.querySelector('dialog');
const today = new Date();
const now = new Date(Date.UTC(today.getFullYear(), today.getMonth(), 1)).toISOString().slice(0, 10);
const demoEnd = '2026-12-01';
const pages = { overview: 'Household overview', actions: 'What can I do this week?', ledger: 'Usage ledger', scenarios: 'Scenarios' };
const demoEntries = () =>
  [1800, 1570, 1390, 1040, 690, 370, 280, 300, 510, 980, 1350, 1610,
    1680, 1460, 1290, 940, 620, 360, 210, 220, 410, 870, 1270, 1480].map((gas, index) => {
    const i = index % 12;
    return {
      month: shift(demoEnd, index - 23),
      gas,
      electricity: [335, 326, 332, 295, 285, 281, 270, 264, 270, 267, 260, 241][i] + (index < 12 ? 20 : 0),
      petrol: [65, 57, 52, 68, 47, 49, 39, 50, 41, 55, 43, 38][i],
      miles: [524, 441, 432, 564, 385, 400, 310, 401, 320, 441, 343, 305][i],
      vehicle: { type: 'Car', fuel: 'Petrol' },
      electricityOrigin: { source: 'Demo', estimated: false },
      gasOrigin: { source: 'Demo', estimated: false },
      petrolOrigin: { source: 'Demo', estimated: false },
      milesOrigin: { source: 'Demo', estimated: false },
      electricityPrice: 0.245,
      gasPrice: 0.062,
      petrolPrice: 1.43,
    };
  });
const key = (sample) => (sample ? 'ct.demo.v1' : 'ct.home.v1');
function load(sample) {
  const data = JSON.parse(localStorage.getItem(key(sample)) || 'null');
  return data ?? { entries: sample ? demoEntries() : [], plans: [] };
}
let demo = localStorage.getItem('ct.active') !== 'home',
  book = load(demo);
let month = book.entries.at(-1)?.month ?? now,
  page,
  range = 12,
  comparisonOffset = 12,
  history = new Map(),
  timer;
function notice(text) {
  const el = document.querySelector('#notice');
  el.textContent = text;
  clearTimeout(timer);
  timer = setTimeout(() => (el.textContent = ''), 3600);
}
function report(err) {
  if (dialog.open) dialog.querySelector('[role=alert]').textContent = err.message;
  else notice(err.message);
}
async function calculate(entries, options = {}) {
  const r = await fetch('/api/ledger', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ entries, ...options }),
  });
  if (!r.ok) throw Error((await r.json().catch(() => null)) || 'Check the numbers and try again.');
  return r.json();
}
async function refresh(sample, data, date) {
  const { statements } = await calculate(data.entries);
  localStorage.setItem(key(sample), JSON.stringify(data));
  localStorage.setItem('ct.active', sample ? 'demo' : 'home');
  showBook(sample, data, date, statements);
}
function showBook(sample, data, date, statements) {
  demo = sample;
  book = data;
  month = date;
  history = new Map(statements.map((s) => [s.usage.month, s]));
  dialog.close();
  render();
}
function ledger() {
  return `<section class="card statement"><div class="row"><h2>Monthly records</h2><span>${history.size} ${history.size === 1 ? 'month' : 'months'}</span></div>
    <table><thead><tr><th>Month</th><th class="change">Categories</th><th>Cost</th><th>Emissions</th><th>Edit</th></tr></thead><tbody>
    ${[...history.values()]
      .reverse()
      .map(
        (s) => `<tr>
      <td><button class="link" data-do="select" data-value="${s.usage.month}">${dateLabel(s.usage.month)}</button>${s.incomplete ? '<small>Check coverage</small>' : ''}</td>
      <td class="change">${s.lines.length} of 3</td><td>${money(s.cost)}</td><td>${kg(s.kg)} kg</td>
      <td><button class="link" aria-label="Edit ${dateLabel(s.usage.month)}" data-do="edit" data-value="${s.usage.month}">${icon('edit')}</button></td></tr>`,
      )
      .join('')}
    </tbody></table></section>`;
}
function render() {
  const hash = location.hash.slice(1);
  page = Object.hasOwn(pages, hash) ? hash : 'overview';
  document.title = pages[page] + ' · Carbon Trajectory';
  document.querySelector('nav').innerHTML = Object.keys(pages)
    .map(
      (id) =>
        `<a href="#${id}" ${page === id ? 'aria-current="page"' : ''}>${icon(id)}${id[0].toUpperCase() + id.slice(1)}</a>`,
    )
    .join('');
  document.querySelector('#profile').innerHTML =
    `${icon('home', 19)} ${demo ? 'Demo household' : 'My household'} ${icon('down', 15)}`;
  const s = history.get(month);
  main.innerHTML = `<div class="toolbar"><h1>${pages[page]}</h1><div class="controls">
       ${
         page === 'ledger'
           ? '<button class="link" data-do="octopus">Import from Octopus</button>'
           : `<div class="date">
       <button aria-label="Previous month" data-do="month" data-value="${shift(month, -1)}" ${month <= '1900-01-01' ? 'disabled' : ''}>${icon('left', 16)}</button>
       <button data-do="pick">${icon('calendar', 17)} ${dateLabel(month)}</button>
       <button aria-label="Next month" data-do="month" data-value="${shift(month, 1)}" ${month >= now ? 'disabled' : ''}>${icon('right', 16)}</button></div>`
       }
       <button class="primary" data-do="add">${icon('add', 20)} Add usage</button></div></div>
       ${page !== 'ledger' && s?.incomplete ? '<p>Some meter readings are partial or unverified. Totals may be low. Enter billed kWh to include these fuels in comparisons.</p>' : ''}
       ${page === 'ledger' ? '<div id="evidence"></div>' : ''}
       ${page === 'actions' ? '<div id="actions"></div>' : ''}
       ${page === 'scenarios' ? scenarios(s, book.plans.filter(plan => plan.option), history, month) : ''}
       ${
         page === 'ledger' && history.size
           ? ledger()
           : !s && page !== 'actions'
             ? `<div class="card empty">${icon('trend', 40)}
        <h2>No usage recorded for ${dateLabel(month)}</h2><p>Start with one bill or a fuel record. You can fill in the rest later.</p>
        <button class="primary" data-do="add">Add usage</button></div>`
             : page === 'overview' ? dashboard(s, history, range, comparisonOffset) : ''
       }
       ${s?.fallback ? `<p>Using ${s.factors.year} UK factors for ${dateLabel(month)}. <button class="link" data-do="about">View details</button></p>` : ''}`;
  const evidenceKey = key(demo) + '.evidence';
  if (page === 'actions') {
    const root = main.querySelector('#actions');
    renderActions(root, {
      statement: s, month, history, book, modal, calculate,
      devices: measurements(evidenceKey).filter(o => o.kind === 'device'),
      weather: JSON.parse(localStorage.getItem(key(demo) + '.weather') || '{}'),
      save(patch, message) {
        if (!root.isConnected) throw Error('Reopen Actions for the selected household.');
        const data = { ...book, ...patch };
        localStorage.setItem(key(demo), JSON.stringify(data));
        book = data;
        if (message) {
          render();
          notice(message);
        }
      },
    });
  }
  if (page === 'ledger') renderEvidence(main.querySelector('#evidence'), evidenceKey, history, modal,
    demo ? 'Demo household' : 'My household');
  const options = main.querySelector('#options');
  if (options) {
    options.readTrial = setupDeviceTrial(options, measurements(evidenceKey));
    setupScenarios(options, s, history);
  }
  if (page === 'overview' && s)
    renderWeather(document.querySelector('#weather'), history, month, key(demo) + '.weather');
}
function modal(title, body) {
  dialog.innerHTML = `<div class="row"><h2 id="dialog-title">${title}</h2><button aria-label="Close" data-do="close">${icon('close', 22)}</button></div>${body}<p role="alert"></p>`;
  if (!dialog.open) dialog.showModal();
}
function edit(date, sample) {
  const existing = load(sample).entries.find((e) => e.month === date);
  const entry = existing || {};
  const field = (label, name, unit, price = false) =>
    `<label>${label}<span class="input"><input type="number" name="${name}" min="${name === 'electricityPrice' ? -10000 : 0}" max="${price ? 10000 : 1000000}" step="any" placeholder="—" value="${entry[name] ?? ''}"><span>${unit}</span></span></label>`;
  modal(
    existing ? 'Edit usage' : 'Add usage',
    `
    <p>${sample ? 'Editing the demo household.' : 'My household · Saved in this browser only.'} Leave unknown values blank.</p>
    ${!sample && !existing ? '<button class="link" data-do="octopus">Import from Octopus</button>' : ''}
    ${entry.octopusElectricity || entry.octopusGas ? `<p>From Octopus · ${[entry.octopusElectricity && 'Electricity', entry.octopusGas && 'Gas'].filter(Boolean).join(' and ')}. ${entry.gasCalorificValue ? 'Gas is estimated. Enter billed kWh to replace the estimate.' : ''}</p>` : ''}
    ${['electricity', 'gas'].map(fuel => entry[fuel + 'Coverage'] ?
      `<p>${names[fuel]} · ${coverageLabel(entry[fuel + 'Coverage'])}. Check against billed kWh.</p>` : '').join('')}
    <form id="entry" data-sample="${sample}">
      <label>Statement month<input required name="month" type="month" min="1900-01" max="${now.slice(0, 7)}" value="${date.slice(0, 7)}"></label>
      <div class="fields">
        ${field('Electricity', 'electricity', 'kWh')}${field('Electricity rate', 'electricityPrice', '£/kWh', true)}
        ${sourceControls(entry, 'electricity', 'Electricity')}
      </div>
      <div class="fields">
        ${field('Natural gas', 'gas', 'kWh')}${field('Gas rate', 'gasPrice', '£/kWh', true)}
        ${sourceControls(entry, 'gas', 'Gas')}
      </div>
      <b>One petrol car</b>
      <small>Enter litres and miles for the same car and month. Choose Receipts to estimate consumption from fuel purchases.</small>
      <div class="fields">
        ${field('Petrol', 'petrol', 'litres')}${field('Petrol price', 'petrolPrice', '£/litre', true)}
        ${sourceControls(entry, 'petrol', 'Petrol')}
      </div>
      <div class="fields">
        ${field('Car mileage', 'miles', 'miles')}
        <small>Mileage estimates emissions only when litres are blank.</small>
        ${sourceControls(entry, 'miles', 'Mileage')}
      </div>
      <div class="row actions">${existing ? `<button type="button" class="danger" data-do="delete" data-value="${date}">${icon('trash')} Delete</button>` : '<span></span>'}
      <button class="primary">Save usage</button></div>
    </form>`,
  );
  setupSources(dialog.querySelector('#entry'), entry);
  dialog.querySelector('[name=month]').onchange = (e) => {
    if (e.target.value && e.target.validity.valid) edit(e.target.value + '-01', sample);
  };
}
function calculation(statement, line) {
  const { usage } = statement;
  const key = readingKey(line);
  let note = '';
  if (line.category === 'driving') {
    note = `<small>Vehicle · ${usage.vehicle?.type ?? 'Car'} · Fuel · ${usage.vehicle?.fuel ?? 'Petrol'}</small>`;
    if (key === 'miles') note += '<small>Without litres, emissions are estimated from an average petrol car. Fuel cost is unknown.</small>';
    else if (usage.miles != null) note += `<small>${num(usage.miles, 3)} miles · ${sourceLabel(usage, 'miles')}. Only litres count towards emissions for this car and month.</small>`;
    if (usage.purchasedFuel) note += '<small>Fuel purchases may differ from consumption.</small>';
  }
  return `<section class="calculation">
    <b>${names[line.category]}</b> · ${sourceLabel(usage, key)}
    ${line.coverage ? `<small>${coverageLabel(line.coverage)} · Check billed usage</small>` : ''}
    ${note}
    <p>${num(line.quantity, 6)} ${line.unit} × ${line.factorValue ?? line.factor} = ${kg(line.kg)} kg CO₂e
    ${line.unitPrice != null ? `<br>£${num(line.unitPrice, 8)}/${line.unit === 'kWh' ? 'kWh' : 'litre'} · ${money(line.cost)}` : ''}</p>
    ${factorDetails(statement, line)}
  </section>`;
}

function about() {
  const s = history.get(month);
  modal(
    'How we calculate emissions',
    `<p>We multiply recorded usage by UK government factors to estimate kg of carbon dioxide equivalent (CO₂e). This covers grid electricity generation, direct gas combustion and driving one petrol car.</p>
    ${s?.fallback ? `<p>For ${dateLabel(s.usage.month)} we use the nearest available edition, ${s.factors.year} v${s.factors.version}.</p>` : ''}
    ${s ? s.lines.map(line => calculation(s, line)).join('') : ''}
    ${s?.usage.gasCalorificValue ? `<p>Estimated Octopus gas in kWh = m³ × 1.02264 × ${s.usage.gasCalorificValue} MJ/m³ ÷ 3.6. Check against your bill.</p>` : ''}
    <p>Use billed gas kWh where available. Costs exclude standing charges. Worksheet rows refer to the government flat file.</p>`,
  );
}
document.querySelector('#profile').onclick = () =>
  modal(
    'Household',
    `<p>Demo records and your own usage are kept separately in this browser. Clearing site data removes them.</p>
    <button class="choice" data-do="home">${icon('home')} My household ${!demo ? icon('check') : ''}</button>
    <button class="choice" data-do="demo">${icon('trend')} Demo household ${demo ? icon('check') : ''}</button>
    <button class="choice" data-do="backup">${icon('backup')} Back up or restore</button>`,
  );
window.addEventListener('hashchange', render);
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-do]');
  if (!b) return;
  const v = b.dataset.value;
  try {
    switch (b.dataset.do) {
      case 'backup':
        openBackup(dialog, modal, key(demo), demo, calculate, (data, statements) => {
          showBook(demo, data, data.entries.at(-1)?.month ?? now, statements);
          notice('Household backup restored');
        });
        break;
      case 'home':
      case 'demo': {
        const sample = b.dataset.do === 'demo',
          data = load(sample);
        await refresh(sample, data, data.entries.at(-1)?.month ?? now);
        break;
      }
      case 'pick':
        modal(
          'Choose month',
          `<form id="pick"><input aria-label="Month" name="date" type="month" required min="1900-01" max="${now.slice(0, 7)}" value="${month.slice(0, 7)}"><button class="primary actions">View month</button></form>`,
        );
        break;
      case 'select':
        month = v;
        location.hash = 'overview';
        break;
      case 'month':
        month = v;
        render();
        break;
      case 'compare':
        comparisonOffset = Number(v);
        render();
        break;
      case 'range':
        range = Number(v);
        render();
        break;
      case 'add':
        edit(page === 'ledger' ? now : month, false);
        break;
      case 'octopus':
        await importOctopus(dialog, modal, () => load(false), async (data, date) => {
          await refresh(false, data, date);
          notice('Octopus usage saved to My household');
        });
        break;
      case 'edit':
        edit(v || month, demo);
        break;
      case 'about':
        about();
        break;
      case 'close':
        dialog.close();
        break;
      case 'delete': {
        const sample = dialog.querySelector('form').dataset.sample === 'true';
        if (!confirm('Delete usage for ' + dateLabel(v) + '?')) return;
        const data = load(sample);
        data.entries = data.entries.filter((s) => s.month !== v);
        await refresh(sample, data, v);
        notice('Usage deleted');
        break;
      }
    }
  } catch (err) {
    report(err);
  }
});
document.addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target,
    fields = new FormData(form);
  try {
    if (form.id === 'pick') {
      month = fields.get('date') + '-01';
      dialog.close();
      render();
    } else if (form.id === 'entry') {
      const sample = form.dataset.sample === 'true',
        data = load(sample);
      const previous = data.entries.find(s => s.month === fields.get('month') + '-01');
      const entry = readEntry(fields, previous);
      data.entries = data.entries
        .filter((s) => s.month !== entry.month)
        .concat(entry)
        .sort((a, b) => a.month.localeCompare(b.month));
      await refresh(sample, data, entry.month);
      notice('Usage saved · ' + dateLabel(entry.month));
    } else if (form.id === 'options') {
      const revision = String(new URLSearchParams(fields));
      const request = readChanges(fields, month);
      const trial = form.readTrial?.();
      const { comparison } = await calculate(book.entries, request);
      if (!form.isConnected || revision !== String(new URLSearchParams(new FormData(form)))) return;
      showOptions(comparison, fields, (option, startDate) => {
        const baseline = history.get(month);
        const period = comparison.householdEstimate ? [] :
          [...history.values()].filter((s) => s.usage.month <= month).slice(-comparison.months);
        const plan = { month, startDate, baseline, period, option, months: comparison.months, budget: request.budget };
        if (trial && option.change.category === 'electricity') plan.trial = trial;
        const data = { ...book, plans: [...book.plans, plan] };
        localStorage.setItem(key(demo), JSON.stringify(data));
        book = data;
        render();
        notice('Plan saved');
      });
    }
  } catch (err) {
    if (form.id === 'options') form.querySelector('[role=alert]').textContent = err.message;
    else report(err);
  }
});
refresh(demo, book, month).catch((err) => {
  main.textContent = 'Could not load your statement. ' + err.message;
});
