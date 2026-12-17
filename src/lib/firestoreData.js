// src/lib/firestoreData.js
// Data access layer for the CRM. Each function returns a promise (writes)
// or accepts a callback subscription (reads). The App component sets up
// onSnapshot subscriptions once on mount and the rest is automatic.

import {
  collection, doc, addDoc, updateDoc, deleteDoc, setDoc,
  onSnapshot, query, orderBy, limit, writeBatch, getDocs, getDoc, arrayUnion, arrayRemove
} from 'firebase/firestore';
import { db } from '../firebase';

/* ===================== LEADS ===================== */

export function subscribeToLeads(callback) {
  const q = query(collection(db, 'leads'), orderBy('createdDate', 'desc'));
  return onSnapshot(q, (snap) => {
    callback(snap.docs.map(d => ({ id: d.id, ...d.data() })));
  }, (err) => {
    console.error('subscribeToLeads error:', err);
  });
}

export async function addLeadDoc(leadShape) {
  // leadShape should NOT contain an `id` field — Firestore generates it
  const ref = await addDoc(collection(db, 'leads'), leadShape);
  return ref.id;
}

export async function updateLeadDoc(id, patch) {
  // patch is a partial Firestore update — only included fields are modified
  await updateDoc(doc(db, 'leads', id), patch);
}

export async function deleteLeadDoc(id) {
  await deleteDoc(doc(db, 'leads', id));
}

export async function bulkImportLeads(leadShapes) {
  // Firestore allows up to 500 ops per batch
  const CHUNK = 450;
  for (let i = 0; i < leadShapes.length; i += CHUNK) {
    const batch = writeBatch(db);
    const slice = leadShapes.slice(i, i + CHUNK);
    slice.forEach(shape => {
      const ref = doc(collection(db, 'leads'));
      batch.set(ref, shape);
    });
    await batch.commit();
  }
}

export async function clearAllLeads() {
  // Used by Settings → Danger Zone. Deletes leads in batches.
  const snap = await getDocs(collection(db, 'leads'));
  const CHUNK = 450;
  for (let i = 0; i < snap.docs.length; i += CHUNK) {
    const batch = writeBatch(db);
    snap.docs.slice(i, i + CHUNK).forEach(d => batch.delete(d.ref));
    await batch.commit();
  }
}

// Delete a specific list of leads by ID. Used by the Archived Leads "Clear All"
// flow — passes in only the archived IDs so we don't recompute the archival
// rule server-side.
export async function bulkDeleteLeads(ids) {
  if (!ids || ids.length === 0) return;
  const CHUNK = 450;
  for (let i = 0; i < ids.length; i += CHUNK) {
    const batch = writeBatch(db);
    ids.slice(i, i + CHUNK).forEach(id => batch.delete(doc(db, 'leads', id)));
    await batch.commit();
  }
}

/* ===================== CONFIG ===================== */

// Stored as a single document `config/app` for simplicity.
// Contains: statuses, branches, sources, scoringRules, staleness, duplicateDetection
const CONFIG_DOC = doc(db, 'config', 'app');

export function subscribeToConfig(callback) {
  return onSnapshot(CONFIG_DOC, (snap) => {
    callback(snap.exists() ? snap.data() : {});
  });
}

export async function saveConfigDoc(patch) {
  // Uses setDoc with merge so it creates the doc on first write
  await setDoc(CONFIG_DOC, patch, { merge: true });
}

/* ===================== USERS ===================== */

export function subscribeToUsers(callback) {
  return onSnapshot(collection(db, 'users'), (snap) => {
    callback(snap.docs.map(d => ({ id: d.id, ...d.data() })));
  });
}

export async function saveUserDoc(userId, data) {
  // Use setDoc so it creates if missing
  await setDoc(doc(db, 'users', userId), data, { merge: true });
}

export async function deleteUserDoc(userId) {
  if (userId === 'u_1') throw new Error('Cannot delete system user');
  await deleteDoc(doc(db, 'users', userId));
}

/* ===================== ACCESS REQUESTS ===================== */

export function subscribeToAccessRequests(callback) {
  const q = query(collection(db, 'accessRequests'), orderBy('requestedAt', 'desc'));
  return onSnapshot(q, (snap) => {
    callback(snap.docs.map(d => ({ id: d.id, ...d.data() })));
  });
}

export async function addAccessRequestDoc(shape) {
  // shape: { name, email, reason, requestedAt }
  // NOTE: No password here — admin creates the auth user on approval (via Cloud Function)
  const ref = await addDoc(collection(db, 'accessRequests'), shape);
  return ref.id;
}

export async function deleteAccessRequestDoc(requestId) {
  await deleteDoc(doc(db, 'accessRequests', requestId));
}

/* ===================== INDY RECORDS: requests, trade-ins, finance ===================== */
// Three collections that hang off leads but can also stand alone, so they are
// not fields on the lead:
//   requests — delivery / get-ready / demo / parts / pick-up / service requests
//   tradeIns — trade-in evaluations awaiting a sales manager's value
//   finance  — the finance team's funding tracker (Indy's Sales Tracker)
// All share one shape convention: leadId (or null), salesPerson, status fields,
// createdAt, createdBy, history[]. Field lists live in ./pipeline.js.
export const RECORD_COLLECTIONS = ['requests', 'tradeIns', 'finance'];

export function subscribeToRecords(collectionName, callback) {
  const q = query(collection(db, collectionName), orderBy('createdAt', 'desc'));
  return onSnapshot(q, (snap) => {
    callback(snap.docs.map(d => ({ id: d.id, ...d.data() })));
  }, (err) => {
    console.error(`subscribe ${collectionName} error:`, err);
  });
}

export async function addRecordDoc(collectionName, shape) {
  const ref = await addDoc(collection(db, collectionName), shape);
  return ref.id;
}

export async function updateRecordDoc(collectionName, id, patch) {
  await updateDoc(doc(db, collectionName, id), patch);
}

/* ===================== ATTACHMENT LISTS ===================== */
// Add or remove entries in a document's `attachments` array atomically, so two
// people adding files to the same lead at once can't overwrite each other.
// collectionName: 'leads' | 'requests' | 'tradeIns'.
export async function addAttachmentRecords(collectionName, id, records) {
  if (!records || !records.length) return;
  await updateDoc(doc(db, collectionName, id), { attachments: arrayUnion(...records) });
}

export async function removeAttachmentRecord(collectionName, id, record) {
  await updateDoc(doc(db, collectionName, id), { attachments: arrayRemove(record) });
}

/* ===================== SELF-REPAIR / SYSTEM HEALTH ===================== */
// Crash reports from the browser. Create-only (firestore.rules); the
// onErrorReportCreate function folds each one into incidents/{fingerprint}.
export async function addErrorReportDoc(report) {
  await addDoc(collection(db, 'errorReports'), report);
}

// Admin only. health/latest is written by the hourly systemHealthCheck.
export function subscribeToHealth(callback) {
  return onSnapshot(doc(db, 'health', 'latest'), (snap) => callback(snap.exists() ? snap.data() : null),
    (err) => { console.warn('subscribeToHealth error:', err.code || err); callback(null); });
}

export function subscribeToIncidents(callback) {
  const q = query(collection(db, 'incidents'), orderBy('lastSeen', 'desc'), limit(50));
  return onSnapshot(q, (snap) => callback(snap.docs.map(d => ({ id: d.id, ...d.data() }))),
    (err) => { console.warn('subscribeToIncidents error:', err.code || err); callback([]); });
}

// Admins may only mute / unmute (firestore.rules).
export async function setIncidentMuted(id, muted, userId) {
  await updateDoc(doc(db, 'incidents', id), muted
    ? { status: 'muted', mutedBy: userId || '', mutedAt: new Date().toISOString() }
    : { status: 'open', mutedBy: '', mutedAt: '' });
}

/* ===================== TELEMATICS ===================== */
// Telematics users and admins only (firestore.rules → canUseTelematics).
// telematicsCodes/{code}: the critical code master list (src/lib/telematics.js).
// A refused read is reported to the caller, not logged as an error: before
// `firebase deploy --only firestore:rules` has run it is expected, and the
// view says what to do.
export function subscribeToTelematicsCodes(callback, onError) {
  return onSnapshot(collection(db, 'telematicsCodes'),
    (snap) => callback(snap.docs.map(d => ({ id: d.id, ...d.data() }))),
    (err) => { console.warn('subscribeToTelematicsCodes error:', err.code || err); if (onError) onError(err); });
}

export async function saveTelematicsCode(code, data) {
  await setDoc(doc(db, 'telematicsCodes', code), data, { merge: true });
}

// The one-time starter list. Never overwrites a code that already exists.
export async function seedTelematicsCodes(docs, existingIds = []) {
  const skip = new Set(existingIds);
  const todo = docs.filter(d => !skip.has(d.code));
  for (let i = 0; i < todo.length; i += 450) {
    const batch = writeBatch(db);
    todo.slice(i, i + 450).forEach(d => batch.set(doc(db, 'telematicsCodes', d.code), d));
    await batch.commit();
  }
  return todo.length;
}

// telematicsCases/{id} — cases on Carter's board.
export function subscribeToTelematicsCases(callback, onError) {
  return onSnapshot(collection(db, 'telematicsCases'),
    (snap) => callback(snap.docs.map(d => ({ id: d.id, ...d.data() }))),
    (err) => { console.warn('subscribeToTelematicsCases error:', err.code || err); if (onError) onError(err); });
}

// Admins only (firestore.rules). Permanent — no Archive, no undo. Batched
// 400 at a time (Firestore allows 500 writes per batch).
export async function deleteTelematicsCases(ids = []) {
  const list = [...new Set(ids.filter(Boolean))];
  for (let i = 0; i < list.length; i += 400) {
    const batch = writeBatch(db);
    list.slice(i, i + 400).forEach(id => batch.delete(doc(db, 'telematicsCases', id)));
    await batch.commit();
  }
  return list.length;
}

export async function addTelematicsCase(shape) {
  const ref = await addDoc(collection(db, 'telematicsCases'), shape);
  return ref.id;
}

// History entries and notes are appended with arrayUnion, so two people
// working the same case don't overwrite each other's.
export async function updateTelematicsCase(id, patch = {}, { event = null, note = null } = {}) {
  const data = { ...patch };
  if (event) data.history = arrayUnion(event);
  if (note) data.notes = arrayUnion(note);
  await updateDoc(doc(db, 'telematicsCases', id), data);
}

// zipGeo/{zip} — where each ZIP sits on the Customer Map (written by the
// geocodeZips function). → { zip: { status, lat, lng, place } }.
export function subscribeToZipGeo(callback) {
  return onSnapshot(collection(db, 'zipGeo'),
    (snap) => callback(Object.fromEntries(snap.docs.map(d => [d.id, d.data()]))),
    (err) => { console.warn('subscribeToZipGeo error:', err.code || err); callback({}); });
}

// telematicsContacts/{key} — service contacts, one per machine (serial).
export function subscribeToTelematicsContacts(callback, onError) {
  return onSnapshot(collection(db, 'telematicsContacts'),
    (snap) => callback(snap.docs.map(d => ({ id: d.id, ...d.data() }))),
    (err) => { console.warn('subscribeToTelematicsContacts error:', err.code || err); if (onError) onError(err); });
}
export async function saveTelematicsContact(key, data) {
  await setDoc(doc(db, 'telematicsContacts', key), data);
}
export async function deleteTelematicsContact(key) {
  await deleteDoc(doc(db, 'telematicsContacts', key));
}

// telematicsConfig/settings — destinations. May not exist yet (null).
export function subscribeToTelematicsConfig(callback, onError) {
  return onSnapshot(doc(db, 'telematicsConfig', 'settings'),
    (snap) => callback(snap.exists() ? snap.data() : null),
    (err) => { console.warn('subscribeToTelematicsConfig error:', err.code || err); if (onError) onError(err); });
}

export async function saveTelematicsConfig(patch) {
  await setDoc(doc(db, 'telematicsConfig', 'settings'), patch, { merge: true });
}

// telematicsWip/latest — the work orders from the last report that read
// ({ receivedAt, workOrders }), or null. Read once for the cleanup.
export async function getTelematicsWipLatest() {
  const snap = await getDoc(doc(db, 'telematicsWip', 'latest'));
  return snap.exists() ? snap.data() : null;
}

// telematicsWip/status — when the last WIP report arrived and what it did.
// Written only by the telematicsWipInbound function.
export function subscribeToTelematicsWipStatus(callback) {
  return onSnapshot(doc(db, 'telematicsWip', 'status'),
    (snap) => callback(snap.exists() ? snap.data() : null),
    (err) => { console.warn('subscribeToTelematicsWipStatus error:', err.code || err); callback(null); });
}
