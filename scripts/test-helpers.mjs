#!/usr/bin/env node
// Pure-helper tests. Run: node scripts/test-helpers.mjs
// These exist because a passing Vite build says nothing about branching logic.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const app = readFileSync(join(root, 'src/App.jsx'), 'utf8');

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => {
  if (ok) { pass++; }
  else { fail++; console.error(`  FAIL  ${name}${detail ? ` — ${detail}` : ''}`); }
};

/* ---------- MODEL_REGEX, lifted from App.jsx ---------- */
const src = app.match(/const MODEL_REGEX = (\/.*\/[a-z]*);/)[1];
const MODEL_REGEX = eval(src);

const shouldMatch = [
  'S64','S66','S70','S76','S86','T64','T66','T76','T86',
  'MT55','MT85','MT100','E10','E20','E26','E32','E35','E42','E50','E60','E88',
  'V519','V723','TL519','TL723','UW56','UV34','CT1021','CT2025','CT2535','CT4045',
  'ZT2000','ZT3500','ZT6000','L23','L28','L65','L85',
  'looking for a T-76 with a grapple','quote on s70 please','need an E 35 next week'
];
for (const s of shouldMatch) check(`matches "${s}"`, MODEL_REGEX.test(s));

const shouldNotMatch = [
  'Please call me back',
  'I have a 2019 model',
  'Need pricing on a bucket',
  'available 9-5 weekdays',
  'my budget is 45000',
  'call 770 555 0134',
  'lot 5 building T 3',
  'V 8 engine',
  'shipment 1 of 3',
  'off US-78 near Covington',
  'take I-285 to exit 12',
  'located on GA-85 south',
  'we are at 5190 Hwy 278 NE',
  'net 30 terms',
  'PO 88231',
  'take I-465 to exit 4',
  'on SR-37 south of Martinsville',
  'we are at 2935 Bluff Rd',
  'off US-31 in Columbus'
];
for (const s of shouldNotMatch) {
  const m = s.match(MODEL_REGEX);
  check(`does not match "${s}"`, !m, m ? `matched "${m[0]}"` : '');
}

/* ---------- service-area scoring, mirroring App.jsx ---------- */
const primary  = JSON.parse(app.match(/const DEFAULT_TEXAS_PREFIXES = (\[[^\]]*\]);/)[1].replace(/'/g,'"'));
const adjacent = JSON.parse(app.match(/const DEFAULT_ADJACENT_PREFIXES = (\[[^\]]*\]);/)[1].replace(/'/g,'"'));

const areaFor = (zip) => {
  if (!/^\d{5}/.test(zip)) return 'none';
  const p = zip.slice(0, 2);
  if (primary.includes(p)) return 'primary';
  if (adjacent.includes(p)) return 'adjacent';
  return 'other';
};

// Every branch ZIP must land in the primary service area. This is the
// assertion that catches a prefix list that misses one of the branches.
const branchZips = {
  Anderson: '46017', Columbus: '47203', Ellettsville: '47429',
  Indy: '46225', 'Indy North': '46075'
};
for (const [b, z] of Object.entries(branchZips)) {
  check(`${b} (${z}) scores as primary`, areaFor(z) === 'primary', `got "${areaFor(z)}"`);
}

const areaCases = [
  ['46204', 'primary',  'downtown Indianapolis'],
  ['47708', 'primary',  'Evansville IN'],
  ['46802', 'primary',  'Fort Wayne IN'],
  ['46601', 'primary',  'South Bend IN'],
  ['60601', 'adjacent', 'Chicago IL'],
  ['62701', 'adjacent', 'Springfield IL'],
  ['45202', 'adjacent', 'Cincinnati OH'],
  ['43215', 'adjacent', 'Columbus OH — not the Columbus branch'],
  ['40202', 'adjacent', 'Louisville KY'],
  ['42101', 'adjacent', 'Bowling Green KY'],
  ['49503', 'adjacent', 'Grand Rapids MI'],
  ['48226', 'adjacent', 'Detroit MI'],
  ['30303', 'other',    'Atlanta GA — Atlanta fork territory, must NOT be primary here'],
  ['35756', 'other',    'Madison AL — Atlanta fork Huntsville branch'],
  ['90210', 'other',    'Beverly Hills CA'],
  ['67202', 'other',    'Wichita KS — BMH territory, must NOT be primary here'],
  ['75201', 'other',    'Dallas TX — Houston fork territory']
];
for (const [zip, want, label] of areaCases) {
  check(`${zip} (${label}) -> ${want}`, areaFor(zip) === want, `got "${areaFor(zip)}"`);
}

/* ---------- prefix lists must not overlap ---------- */
const overlap = primary.filter(p => adjacent.includes(p));
check('primary and adjacent prefixes do not overlap', overlap.length === 0, overlap.join(', '));

/* ---------- branch inference is deliberately disabled ---------- */
// Branch is assigned manually for now, so nearestBranchForZip must return null
// for EVERY input, including with no branch whitelist. The Kansas data this file
// inherited resolved Kansas/Missouri/Oklahoma ZIPs to branches that do not exist
// in this deployment; those leads matched no routing entry and silently fell
// through to Unassigned. If someone repopulates the tables, this block fails and
// the territory assertions below it need writing.
{
  const { nearestBranchForZip } = await import('../src/lib/branchRouting.js');
  const configured = Object.keys(branchZips);
  const probes = ['46204','46225','46075','46017','47203','47429','60601','45202','40202','30303','67202','90210','02134','99501'];

  const leaks = [];
  for (const z of probes) {
    const r = nearestBranchForZip(z, configured);
    if (r && !configured.includes(r.branch)) leaks.push(`${z} -> ${r.branch} (whitelisted)`);
    // The dangerous path: no whitelist, which is what a missing config/app used to produce.
    const u = nearestBranchForZip(z, null);
    if (u && !configured.includes(u.branch)) leaks.push(`${z} -> ${u.branch} (unconstrained)`);
  }
  check('no ZIP resolves to a branch outside the configured list', leaks.length === 0, leaks.join(', '));

  const suggested = probes.filter(z => nearestBranchForZip(z, configured) !== null);
  check('branch inference is disabled (all ZIPs return null)', suggested.length === 0,
    `still suggesting for: ${suggested.join(', ')}`);
}

/* ---------- branches and routing departments ---------- */
const branches = JSON.parse(app.match(/branches: (\[[^\]]*\]),/)[1].replace(/'/g,'"'));
const depts    = JSON.parse(app.match(/routingDepartments: (\[[^\]]*\]),/)[1].replace(/'/g,'"'));
check('5 branches configured', branches.length === 5, `got ${branches.length}`);
check('branch list matches the ZIP test fixtures',
  branches.every(b => b in branchZips) && Object.keys(branchZips).every(b => branches.includes(b)),
  `config=[${branches}]`);
check('5 routing departments', depts.length === 5, `got ${depts.length}`);
console.log(`  routing grid: ${branches.length} branches x ${depts.length} departments = ${branches.length * depts.length} entries`);

/* ---------- Indy's four-step pipeline (src/lib/pipeline.js) ---------- */
{
  const P = await import('../src/lib/pipeline.js');
  const { stageOfStatus: st, statusOptionsFor: opts, bulkStatusOptionsFor: bulk } = P;

  // Every pipeline status sits in exactly one step.
  const seen = {};
  for (const s of P.PIPELINE_STAGES) for (const x of s.statuses) seen[x] = (seen[x] || 0) + 1;
  check('each status belongs to exactly one step', Object.values(seen).every(n => n === 1), JSON.stringify(seen));
  for (const s of P.PIPELINE_STAGES) for (const x of s.statuses) {
    check(`"${x}" -> ${s.id}`, st(x) === s.id, `got ${st(x)}`);
  }
  check('Junk is not a step', st('Junk') === P.STAGE_JUNK);
  check('legacy Contacted -> incoming', st('Contacted') === 'incoming');
  check('legacy Quoted -> working', st('Quoted') === 'working');
  check('legacy Qualified -> working', st('Qualified') === 'working');
  check('legacy Want/Wants -> wanted', st('Want') === 'wanted' && st('Wants') === 'wanted');
  check('legacy Won -> completed', st('Won') === 'completed');
  check('legacy No Decision -> prospect', st('No Decision') === 'prospect');
  check('old Sales Submittal leads -> completed', st('Sales Submittal') === 'completed' && st('Sales Request') === 'completed');
  check('legacy Cancelled -> prospect', st('Cancelled') === 'prospect');
  check('Indy calls a finished sale Completed', P.WON_STATUS === 'Completed');
  check('custom closed status -> completed', st('Sold Elsewhere', [...P.PIPELINE_CLOSED_STATUSES, 'Sold Elsewhere']) === 'completed');
  check('unknown open status -> new', st('On Hold') === 'incoming');
  check('a missing status -> new', st(undefined) === 'incoming');

  // Oct 2026 layout: New, Working (+Pending), Prospect (+Dead, Unqualified, Lost), Wanted, Completed.
  check('tabs are New, Working, Pending Deals, Prospect, Wanted, Completed Deals (Derek, Nov 2026)', JSON.stringify(P.PIPELINE_STAGES.map(s => s.label)) === JSON.stringify(['New', 'Working', 'Pending Deals', 'Prospect', 'Wanted', 'Completed Deals']));
  check('Pending is its own tab, and both need an owner', st('Pending') === 'pending' && st('Working') === 'working' && P.OWNED_STAGES.includes('pending') && P.OWNED_STAGES.includes('working'));
  check('Prospect holds Dead, Unqualified and Lost', ['Prospect', 'Dead', 'Unqualified', 'Lost'].every(x => st(x) === 'prospect'));
  check('Completed is only done deals', JSON.stringify(P.getStage('completed').statuses) === JSON.stringify(['Completed']));
  check('Prospect type buttons: Prospect first (default), then Dead, Unqualified, Lost', JSON.stringify(P.PROSPECT_TYPES.map(t => t.label)) === JSON.stringify(['Prospect', 'Dead', 'Unqualified', 'Lost']));
  check('only done deals and junk are closed', JSON.stringify(P.PIPELINE_CLOSED_STATUSES) === JSON.stringify(['Completed', 'Junk']));

  // Moves are free between tabs; Completed goes through the Sales Submittal.
  const inc = opts('New'), done = opts('Completed');
  check('any tab is reachable from New', ['Working', 'Pending', 'Prospect', 'Wanted', 'Dead', 'Lost', 'Unqualified', 'Completed', 'Junk'].every(x => inc.includes(x)), inc.join(','));
  check('a done deal can reopen', done.includes('Working') && done.includes('Prospect'), done.join(','));
  check('Completed from any open status opens the Sales Submittal', ['New', 'Working', 'Pending', 'Prospect', 'Lost', 'Wanted'].every(x => P.completesViaSalesRequest(x, 'Completed')));
  check('Completed to Completed is not a new sale', !P.completesViaSalesRequest('Completed', 'Completed'));
  check('Lost is not a sale', !P.completesViaSalesRequest('Working', 'Lost'));
  check('moving into Prospect group asks for keywords', P.entersProspectGroup('Working', 'Dead') && P.entersProspectGroup('New', 'Prospect'));
  check('moving within the Prospect group does not re-ask', !P.entersProspectGroup('Dead', 'Lost'));
  check('current status always offered', opts('On Hold').includes('On Hold'));
  check('custom statuses stay reachable', opts('New', [...P.PIPELINE_STATUSES, 'On Hold']).includes('On Hold'));
  for (const s of P.PIPELINE_STAGES) {
    check(`bulk menu for ${s.id} never completes a deal`, !bulk(s.id).includes('Completed'), bulk(s.id).join(','));
  }
  check('retired Sales Submittal status is never offered', !inc.includes('Sales Submittal') && !inc.includes('Cancelled'));

  // Submittals are their own queue.
  check('submittal: none on a lead without one', P.submittalStatus({ status: 'Working' }) === null);
  check('submittal: explicit status wins', P.submittalStatus({ status: 'Completed', salesRequest: { status: 'Open' } }) === 'Open');
  check('submittal: pre-Oct lead already Completed reads Complete', P.submittalStatus({ status: 'Completed', salesRequest: {} }) === 'Complete');
  check('submittal: lead migrated from Sales Submittal reads Open', P.submittalStatus({ status: 'Completed', _migratedFrom: 'Sales Submittal', salesRequest: {} }) === 'Open');

  // Temperature replaces the heat score.
  check('temperature: Hot/Warm/Cold', JSON.stringify(P.TEMPERATURES) === JSON.stringify(['Hot', 'Warm', 'Cold']));
  check('temperature: reads lead.temperature', P.leadTemperature({ temperature: 'Hot' }) === 'Hot');
  check('temperature: falls back to the old deal field', P.leadTemperature({ deal: { temperature: 'Cold' } }) === 'Cold');
  check('temperature: new field wins over old', P.leadTemperature({ temperature: 'Warm', deal: { temperature: 'Cold' } }) === 'Warm');
  check('temperature: junk value ignored', P.leadTemperature({ temperature: 'Urgent' }) === '');
  check('temperature: no longer a deal field', !P.DEAL_FIELDS.some(f => f.key === 'temperature'));
  check('keywords: split on commas', JSON.stringify(P.prospectKeywordList({ prospectKeywords: 'Cat, CTL;  trailer ,' })) === JSON.stringify(['Cat', 'CTL', 'trailer']));

  // A config saved before the pipeline existed (Atlanta's status list) heals.
  const old = {
    statuses: ['New', 'Contacted', 'Working', 'Quoted', 'Wants', 'Won', 'Lost', 'Unqualified', 'No Decision', 'On Hold', 'Junk'],
    closedStatuses: ['Won', 'Lost', 'Unqualified', 'No Decision', 'Junk', 'Working'],
    staleness: { enabled: true, thresholds: { New: 24, Pending: 999 } }
  };
  const healed = P.ensurePipelineStatuses(old, { Pending: 168, Prospect: 336 });
  check('heal: adds the pipeline statuses', P.PIPELINE_STATUSES.every(s => healed.statuses.includes(s)), healed.statuses.join(','));
  check('heal: drops the legacy names', ['Contacted', 'Quoted', 'Wants', 'Won', 'No Decision'].every(s => !healed.statuses.includes(s)), healed.statuses.join(','));
  check('heal: keeps a custom status', healed.statuses.includes('On Hold'));
  check('heal: Junk stays last', healed.statuses[healed.statuses.length - 1] === 'Junk');
  check('heal: Completed counts as closed', healed.closedStatuses.includes('Completed'));
  check('heal: Lost is no longer closed (it lives in Prospect)', !healed.closedStatuses.includes('Lost'));
  check('heal: Working can never be closed', !healed.closedStatuses.includes('Working'));
  check('heal: never overwrites an admin threshold', healed.staleness.thresholds.Pending === 999);
  check('heal: adds a missing threshold', healed.staleness.thresholds.Prospect === 336);

  // Who sees what.
  const admin = { id: 'a1', role: 'admin' }, rep = { id: 'r1', role: 'user' };
  const mine = { assignedTo: 'r1' }, second = { assignedTo: 'r2', secondaryAssignedTo: 'r1' };
  const other = { assignedTo: 'r2' }, nobody = { assignedTo: 'u_1' };
  check('admin sees everything', P.isLeadVisibleInStage(other, 'working', admin));
  check('rep sees own lead', P.isLeadVisibleInStage(mine, 'working', rep));
  check('rep sees lead where secondary', P.isLeadVisibleInStage(second, 'completed', rep));
  check('rep does not see another rep\'s lead', !P.isLeadVisibleInStage(other, 'incoming', rep));
  check('rep sees unassigned leads in Incoming', P.isLeadVisibleInStage(nobody, 'incoming', rep));
  check('rep does not see unassigned leads elsewhere', !P.isLeadVisibleInStage(nobody, 'completed', rep));

  // The Sales Submittal.
  const bare = P.validateSalesRequest({});
  check('submittal requires model, value, customer, payment',
    ['model', 'estimatedValue', 'customerName', 'payment'].every(k => k in bare), Object.keys(bare).join(','));
  const cash = { model: 'T66', estimatedValue: '63000', customerName: 'Andrew Doub', payment: 'Cash' };
  check('a cash deal with no trade is valid', Object.keys(P.validateSalesRequest(cash)).length === 0);
  check('trade hours must be a number', 'tradeHours' in P.validateSalesRequest({ ...cash, trade: 'Yes', tradeHours: 'lots' }));
  const byKey = Object.fromEntries(P.SALES_REQUEST_FIELDS.map(f => [f.key, f]));
  check('lender only asked for a loan', P.isFieldShown(byKey.loanLender, { payment: 'Loan' }) && !P.isFieldShown(byKey.loanLender, { payment: 'Cash' }));
  check('payoff fields hidden without a trade', !P.isFieldShown(byKey.payoffNeeded, { trade: 'No' }));
  const pruned = P.pruneHiddenAnswers(P.SALES_REQUEST_FIELDS,
    { ...cash, loanLender: 'Wells Fargo', trade: 'No', payoffNeeded: 'Yes', payoffAmount: '5000' });
  check('switching to Cash drops the lender', pruned.loanLender === '');
  check('no trade drops the payoff chain two levels deep', pruned.payoffNeeded === '' && pruned.payoffAmount === '');
  check('pruning keeps real answers', pruned.model === 'T66' && pruned.payment === 'Cash');
  check('every submittal field has a known section',
    P.SALES_REQUEST_FIELDS.every(f => P.SALES_REQUEST_SECTIONS.includes(f.section)));
  const srKeys = new Set(P.SALES_REQUEST_FIELDS.map(f => f.key));
  check('every showIf points at a real question',
    [...P.SALES_REQUEST_FIELDS, ...P.BACK_OFFICE_FIELDS].every(f => !f.showIf || Object.keys(f.showIf).every(k =>
      srKeys.has(k) || P.BACK_OFFICE_FIELDS.some(b => b.key === k))));
  check('rep and back-office fields do not share keys',
    P.BACK_OFFICE_FIELDS.every(f => !srKeys.has(f.key)));
  check('deal fields offer the tracker\'s machine list', P.DEAL_FIELDS[0].options.length === 8);

  // App.jsx seeds its config from the module rather than a copied list.
  check('DEFAULT_CONFIG.statuses comes from pipeline.js', /statuses: PIPELINE_STATUSES,/.test(app));

  // The email's field list is a hand copy (no shared build) — keys must match.
  const fnSrc = readFileSync(join(root, 'functions/index.js'), 'utf8');
  const block = fnSrc.match(/const SALES_REQUEST_FIELDS = \[([\s\S]*?)\];/);
  const serverKeys = block ? [...block[1].matchAll(/key: '([^']+)'/g)].map(m => m[1]) : [];
  const clientKeys = P.SALES_REQUEST_FIELDS.map(f => f.key);
  check('email and form list the same sales request fields',
    JSON.stringify(serverKeys) === JSON.stringify(clientKeys), `server=[${serverKeys}] client=[${clientKeys}]`);

  // Operations requests (the Smartsheet "Sales Request" form, fields rebuilt
  // from the 3,496-row "Sales Request Completed" export).
  const blankReq = P.validateRequest({});
  check('request requires date, sales person, type, from, date needed',
    ['requestDate', 'salesPerson', 'requestTypes', 'fromLocation', 'dateNeeded'].every(k => k in blankReq), Object.keys(blankReq).join(','));
  const internal = { requestDate: '2026-09-25', salesPerson: 'r1', requestTypes: ['Delivery'], fromLocation: 'M1 (Indy)', toLocation: 'M3 (Indy North)', dateNeeded: '2026-09-30' };
  check('a store-to-store move needs no customer', Object.keys(P.validateRequest(internal)).length === 0);
  const toCust = P.validateRequest({ ...internal, toLocation: 'External Customer' });
  check('a delivery to a customer needs name and address', 'customerName' in toCust && 'customerAddress' in toCust);
  const fromCust = P.validateRequest({ ...internal, fromLocation: 'External Customer', toLocation: 'M1 (Indy)' });
  check('a pick-up from a customer needs a name but not an address', 'customerName' in fromCust && !('customerAddress' in fromCust));
  check('needed-by cannot be before the request date', 'dateNeeded' in P.validateRequest({ ...internal, dateNeeded: '2026-09-01' }));
  const rf = Object.fromEntries(P.REQUEST_FIELDS.map(f => [f.key, f]));
  check('service box shows for Service and Get Ready', P.isRequestFieldShown(rf.serviceRequest, { requestTypes: ['"Get Ready"'] }) && !P.isRequestFieldShown(rf.serviceRequest, { requestTypes: ['Delivery'] }));
  check('parts box shows only for Parts', P.isRequestFieldShown(rf.partsRequest, { requestTypes: ['Parts'] }) && !P.isRequestFieldShown(rf.partsRequest, { requestTypes: ['Delivery'] }));
  check('pruning drops a customer address on an internal move', P.pruneRequest({ ...internal, customerAddress: '1 Main St' }).customerAddress === '');
  check('every branch has a location code', ['Indy', 'Anderson', 'Indy North', 'Ellettsville', 'Columbus'].every(b => P.fromLocationForBranch(b)));
  check('location codes match the form', P.fromLocationForBranch('Columbus') === 'M6 (Columbus)' && P.fromLocationForBranch('Indy North') === 'M3 (Indy North)');
  // Department check-offs.
  check('delivery + service needs rental and service', JSON.stringify(P.departmentsFor(['Delivery', 'Service'])) === JSON.stringify(['rental', 'service']));
  check('get ready is a service job', JSON.stringify(P.departmentsFor(['"Get Ready"'])) === JSON.stringify(['service']));
  check('no check-offs = Open', P.requestStatusFromDone(['Delivery'], {}, 'Open') === 'Open');
  check('some check-offs = In Progress', P.requestStatusFromDone(['Delivery', 'Parts'], { rental: true }, 'Open') === 'In Progress');
  check('all needed check-offs = Completed', P.requestStatusFromDone(['Delivery', 'Parts'], { rental: true, parts: true }, 'In Progress') === 'Completed');
  check('an unneeded department alone does not complete it', P.requestStatusFromDone(['Parts'], { rental: true }, 'Open') === 'In Progress');
  check('unticking reopens a completed request', P.requestStatusFromDone(['Delivery'], { rental: false }, 'Completed') === 'Open');
  check('cancelled stays cancelled', P.requestStatusFromDone(['Delivery'], { rental: true }, 'Cancelled') === 'Cancelled');
  check('rep sees own request', P.isOwnRecordVisible({ salesPerson: 'r1' }, rep) && P.isOwnRecordVisible({ createdBy: 'r1', salesPerson: 'r2' }, rep));
  check('rep does not see others\' records', !P.isOwnRecordVisible({ salesPerson: 'r2', createdBy: 'a1' }, rep));
  check('admin sees all records', P.isOwnRecordVisible({ salesPerson: 'r2' }, admin));
  check('a rep can only cancel an open request', JSON.stringify(P.requestStatusOptionsFor('Open', false)) === JSON.stringify(['Open', 'Cancelled']));
  check('a rep cannot reopen a completed request', JSON.stringify(P.requestStatusOptionsFor('Completed', false)) === JSON.stringify(['Completed']));

  // Dead (Indy's Prospect sheet).
  check('Dead lives under Prospect', st('Dead') === 'prospect');
  check('Working can mark a lead Dead', opts('Prospect').includes('Dead'));

  // Trade-in evaluation.
  const tiBlank = P.validateFields(P.TRADE_IN_FIELDS, {});
  check('trade-in needs make/model/year/serial/hours and all 9 ratings',
    ['make', 'model', 'year', 'serial', 'hours', 'attachmentsIncluded'].every(k => k in tiBlank) && P.TRADE_CONDITIONS.every(c => c.key in tiBlank));
  const tf = Object.fromEntries(P.TRADE_IN_FIELDS.map(f => [f.key, f]));
  check('picking Miscellaneous (multi-select) shows its explain box',
    P.isFieldShown(tf.miscOptions, { machineOptions: ['Cab', 'Miscellaneous'] }) && !P.isFieldShown(tf.miscOptions, { machineOptions: ['Cab'] }));
  check('trade-in hours must be a number', 'hours' in P.validateFields(P.TRADE_IN_FIELDS, { hours: 'lots' }));
  check('ratings are 1-5 or N/A', JSON.stringify(P.RATING_OPTIONS) === JSON.stringify(['1', '2', '3', '4', '5', 'N/A']));
  check('trade-in awaits approval until a manager decides', P.tradeInStatus({}) === 'Awaiting Approval'
    && P.tradeInStatus({ manager: { approved: 'Yes' } }) === 'Approved' && P.tradeInStatus({ manager: { approved: 'No' } }) === 'Declined');

  // Finance (Sales Tracker).
  check('a financed submittal needs a finance deal', P.submittalNeedsFinance({ payment: 'Loan' }) && !P.submittalNeedsFinance({ payment: 'Cash' }));
  const fin = P.financeFromSubmittal({ payment: 'RP', model: 'T66', estimatedValue: '63000', customerName: 'Doub', otherFinancing: 'X' }, null);
  check('finance pre-fills from the submittal', fin.assetToFinance === 'T66' && fin.amount === '63000' && fin.dealType === 'RP Conversion Request');
  check('pre-filled finance deal passes validation', Object.keys(P.validateFields(P.FINANCE_REP_FIELDS, fin)).length === 0);
  check('3-day audit flags Ready to Invoice', P.financeAudit({ admin: { dealStatus: 'Ready to Invoice' }, dealStatusChangedAt: '2026-09-20T10:00:00Z' }, '2026-09-25').length === 1);
  check('3-day audit passes a fresh Ready to Invoice', P.financeAudit({ admin: { dealStatus: 'Ready to Invoice' }, dealStatusChangedAt: '2026-09-24T10:00:00Z' }, '2026-09-25').length === 0);
  check('audit flags docs not sent to lender', P.financeAudit({ admin: { invoicingDate: '2026-09-18' } }, '2026-09-25').length === 1);
  check('funded and declined are closed', ['Invoice-Funded', 'Declined'].every(s => P.FINANCE_CLOSED_STATUSES.includes(s)));

  // The server's copies of the field lists (no shared build) must match.
  for (const [kind, list] of [['requests', P.REQUEST_FIELDS], ['tradeIns', P.TRADE_IN_FIELDS], ['finance', P.FINANCE_REP_FIELDS]]) {
    const m = fnSrc.match(new RegExp(`  ${kind}: \\[([\\s\\S]*?)\\n  \\]`));
    const serverKeys = m ? [...m[1].matchAll(/key: '([^']+)'/g)].map(x => x[1]) : [];
    check(`${kind} email and form list the same fields`, JSON.stringify(serverKeys) === JSON.stringify(list.map(f => f.key)), `server=[${serverKeys}]`);
  }

  // Every email builder functions/index.js calls must exist. One didn't
  // (buildResubmissionEmailHtml) and the try/catch around it hid the error.
  const called  = new Set([...fnSrc.matchAll(/\b(build\w+EmailHtml)\(/g)].map(m => m[1]));
  const defined = new Set([...fnSrc.matchAll(/function (build\w+EmailHtml)\(/g)].map(m => m[1]));
  const missing = [...called].filter(n => !defined.has(n));
  check('every email builder that is called is defined', missing.length === 0, missing.join(', '));
}

// ---- Attachments ------------------------------------------------------------
{
  const P = await import('../src/lib/pipeline.js');
  const f = (name, type, size = 1000) => ({ name, type, size });
  check('pdf accepted',               P.checkAttachment(f('quote.pdf', 'application/pdf')) === null);
  check('photo accepted',             P.checkAttachment(f('IMG_1.HEIC', 'image/heic')) === null);
  check('xlsx with no browser type falls back to extension', P.attachmentContentType(f('deal.xlsx', '')) === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  check('xlsx with no type accepted', P.checkAttachment(f('deal.xlsx', '')) === null);
  check('exe rejected',               P.checkAttachment(f('setup.exe', 'application/x-msdownload')) !== null);
  check('empty file rejected',        P.checkAttachment(f('a.pdf', 'application/pdf', 0)) !== null);
  check('over 25 MB rejected',        P.checkAttachment(f('big.pdf', 'application/pdf', P.ATTACHMENT_MAX_BYTES + 1)) !== null);
  check('safeFileName strips path and odd characters', !/[\/\\#?%]/.test(P.safeFileName('..\\a/b#c?d%e.pdf')) && P.safeFileName('..\\a/b#c?d%e.pdf').endsWith('.pdf'));
  check('safeFileName never empty',   P.safeFileName('').length > 0);
  check('formatBytes',                P.formatBytes(2048) === '2 KB' || P.formatBytes(2048) === '2.0 KB');

  // storage.rules must accept the same types the client lets through.
  const rules = readFileSync(join(root, 'storage.rules'), 'utf8');
  const m = rules.match(/contentType\.matches\('([^']+)'\)/);
  check('storage.rules has a content-type check', !!m);
  if (m) {
    const re = new RegExp(m[1]);
    const types = ['application/pdf', 'image/jpeg', 'image/heic', 'text/csv', 'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.ms-excel'];
    const drift = types.filter(t => P.ATTACHMENT_TYPE_PATTERN.test(t) !== re.test(t));
    check('storage.rules and client agree on file types', drift.length === 0, drift.join(', '));
    check('storage.rules rejects executables', !re.test('application/x-msdownload'));
  }
  check('storage.rules size cap matches client', rules.includes(String(P.ATTACHMENT_MAX_BYTES)) || rules.includes('25 * 1024 * 1024'));
  const fb = JSON.parse(readFileSync(join(root, 'firebase.json'), 'utf8'));
  check('firebase.json points at storage.rules', fb.storage?.rules === 'storage.rules');
  // `attachments` holds uploaded files on every record; a form field with that
  // key gets overwritten by the first upload (it happened on trade-ins).
  const lists = { SALES_REQUEST_FIELDS: P.SALES_REQUEST_FIELDS, BACK_OFFICE_FIELDS: P.BACK_OFFICE_FIELDS, DEAL_FIELDS: P.DEAL_FIELDS,
    REQUEST_FIELDS: P.REQUEST_FIELDS, TRADE_IN_FIELDS: P.TRADE_IN_FIELDS, TRADE_IN_MANAGER_FIELDS: P.TRADE_IN_MANAGER_FIELDS,
    FINANCE_REP_FIELDS: P.FINANCE_REP_FIELDS, FINANCE_ADMIN_FIELDS: P.FINANCE_ADMIN_FIELDS };
  const clash = Object.entries(lists).filter(([, l]) => (l || []).some(f => f.key === 'attachments')).map(([n]) => n);
  check('no form field is keyed `attachments`', clash.length === 0, clash.join(', '));
}

// ---- Status renames ---------------------------------------------------------
{
  const P = await import('../src/lib/pipeline.js');
  check('rename: Want -> Wanted', P.renamedStatus('Want') === 'Wanted');
  check('rename: old submittal statuses -> Completed', P.renamedStatus('Sales Request') === 'Completed' && P.renamedStatus('Sales Submittal') === 'Completed');
  check('rename: Cancelled -> Lost', P.renamedStatus('Cancelled') === 'Lost');
  check('rename: Qualified -> Working; others unchanged', P.renamedStatus('Qualified') === 'Working' && P.renamedStatus('Working') === 'Working');
  const healed = P.ensurePipelineStatuses({ statuses: ['New', 'Want', 'Sales Submittal', 'Custom'], closedStatuses: [], staleness: { thresholds: { Want: 200, 'Sales Submittal': 48 } } });
  check('rename: Settings drops old names, keeps custom ones', !healed.statuses.includes('Want') && !healed.statuses.includes('Sales Submittal') && healed.statuses.includes('Wanted') && healed.statuses.includes('Custom'), healed.statuses.join(','));
  check('rename: a threshold set under the old name carries over', healed.staleness.thresholds.Wanted === 200 && !('Want' in healed.staleness.thresholds));
  check('rename: a renamed-to-closed threshold is dropped (Completed is never stale)', !('Completed' in healed.staleness.thresholds) && !('Sales Submittal' in healed.staleness.thresholds));
}

// ---- Global search ---------------------------------------------------------
{
  const G = await import('../src/lib/search.js');
  const leads = [
    { id: '1', customerName: 'Dana Miller', companyName: 'Miller Excavating', phone: '(317) 555-0104', contactEmail: 'dana@miller.com', zip: '46225', createdDate: '2026-09-01' },
    { id: '2', customerName: 'Sam Danaher', companyName: '', phone: '317-555-0199', contactEmail: 'sam@ex.com', zip: '47401', createdDate: '2026-09-20' },
    { id: '3', customerName: 'José Ortega', companyName: 'Ortega Lawn', phone: '', contactEmail: '', zip: '46075', createdDate: '2026-08-01' },
  ];
  const ids = (xs) => xs.map(x => x.id).join(',');
  check('search: name prefix ranks first', ids(G.searchLeads(leads, 'dana')) === '1,2', ids(G.searchLeads(leads, 'dana')));
  check('search: phone digits ignore formatting', ids(G.searchLeads(leads, '3175550104')) === '1');
  check('search: partial phone', ids(G.searchLeads(leads, '555-0199')) === '2');
  check('search: every word must match', ids(G.searchLeads(leads, 'miller excav')) === '1' && G.searchLeads(leads, 'miller ortega').length === 0);
  check('search: accents ignored', ids(G.searchLeads(leads, 'jose')) === '3');
  check('search: zip', ids(G.searchLeads(leads, '47401')) === '2');
  check('search: empty query finds nothing', G.searchLeads(leads, '   ').length === 0);
  check('search: trade-in by serial', G.searchTradeIns([{ id: 't', serial: 'B7E811386', make: 'Bobcat' }], 'b7e811').length === 1);
  check('search: request by customer', G.searchRequests([{ id: 'r', customerName: 'Greenfield Street Dept', requestTypes: ['Delivery'] }], 'greenfield').length === 1);
  check('search: finance by lender', G.searchFinance([{ id: 'f', customerName: 'X', admin: { lenderName: 'Wells Fargo' } }], 'wells').length === 1);
  check('search: caps results', G.searchLeads(Array.from({ length: 20 }, (_, i) => ({ id: String(i), customerName: 'Pat ' + i })), 'pat').length === 8);
}

// ---- Zapier intake rules ---------------------------------------------------
{
  const { createRequire } = await import('node:module');
  const R = createRequire(import.meta.url)('../functions/intakeRules.js');
  const branches = ['Anderson', 'Columbus', 'Ellettsville', 'Indy', 'Indy North'];
  check('intake: branch matched ignoring case/space', R.canonical('indy  north', branches) === 'Indy North' && R.canonical('INDY', branches) === 'Indy');
  check('intake: "Indy" does not become "Indy North"', R.canonical('Indy', branches) === 'Indy');
  check('intake: unknown branch kept as sent', R.canonical(' Fishers ', branches) === 'Fishers');
  check('intake: empty stays empty', R.canonical(undefined, branches) === '');
  check('intake: status is always New', R.intakeStatus() === 'New');
  check('intake: missing source files as Internet', R.intakeSource('', ['Internet']) === 'Internet' && R.intakeSource(undefined, []) === 'Internet');
  check('intake: source matched to Settings spelling', R.intakeSource('gravity forms', ['Gravity Forms']) === 'Gravity Forms');
  check('intake: default source is one of the app defaults', ['Internet'].every(x => R.DEFAULT_SOURCE === x));
  const closed = R.closedStatusesFrom({ closedStatuses: ['Lost'] });
  check('intake: closed list covers the pipeline even with old Settings', ['Completed', 'Lost', 'Dead', 'Unqualified', 'Cancelled'].every(x => closed.includes(x)));
  check('intake: repeat joins an open lead', R.canLinkResubmission({ status: 'Working' }, closed) && R.canLinkResubmission({ status: 'Wanted' }, closed));
  check('intake: a prospect reaching out again gets a fresh lead', !R.canLinkResubmission({ status: 'Prospect' }, closed));
  check('intake: repeat never joins a closed lead', !R.canLinkResubmission({ status: 'Completed' }, closed) && !R.canLinkResubmission({ status: 'Dead' }, closed));
  check('intake: repeat spam stays in Junk', R.canLinkResubmission({ status: 'Junk' }, closed));
  check('intake: every pipeline closed status is covered', ['Completed', 'Lost', 'Unqualified', 'Dead', 'Cancelled'].every(x => R.CLOSED_STATUSES.includes(x)));
  const fnSrc = readFileSync(join(root, 'functions/index.js'), 'utf8');
  check('intake: the endpoint uses the rules', /intakeStatus\(\)/.test(fnSrc) && /closedStatusesFrom\(appConfig\)/.test(fnSrc) && !/'Google Sheet'/.test(fnSrc));
}

// ---- Lead routing (Oct 2026: branch manager, ZIP splits, shared areas) ----
{
  const { createRequire } = await import('node:module');
  const R = createRequire(import.meta.url)('../functions/routingRules.js');
  const cfg = {
    branches: ['Anderson', 'Columbus', 'Ellettsville', 'Indy', 'Indy North'],
    branchManagers: { Anderson: 'jack', Indy: 'rob', 'Indy North': 'nate' },
    leadRouting: {
      'Anderson::Parts': { primaryUserId: 'melvin', backupUserId: 'gary', cc1: 'x@ex.com' },
      'Anderson::Sales': { primaryUserId: 'michel', zipSplits: [{ userId: 'michel', zips: '46011, 46012' }, { userId: 'max', zips: '460' }] },
      'Indy::Sales': { primaryUserId: 'drew' },
      'Indy North::Sales': { primaryUserId: 'todd', zipSplits: [{ userId: 'chris', zips: '46077, 46250' }] }
    },
    sharedAreas: [{ name: 'Marion County', branches: ['Indy', 'Indy North'], zips: R.MARION_COUNTY_ZIPS.join(', ') }]
  };
  const plan = (o) => R.planRouting(cfg, o);
  check('zip: exact and prefix', R.zipMatches('46011', '46011') && R.zipMatches('46099', '460') && !R.zipMatches('46199', '460'));
  check('zip: ZIP+4 and junk handled', R.zipMatches('46011-1234', '46011') && !R.zipMatches('', '460') && !R.zipMatches('abc', '460'));
  let p = plan({ branch: 'Anderson', department: 'Parts', zip: '46011' });
  check('routing: dept person assigned, backup second', p.matched && p.assigneeId === 'melvin' && p.backupId === 'gary');
  check('routing: branch manager copied', p.branchManagerId === 'jack' && p.ccEmails.includes('x@ex.com'));
  p = plan({ branch: 'Anderson', department: 'Sales', zip: '46011' });
  check('routing: first matching ZIP split wins', p.assigneeId === 'michel' && p.via === 'zip');
  p = plan({ branch: 'Anderson', department: 'Sales', zip: '46040' });
  check('routing: prefix split', p.assigneeId === 'max' && p.via === 'zip');
  p = plan({ branch: 'Anderson', department: 'Sales', zip: '47401' });
  check('routing: no split match falls back to primary', p.assigneeId === 'michel' && p.via === 'primary');
  p = plan({ branch: '', department: 'Sales', zip: '46040' });
  check('routing: no branch, ZIP split supplies it', p.matched && p.branch === 'Anderson' && p.assigneeId === 'max');
  check('routing: no branch and no claiming split = unrouted', plan({ branch: '', department: 'Sales', zip: '47401' }).reason === 'no-branch');
  p = plan({ branch: 'Indy', department: 'Sales', zip: '46250' });
  check('routing: Marion County Indy sales lead also goes to the Indy North ZIP rep', p.assigneeId === 'drew' && JSON.stringify(p.partnerIds) === JSON.stringify(['chris']));
  p = plan({ branch: 'Indy North', department: 'Sales', zip: '46201' });
  check('routing: Marion County Indy North lead also goes to Indy', p.assigneeId === 'todd' && JSON.stringify(p.partnerIds) === JSON.stringify(['drew']));
  check('routing: outside Marion County, no partner', plan({ branch: 'Indy', department: 'Sales', zip: '46143' }).partnerIds.length === 0);
  check('routing: shared area is sales only', plan({ branch: 'Indy', department: 'Parts', zip: '46201' }).partnerIds.length === 0);
  const withPartsSplit = { ...cfg, leadRouting: { ...cfg.leadRouting, 'Anderson::Parts': { primaryUserId: 'melvin', zipSplits: [{ userId: 'zed', zips: '460' }] } } };
  check('routing: ZIP splits ignored for non-sales departments', R.planRouting(withPartsSplit, { branch: 'Anderson', department: 'Parts', zip: '46011' }).assigneeId === 'melvin');
  check('routing: no branch + parts lead is not placed by ZIP', R.planRouting(withPartsSplit, { branch: '', department: 'Parts', zip: '46011' }).reason === 'no-branch');
  check('routing: "sales" in any case counts as Sales', R.planRouting(cfg, { branch: 'Anderson', department: 'SALES', zip: '46040' }).assigneeId === 'max');
  check('routing: case-insensitive department', plan({ branch: 'Anderson', department: 'parts', zip: '' }).assigneeId === 'melvin');
  const unrouted = plan({ branch: 'Indy', department: 'Service', zip: '' });
  check('routing: unrouted lead still names its branch manager', !unrouted.matched && unrouted.reason === 'no-routing-entry' && unrouted.branchManagerId === 'rob');
  check('routing: Marion County list has 56 ZIPs incl. Beech Grove', R.MARION_COUNTY_ZIPS.length === 56 && R.MARION_COUNTY_ZIPS.includes('46107'));
  const appSrc = readFileSync(join(root, 'src/App.jsx'), 'utf8');
  const m = appSrc.match(/const MARION_COUNTY_ZIPS = '([^']+)'/);
  check('routing: Settings and server Marion County lists match', !!m && m[1].split(/,\s*/).join(',') === R.MARION_COUNTY_ZIPS.join(','));
}

// ---- Daily reminders ---------------------------------------------------------
{
  const { createRequire } = await import('node:module');
  const M = createRequire(import.meta.url)('../functions/reminderRules.js');
  const now = Date.parse('2026-10-29T13:00:00Z');
  const ago = (d) => new Date(now - d * 86400e3).toISOString();
  check('contact: assigned New lead from yesterday', M.needsContactReminder({ status: 'New', assignedTo: 'r1', dateAssigned: ago(1) }, now));
  check('contact: not the day it was assigned', !M.needsContactReminder({ status: 'New', assignedTo: 'r1', dateAssigned: ago(0.2) }, now));
  check('contact: not unassigned', !M.needsContactReminder({ status: 'New', assignedTo: 'u_1', dateAssigned: ago(3) }, now));
  check('contact: stops once it leaves New', !M.needsContactReminder({ status: 'Working', assignedTo: 'r1', dateAssigned: ago(3) }, now));
  check('follow-up: 30 days after completion', M.needsFollowUpReminder({ status: 'Completed', assignedTo: 'r1', completedAt: ago(30.2) }, now));
  check('follow-up: not at 29 days', !M.needsFollowUpReminder({ status: 'Completed', assignedTo: 'r1', completedAt: ago(29) }, now));
  check('follow-up: not old deals (45+ days)', !M.needsFollowUpReminder({ status: 'Completed', assignedTo: 'r1', completedAt: ago(200) }, now));
  check('follow-up: only once', !M.needsFollowUpReminder({ status: 'Completed', assignedTo: 'r1', completedAt: ago(31), followUpReminderSentAt: ago(1) }, now));
  check('follow-up: falls back to statusChangedAt', M.needsFollowUpReminder({ status: 'Completed', assignedTo: 'r1', statusChangedAt: ago(32) }, now));
  const g = M.groupByAssignee([{ id: 'a', assignedTo: 'r1' }, { id: 'b', assignedTo: 'r2' }, { id: 'c', assignedTo: 'r1' }]);
  check('reminders: one email per rep', g.r1.length === 2 && g.r2.length === 1);
  const fn = readFileSync(join(root, 'functions/index.js'), 'utf8');
  check('reminders: scheduled weekdays 8am Indianapolis', /schedule: '0 8 \* \* 1-5'/.test(fn) && /timeZone: 'America\/Indiana\/Indianapolis'/.test(fn));
}

// ---- Prospect tags -------------------------------------------------------------
{
  const P = await import('../src/lib/pipeline.js');
  const G = await import('../src/lib/search.js');
  const l = { prospectKeywords: 'ctl, cat, needs trailer', deal: { machines: ['Compact Track Loader', 'Mini Excavator', 'Other'] } };
  check('tags: typed + Deal machines, deduped, standard spelling', JSON.stringify(P.prospectTags(l)) === JSON.stringify(['CTL', 'Cat', 'needs trailer', 'Mini Ex']), JSON.stringify(P.prospectTags(l)));
  check('tags: a Deal machine alone files under its tag', JSON.stringify(P.prospectTags({ deal: { machines: ['Skid Steer Loader'] } })) === JSON.stringify(['SSL']));
  check('tags: filter needs every selected tag, any case', P.hasAllTags(l, ['ctl', 'MINI EX']) && !P.hasAllTags(l, ['CTL', 'SSL']) && P.hasAllTags(l, []));
  check('tags: suggestion chip toggles on and off', P.toggleKeyword('Cat', 'CTL') === 'Cat, CTL' && P.toggleKeyword('Cat, ctl', 'CTL') === 'Cat');
  check('tags: search finds a prospect by machine tag', G.searchLeads([{ id: 'x', customerName: 'Zed', deal: { machines: ['Compact Track Loader'] } }], 'ctl').length === 1);
}

// ---- To Do hub ------------------------------------------------------------------
{
  const T = await import('../src/lib/todo.js');
  const today = '2026-10-29', now = Date.parse('2026-10-29T14:00:00');
  const ago = (d) => new Date(now - d * 86400e3).toISOString();
  const sr = (o = {}) => ({ model: 'T76', payment: 'Cash', submittedAt: ago(2), status: 'Open', ...o });
  const leads = [
    { id: 'f1', status: 'Working', assignedTo: 'r1', customerName: 'Due Today', followUp: { date: today, note: 'call back' } },
    { id: 'f2', status: 'Prospect', assignedTo: 'r1', customerName: 'Overdue', followUp: { date: '2026-10-20' } },
    { id: 'f3', status: 'Working', assignedTo: 'r1', customerName: 'Future', followUp: { date: '2026-11-05' } },
    { id: 'c1', status: 'New', assignedTo: 'r1', customerName: 'Uncontacted', dateAssigned: ago(2) },
    { id: 'c2', status: 'New', assignedTo: 'r1', customerName: 'Just assigned', dateAssigned: ago(0.1) },
    { id: 'w1', status: 'Working', assignedTo: 'r1', customerName: 'Past deadline', workingUntil: ago(1) },
    { id: 'p1', status: 'Completed', assignedTo: 'r1', customerName: 'Cash deal', salesRequest: sr(), attachments: [{ docType: 'purchaseAgreement', name: 'pa.pdf' }] },
    { id: 'p2', status: 'Completed', assignedTo: 'r1', customerName: 'Loan deal', salesRequest: sr({ payment: 'Loan', docs: { customerId: { receivedAt: ago(1) } } }) },
    { id: 'p3', status: 'Completed', assignedTo: 'r1', customerName: 'Done paperwork', salesRequest: sr({ status: 'Complete' }) },
    { id: 's1', status: 'Completed', assignedTo: 'r1', customerName: 'Month ago', completedAt: ago(35) },
    { id: 's2', status: 'Completed', assignedTo: 'r1', customerName: 'Checked in', completedAt: ago(35), postSaleFollowUpDoneAt: ago(1) },
    { id: 'o1', status: 'New', assignedTo: 'r2', customerName: 'Other rep', dateAssigned: ago(3) },
    { id: 'j1', status: 'Junk', assignedTo: 'r1', customerName: 'Junk', followUp: { date: today } }
  ];
  const records = {
    tradeIns: [{ id: 't1', make: 'Kubota', salesPerson: 'r1' }, { id: 't2', make: 'Cat', manager: { approved: 'Yes' } }],
    requests: [{ id: 'q1', status: 'Open', dateNeeded: '2026-10-28', requestTypes: ['Delivery'] }, { id: 'q2', status: 'Open', dateNeeded: '2026-11-10' }, { id: 'q3', status: 'Completed', dateNeeded: '2026-10-01' }],
    finance: [{ id: 'fn1', admin: { dealStatus: 'Ready to Invoice' }, dealStatusChangedAt: ago(6) }]
  };
  const mine = T.buildTodos({ leads, records, repId: 'r1', backOffice: false, today, now });
  const ids = (sec) => mine.filter(i => i.section === sec).map(i => i.leadId || i.recordId).join(',');
  check('todo: follow-ups due today and overdue, not future or junk', ids('followup') === 'f2,f1', ids('followup'));
  check('todo: overdue follow-up is flagged', mine.find(i => i.id === 'followup:f2').overdue && !mine.find(i => i.id === 'followup:f1').overdue);
  check('todo: every New lead is there to process from day one, until processed', ids('process').split(',').sort().join(',') === 'c1,c2', ids('process'));
  check('todo: the working deadline is retired', !mine.some(i => i.section === 'deadline' || i.section === 'contact'));
  check('todo: missing paperwork on open submittals only', ids('paperwork') === 'p1,p2' || ids('paperwork') === 'p2,p1', ids('paperwork'));
  const p1 = mine.find(i => i.id === 'paperwork:p1'), p2 = mine.find(i => i.id === 'paperwork:p2');
  check('todo: cash deal needs no credit app; uploaded doc counts', JSON.stringify(p1.missing) === JSON.stringify(['customerId', 'delivery']), JSON.stringify(p1.missing));
  check('todo: financed deal needs credit app; paper tick counts', JSON.stringify(p2.missing) === JSON.stringify(['purchaseAgreement', 'creditApp', 'delivery']), JSON.stringify(p2.missing));
  check('todo: 30-day check-in until marked done', ids('postsale') === 's1');
  check('todo: a rep never sees back office or other reps', !mine.some(i => ['submittal', 'tradein', 'request', 'finance'].includes(i.section)) && !mine.some(i => i.leadId === 'o1'));
  const admin = T.buildTodos({ leads, records, repId: 'admin', backOffice: true, today, now });
  const aids = (sec) => admin.filter(i => i.section === sec).map(i => i.leadId || i.recordId).sort().join(',');
  check('todo: back office open submittals', aids('submittal') === 'p1,p2', aids('submittal'));
  check('todo: trade-ins awaiting approval', aids('tradein') === 't1');
  check('todo: requests due or overdue, open only', aids('request') === 'q1');
  check('todo: finance is hidden', !admin.some(i => i.section === 'finance'));
  const every = T.buildTodos({ leads, records, repId: '*', today, now });
  check('todo: every rep includes others', every.some(i => i.leadId === 'o1'));
  check('todo: sections in order', JSON.stringify([...new Set(mine.map(i => i.section))]) === JSON.stringify(['process', 'followup', 'paperwork', 'postsale']), JSON.stringify([...new Set(mine.map(i => i.section))]));
  check('todo: due labels', T.dueLabel(today, today) === 'Today' && T.dueLabel('2026-10-28', today) === 'Yesterday' && T.dueLabel('2026-10-26', today) === '3 days overdue' && T.dueLabel('2026-10-30', today) === 'Tomorrow');
  const { createRequire } = await import('node:module');
  const M = createRequire(import.meta.url)('../functions/reminderRules.js');
  check('email: follow-up date due today or earlier', M.followUpDateDue({ status: 'Working', assignedTo: 'r1', followUp: { date: '2026-10-29' } }, '2026-10-29') && !M.followUpDateDue({ status: 'Working', assignedTo: 'r1', followUp: { date: '2026-10-30' } }, '2026-10-29'));
  check('email: Indianapolis date', M.indyToday(Date.parse('2026-10-30T02:00:00Z')) === '2026-10-29');
}

/* ---------- self-repair loop (functions/selfRepairRules.js) ---------- */
{
  const { createRequire } = await import('node:module');
  const S = createRequire(import.meta.url)('../functions/selfRepairRules.js');
  const fnSrc = readFileSync(join(root, 'functions/index.js'), 'utf8');

  // Triage
  check('repair: offline blips are noise', S.isNoise('TypeError: Failed to fetch') && S.isNoise('FirebaseError: client is offline'));
  check('repair: extension errors are noise', S.isNoise('x is undefined', 'at foo (chrome-extension://abc/content.js:1:1)'));
  check('repair: real errors are not noise', !S.isNoise("Cannot read properties of undefined (reading 'status')", 'at LeadsView (App.jsx:10:2)'));
  check('repair: ids, numbers and quotes normalised', S.normalizeMessage('Lead "abc" 123 not found for bob@x.com at https://a.b/c') === 'Lead <str> <n> not found for <email> at <url>', S.normalizeMessage('Lead "abc" 123 not found for bob@x.com at https://a.b/c'));
  const a = S.fingerprint({ source: 'server', tag: 'intake', message: 'Lead q9w8e7r6t5y4u3i2 failed (3 tries)', stack: 'Error\n    at resolveLeadRouting (/workspace/index.js:612:11)' });
  const b = S.fingerprint({ source: 'server', tag: 'intake', message: 'Lead zz9988776655443322 failed (5 tries)', stack: 'Error\n    at resolveLeadRouting (/workspace/index.js:640:3)' });
  const c = S.fingerprint({ source: 'server', tag: 'reminders', message: 'Lead q9w8e7r6t5y4u3i2 failed (3 tries)', stack: '' });
  check('repair: same bug, same fingerprint', a === b, `${a} ${b}`);
  check('repair: different tag, different fingerprint', a !== c);
  check('repair: client fingerprint survives a redeploy',
    S.fingerprint({ source: 'client', message: 'x is undefined', stack: 'at Xe (https://h/assets/index-B1x9Qa7c.js:41:2318)' }) ===
    S.fingerprint({ source: 'client', message: 'x is undefined', stack: 'at Qr (https://h/assets/index-Zz88Kq1d.js:44:10)' }));
  check('repair: tag from "[tag]" prefix', S.tagOf('[intake] Routing lookup failed') === 'intake' && S.tagOf('plain') === '');
  check('repair: fingerprint is a safe doc id', /^[a-z]+-[a-z0-9]+$/.test(a), a);

  // Hand-off decisions
  const today = '2026-10-29';
  check('repair: one-off error waits', S.issueDecision({ kind: 'code', count: 1 }, {}, today).file === false);
  check('repair: repeat error goes to the agent', JSON.stringify(S.issueDecision({ kind: 'code', count: 2 }, {}, today)) === JSON.stringify({ file: true, ai: true, reason: 'code-error' }));
  check('repair: daily cap files without the agent', JSON.stringify(S.issueDecision({ kind: 'code', count: 5 }, { day: today, aiIssuesFiled: 3 }, today)) === JSON.stringify({ file: true, ai: false, reason: 'daily-ai-cap' }));
  check('repair: cap resets the next day', S.issueDecision({ kind: 'code', count: 5 }, { day: '2026-10-28', aiIssuesFiled: 3 }, today).ai === true);
  check('repair: config problems never go to the agent', JSON.stringify(S.issueDecision({ kind: 'config', count: 1 }, {}, today)) === JSON.stringify({ file: true, ai: false, reason: 'config-needs-human' }));
  check('repair: not filed twice', S.issueDecision({ kind: 'code', count: 9, issueNumber: 4, status: 'open' }, {}, today).file === false);
  const now = Date.parse('2026-10-29T12:00:00Z');
  check('repair: quiet a week resolves', S.shouldResolve({ status: 'open', lastSeen: '2026-10-21T12:00:00Z' }, now) && !S.shouldResolve({ status: 'open', lastSeen: '2026-10-25T12:00:00Z' }, now));
  const act = (inc, opts) => S.incidentAction(inc, {}, today, now, opts).action;
  check('repair: muted incidents are left alone', act({ status: 'muted', kind: 'code', count: 9 }) === 'mute');
  check('repair: recurrence reopens the issue', act({ status: 'open', kind: 'code', count: 9, issueNumber: 7, reopened: true, lastSeen: '2026-10-29T11:00:00Z' }) === 'reopen');
  check('repair: health incident resolves when the check stops failing',
    act({ status: 'open', source: 'health', checkId: 'fn-intake', kind: 'config', issueNumber: 3 }, { failingHealthIds: [] }) === 'resolve' &&
    act({ status: 'open', source: 'health', checkId: 'fn-intake', kind: 'config', issueNumber: 3 }, { failingHealthIds: ['fn-intake'] }) === 'none');
  check('repair: new health problem is filed', act({ status: 'open', source: 'health', checkId: 'x', kind: 'config', count: 1 }, { failingHealthIds: ['x'] }) === 'file');

  // Probes — the Oct 2026 welcome-email outage looked like this.
  const googleHtml = '<html><head><title>401 Unauthorized</title></head><body>Your client does not have permission</body></html>';
  check('repair: running callable = ok', S.callableProbeResult(401, 'application/json', '{"error":{"message":"Sign in first.","status":"UNAUTHENTICATED"}}').ok);
  check('repair: missing invoker permission detected', S.callableProbeResult(403, 'text/html', googleHtml).problem === 'not-invokable' && S.callableProbeResult(401, 'text/html', googleHtml).problem === 'not-invokable');
  check('repair: undeployed callable detected', S.callableProbeResult(404, 'text/html', 'Not Found').problem === 'not-deployed');
  check('repair: intake answering 401 JSON = ok', S.httpProbeResult(401, 'application/json; charset=utf-8', '{"ok":false,"error":"Unauthorized"}').ok);
  check('repair: intake blocked by Google detected', S.httpProbeResult(403, 'text/html', googleHtml).problem === 'not-invokable');
  check('repair: invoker fix names the service in lower case', S.FIX_FOR['not-invokable']('sendWelcomeEmail', 'us-south1').includes('gcloud run services add-iam-policy-binding sendwelcomeemail --region=us-south1'));
  const exported = [...fnSrc.matchAll(/^exports\.(\w+) = (onRequest|onCall)\(/gm)].map(m => m[1]).sort();
  const probed = S.PROBES.map(p => p.name).sort();
  check('repair: every HTTP function is probed', JSON.stringify(exported) === JSON.stringify(probed), `exported ${exported} vs probed ${probed}`);
  for (const p of S.PROBES) {
    const m = fnSrc.match(new RegExp(`exports\\.${p.name} = on\\w+\\(\\s*\\{[^]*?region: '([\\w-]+)'`));
    check(`repair: probe region for ${p.name}`, m && m[1] === p.region, m ? m[1] : 'no region');
  }
  check('repair: status is the worst failing check', S.healthStatus([{ ok: true }]) === 'ok' && S.healthStatus([{ ok: false, severity: 'warning' }]) === 'warning' && S.healthStatus([{ ok: false, severity: 'warning' }, { ok: false, severity: 'error' }]) === 'error');
  check('repair: alert only when the failing set changes', S.alertKey([{ id: 'b', ok: false }, { id: 'a', ok: false }, { id: 'c', ok: true }]) === 'a,b');

  // Config checks
  const users = [{ id: 'u_1' }, { id: 'drew', name: 'Drew' }, { id: 'todd', name: 'Todd', onLeaveOfAbsence: true }];
  const good = { notifications: { newLeadEmails: ['a@b.com'], salesRequestEmails: ['c@d.com'] }, leadRouting: { 'Indy::Sales': { primaryUserId: 'drew' } }, branchManagers: { Indy: 'drew' } };
  check('repair: complete config passes', S.configChecks(good, users).length === 0, JSON.stringify(S.configChecks(good, users)));
  check('repair: unsaved settings caught', S.configChecks({}, users)[0].id === 'config-missing');
  const bad = { notifications: {}, leadRouting: { 'Indy::Sales': { primaryUserId: 'gone', zipSplits: [{ userId: 'todd', zips: '462' }] } }, branchManagers: { Columbus: 'nobody' } };
  const ids = S.configChecks(bad, [{ id: 'drew' }, users[2]]).map(x => x.id);
  check('repair: config problems found', ['u1-missing', 'no-new-lead-recipients', 'no-submittal-recipients', 'routing-missing-Indy::Sales-Local Primary', 'routing-leave-Indy::Sales-ZIP split rep', 'manager-missing-Columbus'].every(i => ids.includes(i)), ids.join(' '));
  check('repair: switched-off new lead alerts need no list', !S.configChecks({ ...good, notifications: { newLeadAlertsEnabled: false, salesRequestEmails: ['c@d.com'] } }, users).length);

  // New-error alert emails
  check('repair: alert once when an error first gets an issue', S.errorAlertKind({ source: 'server', kind: 'code', count: 2 }, 'file') === 'new' && S.errorAlertKind({ source: 'server', count: 2, alertedAt: 'x' }, 'file') === '');
  check('repair: alert when an error comes back', S.errorAlertKind({ source: 'client', issueNumber: 4, reopened: true }, 'reopen') === 'back' && S.errorAlertKind({ source: 'client', resolvedAt: 'x', count: 3 }, 'file') === 'back');
  check('repair: health problems use their own alert', S.errorAlertKind({ source: 'health', kind: 'config' }, 'file') === '');
  check('repair: no alert for waiting or resolving', S.errorAlertKind({ source: 'server', count: 1 }, 'none') === '' && S.errorAlertKind({ source: 'server' }, 'resolve') === '');
  check('repair: alert subjects', S.errorAlertSubject([{ alertKind: 'new' }]) === 'LMT: 1 new error found' && S.errorAlertSubject([{ alertKind: 'new' }, { alertKind: 'back' }]) === 'LMT: 2 new errors found (1 came back)' && S.errorAlertSubject([{ alertKind: 'back' }]) === 'LMT: an error came back');

  // Issue text
  const inc = { id: 'client-abc', source: 'client', kind: 'code', message: "Cannot read properties of undefined (reading 'status')", stack: 'at Xe (index.js:1:2)', count: 3, firstSeen: 'f', lastSeen: 'l', build: 'abc123', view: 'stage-incoming' };
  check('repair: title says where', S.issueTitle(inc).startsWith('[auto] App: Cannot read'));
  const body = S.issueBody(inc, { ai: true });
  check('repair: agent body carries the guard rails', body.includes('Never edit `.github/`') && body.includes('Fixes #') && body.includes('`abc123`') && body.includes('scripts/map-stack.mjs'));
  check('repair: capped body explains how to start the agent', S.issueBody(inc, { ai: false }).includes('Add the `auto-repair` label'));
  check('repair: config body is not for the agent', S.issueBody({ ...inc, kind: 'config', source: 'health' }, { ai: false }).includes('not sent to the repair agent'));
}

/* ---------- Module access: Lead Management vs Telematics (Nov 2026) ---------- */
{
  const A = await import('../src/lib/access.js');
  const admin = { id: 'a', role: 'admin', leadAccess: false, telematicsAccess: false };
  const rep = { id: 'r', role: 'user' };                                   // an account from before the switches
  const both = { id: 'b', role: 'user', telematicsAccess: true };
  const tele = { id: 't', role: 'user', leadAccess: false, telematicsAccess: true };
  const none = { id: 'n', role: 'user', leadAccess: false };
  const sys = { id: 'u_1', isSystem: true };
  const ADMIN_ONLY = ['reports', 'users', 'settings'];

  check('access: admins always have both modules', A.hasLeadAccess(admin) && A.hasTelematicsAccess(admin));
  check('access: existing accounts keep lead access, no telematics', A.hasLeadAccess(rep) && !A.hasTelematicsAccess(rep));
  check('access: telematics-only has no lead access', !A.hasLeadAccess(tele) && A.hasTelematicsAccess(tele));
  check('access: nobody signed in / system user has nothing', !A.hasLeadAccess(null) && !A.hasTelematicsAccess(null) && !A.hasLeadAccess(sys) && !A.hasTelematicsAccess(sys));
  check('access: telematics-only cannot open a lead view', !A.canOpenView('stage-incoming', tele, ADMIN_ONLY) && !A.canOpenView('todo', tele, ADMIN_ONLY) && !A.canOpenView('submittals', tele, ADMIN_ONLY));
  check('access: telematics-only opens the code list', A.canOpenView(A.TELEMATICS_CODES_VIEW, tele, ADMIN_ONLY));
  check('access: a rep cannot open telematics unless switched on', !A.canOpenView(A.TELEMATICS_CODES_VIEW, rep, ADMIN_ONLY) && A.canOpenView(A.TELEMATICS_CODES_VIEW, both, ADMIN_ONLY));
  check('access: admin-only views stay admin-only', !A.canOpenView('settings', both, ADMIN_ONLY) && A.canOpenView('settings', admin, ADMIN_ONLY));
  check('access: landing view follows access', A.defaultViewFor(rep, 'stage-incoming') === 'stage-incoming'
    && A.defaultViewFor(tele, 'stage-incoming') === A.TELEMATICS_DEFAULT_VIEW
    && A.defaultViewFor(none, 'stage-incoming') === A.NO_ACCESS_VIEW);
  check('access: every telematics view is reachable by telematics users', A.TELEMATICS_VIEWS.every(v => A.canOpenView(v, tele, ADMIN_ONLY)));
  check('access: presets write both fields', A.ACCESS_PRESETS.every(p => typeof p.fields.leadAccess === 'boolean' && typeof p.fields.telematicsAccess === 'boolean'));
  check('access: labels', A.accessLabel(admin) === 'Admin' && A.accessLabel(rep) === 'Sales Rep' && A.accessLabel(tele) === 'Telematics' && A.accessLabel(both) === 'Sales Rep + Telematics');

  // The rules must gate every lead-side collection on canUseLeads and the
  // telematics collections on canUseTelematics — the UI alone is not enough.
  const rules = readFileSync(join(root, 'firestore.rules'), 'utf8');
  const block = (name) => { const m = rules.match(new RegExp(`match /${name}/\\{[^}]+\\} \\{([\\s\\S]*?)\\n    \\}`)); return m ? m[1] : ''; };
  check('rules: leads read needs lead access', /allow read:\s+if canUseLeads\(\)/.test(block('leads')));
  for (const c of ['requests', 'tradeIns', 'finance']) check(`rules: ${c} read needs lead access`, /allow read: if canUseLeads\(\)/.test(block(c)));
  check('rules: record writes need lead access', /function recordCreateOk\(\) \{\s*return canUseLeads\(\)/.test(rules) && /function recordUpdateOk\(\) \{\s*return canUseLeads\(\)/.test(rules));
  check('rules: telematics codes need telematics access', /allow read:\s+if canUseTelematics\(\)/.test(block('telematicsCodes')));
  check('rules: leadAccess defaults on, telematicsAccess off (same as access.js)', rules.includes("get('leadAccess', true) != false") && rules.includes("get('telematicsAccess', false) == true"));
  // A user may never grant themselves a module.
  check('rules: self-update is still name only', /isSelf\(userId\) && changed\(\)\.hasOnly\(\['name'\]\)/.test(rules));

  // Lead pickers must not offer telematics-only accounts.
  check('app: config.users is filtered to lead users', /const leadUsers = useMemo\(\(\) => users\.filter\(u => u\.isSystem \|\| hasLeadAccess\(u\)\)/.test(app) && app.includes('users: leadUsers'));
  check('app: leads subscribe only with lead access', /useEffect\(\(\) => \{\s*if \(!leadAccess\) \{[\s\S]{0,200}?return;\s*\}\s*const unsubLeads = subscribeToLeads/.test(app));
}

/* ---------- Telematics: critical code list (Nov 2026) ---------- */
{
  const T = await import('../src/lib/telematics.js');
  const { TELEMATICS_SEED_CODES: seed, TELEMATICS_SEED_SOURCE: src } = await import('../src/lib/telematicsSeed.js');

  check('codes: parses "CRITICAL - M0217"', JSON.stringify(T.parsePrimaryCode('CRITICAL - M0217')) === JSON.stringify({ severity: 'CRITICAL', code: 'M0217' }));
  check('codes: parses dashed codes and other severities', T.parsePrimaryCode('WARNING - E00009714').code === 'E00009714' && T.parsePrimaryCode('INFORMATION - P113B-7B').code === 'P113B-7B' && T.parsePrimaryCode('critical - c1047-00').code === 'C1047-00');
  check('codes: bare code parses, junk does not', T.parsePrimaryCode(' m0217 ').code === 'M0217' && T.parsePrimaryCode('') === null && T.parsePrimaryCode('<html><head>') === null && T.parsePrimaryCode('CRITICAL -') === null);
  check('codes: valid ids only', T.isValidCode('M0217') && T.isValidCode('p1061-97') && !T.isValidCode('M/0217') && !T.isValidCode('') && !T.isValidCode('-M1') && !T.isValidCode('M 0217'));

  const byId = { M0217: { code: 'M0217', level: 'ignore', reviewed: true }, C1047: { code: 'C1047', level: 'noncritical' }, X1: { code: 'X1', level: 'bogus' } };
  check('codes: unknown code is critical and flagged', JSON.stringify(T.classifyCode('zz99', byId)) === JSON.stringify({ code: 'ZZ99', level: 'critical', known: false, reviewed: false }));
  check('codes: reviewed level is used', T.classifyCode('m0217', byId).level === 'ignore' && T.classifyCode('M0217', byId).reviewed === true);
  check('codes: unreviewed keeps its level but says so', T.classifyCode('C1047', byId).level === 'noncritical' && T.classifyCode('C1047', byId).reviewed === false);
  check('codes: a bad stored level falls back to critical', T.classifyCode('X1', byId).level === 'critical');

  const rp = T.reviewPatch('noncritical', 'tanner', 'NOW');
  check('codes: review stamps who and when', rp.level === 'noncritical' && rp.reviewed === true && rp.reviewedBy === 'tanner' && rp.reviewedAt === 'NOW');
  check('codes: review rejects unknown levels', T.reviewPatch('urgent', 'x').level === 'critical');

  const d = T.newCodeDoc({ code: ' m0217 ', summary: ' Filter ', seenCount: '7', topModels: ['a', 'b', 'c', 'd', 'e', 'f'] }, 'u', 'T');
  check('codes: new code starts critical and not reviewed', d.code === 'M0217' && d.level === 'critical' && d.reviewed === false && d.summary === 'Filter' && d.seenCount === 7 && d.topModels.length === 5 && d.createdBy === 'u');

  const docs = [{ code: 'A', level: 'critical', reviewed: true, seenCount: 5 }, { code: 'B', level: 'ignore', seenCount: 50 }, { code: 'C', level: 'noncritical', reviewed: true, seenCount: 9, topModels: ['T770 T4'] }, { code: 'D', seenCount: 1 }];
  const c = T.codeCounts(docs);
  check('codes: counts', c.all === 4 && c.unreviewed === 2 && c.critical === 2 && c.ignore === 1 && c.noncritical === 1);
  check('codes: filters', docs.filter(x => T.codeMatchesFilter(x, 'unreviewed')).map(x => x.code).join() === 'B,D' && docs.filter(x => T.codeMatchesFilter(x, 'critical')).map(x => x.code).join() === 'A,D');
  check('codes: search matches code, summary and model', T.codeMatchesQuery(docs[2], 't770') && T.codeMatchesQuery({ code: 'M0217', summary: 'Hydraulic Filter Plugged' }, 'filter m02') && !T.codeMatchesQuery(docs[0], 'zzz'));
  check('codes: not reviewed first, then most seen', T.sortCodes(docs).map(x => x.code).join() === 'B,D,C,A');

  // The starter list
  check('seed: 115 codes from the log', seed.length === 115 && src.rows === 5019);
  check('seed: every code is a valid, unique id', seed.every(r => T.isValidCode(r.code) && r.code === T.normalizeCode(r.code)) && new Set(seed.map(r => r.code)).size === seed.length);
  check('seed: every code has a summary and a count', seed.every(r => r.summary && r.seenCount > 0 && /^\d{4}-\d{2}-\d{2}$/.test(r.lastSeen)));
  check('seed: counts add up to the log', seed.reduce((n, r) => n + r.seenCount, 0) === src.rows);
  const seededDocs = seed.map(r => T.newCodeDoc(r, 'u', 'T'));
  check('seed: loads as critical, not reviewed', seededDocs.every(x => x.level === 'critical' && x.reviewed === false));
  check('seed: the levels the rules accept match CODE_LEVELS', (() => {
    const rules = readFileSync(join(root, 'firestore.rules'), 'utf8');
    const m = rules.match(/request\.resource\.data\.level in \[([^\]]+)\]/);
    return m && JSON.stringify(m[1].split(',').map(x => x.trim().replace(/'/g, ''))) === JSON.stringify(T.CODE_LEVEL_IDS);
  })());
}

/* ---------- Telematics step 2: cases, wins, destinations, hand-off ---------- */
{
  const T = await import('../src/lib/telematics.js');
  const { TELEMATICS_SEED_DESTINATIONS: dests } = await import('../src/lib/telematicsSeed.js');
  const { createRequire } = await import('node:module');
  const R = createRequire(import.meta.url)('../functions/telematicsRules.js');
  const A = await import('../src/lib/access.js');

  // Tabs derive from status
  check('cases: every status has exactly one tab', T.CASE_STATUS_IDS.every(s => T.CASE_TABS.filter(t => t.statuses.includes(s)).length === 1));
  check('cases: tab of a case', T.caseTab({ status: 'sent' }) === 'sent' && T.caseTab({ status: 'lost' }) === 'archive' && T.caseTab({}) === 'new');
  check('cases: telematics-only users land on the board', A.TELEMATICS_DEFAULT_VIEW === A.TELEMATICS_BOARD_VIEW && A.TELEMATICS_VIEWS.includes(A.TELEMATICS_SETTINGS_VIEW));

  // Client and server copies agree
  check('drift: WIN_TIERS match the server', JSON.stringify(T.WIN_TIERS) === JSON.stringify(R.WIN_TIERS));
  const recFixtures = [
    { to: [{ email: 'a@x.com' }, { email: 'A@x.com' }, { email: 'bad' }], cc: [{ email: 'a@x.com' }, { email: 'c@x.com' }] },
    { to: [], cc: [{ email: 'nate@x.com' }] },
    { to: [], cc: [] }, null, { to: [{ email: ' b@y.com ' }] }
  ];
  check('drift: resolveRecipients matches the server', recFixtures.every(f => JSON.stringify(T.resolveRecipients(f)) === JSON.stringify(R.resolveRecipients(f))));
  check('drift: mapsUrl / assetUrl match the server', [[40.13, -86.22], ['', ''], [null, 1], [91, 0], ['x', 'y']].every(([a, b]) => T.mapsUrl(a, b) === R.mapsUrl(a, b)) && T.assetUrl('AT6330022') === R.assetUrl('AT6330022'));
  const rules = readFileSync(join(root, 'firestore.rules'), 'utf8');
  const sm = rules.match(/request\.resource\.data\.status in \[([^\]]+)\]/);
  check('drift: rules case statuses match CASE_STATUSES', sm && JSON.stringify(sm[1].split(',').map(x => x.trim().replace(/'/g, ''))) === JSON.stringify(T.CASE_STATUS_IDS));
  check('rules: cases and settings need telematics access', /match \/telematicsCases\/\{caseId\} \{\s*allow read:\s+if canUseTelematics\(\)/.test(rules) && /match \/telematicsConfig\/\{docId\} \{\s*allow read:\s+if canUseTelematics\(\)/.test(rules));

  // Recipients
  const r1 = T.resolveRecipients(recFixtures[0]);
  check('recipients: valid, de-duplicated, CC never repeats a To', JSON.stringify(r1) === JSON.stringify({ to: ['a@x.com'], cc: ['c@x.com'], promotedCc: false }));
  const r2 = T.resolveRecipients(recFixtures[1]);
  check('recipients: only a CC → sent To the CC (Indy North)', r2.to[0] === 'nate@x.com' && r2.cc.length === 0 && r2.promotedCc);
  check('recipients: none → nothing', T.resolveRecipients({}).to.length === 0);

  // Destinations from the contact sheet
  check('seed dests: unique ids, known kinds', new Set(dests.map(d => d.id)).size === dests.length && dests.every(d => T.DESTINATION_KINDS.some(k => k.id === d.kind)));
  check('seed dests: every address valid, none misspelled', dests.every(d => [...d.to, ...d.cc].every(p => T.isEmail(p.email) && !/bobctofindy/i.test(p.email))));
  check('seed dests: at most 4 people each', dests.every(d => d.to.length + d.cc.length <= T.MAX_DESTINATION_RECIPIENTS));
  check('seed dests: Service and Parts for every branch', ['Anderson', 'Columbus', 'Ellettsville', 'Indy', 'Indy North'].every(b => ['service', 'parts'].every(k => dests.some(d => d.branch === b && d.kind === k))));
  check('seed dests: Field Service is there, flagged empty', T.destinationProblems(dests.find(d => d.kind === 'field')).includes('No one to send to'));
  check('seed dests: Indy North service sends to Nate Baxter until the hire', T.resolveRecipients(dests.find(d => d.id === 'indy-north-service')).to[0] === 'nbaxter@bobcatofindy.com');
  check('dests: problems', T.destinationProblems({ name: '', to: [{ email: 'x' }] }).length === 3 && T.destinationProblems(dests[1]).length === 0
    && T.destinationProblems({ name: 'n', to: [1, 2, 3, 4, 5].map(i => ({ email: `p${i}@x.com` })) }).includes('At most 4 people'));
  check('dests: suggested by branch, else first of the kind', T.suggestedDestination('shop', 'Anderson', dests).id === 'anderson-service'
    && T.suggestedDestination('parts', 'Nowhere', dests).kind === 'parts' && T.suggestedDestination('field', 'Indy', dests).id === 'field-service'
    && T.suggestedDestination('bogus', 'Indy', dests) === null);

  // Status changes
  const field = dests.find(d => d.kind === 'field'), shop = dests.find(d => d.id === 'indy-service'), parts = dests.find(d => d.id === 'indy-parts');
  const w = T.winChange({ tierId: 'field', destination: field, message: ' hi ' }, 'carter', 'NOW');
  check('win: field → Sent to service, email pending', w.patch.status === 'sent' && w.patch.outcome.result === 'won' && w.patch.outcome.destinationId === 'field-service'
    && w.patch.outcome.message === 'hi' && w.patch.outcome.email.status === 'pending' && !w.patch.completedAt && w.event.type === 'won');
  check('win: shop → Sent to service', T.winChange({ tierId: 'shop', destination: shop }, 'c', 'NOW').patch.status === 'sent');
  check('win: parts → Completed (no work order to wait for)', (() => { const x = T.winChange({ tierId: 'parts', destination: parts }, 'c', 'NOW'); return x.patch.status === 'completed' && x.patch.completedAt === 'NOW'; })());
  const throws = (fn) => { try { fn(); return false; } catch { return true; } };
  check('win: destination must match the tier', throws(() => T.winChange({ tierId: 'field', destination: parts }, 'c')) && throws(() => T.winChange({ tierId: 'x', destination: field }, 'c')) && throws(() => T.winChange({ tierId: 'shop' }, 'c')));
  check('lost: needs a known reason, Other needs a note', throws(() => T.loseChange({ reason: 'meh' }, 'c')) && throws(() => T.loseChange({ reason: 'Other' }, 'c'))
    && T.loseChange({ reason: 'Customer declined' }, 'c', 'N').patch.status === 'lost');
  check('close: archive with a reason', T.closeChange({ reason: 'No action needed' }, 'c', 'N').patch.closure.reason === 'No action needed' && throws(() => T.closeChange({ reason: '' }, 'c')));
  check('work order: completes the case', (() => { const x = T.confirmWorkOrderChange({ workOrder: ' M1 ' }, 'c', 'N'); return x.patch.status === 'completed' && x.patch.workOrder.number === 'M1' && x.patch.workOrder.source === 'manual'; })());
  check('reopen: back to Working', T.reopenChange('c', 'N').patch.status === 'working');
  check('every change writes a status the rules accept', [w, T.startWorkingChange('c'), T.reopenChange('c'), T.closeChange({ reason: 'No action needed' }, 'c'), T.loseChange({ reason: 'Customer declined' }, 'c'), T.confirmWorkOrderChange({}, 'c')].every(x => T.CASE_STATUS_IDS.includes(x.patch.status)));
  check('note: empty note is nothing', T.noteEntry('  ', 'c') === null && T.noteEntry(' x ', 'c', 'N').text === 'x');

  // Manual case
  const ok = T.buildManualCase({ customerName: 'Foxy', serial: 'at6330022', code: 'm0217', lat: '40.1', lng: '-86.2', hours: '1702.3', branch: 'Indy North' }, 'u', 'N');
  check('manual case: valid one builds', ok.errors.length === 0 && ok.doc.serial === 'AT6330022' && ok.doc.fault.code === 'M0217' && ok.doc.status === 'new'
    && ok.doc.hours === 1702.3 && ok.doc.location.lat === 40.1 && ok.doc.createdBy === 'u' && ok.doc.history[0].type === 'created');
  check('manual case: required fields and bad input', T.buildManualCase({}, 'u').errors.length === 2 && T.buildManualCase({ customerName: 'x', serial: 'AT6330022', code: 'M/1' }, 'u').errors.length === 1
    && T.buildManualCase({ customerName: 'x', serial: 'AT6330022', lat: '200', lng: '0' }, 'u').errors.length === 1);
  check('search: serial, code, phone digits', T.caseMatchesQuery(ok.doc, 'at633') && T.caseMatchesQuery(ok.doc, 'm0217 foxy')
    && T.caseMatchesQuery({ customer: { phone: '+1 317 647 2102' } }, '3176472102') && !T.caseMatchesQuery(ok.doc, 'zzz'));
  check('counts and sort', T.caseCounts([{ status: 'new' }, { status: 'lost' }, { status: 'closed' }]).archive === 2
    && T.sortCases([{ id: 'a', fault: { startAt: '2026-01-01' } }, { id: 'b', fault: { startAt: '2026-02-01' } }])[0].id === 'b');

  // Server-side guards
  check('server: only telematics users send', R.canUseTelematics({ role: 'admin' }) && R.canUseTelematics({ telematicsAccess: true }) && !R.canUseTelematics({ role: 'user' }) && !R.canUseTelematics(null));
  check('server: only a won case with a destination is sent', R.handoffError(null) !== '' && R.handoffError({ outcome: { result: 'lost' } }) !== ''
    && R.handoffError({ outcome: { result: 'won', destinationId: 'x', tier: 'nope' } }) !== '' && R.handoffError({ outcome: { result: 'won', destinationId: 'x', tier: 'field' } }) === '');
  check('server: subject', R.handoffSubject({ model: 'T770 T4', serial: 'AT6330022', customer: { name: 'FOXY LNDSCP LLC' }, fault: { code: 'M0217', summary: 'Hydraulic/Hydrostatic Filter Plugged' }, outcome: { tier: 'field' } })
    === 'Telematics: Field Service — FOXY LNDSCP LLC — T770 T4 AT6330022 — M0217 Hydraulic/Hydrostatic Filter Plugged');
}

/* ---------- Telematics step 3: reading Bobcat's fault emails ---------- */
{
  const { createRequire } = await import('node:module');
  const I = createRequire(import.meta.url)('../functions/telematicsIntakeRules.js');
  const T = await import('../src/lib/telematics.js');
  const BR = ['Anderson', 'Columbus', 'Ellettsville', 'Indy', 'Indy North'];
  // Made-up copies of real emails: real layout, invented customer data.
  const fx1 = readFileSync(join(root, 'scripts/fixtures/telematics-fault-email-1.html'), 'utf8');
  const fx2 = readFileSync(join(root, 'scripts/fixtures/telematics-fault-email-2.html'), 'utf8');

  const p1 = I.parseFaultEmail({ subject: 'Critical Fault Code - ACME DIRT WORKS LLC - Hydraulic/Hydrostatic Filter Plugged - T770 T4', html: fx1 }, BR);
  const a1 = p1.alert || {};
  check('email: reads the machine', p1.ok && a1.serial === 'AT6399999' && a1.model === 'T770 T4' && a1.hours === 1702.3 && a1.inventoryStatus === 'Retailed Inventory');
  check('email: reads the customer', a1.customer && a1.customer.name === 'ACME DIRT WORKS LLC' && a1.customer.phone === '+1 317 555 0100' && a1.customer.address === '100 MAIN ST, SHERIDAN, 46069, US');
  check('email: reads location and coordinates', a1.location && a1.location.city === 'Sheridan, Indiana' && a1.location.lat === 40.1 && a1.location.lng === -86.2);
  check('email: reads the fault', a1.fault && a1.fault.severity === 'CRITICAL' && a1.fault.code === 'M0217' && a1.fault.summary === 'Hydraulic/Hydrostatic Filter Plugged');
  check('email: start time in the right zone (4:35 PM CST)', a1.fault && a1.fault.startAt === '2026-11-11T22:35:00.000Z', a1.fault && a1.fault.startAt);
  check('email: description and possible causes', a1.fault && /Gateway Controller detects/.test(a1.fault.description) && /^Hydraulic Implement Filter\./.test(a1.fault.possibleCause) && !/Conditions for/.test(a1.fault.possibleCause));
  check('email: "Invalid date" PM fields are blank', a1.planned && a1.planned.endDate === '' && a1.planned.endHours === '');
  check('email: branch from the dealer name (Indy North, not Indy)', a1.branch === 'Indy North' && a1.dealer.ar === '2000008174');
  const a2 = (I.parseFaultEmail({ subject: 'x Fault Code', html: fx2 }, BR).alert) || {};
  check('email: other active codes', a2.fault && JSON.stringify(a2.fault.otherCodes) === JSON.stringify([{ severity: 'INFORMATION', code: 'P113B-7B', summary: 'Fuel Level Low' }, { severity: 'WARNING', code: 'E00009714', summary: 'Water in Fuel Detected' }]));
  check('email: dashed customer name kept whole, Anderson branch', a2.customer && a2.customer.name === 'EXAMPLE RENTALS - EAST' && a2.branch === 'Anderson');

  // Plain text works too, and the Owner Account block
  const txt = ['An asset serviced by your dealership has reported a critical fault code.', 'Asset Information', 'Serial Number: b4sb11111', 'Model: T66', 'Hours: 12',
    'Location: Franklin, Indiana US (39.4, -85.9)', 'Customer Information', 'Retail Customer: Pat Example', 'Address: 1 A ST, FRANKLIN, 46131, US',
    'Owner Account', 'Owner Account: Example Lawn Care', 'Pat Example', 'pat@example.com', 'Fault Information', 'Start Date: Nov 12, 2026 06:19 AM (CST)',
    'Primary Code: CRITICAL - P1061-97', 'Summary: Air Filter Plugged', 'Other Active Fault Codes:', 'CRITICAL - P1061-97 - Air Filter Plugged',
    'Service Information', 'Planned Maintenance:', 'End Date: Invalid date', 'End Hours: undefined', 'Servicing Dealer Information', 'AR Number: 2000007726',
    'Name: BRIGHT EQUIPMENT INC. BOBCAT OF INDY'].join('\n');
  const a3 = (I.parseFaultEmail({ subject: 'Critical Fault Code - Pat Example - Air Filter Plugged - T66', text: txt }, BR).alert) || {};
  check('email: plain-text body works, serial upper-cased', a3.serial === 'B4SB11111' && a3.branch === 'Indy');
  check('email: owner account, contact and email', a3.customer && a3.customer.ownerAccount === 'Example Lawn Care' && a3.customer.ownerContact === 'Pat Example' && a3.customer.ownerEmail === 'pat@example.com');
  check('email: the primary code is not repeated as an "other" code', a3.fault && a3.fault.otherCodes.length === 0);
  check('email: missing phone is blank, not "undefined"', a3.customer && a3.customer.phone === '');

  // What isn't a fault email, and what can't be read
  check('email: other mail is skipped', I.parseFaultEmail({ subject: 'Lunch?', text: 'See you at noon' }, BR).reason === 'not-a-fault-email');
  check('email: a fault email without a serial is unreadable', I.parseFaultEmail({ subject: 'Critical Fault Code - X - Y - Z', text: 'Fault Information\nPrimary Code: CRITICAL - M0217' }, BR).reason === 'unreadable');
  check('email: a fault email without a code is unreadable', I.parseFaultEmail({ subject: 'Critical Fault Code', text: 'Asset Information\nSerial Number: AT6399999' }, BR).reason === 'unreadable');

  // Helpers
  check('dates: CST/CDT/EST and 12 AM / 12 PM', I.parseBobcatDate('Nov 11, 2026 04:35 PM (CST)') === '2026-11-11T22:35:00.000Z' && I.parseBobcatDate('Jul 4, 2026 12:05 AM (CDT)') === '2026-07-04T05:05:00.000Z'
    && I.parseBobcatDate('Jan 2, 2026 12:00 PM (EST)') === '2026-01-02T17:00:00.000Z' && I.parseBobcatDate('Invalid date') === '');
  check('html: entities, breaks, styles', I.htmlToText('<style>p{x}</style><p>A&nbsp;&amp;&#176;B</p><br>C&#x2019;').trim() === 'A &°B\n\nC’');
  check('branch: dealer name, then known AR, else blank', I.branchFromDealer({ name: 'BOBCAT OF COLUMBUS' }, BR) === 'Columbus' && I.branchFromDealer({ name: 'odd', ar: '2000008159' }, BR) === 'Anderson'
    && I.branchFromDealer({ name: 'BOBCAT OF ELLETTSVILLE' }, BR) === 'Ellettsville' && I.branchFromDealer({ name: 'somewhere' }, BR) === '');

  // Which case an alert joins
  const al = { serial: 'AT6399999', fault: { code: 'M0217' } };
  const cs = [
    { id: 'old', serial: 'AT6399999', status: 'completed', createdAt: '2026-01-01' },
    { id: 'open', serial: 'AT6399999', status: 'working', createdAt: '2026-02-01' },
    { id: 'other', serial: 'B4SB00000', status: 'new', createdAt: '2026-03-01' }
  ];
  check('repeat: joins the machine\'s open case', I.caseForAlert(cs, al).id === 'open');
  check('repeat: a closed or completed case starts a new one', I.caseForAlert([cs[0]], al) === null);
  check('repeat: a non-critical code keeps logging on its auto-closed case', I.caseForAlert([{ id: 'nc', serial: 'AT6399999', status: 'closed', closure: { auto: true }, fault: { code: 'M0217' } }], al).id === 'nc'
    && I.caseForAlert([{ id: 'nc', serial: 'AT6399999', status: 'closed', closure: { auto: true }, fault: { code: 'X1' } }], al) === null);
  check('repeat: same email twice is a duplicate', I.isDuplicateMessage([{ intake: { messageId: 'm1' } }], 'm1') && I.isDuplicateMessage([{ alerts: [{ messageId: 'm2' }] }], 'm2') && !I.isDuplicateMessage([{ intake: { messageId: 'm1' } }], '') && !I.isDuplicateMessage([], 'm3'));

  // New cases
  const n1 = I.newCaseFromAlert(a1, { level: 'critical', now: 'N', messageId: 'm' });
  check('new case: critical → New, with intake details', n1.status === 'new' && n1.source === 'email' && n1.createdBy === 'intake' && n1.alertCount === 1 && n1.alerts[0].messageId === 'm' && n1.branch === 'Indy North' && n1.history[0].type === 'created');
  const n2 = I.newCaseFromAlert(a1, { level: 'noncritical', now: 'N' });
  const n3 = I.newCaseFromAlert(a1, { level: 'ignore', now: 'N' });
  check('new case: non-critical / ignored still start in New for Carter (Erin, Nov 19)', n2.status === 'new' && !n2.closure && n2.codeLevel === 'noncritical'
    && n3.status === 'new' && !n3.closure && n3.codeLevel === 'ignore' && !n2.history[0].autoClosed);
  check('new case: statuses the rules accept, tab derived', [n1, n2].every(c => T.CASE_STATUS_IDS.includes(c.status)) && T.caseTab(n2) === 'new');
  check('new case: the hand-off can read it', (() => { const R = createRequire(import.meta.url)('../functions/telematicsRules.js'); return R.handoffSubject({ ...n1, outcome: { tier: 'shop' } }).includes('AT6399999'); })());
  check('fixtures carry no real customer data', ![fx1, fx2].some(f => /FOXY|RUNYON|SUNBELT|AT6330022|B4SB33825|stanage|awstrack/i.test(f)));
}

/* ---------- Telematics step 4: WIP report, matching, follow-ups ---------- */
{
  const { createRequire } = await import('node:module');
  const req = createRequire(import.meta.url);
  const W = req('../functions/telematicsWipRules.js');
  const T = await import('../src/lib/telematics.js');
  const crypto = await import('node:crypto');

  // Resend (Svix) signatures — sign a body the way Resend does, then verify.
  const key = crypto.randomBytes(24); const secret = 'whsec_' + key.toString('base64');
  const body = '{"type":"email.received","data":{"email_id":"e1"}}';
  const now = 1794500000000, ts = String(Math.floor(now / 1000));
  const sig = 'v1,' + crypto.createHmac('sha256', key).update(`msg_1.${ts}.${body}`).digest('base64');
  check('webhook: a correct Resend signature passes', W.verifyResendSignature({ id: 'msg_1', timestamp: ts, signature: sig, body, secret, now }));
  check('webhook: one of several signatures may match', W.verifyResendSignature({ id: 'msg_1', timestamp: ts, signature: `v1,AAAA ${sig}`, body: Buffer.from(body), secret, now }));
  check('webhook: a changed body fails', !W.verifyResendSignature({ id: 'msg_1', timestamp: ts, signature: sig, body: body + ' ', secret, now }));
  check('webhook: wrong secret / missing headers fail', !W.verifyResendSignature({ id: 'msg_1', timestamp: ts, signature: sig, body, secret: 'whsec_' + crypto.randomBytes(24).toString('base64'), now })
    && !W.verifyResendSignature({ id: '', timestamp: ts, signature: sig, body, secret, now }) && !W.verifyResendSignature({ id: 'msg_1', timestamp: ts, signature: sig, body, secret: '', now }));
  check('webhook: an old timestamp (replay) fails', !W.verifyResendSignature({ id: 'msg_1', timestamp: ts, signature: sig, body, secret, now: now + 6 * 60e3 }));

  // CSV and the WIP layout (made-up rows, real column names)
  check('csv: quotes, doubled quotes, commas and newlines', JSON.stringify(W.parseCsv('a,"b,c","d ""e""",\n"x\ny",2\r\n\n')) === JSON.stringify([['a', 'b,c', 'd "e"', ''], ['x\ny', '2']]));
  const wipCsv = ['"Order#","Ord Date","Customer","Job","Description","EIN","Model Num","Serial #","Tech","Last Dt","Ptype","Assigned","Contact","P","Total Charge","Nochrg Total","Bill_hrs","Actual Hrs","Parts Total","Labor Total",',
    '"M3000001","11/10/26","EXAMPLE CO","A","HYD FILTER","1","T770-R","at6399999","M01","11/11/26","M1020","","","A",,1.00,1,1,,1.00,',
    '"M3000001","11/10/26","EXAMPLE CO","B","DRIVE TIME","1","T770-R","AT6399999","M01","11/11/26","M5005","","","A",,1.00,1,1,,1.00,',
    '"T2000002","11/12/26","OTHER","A","CALL","2","T66-R","B4SB99999","M02","","M5005","","","A",,1.00,1,1,,1.00,',
    '"M1000003","10/30/26","PRELUDE INTERNAL INDY","A","NOVEMBER SALES","","","","","","M1207","","","A",,1.00,,,,,'].join('\n');
  const wp = W.parseWip(wipCsv);
  check('wip: one entry per work order + serial, internal rows dropped', wp.ok && wp.rows === 4 && wp.workOrders.length === 2);
  check('wip: fields kept, nothing else', JSON.stringify(wp.workOrders[0]) === JSON.stringify({ order: 'M3000001', serial: 'AT6399999', openedOn: '2026-11-10', model: 'T770-R', kind: 'shop', branch: 'Indy North' })
    && !JSON.stringify(wp.workOrders).includes('EXAMPLE'));
  check('wip: T prefix is field', wp.workOrders[1].kind === 'field' && wp.workOrders[1].branch === '');
  check('wip: missing columns / empty', W.parseWip('a,b\n1,2').reason === 'missing-columns' && W.parseWip('').reason === 'empty');
  check('wip: dates', W.usDate('11/2/26') === '2026-11-02' && W.usDate('01/15/2027') === '2027-01-15' && W.usDate('soon') === '');
  // Prelude's combined service report (Dec 2026): Serial, Model, Order#, Customer, Order_dt with ISO dates. Made-up rows.
  const prel = W.parseWip(['\uFEFF"Serial","Model","Order#","Customer","Order_dt"',
    '"at6399999","T770-R","M3000001","EXAMPLE CO","2026-11-20"',
    '"0454","LV600-R","M1000002","PRELUDE INTERNAL INDY","2026-11-10"',
    '"B4SB99999","T66-R","T2000003","OTHER","2026-11-21 08:15:00"'].join('\r\n'));
  check('wip: Prelude service report layout (Order_dt, ISO dates)', prel.ok && prel.workOrders.length === 2
    && JSON.stringify(prel.workOrders[0]) === JSON.stringify({ order: 'M3000001', serial: 'AT6399999', openedOn: '2026-11-20', model: 'T770-R', kind: 'shop', branch: 'Indy North' })
    && prel.workOrders[1].openedOn === '2026-11-21' && !JSON.stringify(prel.workOrders).includes('EXAMPLE'), JSON.stringify(prel));
  check('wip: open dates — ISO, ISO with time, US', W.wipDate('2026-11-20') === '2026-11-20' && W.wipDate('2026-1-5T10:00:00Z') === '2026-01-05' && W.wipDate('11/2/26') === '2026-11-02' && W.wipDate('11/02/2026 3:15 PM') === '2026-11-02' && W.wipDate('soon') === '');
  const bad = W.parseWip('"Serial","Cust","When"\n"X1",a,b');
  check('wip: a column mismatch names what is missing and the headers found', bad.reason === 'missing-columns' && bad.missing.join() === 'work order,open date' && bad.headers.join() === 'Serial,Cust,When');
  check('indy date: evening UTC is still the same Indy day', W.indyDate('2026-11-12T03:30:00Z') === '2026-11-11' && W.indyDate('2026-11-12T15:00:00Z') === '2026-11-12');

  // Matching
  const sent = (o = {}) => ({ status: 'sent', serial: 'AT6399999', outcome: { result: 'won', tier: 'shop', sentAt: '2026-11-10T14:00:00Z', ...o } });
  check('match: same serial, opened the day it was sent', W.matchWorkOrder(sent(), wp.workOrders).order === 'M3000001');
  check('match: a work order opened before the send does not count', W.matchWorkOrder(sent({ sentAt: '2026-11-11T14:00:00Z' }), wp.workOrders) === null);
  check('match: only Sent-to-service Field / Shop wins', W.matchWorkOrder({ ...sent(), status: 'working' }, wp.workOrders) === null && W.matchWorkOrder(sent({ tier: 'parts' }), wp.workOrders) === null);
  check('match: earliest work order wins', W.matchWorkOrder(sent(), [{ order: 'M9', serial: 'AT6399999', openedOn: '2026-11-12' }, { order: 'M8', serial: 'AT6399999', openedOn: '2026-11-11' }]).order === 'M8');

  // Follow-ups
  const H = 3600e3, sentAt = '2026-11-10T14:00:00Z', t0 = new Date(sentAt).getTime();
  const fc = (fu, tier = 'field') => ({ status: 'sent', outcome: { result: 'won', tier, sentAt }, followUp: fu });
  const at = (h) => ({ now: t0 + h * H, wipReceivedAt: new Date(t0 + h * H).toISOString() });
  check('follow-up: waits until 48 h for Field', W.followUpState(fc(), {}, at(47)).action === 'wait' && W.followUpState(fc(), {}, at(48)).action === 'bump' && W.followUpState(fc(), {}, at(48)).n === 1);
  check('follow-up: Shop waits 7 days', W.followUpState(fc(undefined, 'shop'), {}, at(167)).action === 'wait' && W.followUpState(fc(undefined, 'shop'), {}, at(168)).action === 'bump');
  check('follow-up: then every 24 h, 3 reminders, then escalate', W.followUpState(fc({ bumps: 1 }), {}, at(71)).action === 'wait' && W.followUpState(fc({ bumps: 1 }), {}, at(72)).n === 2
    && W.followUpState(fc({ bumps: 2 }), {}, at(96)).n === 3 && W.followUpState(fc({ bumps: 3 }), {}, at(119)).action === 'wait' && W.followUpState(fc({ bumps: 3 }), {}, at(120)).action === 'escalate');
  check('follow-up: reminders stay an interval apart even when overdue', W.followUpState(fc({ bumps: 1, lastBumpAt: new Date(t0 + 100 * H).toISOString() }), {}, at(110)).action === 'wait'
    && W.followUpState(fc({ bumps: 1, lastBumpAt: new Date(t0 + 100 * H).toISOString() }), {}, at(124)).n === 2
    && W.followUpState(fc({ bumps: 3, lastBumpAt: new Date(t0 + 130 * H).toISOString() }), {}, at(140)).action === 'wait');
  check('follow-up: nothing after the escalation', W.followUpState(fc({ bumps: 3, escalatedAt: 'x' }), {}, at(500)).action === 'none');
  check('follow-up: waits for a WIP report from after the deadline', W.followUpState(fc(), {}, { now: t0 + 50 * H, wipReceivedAt: new Date(t0 + 47 * H).toISOString() }).action === 'waiting-for-wip'
    && W.followUpState(fc(), {}, { now: t0 + 50 * H, wipReceivedAt: '' }).action === 'waiting-for-wip');
  check('follow-up: Parts and non-sent cases never bump', W.followUpState(fc(undefined, 'parts'), {}, at(500)).action === 'none' && W.followUpState({ ...fc(), status: 'completed' }, {}, at(500)).action === 'none');
  check('follow-up: settings change the timers, bad values fall back', W.followUpState(fc(), { followUps: { fieldHours: 24 } }, at(24)).action === 'bump'
    && JSON.stringify(W.followUpSettings({ followUps: { fieldHours: 'x', maxBumps: -1, shopHours: 0 } })) === JSON.stringify(W.FOLLOW_UP_DEFAULTS)
    && W.followUpState(fc(), { followUps: { maxBumps: 0 } }, at(48)).action === 'escalate');
  // Client copy agrees (the board shows what the server will do)
  const fixtures = [[fc(), {}, at(10)], [fc(), {}, at(48)], [fc({ bumps: 2 }), { followUps: { bumpEveryHours: 12 } }, at(80)], [fc({ bumps: 3 }), {}, at(130)],
    [fc(undefined, 'shop'), {}, { now: t0 + 200 * H, wipReceivedAt: '' }], [fc({ escalatedAt: 'x' }), {}, at(1)], [fc(undefined, 'parts'), {}, at(99)],
    [fc({ bumps: 2, lastBumpAt: new Date(t0 + 150 * H).toISOString() }), {}, at(160)], [fc({ bumps: 3, lastBumpAt: new Date(t0 + 150 * H).toISOString() }), {}, at(175)]];
  check('drift: followUpState matches the server', fixtures.every(([c, st, o]) => JSON.stringify(T.followUpState(c, st, o)) === JSON.stringify(W.followUpState(c, st, o))));
  check('drift: follow-up defaults match', JSON.stringify(T.FOLLOW_UP_DEFAULTS) === JSON.stringify(W.FOLLOW_UP_DEFAULTS) && JSON.stringify(T.followUpSettings({ followUps: { fieldHours: 30 } })) === JSON.stringify(W.followUpSettings({ followUps: { fieldHours: 30 } })));
  check('labels: due / bumped / overdue / escalated', /^Work order due/.test(T.followUpLabel(fc(), {}, at(1)).text) && /^Bumped 1×/.test(T.followUpLabel(fc({ bumps: 1 }), {}, at(50)).text)
    && /Overdue/.test(T.followUpLabel(fc(), {}, { now: t0 + 50 * H }).text) && /Escalated/.test(T.followUpLabel(fc({ escalatedAt: 'x' }), {}, at(1)).text) && T.followUpLabel({ status: 'new' }, {}, at(1)) === null);
  check('close reasons include "No work order opened"', T.CLOSE_REASONS.includes('No work order opened'));
  // One-time "already serviced" cleanup (Erin, Dec 2)
  {
    const cs = [
      { id: 'a', status: 'new', serial: 'at6399999', createdAt: '2026-11-15T10:00:00Z' },
      { id: 'b', status: 'working', serial: 'B4SB99999', createdAt: '2026-11-10T10:00:00Z' },
      { id: 'c', status: 'sent', serial: 'AT6399999', createdAt: '2026-11-01T10:00:00Z' },
      { id: 'd', status: 'new', serial: 'NOTONLIST1', createdAt: '2026-11-01T10:00:00Z' },
      { id: 'e', serial: 'AT6399999', createdAt: '2026-11-20T10:00:00Z' }
    ];
    const wo = [
      { order: 'M1000001', serial: 'AT6399999', openedOn: '2026-04-27' },
      { order: 'M1000009', serial: 'AT6399999', openedOn: '2026-11-02' },
      { order: 'T2000002', serial: 'B4SB99999', openedOn: '2026-10-01' }
    ];
    const m = T.servicedCleanupMatches(cs, wo);
    check('cleanup: New / Working cases on the report, any date, oldest first, newest order', m.map(x => x.c.id).join() === 'b,a,e' && m[1].order.order === 'M1000009', JSON.stringify(m.map(x => [x.c.id, x.order.order])));
    check('cleanup: Sent On cases are left to the daily match', !m.some(x => x.c.id === 'c'));
    const ch = T.servicedCloseChange(wo[1], 'u9', '2026-12-02T15:00:00.000Z');
    check('cleanup: closes as Already serviced with the order on it', ch.patch.status === 'closed' && ch.patch.closure.reason === 'Already serviced'
      && T.CLOSE_REASONS.includes('Already serviced') && ch.patch.closure.workOrder.number === 'M1000009' && ch.event.type === 'closed' && /M1000009/.test(ch.patch.closure.note));
    check('app: cleanup card is admin-only in Telematics Settings', /isAdmin && onCloseServiced && <ServicedCleanupCard/.test(app));
    check('app: deleting cases is admin-only (board ticks + case page)', /onDelete=\{currentUser\.role === 'admin' \? deleteCases : null\}/.test(app)
      && /onDelete=\{currentUser\.role === 'admin' \? async \(\) =>/.test(app) && /const canDelete = !!\(isAdmin && \(onDelete \|\| onCloseMany\)\);/.test(app)
      && /if \(currentUser\.role !== 'admin' \|\| !ids\.length\) return false;/.test(app));
    const rules = readFileSync(join(root, 'firestore.rules'), 'utf8');
    check('rules: only admins delete telematics cases', /match \/telematicsCases\/\{caseId\} \{[^}]*allow delete: if isAdmin\(\);/.test(rules));
  }
  const rules = readFileSync(join(root, 'firestore.rules'), 'utf8');
  check('rules: WIP docs are read-only to the app', /match \/telematicsWip\/\{docId\} \{\s*allow read:\s+if canUseTelematics\(\);\s*allow write: if false;/.test(rules));
}

/* ---------- Dashboards: switcher and landing screen (Nov 2026) ---------- */
{
  const A = await import('../src/lib/access.js');
  const admin = { role: 'admin' }, rep = { role: 'user' }, both = { role: 'user', telematicsAccess: true }, tele = { role: 'user', leadAccess: false, telematicsAccess: true };
  check('dashboards: who gets which (Back Office folded into Lead Management, Nov 2026)', JSON.stringify(A.workspacesFor(admin)) === '["leads","telematics"]' && JSON.stringify(A.workspacesFor(rep)) === '["leads"]'
    && JSON.stringify(A.workspacesFor(both)) === '["leads","telematics"]' && JSON.stringify(A.workspacesFor(tele)) === '["telematics"]' && A.workspacesFor(null).length === 0);
  check('dashboards: admins land on the picker', A.landingView(admin, 'stage-incoming') === A.WORKSPACE_PICKER_VIEW);
  check('dashboards: reps land on New, telematics-only on the board', A.landingView(rep, 'stage-incoming') === 'stage-incoming' && A.landingView(both, 'stage-incoming') === 'stage-incoming'
    && A.landingView(tele, 'stage-incoming') === A.TELEMATICS_BOARD_VIEW);
  check('dashboards: a refresh returns to the remembered dashboard', A.landingView(admin, 'stage-incoming', 'telematics') === A.TELEMATICS_BOARD_VIEW
    && A.landingView(admin, 'stage-incoming', 'backoffice') === A.WORKSPACE_PICKER_VIEW && A.landingView(rep, 'stage-incoming', 'telematics') === 'stage-incoming');
  check('dashboards: every view belongs to the right one', A.workspaceOfView('stage-working') === 'leads' && A.workspaceOfView('todo') === 'leads' && A.workspaceOfView('reports') === 'leads'
    && A.BACK_OFFICE_VIEWS.every(v => A.workspaceOfView(v) === 'leads') && !A.canOpenView('finance', admin, []) && A.TELEMATICS_VIEWS.every(v => A.workspaceOfView(v) === 'telematics')
    && ['users', 'settings', A.WORKSPACE_PICKER_VIEW].every(v => A.workspaceOfView(v) === null));
  check('dashboards: each opens on a view its users can open', A.WORKSPACES.every(w => [admin].every(u => A.canOpenView(A.workspaceHomeView(w.id, 'stage-incoming'), u, ['reports', 'users', 'settings'])))
    && A.canOpenView(A.workspaceHomeView('telematics', 'stage-incoming'), tele, []));
  check('dashboards: the picker only with a choice to make', A.canOpenView(A.WORKSPACE_PICKER_VIEW, admin, []) && !A.canOpenView(A.WORKSPACE_PICKER_VIEW, rep, []) && !A.canOpenView(A.WORKSPACE_PICKER_VIEW, tele, []));
  check('app: the sidebar groups are tagged with a dashboard', /\{ ws: 'telematics', title: 'Customer Asset Management'/.test(app) && !/ws: 'backoffice'/.test(app) && /\{ ws: '\*', title: 'Admin'/.test(app));
}

/* ---------- Telematics dashboard: the numbers (Nov 2026) ---------- */
{
  const X = await import('../src/lib/telematicsStats.js');
  const A = await import('../src/lib/access.js');
  const NOW = Date.parse('2026-11-18T18:00:00Z'), H = 3600e3, D = 864e5;
  const iso = (ms) => new Date(ms).toISOString();
  const mk = (id, o = {}) => ({ id, status: 'new', createdAt: iso(NOW - 5 * D), serial: 'AT6300001', model: 'T770 T4', branch: 'Indy', fault: { code: 'M0217', summary: 'Filter' }, history: [], notes: [], ...o });
  const won = (tier, extra = {}) => ({ status: tier === 'parts' ? 'completed' : 'sent', outcome: { result: 'won', tier, destinationName: tier === 'field' ? 'Field Service' : tier === 'shop' ? 'Indy South Service' : 'Indy South Parts', sentAt: iso(NOW - 4 * D) }, ...extra });
  const cases = [
    mk('a', { ...won('field'), workOrder: { number: 'T2', openedOn: new Date(NOW - 2 * D).toISOString().slice(0, 10), source: 'wip' },
      history: [{ type: 'created', at: iso(NOW - 5 * D), by: '' }, { type: 'status', at: iso(NOW - 5 * D + 2 * H), by: 'carter' }] }),
    mk('b', { ...won('shop', { followUp: { bumps: 3, escalatedAt: iso(NOW - D) } }), serial: 'AT6300002', fault: { code: 'E00009818', summary: 'Oil' },
      notes: [{ at: iso(NOW - 5 * D + 4 * H), by: 'carter', text: 'x' }] }),
    mk('c', { ...won('parts'), model: 'T66', serial: 'B4SB10001', branch: 'Anderson' }),
    mk('d', { status: 'lost', outcome: { result: 'lost', reason: 'Customer declined' }, model: 'T66', serial: 'B4SB10002', branch: 'Anderson',
      history: [{ type: 'lost', at: iso(NOW - 5 * D + 6 * H), by: 'carter' }] }),
    mk('e', { status: 'closed', closure: { reason: 'Non-critical code', auto: true }, fault: { code: 'C1047-00' }, alertCount: 4, branch: '' }),
    mk('f', { createdAt: iso(NOW - 200 * D) }),   // outside 90 days
    mk('g', { status: 'working', outcome: { result: 'lost' } })   // reopened after a loss: not lost now
  ];
  const codes = { 'C1047-00': { code: 'C1047-00', level: 'ignore', reviewed: true }, E00009818: { code: 'E00009818', level: 'noncritical', reviewed: true } };
  const in90 = cases.filter(c => X.inPeriod(c, '90', NOW));
  check('dash: period filter', in90.length === 6 && cases.filter(c => X.inPeriod(c, 'all', NOW)).length === 7 && !X.inPeriod({}, '30', NOW));
  const s = X.summary(in90);
  check('dash: win rate = won / (won + lost); closed and reopened don\'t count', s.won === 3 && s.lost === 1 && s.closed === 1 && Math.abs(s.winRate - 0.75) < 1e-9);
  check('dash: work-order rate over field + shop wins', s.fieldShopWins === 2 && s.workOrders === 1 && s.workOrderRate === 0.5);
  check('dash: first response median (2 h, 4 h, 6 h → 4 h)', s.medianFirstResponseHours === 4 && s.firstResponseCount === 3);
  check('dash: win → work order in days (sent 4 days ago, opened 2 days ago)', s.medianDaysToWorkOrder === 2 && s.workOrderTimingCount === 1);
  check('dash: waiting, reminders, escalations', s.waitingOnService === 2 && s.reminders === 3 && s.escalated === 1 && s.open === 1);
  check('dash: empty is safe', (() => { const e = X.summary([]); return e.winRate === null && e.workOrderRate === null && e.medianFirstResponseHours === null && e.cases === 0; })());
  const ob = X.outcomeBreakdown(in90);
  check('dash: outcomes by tier', JSON.stringify(ob.map(o => o.count)) === '[1,1,1,1,1]' && ob[0].label === 'Won · Field Service');
  const tc = X.topCodes(in90, codes);
  check('dash: top codes with today\'s level, alerts counted', tc[0].code === 'M0217' && tc[0].cases === 4 && tc[0].level === 'critical'
    && tc.find(c => c.code === 'C1047-00').level === 'ignore' && tc.find(c => c.code === 'C1047-00').alerts === 4 && tc.find(c => c.code === 'E00009818').level === 'noncritical');
  check('dash: level counts', JSON.stringify(X.levelCounts(in90, codes)) === JSON.stringify({ critical: 4, noncritical: 1, ignore: 1 }));
  const tm = X.topMachines(in90);
  check('dash: machines by model, with wins / work orders / top code', tm[0].model === 'T770 T4' && tm[0].cases === 4 && tm[0].won === 2 && tm[0].workOrders === 1 && tm[0].topCode === 'M0217' && tm[1].model === 'T66' && tm[1].cases === 2);
  const sb = X.serialBreaks(in90);
  check('dash: serial breaks count machines and cases', sb[0].model === 'T770 T4' && sb[0].prefix === 'AT63' && sb[0].machines === 2 && sb[0].cases === 4 && sb.find(r => r.prefix === 'B4SB').machines === 2);
  const br = X.byBranch(in90, ['Indy', 'Anderson', 'Columbus']);
  check('dash: by branch, empty branches dropped, no-branch row', br[0].branch === 'Indy' && br[0].cases === 3 && br.find(b => b.branch === 'Anderson').winRate === 0.5 && !br.some(b => b.branch === 'Columbus') && br.some(b => b.branch === 'No branch'));
  const ds = X.byDestination(in90);
  check('dash: who follows through', ds.find(d => d.destination === 'Field Service').workOrderRate === 1 && ds.find(d => d.destination === 'Indy South Service').escalated === 1
    && ds.find(d => d.destination === 'Indy South Service').workOrderRate === 0 && ds.find(d => d.destination === 'Indy South Parts').fieldShop === 0);
  check('dash: lost reasons', JSON.stringify(X.lostReasons(in90)) === JSON.stringify([{ reason: 'Customer declined', count: 1 }]));
  const wk = X.weekly(cases, 12, NOW);
  check('dash: 12 weeks, cases and wins land in their week', wk.length === 12 && wk.reduce((n, w) => n + w.cases, 0) === 6 && wk.reduce((n, w) => n + w.won, 0) === 3);
  check('dash: formatting', X.formatHours(0.5) === '30 min' && X.formatHours(4) === '4 h' && X.formatHours(72) === '3 days' && X.formatHours(null) === '—'
    && X.formatDays(0.2) === 'same day' && X.formatDays(1) === '1 day' && X.formatDays(2.5) === '2.5 days' && X.formatPct(0.756) === '76%' && X.formatPct(null) === '—');
  check('dash: median', X.median([3, 1, 2]) === 2 && X.median([4, 1, 2, 3]) === 2.5 && X.median([]) === null);
  check('dash: a Telematics view, open to telematics users only', A.TELEMATICS_VIEWS.includes(A.TELEMATICS_DASHBOARD_VIEW) && A.workspaceOfView(A.TELEMATICS_DASHBOARD_VIEW) === 'telematics'
    && A.canOpenView(A.TELEMATICS_DASHBOARD_VIEW, { role: 'user', leadAccess: false, telematicsAccess: true }, []) && !A.canOpenView(A.TELEMATICS_DASHBOARD_VIEW, { role: 'user' }, []));
}

/* ---------- Password resets (Nov 2026) ---------- */
{
  const { createRequire } = await import('node:module');
  const P = createRequire(import.meta.url)('../functions/passwordRules.js');
  const C = await import('../src/lib/password.js');
  const samples = ['', 'short', 'exactly8', ' leading1', 'trailing1 ', 'x'.repeat(128), 'x'.repeat(129), 'Good-Pass-2026', null, 42];
  check('pw: browser and server rules agree', samples.every(s => P.passwordProblem(s) === C.passwordProblem(s)) && P.PASSWORD_MIN === C.PASSWORD_MIN && P.PASSWORD_MAX === C.PASSWORD_MAX);
  check('pw: rules', P.passwordProblem('exactly8') === '' && /at least 8/.test(P.passwordProblem('short')) && /at most/.test(P.passwordProblem('x'.repeat(129)))
    && /space/.test(P.passwordProblem(' leading1')) && P.passwordProblem('') === 'Enter a password.' && P.passwordProblem(null) === 'Enter a password.');
  check('pw: normalizeEmail', P.normalizeEmail('  Erin@Example.COM ') === 'erin@example.com' && P.normalizeEmail('nope') === '' && P.normalizeEmail('a b@c.d') === '' && P.normalizeEmail(undefined) === '');
  const T0 = Date.parse('2026-11-18T15:00:00Z');
  const d1 = P.resetRateDecision(null, T0);
  check('pw: first reset allowed and recorded', d1.allowed && d1.next.times.length === 1 && d1.next.times[0] === T0);
  check('pw: second within a minute throttled', !P.resetRateDecision(d1.next, T0 + 30e3).allowed);
  check('pw: after a minute allowed', P.resetRateDecision(d1.next, T0 + 61e3).allowed);
  const five = { times: [0, 1, 2, 3, 4].map(i => T0 + i * 120e3) };
  check('pw: five an hour, then throttled', !P.resetRateDecision(five, T0 + 10 * 60e3).allowed);
  const later = P.resetRateDecision(five, T0 + 3600e3 + 1);
  check('pw: old attempts age out', later.allowed && later.next.times.length === 5);
  check('pw: junk stored state is ignored', P.resetRateDecision({ times: ['x', null, T0 + 9e9] }, T0).allowed);
  check('pw: change-password checks', C.newPasswordProblem({ current: '', next: 'abcdefgh', confirm: 'abcdefgh' }).startsWith('Enter the temporary')
    && /match/.test(C.newPasswordProblem({ current: 'tmp', next: 'abcdefgh', confirm: 'abcdefgX' }))
    && /different/.test(C.newPasswordProblem({ current: 'abcdefgh', next: 'abcdefgh', confirm: 'abcdefgh' }))
    && /at least 8/.test(C.newPasswordProblem({ current: 'tmp', next: 'abc', confirm: 'abc' }))
    && C.newPasswordProblem({ current: 'tmp-pass', next: 'New-Pass-2026', confirm: 'New-Pass-2026' }) === '');
  check('pw: Firebase error messages', /incorrect/.test(C.changePasswordError('auth/invalid-credential')) && /incorrect/.test(C.changePasswordError('auth/wrong-password'))
    && /weak/.test(C.changePasswordError('auth/weak-password')) && /Too many/.test(C.changePasswordError('auth/too-many-requests')) && /Could not/.test(C.changePasswordError('')));
  const idx = readFileSync(join(root, 'functions/index.js'), 'utf8');
  check('pw: forgot-password is a us-south1 callable in PROBES', /exports\.requestPasswordReset = onCall\(\s*\{\s*secrets: \[RESEND_API_KEY\],\s*region: 'us-south1'/.test(idx));
  const rules = readFileSync(join(root, 'firestore.rules'), 'utf8');
  check('pw: a user may clear, never set, mustChangePassword', /changed\(\)\.hasOnly\(\['name', 'mustChangePassword'\]\)\s*&& request\.resource\.data\.mustChangePassword == false/.test(rules));
  check('pw: app gates on mustChangePassword and the modal offers both modes', /if \(mustChangePassword\) \{/.test(app) && /'Set it myself'/.test(app) && /'Email a temporary password'/.test(app));
}

/* ---------- Telematics: Service Due (Nov 19, 2026) ---------- */
{
  const { createRequire } = await import('node:module');
  const I = createRequire(import.meta.url)('../functions/telematicsIntakeRules.js');
  const TR = createRequire(import.meta.url)('../functions/telematicsRules.js');
  const T = await import('../src/lib/telematics.js');
  const X = await import('../src/lib/telematicsStats.js');
  const A = await import('../src/lib/access.js');
  const BR = ['Anderson', 'Columbus', 'Ellettsville', 'Indy', 'Indy North'];
  const sx1 = readFileSync(join(root, 'scripts/fixtures/telematics-service-email-1.html'), 'utf8');
  const sx2 = readFileSync(join(root, 'scripts/fixtures/telematics-service-email-2.html'), 'utf8');
  const fx1 = readFileSync(join(root, 'scripts/fixtures/telematics-fault-email-1.html'), 'utf8');

  const s1 = I.parseBobcatEmail({ subject: 'Fw: 1500 Hr Service Due - SAMPLE TURF &amp; GRADING LLC - b4sb00001 - T66 ', html: sx1 }, BR);
  const b1 = s1.alert || {};
  check('service: forwarded email is read as service due', s1.ok && s1.type === 'service' && b1.kind === 'service');
  check('service: machine, hours, interval, kit', b1.serial === 'B4SB00001' && b1.model === 'T66' && b1.hours === 1460.2
    && b1.service.interval === 1500 && b1.service.kitNumber === '7400001' && b1.service.pmEndDate === '' && b1.service.pmEndHours === '');
  check('service: came-due time in CST', b1.service.dueAt === '2026-11-18T19:12:00.000Z', b1.service && b1.service.dueAt);
  check('service: customer, owner, Columbus branch (forwarder signature ignored)', b1.customer.name === 'SAMPLE TURF & GRADING LLC' && b1.customer.phone === '+1 317 555 0142'
    && b1.customer.ownerContact === 'Jordan Sample' && b1.customer.ownerEmail === 'jordan@example.com' && b1.branch === 'Columbus' && b1.location.lat === 39.4);
  const s2 = I.parseBobcatEmail({ subject: 'Fw: 1000 Hr Service Due - b5w500002 - E40', html: sx2 }, BR);
  const b2 = s2.alert || {};
  check('service: no customer section, blank kit, Ellettsville (AR fallback list)', s2.ok && b2.serial === 'B5W500002' && b2.customer.name === '' && b2.service.kitNumber === ''
    && b2.service.interval === 1000 && b2.branch === 'Ellettsville');
  check('service: AR numbers for Ellettsville and Columbus', I.branchFromDealer({ name: 'odd', ar: '2000007727' }, BR) === 'Ellettsville' && I.branchFromDealer({ name: 'odd', ar: '2000007728' }, BR) === 'Columbus');
  check('service: customer from the subject when the body has none', (I.parseServiceEmail({ subject: 'FW: 750 Hr Service Due - ACME - B4SB12345 - T66', text: 'Asset Information\nSerial Number: B4SB12345\nService Information\nNext Maintenance Interval: 750' }, BR).alert || {}).customer.name === 'ACME');
  check('service: no interval anywhere = unreadable', I.parseBobcatEmail({ subject: 'Service Due', text: 'coming due for service\nAsset Information\nSerial Number: B4SB12345' }, BR).reason === 'unreadable');
  const f1 = I.parseBobcatEmail({ subject: 'Fw: Critical Fault Code - ACME - x - T770 T4', html: '<p>Thanks,</p><p>Someone</p><hr><p>From: Bobcat Company</p>' + fx1 }, BR);
  check('service: a forwarded fault email is still a fault', f1.ok && f1.type === 'fault' && f1.alert.kind === 'fault' && f1.alert.fault.code === 'M0217');
  check('service: other mail is not-bobcat', I.parseBobcatEmail({ subject: 'Lunch?', text: 'noon' }, BR).reason === 'not-bobcat');

  // Cases
  const sc = I.newCaseFromAlert(b1, { now: 'N', messageId: 'm1' });
  check('service: new case on Service Due, always New, no code level', sc.kind === 'service' && sc.status === 'new' && !sc.codeLevel && !sc.fault && sc.service.interval === 1500
    && sc.alerts[0].interval === 1500 && sc.branch === 'Columbus' && sc.history[0].kind === 'service');
  const fc = { id: 'f', serial: 'B4SB00001', status: 'working', createdAt: '2026-11-01' };
  const sv = { id: 's', kind: 'service', serial: 'B4SB00001', status: 'new', createdAt: '2026-11-02' };
  check('service: never joins a fault case, and a fault never joins a service case', I.caseForAlert([fc], b1) === null && I.caseForAlert([sv], { serial: 'B4SB00001', kind: 'fault', fault: { code: 'M1' } }) === null);
  check('service: joins the machine\'s open service case', I.caseForAlert([fc, sv], b1).id === 's' && I.caseForAlert([{ ...sv, status: 'completed' }], b1) === null);
  check('service: label', I.serviceLabel(sc) === '1500 hr service' && T.serviceLabel(sc) === '1500 hr service' && T.serviceLabel({}) === 'Service');

  // Front end
  check('service: kinds', T.caseKind(sc) === 'service' && T.caseKind({}) === 'fault' && T.caseKind({ kind: 'fault' }) === 'fault');
  check('service: raised-at and sorting use the due date', T.caseRaisedAt(sc) === '2026-11-18T19:12:00.000Z' && T.caseRaisedAt({ createdAt: 'C' }) === 'C' && T.sortCases([{ id: 'a', service: { dueAt: '2026-11-01' } }, { id: 'b', fault: { startAt: '2026-11-03' } }])[0].id === 'b');
  check('service: search finds interval and kit', T.caseMatchesQuery(sc, '1500 hr') && T.caseMatchesQuery(sc, '7400001') && !T.caseMatchesQuery(sc, '2000 hr'));
  const m = T.buildManualCase({ kind: 'service', customerName: 'X', serial: 'b4sb12345', interval: '750', kitNumber: '7402486' }, 'u', 'N');
  check('service: manual case', !m.errors.length && m.doc.kind === 'service' && m.doc.service.interval === 750 && m.doc.service.kitNumber === '7402486' && !m.doc.fault);
  check('service: manual case needs an interval', T.buildManualCase({ kind: 'service', customerName: 'X', serial: 'B4SB12345' }, 'u', 'N').errors.some(e => /interval/.test(e)));
  check('service: manual fault cases still get kind fault', T.buildManualCase({ customerName: 'X', serial: 'B4SB12345', code: 'M0217' }, 'u', 'N').doc.kind === 'fault');
  check('service: own lost reasons, accepted by loseChange', T.lostReasonsFor(sc).includes('Customer does their own maintenance') && !T.lostReasonsFor({}).includes('Customer does their own maintenance')
    && T.loseChange({ reason: 'Customer does their own maintenance' }, 'u', 'N').patch.status === 'lost');
  check('service: hand-off subject names the interval', TR.handoffSubject({ ...sc, outcome: { tier: 'shop' } }) === 'Telematics: Shop (in-house) — SAMPLE TURF & GRADING LLC — T66 B4SB00001 — 1500 hr service due');
  check('service: a Telematics view, telematics users only', A.TELEMATICS_VIEWS.includes(A.TELEMATICS_SERVICE_VIEW) && A.workspaceOfView(A.TELEMATICS_SERVICE_VIEW) === 'telematics'
    && A.canOpenView(A.TELEMATICS_SERVICE_VIEW, { role: 'user', leadAccess: false, telematicsAccess: true }, []) && !A.canOpenView(A.TELEMATICS_SERVICE_VIEW, { role: 'user' }, []));

  // Reports
  const won = (o) => ({ status: 'completed', outcome: { result: 'won', tier: 'shop' }, workOrder: { number: 'M1' }, ...o });
  const rc = [
    { kind: 'service', service: { interval: 1500 }, ...won({}) },
    { kind: 'service', service: { interval: 1500 }, status: 'lost' },
    { kind: 'service', service: { interval: 500 }, status: 'new' },
    { fault: { code: 'M0217' }, status: 'new' }
  ];
  check('reports: kind filter', X.ofKind(rc, 'service').length === 3 && X.ofKind(rc, 'fault').length === 1 && X.ofKind(rc, 'all').length === 4);
  const ti = X.topIntervals(rc);
  check('reports: service due by interval', ti.length === 2 && ti[0].interval === 1500 && ti[0].cases === 2 && ti[0].won === 1 && ti[0].winRate === 0.5 && ti[0].workOrders === 1 && ti[1].winRate === null);
}

/* ---------- LMT inbox: only wip@ (Nov 19, 2026) ---------- */
{
  const { createRequire } = await import('node:module');
  const W = createRequire(import.meta.url)('../functions/telematicsWipRules.js');
  const IN = 'wip@eakooxena.resend.app';
  check('inbox: exact address is ours', W.isAddressedTo({ to: ['wip@eakooxena.resend.app'] }, IN) && W.isAddressedTo({ to: ['LMT <WIP@Eakooxena.Resend.App>'] }, IN)
    && W.isAddressedTo({ to: ['someone@x.com'], cc: ['wip@eakooxena.resend.app'] }, IN) && W.isAddressedTo({ received_for: ['wip@eakooxena.resend.app'] }, IN));
  check('inbox: PTN mail is ignored', !W.isAddressedTo({ to: ['ptn@eakooxena.resend.app'] }, IN) && !W.isAddressedTo({ to: ['PTN Orders <ptn@eakooxena.resend.app>'], received_for: ['ptn@eakooxena.resend.app'] }, IN));
  check('inbox: look-alikes are ignored', !W.isAddressedTo({ to: ['xwip@eakooxena.resend.app'] }, IN) && !W.isAddressedTo({ to: ['wip@eakooxena.resend.app.evil.com'] }, IN)
    && !W.isAddressedTo({ to: ['wip@other.resend.app'] }, IN));
  check('inbox: no address set = nothing is ours', !W.isAddressedTo({ to: ['wip@eakooxena.resend.app'] }, '') && !W.isAddressedTo({}, IN));
}

/* ---------- Paging: at most 50 rows a page (Nov 20, 2026) ---------- */
{
  const P = await import('../src/lib/paging.js');
  const list = Array.from({ length: 123 }, (_, i) => i);
  check('paging: never more than 50', P.MAX_PAGE_SIZE === 50 && Math.max(...P.PAGE_SIZE_OPTIONS) === 50 && P.pageOf(list, 1, 200).length === 50 && P.pageOf(list, 1, 50).length === 50);
  check('paging: page size clamps', P.clampPageSize(100) === 50 && P.clampPageSize('200') === 50 && P.clampPageSize(25) === 25 && P.clampPageSize(30) === 25
    && P.clampPageSize(10) === 25 && P.clampPageSize('junk') === 50 && P.clampPageSize(0) === 50 && P.clampPageSize(null) === 50);
  check('paging: pages and slices', P.pageCount(123, 50) === 3 && P.pageCount(0, 50) === 1 && P.pageOf(list, 3, 50).length === 23 && P.pageOf(list, 3, 50)[0] === 100
    && P.pageOf(list, 2, 25)[0] === 25);
  check('paging: out-of-range pages clamp', P.clampPage(9, 123, 50) === 3 && P.clampPage(0, 123, 50) === 1 && P.clampPage(-2, 0, 50) === 1 && P.pageOf(list, 9, 50)[0] === 100);
  check('paging: the page holding a row', P.pageContaining(0, 50) === 1 && P.pageContaining(49, 50) === 1 && P.pageContaining(50, 50) === 2 && P.pageContaining(-1, 50) === 1);
  check('paging: every list uses it, no 100/200 option left', (app.match(/\{paged\.controls\}/g) || []).length >= 7 && /PaginationControls/.test(app)
    && !/<option value=\{100\}>|<option value=\{200\}>/.test(app));
}

/* ---------- Customer Asset Management updates (Nov 20, 2026) ---------- */
{
  const { createRequire } = await import('node:module');
  const I = createRequire(import.meta.url)('../functions/telematicsIntakeRules.js');
  const T = await import('../src/lib/telematics.js');
  const A = await import('../src/lib/access.js');
  const S = await import('../src/lib/telematicsSeed.js');
  const NOW = '2026-11-20T15:00:00.000Z';
  const ago = (h) => new Date(Date.parse(NOW) - h * 3600e3).toISOString();
  const alert = { kind: 'fault', serial: 'B4SB12345', fault: { code: 'M0117' } };
  const mk = (alerts, extra = {}) => ({ serial: 'B4SB12345', status: 'new', alerts: alerts.map(([h, code]) => ({ at: ago(h), code })), ...extra });

  check('repeat: settings copies agree', JSON.stringify(I.REPEAT_DEFAULTS) === JSON.stringify(T.REPEAT_DEFAULTS)
    && [undefined, { repeat: { count: 5, days: 7 } }, { repeat: { count: 1, days: 0 } }, { repeat: { count: '4', days: 'x' } }].every(s => JSON.stringify(I.repeatSettings(s)) === JSON.stringify(T.repeatSettings(s))));
  check('repeat: 3rd non-critical alert in 3 days → Critical', (I.repeatCritical({ cases: [mk([[10, 'M0117'], [50, 'M0117']])], alert, level: 'noncritical', now: NOW }) || {}).seen === 3);
  check('repeat: only 2 → not yet', I.repeatCritical({ cases: [mk([[10, 'M0117']])], alert, level: 'noncritical', now: NOW }) === null);
  check('repeat: older than the window does not count', I.repeatCritical({ cases: [mk([[10, 'M0117'], [80, 'M0117']])], alert, level: 'ignore', now: NOW }) === null);
  check('repeat: a different code does not count', I.repeatCritical({ cases: [mk([[10, 'M0117'], [20, 'P1061-97']])], alert, level: 'noncritical', now: NOW }) === null);
  check('repeat: another machine (same customer) does not count', I.repeatCritical({ cases: [mk([[10, 'M0117'], [20, 'M0117']], { serial: 'B4SB99999' })], alert, level: 'noncritical', now: NOW }) === null);
  check('repeat: counts across the machine\'s cases', (I.repeatCritical({ cases: [mk([[10, 'M0117']]), mk([[30, 'M0117']], { status: 'closed' })], alert, level: 'ignore', now: NOW }) || {}).level === 'ignore');
  check('repeat: critical codes and service never', I.repeatCritical({ cases: [mk([[1, 'M0117'], [2, 'M0117']])], alert, level: 'critical', now: NOW }) === null
    && I.repeatCritical({ cases: [], alert: { kind: 'service', serial: 'X' }, level: 'noncritical', now: NOW }) === null);
  check('repeat: settings change the rule', (I.repeatCritical({ cases: [mk([[100, 'M0117']])], alert, level: 'noncritical', now: NOW, settings: { repeat: { count: 2, days: 5 } } }) || {}).count === 2);
  const rc = I.repeatCritical({ cases: [mk([[10, 'M0117'], [50, 'M0117']])], alert, level: 'noncritical', now: NOW });
  check('repeat: the note says it is non-critical and why', /Moved to Critical/.test(I.repeatNoteText(rc)) && /3 times in 3 days/.test(I.repeatNoteText(rc)) && /Non-critical/.test(I.repeatNoteText(rc)));

  const codes = { M0117: { code: 'M0117', level: 'noncritical', reviewed: true }, X1: { code: 'X1', level: 'ignore' } };
  const fc = (code, h, extra = {}) => ({ fault: { code, startAt: ago(h) }, ...extra });
  check('level: repeat overrides the Code List', T.caseLevel(fc('M0117', 1, { repeatCritical: rc }), codes) === 'critical' && T.caseLevel(fc('M0117', 1), codes) === 'noncritical' && T.caseLevel({ kind: 'service' }, codes) === null);
  const order = T.sortFaultCases([fc('X1', 1, { id: 'ign' }), fc('M0117', 2, { id: 'nc' }), fc('ZZ9', 30, { id: 'crit-old' }), fc('ZZ9', 3, { id: 'crit-new' }), fc('M0117', 40, { id: 'rep', repeatCritical: rc })], codes).map(c => c.id);
  check('sort: critical (repeats too) first, newest first within', JSON.stringify(order) === JSON.stringify(['crit-new', 'crit-old', 'rep', 'nc', 'ign']), JSON.stringify(order));
  check('close: critical and repeat-critical can\'t close; service never', !T.canCloseCase(fc('ZZ9', 1), codes) && !T.canCloseCase(fc('M0117', 1, { repeatCritical: rc }), codes)
    && T.canCloseCase(fc('M0117', 1), codes) && T.canCloseCase(fc('X1', 1), codes) && !T.canCloseCase({ kind: 'service' }, codes));
  {
    const TR = (await import('node:module')).createRequire(import.meta.url)('../functions/telematicsRules.js');
    const fx = [{ customer: { name: 'ACME', ownerAccount: 'Owner LLC' } }, { customer: { ownerAccount: 'Owner LLC', ownerContact: 'Pat' } }, { customer: { ownerContact: 'Pat' } }, { customer: {} }, {}, null];
    check('customer name: falls back to owner account, then owner contact', fx.map(T.caseCustomerName).join('|') === 'ACME|Owner LLC|Pat|||');
    check('drift: caseCustomerName matches the server', fx.every(c => T.caseCustomerName(c) === TR.caseCustomerName(c)));
    check('customer name: hand-off subject uses the fallback', /Owner LLC/.test(TR.handoffSubject({ customer: { ownerAccount: 'Owner LLC' }, outcome: { tier: 'field' }, model: 'E48', serial: 'B6EC13922' })));
    check('customer name: search finds the owner account', T.caseMatchesQuery({ serial: 'X', customer: { ownerAccount: 'Bart Brown LLC' } }, 'bart brown'));
    check('app: board, case page and Won dialog use caseCustomerName', !/\(c\.customer && c\.customer\.name\) \|\|/.test(app) && /caseCustomerName\(c\) \|\| 'Customer'/.test(app));
  }
  {
    // Service contacts (client, Dec 11)
    const TR = (await import('node:module')).createRequire(import.meta.url)('../functions/telematicsRules.js');
    check('contact key: serial upper-case, no spaces or slashes; matches the server', T.serviceContactKey(' b6ec 13922 ') === 'B6EC13922' && T.serviceContactKey('A/B') === 'A_B'
      && ['b6ec13922', 'x/y 1', '', null].every(s => T.serviceContactKey(s) === TR.serviceContactKey(s)));
    check('contact clean: trims, empty = remove, bad phone refused', JSON.stringify(T.cleanServiceContact({ name: '  Jo   Smith ', phone: ' (317) 555-0100 ' })) === JSON.stringify({ ok: true, contact: { name: 'Jo Smith', phone: '(317) 555-0100' } })
      && T.cleanServiceContact({ name: ' ', phone: '' }).contact === null && !T.cleanServiceContact({ phone: 'call me' }).ok && !T.cleanServiceContact({ phone: '555' }).ok
      && T.cleanServiceContact({ name: 'Jo' }).ok && T.cleanServiceContact({ phone: '317.555.0100 x12' }).ok);
    const book = { B6EC13922: { name: 'Jo', phone: '317-555-0100', serial: 'B6EC13922' } };
    check('contact carries to every case on the machine', T.serviceContactFor({ serial: 'b6ec13922' }, book).name === 'Jo' && T.serviceContactFor({ serial: 'OTHER1' }, book) === null);
    check('contact: search finds a case by its service contact', T.caseMatchesQuery({ serial: 'B6EC13922', customer: {} }, 'jo 0100', book.B6EC13922) && !T.caseMatchesQuery({ serial: 'B6EC13922', customer: {} }, 'jo'));
    const ct = T.serviceContactExportTable([{ id: 'B6EC13922', serial: 'B6EC13922', name: 'Jo', phone: '317-555-0100', updatedAt: '2026-12-11T15:00:00Z', updatedBy: 'u1' }, { id: 'EMPTY1' }],
      [{ serial: 'B6EC13922', model: 'E48', customer: { ownerAccount: 'Owner LLC' }, createdAt: '2026-12-06' }], (id) => (id === 'u1' ? 'Carter' : ''));
    check('contact export: one row per machine with its newest case', ct.rows.length === 1 && ct.rows[0].join('|') === 'This machine|B6EC13922|E48|Owner LLC|Jo|317-555-0100|2026-12-11|Carter');
    // Customer-wide contacts (Dec 11, "Weihe has 25 machines")
    const w1 = { serial: 'W1', customer: { name: 'Weihe Construction, Inc.' } }, w2 = { serial: 'W2', customer: { name: 'WEIHE CONSTRUCTION INC' } }, w3 = { serial: 'W3', customer: { name: 'Weihe Construction Inc' } };
    check('customer key: punctuation and case ignored; server copy agrees', T.customerContactKey(w1) === 'CUST_WEIHECONSTRUCTIONINC' && T.customerContactKey(w2) === T.customerContactKey(w1)
      && T.customerContactKey({ customer: {} }) === '' && T.customerContactKey({ customer: { ownerAccount: 'Bart Brown LLC' } }) === 'CUST_BARTBROWNLLC'
      && [w1, { customer: { ownerAccount: 'a.b' } }, {}, null].every(c => T.customerContactKey(c) === TR.customerContactKey(c)));
    const wbook = { CUST_WEIHECONSTRUCTIONINC: { scope: 'customer', customerName: 'Weihe Construction, Inc.', name: 'Dan', phone: '317-555-0200' }, W3: { scope: 'machine', serial: 'W3', name: 'Site boss', phone: '317-555-0300' } };
    check('customer contact: every machine without its own uses it', T.serviceContactFor(w1, wbook).name === 'Dan' && T.serviceContactFor(w1, wbook).scope === 'customer' && T.serviceContactFor(w2, wbook).name === 'Dan');
    check('customer contact: a machine\'s own contact wins, and notes the customer one', T.serviceContactFor(w3, wbook).name === 'Site boss' && T.serviceContactFor(w3, wbook).scope === 'machine' && T.serviceContactFor(w3, wbook).customerWide.name === 'Dan');
    check('customer contact: old machine docs (no scope) still work', T.serviceContactFor({ serial: 'b6ec13922' }, book).scope === 'machine');
    check('customer contact: machine count', T.customerMachineCount([w1, w2, w3, { ...w1, id: 'again' }, { serial: 'X', customer: { name: 'Other' } }], 'CUST_WEIHECONSTRUCTIONINC') === 3);
    const ce = T.serviceContactExportTable([wbook.W3, { id: 'CUST_WEIHECONSTRUCTIONINC', ...wbook.CUST_WEIHECONSTRUCTIONINC }], [w3]);
    check('contact export: customer-wide rows first', ce.rows.map(r => r[0] + '/' + r[1]).join() === 'All machines for the customer/All machines,This machine/W3' && ce.rows[0][3] === 'Weihe Construction, Inc.');
    const X = await import('../src/lib/telematicsExport.js');
    const xt = X.caseExportTable([{ serial: 'B6EC13922', kind: 'fault', status: 'new', fault: { code: 'E1' } }], 'fault', { contacts: book });
    check('case export: Service contact columns', xt.headers.includes('Service contact') && xt.rows[0][xt.headers.indexOf('Service contact phone')] === '317-555-0100');
    const rules = readFileSync(join(root, 'firestore.rules'), 'utf8');
    check('rules: service contacts — telematics users, name/phone only, own uid, id = serial or CUST_ + customer key', /match \/telematicsContacts\/\{key\}/.test(rules)
      && /get\('serial', ''\) == key/.test(rules) && /key == 'CUST_' \+ request\.resource\.data\.get\('customerKey', ''\)/.test(rules) && /hasOnly\(\['scope', 'serial', 'customerKey', 'name', 'phone'/.test(rules));
    check('hand-off email falls back to the customer-wide contact', /\[telematics\.serviceContactKey\(c && c\.serial\), telematics\.customerContactKey\(c\)\]/.test(readFileSync(join(root, 'functions/index.js'), 'utf8')));
    const fnSrc = readFileSync(join(root, 'functions/index.js'), 'utf8');
    check('hand-off email carries the service contact', /row\('Service contact'/.test(fnSrc) && (fnSrc.match(/contact: await serviceContactOf\(c\)/g) || []).length === 2);
  }
  check('close: admins close anything, any status, except already closed', T.canCloseCase(fc('ZZ9', 1), codes, { isAdmin: true })
    && T.canCloseCase({ kind: 'service', status: 'new' }, codes, { isAdmin: true }) && T.canCloseCase({ status: 'sent' }, codes, { isAdmin: true })
    && T.canCloseCase({ status: 'completed' }, codes, { isAdmin: true }) && T.canCloseCase({ status: 'lost' }, codes, { isAdmin: true })
    && !T.canCloseCase({ status: 'closed' }, codes, { isAdmin: true }) && !T.canCloseCase(fc('ZZ9', 1), codes, { isAdmin: false }));
  check('app: admin close wiring (case page + board)', /canCloseCase\(c, codesById, \{ isAdmin \}\)/.test(app) && /onCloseMany=\{currentUser\.role === 'admin' \? closeCases : null\}/.test(app)
    && /isAdmin=\{currentUser\.role === 'admin'\}/.test(app) && /!isOpenStatus && isAdmin && closable/.test(app));

  const call = T.callEntry({ result: 'Left a voicemail', text: ' back Tues ' }, 'u', NOW);
  check('call log: entry with result and optional note', call.call.result === 'Left a voicemail' && call.text === 'back Tues' && call.by === 'u' && T.callEntry({ result: 'nope' }, 'u') === null
    && T.callEntry({ result: 'No answer' }, 'u', NOW).text === '');
  check('call log: count and email line', T.callCount({ notes: [call, { text: 'x' }, T.callEntry({ result: 'No answer' }, 'u', NOW)] }) === 2
    && T.noteLine(call) === 'Call — Left a voicemail: back Tues' && T.noteLine({ text: 'hi' }) === 'hi');

  check('codes: escaped text is cleaned', T.decodeEntities('Sensor &quot;B&quot; &amp; &#39;x&#39;') === 'Sensor "B" & \'x\'' && T.cleanCodeDoc({ summary: 'A &quot;B&quot;' }).summary === 'A "B"'
    && !S.TELEMATICS_SEED_CODES.some(c => /&(quot|amp|#\d+);/.test(c.summary)));
  check('rename: the dashboard is Customer Asset Management', A.WORKSPACES.find(w => w.id === 'telematics').label === 'Customer Asset Management');
}

/* ---------- Fault Codes / Service Due export (Nov 20, 2026) ---------- */
{
  const E = await import('../src/lib/telematicsExport.js');
  const codes = { M0117: { code: 'M0117', level: 'noncritical', reviewed: true } };
  const cases = [
    { id: 'a', status: 'new', serial: 'B4SB1', model: 'T66', branch: 'Indy', customer: { name: 'A Co', phone: '317' }, fault: { code: 'M0217', summary: 'Filter', startAt: '2026-11-20T15:00:00Z' }, createdAt: '2026-11-20T15:00:00Z', alertCount: 2,
      notes: [{ id: 'n1', at: '2026-11-20T16:00:00Z', by: 'u1', text: 'vm', call: { result: 'Left a voicemail' } }, { id: 'n2', at: '2026-11-20T17:00:00Z', text: 'x' }] },
    { id: 'b', status: 'sent', serial: 'B4SB2', fault: { code: 'M0117', startAt: '2026-11-20T18:00:00Z' }, repeatCritical: { seen: 3, days: 3, level: 'noncritical' },
      outcome: { result: 'won', tier: 'field', destinationName: 'Field Service', sentAt: '2026-11-20T19:00:00Z', sentBy: 'u1' }, followUp: { bumps: 2 } },
    { id: 'c', status: 'lost', serial: 'B4SB3', fault: { code: 'M0117', startAt: '2026-11-19T18:00:00Z' }, outcome: { result: 'lost', reason: 'Customer declined', note: 'no budget' } },
    { id: 's', kind: 'service', status: 'completed', serial: 'B4SC1', service: { interval: 1500, dueAt: '2026-11-18T19:12:00Z', kitNumber: '7400001' },
      outcome: { result: 'won', tier: 'shop', destinationName: 'Indy Service' }, workOrder: { number: 'M1063768', openedOn: '2026-11-19' } }
  ];
  const opts = { codesById: codes, userName: (id) => ({ u1: 'Carter' })[id] || '', caseUrl: (id) => `https://lmt/?case=${id}` };
  const f = E.caseExportTable(cases, 'fault', opts);
  const col = (t, h) => t.headers.indexOf(h);
  check('export: fault table only has fault cases, every row as long as the header', f.rows.length === 3 && f.rows.every(r => r.length === f.headers.length) && !f.headers.includes('Interval (hrs)'));
  check('export: critical first, repeat shown as Critical', f.rows[0][col(f, 'Serial')] === 'B4SB2' && f.rows[0][col(f, 'Level')] === 'Critical' && /3 times in 3 days/.test(f.rows[0][col(f, 'Repeat')])
    && f.rows[2][col(f, 'Level')] === 'Non-critical');
  const ra = f.rows.find(r => r[col(f, 'Serial')] === 'B4SB1');
  check('export: calls, times sent, link, Indy time', ra[col(f, 'Calls')] === 1 && ra[col(f, 'Last call')] === 'Left a voicemail' && ra[col(f, 'Times Bobcat sent it')] === 2
    && ra[col(f, 'Link')] === 'https://lmt/?case=a' && ra[col(f, 'Fault started')] === '2026-11-20 10:00' && ra[col(f, 'Tab')] === 'New');
  const rb = f.rows[0];
  check('export: won to, sent by, reminders', rb[col(f, 'Outcome')] === 'Won' && rb[col(f, 'Won to')] === 'Field Service' && rb[col(f, 'Sent by')] === 'Carter' && rb[col(f, 'Reminders sent')] === 2 && rb[col(f, 'Tab')] === 'Sent On');
  check('export: lost reason with note', f.rows[2][col(f, 'Lost / closed reason')] === 'Customer declined — no budget');
  const s = E.caseExportTable(cases, 'service', opts);
  check('export: service table has interval and kit, no code columns', s.rows.length === 1 && s.headers.includes('Interval (hrs)') && !s.headers.includes('Code')
    && s.rows[0][col(s, 'Interval (hrs)')] === 1500 && s.rows[0][col(s, 'Kit number')] === '7400001' && s.rows[0][col(s, 'Work order')] === 'M1063768'
    && s.rows[0][col(s, 'Won to')] === 'Shop (in-house) → Indy Service');
  const sh = E.caseExportSheets(cases, 'fault', opts);
  check('export: whole board = All + a sheet per non-empty tab', JSON.stringify(sh.map(x => [x.name, x.rows.length])) === JSON.stringify([['All', 3], ['New', 1], ['Sent On', 1], ['Archive', 1]]));
  check('export: file names', E.exportFileName('fault', 'New · Critical · Indy', 'xlsx', '2026-11-20T12:00:00Z') === 'ind-fault-codes-new-critical-indy-2026-11-20.xlsx'
    && E.exportFileName('service', 'all', 'csv', '2026-11-20T12:00:00Z') === 'ind-service-due-all-2026-11-20.csv');
  check('export: on both boards', (app.match(/<CaseExportMenu /g) || []).length === 1 && /TelematicsBoardView key=\{boardKind\}/.test(app));
}

/* ---------- Every function declares the secrets it reads (Nov 23, 2026) ---------- */
// intake read RESEND_API_KEY for the resubmission email without declaring it,
// so the key was empty in production ("Missing API key"). This walks each
// export and the top-level helpers it calls.
{
  const src = readFileSync(join(root, 'functions/index.js'), 'utf8');
  const secrets = [...src.matchAll(/^const (\w+)\s*=\s*defineSecret\(/gm)].map(m => m[1]);
  const chunks = []; let cur = null;
  src.split('\n').forEach((l, i) => {
    const m = l.match(/^(?:async\s+)?function\s+(\w+)\s*\(/) || l.match(/^exports\.(\w+)\s*=/);
    if (m) { cur = { name: m[1], isExport: l.startsWith('exports.'), line: i + 1, text: '' }; chunks.push(cur); }
    else if (/^\S/.test(l) && !/^[})\]]/.test(l) && cur && !l.startsWith('//')) cur = null;
    if (cur) cur.text += l + '\n';
  });
  const fnNames = new Set(chunks.filter(c => !c.isExport).map(c => c.name));
  const direct = {}, calls = {};
  for (const c of chunks) {
    direct[c.name] = new Set(secrets.filter(s => new RegExp(`\\b${s}\\.value\\(`).test(c.text)));
    calls[c.name] = new Set([...c.text.matchAll(/\b(\w+)\s*\(/g)].map(m => m[1]).filter(n => fnNames.has(n) && n !== c.name));
  }
  const need = (n, seen = new Set()) => {
    if (seen.has(n)) return new Set(); seen.add(n);
    const s = new Set(direct[n] || []); for (const k of calls[n] || []) for (const x of need(k, seen)) s.add(x); return s;
  };
  const exportsList = chunks.filter(c => c.isExport);
  const missing = exportsList.map(c => {
    const listed = new Set(((c.text.match(/secrets:\s*\[([^\]]*)\]/) || [, ''])[1]).split(',').map(x => x.trim()).filter(Boolean));
    const miss = [...need(c.name)].filter(s => !listed.has(s));
    return miss.length ? `${c.name} needs ${miss.join(', ')}` : '';
  }).filter(Boolean);
  check('secrets: every function lists the secrets it (or its helpers) read', exportsList.length >= 20 && secrets.includes('RESEND_API_KEY') && missing.length === 0, missing.join('; '));
}

/* ---------- One text scale (Nov 24, 2026) ---------- */
// In App.jsx's <style> template string, "\\[" is needed so the CSS gets "\[".
check('fonts: app-wide scale, bracket selectors escaped for the template string',
  /\n\s*\.text-sm \{ font-size: 15\.5px/.test(app) && app.includes('.text-\\\\[11px\\\\] { font-size: 12.5px; }')
  && !/[^\\]\\\[1[01]px\\\]/.test(app.split('@media print')[0].split('const FontStyles')[1] || '') && !app.includes('lmt-readable'));

/* ---------- Derek's first-phase changes (Nov 25, 2026) ---------- */
{
  const T = await import('../src/lib/todo.js');
  const now = Date.parse('2026-11-25T15:00:00'); const D = 86400e3;
  const at = (d) => new Date(now - d * D).toISOString();
  const today = T.ymd(now);
  const base = { assignedTo: 'r1', customerName: 'X' };
  const due = (l, cfg = null) => { const c = T.cadenceDue(l, cfg); return c ? Math.round((c.dueAt - Date.parse(l._from)) / D) : null; };
  check('cadence: kinds', T.cadenceKind({ status: 'Working', temperature: 'Hot' }) === 'hot' && T.cadenceKind({ status: 'Pending', temperature: 'Cold' }) === 'cold'
    && T.cadenceKind({ status: 'Working' }) === 'warm' && T.cadenceKind({ status: 'Prospect' }) === 'prospect' && T.cadenceKind({ status: 'Wanted' }) === null && T.cadenceKind({ status: 'New' }) === null);
  check('cadence: Hot = the next day, then weekly', due({ ...base, status: 'Working', temperature: 'Hot', temperatureSetAt: at(3), _from: at(3) }) === 1
    && due({ ...base, status: 'Working', temperature: 'Hot', temperatureSetAt: at(3), followUpDoneAt: at(1), _from: at(1) }) === 7);
  check('cadence: Warm monthly, Cold 3 months, Prospect 6 months', due({ ...base, status: 'Working', temperature: 'Warm', statusChangedAt: at(5), _from: at(5) }) === 30
    && due({ ...base, status: 'Working', temperature: 'Cold', statusChangedAt: at(5), _from: at(5) }) === 91 && due({ ...base, status: 'Prospect', statusChangedAt: at(5), _from: at(5) }) === 182);
  check('cadence: a note restarts the clock', due({ ...base, status: 'Working', temperature: 'Warm', statusChangedAt: at(40), internalComments: [{ timestamp: at(2), text: 'called' }], _from: at(2) }) === 30
    && due({ ...base, status: 'Working', temperature: 'Warm', statusChangedAt: at(40), internalComments: [{ timestamp: at(2), isSystem: true }], _from: at(40) }) === 30);
  check('cadence: a date set by hand wins; a switch turns a kind off', T.cadenceDue({ ...base, status: 'Working', temperature: 'Hot', statusChangedAt: at(3), followUp: { date: '2026-12-01' } }) === null
    && T.cadenceDue({ ...base, status: 'Working', temperature: 'Hot', statusChangedAt: at(3) }, { notifications: { followUpCadence: { hot: false } } }) === null
    && T.cadenceSettings({}).cold === true);
  const leads = [
    { ...base, id: 'h', status: 'Working', temperature: 'Hot', temperatureSetAt: at(2) },
    { ...base, id: 'w', status: 'Working', temperature: 'Warm', statusChangedAt: at(10) },
    { ...base, id: 'c', status: 'Pending', temperature: 'Cold', statusChangedAt: at(100) },
    { ...base, id: 'p', status: 'Prospect', statusChangedAt: at(200) },
    { ...base, id: 'wa', status: 'Wanted', statusChangedAt: at(400) },
    { ...base, id: 'n', status: 'New', createdDate: at(0.1) },
    { id: 'u', status: 'New', customerName: 'Nobody', createdDate: at(2) }
  ];
  const mine = T.buildTodos({ leads, repId: 'r1', today, now });
  const cad = mine.filter(i => i.section === 'cadence').map(i => i.leadId).sort().join(',');
  check('follow ups: check-ins due — hot, cold, prospect; not warm (10 days) or wanted', cad === 'c,h,p', cad);
  check('follow ups: a new lead shows the day it comes in', mine.some(i => i.id === 'process:n') && !mine.some(i => i.id === 'process:u'));
  const adm = T.buildTodos({ leads, repId: 'admin', backOffice: true, today, now });
  check('follow ups: admins see unassigned new leads to process', adm.some(i => i.id === 'process:u'));
  check('follow ups: temperature groups', mine.find(i => i.id === 'cadence:h').temp === 'Hot' && mine.find(i => i.id === 'cadence:p').temp === 'Prospect' && T.TEMP_GROUPS.map(g => g.id).join() === 'Hot,Warm,Cold,Prospect,Other');
  check('app: + New is only New Lead / Sales Submittal / Sales Request', /const NEW_MENU = \[\s*\{ kind: 'lead',[^\]]*kind: 'submittal',[^\]]*kind: 'requests',[^\]]*\];/.test(app) && !/const NEW_MENU = \[[^\]]*kind: 'finance'/.test(app) && !/const NEW_MENU = \[[^\]]*kind: 'tradeIns'/.test(app));
  check('app: finance off, To Do is Follow Ups, process modal on New leads', /const FINANCE_ENABLED = false;/.test(app) && /label: 'Follow Ups'/.test(app) && /mustProcessLead\(lead, currentUser\) && \(\s*<ProcessLeadModal/.test(app));
  const fn = readFileSync(join(root, 'functions/index.js'), 'utf8');
  check('emails: daily reminder emails off unless switched on', /if \(notif\.dailyReminderEmails !== true\)/.test(fn));
}

check('menu: Dashboard section, Lead Management expands to the five tabs, Reports under Admin', /\{ ws: 'leads', title: 'Dashboard', items: \[\s*\{ id: 'lead-management', label: 'Lead Management'/.test(app)
  && /\{ ws: '\*', title: 'Admin', items: \[[^\]]*id: 'reports'/.test(app) && !/\{ id: HOME_VIEW, label: 'Dashboard'/.test(app));

/* ---------- Working columns, zebra, Add Lead → New, first-open processing (Erin, Nov 30) ---------- */
{
  const P = await import('../src/lib/pipeline.js');
  const rep = { id: 'r1', role: 'user' }, adm = { id: 'a1', role: 'admin' };
  const n = (x) => ({ status: 'New', assignedTo: 'u_1', ...x });
  check('process: a rep opening their own New lead must process it', P.mustProcessLead(n({ assignedTo: 'r1' }), rep) === true);
  check('process: a rep opening an unassigned New lead must process it', P.mustProcessLead(n({}), rep) === true);
  check('process: an admin assigning (unassigned or someone else\'s) is not forced', P.mustProcessLead(n({}), adm) === false && P.mustProcessLead(n({ assignedTo: 'r1' }), adm) === false);
  check('process: an admin opening a New lead assigned to them is', P.mustProcessLead(n({ assignedTo: 'a1' }), adm) === true);
  check('process: not for someone else\'s lead, or once it has left New', P.mustProcessLead(n({ assignedTo: 'r2' }), rep) === false && P.mustProcessLead(n({ assignedTo: 'r1', status: 'Working' }), rep) === false && P.mustProcessLead(n({}), null) === false);
  check('working: model from the deal, then the sales request, then machines', P.dealModel({ deal: { model: ' T76 ' } }) === 'T76' && P.dealModel({ deal: {}, salesRequest: { model: 'E35' } }) === 'E35' && P.dealModel({ deal: { machines: ['Skid Steer', 'Excavator'] } }) === 'Skid Steer, Excavator' && P.dealModel({}) === '');
  check('working: date quoted', P.dateQuoted({ deal: { dateQuoted: '2026-11-30' } }) === '2026-11-30' && P.dateQuoted({}) === '');
  const ln = P.latestNote({ internalComments: [
    { id: 1, text: 'first', timestamp: '2026-11-01T10:00:00Z', author: 'r1' },
    { id: 2, text: 'system', timestamp: '2026-11-29T10:00:00Z', isSystem: true },
    { id: 3, text: '  called, wants a quote ', timestamp: '2026-11-20T10:00:00Z', author: 'r1' },
    { id: 4, text: '   ', timestamp: '2026-11-25T10:00:00Z' }
  ] });
  check('working: latest note skips system and blank notes', ln && ln.text === 'called, wants a quote' && ln.count === 2 && ln.author === 'r1', JSON.stringify(ln));
  check('working: no notes → null', P.latestNote({}) === null);
  check('app: Working shows Model, Date Quoted, Notes / Activity; reps lose Source, Branch, Dept, Assigned', /const showDealCols = stage === STAGE_WORKING;/.test(app)
    && /const showRoutingCols = !\(stage === STAGE_WORKING && !isAdmin\);/.test(app)
    && /showDealCols && <SortHeader label="Model"/.test(app) && /showDealCols && <SortHeader label="Notes \/ Activity"/.test(app)
    && /showRoutingCols && <SortHeader label="Source"/.test(app) && /showRoutingCols && <SortHeader label="Assigned"/.test(app));
  check('app: lead rows are zebra-shaded', /\$\{zebraRow\(i\)\} hover:bg-brand-50/.test(app) && /shaded=\{i % 2 === 1\}/.test(app));
  check('app: Add Lead defaults to New, lists it first, and saves no Working length', /status: preset \|\| NEW_STATUS,/.test(app) && /\[NEW_STATUS, \.\.\.config\.statuses\.filter/.test(app) && !/workingWeeks: form\.status/.test(app));
  check('app: a lead saved as New is not opened (its rep processes it on first open)', (app.match(/setSelectedLead\(lead && lead\.status === NEW_STATUS \? null : lead\)/g) || []).length === 2);
}

/* ---------- Exports tab (Dec 11) ---------- */
{
  const X = await import('../src/lib/telematicsExport.js');
  const A = await import('../src/lib/access.js');
  const ids = new Set(X.REPORT_COLUMNS.map(c => c.id));
  check('exports: column ids unique, every preset column exists, every column grouped', ids.size === X.REPORT_COLUMNS.length
    && X.REPORT_PRESETS.every(p => p.columns.every(id => ids.has(id))) && X.REPORT_COLUMNS.every(c => X.REPORT_GROUPS.includes(c.group)));
  const cs = [
    { id: 'a', kind: 'fault', status: 'new', serial: 'S1', branch: 'Indy', fault: { code: 'C1', startAt: '2026-12-10T15:00:00Z' }, createdAt: '2026-12-10T15:05:00Z', customer: { name: 'Acme' } },
    { id: 'b', kind: 'fault', status: 'sent', serial: 'S2', branch: 'Columbus', fault: { code: 'C2', startAt: '2026-11-01T15:00:00Z' }, createdAt: '2026-11-01T15:00:00Z',
      outcome: { result: 'won', tier: 'shop', destinationName: 'Columbus Shop', sentAt: '2026-11-02T15:00:00Z' }, customer: { ownerAccount: 'Owner B' } },
    { id: 'c', kind: 'service', status: 'lost', serial: 'S3', branch: 'Indy', service: { interval: 500, dueAt: '2026-12-01T15:00:00Z' }, createdAt: '2026-12-01T15:00:00Z',
      outcome: { result: 'lost', at: '2026-12-05T15:00:00Z' }, customer: { name: 'Cee' } }
  ];
  const codesById = { C1: { level: 'critical' }, C2: { level: 'noncritical' } };
  const contacts = { S2: { name: 'Mo', phone: '317-555-0101' } };
  const f = (x) => X.filterReportCases(cs, x, { codesById, contacts }).map(c => c.id).join();
  check('exports: filters — board, status, level, branch', f({ kinds: ['service'] }) === 'c' && f({ statuses: ['sent', 'lost'] }) === 'b,c'
    && f({ levels: ['critical'] }) === 'a,c' && f({ branches: ['Indy'] }) === 'a,c' && f({}) === 'a,b,c');
  check('exports: filters — dates by field, destination, contact, search', f({ from: '2026-12-01', to: '2026-12-31' }) === 'a,c' && f({ dateField: 'sent', from: '2026-11-01' }) === 'b'
    && f({ dateField: 'closed', from: '2026-12-05', to: '2026-12-05' }) === 'c' && f({ destination: 'Columbus Shop' }) === 'b' && f({ contact: 'yes' }) === 'b' && f({ contact: 'no' }) === 'a,c'
    && f({ q: 'mo 0101' }) === 'b' && f({ q: 'owner b' }) === 'b');
  const now = new Date('2026-12-11T17:00:00Z');
  check('exports: quick date ranges (Indy days)', JSON.stringify(X.reportRange('7d', now)) === '{"from":"2026-12-05","to":"2026-12-11"}'
    && JSON.stringify(X.reportRange('last-month', now)) === '{"from":"2026-11-01","to":"2026-11-30"}' && JSON.stringify(X.reportRange('year', now)) === '{"from":"2026-01-01","to":"2026-12-11"}'
    && JSON.stringify(X.reportRange('last-month', new Date('2026-01-15T17:00:00Z'))) === '{"from":"2025-12-01","to":"2025-12-31"}' && X.reportRange('all', now).from === '');
  const r = X.buildReport({ cases: cs, columns: ['board', 'customer', 'service-contact', 'serial'], filters: {}, codesById, contacts });
  check('exports: picked columns in picker order, newest first', JSON.stringify(r.sheets[0].headers) === '["Board","Customer","Service contact","Serial"]'
    && r.sheets[0].rows.map(x => x[3]).join() === 'S1,S3,S2' && r.sheets[0].rows[2][2] === 'Mo' && r.sheets[0].rows[2][1] === 'Owner B' && r.count === 3);
  const sp = X.buildReport({ cases: cs, columns: ['serial'], split: 'branch' });
  check('exports: split into sheets (All first)', sp.sheets.map(s => `${s.name}:${s.rows.length}`).join() === 'All:3,Columbus:1,Indy:2');
  check('exports: no columns picked = every column', X.buildReport({ cases: cs, columns: [] }).sheets[0].headers.length === X.REPORT_COLUMNS.length);
  check('exports: service contacts and Code List datasets', X.buildReport({ dataset: 'contacts', cases: cs, contactList: [{ id: 'S2', serial: 'S2', name: 'Mo', phone: '1' }] }).count === 1
    && JSON.stringify(X.buildReport({ dataset: 'codes', codes: [{ code: 'B2', summary: 'x', level: 'ignore', seenCount: 4 }, { code: 'A1', summary: 'y' }] }).sheets[0].rows.map(x => x[0] + x[2])) === '["A1Critical","B2Ignore"]');
  check('exports: file names', X.reportFileName('cases', 'xlsx', now) === 'ind-cases-2026-12-11.xlsx' && X.reportFileName('contacts', 'csv', now) === 'ind-service-contacts-2026-12-11.csv');
  check('exports: a Telematics view for telematics users', A.TELEMATICS_VIEWS.includes(A.TELEMATICS_EXPORTS_VIEW) && A.workspaceOfView(A.TELEMATICS_EXPORTS_VIEW) === 'telematics'
    && A.canOpenView(A.TELEMATICS_EXPORTS_VIEW, { role: 'user', leadAccess: false, telematicsAccess: true }, []) && !A.canOpenView(A.TELEMATICS_EXPORTS_VIEW, { role: 'user' }, []));
  check('app: Exports in the Customer Asset Management menu', /\{ id: TELEMATICS_EXPORTS_VIEW, label: 'Exports', icon: Download \}/.test(app) && /<TelematicsExportsView /.test(app));
}

/* ---------- Customer Map (Dec 17) ---------- */
{
  const M = await import('../src/lib/customerMap.js');
  check('map: ZIPs normalised', M.normalizeZip(' 46201-1234 ') === '46201' && M.normalizeZip('4620') === '' && M.normalizeZip(null) === '');
  const leads = [
    { id: 'a', customerName: 'Acme', zip: '46201', status: 'New', branch: 'Indy', assignedTo: 'r1' },
    { id: 'b', customerName: 'Beta', zip: '46201-0001', status: 'Working', branch: 'Indy', assignedTo: 'r2' },
    { id: 'c', customerName: 'Cee', zip: '47401', status: 'Working', branch: 'Ellettsville', assignedTo: 'r1' },
    { id: 'd', customerName: 'Dee', zip: '', status: 'New' },
    { id: 'e', customerName: 'Eee', zip: '99999', status: 'New' },
    { id: 'f', customerName: 'Eff', zip: '46077', status: 'New' }
  ];
  const zg = { 46201: { status: 'ok', lat: 39.77, lng: -86.11, place: 'Indianapolis, IN 46201' }, 47401: { status: 'ok', lat: 39.14, lng: -86.5 }, 99999: { status: 'none' } };
  const stepOf = (l) => (l.status === 'New' ? 'New' : 'Working');
  check('map: ZIPs still to place (unknown ones are not asked again)', M.missingZips(leads, zg).join() === '46077');
  const r = M.mapPoints(leads, zg, {}, { stepOf });
  check('map: one marker per ZIP, biggest first; no-ZIP and unplaced counted', r.points.map(p => `${p.zip}:${p.leads.length}`).join() === '46201:2,47401:1'
    && r.noZip === 1 && r.unplaced === 2 && r.shown === 3 && r.total === 6, JSON.stringify(r.points.map(p => p.zip)));
  check('map: filters — stage, branch, rep, search', M.mapPoints(leads, zg, { steps: ['Working'] }, { stepOf }).shown === 2
    && M.mapPoints(leads, zg, { branches: ['Ellettsville'] }, { stepOf }).points[0].zip === '47401'
    && M.mapPoints(leads, zg, { reps: ['r2'] }, { stepOf }).points[0].leads[0].id === 'b' && M.mapPoints(leads, zg, { q: 'acme' }, { stepOf }).shown === 1);
  check('map: marker colour follows its most common stage, or temperature', M.mapPoints([leads[2]], zg, {}, { stepOf }).points[0].color === M.MAP_STEPS.find(s => s.id === 'Working').color
    && M.mapPoints([leads[2]], zg, {}, { stepOf, tempOf: () => 'Hot', colorBy: 'temp' }).points[0].color === '#e11d48');
  check('map: every stage label the app uses has a colour', ['New', 'Working', 'Pending Deals', 'Prospect', 'Wanted', 'Completed Deals', 'Archived'].every(s => M.MAP_STEPS.some(x => x.id === s)));
  check('map: marker size grows and is capped', M.markerRadius(1) === 6 && M.markerRadius(5) > M.markerRadius(2) && M.markerRadius(10000) === 28);
  const mp = M.machinePoints([{ id: 'x1', serial: 'S1', location: { lat: 40.1, lng: -86.2 }, createdAt: '2026-12-01' }, { id: 'x2', serial: 'S1', location: { lat: 40.1, lng: -86.2 }, createdAt: '2026-12-05' },
    { id: 'x3', serial: 'S2', location: {} }, { id: 'x4', serial: 'S3', location: { lat: 0, lng: 0 } }], () => 'Cust');
  check('map: machines — one per serial, newest case, real coordinates only', mp.length === 1 && mp[0].caseId === 'x2' && mp[0].customer === 'Cust');
  const fn = readFileSync(join(root, 'functions/index.js'), 'utf8'), rules = readFileSync(join(root, 'firestore.rules'), 'utf8'), sr = readFileSync(join(root, 'functions/selfRepairRules.js'), 'utf8');
  check('map: geocodeZips — us-south1 callable with the Maps key, in PROBES; zipGeo function-written', /exports\.geocodeZips = onCall\(\s*\{ secrets: \[GOOGLE_MAPS_KEY\], region: 'us-south1'/.test(fn)
    && /name: 'geocodeZips', region: 'us-south1', kind: 'callable'/.test(sr) && /match \/zipGeo\/\{zip\} \{\s*allow read:  if isMember\(\);\s*allow write: if false;/.test(rules));
  check('app: Customer Map in the Lead Management menu', /\{ id: CUSTOMER_MAP_VIEW, label: 'Customer Map', icon: MapPin \}/.test(app) && /<CustomerMapView /.test(app) && /import\('leaflet'\)/.test(app));
}

/* ---------- Microsoft sign-in (Dec 28) ---------- */
{
  const crypto = await import('node:crypto');
  const S = (await import('node:module')).createRequire(import.meta.url)('../functions/ssoRules.js');
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'k1' };
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const sign = (payload, kid = 'k1', key = privateKey) => {
    const head = b64({ alg: 'RS256', kid, typ: 'JWT' }), body = b64(payload);
    return `${head}.${body}.${crypto.sign('RSA-SHA256', Buffer.from(`${head}.${body}`), key).toString('base64url')}`;
  };
  const tid = '11111111-2222-3333-4444-555555555555', appId = '99999999-8888-7777-6666-555555555555';
  const now = Date.UTC(2026, 11, 28, 15), t = Math.floor(now / 1000);
  const good = { aud: appId, iss: `https://login.microsoftonline.com/${tid}/v2.0`, tid, iat: t - 30, exp: t + 3600, preferred_username: 'Derek@BobcatOfIndy.com', name: 'Derek L' };
  const jwks = { keys: [jwk] };
  const tok = S.decodeJwt(sign(good));
  check('sso: a token signed by Microsoft\'s key verifies; a changed one or another key doesn\'t', S.verifySignature(tok, jwks)
    && !S.verifySignature(S.decodeJwt(sign(good).replace(/\.[^.]+\./, `.${b64({ ...good, preferred_username: 'x@evil.com' })}.`)), jwks)
    && !S.verifySignature(S.decodeJwt(sign(good, 'k1', crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey)), jwks)
    && !S.verifySignature(S.decodeJwt(sign(good, 'k2')), jwks) && S.decodeJwt('not.a') === null);
  const cfg = S.ssoSettings({ clientId: appId, allowedDomains: ['@bobcatofindy.com', 'BerryCompaniesInc.com'], allowedTenants: [tid] });
  const r = S.checkClaims(good, cfg, { now });
  check('sso: right app, tenant, domain, fresh → email matched case-insensitively', r.ok && r.email === 'derek@bobcatofindy.com' && r.name === 'Derek L', JSON.stringify(r));
  const why = (over, c = cfg) => S.checkClaims({ ...good, ...over }, c, { now }).reason;
  check('sso: refusals — not set up, other app, bad issuer, expired, replayed, no email, other tenant, other domain',
    S.checkClaims(good, S.ssoSettings({}), { now }).reason === 'not-configured' && S.checkClaims(good, S.ssoSettings({ clientId: appId }), { now }).reason === 'not-configured'
    && why({ aud: 'other' }) === 'wrong-app'
    && why({ iss: 'https://evil.example/v2.0' }) === 'wrong-issuer' && why({ exp: t - 120 }) === 'expired' && why({ iat: t - 3600 }) === 'stale'
    && why({ preferred_username: '', email: '' }) === 'no-email' && why({ tid: 'aaaaaaaa-2222-3333-4444-555555555555', iss: 'https://login.microsoftonline.com/aaaaaaaa-2222-3333-4444-555555555555/v2.0' }) === 'wrong-tenant'
    && why({ preferred_username: 'someone@gmail.com' }) === 'wrong-domain');
  check('sso: no tenant set = refuse everyone (a stranger\'s tenant could claim any email); empty domain list = any domain in the tenant',
    S.checkClaims(good, S.ssoSettings({ clientId: appId, allowedTenants: [] }), { now }).reason === 'not-configured'
    && S.checkClaims({ ...good, preferred_username: 'a@other.com' }, S.ssoSettings({ clientId: appId, allowedTenants: [tid] }), { now }).ok);
  check('sso: the sign-in popup goes to the same tenant the server allows', readFileSync(join(root, 'src/lib/firestoreAuth.js'), 'utf8').includes(`MICROSOFT_TENANT = '${S.MICROSOFT_SSO.allowedTenants[0]}'`)
    && /tenant: MICROSOFT_TENANT/.test(readFileSync(join(root, 'src/lib/firestoreAuth.js'), 'utf8')));
  check('sso: the real app and Berry tenant are built in', S.MICROSOFT_SSO.clientId === 'f8647277-2d96-448a-b536-896650fd00ac'
    && S.MICROSOFT_SSO.allowedTenants.join() === '61f4fbf7-ba22-4aaf-a623-4e57a6c4f0b3' && S.ssoSettings().clientId === S.MICROSOFT_SSO.clientId);
  const fn = readFileSync(join(root, 'functions/index.js'), 'utf8'), rules = readFileSync(join(root, 'firestore.rules'), 'utf8'), sr = readFileSync(join(root, 'functions/selfRepairRules.js'), 'utf8');
  check('sso: ssoSignIn signs in the EXISTING account by email (custom token for that uid), unknown = no-account', /exports\.ssoSignIn = onCall\(/.test(fn)
    && /admin\.auth\(\)\.getUserByEmail\(check\.email\)/.test(fn) && /createCustomToken\(user\.uid, \{ sso: 'microsoft' \}\)/.test(fn) && /reason: 'no-account'/.test(fn) && /name: 'ssoSignIn', region: 'us-south1'/.test(sr));
  check('rules: a Microsoft account with no profile gets nothing (no lead access, no users list, no config)', /\(!exists\(userPath\(\)\) && isPasswordLogin\(\)\)/.test(rules)
    && /allow read:   if isSelf\(userId\) \|\| isMember\(\);/.test(rules) && /match \/config\/\{docId\} \{\s*allow read:  if isMember\(\);/.test(rules)
    && /sign_in_provider == 'password'/.test(rules));
  const fa = readFileSync(join(root, 'src/lib/firestoreAuth.js'), 'utf8');
  check('sso client: account-exists → ssoSignIn → custom token; a brand-new Microsoft account is deleted', /auth\/account-exists-with-different-credential/.test(fa)
    && /httpsCallable\(fns, 'ssoSignIn'\)/.test(fa) && /signInWithCustomToken\(auth, d\.token\)/.test(fa) && /await res\.user\.delete\(\)/.test(fa));
  check('app: Microsoft is the main button, email + password the smaller option; no forced password change after SSO', /Sign in with Microsoft/.test(app)
    && /Log in with email and password/.test(app) && /signInMethod !== 'microsoft'/.test(app) && !/SsoSettingsCard/.test(app) && /ssoRules\.ssoSettings\(\)/.test(fn));
}

console.log('');
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
