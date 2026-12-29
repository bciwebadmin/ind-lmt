// src/lib/firestoreAuth.js
// Authentication layer using Firebase Auth.
// Replaces the prototype's plain-text password approach with real hashed credentials.

import { initializeApp, getApp, getApps, deleteApp } from 'firebase/app';
import {
  signInWithEmailAndPassword,
  signOut as fbSignOut,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  reauthenticateWithCredential,
  updatePassword,
  EmailAuthProvider,
  OAuthProvider,
  signInWithPopup,
  signInWithCustomToken,
  getAuth
} from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { auth, app, fns, db } from '../firebase';

export function watchAuthState(callback) {
  // callback receives the Firebase user object (with .uid, .email) or null
  return onAuthStateChanged(auth, (firebaseUser) => {
    callback(firebaseUser);
  });
}

export async function signInWithCredentials(email, password) {
  return signInWithEmailAndPassword(auth, email.trim(), password);
}

export async function signOutCurrent() {
  return fbSignOut(auth);
}

export async function registerNewUser(email, password) {
  // Used only by the admin-side "approve access request" flow.
  // For self-signup, prefer the access request → admin approval pattern.
  return createUserWithEmailAndPassword(auth, email.trim(), password);
}

export async function sendResetEmail(email) {
  // "Forgot password?" (Nov 2026): the requestPasswordReset function sends the
  // link through Resend from the LMT's own domain — Firebase's built-in email
  // (noreply@ind-lmt.firebaseapp.com) was being quarantined by Outlook. If
  // the function can't send (not deployed yet, Resend down), fall back to
  // Firebase's email so the user still gets something.
  const trimmed = email.trim();
  try {
    const fn = httpsCallable(fns, 'requestPasswordReset');
    await fn({ email: trimmed });
    return;
  } catch (err) {
    if (/invalid-argument/.test(err?.code || '')) throw err;
    console.warn('[forgot-pw] requestPasswordReset failed; using Firebase\'s reset email', err?.code || err);
  }
  return sendPasswordResetEmail(auth, trimmed);
}

// The signed-in user replaces the temporary password an admin gave them.
// Re-checks the current one first (Firebase requires a recent sign-in to
// change a password, and this makes that always true).
export async function changeOwnPassword(currentPassword, newPassword) {
  const user = auth.currentUser;
  if (!user || !user.email) throw Object.assign(new Error('Not signed in'), { code: 'auth/no-current-user' });
  await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, currentPassword));
  await updatePassword(user, newPassword);
}

export function getCurrentUserId() {
  return auth.currentUser?.uid || null;
}

export function getCurrentUserEmail() {
  return auth.currentUser?.email || null;
}

/**
 * Create a Firebase Auth user via a SECONDARY app instance so the admin's
 * own session is not affected. Without this, calling createUserWithEmailAndPassword
 * on the main auth instance would log the admin out and sign them in as the new user.
 *
 * Used by the "approve access request" flow.
 *
 * @returns {Promise<string>} The new user's Firebase UID
 */
export async function createUserOnSecondaryApp(email, password) {
  // Reuse existing config from the primary app
  const primaryConfig = app.options;

  // Initialize a secondary app (unique name) — or reuse if already present
  const SECONDARY_NAME = 'secondary-auth';
  const existing = getApps().find(a => a.name === SECONDARY_NAME);
  const secondaryApp = existing || initializeApp(primaryConfig, SECONDARY_NAME);
  const secondaryAuth = getAuth(secondaryApp);

  try {
    const cred = await createUserWithEmailAndPassword(secondaryAuth, email.trim(), password);
    const newUid = cred.user.uid;

    // Sign the secondary auth out and tear down the secondary app so it doesn't
    // sit around holding the new user's session.
    await fbSignOut(secondaryAuth);
    await deleteApp(secondaryApp);

    return newUid;
  } catch (err) {
    // Best-effort cleanup on error
    try { await deleteApp(secondaryApp); } catch (_) {}
    throw err;
  }
}

/**
 * Send a welcome email to a newly-created user with their login credentials.
 * Calls the sendWelcomeEmail Cloud Function (which verifies the caller is an admin).
 *
 * Best-effort: throws on failure, but the caller should NOT roll back user creation —
 * the admin can share credentials manually if the email fails.
 */
/**
 * Fire-and-report the post-import digest. Recipients live in config on the server —
 * this only supplies the tally, so a caller can never redirect the mail.
 * Never throws: a failed notification must not make a successful import look failed.
 */
export async function sendImportSummaryEmailViaFunction({ imported, unassigned, branches }) {
  try {
    const fn = httpsCallable(fns, 'sendImportSummaryEmail');
    const res = await fn({ imported, unassigned, branches });
    return res?.data || { sent: false, reason: 'no-response' };
  } catch (e) {
    console.error('[import-summary] callable failed:', e);
    return { sent: false, reason: 'error' };
  }
}

/**
 * Email a submitted sales request to the order desk (Settings → Sales Request
 * recipients) and the rep. Only the lead id is sent: the server reads the lead,
 * and the request saved on it, from Firestore itself.
 *
 * Never throws — the lead has already moved to Sales Request by the time this
 * runs, and a failed email must not make that look like it failed too.
 */
export async function sendSalesRequestEmailViaFunction({ leadId }) {
  try {
    const fn = httpsCallable(fns, 'sendSalesRequestEmail');
    const res = await fn({ leadId });
    return res?.data || { sent: false, reason: 'no-response' };
  } catch (e) {
    console.error('[sales-request] callable failed:', e);
    return { sent: false, reason: 'error' };
  }
}

/**
 * Email a new request / trade-in evaluation / finance deal to whoever handles
 * it. kind is the collection: 'requests' | 'tradeIns' | 'finance'. Only the id
 * is sent; the server reads the record itself. Never throws — the record is
 * already saved when this runs.
 */
// Telematics hand-off: emails the destination a won case was sent to. The
// server picks the recipients from telematicsConfig/settings and stamps the
// result on the case (outcome.email).
export async function sendTelematicsHandoffViaFunction(caseId) {
  try {
    const fn = httpsCallable(fns, 'sendTelematicsHandoff');
    const res = await fn({ caseId });
    return res?.data || { sent: false, reason: 'no-response' };
  } catch (e) {
    console.error('[telematics] hand-off callable failed:', e);
    return { sent: false, reason: e && e.code === 'functions/internal' ? 'not-invokable' : 'error' };
  }
}

export async function sendRecordEmailViaFunction({ kind, id }) {
  try {
    const fn = httpsCallable(fns, 'sendRecordEmail');
    const res = await fn({ kind, id });
    return res?.data || { sent: false, reason: 'no-response' };
  } catch (e) {
    console.error(`[${kind}] callable failed:`, e);
    return { sent: false, reason: 'error' };
  }
}

export async function sendWelcomeEmailToUser({ email, name, password }) {
  const fn = httpsCallable(fns, 'sendWelcomeEmail');
  return fn({ email, name, password });
}

/**
 * Bulk-reassign all of one user's leads to another user.
 * Called before deleting a user or putting them on LOA.
 *
 * @param mode 'delete' (default) | 'loa' — recorded in lead history so
 *             returning-from-LOA can later identify which leads to restore.
 *
 * Returns: { ok: true, reassigned: number }
 */
export async function reassignUserLeadsViaFunction({ fromUserId, toUserId, deletedUserName, mode = 'delete' }) {
  const fn = httpsCallable(fns, 'reassignUserLeads');
  const result = await fn({ fromUserId, toUserId, deletedUserName, mode });
  return result.data;
}

/**
 * Restore a user's pre-leave leads when they return from LOA.
 * Finds leads with a 'loa'-mode bulk reassignment from this user that haven't
 * been moved elsewhere since, and moves them all back. Sends a welcome-back email.
 *
 * Returns: { ok: true, restored: number }
 */
export async function restoreLoaLeadsForUserViaFunction({ userId }) {
  const fn = httpsCallable(fns, 'restoreLoaLeadsForUser');
  const result = await fn({ userId });
  return result.data;
}

/**
 * Admin-triggered password reset for another user.
 * The Cloud Function generates a random password, updates Firebase Auth,
 * and emails the new password directly to the target user. The admin who
 * initiated the reset never sees the new password themselves.
 *
 * @param targetUid the Firestore doc id / Auth uid of the user to reset
 * Returns: { ok: true, emailSentTo: string }
 * Throws on failure (permission, network, email send failure). If email fails
 * but the password was successfully reset, the error message will contain
 * the new password so the admin can share it manually.
 */
//
// Manual mode (Nov 2026): pass `password` to set it yourself — no email is
// sent, and the result is { ok: true, manual: true }.
export async function adminResetUserPasswordViaFunction({ targetUid, password }) {
  const fn = httpsCallable(fns, 'adminResetUserPassword');
  const result = await fn(password === undefined ? { targetUid } : { targetUid, password });
  return result.data;
}
// Settings → System Health → "Run health check now" (admins).
export async function runHealthCheckNowViaFunction() {
  const fn = httpsCallable(fns, 'runHealthCheckNow', { timeout: 300000 });
  const res = await fn({});
  return res?.data || {};
}

// Customer Map (Dec 17): look up map points for ZIPs not yet in zipGeo.
// → { ok, done, failed, reason? } — reason 'no-key' / 'key-denied' / 'error'.
export async function geocodeZipsViaFunction(zips) {
  try {
    const fn = httpsCallable(fns, 'geocodeZips', { timeout: 130000 });
    const res = await fn({ zips });
    return res?.data || { ok: false, reason: 'error' };
  } catch (e) {
    console.warn('[customer-map] geocodeZips failed:', e && e.code ? e.code : e);
    return { ok: false, reason: 'error' };
  }
}


/* ---------- Microsoft sign-in (Dec 28) ----------
   The main sign-in button. Everyone's existing account (email + password) is
   kept: Firebase refuses the first Microsoft sign-in for an email it already
   knows (account-exists-with-different-credential), so we pass the Microsoft
   ID token from that refusal to the ssoSignIn function, which checks it and
   signs the person in to their existing account by email. A Microsoft account
   that Firebase just created (an email the LMT has never had) is deleted on
   the spot — only people an admin added may sign in (Erin).
   → { ok } | { ok: false, cancelled } | { ok: false, error, unknown?: { email, name } } */
const SSO_TEXT = {
  'not-configured': 'Microsoft sign-in isn’t set up yet. Sign in with your email and password.',
  'wrong-app': 'That Microsoft sign-in wasn’t for this site. Try again.',
  'wrong-issuer': 'That Microsoft sign-in couldn’t be checked. Try again.',
  'bad-token': 'That Microsoft sign-in couldn’t be checked. Try again.',
  expired: 'That Microsoft sign-in timed out. Try again.',
  stale: 'That Microsoft sign-in timed out. Try again.',
  'no-email': 'Your Microsoft account didn’t share an email address. Ask an admin.',
  'wrong-tenant': 'That Microsoft account isn’t from one of our companies. Use your work account.',
  'wrong-domain': 'That Microsoft account isn’t a company email. Use your work account.',
  'no-account': 'There’s no LMT account for that email yet. Ask an admin to add you.',
  disabled: 'That account is turned off. Ask an admin.'
};
export function ssoMessage(reason, code = '') {
  return SSO_TEXT[reason] || `Microsoft sign-in didn’t work${code ? ` (${code})` : ''}. Try again, or use your email and password.`;
}
// The company's Microsoft 365 tenant (copy of MICROSOFT_SSO.allowedTenants[0]
// in functions/ssoRules.js — a test keeps them equal). The Azure app is
// single-tenant, so Microsoft refuses the shared "common" sign-in page
// (AADSTS50194); the popup has to go to this tenant's own page.
export const MICROSOFT_TENANT = '61f4fbf7-ba22-4aaf-a623-4e57a6c4f0b3';

export async function signInWithMicrosoft() {
  const provider = new OAuthProvider('microsoft.com');
  provider.setCustomParameters({ prompt: 'select_account', tenant: MICROSOFT_TENANT });
  provider.addScope('email');
  provider.addScope('profile');
  try {
    const res = await signInWithPopup(auth, provider);
    // Already linked to an LMT account, or brand new to Firebase?
    let known = false;
    try { known = (await getDoc(doc(db, 'users', res.user.uid))).exists(); } catch { known = false; }
    if (known) return { ok: true };
    const email = res.user.email || '';
    const name = res.user.displayName || '';
    try { await res.user.delete(); } catch { await fbSignOut(auth); }
    return { ok: false, error: SSO_TEXT['no-account'], unknown: { email, name } };
  } catch (e) {
    const code = (e && e.code) || '';
    if (code === 'auth/account-exists-with-different-credential') {
      const cred = OAuthProvider.credentialFromError(e);
      const idToken = cred && cred.idToken;
      if (!idToken) return { ok: false, error: ssoMessage('bad-token') };
      try {
        const r = await httpsCallable(fns, 'ssoSignIn')({ idToken });
        const d = (r && r.data) || {};
        if (d.ok && d.token) { await signInWithCustomToken(auth, d.token); return { ok: true }; }
        return { ok: false, error: ssoMessage(d.reason), unknown: d.reason === 'no-account' ? { email: d.email || '', name: d.name || '' } : null };
      } catch (err) {
        console.error('[sso] ssoSignIn failed:', err);
        return { ok: false, error: (err && err.message && err.code !== 'functions/internal') ? err.message : ssoMessage('', (err && err.code) || 'ssoSignIn') };
      }
    }
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request' || code === 'auth/user-cancelled') return { ok: false, cancelled: true };
    if (code === 'auth/popup-blocked') return { ok: false, error: 'Your browser blocked the Microsoft sign-in window. Allow pop-ups for this site and try again.' };
    if (code === 'auth/operation-not-allowed' || code === 'auth/invalid-credential' && /configuration/i.test(String(e.message))) return { ok: false, error: SSO_TEXT['not-configured'] };
    if (code === 'auth/unauthorized-domain') return { ok: false, error: 'This web address isn’t allowed to use Microsoft sign-in yet (Firebase → Authentication → Authorized domains).' };
    console.error('[sso] Microsoft sign-in failed:', code, e && e.message, e && e.customData);
    return { ok: false, error: ssoMessage('', code || (e && e.message) || '') };
  }
}

// How the current session signed in: 'microsoft' (either path) or 'password'.
export async function sessionSignInMethod(firebaseUser) {
  if (!firebaseUser) return '';
  try {
    const r = await firebaseUser.getIdTokenResult();
    if (r.claims && r.claims.sso === 'microsoft') return 'microsoft';
    if (r.signInProvider === 'microsoft.com') return 'microsoft';
    return r.signInProvider || '';
  } catch { return ''; }
}
