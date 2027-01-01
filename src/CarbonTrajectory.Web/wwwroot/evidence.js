import { num, dateLabel } from './dashboard.js';
import { readEnergy, ukTime, previewMeasurement, sameObservation, saveObservation, reconcile, trialReduction } from './energy.js';

const escape = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const when = o => o.kind === 'grid' ? dateLabel(o.start.slice(0, 10)) :
  o.start.replace('T', ' ') + ' – ' + o.end.replace('T', ' ');
const describe = o => `${escape(o.device)} · ${when(o)} · ${num(o.hours, 2)} hours (UK)`;
const coverage = o => `${o.source} · ${o.coverage.covered}/${o.coverage.expected} ${o.coverage.expected === 1 ? 'reading' : 'readings'}`;
const amount = o => num(o.kwh, 6) + ' kWh';
const day = (date, offset) => new Date(Date.parse(date.slice(0, 10)) + offset * 86400000).toISOString().slice(0, 10);

export function measurements(key) {
  return JSON.parse(localStorage.getItem(key) ?? '[]');
}

function comparison(o, observations) {
  const previous = observations.find(p => p.kind === 'device' && p.device.toLowerCase() === o.device.toLowerCase() &&
    p.end <= o.start && p.start.slice(11) === o.start.slice(11) && p.end.slice(11) === o.end.slice(11) && p.hours === o.hours);
  if (!previous) return 'Repeat the same idle hours after a change.';
  const delta = o.kwh - previous.kwh;
  if (delta === 0) return 'Same kWh as ' + previous.start.slice(0, 10) + '.';
  return `${num(Math.abs(delta), 6)} kWh ${delta < 0 ? 'less' : 'more'} than ${previous.start.slice(0, 10)}. Check that routines matched.`;
}

export function renderEvidence(root, key, history, modal, household) {
  const list = measurements(key);
  root.innerHTML = `<section class="card evidence">
    <div class="row"><h2>Home Assistant evidence</h2><button class="link" id="measure">Add measurement</button></div>
    <p>Check what office screens or another device use while idle. Import an Energy CSV or enter kWh readings.
    Grid imports check a bill. Neither changes your ledger.</p>
    ${list.map((o,i) => `<div class="observation">
      <div><b>${escape(o.device)} · ${amount(o)}</b>
        <small>${when(o)} UK · ${num(o.hours, 2)} hours · ${coverage(o)}</small>
        <p>${o.kind === 'grid' ? reconcile(o, history) : comparison(o, list)}</p>
      </div>
      <div class="controls">
        ${o.kind === 'device' ? `<button class="link" data-repeat="${i}">Repeat</button>` : ''}
        <button class="danger" data-remove="${i}">Remove</button>
      </div></div>`).join('')}
    ${list.some(o => o.kind === 'device' && o.kwh > 0) ? '<a class="link" href="#scenarios">Use a measurement in Scenarios →</a>' : ''}
  </section>`;
  function save(next) {
    localStorage.setItem(key, JSON.stringify(next));
    renderEvidence(root, key, history, modal, household);
  }
  function open(previous) {
    measure(modal, household, history, list, previous, observation => {
      if (!root.isConnected) return;
      const current = measurements(key);
      if (JSON.stringify(current) !== JSON.stringify(list)) throw Error('Measurements changed. Reopen the ledger and preview again.');
      save(saveObservation(list, observation));
    });
  }
  root.querySelector('#measure').onclick = () => open();
  root.querySelectorAll('[data-repeat]').forEach(b => b.onclick = () => open(list[b.dataset.repeat]));
  root.querySelectorAll('[data-remove]').forEach(b => b.onclick = () => {
    const o = list[b.dataset.remove];
    if (confirm(`Remove ${o.device} for ${when(o)}? Saved plans keep their original measurements.`))
      save(measurements(key).filter(p => !sameObservation(p, o)));
  });
}

function measure(modal, household, history, observations, previous, save) {
  const tonight = ukTime(Date.now()).slice(0, 10);
  const start = previous ? day(previous.start, 1) + previous.start.slice(10) : day(tonight, -2) + 'T18:00';
  const end = previous ? day(previous.end, 1) + previous.end.slice(10) : day(tonight, -1) + 'T08:00';
  const kwh = (name, label) => `<label>${label} (kWh)<input name="${name}" type="number" min="0" step="any"></label>`;
  modal(previous ? 'Repeat measurement' : 'Add measurement', `
    <p>${household} · Local to this browser. Use a short label without meter IDs. The file and entity names stay out of saved records.</p>
    <form id="measurement">
      <label>Source<select name="method">
        <option value="counter">Start and end counter readings</option>
        <option value="total">Measured energy total</option>
        <option value="csv">Home Assistant Energy CSV</option>
      </select></label>
      <label data-manual>What did you measure?<select name="kind"><option value="device">Device while idle</option>
        <option value="grid">Grid electricity imported for the month</option></select></label>
      <div data-csv hidden>
        <label>Energy download<input type="file" accept=".csv,text/csv" name="file"></label>
        <label>Energy series<select name="series"></select></label>
        <small id="file-info"></small>
      </div>
      <div data-device>
        <label>Device label<input name="device" maxlength="50"></label>
        <div class="fields"><label>Idle from (UK)<input type="datetime-local" name="start" value="${start}"></label>
          <label>Until (UK)<input type="datetime-local" name="end" value="${end}"></label></div>
      </div>
      <label data-grid hidden>Complete UK month<input type="month" name="month" value="${day(tonight.slice(0, 7) + '-01', -1).slice(0, 7)}"></label>
      <div data-counter class="fields">${kwh('first','Start reading')}${kwh('last','End reading')}</div>
      <div data-total hidden>${kwh('total','Energy for the entire period')}</div>
      <small>Use measured energy. A daily total or a device’s last power reading in watts cannot show overnight use.</small>
      <label class="check"><input name="verified" type="checkbox">I checked that readings are up to date for this period with no outages, resets or late data.</label>
      <div id="measurement-preview" aria-live="polite"></div>
      <div class="row actions"><button type="button" data-do="close">Cancel</button>
        <button class="primary">Preview measurement</button></div>
    </form>`);
  const form = document.querySelector('#measurement');
  const f = form.elements;
  const dialog = form.closest('dialog');
  dialog.addEventListener('close', () => form.remove(), { once: true });
  const result = form.querySelector('#measurement-preview');
  const submit = form.querySelector('.primary');
  const error = dialog.querySelector('[role=alert]');
  f.device.value = previous?.device ?? 'Office screens';
  let rows = [], candidate;
  const selected = () => f.method.value === 'csv' ? rows[f.series.selectedIndex] : null;
  function refresh() {
    candidate = null;
    result.replaceChildren();
    error.textContent = '';
    submit.textContent = 'Preview measurement';
    const csv = f.method.value === 'csv';
    const grid = (csv ? selected()?.kind : f.kind.value) === 'grid';
    for (const [section, show] of Object.entries({ csv, manual: !csv, grid, device: !grid,
      counter: f.method.value === 'counter', total: f.method.value === 'total' })) {
      const node = form.querySelector('[data-' + section + ']');
      node.hidden = !show;
      node.querySelectorAll('input,select').forEach(control => control.disabled = !show);
    }
  }
  form.oninput = e => {
    if (e.target !== f.verified) f.verified.checked = false;
    refresh();
  };
  function selectSeries() {
    const row = selected();
    const first = row && row.samples.keys().next().value;
    if (!row) return;
    const local = ukTime(first);
    f.month.value = local.slice(0, 7);
    if (!previous) {
      f.start.value = local;
      f.end.value = ukTime(first + 3600000);
    }
    const guidance = row.daily && row.kind === 'device' ?
      'Daily totals cannot show idle use. Switch to start and end counter readings.' : 'Select the exact period below.';
    form.querySelector('#file-info').textContent = `${row.daily ? 'Daily' : 'Hourly'} changes in ${row.unit} · ${row.samples.size} columns from ${local.replace('T', ' ')} UK time. ${guidance}`;
    refresh();
  }
  f.series.onchange = () => {
    if (selected()?.kind === 'device' && !previous) f.device.value = '';
    selectSeries();
  };
  f.file.onchange = async () => {
    const file = f.file.files[0];
    rows = [];
    f.series.replaceChildren();
    form.querySelector('#file-info').textContent = '';
    if (!file) return;
    try {
      if (file.size > 2000000) throw Error('Choose an Energy CSV under 2 MB.');
      const csv = await file.text();
      if (!form.isConnected || file !== f.file.files[0]) return;
      rows = readEnergy(csv);
      rows.forEach((row, i) => f.series.add(new Option((row.kind === 'device' ? 'Device' : 'Grid') + ' · ' + row.entity, i)));
      selectSeries();
    } catch (err) {
      error.textContent = err.message;
      error.scrollIntoView({ block: 'nearest' });
    }
  };
  form.onsubmit = event => {
    event.preventDefault();
    event.stopPropagation();
    try {
      if (candidate) {
        save(candidate);
        dialog.close();
        return;
      }
      if (f.method.value === 'csv' && !selected()) throw Error('Choose a Home Assistant Energy file and series.');
      const o = previewMeasurement(Object.fromEntries(new FormData(form)), selected());
      const existing = observations.find(p => sameObservation(p, o));
      result.innerHTML = `<p><b>${describe(o)}</b><br>${coverage(o)} · ${o.problem ? 'Unusable' : amount(o)}</p>`;
      if (o.problem) throw Error(o.problem);
      const note = o.kind === 'grid' ? reconcile(o, history) : comparison(o, observations);
      result.innerHTML += `<p>${note} The ledger stays unchanged.</p>`;
      if (existing) result.innerHTML += `<p>Replaces ${amount(existing)} for this period.</p>`;
      candidate = o;
      submit.textContent = existing ? 'Replace measurement' : 'Save measurement';
      submit.scrollIntoView({ block: 'nearest' });
    } catch (err) {
      error.textContent = err.message;
      error.scrollIntoView({ block: 'nearest' });
    }
  };
  refresh();
}

// The ledger API receives only the resulting kWh change. Keep the observation and
// household assumptions in the local plan snapshot for later review.
export function setupDeviceTrial(form, observations) {
  const f = form.elements;
  const devices = observations.filter(o => o.kind === 'device' && o.kwh > 0 && !o.problem);
  if (!f.electricity || !devices.length) return;
  const panel = document.createElement('div');
  panel.className = 'device-trial';
  panel.innerHTML = `<label>Electricity reduction<select name="measurement">
      <option value="">Enter manually</option>
      ${devices.map((o,i) => `<option value="${i}">${escape(o.device)} · ${when(o)} · ${amount(o)}</option>`).join('')}
    </select></label>
    <fieldset hidden disabled>
      <small></small>
      <div class="fields">
        <label>Expected use after change (kWh per window)<input type="number" name="remaining" required min="0" step="any"></label>
        <label>Comparable windows in the comparison period<input type="number" name="windows" required min="1" step="1"></label>
      </div>
      <p></p>
    </fieldset>`;
  form.querySelector('#period').after(panel);
  const inputs = panel.querySelector('fieldset');
  const power = f.electricity;
  const unit = f.electricityUnit;
  let original;
  function update(event) {
    if (event.target === f.measurement) f.remaining.value = f.windows.value = '';
    const o = devices[f.measurement.value];
    inputs.disabled = inputs.hidden = !o;
    power.readOnly = !!o;
    unit.options[0].disabled = !!o;
    if (!o) {
      if (original) {
        power.value = original.value;
        unit.value = original.unit;
        original = null;
      }
      return;
    }
    original ??= { value: power.value, unit: unit.value };
    unit.value = 'kWh';
    panel.querySelector('small').textContent = when(o) + ' UK · ' + coverage(o) + ' · ' + amount(o) + ' in ' + num(o.hours, 2) + ' idle hours. Use only similar windows.';
    const output = panel.querySelector('p');
    try {
      const reduction = trialReduction(o, f.remaining.valueAsNumber, f.windows.valueAsNumber);
      power.value = reduction;
      f.remaining.setCustomValidity('');
      output.textContent = `${reduction} kWh avoided if the change works for all ${f.windows.value} windows. The frequency and remaining use are your assumptions.`;
    } catch (err) {
      power.value = '';
      f.remaining.setCustomValidity(err.message);
      output.textContent = err.message;
    }
  }
  panel.oninput = update;
  return () => {
    const observation = devices[f.measurement.value];
    return observation && { observation, remaining: f.remaining.valueAsNumber, windows: f.windows.valueAsNumber };
  };
}

export function savedTrial(trial) {
  if (!trial) return '';
  const { observation, remaining, windows } = trial;
  return `<p>${describe(observation)} · ${amount(observation)}<br>${coverage(observation)}<br>
    Assumed ${num(remaining, 6)} kWh remaining per window over ${windows} comparable windows.</p>`;
}
