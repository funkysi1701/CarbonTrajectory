const paths = {
  backup: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  actions: 'M4 12l5 5L20 6M20 12v8H4V4h10',
  overview: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  ledger: 'M6 3h14v18H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3ZM3 18a3 3 0 0 1 3-3h14M8 7h7M8 11h4',
  scenarios: 'M4 5v10a4 4 0 1 0 8 0V9a4 4 0 0 1 8 0v10M1 8l3-3 3 3m10 8 3 3 3-3',
  home: 'M3 10 12 3l9 7v10a1 1 0 0 1-1 1h-5v-8H9v8H4a1 1 0 0 1-1-1z',
  down: 'm6 9 6 6 6-6',
  left: 'm15 6-6 6 6 6',
  right: 'm9 6 6 6-6 6',
  calendar: 'M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM7 3v4m10-4v4M3 11h18',
  add: 'M12 5v14M5 12h14',
  close: 'M5 5l14 14M5 19 19 5',
  electricity: 'M14 2 3 14h8l-1 8 11-12h-8z',
  gas: 'M12 2c1 7-8 8-8 13a8 8 0 0 0 16 0c0-5-3-9-8-13Zm0 20c-5-2-2-6 1-9 0 3 6 6-1 9z',
  driving:
    'M3 11l2-5a2 2 0 0 1 2-1h10a2 2 0 0 1 2 1l2 5m-18 0h18l1 2v5H2v-5zm0 7v2h2v-2m14 0v2h2v-2M6 14h1m10 0h1',
  edit: 'm15 5 4 4M3 21l5-1L21 7q1-1-1-3t-3-1L4 16z',
  info: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM12 11v5m0-9v.3',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  fall: 'M5 5 19 19M8 19h11V8',
  rise: 'M5 19 19 5M8 5h11v11',
  check: 'M4 12l5 5L20 6',
  trash: 'M3 6h18m-16 0 1 15h12l1-15M9 6V3h6v3m-5 4v7m4-7v7',
  trend: 'M3 4v16h18M6 8l5 5 3-3 7 7m-5 0h5v-5',
};
export function icon(name, size = 18) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
}
