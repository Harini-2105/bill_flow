// js/utils.js — Shared utilities

// ── FORMAT ───────────────────────────────────
function fmt(n, currency = 'INR') {
  try {
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency, minimumFractionDigits: 2 }).format(n || 0);
  } catch {
    return `${currency} ${(n || 0).toFixed(2)}`;
  }
}

function fmtDate(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  } catch { return iso; }
}

function today() { return new Date().toISOString().slice(0, 10); }
function addDays(d, n) {
  const dt = new Date(d); dt.setDate(dt.getDate() + n);
  return dt.toISOString().slice(0, 10);
}

function esc(s) {
  return (s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

// ── INDIAN STATES ────────────────────────────
const INDIAN_STATES = ['Andhra Pradesh','Arunachal Pradesh','Assam','Bihar','Chhattisgarh','Goa','Gujarat','Haryana','Himachal Pradesh','Jharkhand','Karnataka','Kerala','Madhya Pradesh','Maharashtra','Manipur','Meghalaya','Mizoram','Nagaland','Odisha','Punjab','Rajasthan','Sikkim','Tamil Nadu','Telangana','Tripura','Uttar Pradesh','Uttarakhand','West Bengal','Andaman and Nicobar Islands','Chandigarh','Dadra and Nagar Haveli and Daman and Diu','Delhi','Jammu and Kashmir','Ladakh','Lakshadweep','Puducherry'];
const CURRENCIES = ['INR','USD','EUR','GBP','AED','SGD','AUD','CAD'];
const CURRENCIES_HTML = CURRENCIES.map(c => `<option value="${c}">${c}</option>`).join('');
const STATES_HTML = INDIAN_STATES.map(s => `<option value="${esc(s)}">${esc(s)}</option>`).join('');

// ── EXPENSE CATEGORIES ────────────────────────
const EXP_CATS = {
  travel: 'Travel', food: 'Food & Beverage', office_supplies: 'Office Supplies',
  utilities: 'Utilities', software: 'Software & Subscriptions', marketing: 'Marketing',
  payroll: 'Payroll', rent: 'Rent', equipment: 'Equipment', professional_services: 'Professional Services',
  insurance: 'Insurance', taxes: 'Taxes & Fees', maintenance: 'Maintenance', other: 'Other',
};
const EXP_CATS_HTML = Object.entries(EXP_CATS).map(([k,v]) => `<option value="${k}">${v}</option>`).join('');
const CAT_BADGE = { travel:'badge-sent', food:'', software:'badge-overdue', payroll:'badge-paid', rent:'badge-sent', taxes:'badge-overdue', other:'badge-draft' };

// ── GST RATES ─────────────────────────────────
const GST_RATES = [0, 5, 12, 18, 28];
const GST_HTML = GST_RATES.map(r => `<option value="${r}">${r}% ${r === 0 ? '(Exempt)' : ''}</option>`).join('');

// ── BADGE HELPERS ─────────────────────────────
function statusBadge(status) {
  const map = { draft:'badge-draft', sent:'badge-sent', paid:'badge-paid', overdue:'badge-overdue', cancelled:'badge-cancelled' };
  return `<span class="badge ${map[status] || 'badge-draft'}">${status}</span>`;
}
function roleBadge(role) {
  const labels = { owner: 'Owner', admin: 'Admin', staff: 'Staff', member: 'Member' };
  const label = labels[role] || role;
  return `<span class="badge badge-${role}">${label}</span>`;
}

// ── ICONS (inline SVG) ────────────────────────
const ICONS = {
  plus:     `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>`,
  edit:     `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>`,
  trash:    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>`,
  eye:      `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>`,
  send:     `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>`,
  payment:  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="1" y="4" width="22" height="16" rx="2"/><line x1="1" y1="10" x2="23" y2="10"/></svg>`,
  print:    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>`,
  search:   `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>`,
  download: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>`,
  check:    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>`,
  info:     `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>`,
  scan:     `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/><line x1="3" y1="12" x2="21" y2="12"/></svg>`,
};

// ── TOAST ─────────────────────────────────────
function toast(msg, type = 'success') {
  const t = document.createElement('div');
  t.className = `toast ${type}`;
  t.innerHTML = `${type === 'success' ? ICONS.check : ICONS.info}<span>${esc(msg)}</span>`;
  const c = document.getElementById('toast-container');
  c.appendChild(t);
  setTimeout(() => {
    t.style.animation = 'fadeOut .3s ease forwards';
    setTimeout(() => t.remove(), 300);
  }, 3000);
}

// ── CONFIRM ───────────────────────────────────
function confirmDel(msg, cb) { if (confirm(msg || 'Delete this item? This cannot be undone.')) cb(); }

// ── SELECT HELPERS ────────────────────────────
function selectOpts(arr, valKey, labelKey, selected = '') {
  return arr.map(x => `<option value="${esc(String(x[valKey]))}"${String(x[valKey]) === String(selected) ? ' selected' : ''}>${esc(x[labelKey])}</option>`).join('');
}

// ── NUMBER HELPERS ────────────────────────────
const safeNum = v => isNaN(parseFloat(v)) ? 0 : parseFloat(v);

// ── CALC LINE ITEM ────────────────────────────
function calcLine(qty, price, taxRate) {
  const base = safeNum(qty) * safeNum(price);
  const tax  = base * safeNum(taxRate) / 100;
  return { base, tax, total: base + tax };
}
