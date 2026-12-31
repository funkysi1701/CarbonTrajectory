import { coverageLabel, dateLabel, num, shift } from './dashboard.js';

// Keep the source through price or driving edits, but clear it on a manual correction.
export function keepSources(entry, previous) {
  if (previous?.octopusElectricity && previous.electricity === entry.electricity) {
    entry.octopusElectricity = true;
    entry.electricityCoverage = previous.electricityCoverage;
  }
  if (previous?.octopusGas && previous.gas === entry.gas) {
    entry.octopusGas = true;
    entry.gasCoverage = previous.gasCoverage;
    entry.gasCalorificValue = previous.gasCalorificValue;
  }
}

export function importOctopus(dialog, modal, loadHome, saveHome) {
  if (!['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) {
    modal('Import from Octopus', '<p>Open Carbon Trajectory on localhost to import usage.</p>');
    return;
  }
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/London' });
  const last = shift(today.slice(0, 7) + '-01', -1).slice(0, 7);
  modal(
    'Import from Octopus',
    `<p>Preview smart meter readings for <b>My household</b>. Get your API key from
      <a class="link" href="https://octopus.energy/dashboard/developer/" target="_blank" rel="noreferrer">Octopus developer settings ↗</a>.
      This app uses your details for this request only.</p>
    <form id="octopus" method="post" autocomplete="off">
      <div class="fields">
        <label>Account number<input name="account" required maxlength="64" placeholder="A-12345678"></label>
        <label>API key<input type="password" name="apiKey" required maxlength="512" autocomplete="off"></label>
        <label>Last month<input type="month" name="endMonth" required min="2000-01" max="${last}" value="${last}"></label>
        <label>Period<select name="months">${[1, 3, 6, 12].map(n =>
          `<option value="${n}" ${n === 12 ? 'selected' : ''}>${n} month${n === 1 ? '' : 's'}</option>`).join('')}</select></label>
      </div>
      <label>Gas readings from Octopus<select name="gasUnit" required>
        <option value="">Choose your gas meter type</option>
        <option value="m3">SMETS2 · cubic metres (m³)</option>
        <option value="kWh">SMETS1 · kWh</option>
        <option value="skip">Skip gas · electricity only</option>
      </select></label>
      <div id="conversion" hidden>
        <p>We’ll estimate gas kWh using one calorific value for all selected months. Check the value on your gas bill.</p>
        <label>Calorific value (MJ/m³)<input type="number" name="cv" min="30" max="50" step="any" placeholder="e.g. 39.2" required disabled></label>
      </div>
      <div class="row actions"><button type="button" data-do="close">Cancel</button>
        <button class="primary">Preview usage</button></div>
    </form>`,
  );
  const form = dialog.querySelector('#octopus');
  const fields = form.elements;
  fields.gasUnit.onchange = () => {
    fields.cv.disabled = fields.gasUnit.value !== 'm3';
    form.querySelector('#conversion').hidden = fields.cv.disabled;
  };
  const controller = new AbortController();
  dialog.addEventListener('close', () => {
    controller.abort();
    form.reset();
  }, { once: true });
  form.onsubmit = async (event) => {
    event.preventDefault();
    event.stopPropagation();
    const button = form.querySelector('.primary');
    const alert = dialog.querySelector('[role=alert]');
    alert.textContent = '';
    const request = {
      account: fields.account.value.trim().toUpperCase(),
      apiKey: fields.apiKey.value.trim(),
      months: Number(fields.months.value),
      endMonth: fields.endMonth.value + '-01',
      gasUnit: fields.gasUnit.value,
      calorificValue: fields.cv.disabled ? null : fields.cv.valueAsNumber,
    };
    fields.apiKey.value = '';
    const controls = form.querySelectorAll('input:enabled, select, .primary');
    controls.forEach(control => { control.disabled = true; });
    button.textContent = 'Fetching readings…';
    try {
      const response = await fetch('/api/octopus/preview', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request), signal: controller.signal, redirect: 'error',
      });
      const rows = await response.json().catch(() => null);
      if (!dialog.open || !form.isConnected) return;
      if (!response.ok || !Array.isArray(rows))
        throw Error(typeof rows === 'string' ? rows : 'Could not load Octopus readings. Check the local app is running.');
      preview(dialog, modal, rows, request.calorificValue, loadHome, saveHome);
    } catch (error) {
      if (!controller.signal.aborted) alert.textContent = error.message;
    } finally {
      controls.forEach(control => { control.disabled = false; });
      button.textContent = 'Preview usage';
    }
  };
}

function preview(dialog, modal, rows, cv, loadHome, saveHome) {
  const home = loadHome();
  const entries = new Map(home.entries.map(e => [e.month, e]));
  const reasons = {
    noMeter: 'No import meter',
    skipped: 'Skipped',
    beforeMove: 'Before move-in',
    overlap: 'Conflicting readings',
    invalid: 'Invalid intervals',
    empty: 'No readings',
  };
  const fuels = ['electricity', 'gas'];
  const results = rows.flatMap(row => fuels.map(fuel => row[fuel + 'Coverage']));
  const available = results.some(result => result.kwh != null);
  const gaps = results.some(result => result.status === 'partial');
  const aggregates = results.some(result => result.status === 'aggregate');
  function cell(row, fuel) {
    const result = row[fuel + 'Coverage'];
    if (result.kwh == null) return `<td><small>${reasons[result.status]}</small></td>`;
    const old = entries.get(row.month)?.[fuel];
    const complete = result.status === 'complete';
    const detail = complete ? 'Complete' : coverageLabel(result);
    return `<td><label><input type="checkbox" name="${row.month}-${fuel}" ${old == null && complete ? 'checked' : ''}
      aria-label="${dateLabel(row.month)} ${fuel} · ${detail}"> ${num(result.kwh, 3)}
      <small>${detail}</small>
      ${old == null ? '' : `<small>Saved · ${num(old, 3)}</small>`}</label></td>`;
  }
  modal(
    'Review Octopus usage',
    `${available ? '<p>Save ticked readings to <b>My household</b>. Only complete readings for empty fields are preselected. Tick a saved value to replace it.</p>'
      : '<p>No usable readings for this period. Try a different date range or enter the kWh from your bill.</p>'}
    ${results.some(r => r.status === 'empty') ? '<p>For “No readings”, check the dates and meter reading frequency in your Octopus account. We also request daily totals when a supply returns no data for the period.</p>' : ''}
    ${gaps ? '<p><b>Partial</b> shows the half-hours covered. These totals exclude gaps and can understate usage.</p>' : ''}
    ${aggregates ? '<p><b>Unverified</b> totals come from longer intervals. Check them against your bill before saving.</p>' : ''}
    ${cv && available ? `<p>Gas is estimated using ${cv} MJ/m³.</p>` : ''}
    <form id="preview">
      <table><thead><tr><th>Month</th><th>Electricity (kWh)</th><th>Gas (kWh)</th></tr></thead>
      <tbody>${rows.map(row => `<tr><td>${dateLabel(row.month)}</td>${cell(row, 'electricity')}${cell(row, 'gas')}</tr>`).join('')}</tbody></table>
      <div class="row actions"><button type="button" data-do="octopus">Change period</button>
        ${available ? '<button class="primary">Save selected</button>' : '<button type="button" data-do="close">Close</button>'}</div>
    </form>`,
  );
  dialog.scrollTop = 0;
  if (!available) return;
  const form = dialog.querySelector('#preview');
  const button = form.querySelector('.primary');
  form.onchange = () => { button.disabled = !form.querySelector(':checked'); };
  form.onchange();
  form.onsubmit = async (event) => {
    event.preventDefault();
    event.stopPropagation();
    const selected = new FormData(form);
    const data = loadHome();
    if (JSON.stringify(home.entries) !== JSON.stringify(data.entries)) {
      dialog.querySelector('[role=alert]').textContent = 'Your usage changed. Reopen the import to review the latest figures.';
      return;
    }
    const updated = new Map(data.entries.map(e => [e.month, e]));
    let last;
    for (const row of rows) {
      for (const fuel of fuels) {
        const result = row[fuel + 'Coverage'];
        if (!selected.has(row.month + '-' + fuel) || result.kwh == null) continue;
        const entry = updated.get(row.month) ?? { month: row.month };
        entry[fuel] = result.kwh;
        entry[fuel + 'Coverage'] = result.status === 'complete' ? undefined :
          { covered: result.covered, expected: result.expected };
        if (fuel === 'gas') {
          entry.octopusGas = true;
          entry.gasCalorificValue = cv;
        } else {
          entry.octopusElectricity = true;
        }
        last = row.month;
        updated.set(last, entry);
      }
    }
    if (!last) return;
    data.entries = [...updated.values()].sort((a, b) => a.month.localeCompare(b.month));
    button.disabled = true;
    try {
      await saveHome(data, last);
    } catch (error) {
      dialog.querySelector('[role=alert]').textContent = error.message;
      button.disabled = false;
    }
  };
}
