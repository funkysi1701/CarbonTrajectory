import { dateLabel, num, shift } from './dashboard.js';
import { differenceLabel } from './comparisons.js';
import { dailyAverages } from './uk-weather.js';

const daysIn = month => new Date(Date.parse(shift(month, 1)) - 86400000).getUTCDate();

export function ukHdd(month) {
  const average = dailyAverages[month.slice(0, 4)]?.[Number(month.slice(5, 7)) - 1];
  return average == null ? null : average * daysIn(month);
}

// Local files use one mean temperature per UK calendar day. Never infer missing days.
export function localHdd(csv) {
  const days = new Set();
  const months = new Map();
  const lines = csv.trim().split(/\r?\n/);
  if (lines[0].toLowerCase() === 'date,mean_c') lines.shift();
  for (const line of lines) {
    const [date, raw, extra] = line.trim().split(',');
    const temperature = Number(raw);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) ||
        new Date(date).toISOString().slice(0, 10) !== date || !raw?.trim() || extra != null ||
        !Number.isFinite(temperature) || temperature < -90 || temperature > 60 || days.has(date))
      throw Error('Check the CSV for invalid or duplicate dates and temperatures.');
    days.add(date);
    const month = date.slice(0, 7) + '-01';
    const total = months.get(month) ?? { days: 0, hdd: 0 };
    total.days++;
    total.hdd += Math.max(0, 15.5 - temperature);
    months.set(month, total);
  }
  const complete = [...months].filter(([month, total]) => total.days === daysIn(month));
  if (!complete.length) throw Error('The CSV needs at least one complete month of daily temperatures.');
  return Object.fromEntries(complete.map(([month, total]) => [month, total.hdd]));
}

export function heatingIntensity(gas, month, hdd, other) {
  if (!Number.isFinite(gas) || !Number.isFinite(hdd) || hdd <= 0 ||
      !Number.isFinite(other) || other < 0) return null;
  const heating = gas - daysIn(month) * other;
  return heating >= 0 ? heating / hdd : null;
}

export function renderWeather(root, history, end, key) {
  const gas = new Map();
  for (const [month, statement] of history) {
    const line = statement.lines.find(l => l.category === 'gas' && !l.coverage);
    if (line && month <= end && month.slice(5) === end.slice(5)) gas.set(month, line.quantity);
  }
  if (!gas.size) return;
  const prior = shift(end, -12);
  const cache = JSON.parse(localStorage.getItem(key) || '{}');
  root.innerHTML = `<section class="card history">
    <div class="row"><h2>Weather-adjusted gas use</h2><button type="button" class="link" id="uk-weather">Use UK data</button></div>
    <p>Each heating degree day (HDD) measures one degree below 15.5°C for one day.
    Compare gas per HDD to allow for colder winters.</p>
    <div id="heating"></div>
    <div class="fields">
      <label>Gas for cooking and hot water (kWh/day)<input id="other-gas" type="number" min="0" step="any" required></label>
      <label>Use local temperatures (CSV)<input type="file" id="temperatures" accept=".csv,text/csv"></label>
    </div>
    <small>We subtract the daily estimate before dividing by HDD. Zero includes all gas. Low HDD totals can distort
    results. A dash means missing data, no heating demand or an estimate above total gas use.</small>
    <details><summary>Weather sources and local files</summary>
    <p>UK averages from <a href="https://www.gov.uk/government/statistics/energy-trends-section-7-weather" target="_blank" rel="noreferrer">DESNZ Energy Trends 7.1b</a>
    cover January 2002 to November 2026. Local weather may differ.</p>
    <p>For local data, use a CSV headed <code>date,mean_c</code> with one daily mean in °C per row, for example
    <code>2025-01-01,4.2</code>. Include both years. Only complete months are used.
    Each file replaces the previous local series. Only monthly totals and your estimate are saved in this browser.</p></details>
    <small role="status"></small></section>`;
  const other = root.querySelector('#other-gas');
  const heating = root.querySelector('#heating');
  const status = root.querySelector('[role=status]');
  const clear = root.querySelector('#uk-weather');
  const file = root.querySelector('#temperatures');
  other.value = cache.other ?? 0;
  function draw() {
    clear.hidden = !cache.local;
    const hdd = m => cache.local ? cache.local[m] : ukHdd(m);
    const value = m => heatingIntensity(gas.get(m), m, hdd(m), other.valueAsNumber);
    const now = value(end), before = value(prior);
    const change = now != null && before != null
      ? `Gas per HDD · ${differenceLabel(now, before, 'kWh/HDD', num)} vs ${dateLabel(prior)}`
      : `Comparison needs complete gas data and positive HDD for ${dateLabel(end)} and ${dateLabel(prior)}.`;
    heating.innerHTML = `<p><b>${cache.local ? 'Local temperatures' : 'UK average weather'}</b> · ${change}</p>
      <div class="scroll"><table><thead><tr><th>Month</th><th>Gas (kWh)</th><th>HDD</th><th>kWh/HDD</th></tr></thead>
      <tbody>${[...gas.keys()].reverse().map(m => `<tr><td>${dateLabel(m)}</td><td>${num(gas.get(m))}</td>
        <td>${hdd(m) == null ? 'Missing' : num(hdd(m), 2)}</td>
        <td>${value(m) == null ? '—' : num(value(m), 2)}</td></tr>`).join('')}</tbody></table></div>`;
  }
  function save() {
    draw();
    try {
      localStorage.setItem(key, JSON.stringify(cache));
    } catch {
      status.textContent = 'Could not save weather settings in this browser.';
    }
  }
  clear.onclick = () => {
    delete cache.local;
    status.textContent = '';
    save();
  };
  other.oninput = () => {
    if (!other.validity.valid) return draw();
    cache.other = other.valueAsNumber;
    save();
  };
  file.onchange = async () => {
    const input = file.files[0];
    if (!input) return;
    try {
      if (input.size > 2000000) throw Error('Choose a CSV under 2 MB.');
      const local = localHdd(await input.text());
      if (!root.isConnected) return;
      cache.local = local;
      status.textContent = `Loaded ${Object.keys(local).length} complete months. Incomplete months are excluded.`;
      save();
    } catch (err) {
      status.textContent = err.message;
    } finally {
      file.value = '';
    }
  };
  draw();
}
