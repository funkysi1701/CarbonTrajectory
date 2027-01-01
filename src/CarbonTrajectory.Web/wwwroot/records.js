const choices = {
  electricity: ['Manual', 'Bill', 'Meter'],
  gas: ['Manual', 'Bill', 'Meter'],
  petrol: ['Manual', 'Fuel log', 'Receipts'],
  miles: ['Manual', 'Odometer', 'Trip log'],
};
const importFlag = { electricity: 'octopusElectricity', gas: 'octopusGas' };

// Legacy statements only recorded a shared estimate flag and a few source-specific fields.
export function originFor(entry, key) {
  const saved = entry[key + 'Origin'];
  const converted = key === 'gas' && entry.gasCalorificValue != null;
  const receipts = key === 'petrol' && entry.purchasedFuel;
  const imported = entry[importFlag[key]] || converted;
  const source = receipts ? 'Receipts' : imported ? 'Octopus' :
    saved?.source ?? (entry[key] == null ? 'Manual' : 'Unknown');
  const allowed = [...choices[key], 'Octopus', 'Demo', 'Unknown'];
  return {
    source: allowed.includes(source) ? source : 'Unknown',
    estimated: !!(receipts || converted || (saved?.estimated ?? (entry[key] != null && entry.estimated))),
  };
}

export function readingKey(line) {
  if (line.category !== 'driving') return line.category;
  return line.unit === 'miles' ? 'miles' : 'petrol';
}

export function sourceLabel(entry, key) {
  const { source, estimated } = originFor(entry, key);
  return (source === 'Unknown' ? 'Source unknown' : source) + ' · ' + (estimated ? 'Estimated' : 'Measured');
}

const factorDescriptions = {
  electricity: ['Scope 2 · UK grid electricity generation', 'kWh'],
  gas: ['Scope 1 · Natural gas combustion', 'gross kWh'],
  petrol: ['Scope 1 · Petrol combustion, average biofuel blend', 'litre'],
  miles: ['Scope 1 · Average petrol car', 'vehicle mile'],
};

// Use the statement's own edition, including for saved plans. Older snapshots may lack row metadata.
export function factorDetails(statement, line) {
  const { factors, fallback } = statement;
  if (!factors || !line) return '';
  const key = readingKey(line);
  const [scope, unit] = factorDescriptions[key];
  const row = factors.rows?.[key];
  const edition = `UK government · ${factors.year} v${factors.version}`;
  return `<small>${scope} · ${line.factorValue ?? line.factor} kg CO₂e/${unit}<br>
    <a class="link" href="${factors.source}" target="_blank" rel="noopener">${edition} ↗</a>${fallback ? ' (fallback)' : ''}
    ${row ? ` · ${factors.worksheet}, row ${row}` : ''}</small>`;
}

export function sourceControls(entry, key, label) {
  const { source, estimated } = originFor(entry, key);
  const options = [...new Set([...choices[key], source])];
  return `<label>${label} source<select name="${key}Source">${options.map(value =>
    `<option value="${value}" ${value === source ? 'selected' : ''}>${value}</option>`).join('')}</select></label>
    <label class="check"><input type="checkbox" name="${key}Estimated" ${estimated ? 'checked' : ''}>Estimated ${label.toLowerCase()}</label>`;
}

export function setupSources(form, previous) {
  const fields = form.elements;
  for (const key of Object.keys(choices)) {
    const input = fields[key];
    const source = fields[key + 'Source'];
    const estimated = fields[key + 'Estimated'];
    const original = originFor(previous, key);
    function update() {
      const unchanged = input.valueAsNumber === previous[key];
      const special = !choices[key].includes(original.source);
      if (special) {
        // An edited quantity is a manual reading, even if the original came from a meter import.
        const option = source.querySelector(`option[value="${original.source}"]`);
        option.disabled = !unchanged;
        if (!unchanged && source.value === original.source) source.value = 'Manual';
      }
      const forced = source.value === 'Receipts' || source.value === 'Octopus';
      if (forced) estimated.checked = source.value === 'Receipts' || original.estimated;
      else if (estimated.disabled) estimated.checked = false;
      estimated.disabled = forced;
    }
    input.oninput = () => {
      if (input.valueAsNumber === previous[key]) {
        source.value = original.source;
        estimated.disabled = false;
        estimated.checked = original.estimated;
      }
      update();
    };
    source.onchange = update;
    update();
  }
}

export function readEntry(fields, previous = {}) {
  const entry = { month: fields.get('month') + '-01' };
  for (const key of [...Object.keys(choices), 'electricityPrice', 'gasPrice', 'petrolPrice']) {
    const value = fields.get(key);
    if (value != null && value !== '') entry[key] = Number(value);
  }
  for (const key of Object.keys(choices)) {
    if (entry[key] == null) continue;
    const original = originFor(previous, key);
    const unchanged = entry[key] === previous[key];
    let source = fields.get(key + 'Source');
    if (!choices[key].includes(source) && !(unchanged && source === original.source)) source = 'Manual';
    const estimated = source === 'Receipts' || fields.has(key + 'Estimated');
    entry[key + 'Origin'] = source === 'Octopus' ? original : { source, estimated };
    if (importFlag[key] && unchanged && source === original.source) {
      if (source === 'Octopus') entry[importFlag[key]] = true;
      if (previous[key + 'Coverage']) entry[key + 'Coverage'] = previous[key + 'Coverage'];
      if (key === 'gas' && previous.gasCalorificValue != null)
        entry.gasCalorificValue = previous.gasCalorificValue;
    }
  }
  if (entry.petrol != null) entry.purchasedFuel = entry.petrolOrigin.source === 'Receipts';
  if (entry.petrol != null || entry.miles != null) entry.vehicle = { type: 'Car', fuel: 'Petrol' };
  return entry;
}

export function setImportedReading(entry, fuel, result, cv) {
  entry[fuel] = result.kwh;
  entry[importFlag[fuel]] = true;
  if (fuel === 'gas') entry.gasCalorificValue = cv;
  entry[fuel + 'Origin'] = { source: 'Octopus', estimated: fuel === 'gas' && cv != null };
  entry[fuel + 'Coverage'] = result.status === 'complete' ? undefined :
    { covered: result.covered, expected: result.expected };
}
