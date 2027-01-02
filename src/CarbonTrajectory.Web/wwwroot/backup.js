import { units, validateBackup } from './backup-format.js';
import { dateLabel } from './dashboard.js';

// Take only the three household stores. Octopus details and browser keys live
// separately in IndexedDB and never enter the backup code.
export function readStores(storage, key) {
  return { book: storage.getItem(key), measurements: storage.getItem(key + '.evidence'),
    weather: storage.getItem(key + '.weather') };
}

function unpack(stores) {
  return {
    book: JSON.parse(stores.book ?? '{"entries":[],"plans":[]}'),
    measurements: JSON.parse(stores.measurements ?? '[]'),
    weather: JSON.parse(stores.weather ?? '{}'),
  };
}

export function exportFile(stores, household) {
  return JSON.stringify(validateBackup({
    format: 'Carbon Trajectory', version: 1, household, exportedAt: new Date().toISOString(),
    units, ...unpack(stores),
  }, household));
}

export function parseFile(contents, household) {
  let file;
  try {
    file = JSON.parse(contents);
  } catch {
    throw Error('Could not read this JSON file. Choose a complete backup.');
  }
  validateBackup(file, household);
  file.book.entries.sort((a, b) => a.month.localeCompare(b.month));
  return file;
}

export function monthChanges(current, incoming) {
  const old = new Map(current.map(row => [row.month, row]));
  const added = [], changed = [];
  for (const row of incoming) {
    if (!old.has(row.month)) added.push(row.month);
    else if (JSON.stringify(row) !== JSON.stringify(old.get(row.month))) changed.push(row.month);
    old.delete(row.month);
  }
  return { added, changed, removed: [...old.keys()] };
}

export function replaceStores(storage, key, before, file) {
  const keys = { book: key, measurements: key + '.evidence', weather: key + '.weather' };
  const changes = Object.entries(keys).map(([name, path]) => ({
    path, old: before[name], next: JSON.stringify(file[name]),
  }));
  if (changes.some(c => storage.getItem(c.path) !== c.old))
    throw Error('This household changed since the preview. Select the file again to check the changes.');

  // Free space first. Undo successful writes in reverse order if a later
  // store hits the browser quota. Preserve absent keys as well as their values.
  const growth = c => c.next.length - (c.old?.length ?? 0);
  const written = [];
  try {
    for (const c of changes.sort((a, b) => growth(a) - growth(b))) {
      storage.setItem(c.path, c.next);
      written.push(c);
    }
  } catch {
    for (const c of written.reverse()) {
      if (c.old == null) storage.removeItem(c.path);
      else storage.setItem(c.path, c.old);
    }
    throw Error('Could not save the backup. Check browser storage space and permissions.');
  }
}

function preview(before, file, label) {
  const current = unpack(before);
  const { added, changed, removed } = monthChanges(current.book.entries, file.book.entries);
  const summary = (title, dates) => !dates.length ? '' :
    `<details><summary>${title} (${dates.length})</summary><p>${dates.map(m => dateLabel(m)).join(', ')}</p></details>`;
  const count = (items, label) => items.length + ' ' + label + (items.length === 1 ? '' : 's');
  const counts = data => [count(data.book.entries, 'month'), count(data.book.plans, 'plan'),
    count(data.measurements, 'measurement')].join(' · ');
  return `<h3>Restore to ${label}</h3>
    <p><b>Current</b> · ${counts(current)}<br><b>Backup</b> · ${counts(file)}<br>
    Exported ${new Date(file.exportedAt).toLocaleString('en-GB')}</p>
    ${summary('Months added', added)}${summary('Months overwritten', changed)}${summary('Months removed', removed)}
    ${!added.length && !changed.length && !removed.length ? '<p>Monthly records match.</p>' : ''}
    <p>Restoring replaces this household’s entire ledger, plans, action history, measurements and weather settings.
    Any data absent from the file will be lost. Download a backup first to keep your current records.</p>
    <label class="check"><input type="checkbox" required>I want to replace ${label} with this backup.</label>
    <div class="row actions"><button type="button" data-do="close">Cancel</button>
    <button class="primary" type="submit" disabled>Restore backup</button></div>`;
}

export function openBackup(dialog, modal, key, demo, calculate, activate) {
  const household = demo ? 'demo' : 'home';
  const label = demo ? 'Demo household' : 'My household';
  modal('Back up or restore', `
    <p><b>${label}</b> · One household per file. This unencrypted JSON includes readings, plans,
    personal notes and preferences. Keep it private. Octopus sign-in details stay in this browser.</p>
    <button type="button" id="download-backup" class="primary">Download backup</button>
    <form id="restore">
      <label>Preview a backup<input type="file" accept=".json,application/json" required></label>
      <small>Choose a trusted file for ${label}. Only monthly entries go to the calculation service when you confirm.</small>
      <div id="backup-preview" aria-live="polite"></div>
    </form>`);
  const form = dialog.querySelector('#restore');
  const input = form.querySelector('[type=file]');
  const output = form.querySelector('#backup-preview');
  const alert = dialog.querySelector('[role=alert]');
  dialog.querySelector('#download-backup').onclick = () => {
    try {
      const contents = exportFile(readStores(localStorage, key), household);
      const url = URL.createObjectURL(new Blob([contents], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'carbon-trajectory-' + household + '-' + new Date().toISOString().slice(0, 10) + '.json';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      alert.textContent = error.message;
    }
  };
  let pending;
  const active = () => dialog.open && form.isConnected;
  input.onchange = async () => {
    pending = null;
    output.replaceChildren();
    alert.textContent = '';
    const selected = input.files[0];
    if (!selected) return;
    try {
      if (selected.size > 20000000) throw Error('Choose a backup under 20 MB.');
      const file = parseFile(await selected.text(), household);
      if (!active() || selected !== input.files[0]) return;
      const before = readStores(localStorage, key);
      output.innerHTML = preview(before, file, label);
      const confirm = output.querySelector('input');
      const button = output.querySelector('[type=submit]');
      confirm.onchange = () => { button.disabled = !confirm.checked; };
      pending = { before, file };
    } catch (error) {
      if (selected === input.files[0]) {
        alert.textContent = error.message;
        input.value = '';
      }
    }
  };
  form.onsubmit = async event => {
    event.preventDefault();
    event.stopPropagation();
    if (!pending || !form.checkValidity() || form.inert) return;
    form.inert = true;
    const { before, file } = pending;
    try {
      const { statements } = await calculate(file.book.entries);
      if (!active()) return;
      if (!Array.isArray(statements) || statements.length !== file.book.entries.length ||
          statements.some((s, i) => s.usage.month !== file.book.entries[i].month))
        throw Error('The ledger could not verify all months. No records were replaced.');
      replaceStores(localStorage, key, before, file);
      activate(file.book, statements);
    } catch (error) {
      alert.textContent = error.message;
      pending = null;
      output.replaceChildren();
      input.value = '';
    } finally {
      form.inert = false;
    }
  };
}
