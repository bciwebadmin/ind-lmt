// Fault Codes / Service Due → Excel or CSV (Erin, Nov 20). Pure — tested in
// scripts/test-helpers.mjs; App.jsx only turns the result into a file.
// Rows are positional: `headers` and every row have the same length.
import { caseCustomerName, serviceContactFor, serviceContactExportTable, caseRaisedAt, CASE_TABS, caseTab, caseStatusLabel, caseKind, caseLevel, codeLevelLabel, winTier, sortCases, sortFaultCases } from './telematics.js';

const iso = (v) => (v ? String(v) : '');
// "2026-11-20 10:05" in Indianapolis time — readable in Excel and stable in tests.
export function exportDateTime(v) {
  if (!v) return '';
  const t = new Date(v);
  if (isNaN(t)) return String(v);
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Indiana/Indianapolis', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(t).reduce((o, x) => ({ ...o, [x.type]: x.value }), {});
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
}

function outcomeText(c) {
  const o = c.outcome || {};
  if (o.result === 'won') return 'Won';
  if (o.result === 'lost') return 'Lost';
  if (c.closure) return 'Closed';
  return '';
}
function reasonText(c) {
  const o = c.outcome || {};
  if (o.result === 'lost') return [o.reason, o.note].filter(Boolean).join(' — ');
  if (c.closure) return [c.closure.reason, c.closure.note].filter(Boolean).join(' — ');
  return '';
}
const lastCall = (c) => ((c.notes || []).filter(n => n && n.call).sort((a, b) => String(b.at).localeCompare(String(a.at)))[0]) || null;

// [header, (case, ctx) => value]. ctx = { codesById, userName, caseUrl }.
const COMMON_START = [
  ['Tab', (c) => (CASE_TABS.find(t => t.id === caseTab(c)) || {}).label || ''],
  ['Status', (c) => caseStatusLabel(c.status || 'new')],
  ['Customer', (c) => caseCustomerName(c)],
  ['Phone', (c) => (c.customer && c.customer.phone) || ''],
  ['Customer address', (c) => (c.customer && c.customer.address) || ''],
  ['Owner account', (c) => (c.customer && c.customer.ownerAccount) || ''],
  ['Owner contact', (c) => (c.customer && c.customer.ownerContact) || ''],
  ['Owner email', (c) => (c.customer && c.customer.ownerEmail) || ''],
  ['Service contact', (c, x) => (serviceContactFor(c, x.contacts) || {}).name || ''],
  ['Service contact phone', (c, x) => (serviceContactFor(c, x.contacts) || {}).phone || ''],
  ['Model', (c) => c.model || ''],
  ['Serial', (c) => c.serial || ''],
  ['Hours', (c) => (c.hours != null ? c.hours : '')],
  ['Branch', (c) => c.branch || '']
];
const FAULT_COLS = [
  ['Fault started', (c) => exportDateTime(c.fault && c.fault.startAt)],
  ['Code', (c) => (c.fault && c.fault.code) || ''],
  ['Level', (c, x) => codeLevelLabel(caseLevel(c, x.codesById) || 'critical')],
  ['Repeat', (c) => (c.repeatCritical ? `Sent ${c.repeatCritical.seen} times in ${c.repeatCritical.days} days (${codeLevelLabel(c.repeatCritical.level)} on the Code List)` : '')],
  ['Summary', (c) => (c.fault && c.fault.summary) || ''],
  ['Other active codes', (c) => ((c.fault && c.fault.otherCodes) || []).map(o => [o.code, o.summary].filter(Boolean).join(' ')).join('; ')]
];
const SERVICE_COLS = [
  ['Came due', (c) => exportDateTime(c.service && c.service.dueAt)],
  ['Interval (hrs)', (c) => (c.service && c.service.interval) || ''],
  ['Kit number', (c) => (c.service && c.service.kitNumber) || '']
];
const COMMON_END = [
  ['Times Bobcat sent it', (c) => Number(c.alertCount) || 1],
  ['Machine near', (c) => (c.location && c.location.city) || ''],
  ['Machine address', (c) => (c.location && c.location.address) || ''],
  ['Latitude', (c) => (c.location && c.location.lat != null ? c.location.lat : '')],
  ['Longitude', (c) => (c.location && c.location.lng != null ? c.location.lng : '')],
  ['Calls', (c) => ((c.notes || []).filter(n => n && n.call).length)],
  ['Last call', (c) => (lastCall(c) ? lastCall(c).call.result : '')],
  ['Last call at', (c) => (lastCall(c) ? exportDateTime(lastCall(c).at) : '')],
  ['Outcome', (c) => outcomeText(c)],
  ['Won to', (c) => { const o = c.outcome || {}; if (o.result !== 'won') return ''; const t = winTier(o.tier); return [t && t.label, o.destinationName].filter((v, i, a) => v && a.indexOf(v) === i).join(' → '); }],
  ['Sent at', (c) => (c.outcome && c.outcome.result === 'won' ? exportDateTime(c.outcome.sentAt) : '')],
  ['Sent by', (c, x) => (c.outcome && c.outcome.result === 'won' ? x.userName(c.outcome.sentBy) : '')],
  ['Lost / closed reason', (c) => reasonText(c)],
  ['Work order', (c) => (c.workOrder && c.workOrder.number) || ''],
  ['Work order opened', (c) => (c.workOrder ? iso(c.workOrder.openedOn) || exportDateTime(c.workOrder.confirmedAt) : '')],
  ['Reminders sent', (c) => Number(c.followUp && c.followUp.bumps) || 0],
  ['Escalated', (c) => (c.followUp && c.followUp.escalatedAt ? exportDateTime(c.followUp.escalatedAt) : '')],
  ['Created', (c) => exportDateTime(c.createdAt)],
  ['Came in by', (c) => (c.source === 'manual' ? 'Added by hand' : 'Bobcat email')],
  ['Link', (c, x) => (x.caseUrl ? x.caseUrl(c.id) : '')]
];

export function exportColumns(kind) {
  return [...COMMON_START, ...(kind === 'service' ? SERVICE_COLS : FAULT_COLS), ...COMMON_END];
}

// → { headers, rows } for one board's cases, in the board's order.
export function caseExportTable(cases = [], kind = 'fault', { codesById = {}, userName = () => '', caseUrl = null, contacts = {} } = {}) {
  const cols = exportColumns(kind);
  const mine = cases.filter(c => caseKind(c) === kind);
  const ordered = kind === 'service' ? sortCases(mine) : sortFaultCases(mine, codesById);
  const ctx = { codesById, userName, caseUrl, contacts };
  return { headers: cols.map(c => c[0]), rows: ordered.map(c => cols.map(([, f]) => { const v = f(c, ctx); return v == null ? '' : v; })) };
}

// The whole board as Excel sheets: "All", then one per tab (empty tabs skipped).
export function caseExportSheets(cases = [], kind = 'fault', opts = {}) {
  const mine = cases.filter(c => caseKind(c) === kind);
  const sheets = [{ name: 'All', ...caseExportTable(mine, kind, opts) }];
  for (const t of CASE_TABS) {
    const inTab = mine.filter(c => caseTab(c) === t.id);
    if (inTab.length) sheets.push({ name: t.label, ...caseExportTable(inTab, kind, opts) });
  }
  return sheets;
}

// ind-fault-codes-new-2026-11-20.xlsx / ind-service-due-all-2026-11-20.csv
export function exportFileName(kind, scope, ext, date = new Date()) {
  const board = kind === 'service' ? 'service-due' : 'fault-codes';
  const s = String(scope || 'all').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'all';
  const d = (date instanceof Date ? date : new Date(date)).toISOString().slice(0, 10);
  return `ind-${board}-${s}-${d}.${ext === 'csv' ? 'csv' : 'xlsx'}`;
}

/* ===================== Export builder (Exports tab, Dec 11) =====================
   One place to build any export: pick what (cases, service contacts, the Code
   List), filter it, pick the columns, choose Excel or CSV. Pure — the page in
   App.jsx only collects the choices and saves the file. */

export const REPORT_DATASETS = [
  { id: 'cases',    label: 'Cases',            hint: 'Fault Codes and Service Due, with every detail' },
  { id: 'contacts', label: 'Service contacts', hint: 'One row per machine with a saved service contact' },
  { id: 'codes',    label: 'Code List',        hint: 'Every fault code, its level and how often it is seen' }
];

// Every case column once: the board's columns plus "Board", grouped for the picker.
const GROUP_OF = {
  Tab: 'Case', Status: 'Case', 'Times Bobcat sent it': 'Case', Created: 'Case', 'Came in by': 'Case', Link: 'Case',
  Customer: 'Customer', Phone: 'Customer', 'Customer address': 'Customer', 'Owner account': 'Customer', 'Owner contact': 'Customer',
  'Owner email': 'Customer', 'Service contact': 'Customer', 'Service contact phone': 'Customer',
  Model: 'Machine', Serial: 'Machine', Hours: 'Machine', Branch: 'Machine', 'Machine near': 'Machine', 'Machine address': 'Machine', Latitude: 'Machine', Longitude: 'Machine',
  'Fault started': 'Fault code', Code: 'Fault code', Level: 'Fault code', Repeat: 'Fault code', Summary: 'Fault code', 'Other active codes': 'Fault code',
  'Came due': 'Service due', 'Interval (hrs)': 'Service due', 'Kit number': 'Service due',
  Calls: 'Calls & follow-up', 'Last call': 'Calls & follow-up', 'Last call at': 'Calls & follow-up', 'Reminders sent': 'Calls & follow-up', Escalated: 'Calls & follow-up',
  Outcome: 'Outcome', 'Won to': 'Outcome', 'Sent at': 'Outcome', 'Sent by': 'Outcome', 'Lost / closed reason': 'Outcome', 'Work order': 'Outcome', 'Work order opened': 'Outcome'
};
export const REPORT_GROUPS = ['Case', 'Customer', 'Machine', 'Fault code', 'Service due', 'Calls & follow-up', 'Outcome'];
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export const REPORT_COLUMNS = [
  { id: 'board', label: 'Board', group: 'Case', get: (c) => (caseKind(c) === 'service' ? 'Service Due' : 'Fault Codes') },
  ...[...COMMON_START, ...FAULT_COLS, ...SERVICE_COLS, ...COMMON_END].map(([label, get]) => ({ id: slug(label), label, group: GROUP_OF[label] || 'Case', get }))
];
export const REPORT_PRESETS = [
  { id: 'all', label: 'Everything', columns: REPORT_COLUMNS.map(c => c.id) },
  { id: 'calls', label: 'Call list', columns: ['board', 'status', 'customer', 'phone', 'service-contact', 'service-contact-phone', 'owner-contact', 'owner-email', 'model', 'serial', 'branch', 'code', 'summary', 'interval-hrs', 'calls', 'last-call'] },
  { id: 'outcomes', label: 'Outcomes', columns: ['board', 'customer', 'model', 'serial', 'branch', 'status', 'outcome', 'won-to', 'sent-at', 'sent-by', 'lost-closed-reason', 'work-order', 'work-order-opened', 'created'] },
  { id: 'machines', label: 'Machines', columns: ['serial', 'model', 'hours', 'branch', 'customer', 'service-contact', 'service-contact-phone', 'machine-near', 'machine-address'] }
];

export const REPORT_DATE_FIELDS = [
  { id: 'raised',    label: 'Fault started / came due', get: (c) => caseRaisedAt(c) },
  { id: 'created',   label: 'Came into the LMT',        get: (c) => c.createdAt },
  { id: 'sent',      label: 'Sent on (won)',            get: (c) => c.outcome && c.outcome.result === 'won' ? c.outcome.sentAt : '' },
  { id: 'completed', label: 'Completed',                get: (c) => c.completedAt },
  { id: 'closed',    label: 'Lost / closed',            get: (c) => (c.status === 'lost' ? c.outcome && c.outcome.at : c.status === 'closed' ? c.closure && c.closure.at : '') }
];
// Indy calendar day of a timestamp ("" if none).
const dayOf = (v) => exportDateTime(v).slice(0, 10);
const indyToday = (now) => exportDateTime(now).slice(0, 10);
const addDays = (ymd, n) => { const d = new Date(`${ymd}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
// Quick ranges → { from, to } (YYYY-MM-DD, inclusive).
export function reportRange(id, now = new Date()) {
  const today = indyToday(now);
  const [y, m] = today.split('-').map(Number);
  const pad = (n) => String(n).padStart(2, '0');
  switch (id) {
    case 'today': return { from: today, to: today };
    case '7d': return { from: addDays(today, -6), to: today };
    case '30d': return { from: addDays(today, -29), to: today };
    case 'month': return { from: `${y}-${pad(m)}-01`, to: today };
    case 'last-month': { const ly = m === 1 ? y - 1 : y, lm = m === 1 ? 12 : m - 1; return { from: `${ly}-${pad(lm)}-01`, to: addDays(`${y}-${pad(m)}-01`, -1) }; }
    case 'year': return { from: `${y}-01-01`, to: today };
    default: return { from: '', to: '' };
  }
}

export const DEFAULT_REPORT_FILTERS = { kinds: ['fault', 'service'], statuses: [], levels: [], branches: [], dateField: 'raised', from: '', to: '', destination: '', contact: 'any', q: '' };

// Cases that pass every filter. Empty list = no restriction.
export function filterReportCases(cases = [], f = {}, { codesById = {}, contacts = {} } = {}) {
  const F = { ...DEFAULT_REPORT_FILTERS, ...f };
  const field = REPORT_DATE_FIELDS.find(d => d.id === F.dateField) || REPORT_DATE_FIELDS[0];
  const words = String(F.q || '').toLowerCase().split(/\s+/).filter(Boolean);
  return (cases || []).filter(c => {
    if (!c) return false;
    const kind = caseKind(c);
    if (F.kinds.length && !F.kinds.includes(kind)) return false;
    if (F.statuses.length && !F.statuses.includes(c.status || 'new')) return false;
    if (F.levels.length && kind === 'fault' && !F.levels.includes(caseLevel(c, codesById) || 'critical')) return false;
    if (F.branches.length && !F.branches.includes(c.branch || '')) return false;
    if (F.destination && !(c.outcome && c.outcome.result === 'won' && c.outcome.destinationName === F.destination)) return false;
    const contact = serviceContactFor(c, contacts);
    if (F.contact === 'yes' && !contact) return false;
    if (F.contact === 'no' && contact) return false;
    if (F.from || F.to) {
      const d = dayOf(field.get(c));
      if (!d) return false;
      if (F.from && d < F.from) return false;
      if (F.to && d > F.to) return false;
    }
    if (words.length) {
      const hay = [c.serial, c.model, caseCustomerName(c), c.customer && c.customer.phone, c.branch, c.fault && c.fault.code, c.fault && c.fault.summary,
        contact && contact.name, contact && contact.phone, c.location && c.location.city].join(' ').toLowerCase();
      if (!words.every(w => hay.includes(w))) return false;
    }
    return true;
  });
}

const SPLITS = {
  board: (c) => (caseKind(c) === 'service' ? 'Service Due' : 'Fault Codes'),
  status: (c) => caseStatusLabel(c.status || 'new'),
  branch: (c) => c.branch || 'No branch'
};
export const REPORT_SPLITS = [
  { id: 'none', label: 'One sheet' }, { id: 'board', label: 'A sheet per board' },
  { id: 'status', label: 'A sheet per status' }, { id: 'branch', label: 'A sheet per branch' }
];

function codeListTable(codes = []) {
  const headers = ['Code', 'Summary', 'Level', 'Times seen', 'Last seen', 'Reviewed'];
  const rows = (codes || []).filter(Boolean).slice().sort((a, b) => String(a.code || a.id).localeCompare(String(b.code || b.id)))
    .map(d => [d.code || d.id || '', d.summary || '', codeLevelLabel(d.level || 'critical'), Number(d.seenCount) || 0, d.lastSeen ? dayOf(d.lastSeen) : '', d.reviewed === false ? 'No' : 'Yes']);
  return { headers, rows };
}

// The whole export → { sheets: [{ name, headers, rows }], count }.
// opts: { dataset, cases, filters, columns (ids, in picker order), split,
//         codesById, contacts, contactList, codes, userName, caseUrl }
export function buildReport(opts = {}) {
  const { dataset = 'cases', cases = [], filters = {}, columns = [], split = 'none', codesById = {}, contacts = {}, contactList = [], codes = [],
    userName = () => '', caseUrl = null } = opts;
  if (dataset === 'contacts') {
    const t = serviceContactExportTable(contactList, cases, userName);
    return { sheets: [{ name: 'Service contacts', ...t }], count: t.rows.length };
  }
  if (dataset === 'codes') {
    const t = codeListTable(codes);
    return { sheets: [{ name: 'Code List', ...t }], count: t.rows.length };
  }
  const F = { ...DEFAULT_REPORT_FILTERS, ...filters };
  const field = REPORT_DATE_FIELDS.find(d => d.id === F.dateField) || REPORT_DATE_FIELDS[0];
  const picked = REPORT_COLUMNS.filter(c => columns.includes(c.id));
  const cols = picked.length ? picked : REPORT_COLUMNS;
  const list = filterReportCases(cases, F, { codesById, contacts })
    .sort((a, b) => String(field.get(b) || '').localeCompare(String(field.get(a) || '')));
  const ctx = { codesById, userName, caseUrl, contacts };
  const table = (rows) => ({ headers: cols.map(c => c.label), rows: rows.map(c => cols.map(col => { const v = col.get(c, ctx); return v == null ? '' : v; })) });
  const splitter = SPLITS[split];
  if (!splitter) return { sheets: [{ name: 'Cases', ...table(list) }], count: list.length };
  const groups = new Map();
  list.forEach(c => { const k = splitter(c); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(c); });
  const sheets = [{ name: 'All', ...table(list) }, ...[...groups.keys()].sort().map(k => ({ name: k, ...table(groups.get(k)) }))];
  return { sheets, count: list.length };
}

// ind-cases-2026-12-11.xlsx
export function reportFileName(dataset, ext, date = new Date()) {
  const what = dataset === 'contacts' ? 'service-contacts' : dataset === 'codes' ? 'code-list' : 'cases';
  return `ind-${what}-${(date instanceof Date ? date : new Date(date)).toISOString().slice(0, 10)}.${ext === 'csv' ? 'csv' : 'xlsx'}`;
}
