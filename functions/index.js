// functions/index.js
// Cloud Functions for Bobcat of Indy LMT.
//
// Currently provides:
//   - intake:                  HTTP endpoint for Zapier (or any other webhook source) to push new leads
//   - onLeadAssignmentChange:  Firestore trigger that emails a rep when a lead is assigned to them
//   - health:                  Simple uptime check
//
// To add later:
//   - approveAccessRequest:    Creates Firebase Auth users when admins approve a request
//   - assignByZip:             Triggered on lead create; auto-assigns based on ZIP→branch mapping

const { onRequest, onCall, HttpsError } = require('firebase-functions/v2/https');
const { onDocumentUpdated, onDocumentCreated } = require('firebase-functions/v2/firestore');
const { defineSecret, defineString } = require('firebase-functions/params');
const admin = require('firebase-admin');
const { Resend } = require('resend');
const { nearestBranchForZip } = require('./branchRouting');
const { canonical, intakeStatus, intakeSource, closedStatusesFrom, canLinkResubmission } = require('./intakeRules');
const { planRouting } = require('./routingRules');
const { needsContactReminder, needsFollowUpReminder, followUpDateDue, indyToday, completedAtOf, daysSince, groupByAssignee } = require('./reminderRules');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const selfRepair = require('./selfRepairRules');
const telematics = require('./telematicsRules');
const telematicsIntakeRules = require('./telematicsIntakeRules');
const telematicsWip = require('./telematicsWipRules');
const passwordRules = require('./passwordRules');
const ssoRules = require('./ssoRules');

admin.initializeApp();
const db = admin.firestore();

/* ===================== SELF-REPAIR: SERVER ERROR CAPTURE ===================== */
// Every console.error in these functions is also counted as an incident
// (incidents/{fingerprint}), which the hourly health check turns into a GitHub
// issue for the repair agent. Best-effort: it never throws, never logs through
// itself, and writes at most a few times a minute per instance.
const originalConsoleError = console.error.bind(console);
const recentIncidentWrites = new Map(); // fingerprint -> ms
let incidentWritesThisMinute = 0;
let incidentMinute = 0;

function errorParts(args) {
  const err = args.find(a => a instanceof Error);
  const text = args.map(a => (a instanceof Error ? a.message : typeof a === 'string' ? a : (() => { try { return JSON.stringify(a); } catch { return String(a); } })()))
    .join(' ').slice(0, 2000);
  return { message: text, stack: err && err.stack ? String(err.stack).slice(0, 8000) : '' };
}

async function recordIncident({ source, tag = '', message, stack = '', kind = 'code', extra = {} }) {
  const id = selfRepair.fingerprint({ source, tag, message, stack });
  const ref = db.collection('incidents').doc(id);
  const now = new Date().toISOString();
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) {
      tx.set(ref, { id, source, tag, kind, message: String(message).slice(0, 2000), stack: String(stack).slice(0, 8000),
        count: 1, firstSeen: now, lastSeen: now, status: 'open', ...extra });
      return;
    }
    const cur = snap.data();
    const patch = { count: (cur.count || 0) + 1, lastSeen: now, ...extra };
    if (cur.status === 'resolved') { patch.status = 'open'; patch.alertedAt = ''; if (cur.issueNumber) patch.reopened = true; }
    tx.update(ref, patch);
  });
  return id;
}

console.error = (...args) => {
  originalConsoleError(...args);
  try {
    const { message, stack } = errorParts(args);
    if (!message || selfRepair.isNoise(message, stack)) return;
    const tag = selfRepair.tagOf(args[0]);
    if (tag === 'self-repair') return; // our own failures must not feed themselves
    const fp = selfRepair.fingerprint({ source: 'server', tag, message, stack });
    const t = Date.now();
    if (t - (recentIncidentWrites.get(fp) || 0) < 60e3) return;
    const minute = Math.floor(t / 60e3);
    if (minute !== incidentMinute) { incidentMinute = minute; incidentWritesThisMinute = 0; }
    if (++incidentWritesThisMinute > 10) return;
    recentIncidentWrites.set(fp, t);
    recordIncident({ source: 'server', tag, message, stack, extra: { function: process.env.K_SERVICE || process.env.FUNCTION_TARGET || '' } })
      .catch(err => originalConsoleError('[self-repair] could not record incident:', err && err.message));
  } catch (err) {
    originalConsoleError('[self-repair] console hook failed:', err && err.message);
  }
};
process.on('unhandledRejection', (reason) => { console.error('[unhandled] Unhandled promise rejection:', reason); });

// Shared secret for Zapier authorization. Set via:
//   firebase functions:secrets:set INTAKE_SECRET
const INTAKE_SECRET   = defineSecret('INTAKE_SECRET');

// Resend API key for sending email notifications. Set via:
//   firebase functions:secrets:set RESEND_API_KEY
const RESEND_API_KEY  = defineSecret('RESEND_API_KEY');

// GitHub token the self-repair loop files issues with — a fine-grained PAT
// from a person's account with Issues read/write on the repo. Set via:
//   firebase functions:secrets:set GITHUB_ISSUES_TOKEN
// Set it to "none" to run the health checks without filing issues.
const GITHUB_ISSUES_TOKEN = defineSecret('GITHUB_ISSUES_TOKEN');

// Telematics email intake (CLAUDE.md → "Telematics"). Its own secret, not
// INTAKE_SECRET, so the two Zaps can be rotated separately. Set via:
//   firebase functions:secrets:set TELEMATICS_INTAKE_SECRET
const TELEMATICS_INTAKE_SECRET = defineSecret('TELEMATICS_INTAKE_SECRET');

// Google Maps Platform key, Geocoding API only: the machine's coordinates →
// a street address, once per new case. Set via:
//   firebase functions:secrets:set GOOGLE_MAPS_KEY
// Set it to "none" to run intake without address lookups.
const GOOGLE_MAPS_KEY = defineSecret('GOOGLE_MAPS_KEY');

// The daily WIP report arrives by email at a private Resend receiving address
// (SETUP.md §9b). RESEND_WEBHOOK_SECRET is the "whsec_…" signing secret of
// the Resend webhook; RESEND_INBOUND_KEY is a Resend API key with full access
// (a sending-only key can't download received attachments). Both via
//   firebase functions:secrets:set <NAME>
const RESEND_WEBHOOK_SECRET = defineSecret('RESEND_WEBHOOK_SECRET');
const RESEND_INBOUND_KEY = defineSecret('RESEND_INBOUND_KEY');
// The repo issues are filed in. A plain constant on purpose: a defineString
// param needs a value in functions/.env.ind-lmt, and the non-interactive CI
// deploy fails without one even when a default is given.
const GITHUB_REPO = 'bciwebadmin/ind-lmt';

// Configurable sender + CRM URL. These can be overridden without redeploying:
//   firebase functions:config:set ...      (legacy)
// Or just edit and redeploy. For now they're set with sensible defaults that you can
// change in Firebase Console under Functions -> Configuration after first deploy.
const EMAIL_FROM = defineString('EMAIL_FROM', {
  default: 'Bobcat of Indy LMT <leads@ind-lmt.web.app>',
  description: 'The "From" address for assignment-notification emails. Must be a verified Resend sender. Set the real value in functions/.env.ind-lmt.'
});

const CRM_URL = defineString('CRM_URL', {
  default: 'https://ind-lmt.web.app',
  description: 'Base URL of the deployed LMT (used in email "View Lead" links). Set the real value in functions/.env.ind-lmt.'
});

/* ===================== HELPERS ===================== */

function uid(prefix) {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

function normalizeEmail(e) {
  return (e || '').trim().toLowerCase();
}

function normalizePhone(p) {
  const digits = (p || '').replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

function getMatchedOn(existing, candidate) {
  const matches = [];
  const cEmail = normalizeEmail(candidate.contactEmail);
  const eEmail = normalizeEmail(existing.contactEmail);
  if (cEmail && cEmail === eEmail) matches.push('email');
  const cPhone = normalizePhone(candidate.phone);
  const ePhone = normalizePhone(existing.phone);
  if (cPhone && cPhone.length >= 7 && cPhone === ePhone) matches.push('phone');
  return matches;
}

// Without `closedStatuses`: the matching lead, or null (the old behaviour).
// With it: `{ dup, previous }` — `dup` is the open lead a repeat submission
// joins; a match on a closed lead (sale completed, deal lost) is never joined
// and the newest one comes back as `previous`, so a fresh lead can point to it.
async function findDuplicate(candidate, withinDays = 90, closedStatuses = null) {
  const cutoff = new Date(Date.now() - withinDays * 24 * 60 * 60 * 1000).toISOString();
  const snap = await db.collection('leads')
    .where('createdDate', '>=', cutoff)
    .get();
  let previous = null;
  for (const doc of snap.docs) {
    const data = doc.data();
    const matchedOn = getMatchedOn(data, candidate);
    if (matchedOn.length > 0) {
      if (closedStatuses && !canLinkResubmission(data, closedStatuses)) {
        if (!previous || String(data.createdDate || '') > String(previous.data.createdDate || '')) previous = { id: doc.id, data, matchedOn };
        continue;
      }
      return closedStatuses ? { dup: { id: doc.id, data, matchedOn }, previous: null } : { id: doc.id, data, matchedOn };
    }
  }
  return closedStatuses ? { dup: null, previous } : null;
}

function escapeHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmtDateTime(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleString('en-US', {
      // Indianapolis is Eastern. The Atlanta fork inherited Chicago from Houston.
      timeZone: 'America/Indiana/Indianapolis',
      month: 'short', day: 'numeric', year: 'numeric',
      hour: 'numeric', minute: '2-digit'
    });
  } catch {
    return iso;
  }
}

/* ===================== INTAKE ENDPOINT ===================== */

// RESEND_API_KEY: the resubmission email to the rep (Nov 23 fix — it was
// missing, so that email failed with "Missing API key" while the lead itself
// still linked fine). A test now checks every function's secrets list.
exports.intake = onRequest(
  { secrets: [INTAKE_SECRET, RESEND_API_KEY], cors: true, region: 'us-central1' },
  async (req, res) => {
    if (req.method !== 'POST') {
      return res.status(405).json({ ok: false, error: 'Method not allowed' });
    }
    const auth = req.headers.authorization || '';
    const expected = `Bearer ${INTAKE_SECRET.value()}`;
    if (auth !== expected) {
      return res.status(401).json({ ok: false, error: 'Unauthorized' });
    }

    const body = req.body || {};
    const hasContact = !!(body.contactEmail || body.phone);
    const hasCompany = !!(body.companyName || body.company || body.businessName || body.organization);
    if (!body.customerName && !hasCompany && !hasContact) {
      return res.status(400).json({
        ok: false,
        error: 'Lead must include at least customerName/companyName or contactEmail/phone'
      });
    }

    const now = new Date().toISOString();
    // Settings, read once: the lists that sent values are matched against.
    const appConfig = await getAppConfig();
    // Always sent explicitly by the Zaps; a missing one files as Internet
    // (Atlanta's "Google Sheet" default is in none of Indy's sources).
    const sourceLabel = intakeSource(body.leadSource, appConfig.sources);
    if (body.status && body.status !== 'New') {
      console.log(`[intake] Ignoring status "${body.status}" — web leads always start as New`);
    }

    const candidate = {
      customerName: (body.customerName || '').toString().trim(),
      // Zapier form fields aren't consistently named across sites — accept the
      // usual spellings so a mis-mapped Zap doesn't silently drop the company.
      companyName:  (body.companyName || body.company || body.businessName || body.organization || '').toString().trim(),
      contactEmail: (body.contactEmail || '').toString().trim(),
      phone:        (body.phone        || '').toString().trim(),
      comment:      (body.comment      || '').toString(),
      // Matched to Settings ignoring case and spacing ("indy north" files as
      // "Indy North"); an unknown value is kept as sent and logged below.
      branch:       canonical(body.branch, appConfig.branches),
      department:   canonical(body.department, appConfig.departments),
      zip:          (body.zip          || '').toString().trim(),
      formTitle:    (body.formTitle    || '').toString().trim(),
      dateSubmitted: body.dateSubmitted || now,
      createdDate:   now,
      leadSource:    sourceLabel,
      status:        intakeStatus(),
      statusChangedAt: now,   // when the current status was set; see getStatusChangedAt() in App.jsx
      assignedTo:    'u_1',
      dateAssigned:  null,
      internalComments: [],
      history: [{
        id: uid('h'),
        type: 'created',
        timestamp: now,
        actor: null,
        source: sourceLabel,
        viaIntake: true
      }]
    };

    // Safety guard: if no branch was provided but we have a ZIP, infer the closest one.
    // If the caller explicitly sent a branch, respect it (don't override).
    if (!candidate.branch && candidate.zip) {
      // Constrain to the branches that actually exist in Settings. Without this
      // the router can return a branch name from its own tables that this
      // deployment has never heard of — the lead is then stored with a branch
      // no routing entry matches, and it silently falls through to Unassigned.
      // App.jsx has always passed config.branches here; intake did not.
      const availableBranches = Array.isArray(appConfig.branches) ? appConfig.branches : [];
      // Empty list means "no branch is valid here", NOT "anything goes". On a
      // fresh project config/app does not exist until Settings is first saved,
      // and passing null there would let the router answer unconstrained.
      const routed = availableBranches.length
        ? nearestBranchForZip(candidate.zip, availableBranches)
        : null;
      if (routed) {
        candidate.branch = routed.branch;
        // Record the auto-routing in history for traceability
        candidate.history[0].autoBranchRouted = {
          fromZip: candidate.zip,
          toBranch: routed.branch,
          approxDistanceMiles: routed.distanceMiles
        };
        console.log(`[intake] Auto-routed ZIP ${candidate.zip} → ${routed.branch} (~${routed.distanceMiles} mi)`);
      } else {
        console.log(`[intake] No branch suggestion for ZIP ${candidate.zip} — leaving blank`);
      }
    }

    // Lead Routing: location + department decides the owner. Only assigns when
    // routing resolves to a real available user; otherwise the lead stays with
    // u_1 and onLeadCreate falls back to the Settings "New Leads" list.
    try {
      const routing = await resolveLeadRouting({
        branch: candidate.branch,
        department: candidate.department,
        zip: candidate.zip
      });
      // A ZIP claimed by one branch's "By Zip" split supplies the branch when
      // the form didn't send one.
      if (!candidate.branch && routing.branch) {
        candidate.branch = routing.branch;
        candidate.history[0].branchFromZipSplit = { fromZip: candidate.zip, toBranch: routing.branch };
      }
      if (routing.matched) {
        candidate.assignedTo = routing.assigneeId;
        candidate.dateAssigned = now;
        // Optional. Shows the lead in this person's My Open too, without making
        // them the owner — Reports still counts it against the primary.
        candidate.secondaryAssignedTo = routing.secondaryId || '';
        candidate.history[0].autoAssigned = {
          via: 'lead-routing',
          branch: candidate.branch,
          department: candidate.department,
          assigneeId: routing.assigneeId,
          secondaryId: routing.secondaryId || null,
          byZip: routing.via === 'zip',
          sharedWith: routing.partnerIds || [],
          branchManagerCopied: routing.branchManagerId || null
        };
        console.log(`[intake] Routed ${candidate.branch}/${candidate.department} -> ${routing.assigneeId}`);
      } else {
        candidate.history[0].routingFallback = routing.reason;
        console.log(`[intake] No routing match (${routing.reason}) — leaving unassigned`);
      }
    } catch (routeErr) {
      // Routing must never block intake. A lead that lands unassigned is
      // recoverable; a lead that never lands is not.
      console.error('[intake] Routing lookup failed — leaving unassigned:', routeErr);
    }

    try {
      if (candidate.branch && Array.isArray(appConfig.branches) && !appConfig.branches.includes(candidate.branch)) {
        console.warn(`[intake] Branch "${candidate.branch}" is not in Settings — lead will not match a branch filter`);
      }
      if (candidate.department && Array.isArray(appConfig.departments) && !appConfig.departments.includes(candidate.department)) {
        console.warn(`[intake] Department "${candidate.department}" is not in Settings — lead will not match a department filter`);
      }

      const { dup, previous } = await findDuplicate(candidate, 90, closedStatusesFrom(appConfig));

      if (dup) {
        const event = {
          id: uid('h'),
          type: 'resubmission',
          timestamp: now,
          actor: null,
          source: sourceLabel,
          formTitle: candidate.formTitle,
          newComment: candidate.comment,
          matchedOn: dup.matchedOn
        };

        // System-generated internal note so reps see the resubmission in the notes
        // timeline without having to scroll through the history events.
        const noteLines = [];
        noteLines.push(`Customer resubmitted via ${sourceLabel}${candidate.formTitle ? ` (${candidate.formTitle})` : ''}.`);
        noteLines.push(`Matched on: ${dup.matchedOn.join(', ')}`);
        if (candidate.comment) {
          noteLines.push('');
          noteLines.push('New comment:');
          noteLines.push(candidate.comment);
        }
        const systemNote = {
          id: uid('n'),
          author: 'system',
          authorName: 'Resubmission',
          text: noteLines.join('\n'),
          timestamp: now,
          isSystem: true
        };

        await db.collection('leads').doc(dup.id).update({
          dateSubmitted: now,
          history: admin.firestore.FieldValue.arrayUnion(event),
          internalComments: admin.firestore.FieldValue.arrayUnion(systemNote)
        });

        // Best-effort: notify the assigned rep that the customer reached out again
        try {
          const assignee = dup.data?.assignedTo;
          if (assignee && assignee !== 'u_1') {
            const repDoc = await db.collection('users').doc(assignee).get();
            if (repDoc.exists && repDoc.data().email) {
              const rep = repDoc.data();
              const leadUrl = `${CRM_URL.value()}?lead=${encodeURIComponent(dup.id)}`;
              const html = buildResubmissionEmailHtml({
                rep,
                lead: dup.data,
                newComment: candidate.comment,
                sourceLabel,
                formTitle: candidate.formTitle,
                matchedOn: dup.matchedOn,
                leadUrl
              });
              const subject = `Lead resubmission: ${dup.data.customerName || 'Unnamed'}`;
              const resend = new Resend(RESEND_API_KEY.value());
              const result = await resend.emails.send({
                from: EMAIL_FROM.value(),
                to: rep.email,
                subject,
                html
              });
              if (result.error) {
                console.error(`[intake/resubmission] Resend error for ${rep.email}:`, result.error);
              } else {
                console.log(`[intake/resubmission] Email sent to ${rep.email} for lead ${dup.id}`);
              }
            }
          } else {
            console.log(`[intake/resubmission] Lead ${dup.id} is unassigned — no email`);
          }
        } catch (mailErr) {
          // Don't fail the whole intake request just because email failed
          console.error('[intake/resubmission] Email step failed:', mailErr);
        }

        return res.json({
          ok: true, action: 'linked',
          leadId: dup.id, matchedOn: dup.matchedOn
        });
      }

      // A returning customer whose last lead is closed gets a fresh lead in
      // Incoming, with a note pointing back to the old one.
      if (previous) {
        candidate.history[0].previousLeadId = previous.id;
        candidate.internalComments = [{
          id: uid('n'),
          author: 'system',
          authorName: 'Returning customer',
          text: `Returning customer: an earlier lead for them is ${previous.data.status || 'closed'} (matched on ${previous.matchedOn.join(' and ')}). Search their name or phone to open it.`,
          timestamp: now,
          isSystem: true
        }];
      }
      const newRef = await db.collection('leads').add(candidate);
      return res.json({ ok: true, action: 'created', leadId: newRef.id, ...(previous ? { previousLeadId: previous.id } : {}) });

    } catch (err) {
      console.error('intake error:', err);
      return res.status(500).json({ ok: false, error: 'Internal error' });
    }
  }
);

/* ===================== ASSIGNMENT EMAIL ===================== */

/**
 * Build the HTML body for the assignment-notification email.
 * Uses inline styles since most email clients ignore <style> blocks.
 */
function buildAssignmentEmailHtml({ rep, lead, leadUrl, score }) {
  const safeName    = escapeHtml(lead.customerName || 'Unnamed Lead');
  const safeCompany = escapeHtml(lead.companyName || '');
  const safeEmail   = escapeHtml(lead.contactEmail || '');
  const safePhone   = escapeHtml(lead.phone || '');
  const safeBranch  = escapeHtml(lead.branch || '');
  const safeZip     = escapeHtml(lead.zip || '');
  const safeSource  = escapeHtml(lead.leadSource || '');
  const safeComment = escapeHtml(lead.comment || '');
  const safeStatus  = escapeHtml(lead.status || 'New');
  const submittedAt = escapeHtml(fmtDateTime(lead.dateSubmitted));
  const repName     = escapeHtml(rep.name || 'there');

  // Heat tier color
  const tierColors = {
    Hot: { bg: '#ffe4e6', text: '#9f1239' },
    Warm: { bg: '#fef3c7', text: '#92400e' },
    Cool: { bg: '#dbeafe', text: '#1e40af' },
    Cold: { bg: '#f1f5f9', text: '#475569' }
  };
  const heat = tierColors[score?.tier] || tierColors.Cool;

  return `<!DOCTYPE html>
<html>
<body style="margin: 0; padding: 0; background-color: #f5f5f4; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color: #f5f5f4; padding: 24px 0;">
    <tr><td align="center">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="600" style="max-width: 600px; background-color: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 1px 3px rgba(0,0,0,0.08);">

        <!-- Header -->
        <tr>
          <td style="background-color: #1c1917; padding: 20px 28px;">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td style="padding-right: 12px;">
                  <div style="width: 36px; height: 36px; background-color: #ff3300; display: inline-block; text-align: center; line-height: 36px; font-size: 22px; font-weight: 800; color: #ffffff; border-radius: 4px;">B</div>
                </td>
                <td>
                  <div style="color: #ffffff; font-size: 17px; font-weight: 700; letter-spacing: 0.5px;">BOBCAT OF INDY</div>
                  <div style="color: #a8a29e; font-size: 11px; text-transform: uppercase; letter-spacing: 1.5px; margin-top: 1px;">LMT Notification</div>
                </td>
              </tr>
            </table>
          </td>
        </tr>

        <!-- Greeting -->
        <tr>
          <td style="padding: 28px 28px 12px;">
            <div style="font-size: 22px; font-weight: 700; color: #1c1917;">A new lead is yours</div>
            <div style="font-size: 14px; color: #57534e; margin-top: 4px;">Hi ${repName}, you've been assigned a lead. Here are the details:</div>
          </td>
        </tr>

        <!-- Lead summary card -->
        <tr>
          <td style="padding: 0 28px;">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color: #fafaf9; border: 1px solid #e7e5e4; border-radius: 6px;">
              <tr>
                <td style="padding: 18px 20px;">
                  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
                    <tr>
                      <td style="font-size: 18px; font-weight: 700; color: #1c1917;">${safeName}${safeCompany ? `<div style="font-size: 13px; font-weight: 500; color: #57534e; margin-top: 2px;">${safeCompany}</div>` : ''}</td>
                      ${score ? `<td align="right">
                        <span style="display: inline-block; background-color: ${heat.bg}; color: ${heat.text}; padding: 4px 10px; border-radius: 4px; font-size: 12px; font-weight: 700; letter-spacing: 0.5px;">${escapeHtml(score.tier)}</span>
                      </td>` : ''}
                    </tr>
                  </table>

                  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin-top: 14px;">
                    ${safeEmail ? `<tr>
                      <td width="80" style="font-size: 11px; color: #78716c; text-transform: uppercase; letter-spacing: 1px; padding: 3px 0;">Email</td>
                      <td style="font-size: 14px; color: #1c1917; padding: 3px 0;"><a href="mailto:${safeEmail}" style="color: #1c1917; text-decoration: none;">${safeEmail}</a></td>
                    </tr>` : ''}
                    ${safePhone ? `<tr>
                      <td width="80" style="font-size: 11px; color: #78716c; text-transform: uppercase; letter-spacing: 1px; padding: 3px 0;">Phone</td>
                      <td style="font-size: 14px; color: #1c1917; font-family: 'SF Mono', Menlo, monospace; padding: 3px 0;"><a href="tel:${safePhone}" style="color: #1c1917; text-decoration: none;">${safePhone}</a></td>
                    </tr>` : ''}
                    ${safeBranch ? `<tr>
                      <td width="80" style="font-size: 11px; color: #78716c; text-transform: uppercase; letter-spacing: 1px; padding: 3px 0;">Branch</td>
                      <td style="font-size: 14px; color: #1c1917; padding: 3px 0;">${safeBranch}${safeZip ? ` <span style="color: #78716c; font-family: 'SF Mono', Menlo, monospace;">· ZIP ${safeZip}</span>` : ''}</td>
                    </tr>` : ''}
                    ${safeSource ? `<tr>
                      <td width="80" style="font-size: 11px; color: #78716c; text-transform: uppercase; letter-spacing: 1px; padding: 3px 0;">Source</td>
                      <td style="font-size: 14px; color: #1c1917; padding: 3px 0;">${safeSource}</td>
                    </tr>` : ''}
                    <tr>
                      <td width="80" style="font-size: 11px; color: #78716c; text-transform: uppercase; letter-spacing: 1px; padding: 3px 0;">Status</td>
                      <td style="font-size: 14px; color: #1c1917; padding: 3px 0;">${safeStatus}</td>
                    </tr>
                    ${submittedAt ? `<tr>
                      <td width="80" style="font-size: 11px; color: #78716c; text-transform: uppercase; letter-spacing: 1px; padding: 3px 0;">Submitted</td>
                      <td style="font-size: 14px; color: #1c1917; padding: 3px 0;">${submittedAt}</td>
                    </tr>` : ''}
                  </table>

                  ${safeComment ? `<div style="margin-top: 14px; padding-top: 14px; border-top: 1px solid #e7e5e4;">
                    <div style="font-size: 11px; color: #78716c; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 6px;">Customer Comment</div>
                    <div style="font-size: 14px; color: #1c1917; line-height: 1.5; white-space: pre-wrap;">${safeComment}</div>
                  </div>` : ''}
                </td>
              </tr>
            </table>
          </td>
        </tr>

        <!-- CTA button -->
        <tr>
          <td align="center" style="padding: 24px 28px 8px;">
            <a href="${leadUrl}" style="display: inline-block; background-color: #d62b00; color: #ffffff; text-decoration: none; padding: 12px 28px; border-radius: 6px; font-size: 14px; font-weight: 700; letter-spacing: 0.3px;">View Lead in LMT →</a>
          </td>
        </tr>

        <!-- Footer -->
        <tr>
          <td style="padding: 20px 28px 28px; text-align: center; color: #a8a29e; font-size: 11px;">
            You received this email because a lead was assigned to you in the Bobcat of Indy LMT.
          </td>
        </tr>

      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

/**
 * Read a notification recipient list out of config/app.
 * Returns [] when unset or malformed — callers treat empty as "feature off",
 * so a missing config can never cause a send to the wrong place.
 */
/* ===================== LEAD ROUTING ===================== */
// Mirrors routingKey() in App.jsx. The UI writes these keys; this reads them.
// If one side changes, change both — there is no shared module between them.
const routingKey = (branch, department) => `${branch}::${department}`;

async function getAppConfig() {
  try {
    const doc = await db.collection('config').doc('app').get();
    return doc.exists ? (doc.data() || {}) : {};
  } catch (err) {
    console.error('[routing] Failed to read config/app:', err);
    return {};
  }
}

/**
 * Work out who a lead belongs to, from the Lead Routing tab.
 *
 * Routing only "matches" when it can produce a real assignee. A configured CC
 * list with no primary is not enough — the lead would sit unowned while people
 * were told it had been handled. In that case we fall back, which is noisier but
 * honest.
 *
 * Returns { matched, assigneeId, secondaryId, ccEmails, reason }.
 */
async function resolveLeadRouting({ branch, department, zip }) {
  const no = (reason, b) => ({ matched: false, assigneeId: null, secondaryId: null, ccEmails: [], reason, branch: b || branch || '' });
  const config = await getAppConfig();
  const plan = planRouting(config, { branch, department, zip });
  if (!plan.matched) {
    // Unrouted, but if the branch is known its manager still hears about it.
    const mgr = plan.branchManagerId ? await availableUser(plan.branchManagerId) : null;
    return { ...no(plan.reason, plan.branch), ccEmails: mgr && mgr.email ? [mgr.email] : [] };
  }

  // The assignee must still be a real, available user. Someone deleted or put
  // on leave after being configured here would otherwise silently own the lead.
  let primary;
  try {
    const doc = await db.collection('users').doc(plan.assigneeId).get();
    if (!doc.exists) return no('primary-user-missing', plan.branch);
    primary = doc.data() || {};
  } catch (err) {
    console.error('[routing] Failed to load primary user', plan.assigneeId, err);
    return no('primary-lookup-failed', plan.branch);
  }
  if (primary.onLeaveOfAbsence) return no('primary-on-leave', plan.branch);

  // Backup, shared-area partners (Marion County: the other branch's sales rep)
  // and the branch manager are copied. Anyone unavailable is dropped rather than
  // blocking the route — the assignee is the one who owns the lead.
  const backup = plan.backupId ? await availableUser(plan.backupId) : null;
  const partners = [];
  for (const id of plan.partnerIds) {
    const u = await availableUser(id);
    if (u) partners.push({ id, ...u });
  }
  const manager = plan.branchManagerId && plan.branchManagerId !== plan.assigneeId ? await availableUser(plan.branchManagerId) : null;

  // One secondary slot on the lead: the backup, else the first shared partner.
  const secondaryId = backup ? plan.backupId : (partners[0] ? partners[0].id : null);
  const ccEmails = [
    backup && backup.email, ...partners.map(p => p.email), manager && manager.email, ...plan.ccEmails
  ].map(e => String(e || '').trim()).filter((e, i, arr) => e.includes('@') && arr.indexOf(e) === i);

  return {
    matched: true, assigneeId: plan.assigneeId, secondaryId, ccEmails, reason: 'routed',
    branch: plan.branch, via: plan.via, partnerIds: partners.map(p => p.id),
    branchManagerId: manager ? plan.branchManagerId : null
  };
}

// A user who exists and isn't on leave, or null.
async function availableUser(id) {
  if (!id) return null;
  try {
    const doc = await db.collection('users').doc(id).get();
    if (!doc.exists) return null;
    const u = doc.data() || {};
    return u.onLeaveOfAbsence ? null : u;
  } catch (err) {
    console.error('[routing] Failed to load user', id, err);
    return null;
  }
}

async function getNotificationRecipients(key) {
  try {
    const configDoc = await db.collection('config').doc('app').get();
    const list = configDoc.exists ? configDoc.data()?.notifications?.[key] : null;
    if (!Array.isArray(list)) return [];
    return list
      .filter(e => typeof e === 'string' && e.includes('@'))
      .map(e => e.trim())
      .filter(Boolean);
  } catch (err) {
    console.error(`[notify] Failed to read config/app.notifications.${key}:`, err);
    return [];
  }
}

/**
 * Is the new-lead alert switched on? Defaults to ON when the flag is absent, so
 * adding recipients is enough to start receiving them.
 */
async function newLeadAlertsEnabled() {
  try {
    const configDoc = await db.collection('config').doc('app').get();
    const v = configDoc.exists ? configDoc.data()?.notifications?.newLeadAlertsEnabled : undefined;
    return v !== false;
  } catch {
    return true;
  }
}

/**
 * Digest email for a CSV import. Same shell as the other templates, but a tally
 * rather than a single lead.
 */
/**
 * Tells the assigned rep that a customer they already own submitted again.
 * Called from intake's duplicate path. It was referenced there but never
 * defined — in this fork and in Atlanta — so the ReferenceError was swallowed
 * by the surrounding try/catch and the email silently never went out.
 */
function buildResubmissionEmailHtml({ rep, lead, newComment, sourceLabel, formTitle, matchedOn, leadUrl }) {
  const safeName    = escapeHtml(lead?.customerName || 'Unnamed Lead');
  const safeCompany = escapeHtml(lead?.companyName || '');
  const safeRep     = escapeHtml(rep?.name || 'there');
  const safeSource  = escapeHtml(sourceLabel || 'a web form');
  const safeForm    = escapeHtml(formTitle || '');
  const safeMatched = escapeHtml((matchedOn || []).join(' and ') || 'contact details');
  const safeComment = escapeHtml(String(newComment || '').slice(0, 4000));
  const row = (label, value) => value ? `<tr>
      <td style="padding: 5px 12px 5px 0; font-size: 13px; color: #78716c; white-space: nowrap;">${label}</td>
      <td style="padding: 5px 0; font-size: 14px; color: #1c1917; font-weight: 600;">${value}</td>
    </tr>` : '';

  return `<!DOCTYPE html>
<html>
<body style="margin: 0; padding: 0; background-color: #f5f5f4; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color: #f5f5f4; padding: 24px 0;">
    <tr><td align="center">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="600" style="max-width: 600px; background-color: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 1px 3px rgba(0,0,0,0.08);">
        <tr>
          <td style="background-color: #1c1917; padding: 20px 28px;">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td style="padding-right: 12px;">
                  <div style="width: 36px; height: 36px; background-color: #ff3300; display: inline-block; text-align: center; line-height: 36px; font-size: 22px; font-weight: 800; color: #ffffff; border-radius: 4px;">B</div>
                </td>
                <td>
                  <div style="color: #ffffff; font-size: 17px; font-weight: 700; letter-spacing: 0.5px;">BOBCAT OF INDY</div>
                  <div style="color: #a8a29e; font-size: 11px; text-transform: uppercase; letter-spacing: 1.5px; margin-top: 1px;">LMT Notification</div>
                </td>
              </tr>
            </table>
          </td>
        </tr>
        <tr>
          <td style="padding: 28px 28px 16px;">
            <div style="font-size: 22px; font-weight: 700; color: #1c1917;">${safeName} reached out again</div>
            <div style="font-size: 14px; color: #57534e; margin-top: 4px;">Hi ${safeRep}, a customer on one of your leads submitted ${safeSource} again. It was matched on ${safeMatched} and added to the existing lead rather than creating a new one.</div>
          </td>
        </tr>
        <tr>
          <td style="padding: 0 28px 16px;">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color: #fafaf9; border: 1px solid #e7e5e4; border-radius: 6px;">
              <tr><td style="padding: 16px 20px;">
                <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
                  ${row('Customer', safeName)}
                  ${row('Company', safeCompany)}
                  ${row('Form', safeForm)}
                </table>
              </td></tr>
            </table>
          </td>
        </tr>
        ${safeComment ? `<tr>
          <td style="padding: 0 28px 16px;">
            <div style="font-size: 11px; text-transform: uppercase; letter-spacing: 1.2px; color: #78716c; font-weight: 700; padding-bottom: 6px;">New comment</div>
            <div style="font-size: 14px; color: #1c1917; line-height: 1.5; white-space: pre-wrap; background-color: #fafaf9; border: 1px solid #e7e5e4; border-radius: 6px; padding: 12px 16px;">${safeComment}</div>
          </td>
        </tr>` : ''}
        <tr>
          <td style="padding: 8px 28px 28px; text-align: center;">
            <a href="${leadUrl}" style="display: inline-block; background-color: #d62b00; color: #ffffff; text-decoration: none; padding: 12px 28px; border-radius: 6px; font-size: 14px; font-weight: 700; letter-spacing: 0.3px;">View Lead &rarr;</a>
          </td>
        </tr>
        <tr>
          <td style="padding: 0 28px 28px; text-align: center; color: #a8a29e; font-size: 11px;">
            You received this email because this lead is assigned to you in the Bobcat of Indy LMT.
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

function buildImportSummaryEmailHtml({ total, unassignedCount, importerName, rowsHtml, crmUrl }) {
  return `<!DOCTYPE html>
<html>
<body style="margin: 0; padding: 0; background-color: #f5f5f4; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color: #f5f5f4; padding: 24px 0;">
    <tr><td align="center">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="600" style="max-width: 600px; background-color: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 1px 3px rgba(0,0,0,0.08);">

        <!-- Header -->
        <tr>
          <td style="background-color: #1c1917; padding: 20px 28px;">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td style="padding-right: 12px;">
                  <div style="width: 36px; height: 36px; background-color: #ff3300; display: inline-block; text-align: center; line-height: 36px; font-size: 22px; font-weight: 800; color: #ffffff; border-radius: 4px;">B</div>
                </td>
                <td>
                  <div style="color: #ffffff; font-size: 17px; font-weight: 700; letter-spacing: 0.5px;">BOBCAT OF INDY</div>
                  <div style="color: #a8a29e; font-size: 11px; text-transform: uppercase; letter-spacing: 1.5px; margin-top: 1px;">LMT Notification</div>
                </td>
              </tr>
            </table>
          </td>
        </tr>

        <!-- Headline -->
        <tr>
          <td style="padding: 28px 28px 12px;">
            <div style="font-size: 22px; font-weight: 700; color: #1c1917;">${total} lead${total === 1 ? '' : 's'} imported</div>
            <div style="font-size: 14px; color: #57534e; margin-top: 4px;">${importerName} imported a CSV into the LMT. ${unassignedCount} of them ${unassignedCount === 1 ? 'is' : 'are'} unassigned and ${unassignedCount === 1 ? 'needs' : 'need'} an owner.</div>
          </td>
        </tr>

        <!-- Branch tally -->
        ${rowsHtml ? `<tr>
          <td style="padding: 0 28px;">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color: #fafaf9; border: 1px solid #e7e5e4; border-radius: 6px;">
              <tr>
                <td style="padding: 18px 20px;">
                  <div style="font-size: 11px; text-transform: uppercase; letter-spacing: 1.2px; color: #78716c; font-weight: 700; padding-bottom: 8px;">By branch</div>
                  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
                    ${rowsHtml}
                  </table>
                </td>
              </tr>
            </table>
          </td>
        </tr>` : ''}

        <!-- CTA -->
        <tr>
          <td style="padding: 24px 28px 28px; text-align: center;">
            <a href="${crmUrl}" style="display: inline-block; background-color: #d62b00; color: #ffffff; text-decoration: none; padding: 12px 28px; border-radius: 6px; font-size: 14px; font-weight: 700; letter-spacing: 0.3px;">Open the LMT &rarr;</a>
          </td>
        </tr>

        <!-- Footer -->
        <tr>
          <td style="padding: 0 28px 28px; text-align: center; color: #a8a29e; font-size: 11px;">
            You received this email because you are on the new-lead notification list for the Bobcat of Indy LMT. To change recipients, sign in and visit Settings.
          </td>
        </tr>

      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

function buildNewLeadEmailHtml({ lead, leadUrl, score }) {
  const safeName    = escapeHtml(lead.customerName || 'Unnamed Lead');
  const safeCompany = escapeHtml(lead.companyName || '');
  const safeEmail   = escapeHtml(lead.contactEmail || '');
  const safePhone   = escapeHtml(lead.phone || '');
  const safeBranch  = escapeHtml(lead.branch || '');
  const safeZip     = escapeHtml(lead.zip || '');
  const safeSource  = escapeHtml(lead.leadSource || '');
  const safeComment = escapeHtml(lead.comment || '');
  const safeStatus  = escapeHtml(lead.status || 'New');
  const submittedAt = escapeHtml(fmtDateTime(lead.dateSubmitted));

  // Heat tier color
  const tierColors = {
    Hot: { bg: '#ffe4e6', text: '#9f1239' },
    Warm: { bg: '#fef3c7', text: '#92400e' },
    Cool: { bg: '#dbeafe', text: '#1e40af' },
    Cold: { bg: '#f1f5f9', text: '#475569' }
  };
  const heat = tierColors[score?.tier] || tierColors.Cool;

  return `<!DOCTYPE html>
<html>
<body style="margin: 0; padding: 0; background-color: #f5f5f4; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color: #f5f5f4; padding: 24px 0;">
    <tr><td align="center">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="600" style="max-width: 600px; background-color: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 1px 3px rgba(0,0,0,0.08);">

        <!-- Header -->
        <tr>
          <td style="background-color: #1c1917; padding: 20px 28px;">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td style="padding-right: 12px;">
                  <div style="width: 36px; height: 36px; background-color: #ff3300; display: inline-block; text-align: center; line-height: 36px; font-size: 22px; font-weight: 800; color: #ffffff; border-radius: 4px;">B</div>
                </td>
                <td>
                  <div style="color: #ffffff; font-size: 17px; font-weight: 700; letter-spacing: 0.5px;">BOBCAT OF INDY</div>
                  <div style="color: #a8a29e; font-size: 11px; text-transform: uppercase; letter-spacing: 1.5px; margin-top: 1px;">LMT Notification</div>
                </td>
              </tr>
            </table>
          </td>
        </tr>

        <!-- Greeting -->
        <tr>
          <td style="padding: 28px 28px 12px;">
            <div style="font-size: 22px; font-weight: 700; color: #1c1917;">New lead needs assigning</div>
            <div style="font-size: 14px; color: #57534e; margin-top: 4px;">A lead just came into the LMT and has not been assigned to anyone yet.</div>
          </td>
        </tr>

        <!-- Lead summary card -->
        <tr>
          <td style="padding: 0 28px;">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color: #fafaf9; border: 1px solid #e7e5e4; border-radius: 6px;">
              <tr>
                <td style="padding: 18px 20px;">
                  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
                    <tr>
                      <td style="font-size: 18px; font-weight: 700; color: #1c1917;">${safeName}${safeCompany ? `<div style="font-size: 13px; font-weight: 500; color: #57534e; margin-top: 2px;">${safeCompany}</div>` : ''}</td>
                      ${score ? `<td align="right">
                        <span style="display: inline-block; background-color: ${heat.bg}; color: ${heat.text}; padding: 4px 10px; border-radius: 4px; font-size: 12px; font-weight: 700; letter-spacing: 0.5px;">${escapeHtml(score.tier)}</span>
                      </td>` : ''}
                    </tr>
                  </table>

                  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin-top: 14px;">
                    ${safeEmail ? `<tr>
                      <td width="80" style="font-size: 11px; color: #78716c; text-transform: uppercase; letter-spacing: 1px; padding: 3px 0;">Email</td>
                      <td style="font-size: 14px; color: #1c1917; padding: 3px 0;"><a href="mailto:${safeEmail}" style="color: #1c1917; text-decoration: none;">${safeEmail}</a></td>
                    </tr>` : ''}
                    ${safePhone ? `<tr>
                      <td width="80" style="font-size: 11px; color: #78716c; text-transform: uppercase; letter-spacing: 1px; padding: 3px 0;">Phone</td>
                      <td style="font-size: 14px; color: #1c1917; font-family: 'SF Mono', Menlo, monospace; padding: 3px 0;"><a href="tel:${safePhone}" style="color: #1c1917; text-decoration: none;">${safePhone}</a></td>
                    </tr>` : ''}
                    ${safeBranch ? `<tr>
                      <td width="80" style="font-size: 11px; color: #78716c; text-transform: uppercase; letter-spacing: 1px; padding: 3px 0;">Branch</td>
                      <td style="font-size: 14px; color: #1c1917; padding: 3px 0;">${safeBranch}${safeZip ? ` <span style="color: #78716c; font-family: 'SF Mono', Menlo, monospace;">· ZIP ${safeZip}</span>` : ''}</td>
                    </tr>` : ''}
                    ${safeSource ? `<tr>
                      <td width="80" style="font-size: 11px; color: #78716c; text-transform: uppercase; letter-spacing: 1px; padding: 3px 0;">Source</td>
                      <td style="font-size: 14px; color: #1c1917; padding: 3px 0;">${safeSource}</td>
                    </tr>` : ''}
                    <tr>
                      <td width="80" style="font-size: 11px; color: #78716c; text-transform: uppercase; letter-spacing: 1px; padding: 3px 0;">Status</td>
                      <td style="font-size: 14px; color: #1c1917; padding: 3px 0;">${safeStatus}</td>
                    </tr>
                    ${submittedAt ? `<tr>
                      <td width="80" style="font-size: 11px; color: #78716c; text-transform: uppercase; letter-spacing: 1px; padding: 3px 0;">Submitted</td>
                      <td style="font-size: 14px; color: #1c1917; padding: 3px 0;">${submittedAt}</td>
                    </tr>` : ''}
                  </table>

                  ${safeComment ? `<div style="margin-top: 14px; padding-top: 14px; border-top: 1px solid #e7e5e4;">
                    <div style="font-size: 11px; color: #78716c; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 6px;">Customer Comment</div>
                    <div style="font-size: 14px; color: #1c1917; line-height: 1.5; white-space: pre-wrap;">${safeComment}</div>
                  </div>` : ''}
                </td>
              </tr>
            </table>
          </td>
        </tr>

        <!-- CTA button -->
        <tr>
          <td align="center" style="padding: 24px 28px 8px;">
            <a href="${leadUrl}" style="display: inline-block; background-color: #d62b00; color: #ffffff; text-decoration: none; padding: 12px 28px; border-radius: 6px; font-size: 14px; font-weight: 700; letter-spacing: 0.3px;">Assign this lead →</a>
          </td>
        </tr>

        <!-- Footer -->
        <tr>
          <td style="padding: 20px 28px 28px; text-align: center; color: #a8a29e; font-size: 11px;">
            You received this email because you are on the new-lead notification list for the Bobcat of Indy LMT. To change recipients, sign in and visit Settings.
          </td>
        </tr>

      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

/**
 * Service-area scoring rules, read from config/app.
 *
 * Stored config REPLACES the client defaults rather than merging, so every
 * field needs a fallback here — see CLAUDE.md. The field name
 * `texasPrefixes` is deliberately stale and holds Indiana
 * prefixes; renaming it would need a Firestore migration.
 */
const FALLBACK_SERVICE_AREA = {
  primaryPrefixes:  ['46', '47'],
  adjacentPrefixes: ['60', '61', '62', '43', '44', '45', '40', '41', '42', '48', '49'],
  primaryPoints: 25,
  adjacentPoints: 12,
  otherPoints: 5
};

async function getServiceAreaRules() {
  try {
    const doc = await db.collection('config').doc('app').get();
    const sa = (doc.exists && doc.data().scoringRules && doc.data().scoringRules.serviceArea) || {};
    const list = (v, fb) => (Array.isArray(v) && v.length ? v.map(String) : fb);
    const num  = (v, fb) => (typeof v === 'number' ? v : fb);
    return {
      primaryPrefixes:  list(sa.texasPrefixes,    FALLBACK_SERVICE_AREA.primaryPrefixes),
      adjacentPrefixes: list(sa.adjacentPrefixes, FALLBACK_SERVICE_AREA.adjacentPrefixes),
      primaryPoints:    num(sa.texasPoints,       FALLBACK_SERVICE_AREA.primaryPoints),
      adjacentPoints:   num(sa.adjacentPoints,    FALLBACK_SERVICE_AREA.adjacentPoints),
      otherPoints:      num(sa.otherPoints,       FALLBACK_SERVICE_AREA.otherPoints)
    };
  } catch (err) {
    console.error('[score] Failed to read config/app.scoringRules.serviceArea:', err);
    return FALLBACK_SERVICE_AREA;
  }
}

/**
 * Simple lead-scoring helper for the email — replicates the client's basic Urgent/Warm/Cool/Cold tiering.
 * We pass through the lead's existing score data if we want to, but for now we compute a coarse tier
 * from comment length + service area to keep this function self-contained.
 *
 * For a more accurate score, store the lead's score in Firestore when it's computed client-side
 * and read it here.
 */
// The rep-set temperature (Hot / Warm / Cold), shown on alert emails when set.
// Replaced the computed heat score in Oct 2026.
function temperatureBadge(lead) {
  const t = (lead && (lead.temperature || (lead.deal && lead.deal.temperature))) || '';
  return ['Hot', 'Warm', 'Cold'].includes(t) ? { tier: t } : null;
}

async function quickScore(lead) {
  let total = 0;
  // Service area — read from config/app so the email agrees with the app.
  // Previously this hardcoded a ZIP regex, which silently disagreed with
  // Settings whenever the territory changed.
  const sa = await getServiceAreaRules();
  const zip = lead.zip ? String(lead.zip).trim().replace(/[^0-9]/g, '') : '';
  if (zip.length >= 5) {
    const prefix = zip.slice(0, 2);
    if (sa.primaryPrefixes.includes(prefix))       total += sa.primaryPoints;
    else if (sa.adjacentPrefixes.includes(prefix)) total += sa.adjacentPoints;
    else                                            total += sa.otherPoints;
  }
  // Comment quality
  if (lead.comment) {
    const len = lead.comment.length;
    if (len > 100) total += 25;
    else if (len > 30) total += 15;
    else if (len > 0) total += 5;
  }
  // Has contact
  if (lead.contactEmail) total += 10;
  if (lead.phone) total += 10;
  // Branch
  if (lead.branch) total += 10;

  const tier = total >= 70 ? 'Urgent' : total >= 50 ? 'Warm' : total >= 30 ? 'Cool' : 'Cold';
  return { total, tier };
}

/**
 * Shared helper: look up assignee, score lead, send assignment email via Resend.
 * Used by both onLeadAssignmentChange (reassignment) and onLeadCreate (new-with-assignment).
 */
async function sendAssignmentNotification({ lead, leadId, assigneeId, logTag, ccEmails = [] }) {
  // Look up the rep's profile
  let repDoc;
  try {
    repDoc = await db.collection('users').doc(assigneeId).get();
  } catch (err) {
    console.error(`[${logTag}] Failed to fetch user ${assigneeId}:`, err);
    return;
  }
  if (!repDoc.exists) {
    console.log(`[${logTag}] No user profile for ${assigneeId} — skipping email`);
    return;
  }
  const rep = repDoc.data();
  if (!rep.email) {
    console.log(`[${logTag}] User ${assigneeId} has no email — skipping`);
    return;
  }

  // Compose
  const score = temperatureBadge(lead);
  const leadUrl = `${CRM_URL.value()}?lead=${encodeURIComponent(leadId)}`;
  const html = buildAssignmentEmailHtml({ rep, lead, leadUrl, score });
  const subject = `New lead assigned: ${lead.customerName || 'Unnamed'}`;

  // Send via Resend
  try {
    const resend = new Resend(RESEND_API_KEY.value());
    const result = await resend.emails.send({
      from: EMAIL_FROM.value(),
      to: rep.email,
      // Local Backup and CC1-3 from the Lead Routing tab. Real CC, not BCC — the
      // team should be able to see who else is on it and reply-all.
      ...(ccEmails.length > 0 ? { cc: ccEmails.filter(e => e !== rep.email) } : {}),
      subject,
      html
    });
    if (result.error) {
      console.error(`[${logTag}] Resend error for ${rep.email}:`, result.error);
    } else {
      console.log(`[${logTag}] Email sent to ${rep.email}${ccEmails.length ? ` (cc ${ccEmails.length})` : ''} for lead ${leadId}`);
    }
  } catch (err) {
    console.error(`[${logTag}] Failed to send email to ${rep.email}:`, err);
  }
}

/**
 * Firestore trigger: fires whenever a lead document is updated.
 * Sends an email to the new assignee when:
 *   - assignedTo changed
 *   - new assignee is a real user (not u_1 / Unassigned)
 *   - this isn't part of a bulk reassignment (bulkReassignment flag in history)
 *   - assignee != actor (the user who made the change) — skip self-assignment
 *   - assignee has an email on their Firestore profile
 */
exports.onLeadAssignmentChange = onDocumentUpdated(
  {
    document: 'leads/{leadId}',
    secrets: [RESEND_API_KEY],
    region: 'us-south1'
  },
  async (event) => {
    const before = event.data?.before?.data();
    const after  = event.data?.after?.data();
    const leadId = event.params.leadId;
    if (!before || !after) return;

    // Did assignedTo change?
    if (before.assignedTo === after.assignedTo) {
      return;
    }

    // Is the new assignee a real user?
    if (!after.assignedTo || after.assignedTo === 'u_1') {
      console.log(`[assignment] Lead ${leadId} unassigned — skipping email`);
      return;
    }

    // Find the actor (whoever made the change) via the most recent assignment_change event
    const history = after.history || [];
    const lastAssignmentChange = [...history]
      .reverse()
      .find(h => h.type === 'assignment_change');
    const actorId = lastAssignmentChange?.actor || null;

    // Skip if this was a bulk reassignment (e.g. user deletion) — a separate summary email is sent
    if (lastAssignmentChange?.bulkReassignment) {
      console.log(`[assignment] Lead ${leadId} was bulk-reassigned — skipping per-lead email (summary sent separately)`);
      return;
    }

    // Skip self-assignment
    if (actorId && actorId === after.assignedTo) {
      console.log(`[assignment] Lead ${leadId} self-assigned by ${actorId} — skipping email`);
      return;
    }

    await sendAssignmentNotification({
      lead: after,
      leadId,
      assigneeId: after.assignedTo,
      logTag: 'assignment'
    });
  }
);

/**
 * Firestore trigger: fires when a new lead is created.
 * Sends an assignment email when the lead is created with a real user already assigned
 * (e.g. admin manually adds a lead and picks an assignee on the form).
 *
 * Skipped when:
 *   - assignedTo is empty or 'u_1' (Unassigned)
 *   - the lead came in via the intake endpoint (Zapier) — those auto-assign to u_1 anyway
 *   - this lead is part of a bulk import (bulkImport flag in history)
 *   - the creator assigned the lead to themselves
 */
/**
 * "A new lead is in the tool and needs assigning" — distinct from the assignment
 * email, which goes to one rep after somebody has been chosen. This one goes to a
 * configured list the moment an UNASSIGNED lead lands, which is every lead that
 * arrives via the Zapier intake webhook.
 */
async function sendNewLeadAlert({ lead, leadId, logTag }) {
  if (!(await newLeadAlertsEnabled())) {
    console.log(`[${logTag}] New-lead alerts disabled in Settings — skipping`);
    return;
  }
  const recipients = await getNotificationRecipients('newLeadEmails');
  if (recipients.length === 0) {
    console.log(`[${logTag}] No new-lead recipients configured — skipping`);
    return;
  }

  const score = temperatureBadge(lead);
  const leadUrl = `${CRM_URL.value()}?lead=${encodeURIComponent(leadId)}`;
  const html = buildNewLeadEmailHtml({ lead, leadUrl, score });
  const subject = `New lead to assign: ${lead.customerName || 'Unnamed'}`;

  try {
    const resend = new Resend(RESEND_API_KEY.value());
    const result = await resend.emails.send({
      from: EMAIL_FROM.value(),
      to: recipients,
      subject,
      html
    });
    if (result.error) {
      console.error(`[${logTag}] Resend error for new-lead alert:`, result.error);
    } else {
      console.log(`[${logTag}] New-lead alert sent to ${recipients.length} recipient(s) for lead ${leadId}`);
    }
  } catch (err) {
    console.error(`[${logTag}] Failed to send new-lead alert:`, err);
  }
}

exports.onLeadCreate = onDocumentCreated(
  {
    document: 'leads/{leadId}',
    secrets: [RESEND_API_KEY],
    region: 'us-south1'
  },
  async (event) => {
    const lead = event.data?.data();
    const leadId = event.params.leadId;
    if (!lead) return;

    const history = lead.history || [];
    const createdEvent = history.find(h => h.type === 'created');

    // Unassigned lead — nobody to send an assignment email to. This is where the
    // "needs assigning" alert goes instead. Bulk imports are excluded; the client
    // sends a single summary email for those (see sendImportSummaryEmail).
    if (!lead.assignedTo || lead.assignedTo === 'u_1') {
      if (createdEvent?.viaImport) {
        console.log(`[create] Lead ${leadId} unassigned via bulk import — summary email covers it`);
        return;
      }
      console.log(`[create] Lead ${leadId} created unassigned — sending new-lead alert`);
      await sendNewLeadAlert({ lead, leadId, logTag: 'create' });
      return;
    }

    // NOTE: intake leads are no longer skipped here. Before Lead Routing they
    // always arrived as u_1 and were caught by the unassigned branch above; now
    // intake can assign an owner, and that owner needs telling.

    // Skip if this is part of a bulk CSV import — prevents email floods on imports
    if (createdEvent?.viaImport) {
      console.log(`[create] Lead ${leadId} created via bulk import — skipping email`);
      return;
    }

    // Skip self-assignment at creation time — someone who just keyed in a lead and
    // put their own name on it does not need an email about it. Routing-assigned
    // leads have no actor, so this never suppresses them.
    const actorId = createdEvent?.actor || null;
    if (actorId && actorId === lead.assignedTo) {
      console.log(`[create] Lead ${leadId} self-assigned at creation by ${actorId} — skipping email`);
      return;
    }

    // Pull the Local Backup and CCs for this location+department so the wider team
    // is copied, not just the assignee. Routing failing here must not stop the
    // assignee being told, so an empty cc list is a fine outcome.
    let ccEmails = [];
    try {
      const routing = await resolveLeadRouting({
        branch: lead.branch,
        department: lead.department,
        zip: lead.zip
      });
      if (routing.matched) ccEmails = routing.ccEmails;
    } catch (err) {
      console.error(`[create] Could not resolve routing CCs for ${leadId}:`, err);
    }

    await sendAssignmentNotification({
      lead,
      leadId,
      assigneeId: lead.assignedTo,
      logTag: 'create',
      ccEmails
    });
  }
);

/* ===================== ACCESS REQUEST NOTIFICATIONS ===================== */

// Hardcoded fallback if Firestore config has no notification recipients set.
// Admins can override this through the Settings → Notifications panel.
const DEFAULT_ACCESS_REQUEST_EMAILS = ['webadmin@berrycompaniesinc.com'];

/**
 * Build the HTML body for the access request notification email.
 */
function buildAccessRequestEmailHtml({ request, crmUrl }) {
  const safeName    = escapeHtml(request.name || 'Unknown');
  const safeEmail   = escapeHtml(request.email || '');
  const safeReason  = escapeHtml(request.reason || '');
  const requestedAt = escapeHtml(fmtDateTime(request.requestedAt));
  const reviewUrl   = `${crmUrl}?view=users`;

  return `<!DOCTYPE html>
<html>
<body style="margin: 0; padding: 0; background-color: #f5f5f4; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color: #f5f5f4; padding: 24px 0;">
    <tr><td align="center">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="600" style="max-width: 600px; background-color: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 1px 3px rgba(0,0,0,0.08);">

        <!-- Header -->
        <tr>
          <td style="background-color: #1c1917; padding: 20px 28px;">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td style="padding-right: 12px;">
                  <div style="width: 36px; height: 36px; background-color: #ff3300; display: inline-block; text-align: center; line-height: 36px; font-size: 22px; font-weight: 800; color: #ffffff; border-radius: 4px;">B</div>
                </td>
                <td>
                  <div style="color: #ffffff; font-size: 17px; font-weight: 700; letter-spacing: 0.5px;">BOBCAT OF INDY</div>
                  <div style="color: #a8a29e; font-size: 11px; text-transform: uppercase; letter-spacing: 1.5px; margin-top: 1px;">LMT Access Request</div>
                </td>
              </tr>
            </table>
          </td>
        </tr>

        <!-- Headline -->
        <tr>
          <td style="padding: 28px 28px 12px;">
            <div style="font-size: 22px; font-weight: 700; color: #1c1917;">New access request</div>
            <div style="font-size: 14px; color: #57534e; margin-top: 4px;">${safeName} has requested access to the LMT. Review and approve or deny below.</div>
          </td>
        </tr>

        <!-- Request summary card -->
        <tr>
          <td style="padding: 0 28px;">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color: #fafaf9; border: 1px solid #e7e5e4; border-radius: 6px;">
              <tr>
                <td style="padding: 18px 20px;">
                  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
                    <tr>
                      <td width="90" style="font-size: 11px; color: #78716c; text-transform: uppercase; letter-spacing: 1px; padding: 3px 0;">Name</td>
                      <td style="font-size: 15px; color: #1c1917; font-weight: 600; padding: 3px 0;">${safeName}</td>
                    </tr>
                    <tr>
                      <td width="90" style="font-size: 11px; color: #78716c; text-transform: uppercase; letter-spacing: 1px; padding: 3px 0;">Email</td>
                      <td style="font-size: 14px; color: #1c1917; padding: 3px 0;"><a href="mailto:${safeEmail}" style="color: #1c1917; text-decoration: none;">${safeEmail}</a></td>
                    </tr>
                    ${requestedAt ? `<tr>
                      <td width="90" style="font-size: 11px; color: #78716c; text-transform: uppercase; letter-spacing: 1px; padding: 3px 0;">Requested</td>
                      <td style="font-size: 14px; color: #1c1917; padding: 3px 0;">${requestedAt}</td>
                    </tr>` : ''}
                  </table>

                  ${safeReason ? `<div style="margin-top: 14px; padding-top: 14px; border-top: 1px solid #e7e5e4;">
                    <div style="font-size: 11px; color: #78716c; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 6px;">Reason given</div>
                    <div style="font-size: 14px; color: #1c1917; line-height: 1.5; white-space: pre-wrap;">${safeReason}</div>
                  </div>` : ''}
                </td>
              </tr>
            </table>
          </td>
        </tr>

        <!-- CTA button -->
        <tr>
          <td align="center" style="padding: 24px 28px 8px;">
            <a href="${reviewUrl}" style="display: inline-block; background-color: #d62b00; color: #ffffff; text-decoration: none; padding: 12px 28px; border-radius: 6px; font-size: 14px; font-weight: 700; letter-spacing: 0.3px;">Review Request in LMT →</a>
          </td>
        </tr>

        <!-- Footer -->
        <tr>
          <td style="padding: 20px 28px 28px; text-align: center; color: #a8a29e; font-size: 11px;">
            You're receiving this because you're configured to receive access request notifications. To change recipients, sign in to the LMT and visit Settings → Notifications.
          </td>
        </tr>

      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

/**
 * Firestore trigger: fires when a new accessRequest document is created.
 * Reads the recipient list from config/app.notifications.accessRequestEmails
 * (falls back to DEFAULT_ACCESS_REQUEST_EMAILS) and sends the notification.
 */
exports.onAccessRequestCreate = onDocumentCreated(
  {
    document: 'accessRequests/{requestId}',
    secrets: [RESEND_API_KEY],
    region: 'us-south1'
  },
  async (event) => {
    const request = event.data?.data();
    const requestId = event.params.requestId;
    if (!request) return;

    // Look up recipients from config
    let recipients = DEFAULT_ACCESS_REQUEST_EMAILS;
    try {
      const configDoc = await db.collection('config').doc('app').get();
      const cfg = configDoc.exists ? configDoc.data() : {};
      const configured = cfg?.notifications?.accessRequestEmails;
      if (Array.isArray(configured) && configured.length > 0) {
        recipients = configured.filter(e => typeof e === 'string' && e.includes('@'));
      }
    } catch (err) {
      console.warn(`[access-request] Could not read config — using defaults:`, err);
    }

    if (recipients.length === 0) {
      console.log(`[access-request] No recipients configured — skipping notification for ${requestId}`);
      return;
    }

    const html = buildAccessRequestEmailHtml({ request, crmUrl: CRM_URL.value() });
    const subject = `New LMT access request from ${request.name || request.email || 'unknown'}`;

    try {
      const resend = new Resend(RESEND_API_KEY.value());
      const result = await resend.emails.send({
        from: EMAIL_FROM.value(),
        to: recipients,
        subject,
        html
      });
      if (result.error) {
        console.error(`[access-request] Resend error:`, result.error);
      } else {
        console.log(`[access-request] Notification sent to ${recipients.join(', ')} for request ${requestId}`);
      }
    } catch (err) {
      console.error(`[access-request] Failed to send notification:`, err);
    }
  }
);

/* ===================== WELCOME EMAIL ===================== */

/**
 * Build the HTML body for the welcome email to a newly-created user.
 */
function buildWelcomeEmailHtml({ name, email, password, crmUrl }) {
  const safeName     = escapeHtml(name || 'there');
  const safeEmail    = escapeHtml(email);
  const safePassword = escapeHtml(password);

  return `<!DOCTYPE html>
<html>
<body style="margin: 0; padding: 0; background-color: #f5f5f4; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color: #f5f5f4; padding: 24px 0;">
    <tr><td align="center">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="600" style="max-width: 600px; background-color: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 1px 3px rgba(0,0,0,0.08);">

        <!-- Header -->
        <tr>
          <td style="background-color: #1c1917; padding: 20px 28px;">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td style="padding-right: 12px;">
                  <div style="width: 36px; height: 36px; background-color: #ff3300; display: inline-block; text-align: center; line-height: 36px; font-size: 22px; font-weight: 800; color: #ffffff; border-radius: 4px;">B</div>
                </td>
                <td>
                  <div style="color: #ffffff; font-size: 17px; font-weight: 700; letter-spacing: 0.5px;">BOBCAT OF INDY</div>
                  <div style="color: #a8a29e; font-size: 11px; text-transform: uppercase; letter-spacing: 1.5px; margin-top: 1px;">LMT · Welcome</div>
                </td>
              </tr>
            </table>
          </td>
        </tr>

        <!-- Headline -->
        <tr>
          <td style="padding: 28px 28px 12px;">
            <div style="font-size: 22px; font-weight: 700; color: #1c1917;">Welcome, ${safeName}</div>
            <div style="font-size: 14px; color: #57534e; margin-top: 4px; line-height: 1.5;">An administrator has created a Bobcat of Indy LMT account for you. Use the credentials below to sign in.</div>
          </td>
        </tr>

        <!-- Credentials card -->
        <tr>
          <td style="padding: 0 28px;">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color: #fafaf9; border: 1px solid #e7e5e4; border-radius: 6px;">
              <tr>
                <td style="padding: 18px 20px;">
                  <div style="font-size: 11px; color: #78716c; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 4px;">Sign-in email</div>
                  <div style="font-size: 15px; color: #1c1917; font-weight: 600; font-family: 'SF Mono', Menlo, Consolas, monospace; padding: 6px 10px; background-color: #ffffff; border: 1px solid #e7e5e4; border-radius: 4px; margin-bottom: 14px;">${safeEmail}</div>

                  <div style="font-size: 11px; color: #78716c; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 4px;">Temporary password</div>
                  <div style="font-size: 15px; color: #1c1917; font-weight: 600; font-family: 'SF Mono', Menlo, Consolas, monospace; padding: 6px 10px; background-color: #ffffff; border: 1px solid #e7e5e4; border-radius: 4px; word-break: break-all;">${safePassword}</div>
                </td>
              </tr>
            </table>
          </td>
        </tr>

        <!-- Security note -->
        <tr>
          <td style="padding: 16px 28px 0;">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color: #fef3c7; border: 1px solid #fde68a; border-radius: 6px;">
              <tr>
                <td style="padding: 12px 14px;">
                  <div style="font-size: 12px; color: #92400e; line-height: 1.5;">
                    <strong>Security tip:</strong> After your first sign-in, click the menu in the top-right and use "Forgot password?" on the sign-in screen to set a password only you know.
                  </div>
                </td>
              </tr>
            </table>
          </td>
        </tr>

        <!-- CTA button -->
        <tr>
          <td align="center" style="padding: 24px 28px 8px;">
            <a href="${crmUrl}" style="display: inline-block; background-color: #d62b00; color: #ffffff; text-decoration: none; padding: 12px 28px; border-radius: 6px; font-size: 14px; font-weight: 700; letter-spacing: 0.3px;">Sign in to the LMT →</a>
          </td>
        </tr>

        <!-- Footer -->
        <tr>
          <td style="padding: 20px 28px 28px; text-align: center; color: #a8a29e; font-size: 11px;">
            You received this email because an administrator created an account for you in the Bobcat of Indy LMT. If this looks like a mistake, contact your administrator.
          </td>
        </tr>

      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

/**
 * HTTPS Callable: sends a welcome email with login credentials to a new user.
 * Verifies the caller is signed in and is an admin before sending.
 *
 * Called from the client immediately after createUserOnSecondaryApp + saveUserDoc.
 */
/**
 * One email per CSV import instead of one per lead. Called by the client after a
 * successful import — the client is what knows the batch boundary; a Firestore
 * trigger only ever sees individual documents.
 *
 * Any signed-in user may call this: importing is already gated by the Import tab
 * being admin-only, and the payload is just a count plus a branch tally. There is
 * no way to address the mail elsewhere — recipients come from config, never from
 * the caller.
 */
exports.sendImportSummaryEmail = onCall(
  {
    secrets: [RESEND_API_KEY],
    region: 'us-south1'
  },
  async (request) => {
    if (!request.auth?.uid) {
      throw new HttpsError('unauthenticated', 'You must be signed in.');
    }

    const { imported, unassigned, branches } = request.data || {};
    const total = Number(imported);
    if (!Number.isFinite(total) || total <= 0) {
      throw new HttpsError('invalid-argument', 'imported must be a positive number.');
    }
    const unassignedCount = Number.isFinite(Number(unassigned)) ? Number(unassigned) : total;

    if (!(await newLeadAlertsEnabled())) {
      return { sent: false, reason: 'disabled' };
    }
    const recipients = await getNotificationRecipients('newLeadEmails');
    if (recipients.length === 0) {
      return { sent: false, reason: 'no-recipients' };
    }

    // Who ran the import, for the body text
    let importerName = 'Someone';
    try {
      const callerDoc = await db.collection('users').doc(request.auth.uid).get();
      if (callerDoc.exists) importerName = callerDoc.data().name || importerName;
    } catch { /* name is cosmetic — proceed without it */ }

    // Branch tally, sanitised. Cap the rows so a malformed payload cannot
    // generate an unbounded email.
    const rows = (branches && typeof branches === 'object' ? Object.entries(branches) : [])
      .filter(([, n]) => Number.isFinite(Number(n)) && Number(n) > 0)
      .sort((a, b) => Number(b[1]) - Number(a[1]))
      .slice(0, 25)
      .map(([name, n]) => `<tr>
        <td style="padding: 4px 0; font-size: 14px; color: #1c1917;">${escapeHtml(String(name) || '— No branch —')}</td>
        <td style="padding: 4px 0; font-size: 14px; color: #1c1917; text-align: right; font-weight: 600;">${escapeHtml(String(Number(n)))}</td>
      </tr>`).join('');

    const html = buildImportSummaryEmailHtml({
      total,
      unassignedCount,
      importerName: escapeHtml(importerName),
      rowsHtml: rows,
      crmUrl: CRM_URL.value()
    });

    try {
      const resend = new Resend(RESEND_API_KEY.value());
      const result = await resend.emails.send({
        from: EMAIL_FROM.value(),
        to: recipients,
        subject: `${total} lead${total === 1 ? '' : 's'} imported into the LMT`,
        html
      });
      if (result.error) {
        console.error('[import-summary] Resend error:', result.error);
        return { sent: false, reason: 'send-failed' };
      }
      console.log(`[import-summary] Sent to ${recipients.length} recipient(s) for ${total} leads`);
      return { sent: true, recipients: recipients.length };
    } catch (err) {
      console.error('[import-summary] Failed to send:', err);
      return { sent: false, reason: 'send-failed' };
    }
  }
);

/* ===================== SALES REQUEST EMAIL ===================== */

// Copy of SALES_REQUEST_FIELDS in src/lib/pipeline.js (no shared build between
// the client and functions). Keep the keys and labels in step with it; a field
// missing here simply doesn't appear in the email.
const SALES_REQUEST_FIELDS = [
  { key: 'model', label: 'Model Number of Unit/Attachment' },
  { key: 'estimatedValue', label: 'Estimated Value of Sale' },
  { key: 'customerName', label: 'Customer Name' },
  { key: 'payment', label: 'Payment/Financing' },
  { key: 'loanLender', label: 'Loan/Lease' },
  { key: 'lease', label: 'Lease' },
  { key: 'otherFinancing', label: 'Other Financing Options' },
  { key: 'rebate', label: 'Rebate' },
  { key: 'rebateType', label: 'Type of Rebate' },
  { key: 'rebateAmount', label: 'Dollar Amount for Rebate' },
  { key: 'specialization', label: 'Specialization' },
  { key: 'competitiveModel', label: 'Competitive Model' },
  { key: 'drSubmission', label: 'DR Submission' },
  { key: 'spiff', label: 'Spiff?' },
  { key: 'spiffAmount', label: 'Amount for Spiff' },
  { key: 'trade', label: 'Trade?' },
  { key: 'tradeOptions', label: 'Options' },
  { key: 'tradeHours', label: 'Hours' },
  { key: 'tradeSerial', label: 'S/N' },
  { key: 'tradeBucket', label: 'Bucket' },
  { key: 'tradeBucketDesc', label: 'Bucket Description' },
  { key: 'overAllowance', label: 'Over allowance Amount' },
  { key: 'tradeEinNotes', label: 'Trade EIN - Notes' },
  { key: 'payoffNeeded', label: 'Payoff Needed for Customer Trade-In' },
  { key: 'payoffInstitution', label: 'Financial Institution for Payoff' },
  { key: 'payoffAmount', label: 'Amount Needed for Payoff' },
  { key: 'expectedMargin', label: 'Expected Profit Margin' },
  { key: 'notes', label: 'Notes' }
];

/**
 * Emails a submitted sales request to the order desk and the rep.
 *
 * Called by the client right after it saves the request on the lead and moves
 * the lead into Sales Request. Only the lead id comes from the browser — the
 * lead, the request and the recipients are all read here, so a caller cannot
 * put words in the email or address it anywhere else.
 *
 * Allowed for admins and for the lead's own reps (primary or secondary).
 *
 *   to:       config/app.notifications.salesRequestEmails  (the order desk)
 *   cc:       the assigned rep
 *   reply-to: the assigned rep, so the desk's questions go to whoever sold it
 *
 * With no desk recipients configured it still sends to the rep, and says so in
 * the result (deskRecipients: 0) so the app can warn.
 */
exports.sendSalesRequestEmail = onCall(
  {
    secrets: [RESEND_API_KEY],
    region: 'us-south1'
  },
  async (request) => {
    const callerId = request.auth?.uid;
    if (!callerId) {
      throw new HttpsError('unauthenticated', 'You must be signed in.');
    }
    const leadId = String((request.data || {}).leadId || '');
    if (!leadId || leadId.length > 200 || leadId.includes('/')) {
      throw new HttpsError('invalid-argument', 'leadId is required.');
    }

    const leadSnap = await db.collection('leads').doc(leadId).get();
    if (!leadSnap.exists) {
      throw new HttpsError('not-found', 'Lead not found.');
    }
    const lead = leadSnap.data();
    const sr = lead.salesRequest;
    if (!sr || typeof sr !== 'object') {
      throw new HttpsError('failed-precondition', 'This lead has no sales request.');
    }

    const callerDoc = await db.collection('users').doc(callerId).get();
    const caller = callerDoc.exists ? callerDoc.data() : null;
    const isAdmin = caller?.role === 'admin';
    const ownsLead = lead.assignedTo === callerId || lead.secondaryAssignedTo === callerId;
    if (!isAdmin && !ownsLead) {
      throw new HttpsError('permission-denied', 'Only the assigned rep or an admin can send this sales request.');
    }

    // The rep is the lead's owner, not necessarily whoever pressed the button.
    let rep = null;
    if (lead.assignedTo && lead.assignedTo !== 'u_1') {
      try {
        const repDoc = await db.collection('users').doc(lead.assignedTo).get();
        if (repDoc.exists) rep = repDoc.data();
      } catch { /* fall through with no rep */ }
    }
    const repEmail = rep?.email && rep.email.includes('@') ? rep.email.trim() : '';

    const desk = await getNotificationRecipients('salesRequestEmails');
    const repInDesk = repEmail && desk.some(e => normalizeEmail(e) === normalizeEmail(repEmail));
    const to = desk.length ? desk : (repEmail ? [repEmail] : []);
    if (to.length === 0) {
      console.log('[sales-request] No recipients (no desk list, no rep email) — skipping');
      return { sent: false, reason: 'no-recipients', deskRecipients: 0 };
    }

    const leadUrl = `${CRM_URL.value()}?lead=${encodeURIComponent(leadId)}`;
    const html = buildSalesRequestEmailHtml({ lead, sr, rep, leadUrl });
    const who = lead.customerName || lead.companyName || 'Unnamed lead';
    const what = sr.model ? ` — ${String(sr.model).slice(0, 80)}` : '';

    try {
      const resend = new Resend(RESEND_API_KEY.value());
      const message = {
        from: EMAIL_FROM.value(),
        to,
        subject: `Sales Submittal: ${who}${what}`,
        html
      };
      if (desk.length && repEmail && !repInDesk) message.cc = [repEmail];
      if (repEmail) message.reply_to = repEmail;
      const result = await resend.emails.send(message);
      if (result.error) {
        console.error('[sales-request] Resend error:', result.error);
        return { sent: false, reason: 'send-failed', deskRecipients: desk.length };
      }
      console.log(`[sales-request] Sent for lead ${leadId} to ${to.length} recipient(s)${message.cc ? ' + rep cc' : ''}`);
      return { sent: true, deskRecipients: desk.length };
    } catch (err) {
      console.error('[sales-request] Failed to send:', err);
      return { sent: false, reason: 'send-failed', deskRecipients: desk.length };
    }
  }
);

function buildSalesRequestEmailHtml({ lead, sr, rep, leadUrl }) {
  const row = (label, value) => {
    const v = value === undefined || value === null ? '' : String(value).trim();
    if (!v) return '';
    return `<tr>
      <td width="150" style="width: 150px; padding: 5px 12px 5px 0; font-size: 13px; color: #78716c; vertical-align: top; white-space: nowrap;">${escapeHtml(label)}</td>
      <td style="padding: 5px 0; font-size: 14px; color: #1c1917; font-weight: 600;">${escapeHtml(v.slice(0, 500))}</td>
    </tr>`;
  };
  const block = (title, rowsHtml) => rowsHtml ? `<tr>
    <td style="padding: 0 28px 16px;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color: #fafaf9; border: 1px solid #e7e5e4; border-radius: 6px;">
        <tr><td style="padding: 16px 20px;">
          <div style="font-size: 11px; text-transform: uppercase; letter-spacing: 1.2px; color: #78716c; font-weight: 700; padding-bottom: 6px;">${title}</div>
          <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">${rowsHtml}</table>
        </td></tr>
      </table>
    </td>
  </tr>` : '';

  // Store is the lead's branch; everything else is the rep's submittal, in form
  // order. Unanswered and hidden questions are blank and drop out of row().
  const requestRows = row('Store', lead.branch) + SALES_REQUEST_FIELDS
    .filter(f => f.key !== 'notes')
    .map(f => row(f.label, sr[f.key]))
    .join('') + row('Paperwork', attachmentSummary((lead.attachments || []).filter(a => a && a.category === 'submittal')));
  const customerRows = [
    row('Contact', lead.customerName),
    row('Company', lead.companyName),
    row('Phone', lead.phone),
    row('Email', lead.contactEmail),
    row('ZIP', lead.zip),
    row('Branch', lead.branch),
    row('Department', lead.department)
  ].join('');
  const repRows = [
    row('Rep', rep?.name),
    row('Rep email', rep?.email),
    row('Submitted', fmtDateTime(sr.submittedAt))
  ].join('');
  const notes = sr.notes ? `<tr>
    <td style="padding: 0 28px 16px;">
      <div style="font-size: 11px; text-transform: uppercase; letter-spacing: 1.2px; color: #78716c; font-weight: 700; padding-bottom: 6px;">Notes</div>
      <div style="font-size: 14px; color: #1c1917; line-height: 1.5; white-space: pre-wrap; background-color: #fafaf9; border: 1px solid #e7e5e4; border-radius: 6px; padding: 12px 16px;">${escapeHtml(String(sr.notes).slice(0, 4000))}</div>
    </td>
  </tr>` : '';

  const who = escapeHtml(sr.customerName || lead.companyName || lead.customerName || 'Unnamed lead');

  return `<!DOCTYPE html>
<html>
<body style="margin: 0; padding: 0; background-color: #f5f5f4; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color: #f5f5f4; padding: 24px 0;">
    <tr><td align="center">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="600" style="max-width: 600px; background-color: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 1px 3px rgba(0,0,0,0.08);">

        <!-- Header -->
        <tr>
          <td style="background-color: #1c1917; padding: 20px 28px;">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td style="padding-right: 12px;">
                  <div style="width: 36px; height: 36px; background-color: #ff3300; display: inline-block; text-align: center; line-height: 36px; font-size: 22px; font-weight: 800; color: #ffffff; border-radius: 4px;">B</div>
                </td>
                <td>
                  <div style="color: #ffffff; font-size: 17px; font-weight: 700; letter-spacing: 0.5px;">BOBCAT OF INDY</div>
                  <div style="color: #a8a29e; font-size: 11px; text-transform: uppercase; letter-spacing: 1.5px; margin-top: 1px;">Sales Submittal</div>
                </td>
              </tr>
            </table>
          </td>
        </tr>

        <!-- Headline -->
        <tr>
          <td style="padding: 28px 28px 16px;">
            <div style="font-size: 22px; font-weight: 700; color: #1c1917;">Sales Submittal: ${who}</div>
            <div style="font-size: 14px; color: #57534e; margin-top: 4px;">${escapeHtml(rep?.name || 'A rep')} completed this sale and submitted it to the back office. Reply to this email to reach the rep.</div>
          </td>
        </tr>

        ${block('Submittal', requestRows)}
        ${notes}
        ${block('Customer', customerRows)}
        ${block('Submitted by', repRows)}

        <!-- CTA -->
        <tr>
          <td style="padding: 8px 28px 28px; text-align: center;">
            <a href="${leadUrl}" style="display: inline-block; background-color: #d62b00; color: #ffffff; text-decoration: none; padding: 12px 28px; border-radius: 6px; font-size: 14px; font-weight: 700; letter-spacing: 0.3px;">View Lead &rarr;</a>
          </td>
        </tr>

        <!-- Footer -->
        <tr>
          <td style="padding: 0 28px 28px; text-align: center; color: #a8a29e; font-size: 11px;">
            You received this email because you are on the Sales Submittal list for the Bobcat of Indy LMT, or you are the rep on this lead. To change recipients, sign in and visit Settings.
          </td>
        </tr>

      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

/* ===================== INDY RECORD EMAILS ===================== */

// Copies of the field lists in src/lib/pipeline.js (keys and labels only — no
// shared build between client and functions). A test fails if they drift.
const RECORD_FIELDS = {
  requests: [
    { key: 'requestDate', label: 'Request Date' },
    { key: 'salesPerson', label: 'Sales Person' },
    { key: 'requestTypes', label: 'Request Type' },
    { key: 'fromLocation', label: 'From Location' },
    { key: 'toLocation', label: 'To Location' },
    { key: 'customerName', label: 'Customer Name' },
    { key: 'customerAddress', label: 'Customer Address' },
    { key: 'dateNeeded', label: 'Date Needed By' },
    { key: 'equipmentRequest', label: 'Equipment Request' },
    { key: 'serviceRequest', label: 'Service Request' },
    { key: 'partsRequest', label: 'Parts Request' },
    { key: 'comments', label: 'Additional Comments' }
  ],
  tradeIns: [
    { key: 'make', label: 'Make' },
    { key: 'model', label: 'Model' },
    { key: 'year', label: 'Year' },
    { key: 'serial', label: 'Serial Number' },
    { key: 'hours', label: 'Hour Meter' },
    { key: 'machineOptions', label: 'Machine Options' },
    { key: 'miscOptions', label: 'Miscellaneous Options (Please explain)' },
    { key: 'attachmentsIncluded', label: 'Attachments Included?' },
    { key: 'attachmentsDetail', label: 'Attachments (Please explain)' },
    { key: 'paint', label: 'Paint Condition' },
    { key: 'decal', label: 'Decal Condition' },
    { key: 'pinBushing', label: 'Pin/Bushing Condition' },
    { key: 'bobtach', label: 'Bobtach/X-Change Condition' },
    { key: 'interior', label: 'Interior Condition' },
    { key: 'tiresTracks', label: 'Rubber Tires/Tracks Condition' },
    { key: 'sprocket', label: 'Sprocket Condition' },
    { key: 'idler', label: 'Idler Condition' },
    { key: 'attachment', label: 'Attachment Condition' },
    { key: 'operationalNotes', label: 'Operational Notes' },
    { key: 'finalComments', label: 'Final Comments' }
  ],
  finance: [
    { key: 'customerName', label: 'Customer Name' },
    { key: 'preludeNumber', label: 'Prelude Customer #' },
    { key: 'salesRepNumber', label: 'SalesRep #' },
    { key: 'assetToFinance', label: 'Asset To Finance' },
    { key: 'unitStatus', label: 'Unit Status' },
    { key: 'orderNumber', label: 'Order #' },
    { key: 'amount', label: 'Amount' },
    { key: 'dealType', label: 'Deal Type' },
    { key: 'creditApp', label: 'Credit App?' },
    { key: 'rebates', label: 'Rebates' },
    { key: 'salesRepComments', label: 'Sales Rep Comments' }
  ]
};

// Who each kind of record goes to (config/app.notifications.<key>) and how the
// email reads. The rep (sales person) is always cc'd and set as reply-to.
const RECORD_KINDS = {
  requests: { list: 'salesRequestEmails', title: 'Sales Request', settings: 'Sales Submittals' },
  tradeIns: { list: 'tradeInEmails',      title: 'Trade-In Evaluation', settings: 'Trade-In Evaluations' },
  finance:  { list: 'financeEmails',      title: 'Finance Deal', settings: 'Finance' }
};

/**
 * Emails a new request / trade-in evaluation / finance deal to whoever handles
 * it. Only { kind, id } come from the browser — the record, its lead and the
 * recipients are read here, so a caller cannot put words in the email or
 * address it elsewhere. Allowed for admins, the record's sales person, and
 * whoever entered it.
 */
exports.sendRecordEmail = onCall(
  {
    secrets: [RESEND_API_KEY],
    region: 'us-south1'
  },
  async (request) => {
    const callerId = request.auth?.uid;
    if (!callerId) throw new HttpsError('unauthenticated', 'You must be signed in.');
    const kind = String((request.data || {}).kind || '');
    const id = String((request.data || {}).id || '');
    const spec = RECORD_KINDS[kind];
    if (!spec) throw new HttpsError('invalid-argument', 'Unknown record kind.');
    if (!id || id.length > 200 || id.includes('/')) throw new HttpsError('invalid-argument', 'id is required.');

    const snap = await db.collection(kind).doc(id).get();
    if (!snap.exists) throw new HttpsError('not-found', 'Record not found.');
    const rec = snap.data();

    const callerDoc = await db.collection('users').doc(callerId).get();
    const isAdmin = callerDoc.exists && callerDoc.data().role === 'admin';
    if (!isAdmin && rec.salesPerson !== callerId && rec.createdBy !== callerId) {
      throw new HttpsError('permission-denied', 'Only the sales person, whoever entered it, or an admin can send this.');
    }

    let rep = null;
    if (rec.salesPerson) {
      try {
        const repDoc = await db.collection('users').doc(rec.salesPerson).get();
        if (repDoc.exists) rep = repDoc.data();
      } catch { /* proceed without */ }
    }
    let lead = null;
    if (rec.leadId) {
      try {
        const leadDoc = await db.collection('leads').doc(rec.leadId).get();
        if (leadDoc.exists) lead = leadDoc.data();
      } catch { /* proceed without */ }
    }

    const repEmail = rep?.email && rep.email.includes('@') ? rep.email.trim() : '';
    const desk = await getNotificationRecipients(spec.list);
    const repInDesk = repEmail && desk.some(e => normalizeEmail(e) === normalizeEmail(repEmail));
    const to = desk.length ? desk : (repEmail ? [repEmail] : []);
    if (to.length === 0) {
      console.log(`[${kind}] No recipients — skipping`);
      return { sent: false, reason: 'no-recipients', deskRecipients: 0 };
    }

    const summary = recordSummary(kind, rec, lead);
    const leadUrl = rec.leadId ? `${CRM_URL.value()}?lead=${encodeURIComponent(rec.leadId)}` : CRM_URL.value();
    const html = buildRecordEmailHtml({ kind, spec, rec, lead, rep, leadUrl, summary });

    try {
      const resend = new Resend(RESEND_API_KEY.value());
      const message = { from: EMAIL_FROM.value(), to, subject: `${spec.title}: ${summary}`.slice(0, 180), html };
      if (desk.length && repEmail && !repInDesk) message.cc = [repEmail];
      if (repEmail) message.reply_to = repEmail;
      const result = await resend.emails.send(message);
      if (result.error) {
        console.error(`[${kind}] Resend error:`, result.error);
        return { sent: false, reason: 'send-failed', deskRecipients: desk.length };
      }
      console.log(`[${kind}] Sent ${id} to ${to.length} recipient(s)${message.cc ? ' + rep cc' : ''}`);
      return { sent: true, deskRecipients: desk.length };
    } catch (err) {
      console.error(`[${kind}] Failed to send:`, err);
      return { sent: false, reason: 'send-failed', deskRecipients: desk.length };
    }
  }
);

/* ===================== TELEMATICS EMAIL INTAKE ===================== */
// Bobcat sends two kinds of email, and each becomes a case (Nov 19, Erin):
//   "Critical Fault Code - …"  → kind 'fault'   → Telematics → Fault Codes
//   "<n> Hr Service Due - …"   → kind 'service' → Telematics → Service Due
// They reach saveBobcatAlert two ways:
//   1. Forwarded from Erin's inbox to the LMT's Resend receiving address
//      (telematicsWipInbound below sorts them from the WIP report) — the
//      way they arrive now.
//   2. The original Zap (Outlook "New Email" → Webhooks POST) to
//      telematicsIntake, kept working for either kind:
//   POST  Authorization: Bearer <TELEMATICS_INTAKE_SECRET>
//   { subject, html, text?, messageId?, receivedAt? }
// The email is read by functions/telematicsIntakeRules.js (pure, tested).
//   - A repeat on a machine with an open case attaches to it (alertCount,
//     alerts[], an 'alert' history entry) instead of making a second case.
//   - A new case's code is classified by the Code List: unknown / unreviewed
//     = critical (New); Non-critical / Ignore file straight into the Archive.
//   - Every code seen is counted on the Code List; a code the list has never
//     seen is added there, critical and not reviewed, for Tanner to review.
//   - The same email twice (a Zapier retry) is ignored (messageId).
// Answers 200 { ok, action: created | attached | duplicate | skipped },
// 422 when a fault email can't be read — logged as an error, so a change in
// Bobcat's layout reaches the self-repair loop instead of failing silently.
async function reverseGeocode(lat, lng) {
  let key = '';
  try { key = (GOOGLE_MAPS_KEY.value() || '').trim(); } catch { /* not set */ }
  if (key.length <= 10 || lat == null || lng == null) return { status: 'skipped' };
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 5000);
  try {
    const r = await fetch(`https://maps.googleapis.com/maps/api/geocode/json?latlng=${encodeURIComponent(lat)},${encodeURIComponent(lng)}&key=${encodeURIComponent(key)}`, { signal: ctl.signal });
    const j = await r.json();
    if (j.status === 'OK' && Array.isArray(j.results) && j.results[0]) return { status: 'ok', address: String(j.results[0].formatted_address || '').slice(0, 300) };
    if (j.status === 'ZERO_RESULTS') return { status: 'none' };
    // A bad or unrestricted key is a settings problem, not a code bug.
    console.warn(`[telematics-intake] geocoding answered ${j.status}${j.error_message ? `: ${j.error_message}` : ''}`);
    return { status: 'error', error: String(j.status || 'unknown') };
  } catch (err) {
    console.warn('[telematics-intake] geocoding request failed:', err && err.message ? err.message : err);
    return { status: 'error', error: 'request-failed' };
  } finally {
    clearTimeout(timer);
  }
}

// Read one Bobcat email and file it. → { code, json } for the HTTP answer.
//   json.action: created | attached | duplicate | skipped | unreadable
async function saveBobcatAlert({ subject = '', html = '', text = '', messageId = '', receivedAt = '', via = 'zap' }) {
  const appConfig = await getAppConfig();
  const parsed = telematicsIntakeRules.parseBobcatEmail({ subject, html, text }, appConfig.branches || []);
  if (!parsed.ok) {
    if (parsed.reason === 'not-bobcat') {
      console.warn(`[telematics-intake] Skipped an email that isn't a Bobcat fault code or service due (${via}): "${subject.slice(0, 120)}"`);
      return { code: 200, json: { ok: true, action: 'skipped', reason: 'not-bobcat' } };
    }
    console.error(`[telematics-intake] Could not read a Bobcat ${parsed.type === 'service' ? 'service due' : 'fault'} email (${parsed.detail}) — has the layout changed? Subject: "${subject.slice(0, 120)}"`);
    return { code: 422, json: { ok: false, action: 'unreadable', error: 'unreadable', kind: parsed.type, detail: parsed.detail } };
  }

  const a = parsed.alert;
  const isService = a.kind === 'service';
  const what = isService ? `${a.service.interval} hr service` : a.fault.code;
  const now = new Date().toISOString();
  const FV = admin.firestore.FieldValue;
  try {
    const casesRef = db.collection('telematicsCases');
    const snap = await casesRef.where('serial', '==', a.serial).get();
    const cases = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    if (telematicsIntakeRules.isDuplicateMessage(cases, messageId)) {
      console.log(`[telematics-intake] Already have message ${messageId.slice(0, 40)} — ignored`);
      return { code: 200, json: { ok: true, action: 'duplicate', kind: a.kind } };
    }

    // The Code List (fault codes only): classify, and count what Bobcat sends.
    let level = 'critical';
    if (!isService) {
      const codeRef = db.collection('telematicsCodes').doc(a.fault.code);
      const codeSnap = await codeRef.get();
      const codeDoc = codeSnap.exists ? codeSnap.data() : null;
      level = codeDoc && ['critical', 'noncritical', 'ignore'].includes(codeDoc.level) ? codeDoc.level : 'critical';
      if (codeDoc) {
        await codeRef.update({ seenCount: FV.increment(1), lastSeen: now.slice(0, 10), updatedAt: now });
      } else {
        await codeRef.set({
          code: a.fault.code, summary: a.fault.summary || '', level: 'critical', reviewed: false,
          seenCount: 1, topModels: a.model ? [a.model] : [], lastSeen: now.slice(0, 10), notes: '',
          createdAt: now, createdBy: 'intake', updatedAt: now
        });
        console.log(`[telematics-intake] New code ${a.fault.code} added to the Code List (not reviewed)`);
      }
    }

    const existing = telematicsIntakeRules.caseForAlert(cases, a);
    // A non-critical / ignore code repeating on this machine → Critical (Erin, Nov 20).
    const settings = isService ? {} : await telematicsSettingsDoc();
    const rc = telematicsIntakeRules.repeatCritical({ cases, alert: a, level, now, settings });
    const promote = rc && !(existing && existing.repeatCritical) ? rc : null;
    const repeatNote = promote ? { id: uid('n'), text: telematicsIntakeRules.repeatNoteText(promote), at: now, by: '', system: true } : null;
    const repeatEvent = promote ? { id: uid('h'), type: 'repeat_critical', at: now, by: '', code: promote.code, seen: promote.seen, days: promote.days, level: promote.level } : null;
    if (existing) {
      const patch = { alertCount: FV.increment(1), lastAlertAt: now, updatedAt: now };
      if (isService) {
        patch.alerts = FV.arrayUnion({ at: now, interval: a.service.interval, dueAt: a.service.dueAt, messageId });
        patch.history = FV.arrayUnion({ id: uid('h'), type: 'alert', at: now, by: '', kind: 'service', interval: a.service.interval });
        // The next interval came due before this one was dealt with: show the latest.
        if (!existing.service || !(Number(existing.service.interval) > a.service.interval)) patch.service = a.service;
      } else {
        patch.alerts = FV.arrayUnion({ at: now, code: a.fault.code, summary: a.fault.summary, startAt: a.fault.startAt, messageId });
        const alertEvent = { id: uid('h'), type: 'alert', at: now, by: '', code: a.fault.code, summary: a.fault.summary };
        patch.history = repeatEvent ? FV.arrayUnion(alertEvent, repeatEvent) : FV.arrayUnion(alertEvent);
        if (promote) {
          patch.repeatCritical = promote;
          patch.notes = FV.arrayUnion(repeatNote);
          // An old auto-archived case comes back to New to be worked.
          if (existing.status === 'closed') { patch.status = 'new'; patch.statusChangedAt = now; patch.statusChangedBy = ''; patch.closure = null; }
        }
      }
      if (a.hours != null) patch.hours = a.hours;
      await casesRef.doc(existing.id).update(patch);
      console.log(`[telematics-intake] ${a.serial} ${what} attached to case ${existing.id} (${via})${promote ? ` — moved to Critical (${promote.seen} in ${promote.days} days)` : ''}`);
      return { code: 200, json: { ok: true, action: 'attached', kind: a.kind, caseId: existing.id } };
    }

    const geo = await reverseGeocode(a.location.lat, a.location.lng);
    const doc = telematicsIntakeRules.newCaseFromAlert(a, { level, now, messageId, receivedAt });
    doc.location = { ...doc.location, address: geo.address || '', geocodeStatus: geo.status };
    doc.intake = { ...doc.intake, via };
    if (promote) {
      doc.repeatCritical = promote;
      doc.notes = [...(doc.notes || []), repeatNote];
      doc.history = [...(doc.history || []), repeatEvent];
    }
    const ref = await casesRef.add(doc);
    console.log(`[telematics-intake] Case ${ref.id} created: ${a.serial} ${what} (${doc.status}${doc.branch ? `, ${doc.branch}` : ''}, ${via})`);
    return { code: 200, json: { ok: true, action: 'created', kind: a.kind, caseId: ref.id, status: doc.status } };
  } catch (err) {
    console.error('[telematics-intake] Failed to save a Bobcat email:', err);
    return { code: 500, json: { ok: false, error: 'save-failed' } };
  }
}

exports.telematicsIntake = onRequest(
  { secrets: [TELEMATICS_INTAKE_SECRET, GOOGLE_MAPS_KEY], region: 'us-south1' },
  async (req, res) => {
    if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'Method not allowed' });
    if ((req.headers.authorization || '') !== `Bearer ${TELEMATICS_INTAKE_SECRET.value()}`) {
      return res.status(401).json({ ok: false, error: 'Unauthorized' });
    }
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const subject = String(body.subject || '').slice(0, 500);
    const html = String(body.html || '').slice(0, 2000000);
    const text = String(body.text || '').slice(0, 500000);
    const messageId = String(body.messageId || '').trim().slice(0, 300);
    const receivedAt = String(body.receivedAt || '').slice(0, 40);
    if (!html && !text) return res.status(400).json({ ok: false, error: 'Send the email body as html (or text).' });
    const r = await saveBobcatAlert({ subject, html, text, messageId, receivedAt, via: 'zap' });
    return res.status(r.code).json(r.json);
  }
);

/* ===================== TELEMATICS HAND-OFF ===================== */
// Carter won a telematics case to Field Service / a branch shop / Parts
// (CLAUDE.md → "Telematics"). The client has already saved the win on the
// case; this emails that destination's people. Recipients are read here from
// telematicsConfig/settings — never taken from the caller. The result is
// stamped on the case (outcome.email) so the case page shows it.
exports.sendTelematicsHandoff = onCall(
  {
    secrets: [RESEND_API_KEY],
    region: 'us-south1'
  },
  async (request) => {
    const callerId = request.auth?.uid;
    if (!callerId) throw new HttpsError('unauthenticated', 'You must be signed in.');
    const caseId = String((request.data || {}).caseId || '');
    if (!caseId || caseId.length > 200 || caseId.includes('/')) throw new HttpsError('invalid-argument', 'caseId is required.');

    const callerDoc = await db.collection('users').doc(callerId).get();
    const caller = callerDoc.exists ? callerDoc.data() : null;
    if (!telematics.canUseTelematics(caller)) throw new HttpsError('permission-denied', 'Telematics access is required.');

    const ref = db.collection('telematicsCases').doc(caseId);
    const snap = await ref.get();
    const c = snap.exists ? snap.data() : null;
    const bad = telematics.handoffError(c);
    if (bad) throw new HttpsError('failed-precondition', bad);

    const stamp = async (email) => {
      const at = new Date().toISOString();
      await ref.update({
        'outcome.email': { ...email, at },
        history: admin.firestore.FieldValue.arrayUnion({
          id: uid('h'), type: 'emailed', at, by: callerId, status: email.status,
          to: email.to || [], cc: email.cc || [], ...(email.reason ? { reason: email.reason } : {})
        })
      });
    };

    let dest = null;
    try {
      const cfg = await db.collection('telematicsConfig').doc('settings').get();
      const list = cfg.exists && Array.isArray(cfg.data().destinations) ? cfg.data().destinations : [];
      dest = list.find(d => d && d.id === c.outcome.destinationId) || null;
    } catch (err) {
      console.error('[telematics] settings read failed', err);
    }
    if (!dest) {
      await stamp({ status: 'failed', reason: 'no-destination' });
      return { sent: false, reason: 'no-destination' };
    }
    const { to, cc } = telematics.resolveRecipients(dest);
    if (!to.length) {
      console.warn(`[telematics] ${dest.name} has no recipients — not sent`);
      await stamp({ status: 'failed', reason: 'no-recipients', destination: dest.name });
      return { sent: false, reason: 'no-recipients' };
    }

    const senderEmail = caller.email && caller.email.includes('@') ? caller.email.trim() : '';
    const html = buildTelematicsHandoffHtml({ c, dest, sender: caller, contact: await serviceContactOf(c) });
    try {
      const resend = new Resend(RESEND_API_KEY.value());
      const message = { from: EMAIL_FROM.value(), to, subject: telematics.handoffSubject(c), html };
      if (cc.length) message.cc = cc;
      if (senderEmail) message.reply_to = senderEmail;
      const result = await resend.emails.send(message);
      if (result.error) {
        console.error('[telematics] Resend error:', result.error);
        await stamp({ status: 'failed', reason: 'send-failed', destination: dest.name, to, cc });
        return { sent: false, reason: 'send-failed' };
      }
      await stamp({ status: 'sent', destination: dest.name, to, cc, id: (result.data && result.data.id) || '' });
      console.log(`[telematics] Hand-off ${caseId} sent to ${dest.name} (${to.length} to, ${cc.length} cc)`);
      return { sent: true, to: to.length, cc: cc.length };
    } catch (err) {
      console.error('[telematics] hand-off send failed', err);
      try { await stamp({ status: 'failed', reason: 'send-failed', destination: dest.name, to, cc }); } catch { /* already logged */ }
      return { sent: false, reason: 'send-failed' };
    }
  }
);

// The service contact for a case: the machine's own (telematicsContacts/
// {serial}), else its customer's (telematicsContacts/CUST_…), else null. A read
// failure just leaves it out of the email.
async function serviceContactOf(c) {
  for (const key of [telematics.serviceContactKey(c && c.serial), telematics.customerContactKey(c)]) {
    if (!key) continue;
    try {
      const d = await db.collection('telematicsContacts').doc(key).get();
      const v = d.exists ? d.data() : null;
      if (v && (v.name || v.phone)) return v;
    } catch (err) {
      console.warn('[telematics] service contact read failed', key, err && err.message ? err.message : err);
    }
  }
  return null;
}

function buildTelematicsHandoffHtml({ c, dest, sender, notice = null, contact = null }) {
  const row = (label, value) => {
    const v = value === undefined || value === null ? '' : String(value).trim();
    if (!v) return '';
    return `<tr>
      <td width="150" style="width: 150px; padding: 5px 12px 5px 0; font-size: 13px; color: #78716c; vertical-align: top;">${escapeHtml(label)}</td>
      <td style="padding: 5px 0; font-size: 14px; color: #1c1917; font-weight: 600; white-space: pre-wrap;">${escapeHtml(v.slice(0, 2000))}</td>
    </tr>`;
  };
  const block = (title, rowsHtml) => rowsHtml ? `<tr>
    <td style="padding: 0 28px 16px;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color: #fafaf9; border: 1px solid #e7e5e4; border-radius: 6px;">
        <tr><td style="padding: 16px 20px;">
          <div style="font-size: 11px; text-transform: uppercase; letter-spacing: 1.2px; color: #78716c; font-weight: 700; padding-bottom: 6px;">${title}</div>
          <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">${rowsHtml}</table>
        </td></tr>
      </table>
    </td>
  </tr>` : '';
  const button = (href, label) => href
    ? `<a href="${escapeHtml(href)}" style="display: inline-block; background-color: #d62b00; color: #ffffff; text-decoration: none; padding: 11px 22px; border-radius: 6px; font-size: 14px; font-weight: 700; margin: 4px;">${escapeHtml(label)}</a>`
    : '';

  const tier = telematics.WIN_TIERS.find(t => t.id === c.outcome.tier);
  const cust = c.customer || {};
  const loc = c.location || {};
  const fault = c.fault || {};
  const maps = telematics.mapsUrl(loc.lat, loc.lng);
  const asset = telematics.assetUrl(c.serial);
  const others = (Array.isArray(fault.otherCodes) ? fault.otherCodes : [])
    .map(o => [o.severity, o.code, o.summary].filter(Boolean).join(' - ')).join('\n');
  const notes = (Array.isArray(c.notes) ? c.notes : []).filter(n => n && !n.system).slice(-5)
    .map(n => `${fmtDateTime(n.at)}: ${n.call ? `Call — ${n.call.result}${n.text ? `: ${n.text}` : ''}` : n.text}`).join('\n\n');
  const senderName = (sender && sender.name) || 'Our telematics specialist';

  const custName = telematics.caseCustomerName(c);
  const customerRows = row('Service contact', contact ? [contact.name, contact.phone].filter(Boolean).join(' · ') : '')
    + row('Customer', custName) + row('Phone', cust.phone) + row('Address', cust.address)
    + row('Owner contact', [cust.ownerContact, cust.ownerEmail].filter(Boolean).join(' · '));
  const machineRows = row('Model', c.model) + row('Serial number', c.serial)
    + row('Hours', c.hours != null ? String(c.hours) : '') + row('Inventory status', c.inventoryStatus);
  const isService = c.kind === 'service';
  const svc = c.service || {};
  const faultRows = isService
    ? row('Service due', svc.interval ? `${svc.interval} hour service` : 'Planned maintenance')
      + row('Kit number', svc.kitNumber) + row('Bobcat sent it', svc.dueAt ? fmtDateTime(svc.dueAt) : '')
    : row('Code', [fault.severity, fault.code].filter(Boolean).join(' - '))
      + row('Summary', fault.summary) + row('Other active codes', others)
      + row('Started', fault.startAt ? fmtDateTime(fault.startAt) : '');
  const locationRows = row('Machine address', loc.address) + row('Near', loc.city)
    + row('Coordinates', maps ? `${loc.lat}, ${loc.lng}` : '');
  const callRows = row(`Message from ${senderName}`, c.outcome.message) + row('Call notes', notes);

  return `<!DOCTYPE html>
<html>
<body style="margin: 0; padding: 0; background-color: #f5f5f4; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color: #f5f5f4; padding: 24px 0;">
    <tr><td align="center">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="600" style="max-width: 600px; background-color: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 1px 3px rgba(0,0,0,0.08);">
        <tr>
          <td style="background-color: #1c1917; padding: 20px 28px;">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td style="padding-right: 12px;">
                  <div style="width: 36px; height: 36px; background-color: #ff3300; display: inline-block; text-align: center; line-height: 36px; font-size: 22px; font-weight: 800; color: #ffffff; border-radius: 4px;">B</div>
                </td>
                <td>
                  <div style="color: #ffffff; font-size: 17px; font-weight: 700; letter-spacing: 0.5px;">BOBCAT OF INDY</div>
                  <div style="color: #a8a29e; font-size: 11px; text-transform: uppercase; letter-spacing: 1.5px; margin-top: 1px;">${escapeHtml(notice ? notice.label : 'Telematics hand-off')}</div>
                </td>
              </tr>
            </table>
          </td>
        </tr>
        ${notice ? `<tr>
          <td style="padding: 24px 28px 0;">
            <div style="background-color: #fff7ed; border: 1px solid #fed7aa; border-radius: 6px; padding: 12px 16px; font-size: 14px; color: #7c2d12; line-height: 1.5;">
              <div style="font-weight: 700; margin-bottom: 2px;">${escapeHtml(notice.heading)}</div>${escapeHtml(notice.text)}
            </div>
          </td>
        </tr>` : ''}
        <tr>
          <td style="padding: 28px 28px 16px;">
            <div style="font-size: 20px; font-weight: 700; color: #1c1917;">${escapeHtml(tier ? tier.label : 'Hand-off')}: ${escapeHtml(custName || 'Customer')}</div>
            <div style="font-size: 14px; color: #57534e; margin-top: 6px; line-height: 1.5;">
              ${escapeHtml(senderName)} spoke with this customer about ${isService ? 'a scheduled maintenance service coming due' : 'a Bobcat critical fault code'} and is passing it to ${escapeHtml(dest.name)}.
              ${tier && tier.needsWorkOrder ? 'Please contact the customer and open a work order on this serial number — the LMT watches the WIP for it.' : `Please contact the customer about the parts they need${isService && svc.kitNumber ? ` (kit ${escapeHtml(svc.kitNumber)})` : ''}.`}
              Reply to this email to reach ${escapeHtml(senderName)}.
            </div>
          </td>
        </tr>
        ${block('Customer', customerRows)}
        ${block('Machine', machineRows)}
        ${block(isService ? 'Service due' : 'Fault', faultRows)}
        ${block('Location', locationRows)}
        ${block('From the call', callRows)}
        <tr>
          <td style="padding: 8px 28px 24px; text-align: center;">
            ${button(maps, 'Open in Google Maps')}
            ${button(asset, 'Bobcat asset details')}
          </td>
        </tr>
        <tr>
          <td style="padding: 0 28px 28px; text-align: center; color: #a8a29e; font-size: 11px;">
            You received this because you are on the ${escapeHtml(dest.name)} list for Bobcat of Indy telematics hand-offs. To change who gets these, ask the LMT admin.
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

/* ===================== TELEMATICS: WIP REPORT + FOLLOW-UPS ===================== */
// The WIP export (open work orders) is emailed daily to the private Resend
// receiving address set in Telematics Settings → WIP report. Resend posts an
// `email.received` webhook here; we check Resend's signature, check the
// address and sender, download the CSV attachment, keep only order / date /
// serial / type (telematicsWip/latest — no customer names or amounts), and
// complete every "Sent to service" case whose serial has a work order opened
// on or after the day it was sent. Then the follow-ups run, so a bump that
// was waiting for fresh WIP goes out right away.
//   telematicsWip/status  what the Settings screen shows (last report, counts)
//   telematicsWip/latest  the work orders from the last good report
async function telematicsSettingsDoc() {
  try {
    const d = await db.collection('telematicsConfig').doc('settings').get();
    return d.exists ? (d.data() || {}) : {};
  } catch (err) {
    console.error('[telematics] settings read failed', err);
    return {};
  }
}

async function recordWipAttempt(attempt) {
  try {
    await db.collection('telematicsWip').doc('status').set({ lastAttempt: { ...attempt, at: new Date().toISOString() } }, { merge: true });
  } catch (err) {
    console.error('[telematics-wip] status write failed', err);
  }
}

async function matchWipToCases(workOrders, now) {
  const snap = await db.collection('telematicsCases').where('status', '==', 'sent').get();
  let matched = 0;
  for (const d of snap.docs) {
    const c = { id: d.id, ...d.data() };
    const wo = telematicsWip.matchWorkOrder(c, workOrders);
    if (!wo) continue;
    await d.ref.update({
      status: 'completed', completedAt: now, statusChangedAt: now, statusChangedBy: '', updatedAt: now,
      workOrder: { number: wo.order, openedOn: wo.openedOn, kind: wo.kind, branch: wo.branch, source: 'wip', matchedAt: now },
      history: admin.firestore.FieldValue.arrayUnion({ id: uid('h'), type: 'work_order', at: now, by: '', source: 'wip', number: wo.order, openedOn: wo.openedOn })
    });
    matched++;
  }
  return matched;
}

// Bobcat's fault-code and service-due emails, forwarded to the same address
// (Nov 19, Erin), come through here too: no CSV attachment → the body is
// fetched from Resend (webhooks carry metadata only) and filed by
// saveBobcatAlert. Optional sender list: settings.wip.alertSenders.
async function recordAlertAttempt(attempt) {
  try {
    await db.collection('telematicsWip').doc('status').set({ lastAlert: { ...attempt, at: new Date().toISOString() } }, { merge: true });
  } catch (err) {
    console.error('[telematics-inbox] status write failed', err);
  }
}

async function handleInboundAlert(meta, data, wipCfg) {
  const allowed = (Array.isArray(wipCfg.alertSenders) ? wipCfg.alertSenders : []).map(x => String(x).trim().toLowerCase()).filter(Boolean);
  if (allowed.length && !allowed.includes(meta.from)) {
    console.warn(`[telematics-inbox] Ignored an email from ${meta.from} — not on the Bobcat alert sender list`);
    await recordAlertAttempt({ ...meta, status: 'refused', reason: `${meta.from} isn't on the sender list` });
    return { code: 200, json: { ok: true, action: 'refused', reason: 'sender' } };
  }
  let email;
  try {
    const r = await fetch(`https://api.resend.com/emails/receiving/${encodeURIComponent(meta.emailId)}`, {
      headers: { Authorization: `Bearer ${RESEND_INBOUND_KEY.value()}` }
    });
    if (!r.ok) throw new Error(`Resend answered HTTP ${r.status}${r.status === 401 || r.status === 403 ? ' — is RESEND_INBOUND_KEY a full-access key?' : ''}`);
    email = (await r.json()) || {};
  } catch (err) {
    console.error('[telematics-inbox] Could not fetch a forwarded email from Resend:', err && err.message ? err.message : err);
    await recordAlertAttempt({ ...meta, status: 'failed', reason: String(err && err.message ? err.message : err).slice(0, 300) });
    return { code: 502, json: { ok: false, error: 'fetch-failed' } };   // Resend retries
  }
  const subject = String(email.subject || meta.subject || '').slice(0, 500);
  const r = await saveBobcatAlert({
    subject,
    html: String(email.html || '').slice(0, 2000000),
    text: String(email.text || '').slice(0, 500000),
    messageId: String(email.message_id || meta.emailId || '').trim().slice(0, 300),
    receivedAt: String(email.created_at || data.created_at || '').slice(0, 40),
    via: 'email'
  });
  const j = r.json;
  await recordAlertAttempt({ ...meta, subject: subject.slice(0, 200), status: j.ok ? 'ok' : 'failed', action: j.action || j.error, kind: j.kind || '', caseId: j.caseId || '',
    ...(j.action === 'skipped' ? { reason: 'not a Bobcat fault code or service due email' } : {}),
    ...(j.action === 'unreadable' ? { reason: `couldn't read it (${j.detail})` } : {}) });
  // An unreadable email won't read better on a retry, so don't ask Resend for one.
  return { code: r.code === 422 ? 200 : r.code, json: j };
}

exports.telematicsWipInbound = onRequest(
  { secrets: [RESEND_WEBHOOK_SECRET, RESEND_INBOUND_KEY, RESEND_API_KEY, GOOGLE_MAPS_KEY], region: 'us-south1', timeoutSeconds: 120 },
  async (req, res) => {
    if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'Method not allowed' });
    const okSig = telematicsWip.verifyResendSignature({
      id: req.headers['svix-id'], timestamp: req.headers['svix-timestamp'], signature: req.headers['svix-signature'],
      body: req.rawBody || JSON.stringify(req.body || {}), secret: RESEND_WEBHOOK_SECRET.value()
    });
    if (!okSig) return res.status(401).json({ ok: false, error: 'Unauthorized' });

    const event = req.body && typeof req.body === 'object' ? req.body : {};
    if (event.type !== 'email.received') return res.json({ ok: true, action: 'ignored', reason: `event ${event.type || '?'}` });
    const data = event.data || {};
    const settings = await telematicsSettingsDoc();
    const wipCfg = settings.wip || {};
    const inbox = String(wipCfg.inboxAddress || '').trim().toLowerCase();
    // "Erin Charboneau <echarboneau@…>" → the address.
    const fromRaw = String(data.from || '').trim().toLowerCase();
    const from = (fromRaw.match(/<([^>]+)>/) || [null, fromRaw])[1].trim();
    const meta = { emailId: data.email_id || '', from, subject: String(data.subject || '').slice(0, 200) };

    // Only mail addressed exactly to the address set in Settings — ptn@…
    // and every other address on the receiving domain is left alone (Erin).
    // Answers 200 so Resend doesn't retry; nothing is stored or logged.
    if (!telematicsWip.isAddressedTo(data, inbox)) {
      return res.json({ ok: true, action: 'ignored', reason: 'not the LMT address' });
    }
    const atts = (Array.isArray(data.attachments) ? data.attachments : [])
      .filter(a => /\.csv$/i.test(String(a.filename || '')) || /csv/i.test(String(a.content_type || '')));
    // No CSV → a forwarded Bobcat fault code / service due email.
    if (!atts.length) {
      const r = await handleInboundAlert(meta, data, wipCfg);
      return res.status(r.code).json(r.json);
    }
    // The WIP report, from an allowed sender (when listed).
    const allowed = (Array.isArray(wipCfg.allowedSenders) ? wipCfg.allowedSenders : []).map(x => String(x).trim().toLowerCase()).filter(Boolean);
    if (allowed.length && !allowed.includes(from)) {
      console.warn(`[telematics-wip] Ignored a report from ${from} — not an allowed sender`);
      await recordWipAttempt({ ...meta, status: 'refused', reason: `${from} isn't an allowed sender` });
      return res.json({ ok: true, action: 'refused', reason: 'sender' });
    }

    let csv = '', filename = atts[0].filename || 'wip.csv';
    try {
      const list = await fetch(`https://api.resend.com/emails/receiving/${encodeURIComponent(meta.emailId)}/attachments`, {
        headers: { Authorization: `Bearer ${RESEND_INBOUND_KEY.value()}` }
      });
      if (!list.ok) throw new Error(`attachment list answered HTTP ${list.status}${list.status === 401 || list.status === 403 ? ' — is RESEND_INBOUND_KEY a full-access key?' : ''}`);
      const items = ((await list.json()) || {}).data || [];
      const item = items.find(x => x.id === atts[0].id) || items.find(x => /\.csv$/i.test(String(x.filename || '')));
      if (!item || !item.download_url) throw new Error('no download URL for the CSV');
      if (Number(item.size) > 20 * 1024 * 1024) throw new Error(`CSV is too large (${item.size} bytes)`);
      const file = await fetch(item.download_url);
      if (!file.ok) throw new Error(`download answered HTTP ${file.status}`);
      csv = await file.text();
      filename = item.filename || filename;
    } catch (err) {
      console.error('[telematics-wip] Could not download the WIP attachment:', err && err.message ? err.message : err);
      await recordWipAttempt({ ...meta, status: 'failed', reason: String(err && err.message ? err.message : err).slice(0, 300) });
      return res.status(502).json({ ok: false, error: 'download-failed' });
    }

    const parsed = telematicsWip.parseWip(csv);
    if (!parsed.ok) {
      // Header names only (never row data) so the error says what changed.
      const found = parsed.reason === 'missing-columns'
        ? ` Missing: ${(parsed.missing || []).join(', ')}. Headers found: ${(parsed.headers || []).join(' | ') || '(none)'}.` : '';
      console.error(`[telematics-wip] The WIP CSV couldn't be read (${parsed.reason}) — have its columns changed? File: ${filename}.${found}`);
      await recordWipAttempt({ ...meta, filename, status: 'failed', reason: parsed.reason === 'missing-columns'
        ? `the CSV has no ${(parsed.missing || []).join(' / ')} column (found: ${(parsed.headers || []).join(', ').slice(0, 200)})`
        : 'the CSV was empty' });
      return res.status(422).json({ ok: false, error: parsed.reason });
    }

    const now = new Date().toISOString();
    try {
      await db.collection('telematicsWip').doc('latest').set({ receivedAt: now, workOrders: parsed.workOrders });
      const matched = await matchWipToCases(parsed.workOrders, now);
      const summary = { ...meta, filename, receivedAt: now, rows: parsed.rows, workOrderCount: parsed.workOrders.length, matched };
      await db.collection('telematicsWip').doc('status').set({ lastGood: summary, lastAttempt: { ...summary, status: 'ok', at: now } });
      const followUps = await runTelematicsFollowUps({ wipReceivedAt: now });
      console.log(`[telematics-wip] WIP ${filename}: ${parsed.workOrders.length} work orders, ${matched} case(s) completed, ${followUps.sent} follow-up email(s)`);
      return res.json({ ok: true, action: 'processed', workOrders: parsed.workOrders.length, matched, followUps: followUps.sent });
    } catch (err) {
      console.error('[telematics-wip] Failed to save the WIP report:', err);
      return res.status(500).json({ ok: false, error: 'save-failed' });
    }
  }
);

// Bumps and escalation for "Sent to service" cases with no work order yet
// (followUpState in telematicsWipRules.js). A bump emails the destination's
// people, cc whoever sent the case (Carter); the escalation emails the
// Settings → Escalation list (Tanner), cc the sender. Runs hourly and right
// after each WIP report.
async function runTelematicsFollowUps({ wipReceivedAt = '' } = {}) {
  const out = { checked: 0, sent: 0, failed: 0 };
  const settings = await telematicsSettingsDoc();
  if (!wipReceivedAt) {
    try {
      const st = await db.collection('telematicsWip').doc('status').get();
      wipReceivedAt = (st.exists && st.data().lastGood && st.data().lastGood.receivedAt) || '';
    } catch (err) { console.error('[telematics-followups] WIP status read failed', err); }
  }
  const snap = await db.collection('telematicsCases').where('status', '==', 'sent').get();
  if (snap.empty) return out;
  const dests = Array.isArray(settings.destinations) ? settings.destinations : [];
  const escalateTo = telematics.resolveRecipients({ to: ((settings.escalation || {}).to) || [] }).to;
  const userCache = {};
  const userOf = async (id) => {
    if (!id) return null;
    if (!(id in userCache)) {
      try { const u = await db.collection('users').doc(id).get(); userCache[id] = u.exists ? u.data() : null; } catch { userCache[id] = null; }
    }
    return userCache[id];
  };
  const resend = new Resend(RESEND_API_KEY.value());
  for (const d of snap.docs) {
    const c = { id: d.id, ...d.data() };
    out.checked++;
    const st = telematicsWip.followUpState(c, settings, { wipReceivedAt, now: Date.now() });
    if (st.action !== 'bump' && st.action !== 'escalate') continue;
    const now = new Date().toISOString();
    const sender = await userOf(c.outcome.sentBy);
    const senderEmail = sender && telematics.isEmail(sender.email) ? sender.email.trim() : '';
    const dest = dests.find(x => x.id === c.outcome.destinationId) || { name: c.outcome.destinationName || 'service', to: [], cc: [] };
    const sentOn = fmtDateTime(c.outcome.sentAt);
    let to, cc, notice, subject;
    if (st.action === 'bump') {
      const r = telematics.resolveRecipients(dest);
      to = r.to; cc = [...r.cc, senderEmail].filter(Boolean);
      notice = { label: `Telematics reminder ${st.n}`, heading: `Reminder ${st.n}: no work order yet`,
        text: `${(sender && sender.name) || 'Our telematics specialist'} sent this to ${dest.name} on ${sentOn}, and the WIP report still shows no work order on serial ${c.serial}. Please contact the customer and open one — or reply if it isn't going ahead.` };
      subject = `Reminder ${st.n}: no work order yet — ${telematics.handoffSubject(c)}`.slice(0, 180);
    } else {
      to = escalateTo.length ? escalateTo : (senderEmail ? [senderEmail] : []);
      cc = escalateTo.length && senderEmail ? [senderEmail] : [];
      notice = { label: 'Telematics escalation', heading: 'No work order after every reminder',
        text: `Sent to ${dest.name} on ${sentOn} by ${(sender && sender.name) || 'the telematics specialist'}. ${Number((c.followUp || {}).bumps) || 0} reminder(s) went out and the WIP report still shows no work order on serial ${c.serial}.` };
      subject = `Escalation: no work order — ${telematics.handoffSubject(c)}`.slice(0, 180);
    }
    cc = cc.filter(e => !to.some(t => t.toLowerCase() === e.toLowerCase()));
    const event = { id: uid('h'), type: st.action === 'bump' ? 'bump' : 'escalated', at: now, by: '', n: st.n || 0, to, cc };
    const patch = st.action === 'bump'
      ? { 'followUp.bumps': st.n, 'followUp.lastBumpAt': now, updatedAt: now }
      : { 'followUp.escalatedAt': now, 'followUp.escalatedTo': to, updatedAt: now };
    if (!to.length) {
      // Nobody to tell: record it and move on, so it doesn't retry every hour.
      console.warn(`[telematics-followups] ${c.id}: ${st.action} has no recipients`);
      await d.ref.update({ ...patch, history: admin.firestore.FieldValue.arrayUnion({ ...event, status: 'failed', reason: 'no-recipients' }) });
      out.failed++;
      continue;
    }
    try {
      const html = buildTelematicsHandoffHtml({ c, dest, sender, notice, contact: await serviceContactOf(c) });
      const result = await resend.emails.send({ from: EMAIL_FROM.value(), to, ...(cc.length ? { cc } : {}), ...(senderEmail ? { reply_to: senderEmail } : {}), subject, html });
      if (result.error) throw new Error(result.error.message || JSON.stringify(result.error));
      await d.ref.update({ ...patch, history: admin.firestore.FieldValue.arrayUnion({ ...event, status: 'sent' }) });
      out.sent++;
    } catch (err) {
      // Not recorded as sent, so the next hourly run tries again.
      console.warn(`[telematics-followups] ${c.id}: ${st.action} email failed:`, err && err.message ? err.message : err);
      out.failed++;
    }
  }
  return out;
}

exports.telematicsFollowUps = onSchedule(
  { schedule: '43 * * * *', timeZone: 'America/Indiana/Indianapolis', region: 'us-central1', secrets: [RESEND_API_KEY], timeoutSeconds: 300 },
  async () => {
    const r = await runTelematicsFollowUps();
    if (r.sent || r.failed) console.log(`[telematics-followups] ${r.checked} checked, ${r.sent} sent, ${r.failed} not sent`);
  }
);

// "3 files — open the LMT to view: a.pdf, b.jpg, c.docx". Files stay in
// Storage behind sign-in; the email only names them.
function attachmentSummary(list) {
  const files = Array.isArray(list) ? list.filter(a => a && a.name) : [];
  if (!files.length) return '';
  const names = files.slice(0, 8).map(a => a.name).join(', ') + (files.length > 8 ? ', …' : '');
  return `${files.length} file${files.length === 1 ? '' : 's'} (open the LMT to view): ${names}`;
}

function recordSummary(kind, rec, lead) {
  const who = rec.customerName || lead?.companyName || lead?.customerName || '';
  if (kind === 'requests') {
    const types = Array.isArray(rec.requestTypes) ? rec.requestTypes.join(', ') : 'Request';
    return `${types}${who ? ` — ${who}` : ''}${rec.dateNeeded ? ` (needed ${rec.dateNeeded})` : ''}`;
  }
  if (kind === 'tradeIns') {
    return [rec.year, rec.make, rec.model].filter(Boolean).join(' ') + (rec.hours ? `, ${rec.hours} hrs` : '') + (who ? ` — ${who}` : '');
  }
  return `${who || 'Customer'} — ${rec.assetToFinance || ''}${rec.amount ? ` ($${rec.amount})` : ''}`;
}

function buildRecordEmailHtml({ kind, spec, rec, lead, rep, leadUrl, summary }) {
  const row = (label, value) => {
    const v = value === undefined || value === null ? '' : (Array.isArray(value) ? value.join(', ') : String(value)).trim();
    if (!v) return '';
    return `<tr>
      <td width="170" style="width: 170px; padding: 5px 12px 5px 0; font-size: 13px; color: #78716c; vertical-align: top;">${escapeHtml(label)}</td>
      <td style="padding: 5px 0; font-size: 14px; color: #1c1917; font-weight: 600; white-space: pre-wrap;">${escapeHtml(v.slice(0, 1500))}</td>
    </tr>`;
  };
  const fieldRows = RECORD_FIELDS[kind]
    .map(f => f.key === 'salesPerson' ? row(f.label, rep?.name) : row(f.label, rec[f.key]))
    .join('') + row('Attachments', attachmentSummary(rec.attachments));
  const leadRows = lead ? [
    row('Contact', lead.customerName),
    row('Company', lead.companyName),
    row('Phone', lead.phone),
    row('Email', lead.contactEmail),
    row('Branch', lead.branch)
  ].join('') : '';
  const block = (title, rowsHtml) => rowsHtml ? `<tr>
    <td style="padding: 0 28px 16px;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color: #fafaf9; border: 1px solid #e7e5e4; border-radius: 6px;">
        <tr><td style="padding: 16px 20px;">
          <div style="font-size: 11px; text-transform: uppercase; letter-spacing: 1.2px; color: #78716c; font-weight: 700; padding-bottom: 6px;">${title}</div>
          <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">${rowsHtml}</table>
        </td></tr>
      </table>
    </td>
  </tr>` : '';

  return `<!DOCTYPE html>
<html>
<body style="margin: 0; padding: 0; background-color: #f5f5f4; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color: #f5f5f4; padding: 24px 0;">
    <tr><td align="center">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="600" style="max-width: 600px; background-color: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 1px 3px rgba(0,0,0,0.08);">
        <tr>
          <td style="background-color: #1c1917; padding: 20px 28px;">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td style="padding-right: 12px;">
                  <div style="width: 36px; height: 36px; background-color: #ff3300; display: inline-block; text-align: center; line-height: 36px; font-size: 22px; font-weight: 800; color: #ffffff; border-radius: 4px;">B</div>
                </td>
                <td>
                  <div style="color: #ffffff; font-size: 17px; font-weight: 700; letter-spacing: 0.5px;">BOBCAT OF INDY</div>
                  <div style="color: #a8a29e; font-size: 11px; text-transform: uppercase; letter-spacing: 1.5px; margin-top: 1px;">${escapeHtml(spec.title)}</div>
                </td>
              </tr>
            </table>
          </td>
        </tr>
        <tr>
          <td style="padding: 28px 28px 16px;">
            <div style="font-size: 20px; font-weight: 700; color: #1c1917;">${escapeHtml(summary)}</div>
            <div style="font-size: 14px; color: #57534e; margin-top: 4px;">Submitted by ${escapeHtml(rep?.name || 'a sales person')}. Reply to this email to reach them.</div>
          </td>
        </tr>
        ${block(spec.title, fieldRows)}
        ${block('Customer (from the lead)', leadRows)}
        <tr>
          <td style="padding: 8px 28px 28px; text-align: center;">
            <a href="${leadUrl}" style="display: inline-block; background-color: #d62b00; color: #ffffff; text-decoration: none; padding: 12px 28px; border-radius: 6px; font-size: 14px; font-weight: 700; letter-spacing: 0.3px;">${lead ? 'View Lead' : 'Open the LMT'} &rarr;</a>
          </td>
        </tr>
        <tr>
          <td style="padding: 0 28px 28px; text-align: center; color: #a8a29e; font-size: 11px;">
            You received this email because you are on the ${escapeHtml(spec.settings)} list for the Bobcat of Indy LMT, or you are the sales person. To change recipients, sign in and visit Settings.
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

/* ===================== MICROSOFT SIGN-IN (Dec 28) =====================
   The browser's "Sign in with Microsoft" stops with
   auth/account-exists-with-different-credential for anyone whose LMT account
   was made with email + password (everyone, at first). It sends us the
   Microsoft ID token from that error. We check it (signature against
   Microsoft's keys, our app's client id, a company tenant / email domain from
   Settings → Sign-in, issued in the last 10 minutes), find the LMT user with
   that email, and hand back a custom token for THAT uid — their existing
   account and profile. Unknown emails are refused (Erin: turn them away).
   Rules: functions/ssoRules.js. Needs the functions service account to be
   allowed to sign tokens (SETUP.md §2b). */
let msKeysCache = { at: 0, jwks: null };
async function microsoftKeys(force = false) {
  if (!force && msKeysCache.jwks && Date.now() - msKeysCache.at < 6 * 3600e3) return msKeysCache.jwks;
  const r = await fetch('https://login.microsoftonline.com/common/discovery/v2.0/keys');
  if (!r.ok) throw new Error(`keys ${r.status}`);
  msKeysCache = { at: Date.now(), jwks: await r.json() };
  return msKeysCache.jwks;
}

exports.ssoSignIn = onCall(
  { region: 'us-south1' },
  async (request) => {
    const idToken = String((request.data && request.data.idToken) || '');
    if (!idToken || idToken.length > 12000) return { ok: false, reason: 'bad-token' };
    const decoded = ssoRules.decodeJwt(idToken);
    if (!decoded) return { ok: false, reason: 'bad-token' };
    let good = false;
    try {
      good = ssoRules.verifySignature(decoded, await microsoftKeys());
      // Microsoft rotates keys; one fresh fetch before giving up.
      if (!good) good = ssoRules.verifySignature(decoded, await microsoftKeys(true));
    } catch (err) {
      console.error('[sso] could not load Microsoft keys:', err && err.message ? err.message : err);
      throw new HttpsError('unavailable', 'Microsoft sign-in is unavailable right now. Try again.');
    }
    if (!good) { console.warn('[sso] refused a token with a bad signature'); return { ok: false, reason: 'bad-token' }; }
    const settings = ssoRules.ssoSettings(await getAppConfig());
    const check = ssoRules.checkClaims(decoded.payload, settings);
    if (!check.ok) {
      console.warn(`[sso] refused (${check.reason}) for ${ssoRules.tokenEmail(decoded.payload) || 'no email'}`);
      return { ok: false, reason: check.reason };
    }
    let user;
    try { user = await admin.auth().getUserByEmail(check.email); }
    catch (err) {
      if (err && err.code === 'auth/user-not-found') return { ok: false, reason: 'no-account', email: check.email, name: check.name };
      throw err;
    }
    const profile = await db.collection('users').doc(user.uid).get();
    if (!profile.exists || profile.data().isSystem) return { ok: false, reason: 'no-account', email: check.email, name: check.name };
    if (user.disabled) return { ok: false, reason: 'disabled' };
    let token;
    try {
      token = await admin.auth().createCustomToken(user.uid, { sso: 'microsoft' });
    } catch (err) {
      // Almost always: the service account can't sign tokens (SETUP.md §2b).
      console.error('[sso] could not create a sign-in token — grant "Service Account Token Creator" (SETUP.md §2b):', err && err.message ? err.message : err);
      throw new HttpsError('failed-precondition', 'Microsoft sign-in isn’t finished being set up. Sign in with your email and password for now.');
    }
    try { await profile.ref.update({ lastSignInMethod: 'microsoft', lastSsoAt: new Date().toISOString() }); } catch { /* best effort */ }
    console.log(`[sso] ${check.email} signed in with Microsoft`);
    return { ok: true, token };
  }
);

/* ===================== CUSTOMER MAP: ZIP → MAP POINT (Dec 17) =====================
   Leads carry a ZIP, not a street address. The Customer Map asks for the ZIPs
   it can't place yet; each is looked up once with the Geocoding API
   (GOOGLE_MAPS_KEY) and kept in zipGeo/{zip} { lat, lng, place, status, at }
   for everyone. "none" = Google has no such ZIP (not asked again). No key →
   nothing is stored and the map says so. Signed-in lead users only. */
async function geocodeZip(zip, key) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 6000);
  try {
    const r = await fetch(`https://maps.googleapis.com/maps/api/geocode/json?components=${encodeURIComponent(`postal_code:${zip}|country:US`)}&key=${encodeURIComponent(key)}`, { signal: ctl.signal });
    const j = await r.json();
    if (j.status === 'OK' && Array.isArray(j.results) && j.results[0] && j.results[0].geometry && j.results[0].geometry.location) {
      const g = j.results[0];
      return { status: 'ok', lat: Number(g.geometry.location.lat), lng: Number(g.geometry.location.lng), place: String(g.formatted_address || '').replace(/,?\s*USA$/, '').slice(0, 120) };
    }
    if (j.status === 'ZERO_RESULTS') return { status: 'none' };
    console.warn(`[customer-map] geocoding ${zip} answered ${j.status}${j.error_message ? `: ${j.error_message}` : ''}`);
    return { status: 'error', error: String(j.status || 'unknown') };
  } catch (err) {
    return { status: 'error', error: 'request-failed' };
  } finally {
    clearTimeout(timer);
  }
}

exports.geocodeZips = onCall(
  { secrets: [GOOGLE_MAPS_KEY], region: 'us-south1', timeoutSeconds: 120 },
  async (request) => {
    const uid = request.auth?.uid;
    if (!uid) throw new HttpsError('unauthenticated', 'You must be signed in.');
    const me = await db.collection('users').doc(uid).get();
    const u = me.exists ? me.data() : {};
    if (me.exists && u.role !== 'admin' && u.leadAccess === false) throw new HttpsError('permission-denied', 'Lead Management access is needed.');
    let key = '';
    try { key = (GOOGLE_MAPS_KEY.value() || '').trim(); } catch { /* not set */ }
    if (key.length <= 10) return { ok: false, reason: 'no-key', done: 0 };
    const zips = [...new Set((Array.isArray(request.data && request.data.zips) ? request.data.zips : [])
      .map(z => String(z || '').replace(/\D/g, '').slice(0, 5)).filter(z => z.length === 5))].slice(0, 60);
    let done = 0, failed = 0;
    for (const zip of zips) {
      const ref = db.collection('zipGeo').doc(zip);
      const have = await ref.get();
      if (have.exists && ['ok', 'none'].includes(have.data().status)) continue;
      const g = await geocodeZip(zip, key);
      if (g.status === 'error') { failed++; if (g.error === 'REQUEST_DENIED') return { ok: false, reason: 'key-denied', done, failed }; continue; }
      await ref.set({ ...g, zip, at: new Date().toISOString() });
      done++;
    }
    return { ok: true, done, failed };
  }
);

exports.sendWelcomeEmail = onCall(
  {
    secrets: [RESEND_API_KEY],
    region: 'us-south1'
  },
  async (request) => {
    // Caller must be signed in
    if (!request.auth?.uid) {
      throw new HttpsError('unauthenticated', 'You must be signed in to send welcome emails.');
    }

    // Caller must be an admin
    try {
      const callerDoc = await db.collection('users').doc(request.auth.uid).get();
      if (!callerDoc.exists || callerDoc.data().role !== 'admin') {
        throw new HttpsError('permission-denied', 'Only admins can send welcome emails.');
      }
    } catch (err) {
      if (err instanceof HttpsError) throw err;
      throw new HttpsError('internal', 'Failed to verify caller permissions.');
    }

    // Validate inputs
    const { email, name, password } = request.data || {};
    if (!email || typeof email !== 'string' || !email.includes('@')) {
      throw new HttpsError('invalid-argument', 'A valid email is required.');
    }
    if (!password || typeof password !== 'string' || password.length < 6) {
      throw new HttpsError('invalid-argument', 'A password of at least 6 characters is required.');
    }

    // Send email
    const html = buildWelcomeEmailHtml({
      name: name || '',
      email,
      password,
      crmUrl: CRM_URL.value()
    });
    const subject = `Welcome to the Bobcat of Indy LMT`;

    try {
      const resend = new Resend(RESEND_API_KEY.value());
      const result = await resend.emails.send({
        from: EMAIL_FROM.value(),
        to: email,
        subject,
        html
      });
      if (result.error) {
        console.error(`[welcome] Resend error for ${email}:`, result.error);
        throw new HttpsError('internal', `Email failed: ${result.error.message || 'unknown error'}`);
      }
      console.log(`[welcome] Welcome email sent to ${email}`);
      return { ok: true };
    } catch (err) {
      if (err instanceof HttpsError) throw err;
      console.error(`[welcome] Failed to send welcome email to ${email}:`, err);
      throw new HttpsError('internal', 'Could not send welcome email. The user account was created successfully — you can share credentials manually or use Forgot Password.');
    }
  }
);

/**
 * Build the HTML for the password-reset email. Same visual style as the
 * welcome email so users recognize it as coming from the LMT.
 */
function buildPasswordResetEmailHtml({ name, email, password, crmUrl, adminName }) {
  const safeName      = escapeHtml(name || 'there');
  const safeEmail     = escapeHtml(email);
  const safePassword  = escapeHtml(password);
  const safeAdmin     = escapeHtml(adminName || 'An administrator');

  return `<!DOCTYPE html>
<html>
<body style="margin: 0; padding: 0; background-color: #f5f5f4; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color: #f5f5f4; padding: 24px 0;">
    <tr><td align="center">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="600" style="max-width: 600px; background-color: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 1px 3px rgba(0,0,0,0.08);">

        <!-- Header -->
        <tr>
          <td style="background-color: #1c1917; padding: 20px 28px;">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td style="padding-right: 12px;">
                  <div style="width: 36px; height: 36px; background-color: #ff3300; display: inline-block; text-align: center; line-height: 36px; font-size: 22px; font-weight: 800; color: #ffffff; border-radius: 4px;">B</div>
                </td>
                <td>
                  <div style="color: #ffffff; font-size: 17px; font-weight: 700; letter-spacing: 0.5px;">BOBCAT OF INDY</div>
                  <div style="color: #a8a29e; font-size: 11px; text-transform: uppercase; letter-spacing: 1.5px; margin-top: 1px;">LMT · Password reset</div>
                </td>
              </tr>
            </table>
          </td>
        </tr>

        <!-- Headline -->
        <tr>
          <td style="padding: 28px 28px 12px;">
            <div style="font-size: 22px; font-weight: 700; color: #1c1917;">Your password was reset</div>
            <div style="font-size: 14px; color: #57534e; margin-top: 4px; line-height: 1.5;">Hi ${safeName}, ${safeAdmin} has reset your Bobcat of Indy LMT password. Use the new credentials below to sign in.</div>
          </td>
        </tr>

        <!-- Credentials card -->
        <tr>
          <td style="padding: 0 28px;">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color: #fafaf9; border: 1px solid #e7e5e4; border-radius: 6px;">
              <tr>
                <td style="padding: 18px 20px;">
                  <div style="font-size: 11px; color: #78716c; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 4px;">Sign-in email</div>
                  <div style="font-size: 15px; color: #1c1917; font-weight: 600; font-family: 'SF Mono', Menlo, Consolas, monospace; padding: 6px 10px; background-color: #ffffff; border: 1px solid #e7e5e4; border-radius: 4px; margin-bottom: 14px;">${safeEmail}</div>

                  <div style="font-size: 11px; color: #78716c; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 4px;">New temporary password</div>
                  <div style="font-size: 15px; color: #1c1917; font-weight: 600; font-family: 'SF Mono', Menlo, Consolas, monospace; padding: 6px 10px; background-color: #ffffff; border: 1px solid #e7e5e4; border-radius: 4px; word-break: break-all;">${safePassword}</div>
                </td>
              </tr>
            </table>
          </td>
        </tr>

        <!-- Security note -->
        <tr>
          <td style="padding: 16px 28px 0;">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color: #fef3c7; border: 1px solid #fde68a; border-radius: 6px;">
              <tr>
                <td style="padding: 12px 14px;">
                  <div style="font-size: 12px; color: #92400e; line-height: 1.5;">
                    <strong>Security tip:</strong> Your previous password no longer works. After you sign in with this temporary password, the LMT will ask you to choose a new one that only you know.
                  </div>
                </td>
              </tr>
            </table>
          </td>
        </tr>

        <!-- Did-not-request note -->
        <tr>
          <td style="padding: 12px 28px 0;">
            <div style="font-size: 12px; color: #78716c; line-height: 1.5;">
              <strong>Didn't request this?</strong> If you didn't ask for a password reset, contact your administrator right away — someone may have access they shouldn't.
            </div>
          </td>
        </tr>

        <!-- CTA button -->
        <tr>
          <td align="center" style="padding: 24px 28px 8px;">
            <a href="${crmUrl}" style="display: inline-block; background-color: #d62b00; color: #ffffff; text-decoration: none; padding: 12px 28px; border-radius: 6px; font-size: 14px; font-weight: 700; letter-spacing: 0.3px;">Sign in to the LMT →</a>
          </td>
        </tr>

        <!-- Footer -->
        <tr>
          <td style="padding: 20px 28px 28px; text-align: center; color: #a8a29e; font-size: 11px;">
            You received this email because an administrator reset your password in the Bobcat of Indy LMT.
          </td>
        </tr>

      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

/**
 * Generate a strong random password. 12 characters mixing letters, digits,
 * and a couple of symbols — meets the 6-char Firebase minimum with room to
 * spare, but stays easy enough to type once from an email.
 *
 * Uses crypto.randomInt for uniformity (no modulo bias) instead of Math.random.
 */
function generateRandomPassword() {
  const crypto = require('crypto');
  // Deliberately exclude visually confusing characters (0/O, 1/l/I) so users
  // typing from an email don't fumble the reset.
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$';
  let out = '';
  for (let i = 0; i < 12; i++) {
    out += chars[crypto.randomInt(chars.length)];
  }
  return out;
}

/**
 * HTTPS Callable: admin-triggered password reset for another user.
 *
 * Flow:
 *   1. Verify caller is a signed-in admin
 *   2. Verify target user exists and isn't a system user
 *   3. Generate a fresh random password
 *   4. Update the target's Firebase Auth password via Admin SDK
 *   5. Email the target with the new password
 *   6. Return { ok: true } on success
 *
 * The admin never sees the new password — it's sent directly to the target's
 * inbox. This avoids the "admin knows every user's password" anti-pattern.
 */
//   Manual mode (Nov 2026, Erin): pass `password` and the admin sets it
//   themselves — no email; the admin shares it. Both modes set
//   users/{uid}.mustChangePassword so the user picks their own at sign-in.
exports.adminResetUserPassword = onCall(
  {
    secrets: [RESEND_API_KEY],
    region: 'us-south1'
  },
  async (request) => {
    // 1. Caller must be signed in
    if (!request.auth?.uid) {
      throw new HttpsError('unauthenticated', 'You must be signed in to reset passwords.');
    }
    const callerUid = request.auth.uid;

    // 2. Caller must be an admin
    let callerName = 'An administrator';
    try {
      const callerDoc = await db.collection('users').doc(callerUid).get();
      if (!callerDoc.exists || callerDoc.data().role !== 'admin') {
        throw new HttpsError('permission-denied', 'Only admins can reset other users\' passwords.');
      }
      callerName = callerDoc.data().name || callerDoc.data().email || 'An administrator';
    } catch (err) {
      if (err instanceof HttpsError) throw err;
      throw new HttpsError('internal', 'Failed to verify caller permissions.');
    }

    // 3. Validate inputs
    const { targetUid, password: manualPassword } = request.data || {};
    if (!targetUid || typeof targetUid !== 'string') {
      throw new HttpsError('invalid-argument', 'A target user ID is required.');
    }
    const manual = manualPassword !== undefined && manualPassword !== null;
    if (manual) {
      const problem = passwordRules.passwordProblem(manualPassword);
      if (problem) throw new HttpsError('invalid-argument', problem);
    }
    if (targetUid === callerUid) {
      throw new HttpsError('failed-precondition', 'To change your own password, sign out and use "Forgot password?" on the sign-in screen.');
    }

    // 4. Look up target user
    let targetDoc;
    try {
      targetDoc = await db.collection('users').doc(targetUid).get();
    } catch (err) {
      throw new HttpsError('internal', 'Failed to look up target user.');
    }
    if (!targetDoc.exists) {
      throw new HttpsError('not-found', 'That user no longer exists.');
    }
    const targetData = targetDoc.data();

    if (targetData.isSystem) {
      throw new HttpsError('failed-precondition', 'System users cannot have their password reset.');
    }
    if (!targetData.email && !manual) {
      throw new HttpsError('failed-precondition', 'Target user has no email on file — cannot send new password. Use "Set it myself" instead.');
    }

    // 5. Generate (or take the admin's) new password and update Firebase Auth
    const newPassword = manual ? manualPassword : generateRandomPassword();
    try {
      await admin.auth().updateUser(targetUid, { password: newPassword });
    } catch (err) {
      if (manual && err && err.code === 'auth/invalid-password') {
        throw new HttpsError('invalid-argument', 'Firebase refused that password. Try a longer one.');
      }
      console.error(`[reset-pw] Failed to update Auth password for ${targetUid}:`, err);
      throw new HttpsError('internal', 'Failed to update the user\'s password in Firebase Auth. The password was NOT changed.');
    }

    // The user chooses their own password at their next sign-in. Best effort:
    // the reset itself has already happened.
    try {
      await db.collection('users').doc(targetUid).set({
        mustChangePassword: true,
        passwordResetAt: new Date().toISOString(),
        passwordResetBy: callerUid
      }, { merge: true });
    } catch (err) {
      console.error(`[reset-pw] Password reset for ${targetUid} but could not flag mustChangePassword:`, err);
    }

    if (manual) {
      console.log(`[reset-pw] Password set manually for ${targetData.email || targetUid} by ${callerName}`);
      return { ok: true, manual: true };
    }

    // 6. Send the notification email. If email fails, we still return an error
    //    (with the new password in the body) so the admin can share it manually.
    //    The Firebase Auth password IS already changed at this point — no rolling back.
    const html = buildPasswordResetEmailHtml({
      name: targetData.name || '',
      email: targetData.email,
      password: newPassword,
      crmUrl: CRM_URL.value(),
      adminName: callerName
    });

    try {
      const resend = new Resend(RESEND_API_KEY.value());
      const result = await resend.emails.send({
        from: EMAIL_FROM.value(),
        to: targetData.email,
        subject: 'Your Bobcat of Indy LMT password has been reset',
        html
      });
      if (result.error) {
        console.error(`[reset-pw] Resend error for ${targetData.email}:`, result.error);
        // Password IS reset — surface it so admin can share manually
        throw new HttpsError('internal',
          `Password was reset, but the email could not be sent. Share this new password with ${targetData.name || targetData.email} manually: ${newPassword}`
        );
      }
      console.log(`[reset-pw] Password reset for ${targetData.email} (initiated by ${callerName})`);
      return { ok: true, emailSentTo: targetData.email };
    } catch (err) {
      if (err instanceof HttpsError) throw err;
      console.error(`[reset-pw] Failed to send reset email to ${targetData.email}:`, err);
      throw new HttpsError('internal',
        `Password was reset, but the email could not be sent. Share this new password with the user manually: ${newPassword}`
      );
    }
  }
);

/* ===================== FORGOT PASSWORD (sign-in screen) ===================== */

/**
 * The "Forgot password?" email. Sent through Resend from the LMT's verified
 * domain (Nov 2026) — Firebase's own reset email, from
 * noreply@ind-lmt.firebaseapp.com, was being quarantined by Outlook.
 */
function buildForgotPasswordEmailHtml({ name, email, link }) {
  const safeName  = escapeHtml(name || 'there');
  const safeEmail = escapeHtml(email);
  const safeLink  = escapeHtml(link);

  return `<!DOCTYPE html>
<html>
<body style="margin: 0; padding: 0; background-color: #f5f5f4; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color: #f5f5f4; padding: 24px 0;">
    <tr><td align="center">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="600" style="max-width: 600px; background-color: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 1px 3px rgba(0,0,0,0.08);">

        <!-- Header -->
        <tr>
          <td style="background-color: #1c1917; padding: 20px 28px;">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td style="padding-right: 12px;">
                  <div style="width: 36px; height: 36px; background-color: #ff3300; display: inline-block; text-align: center; line-height: 36px; font-size: 22px; font-weight: 800; color: #ffffff; border-radius: 4px;">B</div>
                </td>
                <td>
                  <div style="color: #ffffff; font-size: 17px; font-weight: 700; letter-spacing: 0.5px;">BOBCAT OF INDY</div>
                  <div style="color: #a8a29e; font-size: 11px; text-transform: uppercase; letter-spacing: 1.5px; margin-top: 1px;">LMT · Forgot password</div>
                </td>
              </tr>
            </table>
          </td>
        </tr>

        <!-- Headline -->
        <tr>
          <td style="padding: 28px 28px 12px;">
            <div style="font-size: 22px; font-weight: 700; color: #1c1917;">Choose a new password</div>
            <div style="font-size: 14px; color: #57534e; margin-top: 4px; line-height: 1.5;">Hi ${safeName}, someone asked to reset the Bobcat of Indy LMT password for <strong>${safeEmail}</strong>. Click the button below to choose a new one.</div>
          </td>
        </tr>

        <!-- CTA button -->
        <tr>
          <td align="center" style="padding: 16px 28px 8px;">
            <a href="${safeLink}" style="display: inline-block; background-color: #d62b00; color: #ffffff; text-decoration: none; padding: 12px 28px; border-radius: 6px; font-size: 14px; font-weight: 700; letter-spacing: 0.3px;">Reset my password →</a>
          </td>
        </tr>

        <!-- Expiry + fallback link -->
        <tr>
          <td style="padding: 12px 28px 0;">
            <div style="font-size: 12px; color: #78716c; line-height: 1.5;">
              The link works once and expires in about an hour. If the button doesn't work, copy this address into your browser:
            </div>
            <div style="font-size: 11px; color: #57534e; font-family: 'SF Mono', Menlo, Consolas, monospace; word-break: break-all; margin-top: 6px; padding: 8px 10px; background-color: #fafaf9; border: 1px solid #e7e5e4; border-radius: 4px;">${safeLink}</div>
          </td>
        </tr>

        <!-- Did-not-request note -->
        <tr>
          <td style="padding: 16px 28px 0;">
            <div style="font-size: 12px; color: #78716c; line-height: 1.5;">
              <strong>Didn't ask for this?</strong> You can ignore this email — your password stays the same unless you click the link.
            </div>
          </td>
        </tr>

        <!-- Footer -->
        <tr>
          <td style="padding: 20px 28px 28px; text-align: center; color: #a8a29e; font-size: 11px;">
            You received this email because "Forgot password?" was used on the Bobcat of Indy LMT sign-in screen.
          </td>
        </tr>

      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

/**
 * HTTPS Callable (no sign-in needed): "Forgot password?" on the sign-in screen.
 *
 * Always answers { ok: true } for a well-formed email — whether or not it has
 * an account, and when throttled — so the form can't be used to find out who
 * has one. Throttle: one email a minute, five an hour, per address
 * (passwordResets/{sha256(email)}, Admin SDK only; stores no address).
 * Errors only when the email genuinely couldn't be sent; the browser then
 * falls back to Firebase's own reset email.
 */
exports.requestPasswordReset = onCall(
  {
    secrets: [RESEND_API_KEY],
    region: 'us-south1'
  },
  async (request) => {
    const email = passwordRules.normalizeEmail(request.data && request.data.email);
    if (!email) throw new HttpsError('invalid-argument', 'Please enter a valid email address.');
    const masked = email.replace(/^(.).*(@.*)$/, '$1…$2');

    // 1. Throttle
    const key = require('crypto').createHash('sha256').update(email).digest('hex');
    const ref = db.collection('passwordResets').doc(key);
    let allowed = true;
    try {
      allowed = await db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        const d = passwordRules.resetRateDecision(snap.exists ? snap.data() : null, Date.now());
        if (d.allowed) tx.set(ref, d.next);
        return d.allowed;
      });
    } catch (err) {
      // Don't block a real user over the throttle store.
      console.warn(`[forgot-pw] Throttle check failed for ${masked}; sending anyway:`, err && err.message);
    }
    if (!allowed) {
      console.warn(`[forgot-pw] Throttled ${masked}`);
      return { ok: true };
    }

    // 2. Is there an account? (Silently done if not.)
    let authUser;
    try {
      authUser = await admin.auth().getUserByEmail(email);
    } catch (err) {
      if (err && err.code === 'auth/user-not-found') {
        console.warn(`[forgot-pw] No account for ${masked}`);
        return { ok: true };
      }
      console.error(`[forgot-pw] Account lookup failed for ${masked}:`, err);
      throw new HttpsError('internal', 'Could not send reset email.');
    }
    if (authUser.disabled) {
      console.warn(`[forgot-pw] Account disabled: ${masked}`);
      return { ok: true };
    }
    let name = authUser.displayName || '';
    try {
      const profile = await db.collection('users').doc(authUser.uid).get();
      if (profile.exists) {
        if (profile.data().isSystem) return { ok: true };
        name = profile.data().name || name;
      }
    } catch (err) {
      console.warn(`[forgot-pw] Could not read the profile for ${masked}:`, err && err.message);
    }

    // 3. The reset link. Ask for a "Continue" back to the LMT; if that domain
    //    isn't on Firebase Auth's authorized list, send the plain link.
    let link;
    try {
      link = await admin.auth().generatePasswordResetLink(email, { url: CRM_URL.value() });
    } catch (err) {
      console.warn(`[forgot-pw] Reset link with continue URL refused (${err && err.code}); using the plain link`);
      try {
        link = await admin.auth().generatePasswordResetLink(email);
      } catch (err2) {
        console.error(`[forgot-pw] Could not create a reset link for ${masked}:`, err2);
        throw new HttpsError('internal', 'Could not send reset email.');
      }
    }

    // 4. Send it.
    try {
      const resend = new Resend(RESEND_API_KEY.value());
      const result = await resend.emails.send({
        from: EMAIL_FROM.value(),
        to: email,
        subject: 'Reset your Bobcat of Indy LMT password',
        html: buildForgotPasswordEmailHtml({ name, email, link })
      });
      if (result && result.error) {
        console.error(`[forgot-pw] Resend error for ${masked}:`, result.error);
        throw new HttpsError('internal', 'Could not send reset email.');
      }
    } catch (err) {
      if (err instanceof HttpsError) throw err;
      console.error(`[forgot-pw] Failed to send reset email to ${masked}:`, err);
      throw new HttpsError('internal', 'Could not send reset email.');
    }
    console.log(`[forgot-pw] Reset email sent to ${masked}`);
    return { ok: true };
  }
);

/* ===================== BULK REASSIGNMENT (USER DELETION) ===================== */

/**
 * Build the HTML body for the bulk-reassignment summary email.
 * Sent to a single rep when many leads are reassigned to them at once (e.g. user deletion).
 */
function buildBulkReassignmentEmailHtml({ rep, leads, deletedUserName, crmUrl }) {
  const repName = escapeHtml(rep.name || 'there');
  const fromName = escapeHtml(deletedUserName || 'A user');
  const count = leads.length;
  const countLabel = count === 1 ? 'lead' : 'leads';
  const myLeadsUrl = `${crmUrl}?view=my-open`;

  // Build a compact rows table (cap at 10 visible leads)
  const visibleLeads = leads.slice(0, 10);
  const overflow = count - visibleLeads.length;

  const leadRows = visibleLeads.map(l => {
    const name   = escapeHtml(l.customerName || 'Unnamed');
    const status = escapeHtml(l.status || 'New');
    const branch = escapeHtml(l.branch || '—');
    const company = escapeHtml(l.companyName || '');
    return `<tr>
      <td style="padding: 8px 12px; border-bottom: 1px solid #f1f5f9; font-size: 13px; color: #1c1917; font-weight: 600;">${name}${company ? `<div style="font-size: 11px; font-weight: 400; color: #78716c;">${company}</div>` : ''}</td>
      <td style="padding: 8px 12px; border-bottom: 1px solid #f1f5f9; font-size: 12px; color: #57534e;">${status}</td>
      <td style="padding: 8px 12px; border-bottom: 1px solid #f1f5f9; font-size: 12px; color: #57534e;">${branch}</td>
    </tr>`;
  }).join('');

  return `<!DOCTYPE html>
<html>
<body style="margin: 0; padding: 0; background-color: #f5f5f4; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color: #f5f5f4; padding: 24px 0;">
    <tr><td align="center">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="600" style="max-width: 600px; background-color: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 1px 3px rgba(0,0,0,0.08);">

        <!-- Header -->
        <tr>
          <td style="background-color: #1c1917; padding: 20px 28px;">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td style="padding-right: 12px;">
                  <div style="width: 36px; height: 36px; background-color: #ff3300; display: inline-block; text-align: center; line-height: 36px; font-size: 22px; font-weight: 800; color: #ffffff; border-radius: 4px;">B</div>
                </td>
                <td>
                  <div style="color: #ffffff; font-size: 17px; font-weight: 700; letter-spacing: 0.5px;">BOBCAT OF INDY</div>
                  <div style="color: #a8a29e; font-size: 11px; text-transform: uppercase; letter-spacing: 1.5px; margin-top: 1px;">LMT · Leads reassigned</div>
                </td>
              </tr>
            </table>
          </td>
        </tr>

        <!-- Headline -->
        <tr>
          <td style="padding: 28px 28px 12px;">
            <div style="font-size: 22px; font-weight: 700; color: #1c1917;">${count} ${countLabel} reassigned to you</div>
            <div style="font-size: 14px; color: #57534e; margin-top: 4px; line-height: 1.5;">Hi ${repName}, ${fromName} was removed from the LMT, and their ${count} ${countLabel} ${count === 1 ? 'has' : 'have'} been reassigned to you.</div>
          </td>
        </tr>

        <!-- Leads table -->
        <tr>
          <td style="padding: 0 28px;">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color: #fafaf9; border: 1px solid #e7e5e4; border-radius: 6px; overflow: hidden;">
              <thead>
                <tr style="background-color: #f5f5f4;">
                  <th align="left" style="padding: 10px 12px; font-size: 10px; color: #78716c; text-transform: uppercase; letter-spacing: 1px; font-weight: 700;">Customer</th>
                  <th align="left" style="padding: 10px 12px; font-size: 10px; color: #78716c; text-transform: uppercase; letter-spacing: 1px; font-weight: 700;">Status</th>
                  <th align="left" style="padding: 10px 12px; font-size: 10px; color: #78716c; text-transform: uppercase; letter-spacing: 1px; font-weight: 700;">Branch</th>
                </tr>
              </thead>
              <tbody>
                ${leadRows}
              </tbody>
            </table>
            ${overflow > 0 ? `<div style="text-align: center; font-size: 12px; color: #78716c; padding: 10px 0;">… and ${overflow} more</div>` : ''}
          </td>
        </tr>

        <!-- CTA button -->
        <tr>
          <td align="center" style="padding: 24px 28px 8px;">
            <a href="${myLeadsUrl}" style="display: inline-block; background-color: #d62b00; color: #ffffff; text-decoration: none; padding: 12px 28px; border-radius: 6px; font-size: 14px; font-weight: 700; letter-spacing: 0.3px;">View My Leads →</a>
          </td>
        </tr>

        <!-- Footer -->
        <tr>
          <td style="padding: 20px 28px 28px; text-align: center; color: #a8a29e; font-size: 11px;">
            You received this email because an administrator reassigned leads to you in the Bobcat of Indy LMT.
          </td>
        </tr>

      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

/**
 * HTTPS Callable: bulk-reassign all of one user's leads to another user.
 * Called when an admin deletes a user who has assigned leads.
 *
 * Inputs:
 *   fromUserId       — the user being removed
 *   toUserId         — who inherits the leads ('u_1' for Unassigned, or a real user UID)
 *   deletedUserName  — display name of the deleted user (for the email body)
 *
 * Returns: { ok: true, reassigned: number }
 *
 * Side effects:
 *   - All leads where assignedTo === fromUserId are updated atomically (in batches of 400).
 *   - A "bulkReassignment: true" marker is added to each lead's history so the per-lead
 *     assignment trigger skips its email.
 *   - A SINGLE summary email is sent to the inheriting rep (unless toUserId is u_1).
 */
exports.reassignUserLeads = onCall(
  {
    secrets: [RESEND_API_KEY],
    region: 'us-south1'
  },
  async (request) => {
    // Caller must be signed in
    if (!request.auth?.uid) {
      throw new HttpsError('unauthenticated', 'You must be signed in.');
    }

    // Caller must be an admin or department manager
    const callerDoc = await db.collection('users').doc(request.auth.uid).get();
    if (!callerDoc.exists || callerDoc.data().role !== 'admin') {
      throw new HttpsError('permission-denied', 'Only admins can reassign leads.');
    }

    // Validate input
    const { fromUserId, toUserId, deletedUserName, mode = 'delete' } = request.data || {};
    if (!fromUserId || typeof fromUserId !== 'string') {
      throw new HttpsError('invalid-argument', 'fromUserId is required.');
    }
    if (!toUserId || typeof toUserId !== 'string') {
      throw new HttpsError('invalid-argument', 'toUserId is required.');
    }
    if (fromUserId === toUserId) {
      throw new HttpsError('invalid-argument', 'Cannot reassign leads to the same user.');
    }

    // Find all leads currently assigned to the user being removed
    const snap = await db.collection('leads').where('assignedTo', '==', fromUserId).get();
    if (snap.empty) {
      return { ok: true, reassigned: 0 };
    }

    const now = new Date().toISOString();
    const reasonText = mode === 'loa'
      ? `${deletedUserName || 'User'} on Leave of Absence`
      : `${deletedUserName || 'User'} was removed from the LMT`;

    const reassignmentEvent = {
      id: uid('h'),
      type: 'assignment_change',
      timestamp: now,
      actor: request.auth.uid,
      fromUser: fromUserId,
      toUser: toUserId,
      bulkReassignment: true,
      mode,  // 'delete' or 'loa' — used by the LOA-return flow to find restorable leads
      reason: reasonText
    };

    // Process in chunks of 400 to stay safely under Firestore's 500-document batch limit
    const CHUNK_SIZE = 400;
    const docs = snap.docs;
    const reassignedLeads = [];

    for (let i = 0; i < docs.length; i += CHUNK_SIZE) {
      const chunk = docs.slice(i, i + CHUNK_SIZE);
      const batch = db.batch();
      chunk.forEach(doc => {
        const data = doc.data();
        batch.update(doc.ref, {
          assignedTo: toUserId,
          dateAssigned: now,
          history: admin.firestore.FieldValue.arrayUnion(reassignmentEvent)
        });
        reassignedLeads.push({ id: doc.id, ...data });
      });
      await batch.commit();
    }

    console.log(`[bulk-reassign] Moved ${reassignedLeads.length} leads from ${fromUserId} to ${toUserId}`);

    // Send summary email — unless reassigning to the Unassigned pseudo-user
    if (toUserId !== 'u_1') {
      try {
        const toUserDoc = await db.collection('users').doc(toUserId).get();
        if (toUserDoc.exists) {
          const toUser = toUserDoc.data();
          if (toUser.email) {
            const html = buildBulkReassignmentEmailHtml({
              rep: toUser,
              leads: reassignedLeads,
              deletedUserName,
              crmUrl: CRM_URL.value()
            });
            const count = reassignedLeads.length;
            const subject = `${count} lead${count === 1 ? '' : 's'} reassigned to you`;

            const resend = new Resend(RESEND_API_KEY.value());
            const result = await resend.emails.send({
              from: EMAIL_FROM.value(),
              to: toUser.email,
              subject,
              html
            });
            if (result.error) {
              console.error(`[bulk-reassign] Resend error for ${toUser.email}:`, result.error);
            } else {
              console.log(`[bulk-reassign] Summary email sent to ${toUser.email} for ${count} leads`);
            }
          } else {
            console.log(`[bulk-reassign] User ${toUserId} has no email — skipping summary`);
          }
        } else {
          console.log(`[bulk-reassign] No user profile for ${toUserId} — skipping summary`);
        }
      } catch (err) {
        // Email failure doesn't roll back the reassignment — leads were already moved
        console.error(`[bulk-reassign] Failed to send summary email:`, err);
      }
    }

    return { ok: true, reassigned: reassignedLeads.length };
  }
);

/* ===================== LOA RETURN — restore leads to a user coming back ===================== */

/**
 * Build the HTML body for the "welcome back from LOA" email — sent to a returning user
 * when an admin elects to reassign their pre-leave leads back to them.
 */
function buildLoaReturnEmailHtml({ rep, leads, crmUrl }) {
  const repName = escapeHtml(rep.name || 'there');
  const count = leads.length;
  const countLabel = count === 1 ? 'lead' : 'leads';
  const myLeadsUrl = `${crmUrl}?view=my-open`;

  const visibleLeads = leads.slice(0, 10);
  const overflow = count - visibleLeads.length;

  const leadRows = visibleLeads.map(l => {
    const name   = escapeHtml(l.customerName || 'Unnamed');
    const status = escapeHtml(l.status || 'New');
    const branch = escapeHtml(l.branch || '—');
    const company = escapeHtml(l.companyName || '');
    return `<tr>
      <td style="padding: 8px 12px; border-bottom: 1px solid #f1f5f9; font-size: 13px; color: #1c1917; font-weight: 600;">${name}${company ? `<div style="font-size: 11px; font-weight: 400; color: #78716c;">${company}</div>` : ''}</td>
      <td style="padding: 8px 12px; border-bottom: 1px solid #f1f5f9; font-size: 12px; color: #57534e;">${status}</td>
      <td style="padding: 8px 12px; border-bottom: 1px solid #f1f5f9; font-size: 12px; color: #57534e;">${branch}</td>
    </tr>`;
  }).join('');

  return `<!DOCTYPE html>
<html>
<body style="margin: 0; padding: 0; background-color: #f5f5f4; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color: #f5f5f4; padding: 24px 0;">
    <tr><td align="center">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="600" style="max-width: 600px; background-color: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 1px 3px rgba(0,0,0,0.08);">
        <tr>
          <td style="background-color: #1c1917; padding: 20px 28px;">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td style="padding-right: 12px;">
                  <div style="width: 36px; height: 36px; background-color: #ff3300; display: inline-block; text-align: center; line-height: 36px; font-size: 22px; font-weight: 800; color: #ffffff; border-radius: 4px;">B</div>
                </td>
                <td>
                  <div style="color: #ffffff; font-size: 17px; font-weight: 700; letter-spacing: 0.5px;">BOBCAT OF INDY</div>
                  <div style="color: #a8a29e; font-size: 11px; text-transform: uppercase; letter-spacing: 1.5px; margin-top: 1px;">LMT · Welcome back</div>
                </td>
              </tr>
            </table>
          </td>
        </tr>

        <tr>
          <td style="padding: 28px 28px 12px;">
            <div style="font-size: 22px; font-weight: 700; color: #1c1917;">Welcome back, ${repName}</div>
            <div style="font-size: 14px; color: #57534e; margin-top: 4px; line-height: 1.5;">Your ${count} pre-leave ${countLabel} ${count === 1 ? 'has' : 'have'} been restored to you. You're back in the lead assignment rotation as of now.</div>
          </td>
        </tr>

        <tr>
          <td style="padding: 0 28px;">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color: #fafaf9; border: 1px solid #e7e5e4; border-radius: 6px; overflow: hidden;">
              <thead>
                <tr style="background-color: #f5f5f4;">
                  <th align="left" style="padding: 10px 12px; font-size: 10px; color: #78716c; text-transform: uppercase; letter-spacing: 1px; font-weight: 700;">Customer</th>
                  <th align="left" style="padding: 10px 12px; font-size: 10px; color: #78716c; text-transform: uppercase; letter-spacing: 1px; font-weight: 700;">Status</th>
                  <th align="left" style="padding: 10px 12px; font-size: 10px; color: #78716c; text-transform: uppercase; letter-spacing: 1px; font-weight: 700;">Branch</th>
                </tr>
              </thead>
              <tbody>${leadRows}</tbody>
            </table>
            ${overflow > 0 ? `<div style="text-align: center; font-size: 12px; color: #78716c; padding: 10px 0;">… and ${overflow} more</div>` : ''}
          </td>
        </tr>

        <tr>
          <td align="center" style="padding: 24px 28px 8px;">
            <a href="${myLeadsUrl}" style="display: inline-block; background-color: #d62b00; color: #ffffff; text-decoration: none; padding: 12px 28px; border-radius: 6px; font-size: 14px; font-weight: 700; letter-spacing: 0.3px;">View My Leads →</a>
          </td>
        </tr>

        <tr>
          <td style="padding: 20px 28px 28px; text-align: center; color: #a8a29e; font-size: 11px;">
            You received this email because you were returned from Leave of Absence in the Bobcat of Indy LMT.
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

/**
 * HTTPS Callable: when a user returns from LOA, this function finds the leads that
 * were bulk-reassigned away from them (mode='loa') AND are still assigned to the
 * interim assignee from that LOA event, then moves them all back to the returning user.
 *
 * Leads that have been intentionally moved elsewhere since the LOA started are NOT
 * pulled back — admins or other reps may have made deliberate reassignments that
 * shouldn't be undone.
 */
exports.restoreLoaLeadsForUser = onCall(
  {
    secrets: [RESEND_API_KEY],
    region: 'us-south1'
  },
  async (request) => {
    if (!request.auth?.uid) {
      throw new HttpsError('unauthenticated', 'You must be signed in.');
    }
    const callerDoc = await db.collection('users').doc(request.auth.uid).get();
    if (!callerDoc.exists || callerDoc.data().role !== 'admin') {
      throw new HttpsError('permission-denied', 'Only admins can restore LOA leads.');
    }

    const { userId } = request.data || {};
    if (!userId || typeof userId !== 'string') {
      throw new HttpsError('invalid-argument', 'userId is required.');
    }

    // Scan all leads — Firestore can't query nested array fields, so we filter in memory.
    // For small/medium CRMs this is fine (sub-second on a few thousand leads).
    const snap = await db.collection('leads').get();
    const matches = [];
    snap.docs.forEach(doc => {
      const lead = doc.data();
      const history = lead.history || [];
      // Find the most recent LOA-mode bulk reassignment from this user
      const loaEvent = [...history].reverse().find(h =>
        h.type === 'assignment_change' &&
        h.bulkReassignment &&
        h.fromUser === userId &&
        h.mode === 'loa'
      );
      if (!loaEvent) return;
      // Only restore if the lead is STILL with the interim assignee from that LOA event.
      // If it's been moved since (intentional reassignment), leave it alone.
      if (lead.assignedTo !== loaEvent.toUser) return;
      matches.push({ id: doc.id, data: lead });
    });

    if (matches.length === 0) {
      return { ok: true, restored: 0 };
    }

    const now = new Date().toISOString();
    const restoreEvent = {
      id: uid('h'),
      type: 'assignment_change',
      timestamp: now,
      actor: request.auth.uid,
      toUser: userId,
      bulkReassignment: true,
      mode: 'loa_return',
      reason: 'Returned from Leave of Absence'
    };

    // Batch updates (chunks of 400 to stay under Firestore's 500 limit)
    const CHUNK_SIZE = 400;
    for (let i = 0; i < matches.length; i += CHUNK_SIZE) {
      const chunk = matches.slice(i, i + CHUNK_SIZE);
      const batch = db.batch();
      chunk.forEach(({ id }) => {
        batch.update(db.collection('leads').doc(id), {
          assignedTo: userId,
          dateAssigned: now,
          history: admin.firestore.FieldValue.arrayUnion(restoreEvent)
        });
      });
      await batch.commit();
    }

    console.log(`[loa-return] Restored ${matches.length} leads to user ${userId}`);

    // Welcome-back email to the returning user
    try {
      const userDoc = await db.collection('users').doc(userId).get();
      if (userDoc.exists) {
        const user = userDoc.data();
        if (user.email) {
          const html = buildLoaReturnEmailHtml({
            rep: user,
            leads: matches.map(m => m.data),
            crmUrl: CRM_URL.value()
          });
          const count = matches.length;
          const subject = `Welcome back — ${count} lead${count === 1 ? '' : 's'} restored to you`;
          const resend = new Resend(RESEND_API_KEY.value());
          const result = await resend.emails.send({
            from: EMAIL_FROM.value(),
            to: user.email,
            subject,
            html
          });
          if (result.error) {
            console.error(`[loa-return] Resend error for ${user.email}:`, result.error);
          } else {
            console.log(`[loa-return] Welcome-back email sent to ${user.email}`);
          }
        }
      }
    } catch (err) {
      console.error('[loa-return] Email step failed (leads were still restored):', err);
    }

    return { ok: true, restored: matches.length };
  }
);

/* ===================== HEALTH CHECK ===================== */

/* ===================== DAILY REMINDERS ===================== */
// Weekday mornings (Indianapolis time): each rep gets one email listing
//   - their assigned leads still in New (make contact), and
//   - their deals completed 30 days ago (send the customer a follow-up).
// Rules in reminderRules.js. Either list can be switched off in Settings →
// Notifications (notifications.contactRemindersEnabled / followUpRemindersEnabled).
function buildReminderEmailHtml({ repName, sections, crmUrl }) {
  const block = (sec) => `
        <tr><td style="padding: 18px 28px 6px;">
          <div style="font-size: 16px; font-weight: 700; color: #1c1917;">${escapeHtml(sec.title)}</div>
          <div style="font-size: 13px; color: #57534e; margin-top: 2px;">${escapeHtml(sec.intro)}</div>
        </td></tr>
        ${sec.rows.map(r => `<tr><td style="padding: 6px 28px;">
          <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color: #fafaf9; border: 1px solid #e7e5e4; border-radius: 6px;">
            <tr><td style="padding: 10px 14px;">
              <a href="${r.url}" style="font-size: 14px; font-weight: 600; color: #1c1917; text-decoration: none;">${escapeHtml(r.name)}</a>
              <div style="font-size: 12px; color: #78716c; margin-top: 2px;">${escapeHtml(r.sub)}</div>
            </td></tr>
          </table>
        </td></tr>`).join('')}`;
  return `<!DOCTYPE html>
<html><body style="margin: 0; padding: 0; background-color: #f5f5f4; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color: #f5f5f4; padding: 24px 0;">
    <tr><td align="center">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="600" style="max-width: 600px; background-color: #ffffff; border-radius: 8px; overflow: hidden;">
        <tr><td style="background-color: #1c1917; padding: 20px 28px;">
          <div style="color: #ffffff; font-size: 17px; font-weight: 700; letter-spacing: 0.5px;">BOBCAT OF INDY</div>
          <div style="color: #a8a29e; font-size: 11px; text-transform: uppercase; letter-spacing: 1.5px; margin-top: 1px;">LMT · Daily reminder</div>
        </td></tr>
        <tr><td style="padding: 24px 28px 0;">
          <div style="font-size: 20px; font-weight: 700; color: #1c1917;">Good morning, ${escapeHtml(repName || 'there')}</div>
        </td></tr>
        ${sections.map(block).join('')}
        <tr><td align="center" style="padding: 22px 28px 8px;">
          <a href="${crmUrl}" style="display: inline-block; background-color: #d62b00; color: #ffffff; text-decoration: none; padding: 12px 28px; border-radius: 6px; font-weight: 600; font-size: 14px;">Open the LMT</a>
        </td></tr>
        <tr><td style="padding: 16px 28px 26px; text-align: center; color: #a8a29e; font-size: 11px;">
          Leads stop appearing here once they leave New. Follow-up reminders are sent once per deal.
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
}

exports.dailyLeadReminders = onSchedule(
  {
    schedule: '0 8 * * 1-5',
    timeZone: 'America/Indiana/Indianapolis',
    region: 'us-central1',
    secrets: [RESEND_API_KEY]
  },
  async () => {
    const now = Date.now();
    const config = await getAppConfig();
    const notif = config.notifications || {};
    // Off unless switched on (Derek, Nov 2026: "no more emails" — reminders
    // live in Follow Ups). Settings → Notifications → Daily Reminder Emails.
    if (notif.dailyReminderEmails !== true) { console.log('[reminders] Daily reminder emails are off (Follow Ups has them)'); return; }
    const contactOn = notif.contactRemindersEnabled !== false;
    const followOn = notif.followUpRemindersEnabled !== false;
    const datesOn = notif.followUpDateRemindersEnabled !== false;
    if (!contactOn && !followOn && !datesOn) { console.log('[reminders] All reminders switched off in Settings'); return; }
    const today = indyToday(now);

    const load = async (status) => (await db.collection('leads').where('status', '==', status).get())
      .docs.map(d => ({ id: d.id, ...d.data() }));
    const uncontacted = contactOn ? (await load('New')).filter(l => needsContactReminder(l, now)) : [];
    const followUps = followOn ? (await load('Completed')).filter(l => needsFollowUpReminder(l, now)) : [];
    // Follow-up dates reps set on leads ("call back Tuesday"), due today or earlier.
    const datesDue = datesOn ? (await db.collection('leads').where('followUp.date', '<=', today).get())
      .docs.map(d => ({ id: d.id, ...d.data() })).filter(l => followUpDateDue(l, today)) : [];

    const contactBy = groupByAssignee(uncontacted);
    const followBy = groupByAssignee(followUps);
    const datesBy = groupByAssignee(datesDue);
    const reps = [...new Set([...Object.keys(datesBy), ...Object.keys(contactBy), ...Object.keys(followBy)])];
    if (!reps.length) { console.log('[reminders] Nothing to remind anyone about'); return; }

    const crm = CRM_URL.value();
    const link = (id) => `${crm}?lead=${encodeURIComponent(id)}`;
    const resend = new Resend(RESEND_API_KEY.value());
    let sent = 0;
    for (const repId of reps) {
      let rep;
      try {
        const doc = await db.collection('users').doc(repId).get();
        rep = doc.exists ? doc.data() : null;
      } catch (err) { console.error('[reminders] user lookup failed', repId, err); }
      if (!rep || !rep.email || rep.onLeaveOfAbsence) { console.log(`[reminders] Skipping ${repId} — no email or on leave`); continue; }

      const sections = [];
      const fd = datesBy[repId] || [];
      if (fd.length) sections.push({
        title: `Follow-ups due (${fd.length})`,
        intro: 'Follow-up dates you set on these leads.',
        rows: fd.map(l => ({
          name: l.customerName || l.companyName || 'Unnamed lead',
          sub: [l.followUp.note, l.phone, l.followUp.date < today ? `was due ${l.followUp.date}` : 'due today'].filter(Boolean).join(' · '),
          url: link(l.id)
        }))
      });
      const c = contactBy[repId] || [];
      if (c.length) sections.push({
        title: `Make contact (${c.length})`,
        intro: c.length === 1 ? 'This lead is assigned to you and still in New.' : 'These leads are assigned to you and still in New.',
        rows: c.map(l => ({
          name: l.customerName || l.companyName || 'Unnamed lead',
          sub: [l.companyName && l.customerName ? l.companyName : '', l.phone, l.contactEmail,
                `assigned ${daysSince(l.dateAssigned || l.createdDate, now)} day(s) ago`].filter(Boolean).join(' · '),
          url: link(l.id)
        }))
      });
      const f = followBy[repId] || [];
      if (f.length) sections.push({
        title: `30-day check-in (${f.length})`,
        intro: 'These deals were completed about 30 days ago — a good time to check in with the customer.',
        rows: f.map(l => ({
          name: l.customerName || l.companyName || 'Unnamed lead',
          sub: [l.salesRequest && l.salesRequest.model, l.phone, l.contactEmail,
                `completed ${fmtDateTime(new Date(completedAtOf(l)).toISOString())}`].filter(Boolean).join(' · '),
          url: link(l.id)
        }))
      });
      const subject = [fd.length ? `${fd.length} follow-up date${fd.length === 1 ? '' : 's'}` : '', c.length ? `${c.length} lead${c.length === 1 ? '' : 's'} to contact` : '', f.length ? `${f.length} 30-day check-in${f.length === 1 ? '' : 's'}` : '']
        .filter(Boolean).join(' · ');
      try {
        const result = await resend.emails.send({
          from: EMAIL_FROM.value(), to: rep.email, subject: `Reminder: ${subject}`,
          html: buildReminderEmailHtml({ repName: rep.name, sections, crmUrl: crm })
        });
        if (result.error) { console.error(`[reminders] Resend error for ${rep.email}:`, result.error); continue; }
        sent++;
        // Follow-ups are sent once per deal.
        for (const l of f) {
          await db.collection('leads').doc(l.id).update({ followUpReminderSentAt: new Date(now).toISOString() });
        }
      } catch (err) {
        console.error(`[reminders] Failed for ${rep.email}:`, err);
      }
    }
    console.log(`[reminders] Sent ${sent} reminder email(s): ${datesDue.length} follow-up date(s), ${uncontacted.length} uncontacted lead(s), ${followUps.length} 30-day follow-up(s)`);
  }
);

/* ===================== SELF-REPAIR LOOP ===================== */
// See CLAUDE.md → "Self-repair loop". Detect (client reports, the console.error
// hook above, the hourly health check) → triage (fingerprint, ignore noise) →
// hand off (GitHub issue; `auto-repair` starts the AI agent, capped per day;
// configuration problems get `needs-human`) → verify (quiet for a week closes
// the issue, a recurrence reopens it).

// The app writes a raw crash report; this folds it into incidents/{fingerprint}
// and deletes the raw report.
exports.onErrorReportCreate = onDocumentCreated(
  { document: 'errorReports/{reportId}', region: 'us-south1' },
  async (event) => {
    const snap = event.data;
    if (!snap) return;
    const r = snap.data() || {};
    try {
      const message = String(r.message || '').slice(0, 2000);
      const stack = String(r.stack || '').slice(0, 8000);
      if (!message || selfRepair.isNoise(message, stack)) return;
      await recordIncident({
        source: 'client', tag: String(r.kind || '').slice(0, 40), message, stack,
        extra: { build: String(r.build || '').slice(0, 64), view: String(r.view || '').slice(0, 80), lastUserId: String(r.userId || '').slice(0, 128) }
      });
    } catch (err) {
      originalConsoleError('[self-repair] Could not record client report:', err);
    } finally {
      await snap.ref.delete().catch(() => {});
    }
  }
);

async function probeFunction(probe) {
  const projectId = process.env.GCLOUD_PROJECT || process.env.GCP_PROJECT || 'ind-lmt';
  const url = selfRepair.probeUrl(probe, projectId);
  const label = `${probe.name} can be reached`;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15000);
    const res = await fetch(url, probe.method === 'GET' ? { signal: ctrl.signal } : {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data: {} }), signal: ctrl.signal
    });
    clearTimeout(timer);
    const body = await res.text();
    const r = probe.kind === 'callable'
      ? selfRepair.callableProbeResult(res.status, res.headers.get('content-type'), body)
      : selfRepair.httpProbeResult(res.status, res.headers.get('content-type'), body);
    return { id: `fn-${probe.name}`, group: 'Functions', label, ok: r.ok, severity: 'error',
      detail: r.ok ? '' : `${probe.name} answered HTTP ${res.status} (${r.problem}).`,
      fix: r.ok ? '' : (selfRepair.FIX_FOR[r.problem] || selfRepair.FIX_FOR['unexpected-response'])(probe.name, probe.region) };
  } catch (err) {
    return { id: `fn-${probe.name}`, group: 'Functions', label, ok: false, severity: 'error',
      detail: `Could not reach ${probe.name}: ${err.message}`, fix: selfRepair.FIX_FOR['unexpected-response'](probe.name, probe.region) };
  }
}

async function checkEmailDomain() {
  const from = EMAIL_FROM.value();
  const domain = (from.match(/@([^>\s]+)/) || [])[1] || '';
  const base = { id: 'email-domain', group: 'Email', label: `Sending domain ${domain || '(none)'} is verified in Resend`, severity: 'error' };
  try {
    const res = await fetch('https://api.resend.com/domains', { headers: { Authorization: `Bearer ${RESEND_API_KEY.value()}` } });
    const body = await res.json().catch(() => ({}));
    // A "sending access" key can't list domains — not a fault, just unknowable.
    if (res.status === 401 && /restricted/i.test(JSON.stringify(body))) return { ...base, ok: true, skipped: true, detail: 'The Resend key can only send, so the domain could not be checked.' };
    if (res.status === 401 || res.status === 403) return { ...base, ok: false, detail: 'Resend rejected the API key.', fix: 'Create a new key in Resend and run `firebase functions:secrets:set RESEND_API_KEY`, then redeploy functions.' };
    if (!res.ok) return { ...base, ok: false, severity: 'warning', detail: `Resend answered HTTP ${res.status}.` };
    const d = (body.data || []).find(x => x.name === domain);
    if (!d) return { ...base, ok: false, detail: `${domain} is not set up in Resend, so every email fails.`, fix: `Add ${domain} in Resend → Domains and add its DNS records, or change EMAIL_FROM in functions/.env.ind-lmt.` };
    if (d.status !== 'verified') return { ...base, ok: false, detail: `${domain} is "${d.status}" in Resend.`, fix: 'Check the DNS records in Resend → Domains.' };
    return { ...base, ok: true, detail: '' };
  } catch (err) {
    return { ...base, ok: false, severity: 'warning', detail: `Could not reach Resend: ${err.message}` };
  }
}

function githubToken() {
  try { const t = (GITHUB_ISSUES_TOKEN.value() || '').trim(); return t.length > 10 ? t : ''; } catch { return ''; }
}

async function github(method, path, body) {
  const res = await fetch(`https://api.github.com/repos/${GITHUB_REPO}${path}`, {
    method,
    headers: { Authorization: `Bearer ${githubToken()}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'ind-lmt-self-repair', 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`GitHub ${method} ${path}: HTTP ${res.status} ${data.message || ''}`);
  return data;
}

// Turn open incidents into GitHub issues, close quiet ones, reopen ones that came back.
async function processIncidents({ failingHealthIds, now }) {
  const today = indyToday(now);
  const stateRef = db.collection('selfRepair').doc('state');
  const state = (await stateRef.get()).data() || {};
  const canFile = !!githubToken();
  const snap = await db.collection('incidents').where('status', '==', 'open').get();
  const summary = { filed: 0, aiFiled: 0, resolved: 0, reopened: 0, skipped: canFile ? 0 : snap.size };
  const alerts = []; // code errors for the "new errors" email (errorAlertKind)
  let aiToday = state.day === today ? (state.aiIssuesFiled || 0) : 0;

  for (const doc of snap.docs) {
    const inc = { id: doc.id, ...doc.data() };
    const { action, ai } = selfRepair.incidentAction(inc, { day: today, aiIssuesFiled: aiToday }, today, now, { failingHealthIds });
    const alertKind = selfRepair.errorAlertKind(inc, action);
    try {
      if (action === 'resolve') {
        if (canFile && inc.issueNumber) {
          await github('POST', `/issues/${inc.issueNumber}/comments`, { body: inc.source === 'health' ? 'The health check passes again — closing.' : `No new occurrences for ${selfRepair.RESOLVE_AFTER_DAYS} days — closing. It reopens automatically if the error comes back.` });
          await github('PATCH', `/issues/${inc.issueNumber}`, { state: 'closed', state_reason: 'completed' });
        }
        await doc.ref.update({ status: 'resolved', resolvedAt: new Date(now).toISOString(), reopened: false });
        summary.resolved++;
      } else if (action === 'reopen' && canFile) {
        await github('PATCH', `/issues/${inc.issueNumber}`, { state: 'open' });
        await github('POST', `/issues/${inc.issueNumber}/comments`, { body: `This came back (${inc.count} occurrences in total, last ${inc.lastSeen}). The earlier fix didn't hold.` });
        await doc.ref.update({ reopened: false });
        summary.reopened++;
        if (alertKind) alerts.push({ ...inc, alertKind });
      } else if (action === 'file' && canFile) {
        const labels = ai ? ['auto-repair'] : (inc.kind === 'config' ? ['needs-human'] : ['auto-error']);
        const issue = await github('POST', '/issues', { title: selfRepair.issueTitle(inc), body: selfRepair.issueBody(inc, { ai }), labels });
        await doc.ref.update({ issueNumber: issue.number, issueUrl: issue.html_url, issueFiledAt: new Date(now).toISOString(), sentToAgent: !!ai });
        summary.filed++;
        if (ai) { aiToday++; summary.aiFiled++; }
        Object.assign(inc, { issueNumber: issue.number, issueUrl: issue.html_url, sentToAgent: !!ai });
      }
      // Email about it even when GitHub filing is off or failed.
      if (alertKind && action === 'file') {
        await doc.ref.update({ alertedAt: new Date(now).toISOString() });
        alerts.push({ ...inc, alertKind, sentToAgent: !!(canFile && ai) });
      }
    } catch (err) {
      originalConsoleError(`[self-repair] ${action} failed for ${inc.id}:`, err.message);
    }
  }
  await stateRef.set({ day: today, aiIssuesFiled: aiToday, lastRunAt: new Date(now).toISOString() }, { merge: true });
  return { ...summary, alerts };
}

async function runHealthCheck({ trigger }) {
  const now = Date.now();
  const config = await getAppConfig();
  const users = (await db.collection('users').get()).docs.map(d => ({ id: d.id, ...d.data() }));

  const checks = [];
  checks.push(...await Promise.all(selfRepair.PROBES.map(probeFunction)));
  checks.push(await checkEmailDomain());
  const problems = selfRepair.configChecks(config, users);
  for (const p of problems) checks.push({ id: `cfg-${p.id}`, group: 'Settings', label: p.title, ok: false, severity: p.severity, detail: p.detail, fix: '' });
  if (!problems.length) checks.push({ id: 'cfg-ok', group: 'Settings', label: 'Settings and lead routing look complete', ok: true, severity: 'warning', detail: '' });
  // Telematics: once a WIP address is set, the report must keep arriving —
  // without it nothing completes and bumps pause.
  try {
    const tset = await telematicsSettingsDoc();
    if (tset.wip && tset.wip.inboxAddress) {
      const st = await db.collection('telematicsWip').doc('status').get();
      const s = st.exists ? st.data() : {};
      const last = s.lastGood && s.lastGood.receivedAt;
      const hrs = telematicsWip.followUpSettings(tset).wipStaleHours;
      const fresh = !!last && (now - new Date(last).getTime()) <= hrs * 3600e3;
      checks.push({ id: 'telematics-wip', group: 'Telematics', label: `The WIP report arrived in the last ${hrs} hours`, ok: fresh, severity: 'warning',
        detail: fresh ? '' : `${last ? `Last report ${fmtDateTime(last)}.` : 'No WIP report has been received yet.'}${s.lastAttempt && s.lastAttempt.status !== 'ok' ? ` Last attempt: ${s.lastAttempt.reason || s.lastAttempt.status}.` : ''} Work orders can't be matched and bumps are paused until it does.`,
        fix: 'Check that the daily WIP export is still emailing the CSV to the address in Telematics Settings → WIP report, and the Resend webhook (SETUP.md §9b).' });
    }
  } catch (err) { originalConsoleError('[self-repair] telematics WIP check failed:', err.message); }
  checks.push({ id: 'github-token', group: 'Self-repair', label: 'GitHub issue filing is set up', ok: !!githubToken(), severity: 'warning',
    detail: githubToken() ? '' : 'GITHUB_ISSUES_TOKEN is not set, so problems are listed here but no issues are filed.', fix: 'See SETUP.md → "Self-repair loop".' });

  // Failing checks become incidents (configuration → needs-human issues).
  for (const c of checks.filter(c => !c.ok && c.id !== 'github-token' && !c.skipped)) {
    const ref = db.collection('incidents').doc(`health-${c.id}`);
    const cur = await ref.get();
    const nowIso = new Date(now).toISOString();
    const fields = { message: c.label, title: c.label, fix: [c.detail, c.fix].filter(Boolean).join('\n\n'), lastSeen: nowIso };
    if (!cur.exists) {
      await ref.set({ id: `health-${c.id}`, source: 'health', kind: 'config', checkId: c.id, tag: c.group, count: 1, firstSeen: nowIso, status: 'open', ...fields });
    } else {
      const d = cur.data();
      const patch = { ...fields, count: (d.count || 0) + 1 };
      if (d.status === 'resolved') { patch.status = 'open'; if (d.issueNumber) patch.reopened = true; }
      await ref.update(patch);
    }
  }
  const failingHealthIds = checks.filter(c => !c.ok && !c.skipped).map(c => c.id);
  const incidents = await processIncidents({ failingHealthIds, now });
  const alerts = incidents.alerts || [];
  delete incidents.alerts;
  const to = ((config.notifications || {}).systemAlertEmails || []).filter(e => String(e).includes('@'));

  const status = selfRepair.healthStatus(checks);
  const key = selfRepair.alertKey(checks);
  const latestRef = db.collection('health').doc('latest');
  const prev = (await latestRef.get()).data() || {};
  await latestRef.set({ checkedAt: new Date(now).toISOString(), trigger, status, alertKey: key, checks, incidents });

  // New code errors: one digest per run to the same list (Settings toggle).
  if (to.length && alerts.length && (config.notifications || {}).errorAlertsEnabled !== false) {
    const crm = CRM_URL.value();
    const where = (i) => i.source === 'client' ? 'In the app' : `On the server${i.tag ? ` (${i.tag})` : ''}`;
    const next = (i) => i.issueUrl
      ? `<a href="${i.issueUrl}">Issue #${i.issueNumber}</a> — ${i.sentToAgent ? 'the repair agent is working on a fix; you\'ll review it before it goes live.' : 'not sent to the repair agent (daily limit reached). Add the auto-repair label to send it.'}`
      : 'No GitHub issue (issue filing isn\'t set up) — see System Health.';
    const html = `<div style="font-family:Arial,sans-serif;font-size:14px;color:#111">
      <h2 style="margin:0 0 8px">${escapeHtml(selfRepair.errorAlertSubject(alerts).replace(/^LMT: /, ''))}</h2>
      ${alerts.map(i => `<div style="border:1px solid #e7e5e4;border-radius:6px;padding:10px 12px;margin:0 0 10px">
        <div style="font-size:12px;color:#57534e">${where(i)} · ${i.count || 1} times · ${i.alertKind === 'back' ? '<b style="color:#b91c1c">came back</b>' : 'new'}${i.view ? ` · screen ${escapeHtml(i.view)}` : ''}</div>
        <div style="margin:4px 0;font-family:Consolas,monospace;font-size:13px">${escapeHtml(String(i.message || '').slice(0, 300))}</div>
        <div style="font-size:13px">${next(i)}</div></div>`).join('')}
      <p><a href="${crm}?view=settings&tab=health">Open System Health</a></p></div>`;
    try {
      const result = await new Resend(RESEND_API_KEY.value()).emails.send({ from: EMAIL_FROM.value(), to, subject: selfRepair.errorAlertSubject(alerts), html });
      if (result.error) originalConsoleError('[self-repair] error alert email failed:', result.error);
    } catch (err) { originalConsoleError('[self-repair] error alert email failed:', err.message); }
  }

  // Email the Settings list only when the set of failing checks changes.
  if (to.length && key !== (prev.alertKey || '') && !(status === 'ok' && !prev.alertKey)) {
    const failing = checks.filter(c => !c.ok);
    const crm = CRM_URL.value();
    const html = `<div style="font-family:Arial,sans-serif;font-size:14px;color:#111">
      <h2 style="margin:0 0 8px">${status === 'ok' ? 'All LMT health checks pass again' : 'LMT health check found a problem'}</h2>
      ${failing.length ? `<ul>${failing.map(c => `<li><b>${escapeHtml(c.label)}</b>${c.detail ? ` — ${escapeHtml(c.detail)}` : ''}</li>`).join('')}</ul>` : '<p>Everything that was failing is fixed.</p>'}
      <p><a href="${crm}?view=settings&tab=health">Open System Health</a></p></div>`;
    try {
      const result = await new Resend(RESEND_API_KEY.value()).emails.send({ from: EMAIL_FROM.value(), to, subject: status === 'ok' ? 'LMT: all health checks pass' : `LMT health: ${failing.length} problem${failing.length === 1 ? '' : 's'}`, html });
      if (result.error) originalConsoleError('[self-repair] alert email failed:', result.error);
    } catch (err) { originalConsoleError('[self-repair] alert email failed:', err.message); }
  }
  console.log(`[self-repair] Health ${status}: ${checks.filter(c => !c.ok).length} failing; issues filed ${incidents.filed} (${incidents.aiFiled} to the agent), resolved ${incidents.resolved}, reopened ${incidents.reopened}`);
  return { status, checks, incidents };
}

exports.systemHealthCheck = onSchedule(
  { schedule: '17 * * * *', timeZone: 'America/Indiana/Indianapolis', region: 'us-central1', secrets: [RESEND_API_KEY, GITHUB_ISSUES_TOKEN], timeoutSeconds: 300 },
  async () => { await runHealthCheck({ trigger: 'schedule' }); }
);

exports.runHealthCheckNow = onCall(
  { region: 'us-south1', secrets: [RESEND_API_KEY, GITHUB_ISSUES_TOKEN], timeoutSeconds: 300 },
  async (request) => {
    if (!request.auth?.uid) throw new HttpsError('unauthenticated', 'Sign in first.');
    const caller = await db.collection('users').doc(request.auth.uid).get();
    if (!caller.exists || caller.data().role !== 'admin') throw new HttpsError('permission-denied', 'Only admins can run the health check.');
    const r = await runHealthCheck({ trigger: `manual:${request.auth.uid}` });
    return { status: r.status, failing: r.checks.filter(c => !c.ok).length, incidents: r.incidents };
  }
);

exports.health = onRequest({ region: 'us-central1' }, (req, res) => {
  res.json({ ok: true, time: new Date().toISOString() });
});
// CI permissions check