// Customer Map (client, Dec 17): every customer in Lead Management on a map.
// Pure — tested in scripts/test-helpers.mjs; App.jsx draws it with Leaflet.
//
// Leads carry a ZIP, not a street address, so each lead sits at its ZIP's
// centre point (zipGeo/{zip}, filled by the geocodeZips function). Leads in
// the same ZIP share one marker, sized by how many there are.

// "46201-1234" / " 46201 " → "46201"; anything else → "".
export function normalizeZip(z) {
  const d = String(z || '').replace(/\D/g, '');
  return d.length >= 5 ? d.slice(0, 5) : '';
}

// The groups a lead can be coloured / filtered by. "Archived" is a Completed
// deal older than the archive window; the caller decides (stepOf).
export const MAP_STEPS = [
  { id: 'New',           color: '#2563eb' },
  { id: 'Working',       color: '#d62b00' },
  { id: 'Pending Deals', color: '#d97706' },
  { id: 'Prospect',      color: '#0891b2' },
  { id: 'Wanted',        color: '#7c3aed' },
  { id: 'Completed Deals', color: '#16a34a' },
  { id: 'Archived',      color: '#78716c' }
];
export const MAP_TEMPS = [
  { id: 'Hot', color: '#e11d48' }, { id: 'Warm', color: '#f59e0b' }, { id: 'Cold', color: '#0ea5e9' }, { id: '', label: 'Not set', color: '#a8a29e' }
];
const colorOf = (list, id) => (list.find(x => x.id === id) || list[list.length - 1]).color;

// ZIPs these leads use that the map can't place yet (not in zipGeo).
export function missingZips(leads = [], zipGeo = {}) {
  const out = new Set();
  for (const l of leads || []) {
    const z = normalizeZip(l && l.zip);
    if (z && !zipGeo[z]) out.add(z);
  }
  return [...out].sort();
}

/**
 * Leads → map points.
 *   leads   what this person may see (the caller's search scope, junk removed)
 *   zipGeo  { zip: { status, lat, lng, place } }
 *   f       { steps: [], branches: [], reps: [], temps: [], q: '' } — empty = all
 *   ctx     { stepOf(lead) → MAP_STEPS id, tempOf(lead) → 'Hot'…'' , colorBy: 'step' | 'temp' }
 * → { points: [{ zip, lat, lng, place, leads, color }], shown, noZip, unplaced, total }
 *   noZip     leads with no usable ZIP
 *   unplaced  leads whose ZIP isn't on the map (not looked up yet, or unknown)
 */
export function mapPoints(leads = [], zipGeo = {}, f = {}, ctx = {}) {
  const { steps = [], branches = [], reps = [], temps = [], q = '' } = f || {};
  const stepOf = ctx.stepOf || (() => 'New');
  const tempOf = ctx.tempOf || (() => '');
  const words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
  const kept = (leads || []).filter(l => {
    if (!l) return false;
    if (steps.length && !steps.includes(stepOf(l))) return false;
    if (branches.length && !branches.includes(l.branch || '')) return false;
    if (reps.length && !reps.includes(l.assignedTo || 'u_1')) return false;
    if (temps.length && !temps.includes(tempOf(l) || '')) return false;
    if (words.length) {
      const hay = [l.customerName, l.companyName, l.contactEmail, l.phone, l.zip, l.branch, l.comment].join(' ').toLowerCase();
      if (!words.every(w => hay.includes(w))) return false;
    }
    return true;
  });
  const byZip = new Map();
  let noZip = 0, unplaced = 0;
  for (const l of kept) {
    const z = normalizeZip(l.zip);
    if (!z) { noZip++; continue; }
    const g = zipGeo[z];
    if (!g || g.status !== 'ok' || !Number.isFinite(Number(g.lat)) || !Number.isFinite(Number(g.lng))) { unplaced++; continue; }
    if (!byZip.has(z)) byZip.set(z, { zip: z, lat: Number(g.lat), lng: Number(g.lng), place: g.place || '', leads: [] });
    byZip.get(z).leads.push(l);
  }
  const points = [...byZip.values()].map(p => {
    // The colour of whatever most of this ZIP's leads are.
    const counts = {};
    p.leads.forEach(l => { const k = ctx.colorBy === 'temp' ? (tempOf(l) || '') : stepOf(l); counts[k] = (counts[k] || 0) + 1; });
    const top = Object.keys(counts).sort((a, b) => counts[b] - counts[a] || a.localeCompare(b))[0];
    return { ...p, color: ctx.colorBy === 'temp' ? colorOf(MAP_TEMPS, top) : colorOf(MAP_STEPS, top) };
  }).sort((a, b) => b.leads.length - a.leads.length || a.zip.localeCompare(b.zip));
  return { points, shown: kept.length - noZip - unplaced, noZip, unplaced, total: kept.length };
}

// Marker radius in pixels: grows with the square root of the count, capped.
export function markerRadius(n) {
  return Math.min(28, Math.round(6 + 4 * Math.sqrt(Math.max(1, Number(n) || 1) - 1)));
}

// Machines from Customer Asset Management (cases with a location), one per
// serial — the newest case wins. → [{ serial, lat, lng, customer, model, kind }]
export function machinePoints(cases = [], customerName = (c) => '') {
  const bySerial = new Map();
  for (const c of cases || []) {
    const loc = (c && c.location) || {};
    const lat = Number(loc.lat), lng = Number(loc.lng);
    if (!c || !c.serial || !Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) continue;
    const prev = bySerial.get(c.serial);
    if (prev && String(prev.at) >= String(c.createdAt || '')) continue;
    bySerial.set(c.serial, { serial: c.serial, lat, lng, customer: customerName(c), model: c.model || '', kind: c.kind === 'service' ? 'service' : 'fault', caseId: c.id, at: c.createdAt || '' });
  }
  return [...bySerial.values()];
}
