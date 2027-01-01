// Only compare a category when every month in both periods has complete coverage.
export function comparePeriods(current, previous) {
  if (!current.length || current.length !== previous.length) return [];
  const lines = (period, category) => period.map(s => s?.lines.find(l => l.category === category));
  const sum = (items, key) => items.some(item => item[key] == null) ? null :
    items.reduce((total, item) => total + item[key], 0);
  const result = [];
  for (const { category, unit } of current[0]?.lines ?? []) {
    const now = lines(current, category);
    const before = lines(previous, category);
    const all = [...now, ...before];
    if (all.some(line => !line || line.coverage)) continue;
    const sameUnit = all.every(line => line.unit === unit);
    const summarize = period => ({
      kg: sum(period, 'kg'), cost: sum(period, 'cost'),
      quantity: sameUnit ? sum(period, 'quantity') : null,
    });
    const row = { category, unit, now: summarize(now), before: summarize(before) };
    if (category === 'driving') {
      row.now.miles = sum(current.map(s => s.usage), 'miles');
      row.before.miles = sum(previous.map(s => s.usage), 'miles');
    }
    result.push(row);
  }
  return result;
}

export function differenceLabel(value, previous, unit, format) {
  const delta = value - previous;
  if (delta === 0) return 'No change';
  const amount = previous === 0 ? format(Math.abs(delta)) + ' ' + unit :
    format(Math.abs(delta / previous) * 100) + '%';
  return (delta > 0 ? '+' : '−') + amount;
}
