// Telematics module — pure rules, no Firebase imports (tested in
// scripts/test-helpers.mjs). See CLAUDE.md → "Telematics".
//
// Step 1 (Nov 2026): the critical code master list. Bobcat labels every
// fault email CRITICAL; this list is where Tanner decides which codes really
// are, so Carter only calls on the ones that matter.

// What the board does with a code. Order = display order.
export const CODE_LEVELS = [
  { id: 'critical',    label: 'Critical',     hint: 'On Carter’s board' },
  { id: 'noncritical', label: 'Non-critical', hint: 'Still lands in New, shown blue' },
  { id: 'ignore',      label: 'Ignore',       hint: 'Still lands in New, shown grey' }
];
export const CODE_LEVEL_IDS = CODE_LEVELS.map(l => l.id);
// A code nobody has classified yet counts as critical until it is reviewed
// (Erin, Nov 2026) — a missed real fault costs more than an extra call.
export const DEFAULT_CODE_LEVEL = 'critical';

// "CRITICAL - M0217" / "WARNING - E00009714" → { severity, code }.
// A bare code ("m0217") parses too. Anything else → null.
export function parsePrimaryCode(raw) {
  const s = String(raw == null ? '' : raw).trim();
  if (!s) return null;
  const m = s.match(/^([A-Za-z]+)\s*-\s*([A-Za-z0-9][A-Za-z0-9-]*)$/);
  if (m) return { severity: m[1].toUpperCase(), code: normalizeCode(m[2]) };
  if (/^[A-Za-z0-9][A-Za-z0-9-]*$/.test(s)) return { severity: '', code: normalizeCode(s) };
  return null;
}

export function normalizeCode(code) {
  return String(code == null ? '' : code).trim().toUpperCase();
}

// Codes are the telematicsCodes document ids. Bobcat codes are letters, digits
// and dashes; anything else is rejected rather than escaped.
export function isValidCode(code) {
  const c = normalizeCode(code);
  return c.length >= 2 && c.length <= 40 && /^[A-Z0-9][A-Z0-9-]*$/.test(c);
}

export function codeLevelLabel(level) {
  const l = CODE_LEVELS.find(x => x.id === level);
  return l ? l.label : CODE_LEVELS[0].label;
}

// How the board treats a code. `codesById` maps code → telematicsCodes doc.
// Unknown or unreviewed codes are critical, but say so, so the UI can flag
// them for review.
export function classifyCode(code, codesById = {}) {
  const c = normalizeCode(code);
  const doc = codesById[c];
  if (!doc) return { code: c, level: DEFAULT_CODE_LEVEL, known: false, reviewed: false };
  const level = CODE_LEVEL_IDS.includes(doc.level) ? doc.level : DEFAULT_CODE_LEVEL;
  return { code: c, level, known: true, reviewed: doc.reviewed === true };
}

// Text from Tanner's log came HTML-escaped ("Sensor &quot;B&quot;"). Codes
// already saved that way are cleaned when they're read (Erin, Nov 20).
const ENT = { quot: '"', amp: '&', apos: "'", lt: '<', gt: '>', nbsp: ' ' };
export function decodeEntities(s) {
  return String(s == null ? '' : s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') {
      const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : m;
    }
    return ENT[e.toLowerCase()] ?? m;
  });
}
export function cleanCodeDoc(d) {
  return d && typeof d.summary === 'string' && d.summary.includes('&') ? { ...d, summary: decodeEntities(d.summary) } : d;
}

/* ---------- Repeat codes (Nov 20, Erin) ----------
   A Non-critical / Ignore code that Bobcat sends for the same serial
   `count` times within `days` days moves that case to Critical
   (case.repeatCritical), with a note saying it's really non-critical.
   Telematics Settings → Repeat codes; defaults 3 in 3 days.
   KEEP IN STEP with functions/telematicsIntakeRules.js (a test compares). */
export const REPEAT_DEFAULTS = { count: 3, days: 3 };
export function repeatSettings(settings) {
  const r = (settings && settings.repeat) || {};
  const num = (v, d, min, max) => { const n = Number(v); return Number.isInteger(n) && n >= min && n <= max ? n : d; };
  return { count: num(r.count, REPEAT_DEFAULTS.count, 2, 20), days: num(r.days, REPEAT_DEFAULTS.days, 1, 60) };
}

// A fault case's level as the board shows it: Critical when repeats moved it
// there, otherwise the Code List's current level. Service cases have none.
export function caseLevel(c, codesById = {}) {
  if (!c || c.kind === 'service') return null;
  if (c.repeatCritical) return 'critical';
  return classifyCode(c.fault && c.fault.code, codesById).level;
}

// Critical cases (repeats included) can't be closed — only Won or Lost
// (Erin, Nov 20). Service Due cases are only ever Won or Lost.
// Carter: Critical (repeats too) and Service Due can't be closed — work them
// to Won or Lost. Admins (Erin, Dec 7) may close any case, any status, at
// any time — Sent On, Completed and Lost included — except one already Closed.
// The name to show for a case's customer (Erin, Dec 7). Some Bobcat emails
// have no Customer section — only Owner account / Owner contact — so fall
// back to those. KEEP IN STEP with functions/telematicsRules.js (a test
// compares them).
export function caseCustomerName(c) {
  const k = (c && c.customer) || {};
  return String(k.name || k.ownerAccount || k.ownerContact || '').trim();
}

// Service contacts (client, Dec 11): who to actually call about servicing a
// machine — Bobcat's customer details are set at the time of sale and are
// often out of date. One per machine, stored in telematicsContacts/{key},
// key = the serial (upper-case, no spaces; "/" can't be in a document id).
// Shown on every case for that serial, past and future, so it carries over
// when the next code comes in. Bobcat's own details are never changed.
// serviceContactKey is copied in functions/telematicsRules.js (drift test).
export function serviceContactKey(serial) {
  return String(serial || '').toUpperCase().replace(/\s+/g, '').replace(/\//g, '_').slice(0, 60);
}
// What the form saves → { ok, error?, contact? }. Empty name AND phone means
// "remove the contact" ({ ok: true, contact: null }).
export function cleanServiceContact({ name = '', phone = '' } = {}) {
  const n = String(name || '').trim().replace(/\s+/g, ' ').slice(0, 120);
  const p = String(phone || '').trim().slice(0, 40);
  if (!n && !p) return { ok: true, contact: null };
  if (p && (p.replace(/\D/g, '').length < 7 || /[^\d\s()+.\-x#ext]/i.test(p))) return { ok: false, error: 'That phone number doesn’t look right' };
  return { ok: true, contact: { name: n, phone: p } };
}
// Customer-wide contacts (client, Dec 11 — "Weihe has 25 machines, always the
// same contact"): saved once under the customer, used by every machine of
// theirs that has no contact of its own. Key = "CUST_" + the customer name
// (caseCustomerName) upper-cased with everything but letters and digits
// removed, so "Weihe Construction, Inc." and "WEIHE CONSTRUCTION INC" match.
// Copied in functions/telematicsRules.js (drift test).
export function customerContactKey(c) {
  const n = caseCustomerName(c).toUpperCase().replace(/[^A-Z0-9]+/g, '').slice(0, 80);
  return n ? `CUST_${n}` : '';
}
// The contact to use for a case, or null: the machine's own first, else its
// customer's. The result carries `scope` ('machine' | 'customer') and, when
// the machine's own contact hides a different customer-wide one, `customerWide`.
export function serviceContactFor(c, contacts = {}) {
  if (!contacts) return null;
  const has = (d) => d && (d.name || d.phone);
  const mk = serviceContactKey(c && c.serial), ck = customerContactKey(c);
  const own = mk ? contacts[mk] : null, cust = ck ? contacts[ck] : null;
  if (has(own)) return { ...own, scope: 'machine', ...(has(cust) ? { customerWide: cust } : {}) };
  if (has(cust)) return { ...cust, scope: 'customer' };
  return null;
}
// Machines (serials) on the board for a customer — "applies to N machines".
export function customerMachineCount(cases = [], key = '') {
  if (!key) return 0;
  return new Set((cases || []).filter(c => c && c.serial && customerContactKey(c) === key).map(c => serviceContactKey(c.serial))).size;
}
// All saved contacts as a table for Excel / CSV: customer-wide ones first
// (Serial "All machines"), then one row per machine. Model and customer for a
// machine come from its newest case, when there is one.
export function serviceContactExportTable(contacts = [], cases = [], userName = () => '') {
  const latest = {};
  for (const c of cases || []) {
    const k = serviceContactKey(c && c.serial);
    if (k && (!latest[k] || String(c.createdAt || '') > String(latest[k].createdAt || ''))) latest[k] = c;
  }
  const headers = ['Applies to', 'Serial', 'Model', 'Customer (Bobcat)', 'Service contact', 'Service contact phone', 'Updated', 'Updated by'];
  const live = (contacts || []).filter(d => d && (d.name || d.phone));
  const upd = (d) => [d.updatedAt ? String(d.updatedAt).slice(0, 10) : '', userName(d.updatedBy) || ''];
  const custRows = live.filter(d => d.scope === 'customer')
    .slice().sort((a, b) => String(a.customerName || '').localeCompare(String(b.customerName || '')))
    .map(d => ['All machines for the customer', 'All machines', '', d.customerName || '', d.name || '', d.phone || '', ...upd(d)]);
  const machineRows = live.filter(d => d.scope !== 'customer')
    .slice().sort((a, b) => String(a.serial || a.id || '').localeCompare(String(b.serial || b.id || '')))
    .map(d => {
      const c = latest[serviceContactKey(d.serial || d.id)] || {};
      return ['This machine', d.serial || d.id || '', c.model || d.model || '', caseCustomerName(c) || d.customerName || '', d.name || '', d.phone || '', ...upd(d)];
    });
  return { headers, rows: [...custRows, ...machineRows] };
}

export function canCloseCase(c, codesById = {}, { isAdmin = false } = {}) {
  if (!c) return false;
  if (isAdmin) return (c.status || 'new') !== 'closed';
  if (c.kind === 'service') return false;
  return caseLevel(c, codesById) !== 'critical';
}

// Fault Codes order: Critical first (worked first — Erin), then Non-critical,
// then Ignore; newest first within each.
const LEVEL_RANK = { critical: 0, noncritical: 1, ignore: 2 };
export function sortFaultCases(cases = [], codesById = {}) {
  const t = (c) => String((c.fault && c.fault.startAt) || c.createdAt || '');
  return [...cases].sort((a, b) =>
    (LEVEL_RANK[caseLevel(a, codesById)] ?? 0) - (LEVEL_RANK[caseLevel(b, codesById)] ?? 0)
    || t(b).localeCompare(t(a)));
}

// The fields a review writes: changing the level (or confirming it) marks the
// code reviewed, by whom and when.
export function reviewPatch(level, userId, now = new Date().toISOString()) {
  const lv = CODE_LEVEL_IDS.includes(level) ? level : DEFAULT_CODE_LEVEL;
  return { level: lv, reviewed: true, reviewedBy: userId || '', reviewedAt: now, updatedAt: now };
}

// The document a seed row (src/lib/telematicsSeed.js) or a hand-added code
// becomes. New codes start critical and unreviewed.
export function newCodeDoc({ code, summary = '', seenCount = 0, topModels = [], lastSeen = '' }, userId, now = new Date().toISOString()) {
  return {
    code: normalizeCode(code),
    summary: String(summary || '').trim(),
    level: DEFAULT_CODE_LEVEL,
    reviewed: false,
    seenCount: Number(seenCount) || 0,
    topModels: Array.isArray(topModels) ? topModels.slice(0, 5) : [],
    lastSeen: lastSeen || '',
    notes: '',
    createdAt: now,
    createdBy: userId || '',
    updatedAt: now
  };
}

// The Code List's filter chips. `filter`: 'all' | 'unreviewed' | a level id.
export function codeMatchesFilter(doc, filter) {
  if (!filter || filter === 'all') return true;
  if (filter === 'unreviewed') return doc.reviewed !== true;
  return (CODE_LEVEL_IDS.includes(doc.level) ? doc.level : DEFAULT_CODE_LEVEL) === filter;
}

export function codeMatchesQuery(doc, q) {
  const words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = [doc.code, doc.summary, doc.notes, ...(doc.topModels || [])].join(' ').toLowerCase();
  return words.every(w => hay.includes(w));
}

export function codeCounts(docs = []) {
  const counts = { all: docs.length, unreviewed: 0 };
  CODE_LEVEL_IDS.forEach(id => { counts[id] = 0; });
  docs.forEach(d => {
    if (d.reviewed !== true) counts.unreviewed++;
    counts[CODE_LEVEL_IDS.includes(d.level) ? d.level : DEFAULT_CODE_LEVEL]++;
  });
  return counts;
}

// Not reviewed first, then most-seen, then by code.
export function sortCodes(docs = []) {
  return [...docs].sort((a, b) =>
    (a.reviewed === true) - (b.reviewed === true)
    || (Number(b.seenCount) || 0) - (Number(a.seenCount) || 0)
    || String(a.code).localeCompare(String(b.code)));
}

/* ===================== STEP 2: CASES, WINS, DESTINATIONS ===================== */
// A case = one machine's critical fault that Carter works. Its board tab is
// derived from `status`, never stored (same rule as leads).

// Two kinds of case (Nov 19, Erin), on two boards with the same process:
// Bobcat's critical fault codes, and its "<n> Hr Service Due" reminders.
// Cases from before the split have no `kind` and are faults.
export const CASE_KINDS = [
  { id: 'fault',   label: 'Fault Codes' },
  { id: 'service', label: 'Service Due' }
];
export function caseKind(c) { return c && c.kind === 'service' ? 'service' : 'fault'; }
// "1500 hr service". KEEP IN STEP with functions/telematicsIntakeRules.js.
export function serviceLabel(c) {
  const n = c && c.service && c.service.interval;
  return n ? `${n} hr service` : 'Service';
}

export const CASE_STATUSES = [
  { id: 'new',       label: 'New' },
  { id: 'working',   label: 'Working' },
  { id: 'sent',      label: 'Sent On' },          // won to Field / Shop: waiting on a work order (Erin, Nov 19: was "Sent to service")
  { id: 'completed', label: 'Completed' },        // work order confirmed, or won to Parts
  { id: 'lost',      label: 'Lost' },
  { id: 'closed',    label: 'Closed' }            // no action needed, duplicate, …
];
export const CASE_STATUS_IDS = CASE_STATUSES.map(s => s.id);
export const OPEN_CASE_STATUSES = ['new', 'working', 'sent'];

export const CASE_TABS = [
  { id: 'new',       label: 'New',             statuses: ['new'] },
  { id: 'working',   label: 'Working',         statuses: ['working'] },
  { id: 'sent',      label: 'Sent On',         statuses: ['sent'] },
  { id: 'completed', label: 'Completed',       statuses: ['completed'] },
  // One archive with filters (Tanner, discovery call).
  { id: 'archive',   label: 'Archive',         statuses: ['lost', 'closed'] }
];

export function caseStatusLabel(status) {
  const s = CASE_STATUSES.find(x => x.id === status);
  return s ? s.label : 'New';
}
export function caseTab(c) {
  const t = CASE_TABS.find(x => x.statuses.includes(c && c.status));
  return t ? t.id : 'new';
}
export function isOpenCase(c) {
  return OPEN_CASE_STATUSES.includes((c && c.status) || 'new');
}

// The tiers of winning (Tanner). Field and Shop wait for a work order on the
// serial (WIP match, step 4); Parts is an email only — no serial to match.
// KEEP IN STEP with functions/telematicsRules.js (a test compares them).
export const WIN_TIERS = [
  { id: 'field', label: 'Field Service',   destKind: 'field',   needsWorkOrder: true  },
  { id: 'shop',  label: 'Shop (in-house)', destKind: 'service', needsWorkOrder: true  },
  { id: 'parts', label: 'Parts',           destKind: 'parts',   needsWorkOrder: false }
];
export function winTier(id) { return WIN_TIERS.find(t => t.id === id) || null; }

export const LOST_REASONS = [
  'Customer declined',
  'Customer fixed it themselves',
  'Couldn’t reach the customer',
  'Already being serviced',
  'Machine sold / not our customer',
  'Went to another dealer',
  'Other'
];
// Service Due cases (Nov 19) — the customer passing on a scheduled service.
export const SERVICE_LOST_REASONS = [
  'Customer declined',
  'Customer does their own maintenance',
  'Couldn’t reach the customer',
  'Already scheduled / being serviced',
  'Machine sold / not our customer',
  'Went to another dealer',
  'Other'
];
export function lostReasonsFor(c) { return caseKind(c) === 'service' ? SERVICE_LOST_REASONS : LOST_REASONS; }
export const CLOSE_REASONS = [
  'No action needed',
  'Code cleared on its own',
  'Duplicate of another case',
  'No work order opened',       // after the bumps and escalation ran out
  'Already serviced',           // a completed service order on the serial (Dec 2026)
  'Other'
];
export const SERVICED_REASON = 'Already serviced';

// Who a win is sent to: Settings → Telematics → Destinations. Up to four
// people each, To or CC (Sean, discovery call), so Carter — or whoever covers
// for him — only picks the place, never the people.
export const DESTINATION_KINDS = [
  { id: 'field',   label: 'Field Service' },
  { id: 'service', label: 'Shop Service' },
  { id: 'parts',   label: 'Parts' }
];
export const MAX_DESTINATION_RECIPIENTS = 4;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export function isEmail(e) { return EMAIL_RE.test(String(e || '').trim()); }

// The addresses a destination sends to. Valid addresses only, no repeats, CC
// never repeats a To. A destination with no To but a CC sends To the CC
// (Indy North service until its new hire starts).
// KEEP IN STEP with functions/telematicsRules.js.
export function resolveRecipients(dest) {
  const seen = new Set();
  const pick = (list) => (Array.isArray(list) ? list : [])
    .map(r => String((r && r.email) || '').trim())
    .filter(e => {
      const k = e.toLowerCase();
      if (!isEmail(e) || seen.has(k)) return false;
      seen.add(k); return true;
    });
  let to = pick(dest && dest.to);
  let cc = pick(dest && dest.cc);
  let promotedCc = false;
  if (!to.length && cc.length) { to = cc; cc = []; promotedCc = true; }
  return { to, cc, promotedCc };
}

export function destinationsForTier(tierId, destinations = []) {
  const t = winTier(tierId);
  return t ? destinations.filter(d => d && d.kind === t.destKind) : [];
}

// Pre-selects the case's own branch, else the first of that kind.
export function suggestedDestination(tierId, branch, destinations = []) {
  const list = destinationsForTier(tierId, destinations);
  return list.find(d => branch && d.branch === branch) || list[0] || null;
}

// Problems with the destinations list, for Settings and before a send.
export function destinationProblems(dest) {
  const out = [];
  const all = [...((dest && dest.to) || []), ...((dest && dest.cc) || [])];
  if (!String((dest && dest.name) || '').trim()) out.push('Needs a name');
  if (all.length > MAX_DESTINATION_RECIPIENTS) out.push(`At most ${MAX_DESTINATION_RECIPIENTS} people`);
  all.forEach(r => { if (r && r.email && !isEmail(r.email)) out.push(`“${r.email}” isn’t an email address`); });
  if (!resolveRecipients(dest).to.length) out.push('No one to send to');
  return out;
}

export const assetUrl = (serial) => serial
  ? `https://dealer.bobcat.com/dmiq/AssetDetails/${encodeURIComponent(String(serial).trim().toLowerCase())}`
  : '';
// KEEP IN STEP with functions/telematicsRules.js.
export function mapsUrl(lat, lng) {
  const a = Number(lat), b = Number(lng);
  if (lat === '' || lng === '' || lat == null || lng == null || !isFinite(a) || !isFinite(b)) return '';
  if (Math.abs(a) > 90 || Math.abs(b) > 180) return '';
  return `https://www.google.com/maps/search/?api=1&query=${a},${b}`;
}

// --- Status changes. Each returns { patch, event } — the fields to write and
// the history entry to append (written with arrayUnion).
const ev = (type, userId, now, extra = {}) => ({ id: `h_${now}_${Math.random().toString(36).slice(2, 7)}`, type, at: now, by: userId || '', ...extra });

export function startWorkingChange(userId, now = new Date().toISOString()) {
  return { patch: { status: 'working', statusChangedAt: now, statusChangedBy: userId || '', updatedAt: now }, event: ev('status', userId, now, { to: 'working' }) };
}

export function winChange({ tierId, destination, message = '' }, userId, now = new Date().toISOString()) {
  const tier = winTier(tierId);
  if (!tier) throw new Error('Unknown win tier');
  if (!destination || destination.kind !== tier.destKind) throw new Error('Pick where it goes');
  const status = tier.needsWorkOrder ? 'sent' : 'completed';
  return {
    patch: {
      status, statusChangedAt: now, statusChangedBy: userId || '', updatedAt: now,
      outcome: {
        result: 'won', tier: tier.id, destinationId: destination.id, destinationName: destination.name,
        message: String(message || '').trim().slice(0, 4000),
        sentAt: now, sentBy: userId || '',
        email: { status: 'pending' }
      },
      ...(tier.needsWorkOrder ? {} : { completedAt: now })
    },
    event: ev('won', userId, now, { tier: tier.id, destination: destination.name })
  };
}

export function loseChange({ reason, note = '' }, userId, now = new Date().toISOString()) {
  if (!LOST_REASONS.includes(reason) && !SERVICE_LOST_REASONS.includes(reason)) throw new Error('Pick a reason');
  if (reason === 'Other' && !String(note).trim()) throw new Error('Say why');
  return {
    patch: { status: 'lost', statusChangedAt: now, statusChangedBy: userId || '', updatedAt: now,
      outcome: { result: 'lost', reason, note: String(note).trim().slice(0, 2000), at: now, by: userId || '' } },
    event: ev('lost', userId, now, { reason })
  };
}

export function closeChange({ reason, note = '' }, userId, now = new Date().toISOString()) {
  if (!CLOSE_REASONS.includes(reason)) throw new Error('Pick a reason');
  if (reason === 'Other' && !String(note).trim()) throw new Error('Say why');
  return {
    patch: { status: 'closed', statusChangedAt: now, statusChangedBy: userId || '', updatedAt: now,
      closure: { reason, note: String(note).trim().slice(0, 2000), at: now, by: userId || '' } },
    event: ev('closed', userId, now, { reason })
  };
}

/* ---------- One-time cleanup: already serviced (Erin, Dec 2) ----------
   The service report lists COMPLETED service orders. Cases still in New or
   Working whose machine appears on it (any order on the serial, any date —
   the test-period backlog) can be closed as "Already serviced". Admin-run
   from Settings with a preview; the daily match is unchanged (Sent On cases,
   order dated on or after the send day). → [{ c, order }] newest order per
   case, oldest case first. */
export function servicedCleanupMatches(cases = [], workOrders = []) {
  const bySerial = new Map();
  for (const w of workOrders || []) {
    const s = String((w && w.serial) || '').toUpperCase();
    if (!s) continue;
    const prev = bySerial.get(s);
    if (!prev || String(w.openedOn || '') > String(prev.openedOn || '')) bySerial.set(s, w);
  }
  return (cases || [])
    .filter(c => c && ['new', 'working'].includes(c.status || 'new'))
    .map(c => ({ c, order: bySerial.get(String(c.serial || '').toUpperCase()) || null }))
    .filter(x => x.order)
    .sort((a, b) => String(a.c.createdAt || '').localeCompare(String(b.c.createdAt || '')));
}
export function servicedCloseChange(order, userId, now = new Date().toISOString()) {
  const number = String((order && order.order) || '').slice(0, 40);
  const openedOn = String((order && order.openedOn) || '');
  return {
    patch: { status: 'closed', statusChangedAt: now, statusChangedBy: userId || '', updatedAt: now,
      closure: { reason: SERVICED_REASON, note: `Work order ${number}${openedOn ? ` (${openedOn})` : ''} is on the service report.`,
        at: now, by: userId || '', workOrder: { number, openedOn, source: 'service-report' } } },
    event: ev('closed', userId, now, { reason: SERVICED_REASON, number, openedOn })
  };
}

// Until the WIP match (step 4) does it automatically, a person can confirm
// that service opened a work order.
export function confirmWorkOrderChange({ workOrder = '' } = {}, userId, now = new Date().toISOString()) {
  return {
    patch: { status: 'completed', statusChangedAt: now, statusChangedBy: userId || '', updatedAt: now, completedAt: now,
      workOrder: { number: String(workOrder || '').trim().slice(0, 40), confirmedAt: now, confirmedBy: userId || '', source: 'manual' } },
    event: ev('work_order', userId, now, { number: String(workOrder || '').trim().slice(0, 40), source: 'manual' })
  };
}

// Back to Working from any closed state; the earlier outcome stays in history.
export function reopenChange(userId, now = new Date().toISOString()) {
  return { patch: { status: 'working', statusChangedAt: now, statusChangedBy: userId || '', updatedAt: now }, event: ev('reopened', userId, now) };
}

export function noteEntry(text, userId, now = new Date().toISOString()) {
  const t = String(text || '').trim();
  if (!t) return null;
  return { id: `n_${now}_${Math.random().toString(36).slice(2, 7)}`, text: t.slice(0, 4000), at: now, by: userId || '' };
}

// Call log (Nov 20, Erin): Carter marks that he called, how it went, and an
// optional note. Stored with the notes (`call: { result }`), so it shows in
// the timeline, moves a New case to Working, and counts as a first response.
export const CALL_RESULTS = ['Talked to the customer', 'Left a voicemail', 'No answer', 'Wrong number'];
export function callEntry({ result, text = '' } = {}, userId, now = new Date().toISOString()) {
  if (!CALL_RESULTS.includes(result)) return null;
  return { id: `n_${now}_${Math.random().toString(36).slice(2, 7)}`, text: String(text || '').trim().slice(0, 4000), at: now, by: userId || '', call: { result } };
}
export function callCount(c) {
  return ((c && c.notes) || []).filter(n => n && n.call).length;
}
// One line for a note, as the hand-off email shows it.
export function noteLine(n) {
  if (!n) return '';
  return n.call ? `Call — ${n.call.result}${n.text ? `: ${n.text}` : ''}` : String(n.text || '');
}

// The hand-entered case (step 3 adds the email intake). Returns { errors, doc }.
// f.kind 'service' → a Service Due case (interval, kit number) instead of a fault.
export function buildManualCase(f, userId, now = new Date().toISOString()) {
  const errors = [];
  const isService = f.kind === 'service';
  const serial = String(f.serial || '').trim().toUpperCase();
  const code = isService ? '' : normalizeCode(f.code);
  const interval = String(f.interval || '').trim();
  if (!String(f.customerName || '').trim()) errors.push('Customer name is required.');
  if (!/^[A-Z0-9]{5,20}$/.test(serial)) errors.push('Serial number looks wrong — letters and numbers, e.g. AT6330022.');
  if (code && !isValidCode(code)) errors.push('Fault code looks wrong — e.g. M0217.');
  if (isService && !/^\d{2,6}$/.test(interval)) errors.push('Service interval is required — hours, e.g. 1500.');
  if (f.lat !== '' && f.lat != null && !mapsUrl(f.lat, f.lng)) errors.push('Latitude / longitude don’t look right.');
  const num = (v) => (v === '' || v == null || !isFinite(Number(v)) ? null : Number(v));
  const doc = {
    source: 'manual', status: 'new',
    serial, model: String(f.model || '').trim(), hours: num(f.hours),
    customer: { name: String(f.customerName || '').trim(), phone: String(f.phone || '').trim(), address: String(f.address || '').trim() },
    location: { city: String(f.city || '').trim(), lat: num(f.lat), lng: num(f.lng) },
    ...(isService
      ? { kind: 'service', service: { interval: Number(interval), dueAt: f.dueAt || now, kitNumber: String(f.kitNumber || '').trim().slice(0, 40) } }
      : { kind: 'fault', fault: { code, summary: String(f.summary || '').trim(), severity: code ? 'CRITICAL' : '', startAt: f.startAt || now, otherCodes: [] } }),
    branch: String(f.branch || '').trim(),
    notes: [], history: [ev('created', userId, now, { source: 'manual' })],
    createdAt: now, createdBy: userId || '', updatedAt: now
  };
  return { errors, doc };
}

export function caseMatchesQuery(c, q, contact = null) {
  const words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const digits = [(c.customer && c.customer.phone), contact && contact.phone].map(v => String(v || '').replace(/\D/g, '')).join(' ');
  const hay = [c.serial, c.model, c.customer && c.customer.name, contact && contact.name, c.customer && c.customer.ownerAccount, c.customer && c.customer.ownerContact, c.customer && c.customer.address,
    c.fault && c.fault.code, c.fault && c.fault.summary, c.location && c.location.city, c.branch,
    c.outcome && c.outcome.destinationName,
    c.service && c.service.interval ? `${c.service.interval} hr` : '', c.service && c.service.kitNumber].join(' ').toLowerCase();
  return words.every(w => hay.includes(w) || (/^\d{3,}$/.test(w) && digits.includes(w)));
}

export function caseCounts(cases = []) {
  const out = Object.fromEntries(CASE_TABS.map(t => [t.id, 0]));
  cases.forEach(c => { out[caseTab(c)]++; });
  return out;
}

// When Bobcat raised it: the fault's start, or the service-due date.
export function caseRaisedAt(c) {
  return (c && ((c.fault && c.fault.startAt) || (c.service && c.service.dueAt) || c.createdAt)) || '';
}
// Newest first.
export function sortCases(cases = []) {
  const t = caseRaisedAt;
  return [...cases].sort((a, b) => String(t(b)).localeCompare(String(t(a))));
}

/* ===================== STEP 4: FOLLOW-UPS ===================== */
// The daily WIP report completes a "Sent On" case when a work order
// opens on its serial; until then the hourly telematicsFollowUps function
// bumps the destination + Carter, then escalates. These two are copies of
// functions/telematicsWipRules.js (a test compares them) so the board can
// show what's due.
export const FOLLOW_UP_DEFAULTS = { fieldHours: 48, shopHours: 168, bumpEveryHours: 24, maxBumps: 3, wipStaleHours: 36 };
export function followUpSettings(settings) {
  const f = (settings && settings.followUps) || {};
  const num = (v, d, min, max) => { const n = Number(v); return Number.isFinite(n) && n >= min && n <= max ? n : d; };
  return {
    fieldHours: num(f.fieldHours, FOLLOW_UP_DEFAULTS.fieldHours, 1, 24 * 60),
    shopHours: num(f.shopHours, FOLLOW_UP_DEFAULTS.shopHours, 1, 24 * 60),
    bumpEveryHours: num(f.bumpEveryHours, FOLLOW_UP_DEFAULTS.bumpEveryHours, 1, 24 * 30),
    maxBumps: Math.round(num(f.maxBumps, FOLLOW_UP_DEFAULTS.maxBumps, 0, 10)),
    wipStaleHours: num(f.wipStaleHours, FOLLOW_UP_DEFAULTS.wipStaleHours, 1, 24 * 14)
  };
}
export function followUpState(c, settings, { wipReceivedAt = '', now = Date.now() } = {}) {
  const o = (c && c.outcome) || {};
  if (!c || c.status !== 'sent' || o.result !== 'won' || !['field', 'shop'].includes(o.tier) || !o.sentAt) return { action: 'none' };
  const cfg = followUpSettings(settings);
  const fu = c.followUp || {};
  if (fu.escalatedAt) return { action: 'none', escalated: true };
  const n = Number(fu.bumps) || 0;
  const H = 3600e3;
  const first = new Date(o.sentAt).getTime() + (o.tier === 'field' ? cfg.fieldHours : cfg.shopHours) * H;
  // Never sooner than one interval after the last reminder, so a case that
  // was already overdue (a late WIP, or go-live day) doesn't get them all at once.
  const sinceLast = fu.lastBumpAt ? new Date(fu.lastBumpAt).getTime() + cfg.bumpEveryHours * H : 0;
  const dueMs = Math.max(first + Math.min(n, cfg.maxBumps) * cfg.bumpEveryHours * H, n ? sinceLast : 0);
  const dueAt = new Date(dueMs).toISOString();
  const next = n < cfg.maxBumps ? { action: 'bump', n: n + 1 } : { action: 'escalate', n };
  if (now < dueMs) return { action: 'wait', dueAt, n };
  if (!wipReceivedAt || new Date(wipReceivedAt).getTime() < dueMs) return { action: 'waiting-for-wip', dueAt, n };
  return { ...next, dueAt };
}

// One line for the board / case page: "Work order due Nov 14", "Bumped 2×",
// "Escalated", "Overdue — waiting for today's WIP".
export function followUpLabel(c, settings, opts = {}) {
  const fu = (c && c.followUp) || {};
  const st = followUpState(c, settings, opts);
  if (st.escalated) return { tone: 'rose', text: 'Escalated — no work order' };
  if (st.action === 'none') return null;
  const bumped = Number(fu.bumps) || 0;
  const when = new Date(st.dueAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  if (st.action === 'wait') return bumped
    ? { tone: 'amber', text: `Bumped ${bumped}× · next ${when}` }
    : { tone: 'stone', text: `Work order due ${when}` };
  const pre = bumped ? `Bumped ${bumped}× · ` : '';
  if (st.action === 'bump') return { tone: 'amber', text: `${pre}Overdue — reminder ${st.n} going out` };
  if (st.action === 'escalate') return { tone: 'rose', text: `${pre}Overdue — escalating` };
  return { tone: 'amber', text: `${pre}Overdue — checking the next WIP` };
}
