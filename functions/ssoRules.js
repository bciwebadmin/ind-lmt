// Microsoft single sign-on (Erin, Dec 28). Pure (node's crypto only), tested
// in scripts/test-helpers.mjs. See CLAUDE.md → "Single sign-on".
//
// Firebase links accounts by email ("one account per email"). Everyone who
// already has an LMT account signed up with email + password, so the first
// "Sign in with Microsoft" for them stops with
// auth/account-exists-with-different-credential. The browser then sends the
// Microsoft ID token from that error to the ssoSignIn function, which checks
// the token here, finds the LMT user with the same email, and signs them in
// to their EXISTING account (same uid, same users/{uid} profile, same leads)
// with a custom token. Nobody's account is merged, moved or recreated.

const crypto = require('crypto');

const b64urlJson = (part) => JSON.parse(Buffer.from(String(part || ''), 'base64url').toString('utf8'));

// "header.payload.signature" → { header, payload, signingInput, signature } or null.
function decodeJwt(token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3 || parts.some(p => !p)) return null;
  try {
    return { header: b64urlJson(parts[0]), payload: b64urlJson(parts[1]), signingInput: `${parts[0]}.${parts[1]}`, signature: Buffer.from(parts[2], 'base64url') };
  } catch {
    return null;
  }
}

// RS256 signature check against Microsoft's published keys ({ keys: [jwk…] }).
function verifySignature(decoded, jwks) {
  if (!decoded || !decoded.header || decoded.header.alg !== 'RS256') return false;
  const jwk = ((jwks && jwks.keys) || []).find(k => k && k.kid === decoded.header.kid && k.kty === 'RSA');
  if (!jwk) return false;
  try {
    const key = crypto.createPublicKey({ key: { kty: 'RSA', n: jwk.n, e: jwk.e }, format: 'jwk' });
    return crypto.verify('RSA-SHA256', Buffer.from(decoded.signingInput), key, decoded.signature);
  } catch {
    return false;
  }
}

// The Azure app and the Microsoft 365 tenant(s) allowed to sign in (Erin,
// Dec 29: built into the code rather than kept in Settings). The client id is
// public; the TENANT check is what stops a stranger's own Microsoft tenant
// from minting a token with one of our people's email addresses in it, so an
// empty tenant list refuses everything. Another company's Microsoft 365
// (e.g. Bobcat of Indy, if it has its own): add its Directory (tenant) ID
// here, have IT make the Azure app multi-tenant, and deploy the functions.
const MICROSOFT_SSO = Object.freeze({
  clientId: 'f8647277-2d96-448a-b536-896650fd00ac',
  allowedTenants: ['61f4fbf7-ba22-4aaf-a623-4e57a6c4f0b3'],
  // Empty = any email domain inside an allowed tenant.
  allowedDomains: []
});

// "berrycompaniesinc.com, bobcatofindy.com\n" → ['berrycompaniesinc.com', 'bobcatofindy.com']
function listOf(v) {
  if (Array.isArray(v)) v = v.join(',');
  return String(v || '').split(/[\s,;]+/).map(x => x.trim().toLowerCase().replace(/^@/, '')).filter(Boolean);
}

// The settings, cleaned. Defaults to MICROSOFT_SSO above; tests pass their own.
function ssoSettings(s = MICROSOFT_SSO) {
  s = s || {};
  return {
    clientId: String(s.clientId || '').trim(),
    allowedDomains: listOf(s.allowedDomains),
    allowedTenants: listOf(s.allowedTenants)
  };
}

// The email a Microsoft ID token is for: email, else the sign-in name.
function tokenEmail(payload) {
  const v = String((payload && (payload.email || payload.preferred_username || payload.upn)) || '').trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? v : '';
}

/**
 * Is this a fresh Microsoft ID token, for our app, from an allowed company?
 * (Call verifySignature first.) → { ok, email?, name?, reason? }
 *   reason: not-configured | wrong-app | wrong-issuer | expired | stale |
 *           no-email | wrong-tenant | wrong-domain
 */
function checkClaims(payload, settings, { now = Date.now(), maxAgeSec = 600 } = {}) {
  const p = payload || {};
  const s = settings || {};
  if (!s.clientId || !(s.allowedTenants && s.allowedTenants.length)) return { ok: false, reason: 'not-configured' };
  const aud = Array.isArray(p.aud) ? p.aud : [p.aud];
  if (!aud.includes(s.clientId)) return { ok: false, reason: 'wrong-app' };
  const tid = String(p.tid || '').toLowerCase();
  if (!/^[0-9a-f-]{36}$/.test(tid) || String(p.iss || '').toLowerCase() !== `https://login.microsoftonline.com/${tid}/v2.0`) return { ok: false, reason: 'wrong-issuer' };
  const t = Math.floor(now / 1000);
  if (!Number.isFinite(Number(p.exp)) || Number(p.exp) < t - 60) return { ok: false, reason: 'expired' };
  // The token comes straight from the sign-in the person just did; an old one
  // being replayed is refused even if Microsoft would still honour it.
  if (!Number.isFinite(Number(p.iat)) || Number(p.iat) < t - maxAgeSec) return { ok: false, reason: 'stale' };
  const email = tokenEmail(p);
  if (!email) return { ok: false, reason: 'no-email' };
  if (!s.allowedTenants.includes(tid)) return { ok: false, reason: 'wrong-tenant' };
  if (s.allowedDomains && s.allowedDomains.length && !s.allowedDomains.includes(email.split('@')[1])) return { ok: false, reason: 'wrong-domain' };
  return { ok: true, email, name: String(p.name || '').trim().slice(0, 120) };
}

module.exports = { MICROSOFT_SSO, decodeJwt, verifySignature, listOf, ssoSettings, tokenEmail, checkClaims };
