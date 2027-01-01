import { coverageLabel, dateLabel, num, shift } from './dashboard.js';
import { forgetCredentials, loadCredentials, saveCredentials } from './octopus-credentials.js';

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

export function canImportOctopus({ hostname, origin }) {
  return ['localhost', '127.0.0.1', '[::1]'].includes(hostname) ||
    origin === 'https://carbontrajectory.funkysi1701.com';
}

export async function importOctopus(dialog, modal, loadHome, saveHome) {
  if (!canImportOctopus(location)) {
    modal('Import from Octopus', '<p>Use the HTTPS site on your home network or localhost to import Octopus usage.</p>');
    return;
  }
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/London' });
  const last = shift(today.slice(0, 7) + '-01', -1).slice(0, 7);
  modal(
    'Import from Octopus',
    `<p>Preview smart meter readings and rates for <b>My household</b>. Get your API key from
      <a class="link" href="https://octopus.energy/dashboard/developer/" target="_blank" rel="noreferrer">Octopus developer settings ↗</a>.</p>
    <form id="octopus" method="post" autocomplete="off">
      <div class="fields">
        <label>Account number<input name="account" required maxlength="64" placeholder="A-12345678"></label>
        <label>API key<input type="password" name="apiKey" required maxlength="512" autocomplete="off"></label>
      </div>
      <label class="check"><input name="remember" type="checkbox" checked> Remember my Octopus details in this browser</label>
      <small>Anyone using this browser profile can reuse saved details.
        <span id="forget-details" hidden><button class="link" type="button">Forget details</button></span>
      </small>
      <div class="fields">
        <label>Last month<input type="month" name="endMonth" required min="2000-01" max="${last}" value="${last}"></label>
        <label>Period<select name="months">${[1, 3, 6, 12, 24, 36, 60].map(n =>
          `<option value="${n}" ${n === 24 ? 'selected' : ''}>${n} month${n === 1 ? '' : 's'}</option>`).join('')}
          <option value="all">All available history</option></select></label>
      </div>
      <small>24 months gives two years to compare. All history starts with the first available reading at this property. Longer imports may take a few minutes.</small>
      <label>Unit prices<select name="paymentMethod">
        <option value="DIRECT_DEBIT">Direct Debit</option>
        <option value="NON_DIRECT_DEBIT">Non-Direct Debit</option>
        <option value="skip">Skip prices</option>
      </select></label>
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
  let credentialsChanged = false;
  fields.account.oninput = fields.apiKey.oninput = () => { credentialsChanged = true; };
  const alert = dialog.querySelector('[role=alert]');
  const forget = form.querySelector('#forget-details');
  fields.gasUnit.onchange = () => {
    fields.cv.disabled = fields.gasUnit.value !== 'm3';
    form.querySelector('#conversion').hidden = fields.cv.disabled;
  };
  const controller = new AbortController();
  dialog.addEventListener('close', () => {
    controller.abort();
    form.reset();
  }, { once: true });
  form.inert = true;
  try {
    const saved = await loadCredentials();
    if (!dialog.open || !form.isConnected) return;
    if (saved) {
      fields.account.value = saved.account;
      fields.apiKey.value = saved.apiKey;
      forget.hidden = false;
    }
  } catch {
    fields.remember.checked = false;
    forget.hidden = false;
    alert.textContent = 'Could not read saved Octopus details. You can still enter them manually.';
  } finally {
    form.inert = false;
  }
  forget.querySelector('button').onclick = async () => {
    form.inert = true;
    try {
      await forgetCredentials();
      fields.account.value = fields.apiKey.value = '';
      fields.remember.checked = false;
      forget.hidden = true;
      alert.textContent = '';
    } catch {
      alert.textContent = 'Could not remove saved Octopus details. Check browser storage permissions.';
    } finally {
      form.inert = false;
      fields.account.focus();
    }
  };
  form.onsubmit = async (event) => {
    event.preventDefault();
    event.stopPropagation();
    const button = form.querySelector('.primary');
    alert.textContent = '';
    const request = {
      account: fields.account.value.trim().toUpperCase(),
      apiKey: fields.apiKey.value.trim(),
      allHistory: fields.months.value === 'all',
      months: fields.months.value === 'all' ? 0 : Number(fields.months.value),
      endMonth: fields.endMonth.value + '-01',
      gasUnit: fields.gasUnit.value,
      paymentMethod: fields.paymentMethod.value,
      calorificValue: fields.cv.disabled ? null : fields.cv.valueAsNumber,
    };
    const controls = form.querySelectorAll('input:enabled, select, .primary, #forget-details button');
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
        throw Error(typeof rows === 'string' ? rows : 'Could not load Octopus readings. Check your connection and try again.');
      let warning = '';
      try {
        if (fields.remember.checked) {
          if (forget.hidden || credentialsChanged) await saveCredentials(request.account, request.apiKey);
        } else if (!forget.hidden) await forgetCredentials();
      } catch {
        warning = 'Browser storage could not be updated. Any previously saved Octopus details may still be present.';
      }
      if (!dialog.open || !form.isConnected) return;
      fields.account.value = fields.apiKey.value = '';
      preview(dialog, modal, rows, request.calorificValue, request.paymentMethod, loadHome, saveHome);
      if (warning) dialog.querySelector('[role=alert]').textContent = warning;
    } catch (error) {
      if (!controller.signal.aborted) alert.textContent = error.message;
    } finally {
      controls.forEach(control => { control.disabled = false; });
      button.textContent = 'Preview usage';
    }
  };
}

const ukTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/London', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZoneName: 'short',
});

function gapDetails(result) {
  if (!result.gaps?.length) return '';
  return `<details class="gaps"><summary>${result.expected - result.covered} missing</summary>
    <ul>${result.gaps.map(gap =>
      `<li>${ukTime.format(new Date(gap.from))} to ${ukTime.format(new Date(gap.until))}</li>`).join('')}</ul></details>`;
}

function preview(dialog, modal, rows, cv, payment, loadHome, saveHome) {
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
  const prices = payment !== 'skip';
  const available = rows.some(row => fuels.some(fuel => {
    const result = row[fuel + 'Coverage'];
    return result.kwh != null || (result.unitPrice != null && entries.get(row.month)?.[fuel] != null);
  }));
  const gaps = results.some(result => result.status === 'partial');
  const aggregates = results.some(result => result.status === 'aggregate');
  function cell(row, fuel) {
    const result = row[fuel + 'Coverage'];
    const saved = entries.get(row.month);
    const old = saved?.[fuel];
    const oldPrice = saved?.[fuel + 'Price'];
    const complete = result.status === 'complete';
    const detail = result.kwh == null ? reasons[result.status] : complete ? 'Complete' : coverageLabel(result);
    const id = row.month + '-' + fuel;
    const title = dateLabel(row.month) + ' ' + fuel;
    const repair = old != null && saved[fuel + 'Coverage'] && complete;
    const usage = result.kwh == null ? `<small>${detail}</small>` :
      `<label><input type="checkbox" name="${id}" ${old == null && complete ? 'checked' : ''} ${repair ? 'data-repair' : ''}
        aria-label="${title} · ${detail}"> ${num(result.kwh, 3)} kWh<small>${detail}</small></label>`;
    let rate = '';
    if (prices && !['skipped', 'noMeter', 'beforeMove'].includes(result.status)) {
      const applicable = old != null && (!result.weighted || old === result.kwh);
      const selected = oldPrice == null && (applicable || (old == null && complete));
      rate = result.unitPrice == null ? '<small>Rate unavailable</small>' :
        `<label class="rate"><input type="checkbox" name="${id}Price" aria-label="${title} rate"
          ${selected ? 'checked' : ''} ${applicable ? '' : 'data-needs-usage'} ${oldPrice == null ? 'data-missing' : ''}>
          £${num(result.unitPrice, 8)}/kWh${result.weighted ? '<small>Weighted</small>' : ''}</label>`;
      if (oldPrice != null) rate += `<small>Saved · £${num(oldPrice, 8)}</small>`;
    }
    return `<td>${usage}${gapDetails(result)}${old == null ? '' : `<small>Saved · ${num(old, 3)} kWh</small>`}${rate}</td>`;
  }
  modal(
    'Review Octopus usage',
    `<p>${dateLabel(rows[0].month)} – ${dateLabel(rows.at(-1).month)} · ${rows.length} months</p>
    ${available ? '<p>New complete readings and missing rates are ticked. Select all also replaces saved values and includes partial or unverified readings.</p>'
      : '<p>No usable readings for this period. Try a different date range or enter the kWh from your bill.</p>'}
    ${prices ? `<p>${payment === 'DIRECT_DEBIT' ? 'Direct Debit' : 'Non-Direct Debit'} rates include VAT and exclude standing charges. Weighted rates use the matching readings. Check against your bill for discounts or smart charging.</p>` : ''}
    ${results.some(r => r.status === 'empty') ? '<p>For “No readings”, check the dates and meter reading frequency in your Octopus account. We also request daily totals when a supply returns no data for a month.</p>' : ''}
    ${gaps ? '<p><b>Partial</b> shows the half-hours covered. Expand the missing count to see gaps in UK time. Totals exclude those periods.</p>' : ''}
    ${aggregates ? '<p><b>Unverified</b> totals come from longer intervals. Check them against your bill before saving.</p>' : ''}
    ${cv && available ? `<p>Gas is estimated using ${cv} MJ/m³.</p>` : ''}
    <form id="preview">
      ${available ? `<div class="row">
        <label class="check"><input type="checkbox" id="select-all"> Select all</label>
        <small id="selection-count" role="status"></small>
      </div>` : ''}
      <table><thead><tr><th>Month</th><th>Electricity</th><th>Gas</th></tr></thead>
      <tbody>${rows.map(row => `<tr><td>${dateLabel(row.month)}</td>${cell(row, 'electricity')}${cell(row, 'gas')}</tr>`).join('')}</tbody></table>
      <div class="row actions"><button type="button" data-do="octopus">Change period</button>
        ${available ? '<button class="primary">Save selected</button>' : '<button type="button" data-do="close">Close</button>'}</div>
    </form>`,
  );
  dialog.scrollTop = 0;
  const form = dialog.querySelector('#preview');
  const selectAll = form.querySelector('#select-all');
  const button = form.querySelector('.primary');
  const values = [...form.querySelectorAll('tbody input')];
  const repairs = values.filter(input => input.hasAttribute('data-repair'));
  if (repairs.length) {
    const repair = document.createElement('button');
    repair.type = 'button';
    repair.className = 'link';
    repair.textContent = `Select complete replacements for ${repairs.length} incomplete readings`;
    repair.onclick = () => {
      for (const input of repairs) {
        input.checked = true;
        const price = form.elements.namedItem(input.name + 'Price');
        if (price?.hasAttribute('data-missing')) price.checked = true;
      }
      updateSelection();
    };
    form.prepend(repair);
  }
  // A rate can fill a blank on an existing entry, or accompany newly selected usage.
  // A weighted price belongs to the exact readings used to calculate it.
  function updateSelection(event) {
    const bulk = event?.target === selectAll;
    if (bulk) {
      for (const input of values) input.checked = selectAll.checked;
    }
    for (const rate of form.querySelectorAll('[data-needs-usage]')) {
      const usage = form.elements.namedItem(rate.name.slice(0, -'Price'.length));
      rate.disabled = !usage?.checked;
      if (rate.disabled) rate.checked = false;
      else if (event?.target === usage) rate.checked = rate.defaultChecked;
    }
    if (!available) return;
    const total = values.filter(input => !input.disabled).length;
    const selected = values.filter(input => input.checked).length;
    selectAll.checked = selected > 0 && selected === total;
    selectAll.indeterminate = selected > 0 && selected < total;
    form.querySelector('#selection-count').textContent = `${selected} selected`;
    button.disabled = selected === 0;
  }
  updateSelection();
  if (!available) return;
  form.onchange = updateSelection;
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
        const id = row.month + '-' + fuel;
        const addUsage = selected.has(id) && result.kwh != null;
        const addPrice = selected.has(id + 'Price') && result.unitPrice != null;
        if (!addUsage && !addPrice) continue;
        const entry = updated.get(row.month) ?? { month: row.month };
        if (addUsage) {
          entry[fuel] = result.kwh;
          entry[fuel + 'Coverage'] = result.status === 'complete' ? undefined :
            { covered: result.covered, expected: result.expected };
          if (fuel === 'gas') {
            entry.octopusGas = true;
            entry.gasCalorificValue = cv;
          } else {
            entry.octopusElectricity = true;
          }
        }
        if (addPrice) entry[fuel + 'Price'] = result.unitPrice;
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
