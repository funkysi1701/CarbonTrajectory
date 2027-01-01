import { num, money } from './dashboard.js';

export const safe = text => String(text ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('"', '&quot;');
export const addDays = (date, days) => new Date(Date.parse(date) + days * 86400000).toISOString().slice(0, 10);
export const pretty = date => new Date(date).toLocaleDateString('en-GB', { dateStyle: 'medium', timeZone: 'UTC' });
const cost = n => n == null ? 'Unknown' : money(n);
function describe(action) {
  const { category, inputs, evidence } = action;
  if (category === 'electricity') {
    const o = inputs.observation;
    return `${safe(o.device)} · ${o.start.replace('T',' ')} to ${o.end.replace('T',' ')} UK · ${o.source} ·
      ${o.coverage.covered}/${o.coverage.expected} readings. Assume ${inputs.count} comparable days at
      ${num(o.kwh, 6)} kWh, falling to ${inputs.remaining} kWh per window.`;
  }
  if (category === 'driving') return `${safe(inputs.trip || 'Return journey')} · Assume ${inputs.count} return trips of ${inputs.distance} miles.
    Fuel use follows ${num(evidence.petrol, 3)} litres over ${num(evidence.miles)} ${evidence.estimatedMiles ? 'estimated ' : ''}miles in the same car.
    ${evidence.purchased ? 'Fuel purchases may differ from consumption.' : ''}`;
  return `${num(evidence.hdd, 2)} ${evidence.source} HDD, excluding ${inputs.other} kWh/day for hot water and cooking.
    Assume ${num(evidence.intensity, 4)} falls to ${inputs.target} heating kWh/HDD.`;
}

export function prediction(action, option) {
  const { category, inputs, avoided, share } = action;
  const sensitivity = category === 'gas' ? 'With half that intensity improvement' :
    category === 'driving' ? 'With one fewer replacement trip' : 'With one fewer sleep window';
  const fraction = category === 'gas' ? .5 : (inputs.count - 1) / inputs.count;
  const physical = category === 'driving' ? `${option.change.quantity} miles · ${num(avoided, 4)} litres` : num(avoided, 5) + ' kWh';
  return `<div class="impact">
    <b>${num(option.reductionKg, 4)} kg CO₂e avoided</b><span>${physical}</span>
    <span>${num(share, 3)}% of tracked emissions</span><span>Net savings ${cost(option.netSavings)}</span>
  </div>
  <p>${describe(action)}</p><small>${sensitivity}, the estimate is ${num(option.reductionKg * fraction, 4)} kg CO₂e.</small>`;
}

export function ask(ctx, title, body, submit) {
  ctx.modal(title, `<form class="trial-form">${body}</form>`);
  const form = document.querySelector('.trial-form');
  const dialog = form.closest('dialog');
  form.onsubmit = event => {
    event.preventDefault();
    event.stopPropagation();
    try {
      submit(form.elements);
      dialog.close();
    } catch (err) {
      dialog.querySelector('[role=alert]').textContent = err.message;
    }
  };
  return form.elements;
}
