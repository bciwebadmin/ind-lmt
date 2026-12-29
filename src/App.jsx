import { useState, useEffect, useMemo, useRef, Fragment } from 'react';
import { createPortal } from 'react-dom';
import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  PieChart, Pie, Cell, LineChart, Line
} from 'recharts';
import {
  Search, Plus, Upload, Users as UsersIcon, Settings as SettingsIcon,
  Filter, X, Download, Trash2, Mail, Phone, MapPin, Navigation, Building, Building2,
  Calendar, User, ChevronDown, FileText, LayoutGrid, AlertCircle,
  CheckCircle2, Clock, Tag, MessageSquare, ArrowUpDown, MoreHorizontal,
  Edit3, Send, RefreshCw, LogOut, Shield, KeyRound, UserPlus, Check,
  Lock, AlertTriangle, Flame, Sparkles, BarChart3, TrendingUp, TrendingDown,
  Trophy, Target, Printer, FileSpreadsheet, Eye, EyeOff, Copy, Menu,
  RotateCcw, CalendarOff, Archive, ArchiveX, Key, Route,
  ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight,
  Inbox, Briefcase, ClipboardList, LayoutDashboard, ArrowRight, Activity,
  Truck, Wrench, Package, ExternalLink, ChevronUp, Hourglass
} from 'lucide-react';

import {
  subscribeToLeads, subscribeToConfig, subscribeToUsers, subscribeToAccessRequests,
  addLeadDoc, updateLeadDoc, deleteLeadDoc, bulkImportLeads, clearAllLeads, bulkDeleteLeads,
  saveConfigDoc, saveUserDoc, deleteUserDoc,
  addAccessRequestDoc, deleteAccessRequestDoc,
  subscribeToRecords, addRecordDoc, updateRecordDoc,
  addAttachmentRecords, removeAttachmentRecord,
  subscribeToHealth, subscribeToIncidents, setIncidentMuted,
  subscribeToTelematicsCodes, saveTelematicsCode, seedTelematicsCodes,
  subscribeToTelematicsCases, addTelematicsCase, updateTelematicsCase, deleteTelematicsCases,
  subscribeToTelematicsContacts, saveTelematicsContact, deleteTelematicsContact, subscribeToZipGeo,
  subscribeToTelematicsConfig, saveTelematicsConfig, subscribeToTelematicsWipStatus, getTelematicsWipLatest
} from './lib/firestoreData';
import {
  hasLeadAccess, hasTelematicsAccess, canOpenView, defaultViewFor, accessLabel, ACCESS_PRESETS,
  TELEMATICS_CODES_VIEW, TELEMATICS_BOARD_VIEW, TELEMATICS_SETTINGS_VIEW, TELEMATICS_DASHBOARD_VIEW, TELEMATICS_EXPORTS_VIEW, NO_ACCESS_VIEW,
  TELEMATICS_SERVICE_VIEW,
  WORKSPACES, WORKSPACE_PICKER_VIEW, workspaceOfView, workspacesFor, workspaceHomeView, landingView
} from './lib/access';
import {
  CODE_LEVELS, codeLevelLabel, reviewPatch, newCodeDoc, isValidCode, normalizeCode,
  codeMatchesFilter, codeMatchesQuery, codeCounts, sortCodes, classifyCode,
  CASE_TABS, CASE_STATUSES, caseTab, caseStatusLabel, caseCounts, sortCases, caseMatchesQuery,
  CASE_KINDS, caseKind, serviceLabel, lostReasonsFor, caseRaisedAt,
  caseLevel, canCloseCase, caseCustomerName, serviceContactKey, customerContactKey, customerMachineCount, cleanServiceContact, serviceContactFor, serviceContactExportTable, sortFaultCases, CALL_RESULTS, callEntry, callCount, cleanCodeDoc,
  REPEAT_DEFAULTS, repeatSettings,
  WIN_TIERS, winTier, CLOSE_REASONS, DESTINATION_KINDS, MAX_DESTINATION_RECIPIENTS,
  resolveRecipients, destinationsForTier, suggestedDestination, destinationProblems, isEmail,
  assetUrl, mapsUrl, startWorkingChange, winChange, loseChange, closeChange,
  confirmWorkOrderChange, reopenChange, noteEntry, buildManualCase, servicedCleanupMatches, servicedCloseChange,
  FOLLOW_UP_DEFAULTS, followUpSettings, followUpState, followUpLabel
} from './lib/telematics';
import { TELEMATICS_SEED_CODES, TELEMATICS_SEED_SOURCE, TELEMATICS_SEED_DESTINATIONS } from './lib/telematicsSeed';
import {
  PERIODS, inPeriod, summary, outcomeBreakdown, topCodes, levelCounts, topMachines, serialBreaks,
  byBranch, byDestination, lostReasons, weekly, formatHours, formatDays, formatPct, topIntervals,
  REPORT_KINDS, ofKind
} from './lib/telematicsStats';
import { setErrorContext } from './lib/errorReporter';
import { passwordProblem, newPasswordProblem, changePasswordError } from './lib/password';
import { MAP_STEPS, MAP_TEMPS, mapPoints, missingZips, markerRadius, machinePoints } from './lib/customerMap';
import { caseExportTable, caseExportSheets, exportFileName, REPORT_DATASETS, REPORT_COLUMNS, REPORT_GROUPS, REPORT_PRESETS, REPORT_DATE_FIELDS, REPORT_SPLITS,
  DEFAULT_REPORT_FILTERS, reportRange, buildReport, reportFileName } from './lib/telematicsExport';
import { PAGE_SIZE_OPTIONS, DEFAULT_PAGE_SIZE, clampPageSize, pageCount, clampPage, pageOf, pageContaining } from './lib/paging';

import {
  signInWithCredentials, signOutCurrent, watchAuthState, signInWithMicrosoft, sessionSignInMethod,
  sendResetEmail, createUserOnSecondaryApp, sendWelcomeEmailToUser,
  reassignUserLeadsViaFunction, restoreLoaLeadsForUserViaFunction,
  adminResetUserPasswordViaFunction, changeOwnPassword,
  sendImportSummaryEmailViaFunction,
  sendTelematicsHandoffViaFunction, geocodeZipsViaFunction,
  sendSalesRequestEmailViaFunction,
  sendRecordEmailViaFunction,
  runHealthCheckNowViaFunction
} from './lib/firestoreAuth';
import { nearestBranchForZip } from './lib/branchRouting';
import {
  PIPELINE_STAGES, PIPELINE_STATUSES, PIPELINE_CLOSED_STATUSES,
  STAGE_INCOMING, STAGE_WORKING, STAGE_PENDING, OWNED_STAGES, STAGE_SALES_REQUEST, STAGE_COMPLETED, STAGE_PROSPECT, STAGE_WANTED,
  SALES_REQUEST_STATUS, WON_STATUS, LOST_STATUS, renamedStatus,
  NEW_STATUS, PENDING_STATUS, PROSPECT_STATUS, WANTED_STATUS, PROSPECT_TYPES, PROSPECT_GROUP_STATUSES, entersProspectGroup,
  TEMPERATURES, leadTemperature, SUBMITTAL_OPEN, SUBMITTAL_COMPLETE, submittalStatus, prospectKeywordList,
  prospectTags, hasAllTags, toggleKeyword, tagKey, TAG_SUGGESTIONS,
  getStage, stageForView, stageOfStatus, stageOfLead, statusOptionsFor, bulkStatusOptionsFor,
  ensurePipelineStatuses, isLeadVisibleInStage, isUnassigned, mustProcessLead, dealModel, dateQuoted, latestNote, completesViaSalesRequest, canCloseSalesRequest,
  DEAL_FIELDS, LOST_FIELDS, SALES_REQUEST_FIELDS, SALES_REQUEST_SECTIONS, BACK_OFFICE_FIELDS,
  isFieldShown, pruneHiddenAnswers, validateSalesRequest,
  OPEN_REQUEST_STATUSES, REQUEST_FIELDS, REQUEST_DEPARTMENTS, validateRequest, isRequestFieldShown, pruneRequest,
  departmentsFor, requestStatusFromDone, requestStatusOptionsFor, fromLocationForBranch, EXTERNAL_LOCATION,
  TRADE_IN_FIELDS, TRADE_IN_SECTIONS, TRADE_IN_MANAGER_FIELDS, tradeInStatus, validateFields,
  FINANCE_REP_FIELDS, FINANCE_ADMIN_FIELDS, FINANCE_CLOSED_STATUSES, financeAudit,
  submittalNeedsFinance, financeFromSubmittal, isOwnRecordVisible,
  ATTACHMENT_MAX_BYTES, ATTACHMENT_MAX_FILES, ATTACHMENT_ACCEPT, checkAttachment, formatBytes
} from './lib/pipeline';
import { searchAll } from './lib/search';
import { buildTodos, TODO_SECTIONS, TEMP_GROUPS, CADENCE, cadenceSettings, submittalDocStatus, SUBMITTAL_DOCS, ymd as todayLocalYmd, dueLabel } from './lib/todo';

// Finance is hidden everywhere (Derek, Nov 2026 — "not sure what this is for").
// Its records stay in Firestore; flip this to bring the screens, the lead tab
// and the automatic finance deal from financed submittals back.
const FINANCE_ENABLED = false;
import { uploadAttachments, attachmentUrl, deleteAttachmentFile } from './lib/attachments';

const DEFAULT_CONFIG = {
  // Indy's four-step pipeline — see src/lib/pipeline.js for which status is in which step.
  statuses: PIPELINE_STATUSES,
  // Which of the statuses above count as "closed" (terminal). Configurable via
  // Settings → Closed Statuses. Non-closed statuses count as open.
  closedStatuses: PIPELINE_CLOSED_STATUSES,
  branches: ['Anderson', 'Columbus', 'Ellettsville', 'Indy', 'Indy North'],
  departments: ['Sales', 'Rental', 'Parts', 'Service', 'Supplies'],
  // The first four are the web/system sources shared with the other forks; the
  // rest are how Indy's reps record where a deal came from.
  sources: ['Gravity Forms', 'Bobcat Leads', 'Manual Entry', 'CSV Import',
            'Call In', 'Walk In', 'Cold Call', 'Customer Relationship', 'Customer Referral',
            'Internal Referral', 'Internet', 'SPICE'],
  // Departments used for ROUTING. Deliberately separate from `departments` above,
  // which categorises the lead itself — a lead's department and the team that
  // handles it are not the same list.
  routingDepartments: ['Sales', 'Rental', 'Parts', 'Service', 'Supplies'],
  // Per location+department contact set. Key: `${branch}::${department}`.
  // Value: { primaryUserId, backupEmail, cc1, cc2, cc3 }
  // NOTE: collected but NOT yet acted on — intake still uses branchRouting.js.
  leadRouting: {},
  scoringRules: null,  // filled with DEFAULT_SCORING_RULES at runtime
  staleness: null,     // filled with DEFAULT_STALENESS at runtime
  duplicateDetection: null,  // filled with DEFAULT_DUPLICATE_DETECTION at runtime
  routing: {
    // Single email address BCC'd on EVERY lead notification (company-wide oversight).
    masterBcc: '',
    // Per-location BCC. Key: branch name, Value: email string.
    // Each one is BCC'd on lead notifications for leads at that location only.
    locationBcc: {},
    // Master Sales BCC — array of up to 2 emails BCC'd on every sales lead.
    // Stored as a positional 2-element array (empty strings allowed).
    salesBcc: ['', ''],
    // Per-store, per-department manager contact info.
    // Key format: `${branch}::${routingDepartment}` (e.g. "Indy North::Parts")
    // Value: { name, email, phone }
    managers: {},
    // Per-rep ZIP code assignments.
    // Key: rep userId, Value: array of ZIP strings
    zipAssignments: {}
  }
};

// Role-based view access.
//   admin              → can access EVERY view
//   user (sales rep)   → only their own views (My Open, My Closed, Add Lead)
// The Department Manager tier was removed in BMH — everything is admin or rep.
// Views only an admin may open at all.
// NOTE: 'lead-routing' is deliberately NOT here. Every signed-in user can open it;
// reps get the read-only Routing Logic Overview instead of the editor, so anyone
// can answer "where do our leads go?" without being able to change it.
const ADMIN_ONLY_VIEWS = ['reports', 'users', 'settings'];
// Customer Map (client, Dec 17) — a Lead Management view.
const CUSTOMER_MAP_VIEW = 'customer-map';

// The four step dashboards plus the picker in front of them. Every signed-in
// user can open all five; what they SEE inside is narrowed by
// isLeadVisibleInStage (reps get their own leads, plus unowned ones in Incoming).
const HOME_VIEW = 'home';
// Where everyone lands after signing in, and the fallback for a view they
// can't open: the New tab (Erin, Oct 2026). The dashboard is one click away.
const DEFAULT_VIEW = 'stage-incoming';
const STAGE_VIEWS = PIPELINE_STAGES.map(s => s.view);
// View ids the older forks used. Indy replaced them with the step dashboards, so
// an old bookmark or email link carrying one lands on the picker instead.
const RETIRED_VIEWS = ['leads', 'my-open', 'my-closed', 'all-closed', 'my-created'];

// Views Indy folded into others: Junk and Archived became tabs on the Incoming
// and Completed dashboards; Import, Scoring and Lead Routing became Settings
// tabs. An old link to one lands on its new home. [view, tab]
const MOVED_VIEWS = {
  junk:           ['stage-incoming', 'junk'],
  archived:       ['stage-completed', 'archived'],
  import:         ['settings', 'import'],
  // Heat scoring was removed (Oct 2026) — temperature is set by hand now.
  scoring:        ['settings', 'general'],
  'lead-routing': ['settings', 'routing'],
  // The old third step: submittals are their own Back Office queue now.
  'stage-sales-request': ['submittals', null],
  // Finance is hidden (Nov 2026); an old link lands on Sales Submittals.
  finance:        ['submittals', null]
};

const SETTINGS_TABS = [
  ['general',       'General'],
  ['notifications', 'Notifications'],
  ['routing',       'Lead Routing'],
  ['import',        'Import CSV'],
  ['signin',        'Sign-in'],
  ['health',        'System Health']
];

// Empty-state copy for each step dashboard.
const STAGE_EMPTY = {
  [STAGE_INCOMING]: {
    title: 'No new leads',
    admin: 'Leads from the web forms, imports and Add Lead land here first.',
    rep:   'New leads assigned to you, and unassigned ones you can pick up, land here first.'
  },
  [STAGE_WORKING]: {
    title: 'No leads being worked',
    admin: 'New leads processed as Hot, Warm or Cold land here.',
    rep:   'Process one of your new leads as Hot, Warm or Cold to move it here.'
  },
  [STAGE_PENDING]: {
    title: 'No pending deals',
    admin: 'Hot deals in the process of closing. Set a Working lead to Pending to move it here.',
    rep:   'Your hot deals that are closing. Set a Working lead to Pending to move it here.'
  },
  [STAGE_PROSPECT]: {
    title: 'Nothing here',
    admin: 'Prospects added with + New, and leads set to Prospect, Dead, Unqualified or Lost.',
    rep:   'Your prospects, and your leads that went dead, unqualified or lost.'
  },
  [STAGE_WANTED]: {
    title: 'No wanted units',
    admin: 'Customers waiting on a unit that isn\u2019t available yet. Add one with + New \u2192 Want.',
    rep:   'Your customers waiting on a unit. Add one with + New \u2192 Want.'
  },
  [STAGE_COMPLETED]: {
    title: 'No completed deals yet',
    admin: 'Done deals land here when their Sales Submittal is sent. After 30 days they move to Archived.',
    rep:   'Your done deals, for 30 days. Then they move to Archived.'
  }
};

const STAGE_ICONS = {
  [STAGE_INCOMING]:      Inbox,
  [STAGE_WORKING]:       Briefcase,
  [STAGE_PENDING]:       Hourglass,
  [STAGE_PROSPECT]:      Tag,
  [STAGE_WANTED]:        Clock,
  [STAGE_SALES_REQUEST]: ClipboardList,
  [STAGE_COMPLETED]:     CheckCircle2
};
// Accent per step, reused from the status palette so a step and its statuses
// read as the same colour family. Text shades are all -700 on a -50 tint (AA).
const STAGE_ACCENTS = {
  [STAGE_INCOMING]:      { bar: 'bg-blue-500',    soft: 'bg-blue-50',    text: 'text-blue-700'    },
  [STAGE_WORKING]:       { bar: 'bg-violet-500',  soft: 'bg-violet-50',  text: 'text-violet-700'  },
  [STAGE_PENDING]:       { bar: 'bg-amber-500',   soft: 'bg-amber-50',   text: 'text-amber-800'   },
  [STAGE_PROSPECT]:      { bar: 'bg-sky-500',     soft: 'bg-sky-50',     text: 'text-sky-700'     },
  [STAGE_WANTED]:        { bar: 'bg-cyan-500',    soft: 'bg-cyan-50',    text: 'text-cyan-700'    },
  [STAGE_SALES_REQUEST]: { bar: 'bg-orange-500',  soft: 'bg-orange-50',  text: 'text-orange-700'  },
  [STAGE_COMPLETED]:     { bar: 'bg-emerald-500', soft: 'bg-emerald-50', text: 'text-emerald-700' }
};

// Takes the signed-in user, not just the role: Lead Management and Telematics
// are separate switches on the user (src/lib/access.js, Nov 2026).
function canAccessView(view, user) {
  return canOpenView(view, user, ADMIN_ONLY_VIEWS);
}

// Landing page and safety-redirect fallback: the New tab for anyone with lead
// access, the Telematics module for a telematics-only account.
function getDefaultView(user) {
  return defaultViewFor(user, DEFAULT_VIEW);
}

// Auto-archival rule: leads closed for this many consecutive days (no reopen in between)
// drop out of "My Closed" / "All Closed" and into the Archived bucket.
const ARCHIVE_DAYS = 30;

// Walk history backward to find the most recent transition INTO a closed status.
// If the lead has been reopened since (a transition OUT of closed), this returns null —
// the archive clock should reset whenever a lead is reopened.
// Returns ISO timestamp string or null.
function getMostRecentCloseDate(lead, config) {
  const closedStatuses = getClosedStatuses(config);
  if (!closedStatuses.includes(lead.status)) return null;
  const history = lead.history || [];

  // Scan backward. The most recent status_change is the operative one.
  for (let i = history.length - 1; i >= 0; i--) {
    const event = history[i];
    if (event.type !== 'status_change') continue;
    // The latest status_change must be INTO a closed status (i.e. the current state).
    // Since we walk in reverse, the first status_change we hit IS the most recent.
    if (closedStatuses.includes(event.to)) {
      return event.timestamp;
    }
    // Otherwise the latest status change was OUT of closed — but the lead's current
    // status is closed, which means it must have been re-closed without a history event
    // (shouldn't happen, but safe to fall through).
    break;
  }

  // No status_change history (e.g. lead was imported already-closed, or created closed).
  // Fall back to createdDate so importers don't get stuck holding ancient deals forever.
  return lead.createdDate || null;
}

// A lead is "archived" when EITHER:
//   - An admin/user has manually flagged it via the Archive button (manuallyArchived === true), OR
//   - It's been continuously closed for >= ARCHIVE_DAYS
// Manual archival takes precedence so an admin can shelf a lead at any time
// without waiting for the 30-day timer.
function isLeadArchived(lead, now = new Date(), config) {
  if (lead.manuallyArchived === true) return true;
  const closedStatuses = getClosedStatuses(config);
  if (!closedStatuses.includes(lead.status)) return false;
  const closeDate = getMostRecentCloseDate(lead, config);
  if (!closeDate) return false;
  const daysSinceClose = (now - new Date(closeDate)) / 86400000;
  return daysSinceClose >= ARCHIVE_DAYS;
}

const SYSTEM_UNASSIGNED = { id: 'u_1', name: 'Unassigned', email: '', isSystem: true };

// Which statuses count as "closed" (terminal). Read from config.closedStatuses so
// admins can add new statuses (like "No Decision") and mark them closed via Settings.
// If a config isn't provided or the field is missing, fall back to the defaults —
// this matters for cold-start renders before the Firestore config has loaded.
const DEFAULT_CLOSED_STATUSES = PIPELINE_CLOSED_STATUSES;

// When the current status was set. Leads created before this field existed have
// no `statusChangedAt`, so fall back to the most recent status_change event in
// history, then to the lead's creation date — a lead that has never changed
// status has held its current one since it was created.
function getStatusChangedAt(lead) {
  if (!lead) return null;
  if (lead.statusChangedAt) return lead.statusChangedAt;
  const history = lead.history || [];
  for (let i = history.length - 1; i >= 0; i--) {
    if (history[i].type === 'status_change' && history[i].timestamp) return history[i].timestamp;
  }
  return lead.createdDate || null;
}

// "3 days", "5 hours", "just now" — how long the lead has held its current status.
function formatDuration(fromIso, now = new Date()) {
  if (!fromIso) return null;
  const ms = now - new Date(fromIso);
  if (!Number.isFinite(ms) || ms < 0) return null;
  const mins = Math.floor(ms / 60000);
  if (mins < 1)  return 'just now';
  if (mins < 60) return `${mins} minute${mins === 1 ? '' : 's'}`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'}`;
  const days = Math.floor(hours / 24);
  if (days < 31) return `${days} day${days === 1 ? '' : 's'}`;
  const months = Math.floor(days / 30);
  return `${months} month${months === 1 ? '' : 's'}`;
}

// Flip to true to hide the status history from sales reps. Left open because the
// trail exposes nothing a rep can't already see on the lead itself — it just puts
// the status changes in one place instead of scattered through the activity feed.
const STATUS_HISTORY_ADMIN_ONLY = false;

// The full status trail for one lead: when it landed, then every status change
// since, oldest first. Reads `lead.history`, which is append-only and never
// pruned, so this goes back as far as the lead does.
//
// Two cases need care. History arrays come back from Firestore in stored order,
// which is not guaranteed sorted, so sort by timestamp rather than trusting it.
// And leads that predate history tracking have a `statusChangedAt` with nothing
// explaining it — those get one entry flagged `inferred`, and the opening status
// is left null rather than back-filled with the current one, because we genuinely
// do not know what the lead arrived as.
function buildStatusTrail(lead) {
  if (!lead) return [];

  const history = Array.isArray(lead.history) ? lead.history : [];
  const changes = history
    .filter(h => h && h.type === 'status_change' && h.timestamp && h.to)
    .sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));

  const created = lead.dateSubmitted || lead.createdDate || null;

  const hasInferred =
    changes.length === 0 &&
    !!lead.statusChangedAt &&
    !!lead.status &&
    (!created || (new Date(lead.statusChangedAt) - new Date(created)) > 60000);

  const openingStatus = changes.length
    ? (changes[0].from || null)
    : (hasInferred ? null : (lead.status || null));

  const trail = [{
    key: 'submitted',
    status: openingStatus,
    at: created,
    actor: null,
    isOrigin: true
  }];

  changes.forEach((h, i) => {
    trail.push({
      key: h.id || `change_${i}`,
      status: h.to,
      from: h.from || null,
      at: h.timestamp,
      actor: h.actor || null
    });
  });

  if (hasInferred) {
    trail.push({
      key: 'inferred',
      status: lead.status,
      at: lead.statusChangedAt,
      actor: lead.statusChangedBy || null,
      inferred: true
    });
  }

  return trail;
}

function getClosedStatuses(config) {
  if (config?.closedStatuses && Array.isArray(config.closedStatuses) && config.closedStatuses.length > 0) {
    return config.closedStatuses;
  }
  return DEFAULT_CLOSED_STATUSES;
}

const STATUS_COLORS = {
  New:            { bg: 'bg-blue-50',   text: 'text-blue-700',   dot: 'bg-blue-500'   },
  Contacted:      { bg: 'bg-amber-50',  text: 'text-amber-700',  dot: 'bg-amber-500'  },
  Working:        { bg: 'bg-violet-50', text: 'text-violet-700', dot: 'bg-violet-500' },
  Qualified:      { bg: 'bg-violet-50', text: 'text-violet-700', dot: 'bg-violet-500' },  // legacy alias of Working
  Quoted:         { bg: 'bg-cyan-50',   text: 'text-cyan-700',   dot: 'bg-cyan-500'   },
  Pending:        { bg: 'bg-amber-50',  text: 'text-amber-700',  dot: 'bg-amber-500'  },
  Prospect:       { bg: 'bg-sky-50',    text: 'text-sky-700',    dot: 'bg-sky-500'    },
  Wanted:         { bg: 'bg-cyan-50',   text: 'text-cyan-700',   dot: 'bg-cyan-500'   },
  Want:           { bg: 'bg-cyan-50',   text: 'text-cyan-700',   dot: 'bg-cyan-500'   },
  Completed:      { bg: 'bg-emerald-50',text: 'text-emerald-700',dot: 'bg-emerald-500'},
  'Sales Submittal':{ bg: 'bg-orange-50', text: 'text-orange-700', dot: 'bg-orange-500' },
  Cancelled:      { bg: 'bg-stone-100', text: 'text-stone-600',  dot: 'bg-stone-400'  },
  Dead:           { bg: 'bg-stone-200', text: 'text-stone-700',  dot: 'bg-stone-600'  },
  Won:            { bg: 'bg-emerald-50',text: 'text-emerald-700',dot: 'bg-emerald-500'},
  Lost:           { bg: 'bg-rose-50',   text: 'text-rose-700',   dot: 'bg-rose-500'   },
  Unqualified:    { bg: 'bg-stone-100', text: 'text-stone-600',  dot: 'bg-stone-400'  },
  'No Decision':  { bg: 'bg-stone-100', text: 'text-stone-600',  dot: 'bg-stone-400'  },
  Junk:           { bg: 'bg-stone-200', text: 'text-stone-700',  dot: 'bg-stone-500'  }
};

// The Junk status. Junk leads are pulled out of every pipeline view and
// surfaced only in the dedicated Junk tab. It is a CLOSED status, so the
// normal 30-day archive clock applies and stale junk drains into Archived.
// Reverting is just a status change — set anything else and the lead returns
// to the normal views automatically.
const JUNK_STATUS = 'Junk';

// "Qualified" was renamed to "Working". The old name is still the stored value on
// every lead written before the rename, so it survives here as a legacy alias:
// leads are normalised on read and rewritten once by an admin (see migrateLegacy-
// WorkingLeads), and the config self-heals via ensureWorkingStatus.
const WORKING_STATUS = 'Working';
const LEGACY_WORKING_STATUS = 'Qualified';
const WORKING_WEEK_OPTIONS = [1, 2, 3, 4];

// A Working lead carries an absolute deadline rather than the usual
// time-since-last-activity clock: pick +2 and it stays active for 14 days no
// matter how much anyone touches it, then goes stale as day 15 begins. The
// deadline lands at the end of the final day so leads turn stale overnight
// rather than mid-afternoon.
function workingDeadlineFrom(weeks, from = new Date()) {
  const d = new Date(from);
  d.setDate(d.getDate() + weeks * 7);
  d.setHours(23, 59, 59, 999);
  return d.toISOString();
}

// Only meaningful while the lead is actually in Working — a deadline left over
// from a previous stint must not keep suppressing staleness in Quoted.
// Retired Nov 2026 (Derek): Working leads follow up on a Hot / Warm / Cold
// schedule (Follow Ups) instead of a 1–4 week deadline, so Working uses the
// ordinary staleness clock. Old workingUntil values are ignored.
function getWorkingDeadline() {
  return null;
}

// Presents a legacy 'Qualified' lead as 'Working' everywhere in the app, and
// flags it so the one-time migration can find it. `_`-prefixed fields are
// local-only by convention here (see _score, _staleness) and never written back.
// Same for 'Sales Request', renamed 'Sales Submittal' (LEGACY_STATUS_RENAMES).
function normalizeLeadStatus(lead) {
  if (!lead) return lead;
  const to = renamedStatus(lead.status);
  if (to === lead.status) return lead;
  return { ...lead, status: to, _migratedFrom: lead.status };
}

// Stored config replaces the defaults rather than merging with them, so a rename
// in DEFAULT_CONFIG alone would never reach the live project. Same reason
// ensureJunkStatus exists.
function ensureWorkingStatus(config) {
  if (!config) return config;
  const out = { ...config };

  const list = Array.isArray(out.statuses) ? out.statuses : [];
  if (list.includes(LEGACY_WORKING_STATUS)) {
    out.statuses = list
      .map(st => (st === LEGACY_WORKING_STATUS ? WORKING_STATUS : st))
      .filter((st, i, arr) => arr.indexOf(st) === i);
  }

  const th = out.staleness && out.staleness.thresholds;
  if (th && Object.prototype.hasOwnProperty.call(th, LEGACY_WORKING_STATUS)) {
    const moved = { ...th };
    // Don't clobber a Working threshold someone already set by hand.
    if (!Object.prototype.hasOwnProperty.call(moved, WORKING_STATUS)) {
      moved[WORKING_STATUS] = moved[LEGACY_WORKING_STATUS];
    }
    delete moved[LEGACY_WORKING_STATUS];
    out.staleness = { ...out.staleness, thresholds: moved };
  }

  return out;
}

/* ===================== LEAD ROUTING ===================== */
// Contact slots for each location+department. Order matters — it is the order
// they render, and the order routing will eventually try them in.
const ROUTING_SLOTS = [
  { key: 'primaryUserId', label: 'Local Primary', type: 'user',
    hint: 'The lead is assigned to this person' },
  // A user rather than an email address: an email cannot own a slot in someone's
  // "My Open". Optional — leave it blank where a second pair of eyes isn't needed.
  { key: 'backupUserId',  label: 'Local Backup',  type: 'user', optional: true,
    hint: 'Also sees the lead in their My Open, and is emailed' },
  { key: 'cc1',           label: 'CC 1',          type: 'email' },
  { key: 'cc2',           label: 'CC 2',          type: 'email' },
  { key: 'cc3',           label: 'CC 3',          type: 'email' }
];

// Firestore returns the users collection in document-id order, which looks
// random in a dropdown. Everything downstream reads `config.users`, so sorting
// once at the subscription puts every picker, filter and table in the same
// order for free.
//
// Case-insensitive on purpose: accounts get created with names like
// "JUSTIN CASSITY" alongside "Gabe Taton", and a plain string sort would file
// every all-caps name ahead of every mixed-case one. System users ("Unassigned")
// stay pinned to the top — it's the empty choice, not a person named U.
const nameCollator = new Intl.Collator('en', { sensitivity: 'base', numeric: true });

function sortUsersByName(list) {
  return [...(list || [])].sort((a, b) => {
    if (a.isSystem !== b.isSystem) return a.isSystem ? -1 : 1;
    return nameCollator.compare((a.name || '').trim(), (b.name || '').trim());
  });
}

// One key format, defined once. When the routing function is built it must use
// this same shape to read the config the UI writes.
const routingKey = (branch, department) => `${branch}::${department}`;

// A lead belongs to someone if they are the assignee OR the secondary. Used by
// My Open, My Closed and their sidebar counts so the list and the badge can't
// disagree. Reports deliberately does NOT use this — see below.
function isLeadForUser(lead, userId) {
  if (!lead || !userId) return false;
  return lead.assignedTo === userId || lead.secondaryAssignedTo === userId;
}

// The `created` event, guarded. `history` is normally an array, but a malformed
// document would otherwise take the whole table down with it — `|| []` doesn't
// protect against a truthy non-array.
function createdEventOf(lead) {
  const history = Array.isArray(lead && lead.history) ? lead.history : [];
  return history.find(h => h && h.type === 'created') || null;
}

// Who typed this lead in. Leads added through the Add Lead form now carry an
// explicit `createdBy`; everything older is read back out of the `created`
// history event, which has recorded the actor since the app shipped — so this
// works on leads that predate the field with no migration.
function getLeadCreator(lead) {
  if (!lead) return null;
  if (lead.createdBy) return lead.createdBy;
  const created = createdEventOf(lead);
  return (created && created.actor) || null;
}

// "I entered this lead by hand." Zapier intake records no actor, so web-form
// leads belong to nobody. CSV imports DO record one, but a single import can be
// hundreds of rows and would bury the handful of leads someone actually typed —
// so imports are excluded and this stays the Add Lead form only.
function isCreatedByUser(lead, userId) {
  if (!lead || !userId) return false;
  if (getLeadCreator(lead) !== userId) return false;
  const created = createdEventOf(lead);
  return !(created && (created.viaImport || created.viaIntake));
}

/* ===================== LEAD SOURCE DISPLAY ===================== */
// `leadSource` stays one of the configured values so the Source filter and the
// Reports source mix keep working; who keyed it in lives in `submittedBy`.
// This is the only place the two get combined for display — use it everywhere a
// source is shown so the table, detail panel and exports can't disagree.
const MANUAL_SOURCE = 'Manual Entry';
// Sentinel for the Submitter filter: manual leads recorded before the field existed.
const NO_SUBMITTER = '— No submitter —';

function formatLeadSource(lead) {
  if (!lead) return '';
  const source = lead.leadSource || '';
  const by = (lead.submittedBy || '').trim();
  return by ? `${source} from ${by}` : source;
}

const EMPTY_ROUTING_ENTRY = { primaryUserId: '', backupUserId: '', cc1: '', cc2: '', cc3: '' };

function getRoutingEntry(config, branch, department) {
  return { ...EMPTY_ROUTING_ENTRY, ...(config.leadRouting?.[routingKey(branch, department)] || {}) };
}

function getRoutingDepartments(config) {
  const list = config.routingDepartments;
  return Array.isArray(list) && list.length > 0 ? list : DEFAULT_CONFIG.routingDepartments;
}

// How many of the five slots are filled — drives the per-department progress chip.
function countRoutingFilled(entry) {
  return ROUTING_SLOTS.filter(slot => (entry[slot.key] || '').trim() !== '').length;
}

// Firestore's stored config REPLACES the defaults rather than merging into them,
// so a project that predates the Junk feature would come back without it — the
// status dropdown would not offer Junk and junked leads would never reach the
// 30-day archive rule. This heals that in memory on every config read, without
// touching the stored document or disturbing any custom statuses the admin added.
function ensureJunkStatus(config) {
  const hasStatuses = Array.isArray(config.statuses) && config.statuses.length > 0;
  const hasClosed   = Array.isArray(config.closedStatuses) && config.closedStatuses.length > 0;
  const statuses = hasStatuses ? config.statuses : DEFAULT_CONFIG.statuses;
  const closed   = hasClosed   ? config.closedStatuses : DEFAULT_CLOSED_STATUSES;
  // Only hand the object back untouched when it genuinely carries both lists
  // already — otherwise we would return a config with no statuses at all.
  if (hasStatuses && hasClosed
      && statuses.includes(JUNK_STATUS) && closed.includes(JUNK_STATUS)) return config;
  return {
    ...config,
    statuses: statuses.includes(JUNK_STATUS) ? statuses : [...statuses, JUNK_STATUS],
    closedStatuses: closed.includes(JUNK_STATUS) ? closed : [...closed, JUNK_STATUS]
  };
}

const uid = (prefix = 'id') => `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
const fmtDate = (iso) => iso ? new Date(iso).toLocaleDateString('en-US', { month:'short', day:'numeric', year:'numeric' }) : '—';
const fmtDateTime = (iso) => iso ? new Date(iso).toLocaleString('en-US', { month:'short', day:'numeric', year:'numeric', hour:'numeric', minute:'2-digit' }) : '—';
const validEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

/* ===================== PASSWORD HELPERS ===================== */

// Generate a strong password using crypto.getRandomValues (not Math.random).
// Avoids easily-confused chars (0/O, 1/l/I) for shareability.
function generateStrongPassword(length = 16) {
  const lower   = 'abcdefghijkmnopqrstuvwxyz';
  const upper   = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const digits  = '23456789';
  const symbols = '!@#$%^&*';
  const all = lower + upper + digits + symbols;

  const randInt = (max) => {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    return arr[0] % max;
  };

  // Guarantee at least one char from each pool
  const out = [
    lower[randInt(lower.length)],
    upper[randInt(upper.length)],
    digits[randInt(digits.length)],
    symbols[randInt(symbols.length)]
  ];
  // Fill remaining length
  while (out.length < length) {
    out.push(all[randInt(all.length)]);
  }
  // Shuffle so guaranteed chars aren't always in positions 0-3
  for (let i = out.length - 1; i > 0; i--) {
    const j = randInt(i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out.join('');
}

// Returns { score: 0-4, label, barColor, textColor, segments: 0-4 }
function scorePassword(pw) {
  if (!pw) return { score: 0, label: '', barColor: '', textColor: '', segments: 0 };

  // Very short = automatic fail regardless of variety
  if (pw.length < 6) {
    return { score: 0, label: 'Too short', barColor: 'bg-rose-500', textColor: 'text-rose-600', segments: 1 };
  }

  let points = 0;
  if (pw.length >= 8)  points++;
  if (pw.length >= 12) points++;
  if (pw.length >= 16) points++;

  const hasLower  = /[a-z]/.test(pw);
  const hasUpper  = /[A-Z]/.test(pw);
  const hasDigit  = /[0-9]/.test(pw);
  const hasSymbol = /[^a-zA-Z0-9]/.test(pw);
  const variety = [hasLower, hasUpper, hasDigit, hasSymbol].filter(Boolean).length;
  if (variety >= 2) points++;
  if (variety >= 3) points++;
  if (variety >= 4) points++;

  // Penalize common patterns
  if (/(.)\1{2,}/.test(pw))       points--; // 3+ repeated chars: "aaa", "111"
  if (/^[0-9]+$/.test(pw))        points--; // only digits
  if (/^[a-zA-Z]+$/.test(pw))     points--; // only letters
  if (/^(password|qwerty|admin|letmein|bobcat|indy|indianapolis|berry|bmh)/i.test(pw)) points -= 2;

  const score = Math.max(0, Math.min(4, points));

  const tiers = [
    { score: 0, label: 'Very weak',   barColor: 'bg-rose-500',    textColor: 'text-rose-600',    segments: 1 },
    { score: 1, label: 'Weak',        barColor: 'bg-rose-500',    textColor: 'text-rose-600',    segments: 1 },
    { score: 2, label: 'Fair',        barColor: 'bg-amber-500',   textColor: 'text-amber-700',   segments: 2 },
    { score: 3, label: 'Strong',      barColor: 'bg-emerald-500', textColor: 'text-emerald-700', segments: 3 },
    { score: 4, label: 'Very strong', barColor: 'bg-emerald-500', textColor: 'text-emerald-700', segments: 4 }
  ];
  return tiers[score];
}

/* ===================== LEAD SCORING ===================== */

// Bobcat of Indy's territory is Indiana — all five branches are in central and
// south-central Indiana (Anderson, Columbus, Ellettsville, Indianapolis, Whitestown).
// NOTE: the config fields stay named `texas*` so this fork remains diffable
// against HOU — same convention as tiers.hot backing the "Urgent" label.
const DEFAULT_TEXAS_PREFIXES = ['46', '47'];
// Bordering: Illinois (60-62), Ohio (43-45), Kentucky (40-42), Michigan (48-49).
const DEFAULT_ADJACENT_PREFIXES = ['60', '61', '62', '43', '44', '45', '40', '41', '42', '48', '49'];
const DEFAULT_DISPOSABLE_DOMAINS = [
  'mailinator', 'tempmail', 'guerrillamail', '10minutemail', 'throwaway',
  'fakeinbox', 'trashmail', 'maildrop', 'yopmail', 'dispostable', 'sharklasers',
  'getairmail', 'mintemail', 'mohmal'
];

const DEFAULT_URGENCY_KEYWORDS   = ['buy', 'purchase', 'ready to buy', 'ready', 'today', 'asap', 'immediately', 'right away', 'urgent', 'right now'];
const DEFAULT_PRICING_KEYWORDS   = ['quote', 'price', 'pricing', 'cost', 'how much', 'financing', 'finance', 'lease', 'payment', 'budget'];
const DEFAULT_TIMEFRAME_KEYWORDS = ['this week', 'next week', 'this month', 'next month', 'by friday', 'by monday', 'soon', 'within a week'];

const DEFAULT_EQUIPMENT_KEYWORDS = [
  // Brands Bobcat of Indy carries
  'bobcat', 'doosan', 'develon',

  // Machine families
  'skid steer', 'skid-steer', 'skidsteer', 'skid loader',
  'track loader', 'compact track loader', 'ctl', 'mini track loader',
  'excavator', 'mini excavator', 'compact excavator', 'mini ex',
  'backhoe', 'backhoe loader',
  'telehandler', 'telescopic handler', 'reach forklift',
  'toolcat', 'utility work machine',
  'utv', 'side by side', 'side-by-side', 'utility vehicle',
  'compact tractor', 'sub compact tractor', 'sub-compact tractor', 'tractor',
  'zero turn', 'zero-turn', 'mower', 'zero turn mower',
  'articulated loader', 'small articulated loader', 'wheel loader',
  'compact loader', 'compact equipment', 'construction equipment',
  'grader', 'motor grader',

  // Attachments and work tools
  'attachment', 'work tool', 'bucket', 'grapple', 'pallet fork', 'forks',
  'auger', 'breaker', 'hydraulic breaker', 'hammer', 'brush cutter', 'brushcat',
  'mulcher', 'forestry cutter', 'stump grinder', 'trencher', 'tiller',
  'box blade', 'land plane', 'landplane', 'land leveler', 'angle broom',
  'sweeper', 'snow blower', 'snowblower', 'snow blade', 'snow pusher',
  'planer', 'wheel saw', 'vibratory roller', 'compactor', 'plate compactor',
  'quick attach', 'bob-tach', 'bobtach', 'three point', '3 point',
  'clamp', 'dozer blade', 'grapple bucket', 'rock bucket',

  // Undercarriage, tyres and parts
  'tracks', 'rubber tracks', 'steel tracks', 'undercarriage', 'tires', 'tyres',
  'filter', 'hydraulic hose', 'cutting edge', 'bucket teeth', 'final drive',

  // Service / rental / fleet intent
  'planned maintenance', 'pm program', 'preventive maintenance', 'fleet management',
  'machine iq', 'operator training', 'osha',
  'short term rental', 'long term rental', 'rental fleet', 'lease',
  'lift capacity', 'operating capacity', 'rated operating capacity', 'roc',
  'dig depth', 'lift height', 'horsepower', 'hp'
];


// Catches the model designations Bobcat's lines carry:
//   Skid steer / CTL      S64, S66, S70, S76, S86, T64, T66, T76, T86
//   Mini track loader     MT55, MT85, MT100
//   Excavator             E10, E20, E26, E32, E35, E42, E50, E60, E88
//   Telehandler           V519, V723, TL519, TL723
//   Toolcat / UTV         UW56, UV34, UTV
//   Compact tractor       CT1021, CT2025, CT2535, CT4045
//   Zero-turn mower       ZT2000, ZT3500, ZT6000
//   Articulated loader    L23, L28, L65, L85
// Single-letter families are split out and require 2-3 digits: every real
// one is in that range (S64-S86, T64-T86, E10-E88, L23-L85, V519/V723), and
// allowing 1 digit made 'lot 5 building T 3' and 'V 8 engine' score as
// equipment mentions. 'Suite E 200' still slips through; it is worth 8 points
// out of ~100, so a rare false positive is cheaper than missing a real model.
const MODEL_REGEX = /\b(?:(?:UW|ZT|MT|CT|TL|UV|UTV|CTL)[\s-]?\d{1,4}|[STELV][\s-]?\d{2,3})(?:[.-]\d+)?(?:[A-Z]+)?\b/i;

const SPAM_NAME_PATTERNS = [
  /^test\b/i, /^asdf/i, /^qwer/i, /^(.)\1{2,}$/, /^[a-z]{1,2}$/i,
  /^\d/, /^xxx/i, /^aaa/i, /^name\b/i
];

const DEFAULT_SCORING_RULES = {
  tiers: { hot: 75, warm: 50, cool: 25 },
  serviceArea: {
    texasPoints: 25,
    adjacentPoints: 12,
    otherPoints: 5,
    texasPrefixes: DEFAULT_TEXAS_PREFIXES,
    adjacentPrefixes: DEFAULT_ADJACENT_PREFIXES
  },
  commentQuality: {
    detailedChars: 200,    detailedPoints: 25,
    substantialChars: 100, substantialPoints: 20,
    moderateChars: 50,     moderatePoints: 15,
    shortChars: 20,        shortPoints: 8,
    briefPoints: 2
  },
  buyIntent: {
    urgencyPoints: 10,   urgencyKeywords: DEFAULT_URGENCY_KEYWORDS,
    pricingPoints: 8,    pricingKeywords: DEFAULT_PRICING_KEYWORDS,
    timeframePoints: 6,  timeframeKeywords: DEFAULT_TIMEFRAME_KEYWORDS,
    equipmentPoints: 8,  equipmentKeywords: DEFAULT_EQUIPMENT_KEYWORDS
  },
  legitimacy: {
    disposableEmailDeduction: 15,
    suspiciousNameDeduction: 10,
    fakePhoneDeduction: 8,
    allCapsDeduction: 3,
    invalidEmailDeduction: 5,
    disposableDomains: DEFAULT_DISPOSABLE_DOMAINS
  }
};

function scoreLead(lead, rules = DEFAULT_SCORING_RULES) {
  const sa = rules.serviceArea, cq = rules.commentQuality, bi = rules.buyIntent, lg = rules.legitimacy;
  const breakdown = [];
  let total = 0;

  // A) Service Area
  let pts = 0, status = 'miss', detail = 'No ZIP provided';
  if (lead.zip && /^\d{5}/.test(lead.zip)) {
    const prefix = lead.zip.slice(0, 2);
    if (sa.texasPrefixes.includes(prefix))         { pts = sa.texasPoints;    status = 'hit';     detail = 'Indiana (primary service area)'; }
    else if (sa.adjacentPrefixes.includes(prefix)) { pts = sa.adjacentPoints; status = 'partial'; detail = 'Adjacent state'; }
    else                                            { pts = sa.otherPoints;    status = 'partial'; detail = 'Out of service area'; }
  }
  const saMax = Math.max(sa.texasPoints, sa.adjacentPoints, sa.otherPoints);
  breakdown.push({ label: 'Service Area', detail, points: pts, max: saMax, status });
  total += pts;

  // B) Comment Quality
  pts = 0; status = 'miss'; detail = 'No comment';
  const comment = (lead.comment || '').trim();
  if (comment) {
    const len = comment.length;
    if      (len >= cq.detailedChars)    { pts = cq.detailedPoints;    status = 'hit';     detail = `Detailed (${len} chars)`; }
    else if (len >= cq.substantialChars) { pts = cq.substantialPoints; status = 'hit';     detail = `Substantial (${len} chars)`; }
    else if (len >= cq.moderateChars)    { pts = cq.moderatePoints;    status = 'partial'; detail = `Moderate (${len} chars)`; }
    else if (len >= cq.shortChars)       { pts = cq.shortPoints;       status = 'partial'; detail = `Short (${len} chars)`; }
    else                                  { pts = cq.briefPoints;       status = 'partial'; detail = `Very brief (${len} chars)`; }
  }
  const cqMax = Math.max(cq.detailedPoints, cq.substantialPoints, cq.moderatePoints, cq.shortPoints, cq.briefPoints);
  breakdown.push({ label: 'Comment Quality', detail, points: pts, max: cqMax, status });
  total += pts;

  // C) Buy Intent
  pts = 0;
  const hits = [];
  const lc = comment.toLowerCase();
  if (bi.urgencyKeywords.some(k => lc.includes(k.toLowerCase())))                              { pts += bi.urgencyPoints;   hits.push('urgency'); }
  if (bi.pricingKeywords.some(k => lc.includes(k.toLowerCase())))                              { pts += bi.pricingPoints;   hits.push('pricing'); }
  if (bi.timeframeKeywords.some(k => lc.includes(k.toLowerCase())))                            { pts += bi.timeframePoints; hits.push('timeframe'); }
  if (bi.equipmentKeywords.some(k => lc.includes(k.toLowerCase())) || MODEL_REGEX.test(comment)) { pts += bi.equipmentPoints; hits.push('specific equipment'); }
  const biMax = bi.urgencyPoints + bi.pricingPoints + bi.timeframePoints + bi.equipmentPoints;
  pts = Math.min(pts, biMax);
  status = pts >= biMax * 0.66 ? 'hit' : pts >= biMax * 0.25 ? 'partial' : 'miss';
  detail = hits.length ? hits.join(', ') : (comment ? 'No buy signals detected' : 'No comment to analyze');
  breakdown.push({ label: 'Buy Intent', detail, points: pts, max: biMax, status });
  total += pts;

  // D) Legitimacy
  const lgMax = 20;
  pts = lgMax;
  const flags = [];
  if (lead.contactEmail) {
    const domain = lead.contactEmail.split('@')[1]?.toLowerCase() || '';
    if (lg.disposableDomains.some(d => domain.includes(d.toLowerCase()))) { pts -= lg.disposableEmailDeduction; flags.push('disposable email'); }
    if (!validEmail(lead.contactEmail))                                    { pts -= lg.invalidEmailDeduction;    flags.push('invalid email format'); }
  }
  const name = (lead.customerName || '').trim();
  if (SPAM_NAME_PATTERNS.some(re => re.test(name)))   { pts -= lg.suspiciousNameDeduction; flags.push('suspicious name'); }
  else if (name.length === 1)                          { pts -= 5;                          flags.push('one-character name'); }
  if (lead.phone) {
    const digits = lead.phone.replace(/\D/g, '');
    if (digits.length >= 7 && (/^(\d)\1+$/.test(digits) || ['1234567890', '0000000000', '1111111111'].includes(digits))) {
      pts -= lg.fakePhoneDeduction; flags.push('fake phone');
    }
  }
  if (comment.length > 0 && comment.length < 30 && comment === comment.toUpperCase() && /[A-Z]/.test(comment)) {
    pts -= lg.allCapsDeduction; flags.push('all-caps brief comment');
  }
  pts = Math.max(pts, 0);
  status = pts >= lgMax * 0.9 ? 'hit' : pts >= lgMax * 0.5 ? 'partial' : 'miss';
  detail = flags.length ? flags.join(', ') : 'No red flags';
  breakdown.push({ label: 'Legitimacy', detail, points: pts, max: lgMax, status });
  total += pts;

  // Tier field values are shown to users directly (in badges, chips, filters).
  // Renamed from "Hot" to "Urgent" for clearer semantics.
  // NOTE: the config field `rules.tiers.hot` stays as `hot` to avoid a
  // Firestore data migration — only the derived tier name changes.
  const tier =
    total >= rules.tiers.hot  ? 'Urgent'  :
    total >= rules.tiers.warm ? 'Warm' :
    total >= rules.tiers.cool ? 'Cool' : 'Cold';

  return { total, tier, breakdown };
}

const TIER_STYLES = {
  Urgent: { bg: 'bg-brand-50',  text: 'text-brand-700',  bar: 'bg-brand-500', icon: '🚨', dot: 'bg-brand-500' },
  Warm:   { bg: 'bg-amber-50',  text: 'text-amber-700',  bar: 'bg-amber-500', icon: '⚡', dot: 'bg-amber-500' },
  Cool:   { bg: 'bg-sky-50',    text: 'text-sky-700',    bar: 'bg-sky-500',   icon: '·',  dot: 'bg-sky-500'   },
  Cold:   { bg: 'bg-stone-100', text: 'text-stone-500',  bar: 'bg-stone-400', icon: '·',  dot: 'bg-stone-400' }
};

/* ===================== STALENESS / AGING ===================== */

const DEFAULT_STALENESS = {
  enabled: true,
  thresholds: {
    // Hours a lead can sit in each status before being flagged as stale.
    // null/0 = never goes stale.
    New: 24,           // 1 day to review, fill in and assign
    Working: 168,      // fallback only — a Working lead with a deadline ignores this
    Pending: 168,      // 7 days
    Wanted: 336,       // 14 days
    Prospect: null,    // prospects are long-term — never stale
    Completed: null,
    Lost: null,
    Unqualified: null,
    Dead: null,
    Cancelled: null
  }
};
// Thresholds ensurePipelineStatuses adds to a stored config that predates them.
const PIPELINE_STALENESS_DEFAULTS = {
  Prospect: null, Pending: 168, Wanted: 336, Completed: null, Dead: null, Lost: null, Unqualified: null
};

function getLastActivityAt(lead) {
  let latest = new Date(lead.createdDate || lead.dateSubmitted || Date.now()).getTime();
  (lead.history || []).forEach(h => {
    const t = new Date(h.timestamp).getTime();
    if (t > latest) latest = t;
  });
  (lead.internalComments || []).forEach(c => {
    const t = new Date(c.timestamp).getTime();
    if (t > latest) latest = t;
  });
  return latest;
}

function getLeadAgeHours(lead) {
  return (Date.now() - getLastActivityAt(lead)) / (1000 * 60 * 60);
}

function isLeadStale(lead, staleness) {
  // A Working deadline is absolute: it holds even if staleness tracking is off
  // globally, because a rep explicitly promised a date.
  const deadline = getWorkingDeadline(lead);
  if (deadline) return new Date(deadline).getTime() - Date.now() <= 0;

  if (!staleness?.enabled) return false;
  const threshold = staleness.thresholds?.[lead.status];
  if (!threshold || threshold <= 0) return false;
  return getLeadAgeHours(lead) > threshold;
}

function getStaleness(lead, staleness) {
  // Working leads with a deadline ignore the activity clock entirely — working
  // a lead shouldn't buy it more time than the rep asked for.
  const deadline = getWorkingDeadline(lead);
  if (deadline) {
    const ms = new Date(deadline).getTime() - Date.now();
    const stale = ms <= 0;
    return {
      hours: getLeadAgeHours(lead),
      threshold: null,
      stale,
      approaching: !stale && ms <= 3 * 86400000,   // final three days
      tracked: true,
      workingUntil: deadline,
      daysLeft: Math.max(0, Math.ceil(ms / 86400000))
    };
  }

  const hours = getLeadAgeHours(lead);
  const threshold = staleness?.thresholds?.[lead.status];
  const enabled = !!staleness?.enabled;
  const tracked = enabled && threshold && threshold > 0;
  const stale = tracked && hours > threshold;
  // "approaching" = past 75% of the threshold but not yet stale
  const approaching = tracked && !stale && hours > threshold * 0.75;
  return { hours, threshold, stale, approaching, tracked };
}

function formatAge(hours) {
  if (hours < 1) {
    const m = Math.max(1, Math.round(hours * 60));
    return `${m}m`;
  }
  if (hours < 24) return `${Math.round(hours)}h`;
  const days = hours / 24;
  if (days < 7) return `${Math.round(days)}d`;
  const weeks = days / 7;
  if (weeks < 5) return `${Math.round(weeks)}w`;
  const months = days / 30;
  return `${Math.round(months)}mo`;
}

/* ===================== DUPLICATE DETECTION ===================== */

const DEFAULT_DUPLICATE_DETECTION = {
  enabled: true,
  withinDays: 90
};

// Format a Date for use as the value of <input type="datetime-local">.
// That input expects local time WITHOUT a timezone suffix (e.g. "2026-05-19T20:08").
// new Date().toISOString().slice(0,16) is wrong here — it produces UTC, which the input
// then mis-displays as if it were local time (off by however many hours from UTC).
function toLocalDateTimeInputValue(d = new Date()) {
  const pad = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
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

function findDuplicates(candidate, leads, config = DEFAULT_DUPLICATE_DETECTION) {
  if (!config?.enabled) return [];
  const cutoff = Date.now() - (config.withinDays || 90) * 24 * 60 * 60 * 1000;
  const results = [];
  for (const lead of leads) {
    const createdTime = new Date(lead.createdDate || lead.dateSubmitted || 0).getTime();
    if (createdTime < cutoff) continue;
    const matchedOn = getMatchedOn(lead, candidate);
    if (matchedOn.length > 0) results.push({ lead, matchedOn });
  }
  // Sort newest first
  return results.sort((a, b) => new Date(b.lead.createdDate) - new Date(a.lead.createdDate));
}



export default function BobcatIndyCRM() {
  const [view, setView] = useState(() => {
    // Allow ?view=users or ?view=leads etc. via URL — used by email notifications
    try {
      const requested = new URLSearchParams(window.location.search).get('view');
      const valid = [HOME_VIEW, 'todo', ...STAGE_VIEWS, 'submittals', 'requests', 'finance', 'trade-ins', 'add', 'reports', 'users', 'settings',
        TELEMATICS_BOARD_VIEW, TELEMATICS_SERVICE_VIEW, TELEMATICS_CODES_VIEW, TELEMATICS_SETTINGS_VIEW, TELEMATICS_DASHBOARD_VIEW, TELEMATICS_EXPORTS_VIEW, WORKSPACE_PICKER_VIEW, CUSTOMER_MAP_VIEW];
      // ?case=<id> (bump emails, step 4) opens the board.
      if (new URLSearchParams(window.location.search).get('case')) return TELEMATICS_BOARD_VIEW;
      if (requested && valid.includes(requested)) return requested;
      if (requested && MOVED_VIEWS[requested]) return MOVED_VIEWS[requested][0];
    } catch { /* ignore */ }
    return DEFAULT_VIEW;
  });
  const [leads, setLeads] = useState([]);
  // Indy's records that hang off leads but can also stand alone (see
  // pipeline.js): operations requests, trade-in evaluations, finance deals.
  const [records, setRecords] = useState({ requests: [], tradeIns: [], finance: [] });
  const [config, setConfig] = useState(DEFAULT_CONFIG);
  const [users, setUsers] = useState([SYSTEM_UNASSIGNED]);
  const [accessRequests, setAccessRequests] = useState([]);
  const [currentUserId, setCurrentUserId] = useState(null);
  const [loaded, setLoaded] = useState(false);
  const [selectedLead, setSelectedLead] = useState(null);
  // A record to open on arrival — set by the top-bar search. `leadId` means it
  // opens inside that lead's panel; otherwise in its Back Office list.
  const [focusRecord, setFocusRecord] = useState(null);
  const [toast, setToast] = useState(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  // One-shot signal sent when a stat chip is clicked. LeadsView consumes it and clears.
  const [leadsPrefilter, setLeadsPrefilter] = useState(null);
  // Lead ID requested via URL query param (?lead=xyz) — set once on first render,
  // consumed by an effect below as soon as the leads subscription has data.
  const [requestedLeadId, setRequestedLeadId] = useState(() => {
    try {
      return new URLSearchParams(window.location.search).get('lead');
    } catch {
      return null;
    }
  });

  // Stat chip handler — switches to a leads-style view and sets the prefilter signal.
  // For sales reps who can't see the team-wide Leads view, keep them on their own
  // scoped view instead.
  const applyChipFilter = (preset) => {
    // Chips only render on the step dashboards, so the table the
    // chip filters is already on screen — stay on it.
    if (!STAGE_VIEWS.includes(view)) setView(DEFAULT_VIEW);
    setLeadsPrefilter(preset);
  };

  // Watch Firebase Auth state — runs once on mount, persists across sign-in/sign-out
  useEffect(() => {
    const unsubAuth = watchAuthState((firebaseUser) => {
      setCurrentUserId(firebaseUser?.uid || null);
      sessionSignInMethod(firebaseUser).then(m => setSignInMethod(m));
      // Once auth state is determined, the UI can render (login screen or app)
      setLoaded(true);
    });
    // Safety net: if auth never resolves, render anyway after 4s
    const t = setTimeout(() => setLoaded(true), 4000);
    return () => { unsubAuth(); clearTimeout(t); };
  }, []);

  // Subscribe to Firestore collections only when signed in.
  // Firestore listeners that start while unauthenticated immediately fail with
  // permission-denied and don't auto-retry, so we wait for an actual user.
  useEffect(() => {
    if (!currentUserId) {
      // Reset to defaults when signed out so a re-sign-in starts clean
      setLeads([]);
      setRecords({ requests: [], tradeIns: [], finance: [] });
      setConfig(DEFAULT_CONFIG);
      setUsers([SYSTEM_UNASSIGNED]);
      setAccessRequests([]);
      return;
    }

    // Leads and records subscribe in their own effect below, once the user's
    // lead access is known — a telematics-only account is refused them.
    const unsubConfig = subscribeToConfig((data) => {
      const merged = {
        ...DEFAULT_CONFIG,
        scoringRules: DEFAULT_SCORING_RULES,
        staleness: DEFAULT_STALENESS,
        duplicateDetection: DEFAULT_DUPLICATE_DETECTION,
        ...data
      };
      setConfig(ensurePipelineStatuses(ensureWorkingStatus(ensureJunkStatus(merged)), PIPELINE_STALENESS_DEFAULTS));
    });

    const unsubUsers = subscribeToUsers((data) => {
      // Always include the system "Unassigned" pseudo-user even if it's not in Firestore yet
      const hasSystem = data.some(u => u.id === 'u_1');
      setUsers(sortUsersByName(hasSystem ? data : [SYSTEM_UNASSIGNED, ...data]));
    });

    return () => {
      unsubConfig(); unsubUsers();
    };
  }, [currentUserId]);

  // Strip the ?view= query param after sign-in so refresh doesn't keep re-applying it.
  useEffect(() => {
    if (!currentUserId) return;
    try {
      const url = new URL(window.location);
      if (url.searchParams.has('view')) {
        url.searchParams.delete('view');
        window.history.replaceState({}, '', url.toString());
      }
    } catch { /* ignore */ }
  }, [currentUserId]);

  // Auto-open a lead requested via URL query param (e.g. from an email "View Lead" link).
  // Waits until the user is signed in and leads have started loading. Cleans the URL afterward.
  useEffect(() => {
    if (!requestedLeadId || !currentUserId) return;
    const lead = leads.find(l => l.id === requestedLeadId);
    if (!lead) return;  // not yet loaded, or doesn't exist / no permission — try again on next sync

    setSelectedLead(lead);
    setRequestedLeadId(null);
    // ?lead= stays in the URL: the lead page is a page, so a refresh or a
    // shared link reopens it. The sync effect below keeps it current.
  }, [requestedLeadId, currentUserId, leads]);

  // The lead page and the address bar move together: opening a lead adds a
  // history entry (?lead=<id>), so the browser's Back button returns to the
  // list; closing removes the param. The list's scroll position is restored.
  const listScrollRef = useRef(0);
  const leadsRef = useRef(leads);
  leadsRef.current = leads;
  useEffect(() => {
    try {
      const url = new URL(window.location);
      const inUrl = url.searchParams.get('lead');
      const id = selectedLead ? selectedLead.id : null;
      if (id && inUrl !== id) {
        if (!inUrl) listScrollRef.current = window.scrollY;
        url.searchParams.set('lead', id);
        window.history.pushState({ lmtLead: id }, '', url.toString());
        window.scrollTo(0, 0);
      } else if (!id && inUrl && !requestedLeadId) {
        url.searchParams.delete('lead');
        window.history.replaceState({}, '', url.toString());
      }
    } catch { /* history unavailable — the page still works */ }
  }, [selectedLead && selectedLead.id]);
  useEffect(() => {
    const onPop = () => {
      const id = new URLSearchParams(window.location.search).get('lead');
      const lead = id ? leadsRef.current.find(l => l.id === id) : null;
      setSelectedLead(lead || null);
      if (!lead) { setFocusRecord(null); setTimeout(() => window.scrollTo(0, listScrollRef.current || 0), 0); }
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  const closeLead = () => {
    setFocusRecord(null);
    // Opened in this session: step back, which also restores the list's URL.
    if (window.history.state && window.history.state.lmtLead) { window.history.back(); return; }
    setSelectedLead(null);
    setTimeout(() => window.scrollTo(0, listScrollRef.current || 0), 0);
  };

  // Save helpers — all Firestore-backed now
  const saveConfig = async (patch) => {
    try { await saveConfigDoc(patch); }
    catch (e) { showToast('Failed to save settings', 'error'); }
  };

  const showToast = (message, kind = 'success') => {
    setToast({ message, kind });
    setTimeout(() => setToast(null), 2800);
  };

  // Determine current user and auth state
  const currentUser = useMemo(() => {
    if (!currentUserId) return null;
    return users.find(u => u.id === currentUserId && !u.isSystem) || null;
  }, [currentUserId, users]);

  // An admin reset this user's password: they choose their own before going
  // on (ChangePasswordScreen). Set locally once done, so a failed flag write
  // can't trap them on that screen.
  const [pwChangedLocally, setPwChangedLocally] = useState(false);
  // How this session signed in. A Microsoft sign-in never asks for a new
  // password — the password isn't what they used (Dec 28).
  const [signInMethod, setSignInMethod] = useState('');
  const mustChangePassword = !!currentUser?.mustChangePassword && !pwChangedLocally && signInMethod !== 'microsoft';

  // Module access (src/lib/access.js). Both are false until the user's profile
  // has loaded, so nothing subscribes before we know what they may read.
  const leadAccess = hasLeadAccess(currentUser);
  const telematicsAccess = hasTelematicsAccess(currentUser);

  // Leads and the back-office records. Keyed on lead access, the same way the
  // access-request listener below is keyed on role: firestore.rules refuses
  // these to a telematics-only account (Erin, Nov 2026), and a refused
  // listener would just sit there erroring.
  useEffect(() => {
    if (!leadAccess) {
      setLeads([]);
      setRecords({ requests: [], tradeIns: [], finance: [] });
      return;
    }
    const unsubLeads = subscribeToLeads((data) => {
      // Present legacy 'Qualified' leads as 'Working' immediately. The stored
      // value is rewritten separately (see the migration effect below); until
      // that lands, this keeps every filter, chart and dropdown coherent.
      setLeads(data.map(normalizeLeadStatus));
    });
    const unsubRecords = ['requests', 'tradeIns', 'finance'].map(kind =>
      subscribeToRecords(kind, (data) => setRecords(r => ({ ...r, [kind]: data }))));
    return () => { unsubLeads(); unsubRecords.forEach(u => u()); };
  }, [leadAccess]);

  // Telematics → Code List. null = still loading.
  const [telematicsCodes, setTelematicsCodes] = useState(null);
  const [telematicsCodesError, setTelematicsCodesError] = useState(null);
  useEffect(() => {
    if (!telematicsAccess) { setTelematicsCodes(null); setTelematicsCodesError(null); return; }
    return subscribeToTelematicsCodes(
      (data) => { setTelematicsCodes((data || []).map(cleanCodeDoc)); setTelematicsCodesError(null); },
      (err) => setTelematicsCodesError(err && err.code ? err.code : 'error'));
  }, [telematicsAccess]);

  // Telematics → Board (cases) and Settings (destinations). Settings is
  // undefined while loading and null when it has never been saved.
  const [telematicsCases, setTelematicsCases] = useState(null);
  const [telematicsCasesError, setTelematicsCasesError] = useState(null);
  const [telematicsSettings, setTelematicsSettings] = useState(undefined);
  const [telematicsSettingsError, setTelematicsSettingsError] = useState(null);
  const [telematicsWipStatus, setTelematicsWipStatus] = useState(null);
  useEffect(() => {
    if (!telematicsAccess) {
      setTelematicsCases(null); setTelematicsCasesError(null);
      setTelematicsSettings(undefined); setTelematicsSettingsError(null);
      return;
    }
    const unsubCases = subscribeToTelematicsCases(
      (data) => { setTelematicsCases(data); setTelematicsCasesError(null); },
      (err) => setTelematicsCasesError(err && err.code ? err.code : 'error'));
    const unsubSettings = subscribeToTelematicsConfig(
      (data) => { setTelematicsSettings(data); setTelematicsSettingsError(null); },
      (err) => setTelematicsSettingsError(err && err.code ? err.code : 'error'));
    const unsubWip = subscribeToTelematicsWipStatus(setTelematicsWipStatus);
    return () => { unsubCases(); unsubSettings(); unsubWip(); };
  }, [telematicsAccess]);
  // Service contacts, one per machine (client, Dec 11). { key: doc }.
  const [telematicsContacts, setTelematicsContacts] = useState([]);
  useEffect(() => {
    if (!telematicsAccess) { setTelematicsContacts([]); return; }
    return subscribeToTelematicsContacts((data) => setTelematicsContacts(data || []), () => setTelematicsContacts([]));
  }, [telematicsAccess]);
  const telematicsContactsByKey = useMemo(
    () => Object.fromEntries(telematicsContacts.map(d => [d.id, d])), [telematicsContacts]);
  const telematicsWipReceivedAt = (telematicsWipStatus && telematicsWipStatus.lastGood && telematicsWipStatus.lastGood.receivedAt) || '';
  const telematicsCodesById = useMemo(
    () => Object.fromEntries((telematicsCodes || []).map(c => [c.code || c.id, c])), [telematicsCodes]);
  const telematicsDestinations = useMemo(
    () => (telematicsSettings && Array.isArray(telematicsSettings.destinations) ? telematicsSettings.destinations : []),
    [telematicsSettings]);
  // New cases on each board (Fault Codes / Service Due), and both together.
  const telematicsNewByKind = useMemo(() => {
    const n = { fault: 0, service: 0 };
    (telematicsCases || []).forEach(c => { if (caseTab(c) === 'new') n[caseKind(c)]++; });
    return n;
  }, [telematicsCases]);
  const telematicsNewCount = telematicsNewByKind.fault + telematicsNewByKind.service;

  // The open case page. ?case=<id> opens one on arrival and stays in the URL
  // while it is open, so a refresh (or a bump email link) reopens it.
  const [selectedCaseId, setSelectedCaseId] = useState(() => {
    try { return new URLSearchParams(window.location.search).get('case'); } catch { return null; }
  });
  useEffect(() => {
    try {
      const url = new URL(window.location);
      if (selectedCaseId) url.searchParams.set('case', selectedCaseId); else url.searchParams.delete('case');
      window.history.replaceState({}, '', url.toString());
    } catch { /* history unavailable */ }
  }, [selectedCaseId]);

  // Crash reports say who was signed in and on which screen (self-repair loop).
  useEffect(() => { setErrorContext({ userId: currentUserId || '' }); }, [currentUserId]);
  useEffect(() => { setErrorContext({ view: selectedLead ? `${view}/lead` : view }); }, [view, selectedLead]);

  // accessRequests is admin-read-only (see firestore.rules) and only the Users tab
  // consumes it, so a rep subscribing just left a permission-denied listener
  // retrying in the background.
  //
  // This lives in its own effect deliberately: the main subscription effect runs
  // as soon as we have a uid, which is BEFORE the users collection has loaded —
  // `currentUser` is still null there, so gating on role inside it would stop
  // admins subscribing too. Keying on the resolved role instead means this fires
  // once the role is actually known, and again if it ever changes.
  useEffect(() => {
    if (currentUser?.role !== 'admin') {
      setAccessRequests([]);
      return;
    }
    const unsub = subscribeToAccessRequests((data) => setAccessRequests(data));
    return () => unsub();
  }, [currentUser?.role]);

  // One-time rewrite of leads still storing the old 'Qualified' status.
  // Admin-only, and self-limiting: once a lead is written it no longer carries
  // `_migratedFrom`, so this stops firing on its own. The ref keeps a slow write
  // batch from being started twice while the first is still in flight.
  const migrationRan = useRef(false);
  useEffect(() => {
    if (currentUser?.role !== 'admin') return;
    if (migrationRan.current) return;

    const stragglers = leads.filter(l => l._migratedFrom);
    if (stragglers.length === 0) return;

    migrationRan.current = true;
    (async () => {
      let done = 0;
      for (const lead of stragglers) {
        try {
          // A lead that was waiting as a submittal becomes a done deal whose
          // submittal is still open in the back office queue. It counts as
          // completed from now, so it gets its 30 days in Completed.
          const extra = {};
          if (lead.status === WON_STATUS) {
            const nowIso = new Date().toISOString();
            extra.statusChangedAt = nowIso;
            extra.completedAt = nowIso;
            if (lead.salesRequest && !lead.salesRequest.status) extra.salesRequest = { ...lead.salesRequest, status: SUBMITTAL_OPEN };
          }
          await updateLeadDoc(lead.id, {
            status: lead.status,
            ...extra,
            history: [
              ...(lead.history || []),
              {
                id: uid('h'),
                type: 'status_change',
                timestamp: new Date().toISOString(),
                actor: null,
                from: lead._migratedFrom,
                to: lead.status,
                systemNote: 'Status renamed'
              }
            ]
          });
          done++;
        } catch (e) {
          console.error('Status rename migration failed for', lead.id, e);
        }
      }
      if (done > 0) {
        const names = [...new Set(stragglers.map(l => `${l._migratedFrom} to ${l.status}`))].join(', ');
        showToast(`Renamed ${names} on ${done} lead${done === 1 ? '' : 's'}`, 'success');
      }
    })();
  }, [currentUser?.role, leads]);

  // ---- Dashboards (src/lib/access.js → WORKSPACES) ----
  // The first screen after sign-in: admins choose a dashboard; everyone else
  // lands in theirs. A link that asked for something (?view / ?lead / ?case,
  // e.g. from an email) skips it, and a refresh returns to the dashboard this
  // tab was in (sessionStorage — a new tab or a new sign-in asks again).
  const deepLinkRef = useRef((() => {
    try { const q = new URLSearchParams(window.location.search); return !!(q.get('view') || q.get('lead') || q.get('case')); }
    catch { return false; }
  })());
  const landedRef = useRef(false);
  useEffect(() => {
    if (!currentUser) { landedRef.current = false; return; }
    if (landedRef.current) return;
    landedRef.current = true;
    if (deepLinkRef.current) { deepLinkRef.current = false; return; }
    let remembered = '';
    try { remembered = window.sessionStorage.getItem('lmt.workspace') || ''; } catch { /* storage blocked */ }
    setView(landingView(currentUser, DEFAULT_VIEW, remembered));
  }, [currentUser]);

  // The dashboard the left menu shows. It follows the view (a To Do item or a
  // search result that opens a Back Office record switches with it); Users
  // and Settings keep whichever dashboard you came from.
  const [workspace, setWorkspace] = useState(null);
  const myWorkspaces = useMemo(() => workspacesFor(currentUser), [currentUser]);
  const viewWorkspace = workspaceOfView(view);
  useEffect(() => { if (viewWorkspace && viewWorkspace !== workspace) setWorkspace(viewWorkspace); }, [viewWorkspace]);   // eslint-disable-line react-hooks/exhaustive-deps
  const activeWorkspace = (viewWorkspace && myWorkspaces.includes(viewWorkspace) ? viewWorkspace : null)
    || (myWorkspaces.includes(workspace) ? workspace : null) || myWorkspaces[0] || null;
  useEffect(() => {
    if (!activeWorkspace || view === WORKSPACE_PICKER_VIEW) return;
    try { window.sessionStorage.setItem('lmt.workspace', activeWorkspace); } catch { /* storage blocked */ }
  }, [activeWorkspace, view]);

  // Safety redirect: if a user lands on a view they can't access (e.g. via deep link
  // or after a role change while signed in), bounce them to the role-appropriate
  // default (Leads for admins/dept mgrs, My Open for sales reps).
  useEffect(() => {
    if (!currentUser) return;
    if (MOVED_VIEWS[view]) { goTo(view); return; }
    if (RETIRED_VIEWS.includes(view) || !canAccessView(view, currentUser)) {
      setView(getDefaultView(currentUser));
    }
  }, [view, currentUser]);

  const hasAdmin = useMemo(
    () => users.some(u => u.role === 'admin' && !u.isSystem),
    [users]
  );

  // Split leads into active (everything users actively work with) vs archived (closed >=30 days).
  // All views except the dedicated Archived tab work with activeLeads only.
  const archivedLeads = useMemo(() => {
    const now = new Date();
    return leads.filter(l => isLeadArchived(l, now, config));
  }, [leads, config.closedStatuses]);
  const activeLeads = useMemo(() => {
    const archivedIds = new Set(archivedLeads.map(l => l.id));
    return leads.filter(l => !archivedIds.has(l.id));
  }, [leads, archivedLeads]);

  // Junk is carved out of the active set. `pipelineLeads` is what every normal
  // view, counter and report reads, so junk never pollutes totals or win rate.
  // `junkLeads` backs the Junk tab only. Once a junk lead passes the 30-day
  // archive threshold it drops out of BOTH (it lands in archivedLeads instead).
  const junkLeads = useMemo(
    () => activeLeads.filter(l => l.status === JUNK_STATUS),
    [activeLeads]
  );
  const pipelineLeads = useMemo(
    () => activeLeads.filter(l => l.status !== JUNK_STATUS),
    [activeLeads]
  );

  // The four step dashboards. Each bucket holds the leads in that step that the
  // current user may see: admins everything, reps their own plus (Incoming only)
  // unowned leads. Sidebar badges, the picker's counts, the top-bar chips and the
  // tables all read these same buckets, so a count can never disagree with its list.
  const stageLeads = useMemo(() => {
    const out = Object.fromEntries(PIPELINE_STAGES.map(s => [s.id, []]));
    if (!currentUser) return out;
    const closed = getClosedStatuses(config);
    for (const l of pipelineLeads) {
      const st = stageOfLead(l, closed);
      // Reps also see leads they entered by hand, wherever they went — this is
      // what the old My Created Leads view was for (watch-only in the table).
      if (out[st] && (isLeadVisibleInStage(l, st, currentUser) || isCreatedByUser(l, currentUser.id))) out[st].push(l);
    }
    return out;
  }, [pipelineLeads, config.closedStatuses, currentUser]);

  // Records this user may see (admins all; reps their own), per kind.
  const visibleRecords = useMemo(() => {
    const out = { requests: [], tradeIns: [], finance: [] };
    if (!currentUser) return out;
    for (const k of Object.keys(out)) out[k] = records[k].filter(r => isOwnRecordVisible(r, currentUser));
    return out;
  }, [records, currentUser]);
  const visibleRequests = visibleRecords.requests;
  const openRequestCount = visibleRequests.filter(r => OPEN_REQUEST_STATUSES.includes(r.status)).length;
  const openFinanceCount = visibleRecords.finance.filter(f => !FINANCE_CLOSED_STATUSES.includes(f.admin?.dealStatus)).length;
  const pendingTradeInCount = visibleRecords.tradeIns.filter(t => tradeInStatus(t) === 'Awaiting Approval').length;

  // The Sales Submittals queue: every lead with a submittal, whatever its
  // status or age (an archived lead's submittal can still be open). Admins see
  // all; reps the ones on their leads or that they submitted.
  const submittalLeads = useMemo(() => {
    if (!currentUser) return [];
    return leads.filter(l => l.salesRequest && l.status !== JUNK_STATUS && (
      currentUser.role === 'admin'
      || l.assignedTo === currentUser.id || l.secondaryAssignedTo === currentUser.id
      || l.salesRequest.submittedBy === currentUser.id));
  }, [leads, currentUser]);
  const openSubmittalCount = submittalLeads.filter(l => submittalStatus(l) === SUBMITTAL_OPEN).length;

  // The Archived tab on Completed: admins see every archived lead, reps the ones
  // that were theirs (as on the Completed dashboard).
  const visibleArchivedLeads = useMemo(() => !currentUser ? [] : archivedLeads.filter(l =>
    isLeadVisibleInStage(l, STAGE_COMPLETED, currentUser) || isCreatedByUser(l, currentUser.id)),
  [archivedLeads, currentUser]);

  // What the top-bar search looks through: exactly what this user can open.
  // Admins: every lead, junk and archived included. Reps: the leads on their
  // dashboards plus their archived ones, and their own records.
  const searchScope = useMemo(() => {
    if (!currentUser) return { leads: [], requests: [], tradeIns: [], finance: [] };
    const leadsForSearch = currentUser.role === 'admin'
      ? leads
      : [...Object.values(stageLeads).flat(), ...visibleArchivedLeads];
    return { leads: leadsForSearch, ...visibleRecords };
  }, [currentUser, leads, stageLeads, visibleArchivedLeads, visibleRecords]);
  const searchLeadIds = useMemo(() => new Set(searchScope.leads.map(l => l.id)), [searchScope]);
  // Customer Map (Dec 17): where each ZIP is. Only loaded once the map is opened.
  const [zipGeo, setZipGeo] = useState(null);
  useEffect(() => {
    if (view !== CUSTOMER_MAP_VIEW || zipGeo !== null || !currentUserId) return;
    return subscribeToZipGeo(setZipGeo);
  }, [view, currentUserId]);   // eslint-disable-line react-hooks/exhaustive-deps
  const mapLeads = useMemo(() => searchScope.leads.filter(l => l.status !== JUNK_STATUS), [searchScope]);
  const mapMachines = useMemo(() => (telematicsAccess ? machinePoints(telematicsCases || [], caseCustomerName) : null), [telematicsAccess, telematicsCases]);

  const stepLabelOf = (lead) => {
    if (isLeadArchived(lead, new Date(), config)) return 'Archived';
    if (lead.status === JUNK_STATUS) return 'Junk';
    const st = stageOfLead(lead, getClosedStatuses(config));
    return PIPELINE_STAGES.find(s => s.id === st)?.label || '';
  };

  // A record picked in search opens inside its customer's lead panel when the
  // user can see that lead; otherwise in its Back Office list.
  const openRecordFromSearch = (kind, rec) => {
    const lead = rec.leadId && searchLeadIds.has(rec.leadId) ? leads.find(l => l.id === rec.leadId) : null;
    setFocusRecord({ kind, id: rec.id, leadId: lead ? lead.id : null });
    if (lead) { setSelectedLead(lead); return; }
    setSelectedLead(null);
    goTo(kind === 'tradeIns' ? 'trade-ins' : kind);
  };

  // To Do: the viewer's own items (+ back office for admins), for the sidebar
  // count. The page itself recomputes with its rep filter.
  const todoCount = useMemo(() => {
    if (!currentUser) return 0;
    return buildTodos({ leads: searchScope.leads, records: visibleRecords, repId: currentUser.id,
      backOffice: currentUser.role === 'admin', today: todayLocalYmd(), now: Date.now(), config }).length;
  }, [searchScope, visibleRecords, currentUser, config]);

  // Open what a To Do item is about: a lead (on the right tab) or a record.
  const openTodo = (item) => {
    if (item.recordKind) {
      const rec = (records[item.recordKind] || []).find(r => r.id === item.recordId);
      if (rec) openRecordFromSearch(item.recordKind, rec);
      return;
    }
    const lead = leads.find(l => l.id === item.leadId);
    if (!lead) return;
    const tab = ['paperwork', 'submittal'].includes(item.section) ? 'submittal' : null;
    setFocusRecord(tab ? { kind: tab, id: lead.id, leadId: lead.id } : null);
    setSelectedLead(lead);
  };

  // Where a given lead lives, for "take me to it" navigation after adding one.
  // "Back to …" on the lead page names the list underneath it.
  const backLabel = (() => {
    const st = PIPELINE_STAGES.find(x => x.view === view);
    if (st) return st.label;
    return ({ [HOME_VIEW]: 'Dashboard', todo: 'Follow Ups', requests: 'Sales Requests', finance: 'Finance', 'trade-ins': 'Trade-Ins',
      reports: 'Reports', users: 'Users', settings: 'Settings', add: 'Add Lead' })[view] || 'list';
  })();

  const stageViewOf = (lead) => {
    const st = stageOfLead(lead, getClosedStatuses(config));
    if (st === 'junk') return 'junk';
    return getStage(st)?.view || HOME_VIEW;
  };

  // Adapter: child components were written expecting users/accessRequests to live inside config.
  // We keep them as separate top-level state but inject them into a derived config
  // so the child UI components don't all need new props.
  // IMPORTANT: this useMemo must stay BEFORE any conditional returns to satisfy
  // React's Rules of Hooks.
  //
  // `users` here is everyone who can work leads: every assignment dropdown,
  // routing slot and report reads config.users, and a telematics-only account
  // must never be offered a lead it can't open. The Users page gets the full
  // list (allUsersConfig).
  const leadUsers = useMemo(() => users.filter(u => u.isSystem || hasLeadAccess(u)), [users]);
  const configWithUsers = useMemo(
    () => ({ ...config, users: leadUsers, accessRequests }),
    [config, leadUsers, accessRequests]
  );
  const allUsersConfig = useMemo(() => ({ ...configWithUsers, users }), [configWithUsers, users]);

  // Defensive guard: redirect non-admins away from admin-only views
  useEffect(() => {
    if (!currentUser) return;
    const adminOnly = ADMIN_ONLY_VIEWS;
    if (currentUser.role !== 'admin' && adminOnly.includes(view)) {
      setView(DEFAULT_VIEW);
    }
  }, [currentUser, view]);

  // ------------- AUTH HANDLERS -------------
  const createFirstAdmin = async () => {
    // No longer used — admin is bootstrapped manually in Firebase Console (see SETUP.md Step 4)
    showToast('Admin must be set up via Firebase Console. See SETUP.md.', 'error');
  };

  const signIn = async ({ email, password }) => {
    try {
      await signInWithCredentials(email, password);
      return { ok: true };
    } catch (err) {
      const code = err?.code || '';
      if (code.includes('user-not-found') || code.includes('wrong-password') || code.includes('invalid-credential')) {
        return { ok: false, error: 'Invalid email or password.' };
      }
      if (code.includes('too-many-requests')) {
        return { ok: false, error: 'Too many failed attempts. Try again in a few minutes.' };
      }
      return { ok: false, error: 'Sign-in failed. Please try again.' };
    }
  };

  const signInMicrosoft = async () => {
    const r = await signInWithMicrosoft();
    if (r.ok) { try { localStorage.setItem('lmt.signInWith', 'microsoft'); } catch { /* storage blocked */ } }
    return r;
  };

  const signOut = async () => {
    // The next sign-in asks for a dashboard again.
    try { window.sessionStorage.removeItem('lmt.workspace'); } catch { /* storage blocked */ }
    await signOutCurrent();
    setPwChangedLocally(false);
    setView(DEFAULT_VIEW);
    setSelectedLead(null);
  };

  const requestPasswordReset = async (email) => {
    const trimmed = (email || '').trim();
    if (!validEmail(trimmed)) {
      return { ok: false, error: 'Please enter a valid email address.' };
    }
    try {
      await sendResetEmail(trimmed);
      // Always report success — even if the email doesn't have an account,
      // we don't want to leak account-existence info. Firebase Auth handles
      // the "no such account" case silently for the same reason.
      return { ok: true };
    } catch (err) {
      const code = err?.code || '';
      if (code.includes('too-many-requests')) {
        return { ok: false, error: 'Too many reset attempts. Try again in a few minutes.' };
      }
      // Don't expose user-not-found errors — return success to avoid enumeration
      if (code.includes('user-not-found')) {
        return { ok: true };
      }
      return { ok: false, error: 'Could not send reset email. Please try again.' };
    }
  };

  const submitAccessRequest = async ({ name, email, reason }) => {
    const lcEmail = email.trim().toLowerCase();
    if (users.some(u => (u.email || '').toLowerCase() === lcEmail)) {
      return { ok: false, error: 'An account with that email already exists. Try signing in.' };
    }
    if (accessRequests.some(r => (r.email || '').toLowerCase() === lcEmail)) {
      return { ok: false, error: 'A request for that email is already pending review.' };
    }
    try {
      await addAccessRequestDoc({
        name: name.trim(),
        email: email.trim(),
        reason: reason.trim(),
        requestedAt: new Date().toISOString()
      });
      return { ok: true };
    } catch (e) {
      return { ok: false, error: 'Could not submit request. Please try again.' };
    }
  };

  const approveRequest = async (reqId) => {
    const req = accessRequests.find(r => r.id === reqId);
    if (!req) return;

    // Generate a temporary password the user will immediately replace via email reset link
    const tempPassword = `IND-${Math.random().toString(36).slice(2, 10)}-${Math.random().toString(36).slice(2, 6)}`;

    try {
      // Create the Firebase Auth user using a SECONDARY app instance so the
      // admin's own session is not affected.
      const newUid = await createUserOnSecondaryApp(req.email, tempPassword);

      // Create their Firestore profile keyed by the new UID
      await saveUserDoc(newUid, {
        name: req.name,
        email: req.email,
        role: 'user',
        isSystem: false,
        createdAt: new Date().toISOString()
      });

      // Email them a password reset link so they can set their own password
      await sendResetEmail(req.email);

      // Remove the access request
      await deleteAccessRequestDoc(reqId);

      showToast(`${req.name} approved — password reset link sent to ${req.email}`);
    } catch (err) {
      const code = err?.code || '';
      if (code.includes('email-already-in-use')) {
        showToast('That email already has a Firebase account', 'error');
      } else {
        showToast('Approval failed: ' + (err.message || code || 'unknown error'), 'error');
      }
    }
  };

  const denyRequest = async (reqId) => {
    try {
      await deleteAccessRequestDoc(reqId);
      showToast('Request denied');
    } catch (e) {
      showToast('Could not deny request', 'error');
    }
  };

  const toggleUserRole = async (userId) => {
    const user = users.find(u => u.id === userId && !u.isSystem);
    if (!user) return;
    const newRole = user.role === 'admin' ? 'user' : 'admin';

    // Ensure at least one admin remains
    const otherAdmins = users.filter(u => u.id !== userId && u.role === 'admin' && !u.isSystem);
    if (newRole === 'user' && otherAdmins.length === 0) {
      showToast('At least one admin is required', 'error');
      return;
    }
    try {
      await saveUserDoc(userId, { role: newRole });
    } catch (e) {
      showToast('Could not update role', 'error');
    }
  };

  // Users → the Leads / Telematics switches (src/lib/access.js).
  const setUserAccess = async (userId, patch) => {
    try {
      await saveUserDoc(userId, patch);
    } catch (e) {
      console.error('[users] access change failed', e);
      showToast('Could not update access', 'error');
    }
  };

  // Telematics → Code List.
  const setTelematicsCodeLevel = async (code, level) => {
    try {
      await saveTelematicsCode(code, reviewPatch(level, currentUser.id));
    } catch (e) {
      console.error('[telematics] code save failed', e);
      showToast('Could not save that code', 'error');
    }
  };
  const addTelematicsCode = async ({ code, summary }) => {
    try {
      await saveTelematicsCode(normalizeCode(code), newCodeDoc({ code, summary }, currentUser.id));
      showToast(`Added ${normalizeCode(code)}`);
      return true;
    } catch (e) {
      console.error('[telematics] code add failed', e);
      showToast('Could not add that code', 'error');
      return false;
    }
  };
  const seedTelematicsCodeList = async () => {
    const now = new Date().toISOString();
    try {
      const n = await seedTelematicsCodes(
        TELEMATICS_SEED_CODES.map(r => newCodeDoc(r, currentUser.id, now)),
        (telematicsCodes || []).map(c => c.id));
      showToast(`Loaded ${n} code${n === 1 ? '' : 's'}`);
    } catch (e) {
      console.error('[telematics] seed failed', e);
      showToast('Could not load the starter list', 'error');
    }
  };

  // Telematics → cases. `change` is { patch, event } from src/lib/telematics.js.
  const changeCase = async (id, change, note = null) => {
    try {
      await updateTelematicsCase(id, change.patch, { event: change.event, note });
      return true;
    } catch (e) {
      console.error('[telematics] case update failed', e);
      showToast('Could not save the case', 'error');
      return false;
    }
  };
  // One-time cleanup (Settings → LMT inbox): close New / Working cases whose
  // machine is on the service report. One write per case; returns how many saved.
  const closeServicedCases = async (picks) => {
    let done = 0;
    for (const { c, order } of picks) {
      const ch = servicedCloseChange(order, currentUser.id);
      try { await updateTelematicsCase(c.id, ch.patch, { event: ch.event }); done++; }
      catch (e) { console.error('[telematics] serviced cleanup failed for', c.id, e); }
    }
    showToast(done === picks.length ? `Closed ${done} case${done === 1 ? '' : 's'} as already serviced` : `Closed ${done} of ${picks.length} — some didn't save`, done === picks.length ? 'success' : 'error');
    return done;
  };
  // Admins delete cases outright (Erin, Dec 7) — the board's checkboxes or
  // the case page. Permanent; the rules refuse anyone else.
  const deleteCases = async (ids) => {
    if (currentUser.role !== 'admin' || !ids.length) return false;
    try {
      const n = await deleteTelematicsCases(ids);
      if (selectedCaseId && ids.includes(selectedCaseId)) setSelectedCaseId(null);
      showToast(`Deleted ${n} case${n === 1 ? '' : 's'}`);
      return true;
    } catch (e) {
      console.error('[telematics] delete failed', e);
      showToast(e && e.code === 'permission-denied' ? 'Only admins can delete cases' : 'Could not delete', 'error');
      return false;
    }
  };
  // Save (or, with both fields empty, remove) a machine's service contact.
  // It's stored per serial, so every case on that machine shows it; the case
  // it was edited from gets a history line.
  // scope 'machine' (this serial) or 'customer' (every machine of this
  // customer without its own contact — Dec 11). Saving customer-wide removes
  // this machine's own contact so the customer one shows here too.
  const saveServiceContact = async (c, form, scope = 'machine') => {
    const mKey = serviceContactKey(c.serial), cKey = customerContactKey(c);
    const key = scope === 'customer' ? cKey : mKey;
    if (!key) { showToast(scope === 'customer' ? 'This case has no customer name' : 'This case has no serial number', 'error'); return false; }
    const r = cleanServiceContact(form);
    if (!r.ok) { showToast(r.error, 'error'); return false; }
    const now = new Date().toISOString();
    const custName = caseCustomerName(c).slice(0, 120);
    try {
      if (r.contact && scope === 'customer') {
        await saveTelematicsContact(key, { scope: 'customer', customerKey: key.slice(5), customerName: custName,
          name: r.contact.name, phone: r.contact.phone, updatedAt: now, updatedBy: currentUser.id });
        if (mKey && telematicsContactsByKey[mKey]) await deleteTelematicsContact(mKey);
      } else if (r.contact) {
        await saveTelematicsContact(key, { scope: 'machine', serial: key, name: r.contact.name, phone: r.contact.phone,
          model: String(c.model || '').slice(0, 60), customerName: custName, updatedAt: now, updatedBy: currentUser.id });
      } else {
        await deleteTelematicsContact(key);
      }
    } catch (e) {
      console.error('[telematics] service contact save failed', e);
      showToast(e && e.code === 'permission-denied' ? 'Not allowed — deploy the latest Firestore rules' : 'Could not save the service contact', 'error');
      return false;
    }
    try {
      await updateTelematicsCase(c.id, { updatedAt: now }, { event: { id: `h_${now}_${Math.random().toString(36).slice(2, 7)}`, type: 'contact', at: now, by: currentUser.id, scope,
        ...(scope === 'customer' ? { customer: custName } : {}),
        ...(r.contact ? { name: r.contact.name, phone: r.contact.phone } : { cleared: true }) } });
    } catch (e) { console.warn('[telematics] contact history line not saved', e); }
    showToast(!r.contact ? 'Service contact removed' : scope === 'customer' ? `Service contact saved for every ${custName} machine` : 'Service contact saved for this machine');
    return true;
  };
  // Admins close any cases at any time (Erin, Dec 7) — the board's ticks.
  const closeCases = async (list, args) => {
    if (currentUser.role !== 'admin' || !list.length) return false;
    let done = 0;
    for (const c of list) {
      const ch = closeChange(args, currentUser.id);
      try { await updateTelematicsCase(c.id, ch.patch, { event: ch.event }); done++; }
      catch (e) { console.error('[telematics] close failed for', c.id, e); }
    }
    showToast(done === list.length ? `Closed ${done} case${done === 1 ? '' : 's'}` : `Closed ${done} of ${list.length} — some didn't save`, done === list.length ? 'success' : 'error');
    return done === list.length;
  };
  const addCase = async (doc) => {
    try {
      const id = await addTelematicsCase(doc);
      showToast('Case added');
      setSelectedCaseId(id);
      return true;
    } catch (e) {
      console.error('[telematics] case add failed', e);
      showToast('Could not add the case', 'error');
      return false;
    }
  };
  // A note on a New case means Carter has picked it up: it moves to Working.
  // Call log (Nov 20): "I called" + how it went + an optional note.
  const addCaseCall = async (c, { result, text }) => {
    const note = callEntry({ result, text }, currentUser.id);
    if (!note) return false;
    const change = (c.status || 'new') === 'new'
      ? startWorkingChange(currentUser.id, note.at)
      : { patch: { updatedAt: note.at }, event: null };
    return changeCase(c.id, change, note);
  };
  const addCaseNote = async (c, text) => {
    const note = noteEntry(text, currentUser.id);
    if (!note) return false;
    const change = (c.status || 'new') === 'new'
      ? startWorkingChange(currentUser.id, note.at)
      : { patch: { updatedAt: note.at }, event: null };
    return changeCase(c.id, change, note);
  };
  const sendCaseHandoff = async (id) => {
    const r = await sendTelematicsHandoffViaFunction(id);
    if (r.sent) { showToast(`Emailed ${r.to} ${r.to === 1 ? 'person' : 'people'}${r.cc ? ` (+${r.cc} cc)` : ''}`); return true; }
    const why = {
      'no-recipients':  'that destination has no one to email — add people in Telematics → Settings, then Send again',
      'no-destination': 'that destination no longer exists in Telematics → Settings',
      'not-invokable':  'the email function can’t be reached yet (see Settings → System Health)'
    }[r.reason] || 'the email didn’t send — try Send again';
    showToast(`Saved, but ${why}`, 'error');
    return false;
  };
  const winCase = async (c, { tierId, destination, message }) => {
    let change;
    try { change = winChange({ tierId, destination, message }, currentUser.id); }
    catch (e) { showToast(e.message, 'error'); return false; }
    if (!(await changeCase(c.id, change))) return false;
    await sendCaseHandoff(c.id);
    return true;
  };
  const saveTelematicsSettings = async (patch) => {
    try {
      await saveTelematicsConfig({ ...patch, updatedAt: new Date().toISOString(), updatedBy: currentUser.id });
      showToast('Telematics settings saved');
      return true;
    } catch (e) {
      console.error('[telematics] settings save failed', e);
      showToast('Could not save telematics settings', 'error');
      return false;
    }
  };

  // ------------- LEAD HANDLERS -------------
  const addLead = async (leadData, sourceLabel = 'Manual Entry') => {
    const now = new Date().toISOString();
    const defaultDept = (config.departments && config.departments[0]) || '';
    const lead = {
      customerName: '', companyName: '', contactEmail: '', phone: '', comment: '',
      branch: '', zip: '', dateSubmitted: now, formTitle: '',
      department: defaultDept,
      createdDate: now, leadSource: sourceLabel,
      // Who entered it, as a user id — `submittedBy` is free text and editable,
      // so it can't be trusted to identify an account. Backs My Created Leads.
      createdBy: currentUser?.id || null,
      dateAssigned: null, assignedTo: 'u_1',
      internalComments: [], status: 'New', statusChangedAt: now,
      history: [{
        id: uid('h'), type: 'created', timestamp: now,
        actor: currentUser?.id, source: sourceLabel
      }],
      ...leadData
    };
    try {
      const id = await addLeadDoc(lead);
      return { id, ...lead };
    } catch (e) {
      showToast('Failed to add lead', 'error');
      return null;
    }
  };
  // Marking as junk is just a status change, so it flows through updateLead and
  // picks up the normal `status_change` history event for free. Reverting is the
  // same operation in reverse — set any other status and the lead rejoins the
  // pipeline views. We stash the prior status so "Restore" can offer it back.
  const markLeadAsJunk = async (id) => {
    const lead = leads.find(l => l.id === id);
    if (!lead || lead.status === JUNK_STATUS) return;
    await updateLead(id, { status: JUNK_STATUS, preJunkStatus: lead.status });
  };

  // Restore puts the lead back on whatever status it held before it was junked,
  // falling back to the first configured status for leads junked before this
  // field existed (or imported straight to Junk).
  const restoreLeadFromJunk = async (id) => {
    const lead = leads.find(l => l.id === id);
    if (!lead) return;
    const statuses = (config.statuses || DEFAULT_CONFIG.statuses).filter(st => st !== JUNK_STATUS);
    const target = (lead.preJunkStatus && statuses.includes(lead.preJunkStatus))
      ? lead.preJunkStatus
      : statuses[0];
    await updateLead(id, { status: target, preJunkStatus: null });
  };

  // Create a full user: auth account, Firestore profile, welcome email. Shared by
  // the Users tab and the Lead Routing "Add new rep" modal so the two can't drift.
  // Returns the new uid so the caller can wire it straight into routing.
  const createFullUser = async ({ name, email, password, role }) => {
    const newUid = await createUserOnSecondaryApp(email, password);
    await saveUserDoc(newUid, {
      name, email, role: role || 'user',
      isSystem: false,
      createdAt: new Date().toISOString()
    });
    try {
      await sendWelcomeEmailToUser({ email, name, password });
    } catch (emailErr) {
      // The account exists; only the email failed. Surface the credentials so the
      // admin can pass them on rather than losing them.
      console.error('Welcome email failed:', emailErr);
      window.alert(
        `User created, but the welcome email could not be sent.\n` +
        `Reason: ${welcomeEmailReason(emailErr)}\n\n` +
        `Share these with ${name} manually:\n\n` +
        `Email:    ${email}\n` +
        `Password: ${password}`
      );
    }
    return newUid;
  };

  const updateLead = async (id, patch) => {
    const lead = leads.find(l => l.id === id);
    if (!lead) return;

    // Pipeline guards. Every write path (row dropdown, bulk menu, detail panel)
    // lands here, so these hold however the change was made.
    if (patch.status !== undefined && patch.status !== lead.status) {
      const closed = getClosedStatuses(config);
      const fromStage = stageOfStatus(lead.status, closed);
      const toStage   = stageOfStatus(patch.status, closed);
      // A lead only enters Working once a rep owns it.
      const owner = patch.assignedTo !== undefined ? patch.assignedTo : lead.assignedTo;
      if (OWNED_STAGES.includes(toStage) && !OWNED_STAGES.includes(fromStage) && isUnassigned({ assignedTo: owner })) {
        showToast('Assign a rep before moving this lead to Working or Pending Deals', 'error');
        return false;
      }
      // A done deal goes through the Sales Submittal, which is what supplies
      // patch.salesRequest. (A lead that already has one can be re-completed.)
      if (completesViaSalesRequest(lead.status, patch.status, closed) && !patch.salesRequest && !lead.salesRequest) {
        showToast('Completing a deal opens the Sales Submittal — change one lead at a time', 'error');
        return false;
      }
    }

    const events = [];
    const now = new Date().toISOString();
    const actor = currentUser?.id;

    // Status change. We stamp `statusChangedAt` on the lead itself in addition to
    // logging the history event, so the current status's age is a plain field read
    // rather than a history walk — cheap enough to render on every row later.
    if (patch.status !== undefined && patch.status !== lead.status) {
      events.push({
        id: uid('h'), type: 'status_change', timestamp: now, actor,
        from: lead.status, to: patch.status
      });
      patch = { ...patch, statusChangedAt: now, statusChangedBy: actor || null };
      // When a deal is done — the 30-day follow-up reminder counts from here.
      if (patch.status === WON_STATUS && !patch.completedAt) patch.completedAt = now;
      if (patch.status === WON_STATUS) patch.followUpReminderSentAt = null;
    }

    // A submitted sales request gets its own timeline entry alongside the status
    // change. Back-office edits to it later come through with _salesRequestEdit.
    if (patch.salesRequest && patch.status === WON_STATUS && !lead.salesRequest) {
      events.push({
        id: uid('h'), type: 'sales_request', timestamp: now, actor,
        equipment: patch.salesRequest.model || ''
      });
    }
    if (patch.deal !== undefined) {
      events.push({ id: uid('h'), type: 'edited', timestamp: now, actor, changes: [{ field: 'deal' }] });
    }
    if (patch._salesRequestEdit) {
      events.push({ id: uid('h'), type: 'edited', timestamp: now, actor, changes: [{ field: 'salesRequest' }] });
      patch = { ...patch };
      delete patch._salesRequestEdit;
    }

    // Secondary assignment change — logged so "why is this in my list?" is answerable
    if (patch.secondaryAssignedTo !== undefined && patch.secondaryAssignedTo !== lead.secondaryAssignedTo) {
      events.push({
        id: uid('h'), type: 'secondary_change', timestamp: now, actor,
        from: lead.secondaryAssignedTo || null, to: patch.secondaryAssignedTo || null
      });
    }

    // Assignment change
    if (patch.assignedTo !== undefined && patch.assignedTo !== lead.assignedTo) {
      events.push({
        id: uid('h'), type: 'assignment_change', timestamp: now, actor,
        from: lead.assignedTo, to: patch.assignedTo
      });
    }

    // Field edits — skip internal arrays and computed/side-effect fields
    const trackedFields = ['customerName', 'companyName', 'contactEmail', 'phone', 'comment', 'branch', 'zip', 'formTitle', 'leadSource', 'submittedBy', 'dateSubmitted'];
    const changes = [];
    for (const f of trackedFields) {
      if (patch[f] !== undefined && patch[f] !== lead[f]) {
        changes.push({ field: f, from: lead[f] || '', to: patch[f] || '' });
      }
    }
    if (changes.length) {
      events.push({ id: uid('h'), type: 'edited', timestamp: now, actor, changes });
    }

    const finalPatch = { ...patch };
    // Follow Ups' schedule restarts from these (src/lib/todo.js → lastTouchAt).
    if (patch.temperature !== undefined && patch.temperature !== leadTemperature(lead)) finalPatch.temperatureSetAt = now;
    if (patch.status !== undefined && patch.status !== NEW_STATUS && lead.status === NEW_STATUS && !lead.processedAt) finalPatch.processedAt = now;

    // Leaving Working drops the deadline. Without this, a lead that went
    // Working -> Quoted -> Working would silently inherit the old date.
    if (patch.status !== undefined && patch.status !== WORKING_STATUS && lead.workingUntil) {
      finalPatch.workingUntil = null;
    }

    if (events.length) {
      const baseHistory = patch.history !== undefined ? patch.history : (lead.history || []);
      finalPatch.history = [...baseHistory, ...events];
    }

    try {
      await updateLeadDoc(id, finalPatch);
      if (selectedLead?.id === id) setSelectedLead({ ...selectedLead, ...finalPatch });
      return true;
    } catch (e) {
      showToast('Failed to save change', 'error');
      return false;
    }
  };
  // Single-lead status changes route through here so entering Working can ask
  // for a deadline first. Bulk changes deliberately bypass it — one dialog per
  // lead across a 40-row selection would be unusable, so those fall back to the
  // ordinary staleness threshold.
  const [workingPrompt, setWorkingPrompt] = useState(null);

  const requestStatusChange = (id, status) => {
    const lead = leads.find(l => l.id === id);
    if (!lead) return;
    // Check ownership before opening any dialog, so nobody fills one in only to
    // have the change refused at the end.
    const closed = getClosedStatuses(config);
    if (OWNED_STAGES.includes(stageOfStatus(status, closed))
        && !OWNED_STAGES.includes(stageOfStatus(lead.status, closed))
        && isUnassigned(lead)) {
      showToast('Assign a rep before moving this lead to Working or Pending Deals', 'error');
      return;
    }
    // Completed = a done deal. That opens the Sales Submittal; on submit the
    // lead is Completed and the submittal joins the back office's queue.
    if (completesViaSalesRequest(lead.status, status, closed)) {
      if (lead.salesRequest) { updateLead(id, { status, completedAt: new Date().toISOString() }); return; }
      setSalesRequestPrompt({ leadId: id });
      return;
    }
    // Into the Prospect group (Prospect, Dead, Unqualified, Lost): ask for
    // keywords so the prospect list stays searchable — and, for Lost, why.
    if (PROSPECT_GROUP_STATUSES.includes(status) && status !== lead.status) {
      setLostPrompt({ leadId: id, status });
      return;
    }
    updateLead(id, { status });
  };

  // Re-picking a length for a lead already in Working, from the Status section.
  const requestWorkingExtend = (id) => {
    const lead = leads.find(l => l.id === id);
    if (!lead) return;
    setWorkingPrompt({
      leadId: id,
      leadName: lead.customerName || lead.companyName || '',
      current: lead.workingUntil || null
    });
  };

  const applyWorkingWeeks = (weeks) => {
    if (!workingPrompt) return;
    const { leadId } = workingPrompt;
    setWorkingPrompt(null);
    updateLead(leadId, {
      status: WORKING_STATUS,
      workingUntil: workingDeadlineFrom(weeks),
      workingWeeks: weeks
    });
  };

  // ------------- SALES REQUEST -------------
  // Opened when a lead is moved into Sales Request. Submitting saves the form on
  // the lead, moves it into the Sales Request step, then asks the server to
  // email the order desk (Settings → Sales Request recipients) and the rep. The
  // server re-reads the lead rather than trusting what the browser sends.
  const [salesRequestPrompt, setSalesRequestPrompt] = useState(null);
  const [lostPrompt, setLostPrompt] = useState(null);

  // Lost reason and competitor are kept on the deal record, next to what the
  // customer wanted, so the Completed step shows why it was lost.
  const submitLost = async ({ lostReason, competitor, prospectKeywords }) => {
    if (!lostPrompt) return;
    const lead = leads.find(l => l.id === lostPrompt.leadId);
    const status = lostPrompt.status || LOST_STATUS;
    setLostPrompt(null);
    if (!lead) return;
    const patch = { status, prospectKeywords: prospectKeywords || '' };
    if (status === LOST_STATUS) {
      patch.deal = { ...(lead.deal || {}), lostReason, competitor: competitor || (lead.deal && lead.deal.competitor) || '' };
    }
    await updateLead(lead.id, patch);
  };
  const [salesRequestBusy, setSalesRequestBusy] = useState(false);

  const submitSalesRequest = async (form, extraPatch = {}, _newLead = null, files = []) => {
    if (!salesRequestPrompt) return;
    const { leadId } = salesRequestPrompt;
    const lead = leads.find(l => l.id === leadId);
    if (!lead) { setSalesRequestPrompt(null); return; }
    setSalesRequestBusy(true);
    const salesRequest = {
      ...form,
      status: SUBMITTAL_OPEN,
      submittedAt: new Date().toISOString(),
      submittedBy: currentUser?.id || null
    };
    const saved = await updateLead(leadId, { ...extraPatch, status: WON_STATUS, completedAt: new Date().toISOString(), salesRequest });
    if (!saved) { setSalesRequestBusy(false); return; }   // updateLead already said why
    if (files.length) await attachFiles('leads', leadId, files, 'submittal');
    const res = await sendSalesRequestEmailViaFunction({ leadId });
    // A financed deal goes to the finance team's tracker too — pre-filled, so
    // the rep doesn't type it twice. Only once per lead.
    if (FINANCE_ENABLED && submittalNeedsFinance(salesRequest) && !records.finance.some(f => f.leadId === leadId)) {
      const salesPerson = !isUnassigned(lead) ? lead.assignedTo : currentUser.id;
      await createRecord('finance', { ...financeFromSubmittal(salesRequest, lead), salesPerson }, leadId, { quiet: true });
    }
    setSalesRequestBusy(false);
    setSalesRequestPrompt(null);
    if (res?.sent && res.deskRecipients > 0) {
      showToast(`Sales Submittal sent to ${res.deskRecipients} recipient${res.deskRecipients === 1 ? '' : 's'}`);
    } else if (res?.sent) {
      showToast('Completed — submittal sent, but no back-office recipients set in Settings, so only the rep was emailed', 'error');
    } else if (res?.reason === 'no-recipients') {
      showToast('Completed — but no one was emailed about the submittal. Add recipients in Settings.', 'error');
    } else {
      showToast('Completed — but the submittal email failed to send', 'error');
    }
  };

  // ------------- INDY RECORDS: requests, trade-ins, finance -------------
  // One prompt state for all three forms: { kind, leadId (or null), prefill }.
  const [recordPrompt, setRecordPrompt] = useState(null);
  const [recordBusy, setRecordBusy] = useState(false);
  const RECORD_NAMES = { requests: 'Sales request', tradeIns: 'Trade-in evaluation', finance: 'Finance deal' };

  const emailOutcome = (res, what) => {
    if (res?.sent && res.deskRecipients > 0) {
      showToast(`${what} sent to ${res.deskRecipients} recipient${res.deskRecipients === 1 ? '' : 's'}`);
    } else if (res?.sent) {
      showToast(`${what} saved — no recipients set in Settings, so only the sales person was emailed`, 'error');
    } else if (res?.reason === 'no-recipients') {
      showToast(`${what} saved — but no one was emailed. Add recipients in Settings.`, 'error');
    } else {
      showToast(`${what} saved — but the email failed to send`, 'error');
    }
  };

  // ------------- ATTACHMENTS -------------
  // Upload files for a lead ('leads'), request or trade-in and record them on
  // that document. category tags lead files that belong to the Sales Submittal.
  // `extra` is merged into each file record — e.g. { docType } for a
  // paperwork upload, so the Sales Submittal checklist can tick it off.
  const attachFiles = async (collectionName, id, files, category, extra = null) => {
    if (!files || !files.length || !currentUser) return true;
    const up = await uploadAttachments(`${collectionName}/${id}`, files, { uploadedBy: currentUser.id, category });
    const failed = up.failed;
    const done = extra ? up.done.map(r => ({ ...r, ...extra })) : up.done;
    try {
      await addAttachmentRecords(collectionName, id, done);
    } catch (e) {
      showToast('Files uploaded but could not be linked — try again', 'error');
      return false;
    }
    if (failed.length) {
      showToast(`Couldn't upload ${failed.join(', ')}. Check Storage is enabled and try again.`, 'error');
      return false;
    }
    return true;
  };
  const detachFile = async (collectionName, id, att) => {
    try {
      await deleteAttachmentFile(att.path);
      await removeAttachmentRecord(collectionName, id, att);
    } catch (e) {
      showToast(`Couldn't remove ${att.name}`, 'error');
    }
  };

  // Saves a new record, then emails whoever handles that kind. Returns the id.
  const createRecord = async (kind, fields, leadId = null, { email = true, quiet = false, files = [] } = {}) => {
    if (!currentUser) return null;
    const now = new Date().toISOString();
    const shape = {
      ...fields,
      leadId: leadId || null,
      salesPerson: fields.salesPerson || currentUser.id,
      createdAt: now,
      createdBy: currentUser.id,
      history: [{ id: uid('h'), type: 'created', timestamp: now, actor: currentUser.id }]
    };
    if (kind === 'requests') { shape.status = 'Open'; shape.statusChangedAt = now; shape.done = {}; }
    if (kind === 'finance')  { shape.admin = { dealStatus: 'Submitted' }; shape.dealStatusChangedAt = now; }
    let id;
    try {
      id = await addRecordDoc(kind, shape);
    } catch (e) {
      showToast(`Failed to save the ${RECORD_NAMES[kind].toLowerCase()}`, 'error');
      return null;
    }
    // Files go up once the record exists (they're stored under its id), and
    // before the email, so the email can list them.
    if (files.length) await attachFiles(kind, id, files);
    if (email) {
      const res = await sendRecordEmailViaFunction({ kind, id });
      if (!quiet) emailOutcome(res, RECORD_NAMES[kind]);
    }
    return id;
  };

  const submitRecordPrompt = async (fields, files = []) => {
    if (!recordPrompt) return;
    setRecordBusy(true);
    // A trade-in or finance deal made from a lead belongs to the lead's rep, not
    // to whoever happened to type it (a request picks its Sales Person itself).
    const lead = recordPrompt.leadId ? leads.find(l => l.id === recordPrompt.leadId) : null;
    const withRep = (!fields.salesPerson && lead && !isUnassigned(lead)) ? { ...fields, salesPerson: lead.assignedTo } : fields;
    const id = await createRecord(recordPrompt.kind, withRep, recordPrompt.leadId, { files });
    setRecordBusy(false);
    if (id) setRecordPrompt(null);
  };

  // Every change to a record goes through here so its history stays complete.
  // `changes` names what changed for the log (status moves are logged as such).
  const updateRecord = async (kind, id, patch, note) => {
    const rec = records[kind].find(r => r.id === id);
    if (!rec) return false;
    const now = new Date().toISOString();
    const out = { ...patch };
    const events = [];
    if (patch.status !== undefined && patch.status !== rec.status) {
      out.statusChangedAt = now;
      events.push({ type: 'status_change', from: rec.status || null, to: patch.status });
    }
    const newDeal = patch.admin && patch.admin.dealStatus;
    if (newDeal !== undefined && newDeal !== (rec.admin && rec.admin.dealStatus)) {
      out.dealStatusChangedAt = now;
      events.push({ type: 'status_change', from: (rec.admin && rec.admin.dealStatus) || null, to: newDeal });
    }
    if (note) events.push({ type: 'edited', note });
    if (events.length) {
      out.history = [...(rec.history || []), ...events.map(e => ({ id: uid('h'), timestamp: now, actor: currentUser?.id || null, ...e }))];
    }
    try {
      await updateRecordDoc(kind, id, out);
      return true;
    } catch (e) {
      showToast('Failed to save the change', 'error');
      return false;
    }
  };

  // Requests: a department checking off recomputes the status.
  const updateRequest = async (id, patch) => {
    const rec = records.requests.find(r => r.id === id);
    if (!rec) return false;
    if (patch.done) {
      const status = requestStatusFromDone(rec.requestTypes, patch.done, rec.status);
      return updateRecord('requests', id, { ...patch, status }, 'Department check-off');
    }
    return updateRecord('requests', id, patch);
  };

  // A sale that never went through the LMT (walk-in, counter sale): creates the
  // lead and its Sales Submittal together, straight into the Sales Request step.
  const [newSubmittalOpen, setNewSubmittalOpen] = useState(false);
  // Sub-tabs: Incoming | Junk, Completed | Archived, and the Settings sections.
  const [incomingTab, setIncomingTab] = useState(() => {
    try { return new URLSearchParams(window.location.search).get('view') === 'junk' ? 'junk' : 'incoming'; } catch { return 'incoming'; }
  });
  const [completedTab, setCompletedTab] = useState(() => {
    try { return new URLSearchParams(window.location.search).get('view') === 'archived' ? 'archived' : 'completed'; } catch { return 'completed'; }
  });
  const [settingsTab, setSettingsTab] = useState(() => {
    try {
      const v = new URLSearchParams(window.location.search).get('view');
      if (MOVED_VIEWS[v] && MOVED_VIEWS[v][0] === 'settings') return MOVED_VIEWS[v][1];
      // ?view=settings&tab=health — the link in the health alert email.
      const t = new URLSearchParams(window.location.search).get('tab');
      return v === 'settings' && SETTINGS_TABS.some(([k]) => k === t) ? t : 'general';
    } catch { return 'general'; }
  });
  // Follow a retired view id to its new home (e.g. after a role change).
  const goTo = (v) => {
    if (selectedLead) { setSelectedLead(null); setFocusRecord(null); }
    if (selectedCaseId) setSelectedCaseId(null);
    if (MOVED_VIEWS[v]) {
      const [to, tab] = MOVED_VIEWS[v];
      if (to === 'stage-incoming') setIncomingTab(tab);
      if (to === 'stage-completed') setCompletedTab(tab);
      if (to === 'settings') setSettingsTab(tab);
      setView(to);
      return;
    }
    setView(v);
  };

  // The dashboard switcher (bottom of the menu) and the admin landing screen.
  const switchWorkspace = (id) => {
    setWorkspace(id);
    goTo(workspaceHomeView(id, DEFAULT_VIEW));
  };

  // + New → Prospect / Want open Add Lead preset to that status.
  const [addPreset, setAddPreset] = useState(null);
  // The + New menu.
  const handleNew = (kind) => {
    if (selectedLead) { setSelectedLead(null); setFocusRecord(null); }
    if (kind === 'lead')     { setAddPreset(null); setView('add'); return; }
    if (kind === 'prospect') { setAddPreset(PROSPECT_STATUS); setView('add'); return; }
    if (kind === 'want')     { setAddPreset(WANTED_STATUS); setView('add'); return; }
    if (kind === 'submittal') { setNewSubmittalOpen(true); return; }
    setRecordPrompt({ kind, leadId: null });
  };
  const submitNewSubmittal = async (form, extraPatch, newLead, files = []) => {
    if (!currentUser) return;
    setSalesRequestBusy(true);
    const now = new Date().toISOString();
    const lead = await addLead({
      customerName: newLead.customerName,
      companyName: newLead.companyName,
      phone: newLead.phone,
      contactEmail: newLead.contactEmail,
      branch: extraPatch.branch || '',
      department: 'Sales',
      formTitle: 'Manual Sales Submittal',
      submittedBy: currentUser.name || '',
      assignedTo: newLead.assignedTo,
      dateAssigned: now,
      status: WON_STATUS,
      completedAt: now,
      statusChangedAt: now,
      statusChangedBy: currentUser.id,
      salesRequest: { ...form, status: SUBMITTAL_OPEN, submittedAt: now, submittedBy: currentUser.id },
      history: [
        { id: uid('h'), type: 'created', timestamp: now, actor: currentUser.id, source: MANUAL_SOURCE },
        { id: uid('h'), type: 'sales_request', timestamp: now, actor: currentUser.id, equipment: form.model || '' }
      ]
    }, MANUAL_SOURCE);
    if (!lead) { setSalesRequestBusy(false); return; }
    if (files.length) await attachFiles('leads', lead.id, files, 'submittal');
    const res = await sendSalesRequestEmailViaFunction({ leadId: lead.id });
    if (FINANCE_ENABLED && submittalNeedsFinance(form)) {
      await createRecord('finance', { ...financeFromSubmittal(form, lead), salesPerson: newLead.assignedTo }, lead.id, { quiet: true });
    }
    setSalesRequestBusy(false);
    setNewSubmittalOpen(false);
    emailOutcome(res, 'Sales Submittal');
    setSelectedLead(lead);
  };

  const deleteLead = async (id) => {
    try {
      await deleteLeadDoc(id);
      if (selectedLead?.id === id) setSelectedLead(null);
    } catch (e) {
      showToast('Failed to delete lead', 'error');
    }
  };

  // Manually archive a lead. The lead can still be unarchived later — its
  // close date and history are preserved. This action is independent of the
  // automatic 30-day archive: it just sets a flag that isLeadArchived honors.
  const archiveLead = async (id) => {
    const lead = leads.find(l => l.id === id);
    if (!lead) return;
    const now = new Date().toISOString();
    const event = {
      id: uid('h'), type: 'manually_archived',
      timestamp: now, actor: currentUser?.id
    };
    const patch = {
      manuallyArchived: true,
      manuallyArchivedDate: now,
      history: [...(lead.history || []), event]
    };
    try {
      await updateLeadDoc(id, patch);
      if (selectedLead?.id === id) setSelectedLead({ ...selectedLead, ...patch });
      showToast('Lead archived');
    } catch (e) {
      showToast('Failed to archive lead', 'error');
    }
  };

  const unarchiveLead = async (id) => {
    const lead = leads.find(l => l.id === id);
    if (!lead) return;
    const now = new Date().toISOString();
    const event = {
      id: uid('h'), type: 'unarchived',
      timestamp: now, actor: currentUser?.id
    };
    const patch = {
      manuallyArchived: false,
      history: [...(lead.history || []), event]
    };
    try {
      await updateLeadDoc(id, patch);
      if (selectedLead?.id === id) setSelectedLead({ ...selectedLead, ...patch });
      showToast('Lead unarchived');
    } catch (e) {
      showToast('Failed to unarchive lead', 'error');
    }
  };
  const importLeads = async (rows) => {
    const now = new Date().toISOString();
    const newLeads = rows.map(r => {
      const source = r.leadSource || 'CSV Import';
      return {
        customerName: r.customerName || '', companyName: r.companyName || '', contactEmail: r.contactEmail || '',
        phone: r.phone || '', comment: r.comment || '',
        branch: r.branch || '', zip: r.zip || '',
        dateSubmitted: r.dateSubmitted || now, formTitle: r.formTitle || '',
        createdDate: now, leadSource: source,
        dateAssigned: null, assignedTo: 'u_1',
        internalComments: [], status: r.status || 'New', statusChangedAt: now,
        history: [{
          id: uid('h'), type: 'created', timestamp: now,
          actor: currentUser?.id, source, viaImport: true
        }]
      };
    });
    try {
      await bulkImportLeads(newLeads);
      showToast(`Imported ${newLeads.length} lead${newLeads.length === 1 ? '' : 's'}`);

      // One digest instead of one alert per lead. The per-lead trigger deliberately
      // skips imports (createdEvent.viaImport), so this is the only notification
      // that goes out for a CSV. Deliberately not awaited into the try above —
      // a failed email must never make a successful import report as failed.
      const branches = {};
      for (const l of newLeads) {
        const b = l.branch || '— No branch —';
        branches[b] = (branches[b] || 0) + 1;
      }
      sendImportSummaryEmailViaFunction({
        imported: newLeads.length,
        unassigned: newLeads.filter(l => !l.assignedTo || l.assignedTo === 'u_1').length,
        branches
      }).catch(() => { /* already logged in the wrapper */ });
    } catch (e) {
      showToast('Import failed', 'error');
    }
  };

  // ------------- DUPLICATE DETECTION -------------
  const [duplicateCheck, setDuplicateCheck] = useState(null);
  // { payload, matches, sourceLabel }

  const submitNewLead = async (payload, sourceLabel = 'Manual Entry') => {
    const matches = findDuplicates(payload, leads, config.duplicateDetection);
    if (matches.length === 0) {
      const lead = await addLead(payload, sourceLabel);
      showToast(lead && lead.status === NEW_STATUS ? 'Lead added to New' : 'Lead added');
      if (lead) setView(stageViewOf(lead));
      // A lead saved as New waits in New for its rep to open (and process) it.
      setSelectedLead(lead && lead.status === NEW_STATUS ? null : lead);
      return;
    }
    setDuplicateCheck({ payload, matches, sourceLabel });
  };

  const linkSubmissionToLead = async (existingLeadId, payload, sourceLabel) => {
    const existing = leads.find(l => l.id === existingLeadId);
    if (!existing) return;
    const now = new Date().toISOString();
    const event = {
      id: uid('h'),
      type: 'resubmission',
      timestamp: now,
      actor: currentUser?.id,
      source: sourceLabel || payload.leadSource || 'Manual Entry',
      formTitle: payload.formTitle,
      newComment: payload.comment,
      matchedOn: getMatchedOn(existing, payload)
    };
    try {
      await updateLeadDoc(existingLeadId, {
        history: [...(existing.history || []), event],
        dateSubmitted: now
      });
      showToast('New submission linked to existing lead');
      setDuplicateCheck(null);
      setView(stageViewOf(existing));
      // selectedLead will get refreshed via the onSnapshot subscription
      setSelectedLead({ ...existing, history: [...(existing.history || []), event], dateSubmitted: now });
    } catch (e) {
      showToast('Failed to link submission', 'error');
    }
  };

  const createDuplicateAnyway = async () => {
    if (!duplicateCheck) return;
    const lead = await addLead(duplicateCheck.payload, duplicateCheck.sourceLabel);
    showToast('Lead created as new (duplicate override)');
    setDuplicateCheck(null);
    if (lead) setView(stageViewOf(lead));
    setSelectedLead(lead && lead.status === NEW_STATUS ? null : lead);
  };

  const openExistingLead = (id) => {
    const existing = leads.find(l => l.id === id);
    setDuplicateCheck(null);
    if (existing) setView(stageViewOf(existing));
    setSelectedLead(existing);
  };

  // ------------- RENDER GATES -------------
  // (Loading gate is below, after FontStyles is defined.)

  // Shared font/animation styles, used by all gated screens too
  const FontStyles = () => (
    <style>{`
      @import url('https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700;800&family=Saira+Condensed:wght@600;700;800&family=JetBrains+Mono:wght@400;500&display=swap');
      .font-display { font-family: 'Saira Condensed', sans-serif; letter-spacing: 0.02em; }
      .font-mono { font-family: 'JetBrains Mono', monospace; }
      .scrollbar-thin::-webkit-scrollbar { width: 8px; height: 8px; }
      /* One text scale for the whole app (Nov 24, Erin — "font size should be
         consistent across the app"; several of us use readers). Tailwind's
         small sizes are raised everywhere, so every screen matches; headings
         (text-base and up) keep their sizes. Selectors with [ ] need a double
         backslash here — this is a JS template string. */
      .text-sm { font-size: 15.5px; line-height: 1.5; }
      .text-xs { font-size: 13.5px; line-height: 1.45; }
      .text-\\[11px\\] { font-size: 12.5px; }
      .text-\\[10px\\], .text-\\[9px\\] { font-size: 12px; }
      /* Easy-read forms on phones (Nov 24 — "all white and small font; some of
         us use readers"). Add a lead uses it: bigger, darker labels and text,
         filled fields with real borders, 17px inputs (also stops iOS zooming
         in on focus), roomier spacing and a full-width Save. Desktop unchanged. */
      @media (max-width: 767px) {
        .lmt-easyread .lmt-easyread-card { background: #fafaf9; border-color: #d6d3d1; padding: 18px 16px; }
        .lmt-easyread .grid { row-gap: 22px; }
        .lmt-easyread label, .lmt-easyread label.text-stone-500 { font-size: 14px; letter-spacing: 0.03em; color: #292524; font-weight: 700; margin-bottom: 8px; }
        .lmt-easyread input:not([type=checkbox]):not([type=radio]), .lmt-easyread select, .lmt-easyread textarea {
          font-size: 17px; line-height: 1.4; padding: 12px 14px; min-height: 50px;
          background: #ffffff; color: #1c1917; border: 1.5px solid #a8a29e; border-radius: 8px;
        }
        .lmt-easyread input:focus, .lmt-easyread select:focus, .lmt-easyread textarea:focus {
          border-color: #d62b00; box-shadow: 0 0 0 3px rgba(214, 43, 0, 0.18); outline: none;
        }
        .lmt-easyread ::placeholder { color: #78716c; opacity: 1; }
        .lmt-easyread .text-xs, .lmt-easyread .text-\\[11px\\], .lmt-easyread .text-\\[10px\\] { font-size: 14px; line-height: 1.45; }
        .lmt-easyread .text-sm { font-size: 16px; }
        .lmt-easyread .text-stone-400, .lmt-easyread .text-stone-500 { color: #57534e; }
        .lmt-easyread button { font-size: 16px; }
        .lmt-easyread .lmt-easyread-save { width: 100%; justify-content: center; padding: 14px; font-size: 18px; }
      }
      .scrollbar-thin::-webkit-scrollbar-thumb { background: #d6d3d1; border-radius: 4px; }
      .scrollbar-thin::-webkit-scrollbar-track { background: transparent; }
      @keyframes slideIn { from { transform: translateX(100%); } to { transform: translateX(0); } }
      .slide-in { animation: slideIn 0.2s ease-out; }
      @keyframes fadeUp { from { opacity:0; transform:translateY(8px);} to { opacity:1; transform:translateY(0);} }
      .fade-up { animation: fadeUp 0.18s ease-out; }

      /* Brand palette derived from #ff3300 (Bobcat orange).
         MUST stay identical to tailwind.config.js — this block paints before
         Tailwind loads, so any drift flashes the wrong color on first render.
         Note: for buttons with bg-brand-500, pair with text-white — orange
         takes white text (the BMH amber fork is the opposite). */
      .bg-brand-50  { background-color: #ffece5; }
      .bg-brand-100 { background-color: #ffd1c2; }
      .bg-brand-200 { background-color: #ff9b75; }
      .bg-brand-500 { background-color: #ff3300; }
      .bg-brand-600 { background-color: #d62b00; }
      .text-brand-500 { color: #ff3300; }
      .text-brand-600 { color: #d62b00; }
      .text-brand-700 { color: #ad2300; }
      .border-brand-200 { border-color: #ff9b75; }
      .border-brand-300 { border-color: #ff7444; }
      .border-brand-400 { border-color: #ff5219; }
      .border-brand-500 { border-color: #ff3300; }
      .accent-brand-500 { accent-color: #ff3300; }
      .hover\\:bg-brand-50:hover  { background-color: #ffece5; }
      .hover\\:bg-brand-100:hover { background-color: #ffd1c2; }
      .hover\\:bg-brand-200:hover { background-color: #ff9b75; }
      .hover\\:border-brand-300:hover { border-color: #ff7444; }
      .hover\\:bg-brand-600:hover { background-color: #d62b00; }
      .hover\\:text-brand-600:hover { color: #d62b00; }
      .focus\\:border-brand-500:focus { border-color: #ff3300; }
      .focus\\:ring-brand-500:focus { --tw-ring-color: #ff3300; box-shadow: 0 0 0 1px #ff3300; }
      .focus\\:ring-brand-200:focus { --tw-ring-color: #ff9b75; box-shadow: 0 0 0 2px #ff9b75; }
      .group:hover .group-hover\\:text-brand-500 { color: #ff3300; }
      .group:hover .group-hover\\:text-brand-600 { color: #d62b00; }

      /* Print styles */
      .print-only { display: none; }
      @media print {
        @page { margin: 0.5in; }
        body { background: white !important; }
        aside, .no-print { display: none !important; }
        main { flex: 1 !important; width: 100% !important; }
        .print-only { display: block !important; }
        .print-break-avoid { break-inside: avoid; }
        header.sticky { position: static !important; }
        /* Chart cards should not split across pages awkwardly */
        .bg-white.border { break-inside: avoid; }
      }
    `}</style>
  );

  // Loading state while Firestore subscriptions warm up
  if (!loaded) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-stone-50" style={{fontFamily: "'Manrope', system-ui, sans-serif"}}>
        <FontStyles />
        <div className="text-center">
          <div className="w-12 h-12 mx-auto mb-3 bg-brand-500 flex items-center justify-center rounded">
            <span className="font-display text-2xl font-bold text-white">B</span>
          </div>
          <div className="text-sm text-stone-500">Loading LMT…</div>
        </div>
      </div>
    );
  }

  // Not signed in → login screen
  if (!currentUser) {
    return (
      <div style={{fontFamily: "'Manrope', system-ui, sans-serif"}}>
        <FontStyles />
        <AuthScreen
          onSignIn={signIn}
          onMicrosoft={signInMicrosoft}
          onRequestAccess={submitAccessRequest}
          onForgotPassword={requestPasswordReset}
        />
      </div>
    );
  }

  // Signed in after an admin password reset → choose a new password first
  if (mustChangePassword) {
    return (
      <div style={{fontFamily: "'Manrope', system-ui, sans-serif"}}>
        <FontStyles />
        <ChangePasswordScreen
          user={currentUser}
          onSignOut={signOut}
          onChanged={async () => {
            setPwChangedLocally(true);
            try { await saveUserDoc(currentUser.id, { mustChangePassword: false }); }
            catch (err) { console.error('[must-change-pw] Password changed but the flag could not be cleared', err); }
            showToast('Password changed');
          }}
        />
      </div>
    );
  }

  // Signed in → main app
  return (
    // overflow-x-clip (not -hidden) prevents horizontal scroll on mobile from
    // wide content or the off-canvas sidebar, WITHOUT creating a new scroll
    // container. Using -hidden here broke the sidebar's `md:sticky` behavior
    // because sticky positioning walks up looking for a scroll container and
    // `overflow: hidden` counts as one.
    <div className="min-h-screen bg-stone-50 text-stone-900 overflow-x-clip" style={{fontFamily: "'Manrope', system-ui, sans-serif"}}>
      <FontStyles />

      <div className="flex">
        <Sidebar
          view={view} setView={goTo}
          stageCounts={Object.fromEntries(PIPELINE_STAGES.map(s => [s.id, stageLeads[s.id].length]))}
          todoCount={todoCount}
          backOfficeCounts={{ submittals: openSubmittalCount, requests: openRequestCount, finance: openFinanceCount, tradeIns: pendingTradeInCount }}
          user={currentUser}
          telematicsNewCount={telematicsNewCount} telematicsNewByKind={telematicsNewByKind}
          workspace={activeWorkspace} workspaces={myWorkspaces} onSwitchWorkspace={switchWorkspace}
          pendingCount={accessRequests.length}
          mobileOpen={mobileNavOpen}
          onMobileClose={() => setMobileNavOpen(false)}
          onNew={handleNew}
        />

        <main className="flex-1 min-h-screen min-w-0 overflow-x-clip">
          <TopBar
            view={view} leads={pipelineLeads} stageLeads={stageLeads} config={configWithUsers}
            currentUser={currentUser} onSignOut={signOut}
            onMobileMenuOpen={() => setMobileNavOpen(true)}
            onChipFilter={applyChipFilter}
            leadOpen={!!selectedLead}
            addPreset={addPreset}
            onAdd={handleNew}
            search={!leadAccess || activeWorkspace === 'telematics' || view === WORKSPACE_PICKER_VIEW ? null : (
              <GlobalSearch
                scope={searchScope}
                users={configWithUsers.users || []}
                stepLabelOf={stepLabelOf}
                onOpenLead={(l) => { setFocusRecord(null); setSelectedLead(l); }}
                onOpenRecord={openRecordFromSearch}
                onActivate={() => { setSelectedLead(null); setFocusRecord(null); }}
              />
            )}
          />

          <div className="px-4 md:px-8 py-4 md:py-6">
            {selectedLead && (
              <LeadDetailPanel
          /* The live copy from the subscription, so the panel reflects files,
             records and edits made anywhere — by this user or someone else —
             while it is open. Falls back to the snapshot for a lead that has
             just been created and hasn't arrived from Firestore yet. */
          lead={leads.find(l => l.id === selectedLead.id) || selectedLead} config={configWithUsers} currentUser={currentUser}
          onClose={closeLead}
          onUpdate={updateLead}
          onDelete={(id) => { deleteLead(id); showToast('Lead deleted'); }}
          onArchive={archiveLead}
          onUnarchive={unarchiveLead}
          onMarkJunk={markLeadAsJunk}
          onRestoreJunk={restoreLeadFromJunk}
          onStatusChange={requestStatusChange}
          onExtendWorking={requestWorkingExtend}
          leadRecords={{
            requests: records.requests.filter(r => r.leadId === selectedLead.id),
            tradeIns: records.tradeIns.filter(r => r.leadId === selectedLead.id),
            finance:  records.finance.filter(r => r.leadId === selectedLead.id)
          }}
          onUpdateRequest={updateRequest}
          onUpdateRecord={updateRecord}
          onNewRecord={(kind, leadId) => setRecordPrompt({ kind, leadId })}
          onAddLeadFiles={(id, files, category, extra) => attachFiles('leads', id, files, category, extra)}
          onRemoveLeadFile={(id, att) => detachFile('leads', id, att)}
          onAddRecordFiles={attachFiles}
          onRemoveRecordFile={detachFile}
          focusRecord={focusRecord && focusRecord.leadId === selectedLead.id ? focusRecord : null}
          backLabel={backLabel}
        />
      )}
            {/* The list stays mounted while a lead page is open, so Back returns
                to it with its filters, tab and scroll intact. */}
            <div className={selectedLead ? 'hidden' : undefined}>
            {view === CUSTOMER_MAP_VIEW && (
              <CustomerMapView leads={mapLeads} zipGeo={zipGeo} config={configWithUsers} isAdmin={currentUser.role === 'admin'}
                hidden={!!selectedLead}
                stepOf={(l) => stepLabelOf(l)} tempOf={(l) => leadTemperature(l)}
                onOpenLead={(l) => setSelectedLead(l)}
                machines={mapMachines}
                onOpenCase={(id) => { goTo(TELEMATICS_BOARD_VIEW); setSelectedCaseId(id); }}/>
            )}
            {view === HOME_VIEW && (
              <StageHomeView
                stageLeads={stageLeads}
                openRequestCount={openRequestCount}
                onOpenRequests={() => setView('requests')}
                openSubmittalCount={openSubmittalCount}
                onOpenSubmittals={() => setView('submittals')}
                openFinanceCount={openFinanceCount}
                onOpenFinance={() => setView('finance')}
                config={configWithUsers}
                currentUser={currentUser}
                onOpen={setView}
              />
            )}

            {/* Tabs on the two dashboards that absorbed old sidebar items. */}
            {view === getStage(STAGE_INCOMING).view && (
              <SubTabs value={incomingTab} onChange={setIncomingTab}
                tabs={[['incoming', 'New', stageLeads[STAGE_INCOMING].length], ['junk', 'Junk', junkLeads.length]]}/>
            )}
            {view === getStage(STAGE_COMPLETED).view && (
              <SubTabs value={completedTab} onChange={setCompletedTab}
                tabs={[['completed', 'Completed', stageLeads[STAGE_COMPLETED].length], ['archived', 'Archived', visibleArchivedLeads.length]]}/>
            )}

            {PIPELINE_STAGES.map(stage => view === stage.view
              && !(stage.id === STAGE_INCOMING && incomingTab === 'junk')
              && !(stage.id === STAGE_COMPLETED && completedTab === 'archived') && (
              /* One dashboard per step. `stageLeads` is already narrowed to the
                 step AND to what this user may see, so the table does no
                 scoping of its own (scope="all"). `stage` only drives the
                 status options and the empty state. key= resets filters when
                 switching between steps. Leads a rep only sees because they
                 entered them are watch-only for that rep. */
              <LeadsView
                key={stage.id}
                leads={stageLeads[stage.id]} config={configWithUsers}
                onSelect={setSelectedLead}
                onUpdate={updateLead} onDelete={deleteLead}
                onStatusChange={requestStatusChange}
                stage={stage.id}
                isAdmin={currentUser.role === 'admin'}
                createdByUserId={currentUser.id}
                watchOnly={currentUser.role === 'admin' ? null
                  : (l) => !isLeadVisibleInStage(l, stage.id, currentUser)}
                scope="all"
                prefilter={leadsPrefilter}
                onPrefilterConsumed={() => setLeadsPrefilter(null)}
              />
            ))}
            {view === getStage(STAGE_INCOMING).view && incomingTab === 'junk' && (
              <JunkLeadsView
                leads={junkLeads} config={configWithUsers}
                onSelect={setSelectedLead}
                onUpdate={updateLead} onDelete={deleteLead}
                onStatusChange={requestStatusChange}
              />
            )}
            {view === getStage(STAGE_COMPLETED).view && completedTab === 'archived' && (
              <ArchivedLeadsView
                leads={visibleArchivedLeads} config={configWithUsers}
                onSelect={setSelectedLead}
              />
            )}

            {view === 'todo' && (
              <TodoView leads={searchScope.leads} records={visibleRecords} config={configWithUsers} currentUser={currentUser}
                onOpen={openTodo} onUpdateLead={updateLead}/>
            )}

            {/* Back office */}
            {view === 'submittals' && (
              <SubmittalsView leads={submittalLeads} config={configWithUsers} currentUser={currentUser}
                onOpen={(l) => { setFocusRecord({ kind: 'submittal', id: l.id, leadId: l.id }); setSelectedLead(l); }}
                onNew={() => setNewSubmittalOpen(true)}/>
            )}
            {view === 'requests' && (
              <RequestsView
                requests={visibleRequests} leads={leads} config={configWithUsers} currentUser={currentUser}
                focusId={focusRecord && !focusRecord.leadId && focusRecord.kind === 'requests' ? focusRecord.id : null}
                onUpdate={updateRequest}
                onOpenLead={setSelectedLead}
                onNew={() => setRecordPrompt({ kind: 'requests', leadId: null })}
                onAddFiles={(id, files) => attachFiles('requests', id, files)}
                onRemoveFile={(id, att) => detachFile('requests', id, att)}
              />
            )}
            {view === 'finance' && (
              <FinanceView
                deals={visibleRecords.finance} leads={leads} config={configWithUsers} currentUser={currentUser}
                focusId={focusRecord && !focusRecord.leadId && focusRecord.kind === 'finance' ? focusRecord.id : null}
                onUpdate={(id, patch, note) => updateRecord('finance', id, patch, note)}
                onOpenLead={setSelectedLead}
                onNew={() => setRecordPrompt({ kind: 'finance', leadId: null })}
              />
            )}
            {view === 'trade-ins' && (
              <TradeInsView
                tradeIns={visibleRecords.tradeIns} leads={leads} config={configWithUsers} currentUser={currentUser}
                focusId={focusRecord && !focusRecord.leadId && focusRecord.kind === 'tradeIns' ? focusRecord.id : null}
                onUpdate={(id, patch, note) => updateRecord('tradeIns', id, patch, note)}
                onOpenLead={setSelectedLead}
                onNew={() => setRecordPrompt({ kind: 'tradeIns', leadId: null })}
                onAddFiles={(id, files) => attachFiles('tradeIns', id, files)}
                onRemoveFile={(id, att) => detachFile('tradeIns', id, att)}
              />
            )}

            {view === 'add' && (
              <AddLeadView key={addPreset || 'lead'} preset={addPreset} config={configWithUsers} currentUser={currentUser} onAdd={(d) => submitNewLead(d, 'Manual Entry')} />
            )}
            {view === TELEMATICS_CODES_VIEW && telematicsAccess && (
              <TelematicsCodesView
                codes={telematicsCodes} error={telematicsCodesError}
                users={users} isAdmin={currentUser.role === 'admin'}
                onSetLevel={setTelematicsCodeLevel}
                onAddCode={addTelematicsCode}
                onSeed={seedTelematicsCodeList}
              />
            )}
            {(view === TELEMATICS_BOARD_VIEW || view === TELEMATICS_SERVICE_VIEW) && telematicsAccess && (() => {
              const boardKind = view === TELEMATICS_SERVICE_VIEW ? 'service' : 'fault';
              const openCase = selectedCaseId ? (telematicsCases || []).find(c => c.id === selectedCaseId) : null;
              if (selectedCaseId && telematicsCases === null && !telematicsCasesError) {
                return <div className="text-sm text-stone-500 py-8">Loading the case…</div>;
              }
              if (openCase) {
                return (
                  <TelematicsCasePage
                    c={openCase} codesById={telematicsCodesById} users={users} isAdmin={currentUser.role === 'admin'}
                    serviceContact={serviceContactFor(openCase, telematicsContactsByKey)}
                    onSaveContact={(form, scope) => saveServiceContact(openCase, form, scope)}
                    customerMachines={customerMachineCount(telematicsCases || [], customerContactKey(openCase))}
                    destinations={telematicsDestinations}
                    settings={telematicsSettings} wipReceivedAt={telematicsWipReceivedAt}
                    onBack={() => goTo(caseKind(openCase) === 'service' ? TELEMATICS_SERVICE_VIEW : TELEMATICS_BOARD_VIEW)}
                    onAddNote={(text) => addCaseNote(openCase, text)}
                    onLogCall={(args) => addCaseCall(openCase, args)}
                    onStartWorking={() => changeCase(openCase.id, startWorkingChange(currentUser.id))}
                    onWin={(args) => winCase(openCase, args)}
                    onLose={(args) => changeCase(openCase.id, loseChange(args, currentUser.id))}
                    onCloseCase={(args) => changeCase(openCase.id, closeChange(args, currentUser.id))}
                    onConfirmWorkOrder={(args) => changeCase(openCase.id, confirmWorkOrderChange(args, currentUser.id))}
                    onReopen={() => changeCase(openCase.id, reopenChange(currentUser.id))}
                    onResend={() => sendCaseHandoff(openCase.id)}
                    onOpenSettings={() => goTo(TELEMATICS_SETTINGS_VIEW)}
                    onDelete={currentUser.role === 'admin' ? async () => {
                      const back = caseKind(openCase) === 'service' ? TELEMATICS_SERVICE_VIEW : TELEMATICS_BOARD_VIEW;
                      if (await deleteCases([openCase.id])) goTo(back);
                    } : null}
                  />
                );
              }
              return (
                <TelematicsBoardView key={boardKind} kind={boardKind}
                  cases={telematicsCases === null ? null : telematicsCases.filter(c => caseKind(c) === boardKind)}
                  error={telematicsCasesError} isAdmin={currentUser.role === 'admin'}
                  codesById={telematicsCodesById} codes={telematicsCodes || []}
                  branches={config.branches || []} currentUser={currentUser} users={users}
                  settings={telematicsSettings} wipReceivedAt={telematicsWipReceivedAt}
                  onOpen={(c) => setSelectedCaseId(c.id)}
                  onAdd={addCase}
                  onDelete={currentUser.role === 'admin' ? deleteCases : null}
                  onCloseMany={currentUser.role === 'admin' ? closeCases : null}
                  contacts={telematicsContactsByKey} contactList={telematicsContacts} allCases={telematicsCases || []}
                />
              );
            })()}
            {view === TELEMATICS_DASHBOARD_VIEW && telematicsAccess && (
              <TelematicsDashboardView cases={telematicsCases} error={telematicsCasesError}
                codesById={telematicsCodesById} branches={config.branches || []}/>
            )}
            {view === TELEMATICS_EXPORTS_VIEW && telematicsAccess && (
              <TelematicsExportsView cases={telematicsCases} error={telematicsCasesError} contacts={telematicsContactsByKey} contactList={telematicsContacts}
                codes={telematicsCodes || []} codesById={telematicsCodesById} users={users} branches={config.branches || []} destinations={telematicsDestinations}/>
            )}
            {view === TELEMATICS_SETTINGS_VIEW && telematicsAccess && (
              <TelematicsSettingsView
                settings={telematicsSettings} error={telematicsSettingsError} isAdmin={currentUser.role === 'admin'}
                wipStatus={telematicsWipStatus} cases={telematicsCases || []} onCloseServiced={closeServicedCases}
                branches={config.branches || []} onSave={saveTelematicsSettings}
              />
            )}
            {view === NO_ACCESS_VIEW && <NoAccessView/>}
            {view === WORKSPACE_PICKER_VIEW && (
              <WorkspacePickerView
                workspaces={myWorkspaces} currentUser={currentUser} onPick={switchWorkspace}
                counts={{
                  leads: stageLeads[STAGE_INCOMING] ? stageLeads[STAGE_INCOMING].length : 0,
                  backoffice: openSubmittalCount,
                  telematics: telematicsNewCount
                }}
              />
            )}
            {view === 'reports' && canAccessView('reports', currentUser) && (
              <ReportsView leads={pipelineLeads} config={configWithUsers}/>
            )}
            {view === 'users' && canAccessView('users', currentUser) && (
              <UsersView
                config={allUsersConfig} onSave={saveConfig} leads={pipelineLeads}
                onApprove={approveRequest} onDeny={denyRequest}
                onToggleRole={toggleUserRole}
                onSetAccess={setUserAccess}
                currentUserId={currentUser.id}
                currentUserRole={currentUser.role}
              />
            )}
            {view === 'settings' && canAccessView('settings', currentUser) && (
              <>
                <SubTabs value={settingsTab} onChange={setSettingsTab} tabs={SETTINGS_TABS}/>
                {settingsTab === 'general' && (
                  <SettingsConfigView config={configWithUsers} onSave={saveConfig} leads={leads} />
                )}
                {settingsTab === 'notifications' && (
                  <div className="max-w-3xl"><NotificationsConfigCard config={configWithUsers} onSave={saveConfig}/></div>
                )}
                {settingsTab === 'routing' && (
                  <LeadRoutingView config={configWithUsers} onSave={saveConfig} onCreateUser={createFullUser} canEdit/>
                )}
                {settingsTab === 'import' && (
                  <ImportView config={configWithUsers} onImport={importLeads} leads={pipelineLeads}/>
                )}
                {settingsTab === 'signin' && (
                  <div className="max-w-3xl"><SsoSettingsCard config={configWithUsers} users={users} onSave={saveConfig}/></div>
                )}
                {settingsTab === 'health' && (
                  <SystemHealthView config={configWithUsers} currentUserId={currentUser.id} showToast={showToast}
                    onOpenNotifications={() => setSettingsTab('notifications')}/>
                )}
              </>
            )}
            </div>
          </div>
        </main>
      </div>


      {lostPrompt && (() => {
        const lostLead = leads.find(l => l.id === lostPrompt.leadId);
        if (!lostLead) return null;
        return (
          <LostDealModal
            lead={lostLead} status={lostPrompt.status || LOST_STATUS}
            onSubmit={submitLost}
            onCancel={() => setLostPrompt(null)}
          />
        );
      })()}

      {recordPrompt && (() => {
        const recLead = recordPrompt.leadId ? leads.find(l => l.id === recordPrompt.leadId) : null;
        const common = {
          lead: recLead, config: configWithUsers, currentUser, busy: recordBusy,
          onSubmit: submitRecordPrompt,
          onCancel: () => { if (!recordBusy) setRecordPrompt(null); }
        };
        if (recordPrompt.kind === 'requests') return <RequestModal {...common}/>;
        if (recordPrompt.kind === 'tradeIns') return <TradeInModal {...common}/>;
        return <FinanceModal {...common}/>;
      })()}

      {newSubmittalOpen && (
        <SalesRequestModal
          lead={{}}
          newLead
          config={configWithUsers}
          currentUser={currentUser}
          busy={salesRequestBusy}
          onSubmit={submitNewSubmittal}
          onCancel={() => { if (!salesRequestBusy) setNewSubmittalOpen(false); }}
        />
      )}

      {salesRequestPrompt && (() => {
        const srLead = leads.find(l => l.id === salesRequestPrompt.leadId);
        if (!srLead) return null;
        return (
          <SalesRequestModal
            lead={srLead}
            config={configWithUsers}
            busy={salesRequestBusy}
            onSubmit={submitSalesRequest}
            onCancel={() => { if (!salesRequestBusy) setSalesRequestPrompt(null); }}
          />
        );
      })()}

      {workingPrompt && (
        <WorkingWeeksModal
          leadName={workingPrompt.leadName}
          current={workingPrompt.current}
          onChoose={applyWorkingWeeks}
          onCancel={() => setWorkingPrompt(null)}
        />
      )}

      {duplicateCheck && (
        <DuplicateCheckModal
          check={duplicateCheck}
          config={configWithUsers}
          onLinkSubmission={(existingId) => linkSubmissionToLead(existingId, duplicateCheck.payload, duplicateCheck.sourceLabel)}
          onOpenExisting={openExistingLead}
          onCreateAnyway={createDuplicateAnyway}
          onCancel={() => setDuplicateCheck(null)}
        />
      )}

      {toast && (
        <div className={`fixed bottom-6 right-6 px-4 py-3 rounded-lg shadow-lg fade-up text-sm font-medium ${
          toast.kind === 'error' ? 'bg-rose-600 text-white' : 'bg-stone-900 text-white'
        }`}>
          {toast.message}
        </div>
      )}
    </div>
  );
}

/* ===================== AUTH SCREENS ===================== */

function AuthShell({ children, subtitle }) {
  return (
    <div className="min-h-screen bg-stone-50 flex items-center justify-center p-6 relative overflow-hidden">
      {/* Background industrial pattern */}
      <div className="absolute inset-0 opacity-[0.03] pointer-events-none"
        style={{ backgroundImage: 'repeating-linear-gradient(45deg, #1c1917 0 2px, transparent 2px 24px)' }}/>
      <div className="absolute top-0 left-0 w-full h-1 bg-brand-500"/>

      <div className="relative w-full max-w-md">
        <div className="text-center mb-6">
          <div className="inline-flex items-center gap-2.5 mb-3">
            <div className="w-11 h-11 bg-brand-500 flex items-center justify-center rounded-sm">
              <span className="font-display text-2xl font-bold text-white">B</span>
            </div>
          </div>
          <div className="font-display text-3xl font-bold text-stone-900 tracking-wide">BOBCAT OF INDY</div>
          <div className="text-[10px] uppercase tracking-[0.3em] text-stone-500 mt-1">{subtitle}</div>
        </div>

        <div className="bg-white border border-stone-200 rounded-lg shadow-sm p-7">
          {children}
        </div>
      </div>
    </div>
  );
}

function AuthScreen({ onSignIn, onMicrosoft, onRequestAccess, onForgotPassword }) {
  const [mode, setMode] = useState('signin'); // signin | request | requestSent | forgot | forgotSent
  const [forgotEmailDefault, setForgotEmailDefault] = useState('');
  const [requestDefaults, setRequestDefaults] = useState(null);

  return (
    <AuthShell subtitle={
      mode === 'signin'      ? 'LMT · Sign in' :
      mode === 'request'     ? 'LMT · Request access' :
      mode === 'requestSent' ? 'LMT · Request access' :
                               'LMT · Reset password'
    }>
      {mode === 'signin' && (
        <SignInForm
          onSignIn={onSignIn}
          onMicrosoft={onMicrosoft}
          onRequestAccess={(prefill) => { setRequestDefaults(prefill || null); setMode('request'); }}
          onForgotPassword={(prefillEmail) => { setForgotEmailDefault(prefillEmail || ''); setMode('forgot'); }}
        />
      )}
      {mode === 'request'     && <RequestAccessForm initial={requestDefaults} onSubmit={onRequestAccess} onCancel={() => setMode('signin')} onSent={() => setMode('requestSent')} />}
      {mode === 'requestSent' && <RequestSentMessage onBack={() => setMode('signin')} />}
      {mode === 'forgot' && (
        <ForgotPasswordForm
          initialEmail={forgotEmailDefault}
          onSubmit={onForgotPassword}
          onCancel={() => setMode('signin')}
          onSent={() => setMode('forgotSent')}
        />
      )}
      {mode === 'forgotSent' && <ResetSentMessage onBack={() => setMode('signin')} />}
    </AuthShell>
  );
}

// Sign-in (Dec 28): Microsoft single sign-on is the main way in; email and
// password stays as a smaller option underneath (opened by default for
// someone whose last sign-in on this browser was email + password).
function SignInForm({ onSignIn, onMicrosoft, onRequestAccess, onForgotPassword }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [msBusy, setMsBusy] = useState(false);
  const [msErr, setMsErr] = useState(null);   // { error, unknown? }
  const [showEmail, setShowEmail] = useState(() => { try { return localStorage.getItem('lmt.signInWith') === 'password'; } catch { return false; } });

  const submit = async () => {
    setErr('');
    if (!email || !password) return setErr('Please enter your email and password.');
    setBusy(true);
    const res = await onSignIn({ email, password });
    setBusy(false);
    if (!res.ok) setErr(res.error);
    else { try { localStorage.setItem('lmt.signInWith', 'password'); } catch { /* storage blocked */ } }
  };
  const microsoft = async () => {
    setMsErr(null);
    setMsBusy(true);
    const res = await onMicrosoft();
    setMsBusy(false);
    if (!res.ok && !res.cancelled) setMsErr(res);
  };

  return (
    <div className="space-y-4">
      <button type="button" onClick={microsoft} disabled={msBusy}
        className="w-full py-3 bg-stone-900 hover:bg-stone-800 disabled:bg-stone-400 text-white text-sm font-semibold rounded-md flex items-center justify-center gap-2.5 transition-colors">
        <Building2 size={16}/> {msBusy ? 'Signing in…' : 'Sign in with Microsoft'}
      </button>
      <div className="text-xs text-stone-500 text-center -mt-1">Use your work Microsoft account — the one you use for Outlook.</div>

      {msErr && (
        <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-md px-3 py-2 space-y-1">
          <div className="flex items-start gap-2"><AlertCircle size={12} className="mt-0.5 shrink-0"/><span>{msErr.error}</span></div>
          {msErr.unknown && (
            <div className="pl-5">
              {msErr.unknown.email && <>Signed in to Microsoft as <b>{msErr.unknown.email}</b>. </>}
              <button type="button" onClick={() => onRequestAccess(msErr.unknown)} className="font-semibold text-brand-700 hover:underline">Request access</button>
            </div>
          )}
        </div>
      )}

      <div className="flex items-center gap-3 text-[11px] uppercase tracking-widest text-stone-400">
        <span className="flex-1 h-px bg-stone-200"/>or<span className="flex-1 h-px bg-stone-200"/>
      </div>

      {!showEmail ? (
        <button type="button" onClick={() => setShowEmail(true)}
          className="w-full text-sm font-medium text-stone-600 hover:text-brand-700 transition-colors">
          Log in with email and password
        </button>
      ) : (
        <div className="space-y-3">
          <AuthField label="Email">
            <input type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="username"
              className="w-full px-3 py-2 border border-stone-200 rounded-md text-sm focus:outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500"/>
          </AuthField>
          <AuthField label="Password">
            <input type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password"
              onKeyDown={e => e.key === 'Enter' && submit()}
              className="w-full px-3 py-2 border border-stone-200 rounded-md text-sm focus:outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500"/>
          </AuthField>

          <div className="flex justify-end -mt-1">
            <button
              type="button"
              onClick={() => onForgotPassword(email)}
              className="text-xs font-medium text-stone-500 hover:text-brand-600 transition-colors">
              Forgot password?
            </button>
          </div>

          {err && (
            <div className="text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-md px-3 py-2 flex items-center gap-2">
              <AlertCircle size={12}/> {err}
            </div>
          )}

          <button onClick={submit} disabled={busy}
            className="w-full py-2 border border-stone-300 hover:bg-stone-50 disabled:opacity-50 text-stone-800 text-sm font-semibold rounded-md flex items-center justify-center gap-2 transition-colors">
            <KeyRound size={14}/> {busy ? 'Signing in…' : 'Sign in'}
          </button>
        </div>
      )}
    </div>
  );
}

function ForgotPasswordForm({ initialEmail = '', onSubmit, onCancel, onSent }) {
  const [email, setEmail] = useState(initialEmail);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setErr('');
    setBusy(true);
    const res = await onSubmit(email);
    setBusy(false);
    if (!res.ok) return setErr(res.error);
    onSent();
  };

  return (
    <div className="space-y-3">
      <div className="text-center mb-1">
        <div className="font-semibold text-stone-900">Reset your password</div>
        <div className="text-xs text-stone-500 mt-1">Enter the email associated with your account. We'll send you a link to set a new password.</div>
      </div>

      <AuthField label="Email">
        <input type="email" value={email} onChange={e => setEmail(e.target.value)} autoFocus
          onKeyDown={e => e.key === 'Enter' && submit()}
          className="w-full px-3 py-2 border border-stone-200 rounded-md text-sm focus:outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500"/>
      </AuthField>

      {err && (
        <div className="text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-md px-3 py-2 flex items-center gap-2">
          <AlertCircle size={12}/> {err}
        </div>
      )}

      <button onClick={submit} disabled={busy}
        className="w-full mt-2 py-2.5 bg-brand-600 hover:bg-brand-700 disabled:bg-stone-300 text-white text-sm font-semibold rounded-md flex items-center justify-center gap-2 transition-colors">
        <Send size={14}/> {busy ? 'Sending…' : 'Send reset link'}
      </button>
      <button onClick={onCancel}
        className="w-full py-2 text-stone-600 hover:text-stone-900 text-sm font-medium">
        ← Back to sign in
      </button>
    </div>
  );
}

function ResetSentMessage({ onBack }) {
  return (
    <div className="text-center space-y-3 py-2">
      <div className="w-12 h-12 mx-auto rounded-full bg-emerald-100 flex items-center justify-center">
        <Mail size={20} className="text-emerald-700"/>
      </div>
      <div>
        <div className="font-semibold text-stone-900">Check your inbox</div>
        <div className="text-xs text-stone-500 mt-1 leading-relaxed">
          If an account exists for that email, you'll receive a link to set a new password within a minute. The link expires after one hour.
        </div>
        <div className="text-[10px] text-stone-400 mt-2">
          Don't see it? Check your spam folder, or contact your administrator.
        </div>
      </div>
      <button onClick={onBack}
        className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-stone-900 hover:text-brand-600">
        ← Back to sign in
      </button>
    </div>
  );
}

function RequestAccessForm({ initial = null, onSubmit, onCancel, onSent }) {
  const [form, setForm] = useState({ name: (initial && initial.name) || '', email: (initial && initial.email) || '', reason: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setErr('');
    if (!form.name.trim()) return setErr('Name is required.');
    if (!validEmail(form.email)) return setErr('Enter a valid email.');
    setBusy(true);
    const res = await onSubmit({
      name: form.name, email: form.email, reason: form.reason
    });
    setBusy(false);
    if (!res.ok) return setErr(res.error);
    onSent();
  };

  return (
    <div className="space-y-3">
      <div className="text-center mb-2">
        <div className="font-semibold text-stone-900">Request Access</div>
        <div className="text-xs text-stone-500 mt-1">An administrator will review and approve your request. You'll be emailed a link to set your password.</div>
      </div>

      <AuthField label="Full Name">
        <input type="text" value={form.name} onChange={e => setForm({...form, name: e.target.value})}
          className="w-full px-3 py-2 border border-stone-200 rounded-md text-sm focus:outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500"/>
      </AuthField>
      <AuthField label="Work Email">
        <input type="email" value={form.email} onChange={e => setForm({...form, email: e.target.value})}
          className="w-full px-3 py-2 border border-stone-200 rounded-md text-sm focus:outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500"/>
      </AuthField>
      <AuthField label="Reason for Access (optional)">
        <textarea value={form.reason} onChange={e => setForm({...form, reason: e.target.value})} rows={2}
          placeholder="e.g. Sales rep, Indy North branch"
          className="w-full px-3 py-2 border border-stone-200 rounded-md text-sm focus:outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500 resize-none"/>
      </AuthField>

      {err && (
        <div className="text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-md px-3 py-2 flex items-center gap-2">
          <AlertCircle size={12}/> {err}
        </div>
      )}

      <button onClick={submit} disabled={busy}
        className="w-full mt-2 py-2.5 bg-brand-600 hover:bg-brand-700 disabled:bg-stone-300 text-white text-sm font-semibold rounded-md flex items-center justify-center gap-2">
        <Send size={14}/> Submit Request
      </button>
      <button onClick={onCancel}
        className="w-full py-2 text-stone-600 hover:text-stone-900 text-sm font-medium">
        ← Back to sign in
      </button>
    </div>
  );
}

function RequestSentMessage({ onBack }) {
  return (
    <div className="text-center py-4">
      <div className="w-12 h-12 mx-auto bg-emerald-50 rounded-full flex items-center justify-center mb-3">
        <CheckCircle2 size={24} className="text-emerald-600"/>
      </div>
      <div className="font-semibold text-stone-900">Request Submitted</div>
      <div className="text-sm text-stone-500 mt-1.5 leading-relaxed px-2">
        Your request has been sent for review. You'll be able to sign in once an administrator approves your account.
      </div>
      <button onClick={onBack}
        className="mt-5 px-4 py-2 bg-stone-900 hover:bg-stone-800 text-white text-sm font-semibold rounded-md">
        Back to sign in
      </button>
    </div>
  );
}

function AuthField({ label, children }) {
  return (
    <div>
      <label className="block text-[10px] uppercase tracking-widest text-stone-500 font-semibold mb-1.5">{label}</label>
      {children}
    </div>
  );
}

/* ===================== SIDEBAR ===================== */
// The + New menu: every form in one place, the way each Smartsheet had its own.
// + New: only for starting something new — three big options (Derek, Nov
// 2026; easy on a phone). Trade-ins start from a Working lead; prospects and
// wants are added from their own tabs (STAGE_ADD_KIND); Finance is hidden.
const NEW_MENU = [
  { kind: 'lead',        label: 'New Lead',            hint: 'A walk-in, call-in, referral or anyone new', icon: UserPlus },
  { kind: 'submittal',   label: 'New Sales Submittal', hint: 'Submit the paperwork for a sale',            icon: ClipboardList },
  { kind: 'requests',    label: 'New Sales Request',   hint: 'Parts, service, rental, trucking, ordering…', icon: Send }
];
// The "Add …" buttons on the New, Prospect and Wanted tabs.
const STAGE_ADD_ITEMS = {
  lead:     { kind: 'lead',     label: 'Lead',     icon: UserPlus },
  prospect: { kind: 'prospect', label: 'Prospect', icon: Tag },
  want:     { kind: 'want',     label: 'Want',     icon: Clock }
};

// The tabs that get their own "Add …" button in the top bar, so a rep on New,
// Prospect or Wanted doesn't have to go back to + New (Erin, Nov 2026). Each
// maps to a + New kind; the label comes from NEW_MENU.
const STAGE_ADD_KIND = {
  [STAGE_INCOMING]: 'lead',
  [STAGE_PROSPECT]: 'prospect',
  [STAGE_WANTED]:   'want'
};

function Sidebar({ view, setView, stageCounts = {}, backOfficeCounts = {}, user, pendingCount, mobileOpen, onMobileClose, onNew, todoCount = 0, telematicsNewCount = 0,
  telematicsNewByKind = { fault: telematicsNewCount, service: 0 }, workspace = 'leads', workspaces = [], onSwitchWorkspace }) {
  const [newOpen, setNewOpen] = useState(false);
  const [switchOpen, setSwitchOpen] = useState(false);
  const userRole = user ? user.role : 'user';
  // On the "Choose a dashboard" screen nothing is chosen yet: Admin links only.
  const picking = view === WORKSPACE_PICKER_VIEW;
  // + New makes lead and back-office records, so it shows on those two.
  const showNew = hasLeadAccess(user) && workspace !== 'telematics' && !picking;
  // Groups, in order. Access is still decided centrally by canAccessView, and a
  // group whose items are all filtered out disappears with them.
  // Each group belongs to one dashboard (`ws`); Admin shows on all of them.
  const groups = [
    { ws: 'leads', title: null, items: [
      { id: 'todo', label: 'Follow Ups', icon: CheckCircle2, badge: todoCount, badgeAccent: todoCount > 0 }
    ] },
    // "Dashboard" section (Derek, Nov 2026): Lead Management opens to the five
    // working tabs, then Trade-Ins, Sales Requests, Sales Submittals and
    // Completed Deals. (The old Dashboard overview item was removed; the view
    // still answers ?view=home.)
    { ws: 'leads', title: 'Dashboard', items: [
      { id: 'lead-management', label: 'Lead Management', icon: LayoutDashboard,
        children: PIPELINE_STAGES.filter(s => s.id !== STAGE_COMPLETED).map(s => ({ id: s.view, label: s.label, icon: STAGE_ICONS[s.id], badge: stageCounts[s.id] })) },
      { id: 'trade-ins', label: userRole === 'admin' ? 'Trade-In Approvals' : 'Trade-Ins', icon: RefreshCw, badge: backOfficeCounts.tradeIns },
      { id: 'requests',  label: 'Sales Requests',     icon: Send,          badge: backOfficeCounts.requests },
      { id: 'submittals', label: 'Sales Submittals',  icon: ClipboardList, badge: backOfficeCounts.submittals },
      ...PIPELINE_STAGES.filter(s => s.id === STAGE_COMPLETED).map(s => ({ id: s.view, label: s.label, icon: STAGE_ICONS[s.id], badge: stageCounts[s.id] })),
      { id: CUSTOMER_MAP_VIEW, label: 'Customer Map', icon: MapPin },
      ...(FINANCE_ENABLED ? [{ id: 'finance', label: 'Finance', icon: Briefcase, badge: backOfficeCounts.finance }] : [])
    ] },
    // A separate module (CLAUDE.md → "Telematics"); only shown to people with
    // telematics access.
    { ws: 'telematics', title: 'Customer Asset Management', items: [
      { id: TELEMATICS_BOARD_VIEW, label: 'Fault Codes', icon: Activity, badge: telematicsNewByKind.fault, badgeAccent: telematicsNewByKind.fault > 0 },
      { id: TELEMATICS_SERVICE_VIEW, label: 'Service Due', icon: Wrench, badge: telematicsNewByKind.service, badgeAccent: telematicsNewByKind.service > 0 },
      { id: TELEMATICS_DASHBOARD_VIEW, label: 'Reports', icon: BarChart3 },
      { id: TELEMATICS_EXPORTS_VIEW, label: 'Exports', icon: Download },
      { id: TELEMATICS_CODES_VIEW, label: 'Code List', icon: ClipboardList },
      { id: TELEMATICS_SETTINGS_VIEW, label: 'Telematics Settings', icon: SettingsIcon }
    ] },
    { ws: '*', title: 'Admin', items: [
      // Reports moved under Admin (Derek, Nov 2026) — lead reports; shown on the lead dashboard only.
      ...(workspace === 'leads' ? [{ id: 'reports', label: 'Reports', icon: BarChart3 }] : []),
      { id: 'users',     label: 'Users',              icon: UsersIcon, badge: pendingCount, badgeAccent: pendingCount > 0 },
      { id: 'settings',  label: 'Settings',           icon: SettingsIcon }
    ] }
  ].filter(g => g.ws === '*' || (!picking && g.ws === workspace))
   .map(g => ({ ...g, items: g.items
      .map(i => (i.children ? { ...i, children: i.children.filter(c => canAccessView(c.id, user)) } : i))
      .filter(i => (i.children ? i.children.length > 0 : canAccessView(i.id, user))) }))
   .filter(g => g.items.length);
  const current = WORKSPACES.find(w => w.id === workspace) || WORKSPACES[0];
  const WS_ICON = { leads: LayoutDashboard, backoffice: ClipboardList, telematics: Activity };

  // Lead Management opens and closes; open by default, and always open while
  // one of its tabs is showing. Remembered per browser.
  const [leadsOpen, setLeadsOpen] = useState(() => { try { return localStorage.getItem('lmt.navLeadsOpen') !== '0'; } catch { return true; } });
  const toggleLeads = () => setLeadsOpen(o => { try { localStorage.setItem('lmt.navLeadsOpen', o ? '0' : '1'); } catch { /* storage blocked */ } return !o; });

  const handleNav = (id) => {
    setView(id);
    if (onMobileClose) onMobileClose();
  };

  return (
    <>
      {/* Backdrop — only visible when mobile drawer is open */}
      {mobileOpen && (
        <div
          onClick={onMobileClose}
          className="md:hidden fixed inset-0 bg-stone-900/60 z-40"
          aria-hidden="true"
        />
      )}

      {/* Sidebar — sticky on desktop, off-canvas on mobile */}
      <aside className={`
        bg-stone-900 text-stone-100 flex flex-col z-50
        fixed md:sticky inset-y-0 left-0 md:top-0
        h-screen w-64 md:w-60
        transform transition-transform duration-200 ease-out
        ${mobileOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}
      `}>
        <div className="px-5 py-6 border-b border-stone-800 shrink-0 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 bg-brand-500 flex items-center justify-center rounded-sm">
              <span className="font-display text-xl font-bold text-white">B</span>
            </div>
            <div className="leading-tight">
              <div className="font-display text-lg font-bold tracking-wide">BOBCAT</div>
              <div className="text-[9px] uppercase tracking-[0.1em] text-stone-400 -mt-0.5 whitespace-nowrap">of Indy · LMT</div>
            </div>
          </div>
          {/* Close button — visible only on mobile when drawer is open */}
          <button
            onClick={onMobileClose}
            className="md:hidden p-1 text-stone-400 hover:text-white"
            aria-label="Close menu">
            <X size={20}/>
          </button>
        </div>

        {/* + New — every form in one place */}
        {showNew && (
        <div className="px-3 pt-4 relative">
          <button onClick={() => setNewOpen(o => !o)} aria-haspopup="menu" aria-expanded={newOpen}
            className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-md bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold">
            <Plus size={16}/> New
            <ChevronDown size={14} className={`transition-transform ${newOpen ? 'rotate-180' : ''}`}/>
          </button>
          {newOpen && (
            <>
              <div className="fixed inset-0 z-10" onClick={() => setNewOpen(false)} aria-hidden="true"/>
              <div role="menu" className="absolute left-3 right-3 mt-1 z-20 bg-white text-stone-900 rounded-lg shadow-xl border border-stone-200 p-1.5 space-y-1">
                {NEW_MENU.map(m => {
                  const Icon = m.icon;
                  return (
                    <button key={m.kind} role="menuitem"
                      onClick={() => { setNewOpen(false); onNew(m.kind); if (onMobileClose) onMobileClose(); }}
                      className="w-full text-left px-3 py-3.5 md:py-2.5 rounded-md hover:bg-brand-50 border border-stone-100 flex items-center gap-3">
                      <span className="w-9 h-9 md:w-8 md:h-8 rounded-md bg-brand-50 flex items-center justify-center shrink-0"><Icon size={18} className="text-brand-700"/></span>
                      <span>
                        <span className="block text-base md:text-sm font-semibold">{m.label}</span>
                        <span className="block text-xs text-stone-500">{m.hint}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>
        )}

        <nav className="flex-1 px-3 py-3 overflow-y-auto scrollbar-thin">
          {groups.map((g, gi) => (
            <div key={g.title || gi} className={gi ? 'mt-3 pt-3 border-t border-stone-700' : ''}>
              {g.title && (
                <div className="px-3 pb-1.5 text-[10px] uppercase tracking-[0.15em] font-semibold text-stone-500">{g.title}</div>
              )}
              <div className="space-y-0.5">
                {g.items.map(item => {
                  const Icon = item.icon;
                  if (item.children) {
                    const inside = item.children.some(c => c.id === view);
                    const open = leadsOpen || inside;
                    const total = item.children.reduce((n, c) => n + (c.badge || 0), 0);
                    return (
                      <div key={item.id}>
                        <button type="button" onClick={toggleLeads} aria-expanded={open}
                          className={`w-full flex items-center gap-3 px-3 py-2.5 md:py-2 rounded-md text-sm font-medium transition-colors ${
                            inside && !open ? 'bg-stone-800 text-white' : 'text-stone-300 hover:text-white hover:bg-stone-800/50'}`}>
                          <Icon size={16} className={inside ? 'text-brand-500' : ''}/>
                          <span className="flex-1 text-left">{item.label}</span>
                          {!open && total > 0 && <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-stone-800">{total}</span>}
                          <ChevronDown size={14} className={`text-stone-500 transition-transform ${open ? '' : '-rotate-90'}`}/>
                        </button>
                        {open && (
                          <div className="space-y-0.5 mt-0.5">
                            {item.children.map(c => {
                              const CIcon = c.icon;
                              const cActive = view === c.id;
                              return (
                                <button key={c.id} onClick={() => handleNav(c.id)} aria-current={cActive ? 'page' : undefined}
                                  className={`w-full flex items-center gap-3 pl-8 pr-3 py-2.5 md:py-2 rounded-md text-sm font-medium transition-colors ${
                                    cActive ? 'bg-stone-800 text-white' : 'text-stone-400 hover:text-white hover:bg-stone-800/50'}`}>
                                  <CIcon size={15} className={cActive ? 'text-brand-500' : ''}/>
                                  <span className="flex-1 text-left">{c.label}</span>
                                  {c.badge > 0 && <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-stone-800">{c.badge}</span>}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  }
                  const active = view === item.id;
                  return (
                    <button key={item.id} onClick={() => handleNav(item.id)} aria-current={active ? 'page' : undefined}
                      className={`w-full flex items-center gap-3 ${item.indent ? 'pl-6 pr-3' : 'px-3'} py-2.5 md:py-2 rounded-md text-sm font-medium transition-colors ${
                        active ? 'bg-stone-800 text-white' : 'text-stone-400 hover:text-white hover:bg-stone-800/50'
                      }`}>
                      <Icon size={16} className={active ? 'text-brand-500' : ''} />
                      <span className="flex-1 text-left">{item.label}</span>
                      {item.badge > 0 && (
                        <span className={`font-mono text-[10px] px-1.5 py-0.5 rounded ${
                          item.badgeAccent ? 'bg-brand-600 text-white font-bold' : 'bg-stone-800'
                        }`}>{item.badge}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Dashboard switcher — only when there is more than one to switch to. */}
        {workspaces.length > 1 && (
          <div className="px-3 py-3 border-t border-stone-800 relative shrink-0">
            {switchOpen && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setSwitchOpen(false)} aria-hidden="true"/>
                <div role="menu" aria-label="Switch to" className="absolute left-3 right-3 bottom-full mb-1 z-20 bg-white text-stone-900 rounded-md shadow-xl border border-stone-200 py-1">
                  <div className="px-3 pt-1.5 pb-1 text-[10px] uppercase tracking-[0.15em] font-semibold text-stone-500">Switch to</div>
                  {workspaces.map(id => {
                    const w = WORKSPACES.find(x => x.id === id);
                    const Icon = WS_ICON[id];
                    const on = id === workspace;
                    return (
                      <button key={id} role="menuitem" onClick={() => { setSwitchOpen(false); onSwitchWorkspace(id); if (onMobileClose) onMobileClose(); }}
                        className={`w-full text-left px-3 py-2 hover:bg-stone-50 flex items-start gap-2.5 ${on ? 'bg-stone-50' : ''}`}>
                        <Icon size={15} className="text-brand-700 mt-0.5 shrink-0"/>
                        <span className="flex-1">
                          <span className="block text-sm font-semibold">{w.label}</span>
                          <span className="block text-[11px] text-stone-500">{w.hint}</span>
                        </span>
                        {on && <Check size={13} className="text-brand-600 mt-1 shrink-0"/>}
                      </button>
                    );
                  })}
                </div>
              </>
            )}
            <button onClick={() => setSwitchOpen(o => !o)} aria-haspopup="menu" aria-expanded={switchOpen}
              className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-md bg-stone-800 hover:bg-stone-700 text-left">
              {(() => { const Icon = WS_ICON[current.id]; return <Icon size={16} className="text-brand-500 shrink-0"/>; })()}
              <span className="flex-1 min-w-0">
                {/* "Switch to…" — not "Dashboard", which is now the menu's main section (Derek, Nov 2026). */}
                <span className="block text-[10px] uppercase tracking-[0.15em] text-stone-400 font-semibold">Switch to…</span>
                <span className="block text-sm font-semibold text-white truncate">{picking ? 'Choose one' : current.label}</span>
              </span>
              <ChevronUp size={14} className={`text-stone-400 transition-transform ${switchOpen ? '' : 'rotate-180'}`}/>
            </button>
          </div>
        )}
      </aside>
    </>
  );
}

/* ===================== DASHBOARD PICKER ===================== */
// The admin's first screen after sign-in (src/lib/access.js → landingView).
function WorkspacePickerView({ workspaces = [], currentUser, counts = {}, onPick }) {
  const ICON = { leads: LayoutDashboard, backoffice: ClipboardList, telematics: Activity };
  const COUNT = { leads: (n) => `${n} new lead${n === 1 ? '' : 's'}`, backoffice: (n) => `${n} open submittal${n === 1 ? '' : 's'}`, telematics: (n) => `${n} new case${n === 1 ? '' : 's'}` };
  const first = ((currentUser && currentUser.name) || '').split(' ')[0];
  return (
    <div className="max-w-4xl mx-auto py-4 md:py-10">
      <div className="text-center mb-6">
        <div className="font-display text-2xl md:text-3xl font-bold text-stone-900">{first ? `Hi ${first} — where to?` : 'Where to?'}</div>
        <div className="text-sm text-stone-500 mt-1">You can switch any time from the bottom of the menu.</div>
      </div>
      <div className="grid sm:grid-cols-3 gap-3">
        {workspaces.map(id => {
          const w = WORKSPACES.find(x => x.id === id);
          const Icon = ICON[id];
          const n = Number(counts[id]) || 0;
          return (
            <button key={id} onClick={() => onPick(id)}
              className="text-left p-5 bg-white border border-stone-200 rounded-lg hover:border-brand-600 hover:shadow-md transition-all group focus:outline-none focus:ring-2 focus:ring-brand-500/40">
              <div className="w-10 h-10 rounded-md bg-orange-50 flex items-center justify-center mb-3">
                <Icon size={20} className="text-brand-700"/>
              </div>
              <div className="font-display text-lg font-bold text-stone-900 flex items-center gap-1.5">{w.label} <ArrowRight size={15} className="text-stone-300 group-hover:text-brand-600 transition-colors"/></div>
              <div className="text-xs text-stone-500 mt-1 leading-relaxed">{w.hint}</div>
              <div className={`text-xs font-semibold mt-3 ${n ? 'text-brand-700' : 'text-stone-400'}`}>{COUNT[id](n)}</div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// Why a welcome email failed, in words an admin can act on. The callable's
// message carries Resend's own error (e.g. an unverified sending domain).
function welcomeEmailReason(err) {
  const code = String((err && err.code) || '').replace(/^functions\//, '');
  const msg = (err && err.message) || '';
  if (code === 'not-found') return 'the sendWelcomeEmail function is not deployed.';
  if (code === 'permission-denied') return 'only admins can send welcome emails.';
  if (code === 'unauthenticated') return 'you are signed out — sign in again.';
  return msg ? `${msg} (check: firebase functions:log --only sendWelcomeEmail)` : 'unknown — check: firebase functions:log --only sendWelcomeEmail';
}

/* ===================== TOP BAR ===================== */
function TopBar({ view, leads, stageLeads = {}, config, currentUser, onSignOut, onMobileMenuOpen, onChipFilter, search = null, leadOpen = false, addPreset = null, onAdd = null }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const stage = stageForView(view);
  // "Add Lead / Prospect / Want" on those three tabs; hidden while a lead page is open.
  const addItem = stage && onAdd && !leadOpen
    ? STAGE_ADD_ITEMS[STAGE_ADD_KIND[stage.id]] || null
    : null;
  const titles = {
    [HOME_VIEW]: 'Dashboard',
    todo: 'Follow Ups',
    ...Object.fromEntries(PIPELINE_STAGES.map(s => [s.view, s.label])),
    submittals: 'Sales Submittals',
    requests: 'Sales Requests',
    finance: 'Finance',
    'trade-ins': 'Trade-In Evaluations',
    archived: 'Archived Leads',
    junk: 'Junk',
    add: addPreset === PROSPECT_STATUS ? 'Add Prospect' : addPreset === WANTED_STATUS ? 'Add a Want' : 'Add Lead', import: 'Import Leads',
    reports: 'Reports',
    users: 'Users', scoring: 'Scoring Rules', settings: 'Settings',
    'lead-routing': 'Lead Routing',
    [TELEMATICS_CODES_VIEW]: 'Critical Code List',
    [TELEMATICS_BOARD_VIEW]: 'Fault Codes',
    [TELEMATICS_SERVICE_VIEW]: 'Service Due',
    [TELEMATICS_SETTINGS_VIEW]: 'Telematics Settings',
    [TELEMATICS_DASHBOARD_VIEW]: 'Telematics Report',
    [TELEMATICS_EXPORTS_VIEW]: 'Exports',
    [CUSTOMER_MAP_VIEW]: 'Customer Map',
    [WORKSPACE_PICKER_VIEW]: 'Where to?',
    [NO_ACCESS_VIEW]: 'No access yet'
  };

  const stats = useMemo(() => {
    const closedStatuses = getClosedStatuses(config);
    // A step dashboard counts exactly what its table shows (the same bucket).
    let lst;
    if (stage)            lst = stageLeads[stage.id] || [];
    else                  lst = [];

    return {
      total:      lst.length,
      stale:      lst.filter(l => isLeadStale(l, config.staleness)).length,
      unassigned: lst.filter(l => isUnassigned(l)).length,
      open:       lst.filter(l => !closedStatuses.includes(l.status)).length,
      won:        lst.filter(l => l.status === WON_STATUS).length,
      lost:       lst.filter(l => l.status === 'Lost').length
    };
  }, [stageLeads, stage, config.staleness, config.closedStatuses]);

  const initials = currentUser.name.split(' ').map(s => s[0]).join('').slice(0,2).toUpperCase();
  const mine = currentUser.role !== 'admin';

  return (
    <header className="border-b border-stone-200 bg-white sticky top-0 z-30 no-print">
      <div className="px-4 md:px-8 py-3 md:py-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          {/* Hamburger — mobile only */}
          <button
            onClick={onMobileMenuOpen}
            className="md:hidden p-1.5 -ml-1 text-stone-700 hover:bg-stone-100 rounded"
            aria-label="Open menu">
            <Menu size={22}/>
          </button>
          <div className="min-w-0">
            <h1 className="font-display text-xl md:text-3xl font-bold text-stone-900 leading-tight truncate">{titles[view]}</h1>
            <div className="text-[11px] md:text-xs text-stone-500 mt-0.5 truncate hidden sm:block">
              {view === HOME_VIEW && (mine ? 'Your leads, and the back office work tied to them' : 'Every lead, plus the back office queues')}
              {stage && `${stats.total} lead${stats.total === 1 ? '' : 's'}${mine ? (stage.id === STAGE_INCOMING ? ' assigned to you or unassigned' : ' assigned to you') : ''} · ${stage.blurb}`}
              {view === 'todo' && (mine ? 'What needs doing on your leads today' : 'Your leads and the back office — what needs doing today')}
              {view === 'submittals' && (mine ? 'Sales submittals on your deals and where the back office is with them' : 'Done deals waiting on the back office')}
              {view === 'requests' && (mine ? 'Deliveries, get-readies, demos, parts, pick-ups and service you\'ve requested' : 'Operations requests, checked off by Rental, Service and Parts')}
              {view === 'finance' && (mine ? 'Your financed deals and where they are in funding' : 'Financed deals from submittal to funding')}
              {view === 'trade-ins' && (mine ? 'Your trade-in evaluations and their approval status' : 'Trade-in evaluations waiting for a value and approval')}
              {view === 'archived' && 'Leads closed for 30+ days — exported or cleared from here'}
              {view === 'junk' && 'Spam and non-leads, kept out of every dashboard and report'}
              {view === 'add' && (addPreset === PROSPECT_STATUS ? 'Someone to come back to — add keywords so they\'re easy to find' : addPreset === WANTED_STATUS ? 'A customer waiting on a unit that isn\'t available yet' : 'Manually enter a new lead')}
              {view === 'import' && 'Upload a CSV file with leads'}
              {view === 'reports' && 'Pipeline health, conversion, and team performance'}
              {view === 'users' && 'Manage sales team members and access requests'}
              {view === 'scoring' && 'Tune how leads are scored and ranked'}
              {view === 'lead-routing' && 'Who each location and department routes leads to'}
              {view === 'settings' && 'Configure statuses, branches, departments, and lead sources'}
              {view === TELEMATICS_CODES_VIEW && 'Telematics · which Bobcat fault codes Carter should call on'}
              {view === TELEMATICS_BOARD_VIEW && 'Critical fault codes to call on, and where each win was sent'}
              {view === TELEMATICS_SERVICE_VIEW && 'Machines coming due for scheduled service — book it or sell the parts'}
              {view === TELEMATICS_SETTINGS_VIEW && 'Who a win is emailed to, for each place Carter can send it'}
              {view === TELEMATICS_DASHBOARD_VIEW && 'Win rate, response times, machines and codes'}
              {view === TELEMATICS_EXPORTS_VIEW && 'Build an Excel or CSV export of cases, service contacts or the Code List'}
              {view === CUSTOMER_MAP_VIEW && 'Every customer in Lead Management, placed by ZIP code'}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 md:gap-3 shrink-0">
          {addItem && (
            <button
              onClick={() => onAdd(addItem.kind)}
              title={`Add ${addItem.label}`}
              aria-label={`Add ${addItem.label}`}
              className="flex items-center gap-1.5 px-2.5 md:px-3 py-2 md:py-1.5 rounded-md bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold">
              <Plus size={16}/>
              <span className="hidden sm:inline">Add {addItem.label}</span>
            </button>
          )}
          {search}
          {/* User menu — compact on mobile (avatar only), expanded on desktop */}
          <div className="relative">
            <button onClick={() => setMenuOpen(o => !o)}
              className="flex items-center gap-2 pl-1 pr-1 md:pr-2.5 py-1 rounded-md hover:bg-stone-50 border border-stone-200">
              <div className="w-8 h-8 md:w-7 md:h-7 rounded-full bg-stone-900 text-white text-[10px] font-semibold flex items-center justify-center">{initials}</div>
              <div className="text-left leading-tight hidden md:block">
                <div className="text-xs font-semibold text-stone-900">{currentUser.name}</div>
                <div className="text-[10px] uppercase tracking-wider text-stone-500">
                  {accessLabel(currentUser)}
                </div>
              </div>
              <ChevronDown size={12} className="text-stone-400 hidden md:block"/>
            </button>
            {menuOpen && (
              <>
                <div className="fixed inset-0 z-20" onClick={() => setMenuOpen(false)}/>
                <div className="absolute right-0 mt-1 w-52 bg-white border border-stone-200 rounded-md shadow-lg z-30 py-1">
                  <div className="px-3 py-2 border-b border-stone-100">
                    <div className="text-sm font-semibold text-stone-900">{currentUser.name}</div>
                    <div className="text-xs text-stone-500 truncate">{currentUser.email}</div>
                    <div className="text-[10px] uppercase tracking-wider text-stone-400 mt-0.5">
                      {accessLabel(currentUser)}
                    </div>
                  </div>
                  <button onClick={() => { setMenuOpen(false); onSignOut(); }}
                    className="w-full text-left px-3 py-2 text-sm hover:bg-stone-50 text-stone-700 flex items-center gap-2">
                    <LogOut size={13}/> Sign Out
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}

function StatChip({ label, value, accent, onClick, title }) {
  // accent: undefined | 'brand' | 'rose' | true (legacy = 'brand')
  const tone = accent === true ? 'brand' : accent;
  const palette = {
    brand: { border: 'border-brand-200', bg: 'bg-brand-50', text: 'text-brand-700', hoverBg: 'hover:bg-brand-100' },
    rose:  { border: 'border-rose-200',  bg: 'bg-rose-50',  text: 'text-rose-700',  hoverBg: 'hover:bg-rose-100'  }
  }[tone];
  const wrap = palette ? `${palette.border} ${palette.bg}` : 'border-stone-200 bg-stone-50';
  const hoverBg = palette ? palette.hoverBg : 'hover:bg-stone-100';
  const valColor = palette ? palette.text : 'text-stone-900';

  const content = (
    <>
      <div className="text-[10px] uppercase tracking-widest text-stone-500 font-semibold">{label}</div>
      <div className={`font-mono font-semibold text-lg leading-tight ${valColor}`}>{value}</div>
    </>
  );

  if (onClick) {
    return (
      <button
        onClick={onClick}
        title={title}
        className={`px-3.5 py-2 rounded-md border text-left transition-colors cursor-pointer ${wrap} ${hoverBg} active:scale-[0.97] focus:outline-none focus:ring-2 focus:ring-brand-500/40`}>
        {content}
      </button>
    );
  }

  return (
    <div className={`px-3.5 py-2 rounded-md border ${wrap}`}>
      {content}
    </div>
  );
}

/* ===================== LEADS VIEW ===================== */
/* ===================== ARCHIVED LEADS VIEW =====================
 * Read-only catalog of leads that have been closed for 30+ consecutive days.
 *
 * Provides:
 *   - Export to CSV filtered by recency window (30/60/90/180/360/720 days, or all time)
 *   - A "Clear All" flow that hard-deletes every archived lead from Firestore.
 *     The clear flow gates deletion behind a forced export step so admins never
 *     accidentally nuke the archive without keeping a copy.
 *
 * Archived leads are excluded from every other view in the app. They live
 * here until an admin clears them.
 */
function ArchivedLeadsView({ leads, config, onSelect }) {
  const [exportWindow, setExportWindow] = useState('all');  // '30' | '60' | '90' | '180' | '360' | '720' | 'all'
  const [showClearModal, setShowClearModal] = useState(false);

  const userMap = useMemo(
    () => Object.fromEntries(config.users.map(u => [u.id, u])),
    [config.users]
  );

  // Add the computed archive date to each lead so we can filter and display it.
  // For manually archived leads (which may not be in a closed status), fall back
  // to manuallyArchivedDate as the relevant timestamp for sorting/filtering.
  const enriched = useMemo(() => leads.map(l => ({
    ...l,
    _closedAt: getMostRecentCloseDate(l, config) || l.manuallyArchivedDate || null
  })), [leads, config.closedStatuses]);

  // Sort newest archive first
  const sorted = useMemo(() => {
    return [...enriched].sort((a, b) => {
      if (!a._closedAt) return 1;
      if (!b._closedAt) return -1;
      return new Date(b._closedAt) - new Date(a._closedAt);
    });
  }, [enriched]);
  const paged = usePaged(sorted);

  // Pre-compute counts for each window so the dropdown can show them
  const windowCounts = useMemo(() => {
    const now = new Date();
    const counts = { '30': 0, '60': 0, '90': 0, '180': 0, '360': 0, '720': 0, 'all': enriched.length };
    enriched.forEach(l => {
      if (!l._closedAt) return;
      const daysAgo = (now - new Date(l._closedAt)) / 86400000;
      ['30','60','90','180','360','720'].forEach(w => {
        if (daysAgo <= Number(w)) counts[w]++;
      });
    });
    return counts;
  }, [enriched]);

  const exportSelection = useMemo(() => {
    if (exportWindow === 'all') return sorted;
    const cutoff = Date.now() - Number(exportWindow) * 86400000;
    return sorted.filter(l => l._closedAt && new Date(l._closedAt).getTime() >= cutoff);
  }, [sorted, exportWindow]);

  const exportToCsv = (leadsToExport) => {
    if (leadsToExport.length === 0) {
      alert('No archived leads in the selected range.');
      return;
    }
    const rows = leadsToExport.map(l => ({
      'Customer Name': l.customerName || '', 'Company Name': l.companyName || '',
      'Contact Email': l.contactEmail || '',
      'Phone': l.phone || '',
      'Comment': l.comment || '',
      'Branch': l.branch || '',
      'Department': l.department || '',
      'Zip': l.zip || '',
      'Status': l.status || '',
      'Date Submitted': l.dateSubmitted || '',
      'Date Closed': l._closedAt || '',
      'Lead Source': formatLeadSource(l) || '',
      'Assigned To': userMap[l.assignedTo]?.name || '',
      'Form Title': l.formTitle || '',
      'Internal Comments': (l.internalComments || []).map(c => `[${fmtDateTime(c.timestamp)}] ${c.text}`).join(' | ')
    }));
    const csv = Papa.unparse(rows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const stamp = new Date().toISOString().slice(0, 10);
    const label = exportWindow === 'all' ? 'all' : `last-${exportWindow}-days`;
    a.download = `ind-lmt-archived-${label}-${stamp}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div>
      {/* Top controls — export window + actions. Always visible, even when empty,
          so admins can see what the screen offers. Actions disable when nothing
          to export or clear. */}
      <div className="bg-white border border-stone-200 rounded-lg p-4 mb-4 flex flex-col md:flex-row gap-3 md:items-center md:justify-between">
        <div className="flex flex-col md:flex-row gap-3 md:items-center">
          <div>
            <label className="block text-[10px] uppercase tracking-widest text-stone-500 font-bold mb-1">Export window</label>
            <select
              value={exportWindow}
              onChange={e => setExportWindow(e.target.value)}
              disabled={leads.length === 0}
              className="px-3 py-2 border border-stone-200 rounded-md text-sm bg-white disabled:bg-stone-50 disabled:text-stone-400">
              <option value="30">Last 30 days ({windowCounts['30']})</option>
              <option value="60">Last 60 days ({windowCounts['60']})</option>
              <option value="90">Last 90 days ({windowCounts['90']})</option>
              <option value="180">Last 180 days ({windowCounts['180']})</option>
              <option value="360">Last 360 days ({windowCounts['360']})</option>
              <option value="720">Last 720 days ({windowCounts['720']})</option>
              <option value="all">All archived ({windowCounts['all']})</option>
            </select>
          </div>
          <div className="text-xs text-stone-500 md:max-w-xs">
            {leads.length === 0
              ? 'No archived leads to export or clear yet.'
              : `${exportSelection.length} lead${exportSelection.length === 1 ? '' : 's'} match this window. They'll be included in the CSV export.`}
          </div>
        </div>

        <div className="flex gap-2">
          <button
            onClick={() => exportToCsv(exportSelection)}
            disabled={exportSelection.length === 0}
            className="px-3 py-2 bg-stone-900 hover:bg-stone-800 disabled:bg-stone-300 text-white text-sm font-semibold rounded-md flex items-center gap-1.5">
            <Download size={14}/> Export CSV
          </button>
          <button
            onClick={() => setShowClearModal(true)}
            disabled={leads.length === 0}
            className="px-3 py-2 border border-rose-300 text-rose-700 hover:bg-rose-50 disabled:border-stone-200 disabled:text-stone-400 disabled:hover:bg-transparent text-sm font-semibold rounded-md flex items-center gap-1.5">
            <Trash2 size={14}/> Clear All
          </button>
        </div>
      </div>

      {/* List or empty state */}
      {leads.length === 0 ? (
        <div className="bg-white border border-stone-200 rounded-lg p-12 text-center">
          <ArchiveX size={36} className="mx-auto text-stone-300 mb-3"/>
          <div className="text-base font-semibold text-stone-900">No archived leads yet</div>
          <div className="text-sm text-stone-500 mt-1 max-w-md mx-auto">
            Leads automatically move here {ARCHIVE_DAYS} days after they're closed (Won, Lost, or Unqualified) without being reopened.
          </div>
        </div>
      ) : (
        <div className="bg-white border border-stone-200 rounded-lg overflow-hidden">
          <div className="px-4 py-2 border-b border-stone-200 bg-stone-50 text-[10px] uppercase tracking-widest font-bold text-stone-500">
            {leads.length} archived lead{leads.length === 1 ? '' : 's'}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-stone-50/40 text-[10px] uppercase tracking-widest text-stone-500 font-bold">
                <tr>
                  <th className="px-3 py-2 text-left">Customer</th>
                  <th className="px-3 py-2 text-left">Status</th>
                  <th className="px-3 py-2 text-left">Branch · Dept</th>
                  <th className="px-3 py-2 text-left">Assigned</th>
                  <th className="px-3 py-2 text-left">Closed</th>
                </tr>
              </thead>
              <tbody>
                {paged.rows.map((lead, i) => (
                  <tr key={lead.id}
                      onClick={() => onSelect(lead)}
                      className={`border-t border-stone-200 ${zebraRow(i)} hover:bg-brand-50 cursor-pointer`}>
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold text-stone-900">{lead.customerName || <span className="text-stone-400 italic font-normal">No name</span>}</span>
                        {lead.manuallyArchived && (
                          <span
                            title="Manually archived by an admin"
                            className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-stone-200 text-stone-600 border border-stone-300">
                            MANUAL
                          </span>
                        )}
                      </div>
                      {lead.contactEmail && <div className="text-xs text-stone-500">{lead.contactEmail}</div>}
                    </td>
                    <td className="px-3 py-2.5"><StatusBadge status={lead.status}/></td>
                    <td className="px-3 py-2.5 text-xs text-stone-600">
                      {[lead.branch, lead.department].filter(Boolean).join(' · ') || '—'}
                    </td>
                    <td className="px-3 py-2.5 text-xs text-stone-600">
                      {userMap[lead.assignedTo]?.name || <span className="text-stone-400 italic">Unassigned</span>}
                    </td>
                    <td className="px-3 py-2.5 text-xs font-mono text-stone-500">
                      {lead._closedAt ? fmtDate(lead._closedAt) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {paged.controls}

      {showClearModal && (
        <ClearArchivedLeadsModal
          totalCount={leads.length}
          onExport={() => exportToCsv(sorted)}
          onCancel={() => setShowClearModal(false)}
          archivedLeadIds={leads.map(l => l.id)}
        />
      )}
    </div>
  );
}

/* ===================== CLEAR ARCHIVED LEADS MODAL =====================
 * Two-step confirm:
 *   Step 1: warn the admin and require an export before they can proceed
 *   Step 2: after export, the "Delete" button unlocks
 */
function ClearArchivedLeadsModal({ totalCount, onExport, onCancel, archivedLeadIds }) {
  const [hasExported, setHasExported] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmText, setConfirmText] = useState('');

  const handleExport = () => {
    onExport();
    setHasExported(true);
  };

  const handleDelete = async () => {
    setBusy(true);
    try {
      await bulkDeleteLeads(archivedLeadIds);
      onCancel();  // close modal
    } catch (e) {
      alert('Failed to clear archived leads: ' + (e.message || 'Unknown error'));
    } finally {
      setBusy(false);
    }
  };

  const canDelete = hasExported && confirmText === 'DELETE';

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
      <div className="bg-white rounded-lg max-w-md w-full shadow-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-stone-200">
          <div className="flex items-center gap-2 mb-1">
            <AlertTriangle size={18} className="text-rose-600 shrink-0"/>
            <div className="text-base font-semibold text-stone-900">Clear all archived leads</div>
          </div>
          <div className="text-xs text-stone-500 mt-1">
            This permanently deletes <strong>{totalCount} archived lead{totalCount === 1 ? '' : 's'}</strong> from the database. There is no undo.
          </div>
        </div>

        <div className="px-5 py-4 space-y-4">
          {/* Step 1: export */}
          <div className={`p-3 border rounded-md ${hasExported ? 'border-emerald-200 bg-emerald-50' : 'border-amber-200 bg-amber-50'}`}>
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="text-xs font-bold uppercase tracking-widest text-stone-700 flex items-center gap-1.5">
                {hasExported ? <Check size={12} className="text-emerald-600"/> : <span className="text-amber-700">Step 1</span>}
                Export all archived leads
              </div>
            </div>
            <div className="text-xs text-stone-700 mb-2 leading-relaxed">
              {hasExported
                ? 'CSV downloaded. You can now proceed to deletion below.'
                : 'Download a complete CSV of every archived lead before deleting. This is your only chance to keep a copy.'}
            </div>
            <button
              onClick={handleExport}
              disabled={busy}
              className={`px-3 py-1.5 text-sm font-semibold rounded-md flex items-center gap-1.5 ${
                hasExported
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  : 'bg-stone-900 hover:bg-stone-800 text-white'
              }`}>
              <Download size={13}/> {hasExported ? 'Export again' : 'Export CSV now'}
            </button>
          </div>

          {/* Step 2: delete */}
          <div className={`p-3 border rounded-md ${hasExported ? 'border-stone-200' : 'border-stone-200 opacity-50'}`}>
            <div className="text-xs font-bold uppercase tracking-widest text-stone-700 mb-2 flex items-center gap-1.5">
              <span className={hasExported ? 'text-rose-700' : 'text-stone-400'}>Step 2</span>
              Confirm permanent deletion
            </div>
            <div className="text-xs text-stone-700 mb-2 leading-relaxed">
              Type <code className="px-1 py-0.5 bg-stone-100 border border-stone-200 rounded font-mono text-[11px]">DELETE</code> in the box below to confirm.
            </div>
            <input
              type="text"
              value={confirmText}
              onChange={e => setConfirmText(e.target.value)}
              placeholder="Type DELETE to confirm"
              disabled={!hasExported || busy}
              className="w-full px-2.5 py-1.5 border border-stone-200 rounded text-sm font-mono focus:outline-none focus:border-rose-500 focus:ring-1 focus:ring-rose-500 disabled:bg-stone-50"
            />
          </div>
        </div>

        <div className="px-5 py-3 bg-stone-50 border-t border-stone-200 flex justify-end gap-2">
          <button
            onClick={onCancel}
            disabled={busy}
            className="px-3 py-1.5 border border-stone-200 hover:bg-white text-stone-700 text-sm font-semibold rounded-md disabled:opacity-50">
            Cancel
          </button>
          <button
            onClick={handleDelete}
            disabled={!canDelete || busy}
            className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 disabled:bg-stone-200 disabled:text-stone-400 text-white text-sm font-semibold rounded-md flex items-center gap-1.5">
            {busy
              ? <><RefreshCw size={13} className="animate-spin"/> Deleting…</>
              : <><Trash2 size={13}/> Delete {totalCount} lead{totalCount === 1 ? '' : 's'}</>}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ===================== JUNK ===================== */
// The Junk tab is deliberately unscoped — every user sees every junked lead, so
// anyone can spot a good lead that was binned by mistake and put it back. This
// is the one view that isn't filtered by assignee.
//
// It reuses LeadsView so junk keeps the same search / filter / sort / pagination
// the rest of the app has; a junk pile is exactly where you need to search.
// Reverting is just a status change, done from the row dropdown or the detail
// panel — no separate un-junk plumbing.
function JunkLeadsView({ leads, config, onSelect, onUpdate, onDelete, onStatusChange }) {
  return (
    <div className="space-y-4">
      <div className="flex items-start gap-3 px-3.5 py-3 bg-stone-100 border border-stone-200 rounded-lg">
        <Trash2 size={16} className="text-stone-500 shrink-0 mt-0.5"/>
        <div className="text-xs text-stone-600 leading-relaxed">
          <span className="font-semibold text-stone-800">Junk</span> holds leads marked as
          spam or not real. They are excluded from the pipeline, from every closed-leads
          view, and from all report metrics. Everyone can see this tab.
          <br/>
          Change a lead&rsquo;s status to put it back into the pipeline. Junk left untouched
          for {ARCHIVE_DAYS} days moves to Archived on its own.
        </div>
      </div>

      {leads.length === 0 ? (
        <div className="text-center py-16 border border-dashed border-stone-200 rounded-lg">
          <Trash2 size={28} className="mx-auto text-stone-300 mb-3"/>
          <div className="text-sm font-medium text-stone-600">No junk leads</div>
          <div className="text-xs text-stone-400 mt-1">
            Mark a lead as junk from its detail panel and it will show up here.
          </div>
        </div>
      ) : (
        <LeadsView
          leads={leads} config={config}
          onSelect={onSelect}
          onUpdate={onUpdate} onDelete={onDelete}
          onStatusChange={onStatusChange}
          scope="junk"
        />
      )}
    </div>
  );
}

function LeadsView({ leads, config, onSelect, onUpdate, onDelete, onStatusChange, myUserId, creatorUserId, createdByUserId, watchOnly, readOnly = false, scope = 'all', stage = null, isAdmin = false, prefilter, onPrefilterConsumed }) {
  // "Created by me" toggle — replaces the old My Created Leads page. Only
  // offered when the caller passes the signed-in user's id.
  const [onlyCreated, setOnlyCreated] = useState(false);
  // A rep sees leads they entered even after handing them off; those rows are
  // watch-only (no bulk select, no inline assign/status).
  const rowReadOnly = (l) => readOnly || (watchOnly ? watchOnly(l) : false);
  // Temperature only matters while a lead is being worked: New and Working.
  // Prospect, Wanted and Completed have no temperature column, filter or chips.
  const showTemp = stage === STAGE_INCOMING || stage === STAGE_WORKING || stage === STAGE_PENDING;
  // Working tab (Erin, Nov 30): Model, Date Quoted and Notes / Activity on the
  // list itself. Reps don't need Source, Branch, Dept or Assigned there — it's
  // their own list; admins keep them.
  const showDealCols = stage === STAGE_WORKING;
  const showRoutingCols = !(stage === STAGE_WORKING && !isAdmin);
  // Falls back to a plain write if a caller didn't pass the gate, so a missing
  // prop degrades to the old behaviour rather than throwing on first click.
  const changeStatus = onStatusChange || ((id, status) => onUpdate(id, { status }));
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('All');
  const [filterAssigned, setFilterAssigned] = useState('All');
  const [filterSource, setFilterSource] = useState('All');
  // Only meaningful while filterSource is Manual Entry — see submitterOptions below.
  const [filterSubmitter, setFilterSubmitter] = useState('All');
  const [filterBranch, setFilterBranch] = useState('All');
  const [filterDepartment, setFilterDepartment] = useState('All');
  const [filterTemp, setFilterTemp] = useState('All');
  // The Prospect tab's type buttons (Prospect is the default view).
  const [prospectType, setProspectType] = useState('prospect');
  // Prospect tab tag filter: show only leads carrying every selected tag.
  const [tagFilter, setTagFilter] = useState([]);
  const toggleTagFilter = (t) => setTagFilter(f => f.some(x => tagKey(x) === tagKey(t)) ? f.filter(x => tagKey(x) !== tagKey(t)) : [...f, t]);
  const [filterStale, setFilterStale] = useState('All');
  const [sortBy, setSortBy] = useState(
    { field: 'createdDate', dir: 'desc' }
  );
  const [selected, setSelected] = useState(new Set());

  // Pagination — at most 50 rows a page (Erin, Nov 2026; src/lib/paging.js).
  // Persisted in localStorage so a user's preferred page size sticks; an old
  // saved 100 / 200 comes back as 50.
  const [pageSize, setPageSize] = useState(() => {
    try {
      const stored = localStorage.getItem(PAGE_SIZE_KEY);
      return stored ? clampPageSize(stored) : DEFAULT_PAGE_SIZE;
    } catch { return DEFAULT_PAGE_SIZE; }
  });
  const [page, setPage] = useState(1);
  useEffect(() => {
    try { localStorage.setItem(PAGE_SIZE_KEY, String(pageSize)); } catch {}
  }, [pageSize]);

  // Consume the chip prefilter signal: when set, apply the matching local filters,
  // clear any conflicting ones, then notify App to clear the signal.
  useEffect(() => {
    if (!prefilter) return;

    // Reset all chip-controlled filters first so each preset starts clean
    const clear = () => {
      setFilterStatus('All');
      setFilterTemp('All');
      setFilterStale('All');
      setFilterAssigned('All');
    };

    switch (prefilter) {
      case 'all':
        clear();
        setSearch('');
        setFilterSource('All');
        setFilterBranch('All');
        setFilterDepartment('All');
        break;
      case 'hot':
      case 'warm':
      case 'cold':
        clear();
        setFilterTemp(prefilter[0].toUpperCase() + prefilter.slice(1));
        break;
      case 'stale':
        clear();
        setFilterStale('Stale');
        break;
      case 'unassigned':
        clear();
        setFilterAssigned('u_1');
        break;
      case 'open':
        clear();
        setFilterStatus('Open');
        break;
      case 'won':
        clear();
        setFilterStatus(WON_STATUS);
        break;
      case 'lost':
        clear();
        setFilterStatus('Lost');
        break;
      default:
        break;
    }
    onPrefilterConsumed?.();
  }, [prefilter, onPrefilterConsumed]);

  const userMap = useMemo(() => Object.fromEntries(config.users.map(u => [u.id, u])), [config.users]);

  // Only offer statuses this view can actually contain. Without this, an open-scoped
  // Who has actually submitted a manual lead in this table. Built from the data
  // rather than the user list on purpose: Submitter is free text, so it can hold a
  // name that never had an account, and offering a name with no leads behind it
  // just produces an empty grid.
  const submitterOptions = useMemo(() => {
    const names = new Set();
    let anyBlank = false;
    for (const l of leads) {
      if (l.leadSource !== MANUAL_SOURCE) continue;
      const by = (l.submittedBy || '').trim();
      if (by) names.add(by); else anyBlank = true;
    }
    const sorted = [...names].sort((a, b) => a.localeCompare(b));
    // Manual leads that predate the Submitter field still need to be findable.
    return ['All', ...sorted, ...(anyBlank ? [NO_SUBMITTER] : [])];
  }, [leads]);

  // Leaving Manual Entry would otherwise strand this on a name, silently narrowing
  // a source the filter no longer applies to.
  useEffect(() => {
    if (filterSource !== MANUAL_SOURCE && filterSubmitter !== 'All') setFilterSubmitter('All');
  }, [filterSource, filterSubmitter]);

  // table lets you filter to "Won" and stare at an empty grid wondering what broke.
  // Offer only statuses this table can structurally contain, so nobody picks a
  // filter that returns an empty grid.
  //   open   -> the working statuses
  //   closed -> the closed statuses MINUS Junk. Junk is a closed status, but the
  //             closed tables are fed pipelineLeads, which strips junk out first.
  //   junk   -> every row is Junk by definition, so a status filter is meaningless
  //             and the control hides itself (FilterSelect drops a lone option).
  const statusFilterOptions = useMemo(() => {
    const closedStatuses = getClosedStatuses(config);
    const all = config.statuses || [];
    // A step dashboard only ever holds that step's statuses.
    if (stage)              return ['All', ...all.filter(st => stageOfStatus(st, closedStatuses) === stage)];
    if (scope === 'junk')   return ['All'];
    if (scope === 'open')   return ['All', ...all.filter(st => !closedStatuses.includes(st))];
    if (scope === 'closed') return ['All', ...all.filter(st => closedStatuses.includes(st) && st !== JUNK_STATUS)];
    return ['All', 'Open', ...all];
  }, [scope, stage, config.statuses, config.closedStatuses]);

  // A scope change can strand the filter on a status the new scope excludes.
  useEffect(() => {
    if (filterStatus !== 'All' && !statusFilterOptions.includes(filterStatus)) setFilterStatus('All');
  }, [statusFilterOptions, filterStatus]);

  // Pre-filter to current user's leads when in My Leads mode.
  // `creatorUserId` is the My Created Leads tab: ownership by who entered the
  // lead, not who it's assigned to — deliberately independent of assignment, so
  // a lead you typed in and handed off still shows up here.
  const visibleLeads = useMemo(() => {
    const closedStatuses = getClosedStatuses(config);
    let lst = leads;
    if (creatorUserId)  lst = lst.filter(l => isCreatedByUser(l, creatorUserId));
    else if (myUserId)  lst = lst.filter(l => isLeadForUser(l, myUserId));
    if (createdByUserId && onlyCreated) lst = lst.filter(l => isCreatedByUser(l, createdByUserId));
    if (scope === 'open')   lst = lst.filter(l => !closedStatuses.includes(l.status));
    if (scope === 'closed') lst = lst.filter(l =>  closedStatuses.includes(l.status));
    return lst;
  }, [leads, myUserId, creatorUserId, createdByUserId, onlyCreated, scope, config.closedStatuses]);

  // Pre-compute scores and staleness once per leads change
  const scored = useMemo(() => visibleLeads.map(l => ({
    ...l,
    _temp: leadTemperature(l),
    _staleness: getStaleness(l, config.staleness),
    _model: dealModel(l),
    _dateQuoted: dateQuoted(l),
    _lastNoteAt: (latestNote(l) || {}).timestamp || ''
  })), [visibleLeads, config.staleness]);

  // For the "Assigned" filter dropdown: only show users who actually have leads
  // in the current scope. Reduces clutter (admins don't see every rep listed when
  // most have zero matches). Always include 'u_1' (Unassigned) if any leads are
  // unassigned, and always include the currently-selected value so the dropdown
  // doesn't show a blank when you pick someone then change other filters.
  const assignedOptionIds = useMemo(() => {
    const ids = new Set(visibleLeads.map(l => l.assignedTo || 'u_1'));
    if (filterAssigned !== 'All') ids.add(filterAssigned);
    return ids;
  }, [visibleLeads, filterAssigned]);

  const filtered = useMemo(() => {
    let result = scored.filter(l => {
      if (filterStatus !== 'All') {
        if (filterStatus === 'Open') {
          // Virtual filter: any status that isn't a closed/terminal one
          if (getClosedStatuses(config).includes(l.status)) return false;
        } else {
          if (l.status !== filterStatus) return false;
        }
      }
      if (!myUserId && filterAssigned !== 'All' && l.assignedTo !== filterAssigned) return false;
      if (filterSource !== 'All' && l.leadSource !== filterSource) return false;
      if (filterSource === MANUAL_SOURCE && filterSubmitter !== 'All') {
        const by = (l.submittedBy || '').trim();
        if (filterSubmitter === NO_SUBMITTER ? by !== '' : by !== filterSubmitter) return false;
      }
      if (filterBranch !== 'All' && l.branch !== filterBranch) return false;
      if (filterDepartment !== 'All' && l.department !== filterDepartment) return false;
      if (stage === STAGE_PROSPECT) {
        const type = PROSPECT_TYPES.find(t => t.id === prospectType);
        if (type && l.status !== type.status) return false;
        if (!hasAllTags(l, tagFilter)) return false;
      }
      if (showTemp && filterTemp !== 'All' && (filterTemp === 'Not set' ? l._temp !== '' : l._temp !== filterTemp)) return false;
      if (filterStale === 'Stale' && !l._staleness.stale) return false;
      if (filterStale === 'Fresh' && l._staleness.stale) return false;
      if (search.trim()) {
        const s = search.toLowerCase();
        return [l.customerName, l.companyName, l.contactEmail, l.phone, l.zip, l.comment, l.formTitle, l.prospectKeywords]
          .filter(Boolean).some(v => v.toLowerCase().includes(s));
      }
      return true;
    });
    result.sort((a, b) => {
      let av, bv;
      if (sortBy.field === 'temperature') {
        const rank = { Hot: 3, Warm: 2, Cold: 1 };
        av = rank[a._temp] || 0; bv = rank[b._temp] || 0;
      } else if (sortBy.field === 'age') {
        av = a._staleness.hours; bv = b._staleness.hours;
      } else {
        av = a[sortBy.field] || ''; bv = b[sortBy.field] || '';
      }
      if (av < bv) return sortBy.dir === 'asc' ? -1 : 1;
      if (av > bv) return sortBy.dir === 'asc' ? 1 : -1;
      return 0;
    });
    return result;
  }, [scored, search, filterStatus, filterAssigned, filterSource, filterSubmitter, filterBranch, filterTemp, filterStale, sortBy, myUserId, stage, prospectType, showTemp, tagFilter]);

  // Pagination derivations. When filters change, the current page may no longer
  // exist (e.g. was on page 5, filter narrows to only 2 pages). Clamp back to 1
  // so the user isn't stranded on an empty page.
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  useEffect(() => {
    if (page > totalPages) setPage(1);
  }, [filtered.length, pageSize, totalPages, page]);

  // Paged slice — this is what actually renders. filtered stays the full list
  // so bulk-select-all, export, and counts still see everything that matches.
  const paged = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, page, pageSize]);

  const toggleSort = (field) => {
    setSortBy(prev => prev.field === field
      ? { field, dir: prev.dir === 'asc' ? 'desc' : 'asc' }
      : { field, dir: 'desc' });
  };

  const toggleSelect = (id) => {
    const next = new Set(selected);
    next.has(id) ? next.delete(id) : next.add(id);
    setSelected(next);
  };
  const toggleSelectAll = () => {
    const selectable = filtered.filter(l => !rowReadOnly(l));
    if (selected.size === selectable.length) setSelected(new Set());
    else setSelected(new Set(selectable.map(l => l.id)));
  };

  const bulkAssign = async (userId) => {
    const now = new Date().toISOString();
    for (const id of selected) {
      await onUpdate(id, { assignedTo: userId, dateAssigned: userId === 'u_1' ? null : now });
    }
    setSelected(new Set());
  };
  const bulkStatus = async (status) => {
    for (const id of selected) await onUpdate(id, { status });
    setSelected(new Set());
  };
  const bulkDelete = async () => {
    if (!window.confirm(`Delete ${selected.size} leads? This cannot be undone.`)) return;
    for (const id of selected) await onDelete(id);
    setSelected(new Set());
  };

  const exportCSV = () => {
    const rows = filtered.map(l => ({
      'Customer Name': l.customerName, 'Company Name': l.companyName || '', 'Contact Email': l.contactEmail, 'Phone': l.phone,
      'Comment': l.comment, 'Branch': l.branch, 'Department': l.department || '', 'Zip': l.zip,
      'Date Submitted': l.dateSubmitted, 'Form Title': l.formTitle,
      'Created Date': l.createdDate, 'Lead Source': formatLeadSource(l),
      'Date Assigned': l.dateAssigned || '',
      'Assigned To': userMap[l.assignedTo]?.name || '',
      'Internal Comments': l.internalComments.map(c => `[${fmtDateTime(c.timestamp)}] ${c.text}`).join(' | '),
      'Status': l.status,
      'Temperature': l._temp,
      'Keywords': l.prospectKeywords || ''
    }));
    const csv = Papa.unparse(rows);
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `ind-leads-${new Date().toISOString().slice(0,10)}.csv`;
    a.click(); URL.revokeObjectURL(url);
  };

  return (
    <div>
      {stage === STAGE_PROSPECT && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mb-3" role="tablist" aria-label="Prospect type">
          {PROSPECT_TYPES.map(t => {
            const n = visibleLeads.filter(l => l.status === t.status).length;
            const on = prospectType === t.id;
            return (
              <button key={t.id} type="button" role="tab" aria-selected={on} onClick={() => { setProspectType(t.id); setSelected(new Set()); }}
                className={`px-4 py-3 rounded-lg border text-left transition-colors ${on ? 'bg-stone-900 border-stone-900 text-white' : 'bg-white border-stone-200 text-stone-700 hover:border-stone-400'}`}>
                <div className="text-sm font-semibold">{t.label}</div>
                <div className={`text-2xl font-display font-bold leading-tight ${on ? 'text-white' : 'text-stone-900'}`}>{n}</div>
              </button>
            );
          })}
        </div>
      )}
      {/* Prospect tags: "show me every prospect interested in a CTL". Counts are
          within the selected type; tags come from keywords and Deal machines. */}
      {stage === STAGE_PROSPECT && (() => {
        const typeStatus = (PROSPECT_TYPES.find(t => t.id === prospectType) || {}).status;
        const counts = new Map();
        for (const l of visibleLeads) {
          if (l.status !== typeStatus) continue;
          for (const t of prospectTags(l)) {
            const k = tagKey(t);
            const cur = counts.get(k) || { label: t, n: 0 };
            cur.n++; counts.set(k, cur);
          }
        }
        for (const t of tagFilter) if (!counts.has(tagKey(t))) counts.set(tagKey(t), { label: t, n: 0 });
        const tags = [...counts.entries()].sort((a, b) => b[1].n - a[1].n || a[1].label.localeCompare(b[1].label));
        if (!tags.length) return (
          <div className="text-xs text-stone-500 mb-3">No tags yet. Tag prospects with what they&rsquo;re interested in (CTL, Mini Ex…) to filter by it here.</div>
        );
        return (
          <div className="flex items-center gap-2 flex-wrap mb-3" aria-label="Filter by tag">
            <span className="text-[11px] uppercase tracking-widest font-semibold text-stone-500 mr-1">Interested in</span>
            {tags.map(([k, { label, n }]) => {
              const on = tagFilter.some(x => tagKey(x) === k);
              return (
                <button key={k} type="button" aria-pressed={on} onClick={() => toggleTagFilter(label)}
                  className={`px-3 py-1.5 rounded-full border text-xs font-medium inline-flex items-center gap-1.5 ${on ? 'bg-sky-700 border-sky-700 text-white' : 'bg-white border-sky-200 text-sky-800 hover:border-sky-400'}`}>
                  {label}<span className={`font-mono ${on ? 'text-sky-100' : 'text-sky-600'}`}>{n}</span>
                </button>
              );
            })}
            {tagFilter.length > 0 && (
              <button type="button" onClick={() => setTagFilter([])} className="text-xs text-stone-600 hover:text-stone-900 underline ml-1">Clear</button>
            )}
          </div>
        );
      })()}
      {/* Quick links: temperature first (set by the rep), then age and owner. */}
      {showTemp && (() => {
        const base = stage === STAGE_PROSPECT
          ? scored.filter(l => l.status === (PROSPECT_TYPES.find(t => t.id === prospectType) || {}).status)
          : scored;
        const n = (fn) => base.filter(fn).length;
        const chip = (key, label, count, on, onClick, dot) => (
          <button key={key} type="button" onClick={onClick} aria-pressed={on}
            className={`px-3 py-1.5 rounded-full border text-xs font-medium inline-flex items-center gap-1.5 ${on ? 'bg-stone-900 border-stone-900 text-white' : 'bg-white border-stone-200 text-stone-700 hover:border-stone-400'}`}>
            {dot && <span className={`w-2 h-2 rounded-full ${dot}`}/>}{label}
            <span className={`font-mono ${on ? 'text-stone-300' : 'text-stone-500'}`}>{count}</span>
          </button>
        );
        return (
          <div className="flex items-center gap-2 flex-wrap mb-3">
            {chip('all', 'All', base.length, filterTemp === 'All' && filterStale === 'All' && filterAssigned === 'All',
              () => { setFilterTemp('All'); setFilterStale('All'); setFilterAssigned('All'); })}
            {TEMPERATURES.map(t => chip(t, t, n(l => l._temp === t), filterTemp === t,
              () => setFilterTemp(filterTemp === t ? 'All' : t), TEMP_STYLES[t].dot))}
            {chip('none', 'Not set', n(l => !l._temp), filterTemp === 'Not set', () => setFilterTemp(filterTemp === 'Not set' ? 'All' : 'Not set'), 'bg-stone-300')}
            <span className="w-px h-5 bg-stone-200 mx-1"/>
            {chip('stale', 'Stale', n(l => l._staleness.stale), filterStale === 'Stale', () => setFilterStale(filterStale === 'Stale' ? 'All' : 'Stale'))}
            {stage === STAGE_INCOMING && !myUserId && chip('unassigned', 'Unassigned', n(l => isUnassigned(l)), filterAssigned === 'u_1',
              () => setFilterAssigned(filterAssigned === 'u_1' ? 'All' : 'u_1'))}
          </div>
        );
      })()}
      <div className="bg-white border border-stone-200 rounded-lg mb-4">
        <div className="p-2.5 md:p-3 flex items-center gap-2 flex-wrap">
          <div className="relative w-full md:flex-1 md:w-auto md:min-w-[240px]">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
            <input type="text" value={search} onChange={e => setSearch(e.target.value)}
              placeholder={stage === STAGE_PROSPECT ? 'Search name, phone, keywords…' : 'Search name, email, phone, zip…'}
              className="w-full pl-9 pr-3 py-2 border border-stone-200 rounded-md text-sm focus:outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500"/>
          </div>
          {stage !== STAGE_PROSPECT && (
            <FilterSelect value={filterStatus}   onChange={setFilterStatus}   options={statusFilterOptions} label="Status" />
          )}
          {showTemp && (
            <FilterSelect value={filterTemp}     onChange={setFilterTemp}     options={['All', ...TEMPERATURES, 'Not set']} label="Temperature" />
          )}
          <FilterSelect value={filterStale}    onChange={setFilterStale}    options={['All', 'Stale', 'Fresh']} label="Age" />
          {!myUserId && (
            <FilterSelect
              value={filterAssigned}
              onChange={setFilterAssigned}
              options={['All', ...config.users.filter(u => assignedOptionIds.has(u.id)).map(u => u.id)]}
              labelMap={{
                All: 'All Users',
                ...Object.fromEntries(config.users.map(u => [u.id, u.name + (u.onLeaveOfAbsence ? ' (on leave)' : '')]))
              }}
              label="Assigned"
              searchable
            />
          )}
          <FilterSelect value={filterSource}   onChange={setFilterSource}   options={['All', ...config.sources]} label="Source" />
          {filterSource === MANUAL_SOURCE && submitterOptions.length > 1 && (
            <FilterSelect value={filterSubmitter} onChange={setFilterSubmitter} options={submitterOptions} label="Submitter" />
          )}
          <FilterSelect value={filterBranch}   onChange={setFilterBranch}   options={['All', ...config.branches]} label="Branch" />
          <FilterSelect value={filterDepartment} onChange={setFilterDepartment} options={['All', ...(config.departments || [])]} label="Department" />
          {createdByUserId && (
            <button type="button" onClick={() => setOnlyCreated(v => !v)} aria-pressed={onlyCreated}
              title="Show only leads you entered yourself"
              className={`px-3 py-2 text-xs font-semibold uppercase tracking-wider border rounded-md flex items-center gap-1.5 ${onlyCreated ? 'bg-brand-600 border-brand-600 text-white' : 'border-stone-200 hover:bg-stone-50 text-stone-700'}`}>
              <UserPlus size={13}/> Created by me
            </button>
          )}
          <button onClick={exportCSV} className="px-3 py-2 text-xs font-semibold uppercase tracking-wider border border-stone-200 rounded-md hover:bg-stone-50 flex items-center gap-1.5">
            <Download size={13}/> <span className="hidden sm:inline">Export</span>
          </button>
        </div>

        {!readOnly && selected.size > 0 && (
          <div className="px-3 py-2.5 border-t border-stone-200 bg-brand-50 flex items-center gap-2 flex-wrap">
            <span className="text-sm font-medium text-stone-900">{selected.size} selected</span>
            <div className="h-4 w-px bg-stone-300 mx-1" />
            <SearchableSelect
              value=""
              onChange={(userId) => { if (userId) bulkAssign(userId); }}
              options={config.users.map(u => ({
                value: u.id,
                label: u.isSystem ? '— Unassigned —' : u.name,
                hint: u.onLeaveOfAbsence ? 'on leave' : undefined,
                italic: u.isSystem
              }))}
              ariaLabel="Assign selected leads to"
              searchPlaceholder="Search reps…"
              renderTrigger={({ open }) => (
                <div className={`text-xs px-2.5 py-1.5 border rounded bg-white flex items-center gap-1.5 ${open ? 'border-brand-400' : 'border-stone-300'}`}>
                  Assign to… <ChevronDown size={11} className="text-stone-400"/>
                </div>
              )}
            />
            <select onChange={e => { if (e.target.value) { bulkStatus(e.target.value); e.target.value=''; } }} defaultValue=""
              className="text-xs px-2.5 py-1.5 border border-stone-300 rounded bg-white">
              <option value="" disabled>Set status…</option>
              {/* On a step dashboard, only the moves that step allows — and never
                  Sales Request, which needs its form filled in one lead at a time. */}
              {(stage ? bulkStatusOptionsFor(stage, config.statuses, getClosedStatuses(config), { isAdmin }) : config.statuses)
                .map(s => <option key={s} value={s}>{s}</option>)}
            </select>
            <button onClick={bulkDelete} className="text-xs px-2.5 py-1.5 text-rose-700 hover:bg-rose-100 rounded flex items-center gap-1">
              <Trash2 size={12}/> Delete
            </button>
            <button onClick={() => setSelected(new Set())} className="text-xs text-stone-600 hover:text-stone-900 ml-auto">Clear</button>
          </div>
        )}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={
            stage ? STAGE_ICONS[stage]
            : scope === 'closed' ? CheckCircle2
            : myUserId ? User
            : LayoutGrid
          }
          title={
            visibleLeads.length === 0
              ? (stage ? STAGE_EMPTY[stage].title
                : scope === 'open'   ? (myUserId ? 'No open leads in your pipeline' : 'No leads in the working pipeline')
                : scope === 'closed' ? 'No closed deals yet'
                : myUserId           ? 'No leads assigned to you yet'
                                     : 'No leads yet')
              : 'No leads match your filters'
          }
          subtitle={
            visibleLeads.length === 0
              ? (stage ? (isAdmin ? STAGE_EMPTY[stage].admin : STAGE_EMPTY[stage].rep)
                : scope === 'open'   ? (myUserId
                    ? 'Open leads assigned to you will appear here. Check My Closed for completed deals.'
                    : 'Leads being worked \u2014 New, Contacted, Working or Quoted \u2014 appear here. Closed leads move to All Closed.')
                : scope === 'closed' ? 'When you mark a lead as Won, Lost, Unqualified or No Decision it moves here.'
                : myUserId           ? 'Once an admin assigns leads to you, they will appear here.'
                                     : 'Add a lead manually or import a CSV to get started.')
              : 'Try adjusting your filters or search query.'
          }
        />
      ) : (
        <>
          {/* MOBILE CARD LIST — visible on small screens only */}
          <div className="md:hidden space-y-2.5">
            {/* Sort dropdown for mobile (since cards don't have column headers) */}
            <div className="flex items-center justify-between text-xs text-stone-500 px-1">
              <span>{filtered.length} lead{filtered.length === 1 ? '' : 's'}</span>
              <select
                value={`${sortBy.field}:${sortBy.dir}`}
                onChange={(e) => {
                  const [field, dir] = e.target.value.split(':');
                  setSortBy({ field, dir });
                }}
                className="text-xs px-2 py-1 border border-stone-200 rounded-md bg-white"
              >
                <option value="heat:desc">🚨 Most urgent first</option>
                <option value="heat:asc">Coldest first</option>
                <option value="createdDate:desc">Newest first</option>
                <option value="createdDate:asc">Oldest first</option>
                <option value="customerName:asc">Name A–Z</option>
                <option value="customerName:desc">Name Z–A</option>
                <option value="status:asc">Status A–Z</option>
              </select>
            </div>

            {paged.map((lead, i) => (
              <MobileLeadCard
                key={lead.id}
                lead={lead}
                config={config}
                shaded={i % 2 === 1}
                showDealCols={showDealCols}
                showRoutingCols={showRoutingCols}
                authorId={createdByUserId || myUserId}
                readOnly={rowReadOnly(lead)}
                watchOnly={!readOnly && rowReadOnly(lead)}
                showTemp={showTemp}
                isAdmin={isAdmin}
                onStatusChange={changeStatus}
                isSelected={selected.has(lead.id)}
                onSelect={() => onSelect(lead)}
                onToggleSelect={() => toggleSelect(lead.id)}
                onUpdate={onUpdate}
              />
            ))}
          </div>

          {/* DESKTOP TABLE — hidden on mobile */}
          <div className="hidden md:block bg-white border border-stone-200 rounded-lg overflow-hidden">
            <div className="overflow-x-auto scrollbar-thin">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-stone-50 border-b border-stone-200 text-[10px] uppercase tracking-widest text-stone-500">
                    {!readOnly && (
                      <th className="px-3 py-2.5 w-8">
                        <input type="checkbox" checked={selected.size > 0 && selected.size === filtered.filter(l => !rowReadOnly(l)).length}
                          onChange={toggleSelectAll} className="accent-brand-500"/>
                      </th>
                    )}
                    <SortHeader label="Customer"  field="customerName"  sortBy={sortBy} onClick={toggleSort} />
                    {showTemp && <SortHeader label="Temp" field="temperature" sortBy={sortBy} onClick={toggleSort} />}
                    <SortHeader label="Contact"   field="contactEmail"  sortBy={sortBy} onClick={toggleSort} />
                    {showDealCols && <SortHeader label="Model"       field="_model"       sortBy={sortBy} onClick={toggleSort} />}
                    {showDealCols && <SortHeader label="Date Quoted" field="_dateQuoted"  sortBy={sortBy} onClick={toggleSort} />}
                    {showDealCols && <SortHeader label="Notes / Activity" field="_lastNoteAt" sortBy={sortBy} onClick={toggleSort} />}
                    {showRoutingCols && <SortHeader label="Source"    field="leadSource"    sortBy={sortBy} onClick={toggleSort} />}
                    {showRoutingCols && <SortHeader label="Branch"    field="branch"        sortBy={sortBy} onClick={toggleSort} />}
                    {showRoutingCols && <SortHeader label="Dept"      field="department"    sortBy={sortBy} onClick={toggleSort} />}
                    <SortHeader label="Submitted" field="dateSubmitted" sortBy={sortBy} onClick={toggleSort} />
                    {showRoutingCols && <SortHeader label="Assigned"  field="assignedTo"    sortBy={sortBy} onClick={toggleSort} />}
                    <SortHeader label="Status"    field="status"        sortBy={sortBy} onClick={toggleSort} />
                  </tr>
                </thead>
                <tbody>
                  {/* Every other lead shaded (Erin, Nov 30) — easier to follow a row across. */}
                  {paged.map((lead, i) => (
                    <tr key={lead.id} className={`border-b border-stone-200 ${zebraRow(i)} hover:bg-brand-50 transition-colors group`}>
                      {!readOnly && (
                        <td className="px-3 py-3" onClick={e => e.stopPropagation()}>
                          {!rowReadOnly(lead) && (
                            <input type="checkbox" checked={selected.has(lead.id)}
                              onChange={() => toggleSelect(lead.id)} className="accent-brand-500"/>
                          )}
                        </td>
                      )}
                      <td className="px-3 py-3 cursor-pointer" onClick={() => onSelect(lead)}>
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-stone-900">{lead.customerName || <span className="text-stone-400 italic font-normal">No name</span>}</span>
                          {!readOnly && rowReadOnly(lead) && (
                            <span title="You entered this lead; it's assigned to someone else" className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-stone-100 text-stone-600 border border-stone-200 shrink-0">Created by you</span>
                          )}
                          {(() => {
                            const n = (lead.history || []).filter(h => h.type === 'resubmission').length;
                            if (n === 0) return null;
                            return (
                              <span
                                title={`Submitted ${n + 1} times`}
                                className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-200 flex items-center gap-0.5 shrink-0">
                                <RefreshCw size={9}/>{n + 1}×
                              </span>
                            );
                          })()}
                        </div>
                        {lead.companyName && (
                          <div className="text-xs text-stone-500 truncate max-w-[220px]">{lead.companyName}</div>
                        )}
                        {lead.zip && <div className="text-xs text-stone-500 font-mono mt-0.5">ZIP {lead.zip}</div>}
                        {stage === STAGE_PROSPECT && prospectTags(lead).length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-1" onClick={e => e.stopPropagation()}>
                            {prospectTags(lead).map(k => (
                              <button key={k} type="button" onClick={() => toggleTagFilter(k)} title={`Show prospects tagged ${k}`}
                                className="text-[11px] px-1.5 py-0.5 rounded bg-sky-50 text-sky-700 border border-sky-100 hover:border-sky-400">{k}</button>
                            ))}
                          </div>
                        )}
                        {lead.comment && (
                          <div className="text-xs text-stone-600 mt-1 line-clamp-4 max-w-[420px] leading-snug" title={lead.comment}>
                            {lead.comment}
                          </div>
                        )}
                      </td>
                      {showTemp && (
                        <td className="px-3 py-3" onClick={e => e.stopPropagation()}>
                          {rowReadOnly(lead)
                            ? <TemperatureBadge value={lead._temp}/>
                            : <InlineTemperatureSelect value={lead._temp} onChange={t => onUpdate(lead.id, { temperature: t })}/>}
                        </td>
                      )}
                      <td className="px-3 py-3 cursor-pointer" onClick={() => onSelect(lead)}>
                        {lead.contactEmail && <div className="text-stone-700 truncate max-w-[200px]">{lead.contactEmail}</div>}
                        {lead.phone && <div className="text-xs text-stone-500 font-mono mt-0.5">{lead.phone}</div>}
                      </td>
                      {showDealCols && (
                        <td className="px-3 py-3 cursor-pointer text-stone-800" onClick={() => onSelect(lead)}>
                          {lead._model || <span className="text-stone-400">—</span>}
                        </td>
                      )}
                      {showDealCols && (
                        <td className="px-3 py-3 cursor-pointer text-stone-700 font-mono text-xs whitespace-nowrap" onClick={() => onSelect(lead)}>
                          {lead._dateQuoted ? fmtQuoteDate(lead._dateQuoted) : <span className="text-stone-400">—</span>}
                        </td>
                      )}
                      {showDealCols && (
                        <td className="px-3 py-3 align-top" onClick={e => e.stopPropagation()}>
                          <LeadNotesCell lead={lead} authorId={createdByUserId || myUserId} users={config.users}
                            readOnly={rowReadOnly(lead)} onUpdate={onUpdate}/>
                        </td>
                      )}
                      {showRoutingCols && (
                        <td className="px-3 py-3 cursor-pointer" onClick={() => onSelect(lead)}>
                          <span className="text-xs px-2 py-1 rounded bg-stone-100 text-stone-700 font-medium">{formatLeadSource(lead)}</span>
                        </td>
                      )}
                      {showRoutingCols && <td className="px-3 py-3 cursor-pointer text-stone-700" onClick={() => onSelect(lead)}>{lead.branch || '—'}</td>}
                      {showRoutingCols && <td className="px-3 py-3 cursor-pointer text-stone-700 text-xs" onClick={() => onSelect(lead)}>{lead.department || '—'}</td>}
                      <td className="px-3 py-3 cursor-pointer text-stone-700 font-mono text-xs" onClick={() => onSelect(lead)}>{fmtDate(lead.dateSubmitted)}</td>
                      {showRoutingCols && (
                      <td className="px-3 py-3 cursor-pointer" onClick={() => onSelect(lead)}>
                        <InlineAssignSelect
                          readOnly={rowReadOnly(lead)}
                          value={lead.assignedTo}
                          users={config.users}
                          onChange={(userId) => onUpdate(lead.id, {
                            assignedTo: userId,
                            dateAssigned: userId === 'u_1' ? null : new Date().toISOString()
                          })}
                        />
                      </td>
                      )}
                      <td className="px-3 py-3 cursor-pointer" onClick={() => onSelect(lead)}>
                        <InlineStatusSelect
                          readOnly={rowReadOnly(lead)}
                          value={lead.status}
                          options={statusOptionsFor(lead.status, config.statuses, getClosedStatuses(config), { isAdmin })}
                          onChange={(status) => changeStatus(lead.id, status)}
                        />
                        <AgeIndicator staleness={lead._staleness}/>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Pagination — one instance below both list variants. It's always
              visible when there's more than one page's worth of leads, so users
              on any device get the same controls. */}
          {filtered.length > pageSize && (
            <PaginationControls
              page={page} totalPages={totalPages}
              pageSize={pageSize}
              totalCount={filtered.length}
              onPageChange={(p) => { setPage(p); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
              onPageSizeChange={(s) => { setPageSize(clampPageSize(s)); setPage(1); }}
            />
          )}
        </>
      )}
    </div>
  );
}

/* ===================== PAGINATION CONTROLS =====================
 * Compact pagination bar for every list (leads, Fault Codes, Service Due, the
 * Code List, the Back Office lists, archived leads). At most 50 rows a page
 * (Erin, Nov 2026) — sizes from src/lib/paging.js. Lists other than Leads use
 * usePaged() below.
 *
 * Design goals:
 *   - Show the current window ("Showing 51–100 of 347") — the most useful info
 *   - Prev / Next as the primary controls (touch-friendly, keyboard-friendly)
 *   - First / Last jumps for long lists
 *   - Page-size picker: 25 or 50 (50 is the most a page ever shows)
 *   - Numbered pages with ellipses when there are many pages
 */
function PaginationControls({ page, totalPages, pageSize, totalCount, onPageChange, onPageSizeChange }) {
  const start = (page - 1) * pageSize + 1;
  const end = Math.min(page * pageSize, totalCount);

  // Build a small windowed page list around the current page. Always shows
  // first and last, plus the current page and its neighbors. Extra pages are
  // collapsed into "…" placeholders (rendered as non-clickable spans).
  const pageNumbers = useMemo(() => {
    const pages = new Set([1, totalPages, page, page - 1, page + 1]);
    // On wider screens we can afford to show one more on each side
    if (page > 3) pages.add(page - 2);
    if (page < totalPages - 2) pages.add(page + 2);
    const sorted = [...pages].filter(p => p >= 1 && p <= totalPages).sort((a, b) => a - b);
    // Insert ellipses where there are gaps
    const out = [];
    let prev = 0;
    for (const p of sorted) {
      if (p - prev > 1) out.push('…');
      out.push(p);
      prev = p;
    }
    return out;
  }, [page, totalPages]);

  return (
    <div className="mt-4 bg-white border border-stone-200 rounded-lg px-3 py-2.5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
      {/* Left: range summary + page size */}
      <div className="flex items-center gap-3 text-xs text-stone-600">
        <span>
          Showing <span className="font-semibold text-stone-900">{start.toLocaleString()}</span>
          –<span className="font-semibold text-stone-900">{end.toLocaleString()}</span>
          {' '}of <span className="font-semibold text-stone-900">{totalCount.toLocaleString()}</span>
        </span>
        <div className="flex items-center gap-1.5">
          <span className="hidden sm:inline text-stone-500">Per page:</span>
          <select
            value={pageSize}
            onChange={e => onPageSizeChange(Number(e.target.value))}
            className="text-xs px-2 py-1 border border-stone-200 rounded bg-white">
            {PAGE_SIZE_OPTIONS.map(n => <option key={n} value={n}>{n}</option>)}
          </select>
        </div>
      </div>

      {/* Right: page navigation */}
      <div className="flex items-center gap-1">
        {/* First page */}
        <button
          onClick={() => onPageChange(1)}
          disabled={page === 1}
          title="First page"
          className="p-1.5 rounded text-stone-600 hover:bg-stone-100 disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent">
          <ChevronsLeft size={14}/>
        </button>
        {/* Prev */}
        <button
          onClick={() => onPageChange(Math.max(1, page - 1))}
          disabled={page === 1}
          title="Previous page"
          className="p-1.5 rounded text-stone-600 hover:bg-stone-100 disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent">
          <ChevronLeft size={14}/>
        </button>

        {/* Numbered pages — hidden on very small screens where space is tight;
            the compact "page X of Y" below serves those users instead. */}
        <div className="hidden md:flex items-center gap-0.5 mx-1">
          {pageNumbers.map((p, i) => (
            p === '…' ? (
              <span key={`ellipsis-${i}`} className="px-1.5 text-stone-400 text-xs">…</span>
            ) : (
              <button
                key={p}
                onClick={() => onPageChange(p)}
                className={`min-w-[28px] px-2 py-1 text-xs rounded font-semibold ${
                  p === page
                    ? 'bg-brand-600 text-white'
                    : 'text-stone-600 hover:bg-stone-100'
                }`}>
                {p}
              </button>
            )
          ))}
        </div>

        {/* Compact indicator on mobile */}
        <span className="md:hidden text-xs text-stone-600 mx-2">
          Page <span className="font-semibold text-stone-900">{page}</span> of <span className="font-semibold text-stone-900">{totalPages}</span>
        </span>

        {/* Next */}
        <button
          onClick={() => onPageChange(Math.min(totalPages, page + 1))}
          disabled={page === totalPages}
          title="Next page"
          className="p-1.5 rounded text-stone-600 hover:bg-stone-100 disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent">
          <ChevronRight size={14}/>
        </button>
        {/* Last page */}
        <button
          onClick={() => onPageChange(totalPages)}
          disabled={page === totalPages}
          title="Last page"
          className="p-1.5 rounded text-stone-600 hover:bg-stone-100 disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent">
          <ChevronsRight size={14}/>
        </button>
      </div>
    </div>
  );
}

// The page-size choice is shared by every list.
const PAGE_SIZE_KEY = 'lmt.leadsPageSize';

// Paging for a list: { rows: this page's rows, controls: the pager (null when
// it all fits on one page) }. Back to page 1 whenever `resetKey` changes (a
// new tab, filter or search). `focusId` (a record opened from search) jumps to
// the page holding that row, once.
function usePaged(list, { resetKey = '', focusId = null, idOf = (r) => r.id } = {}) {
  const [pageSize, setPageSizeState] = useState(() => {
    try { const v = localStorage.getItem(PAGE_SIZE_KEY); return v ? clampPageSize(v) : DEFAULT_PAGE_SIZE; }
    catch { return DEFAULT_PAGE_SIZE; }
  });
  const [page, setPage] = useState(1);
  const jumped = useRef(null);
  useEffect(() => { setPage(1); }, [resetKey]);
  useEffect(() => {
    if (!focusId) { jumped.current = null; return; }
    if (jumped.current === focusId) return;
    const i = list.findIndex(r => idOf(r) === focusId);
    if (i >= 0) { jumped.current = focusId; setPage(pageContaining(i, pageSize)); }
  }, [focusId, list, pageSize]);   // eslint-disable-line react-hooks/exhaustive-deps
  const total = list.length;
  const cur = clampPage(page, total, pageSize);
  const rows = useMemo(() => pageOf(list, cur, pageSize), [list, cur, pageSize]);
  const setPageSize = (n) => {
    const v = clampPageSize(n);
    setPageSizeState(v); setPage(1);
    try { localStorage.setItem(PAGE_SIZE_KEY, String(v)); } catch { /* storage blocked */ }
  };
  const controls = total > pageSize ? (
    <PaginationControls page={cur} totalPages={pageCount(total, pageSize)} pageSize={pageSize} totalCount={total}
      onPageChange={(p) => { setPage(p); try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch { /* old browser */ } }}
      onPageSizeChange={setPageSize}/>
  ) : null;
  return { rows, controls, page: cur, pageSize };
}

/* ===================== MOBILE LEAD CARD ===================== */
function MobileLeadCard({ lead, config, isSelected, onSelect, onToggleSelect, onUpdate, onStatusChange, readOnly, watchOnly = false, isAdmin = false, showTemp = true, shaded = false, showDealCols = false, showRoutingCols = true, authorId = null }) {
  return (
    <div
      onClick={onSelect}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onSelect())}
      className={`${shaded ? 'bg-stone-100' : 'bg-white'} border border-stone-200 rounded-lg p-3 active:bg-brand-50 cursor-pointer`}
    >
      {/* Header row: checkbox, name+meta, heat badge */}
      <div className="flex items-start gap-2.5">
        {!readOnly && (
          <input
            type="checkbox"
            checked={isSelected}
            onChange={onToggleSelect}
            onClick={(e) => e.stopPropagation()}
            className="mt-1 accent-brand-500 shrink-0 w-4 h-4"
          />
        )}
        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <div className="font-semibold text-stone-900 truncate">
                {lead.customerName || <span className="text-stone-400 italic font-normal">No name</span>}
              </div>
              {watchOnly && (
                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-stone-100 text-stone-600 border border-stone-200 shrink-0">Created by you</span>
              )}
              {(() => {
                const n = (lead.history || []).filter(h => h.type === 'resubmission').length;
                if (n === 0) return null;
                return (
                  <span
                    title={`Submitted ${n + 1} times`}
                    className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-200 flex items-center gap-0.5 shrink-0">
                    <RefreshCw size={9}/>{n + 1}×
                  </span>
                );
              })()}
            </div>
            {showTemp && (
              <div onClick={(e) => e.stopPropagation()} className="shrink-0">
                {readOnly
                  ? <TemperatureBadge value={lead._temp}/>
                  : <InlineTemperatureSelect value={lead._temp} onChange={t => onUpdate(lead.id, { temperature: t })}/>}
              </div>
            )}
          </div>
          {lead.companyName && (
            <div className="text-xs text-stone-500 truncate">{lead.companyName}</div>
          )}
          <div className="text-[11px] text-stone-500 mt-0.5 font-mono">
            {(showRoutingCols
              ? [lead.zip && `ZIP ${lead.zip}`, lead.branch, lead.department, fmtDate(lead.dateSubmitted)]
              : [lead.zip && `ZIP ${lead.zip}`, fmtDate(lead.dateSubmitted)]).filter(Boolean).join(' · ')}
          </div>
          {showDealCols && (
            <div className="text-xs text-stone-700 mt-1 flex flex-wrap gap-x-3 gap-y-0.5">
              <span><span className="text-stone-500">Model:</span> {dealModel(lead) || '—'}</span>
              <span><span className="text-stone-500">Quoted:</span> {dateQuoted(lead) ? fmtQuoteDate(dateQuoted(lead)) : '—'}</span>
            </div>
          )}
          {lead.comment && (
            <div className="text-xs text-stone-600 mt-1.5 line-clamp-4 leading-snug">
              {lead.comment}
            </div>
          )}
        </div>
      </div>

      {/* Contact info — tap-to-act on mobile */}
      {(lead.phone || lead.contactEmail) && (
        <div className="mt-3 space-y-1.5 pl-7">
          {lead.phone && (
            <a
              href={`tel:${lead.phone}`}
              onClick={(e) => e.stopPropagation()}
              className="flex items-center gap-2 text-sm text-stone-700 active:text-brand-600">
              <Phone size={13} className="text-stone-400 shrink-0" />
              <span className="font-mono">{lead.phone}</span>
            </a>
          )}
          {lead.contactEmail && (
            <a
              href={`mailto:${lead.contactEmail}`}
              onClick={(e) => e.stopPropagation()}
              className="flex items-center gap-2 text-sm text-stone-700 active:text-brand-600 min-w-0">
              <Mail size={13} className="text-stone-400 shrink-0" />
              <span className="truncate">{lead.contactEmail}</span>
            </a>
          )}
        </div>
      )}

      {/* Footer: source (small chip on its own row) + assign & status
          stacked full-width for easy tapping on mobile. Previously all three
          shared a single row, which truncated the assign dropdown badly. */}
      {showDealCols && (
        <div className="mt-3 pl-7" onClick={(e) => e.stopPropagation()}>
          <LeadNotesCell lead={lead} authorId={authorId} users={config.users} readOnly={readOnly} onUpdate={onUpdate}/>
        </div>
      )}
      <div className="mt-3 pt-3 border-t border-stone-100 pl-7 space-y-2">
        {showRoutingCols && (
        <div>
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-stone-100 text-stone-600 font-medium whitespace-nowrap">
            {formatLeadSource(lead)}
          </span>
        </div>
        )}
        <div onClick={(e) => e.stopPropagation()} className="flex flex-col gap-1.5">
          {showRoutingCols && (
          <InlineAssignSelect
            fullWidth
            readOnly={readOnly}
            value={lead.assignedTo}
            users={config.users}
            onChange={(userId) => onUpdate(lead.id, {
              assignedTo: userId,
              dateAssigned: userId === 'u_1' ? null : new Date().toISOString()
            })}
          />
          )}
          <InlineStatusSelect
            fullWidth
            readOnly={readOnly}
            value={lead.status}
            options={statusOptionsFor(lead.status, config.statuses, getClosedStatuses(config), { isAdmin })}
            onChange={(status) => onStatusChange(lead.id, status)}
          />
        </div>
      </div>

      {/* Age indicator */}
      <div className="pl-7 mt-1">
        <AgeIndicator staleness={lead._staleness} />
      </div>
    </div>
  );
}

// Zebra shading for lead lists (Erin, Nov 30).
const zebraRow = (i) => (i % 2 === 1 ? 'bg-stone-100' : 'bg-white');

// deal.dateQuoted is a plain YYYY-MM-DD from a date input — format it without
// a timezone shift (new Date('2026-11-30') is the 29th in Indianapolis).
function fmtQuoteDate(ymd) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(ymd || ''));
  if (!m) return String(ymd || '');
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

// Notes / Activity on the Working list (Erin, Nov 30): the newest note, how
// many there are, and "+ Note" to add one without opening the lead. Saves to
// lead.internalComments, the same list the lead's Activity card uses.
function LeadNotesCell({ lead, authorId, users = [], readOnly = false, onUpdate }) {
  const last = latestNote(lead);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const who = last && last.author ? ((users.find(u => u.id === last.author) || {}).name || '') : '';
  const save = async () => {
    const v = text.trim();
    if (!v || busy) return;
    setBusy(true);
    try {
      const ok = await onUpdate(lead.id, { internalComments: [...(lead.internalComments || []), {
        id: uid('c'), text: v, timestamp: new Date().toISOString(), author: authorId || null
      }] });
      if (ok !== false) { setText(''); setOpen(false); }
    } finally { setBusy(false); }
  };
  return (
    <div className="min-w-[200px] max-w-[340px]">
      {last ? (
        <>
          <div className="text-xs text-stone-800 line-clamp-2 leading-snug whitespace-pre-wrap" title={last.text}>{last.text}</div>
          <div className="text-[11px] text-stone-500 mt-0.5">
            {[who, last.timestamp && fmtDate(last.timestamp), last.count > 1 && `${last.count} notes`].filter(Boolean).join(' · ')}
          </div>
        </>
      ) : (
        <div className="text-xs text-stone-400 italic">No notes yet</div>
      )}
      {!readOnly && !open && (
        <button type="button" onClick={() => setOpen(true)}
          className="mt-1 text-[11px] font-semibold text-brand-700 hover:text-brand-800 inline-flex items-center gap-0.5">
          <Plus size={11}/> Note
        </button>
      )}
      {!readOnly && open && (
        <div className="mt-1.5">
          <textarea value={text} onChange={e => setText(e.target.value)} rows={2} autoFocus
            aria-label="Add a note"
            onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) save(); if (e.key === 'Escape') setOpen(false); }}
            placeholder="Add a note…"
            className="w-full px-2 py-1.5 border border-stone-300 rounded text-xs bg-white resize-none focus:outline-none focus:border-brand-500"/>
          <div className="flex gap-1.5 mt-1">
            <button type="button" onClick={save} disabled={busy || !text.trim()}
              className="px-2.5 py-1 text-[11px] font-semibold rounded bg-stone-900 text-white disabled:bg-stone-300">Save note</button>
            <button type="button" onClick={() => { setOpen(false); setText(''); }}
              className="px-2.5 py-1 text-[11px] font-semibold rounded text-stone-600 hover:bg-stone-200">Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}

function SortHeader({ label, field, sortBy, onClick }) {
  const active = sortBy.field === field;
  return (
    <th className="px-3 py-2.5 text-left font-semibold cursor-pointer hover:text-stone-900" onClick={() => onClick(field)}>
      <span className="inline-flex items-center gap-1">{label}
        <ArrowUpDown size={10} className={active ? 'text-brand-500' : 'text-stone-300'} />
      </span>
    </th>
  );
}

/* ===================== SEARCHABLE SELECT ===================== */
// A <select> replacement with a type-to-filter box. Built because the rep list
// passed ~15 people and scrolling a native dropdown to find someone stopped
// being reasonable.
//
// The panel renders through a PORTAL on purpose. The leads table lives inside
// `overflow-hidden` + `overflow-x-auto`, which would clip an absolutely
// positioned panel — a native select escapes that because the browser draws it
// outside the document, and nothing in CSS reproduces that. Portalling to
// <body> with fixed coordinates is the only reliable way to match it.

// Rank a match: 0 = starts the string, 1 = starts a word, 2 = mid-word, -1 = no
// match. Typing "mar" should surface MARTIN above a stray mid-word hit.
function matchRank(label, q) {
  const s = (label || '').toLowerCase();
  const i = s.indexOf(q);
  if (i < 0) return -1;
  if (i === 0) return 0;
  if (/[\s"'(\-.]/.test(s[i - 1])) return 1;
  return 2;
}

function filterOptions(options, query) {
  const q = (query || '').trim().toLowerCase();
  if (!q) return options;
  return options
    .map((o, i) => ({ o, rank: matchRank(o.label, q), i }))
    .filter(x => x.rank >= 0)
    .sort((a, b) => a.rank - b.rank || a.i - b.i)
    .map(x => x.o);
}

function nextIndex(current, delta, length) {
  if (length === 0) return -1;
  if (current < 0) return delta > 0 ? 0 : length - 1;
  return (current + delta + length) % length;
}

function SearchableSelect({
  value,
  onChange,
  options,                       // [{ value, label, hint?, italic? }]
  renderTrigger,                 // ({ selected, open }) => JSX
  searchPlaceholder = 'Search…',
  minForSearch = 8,              // below this, the box is clutter — skip it
  panelClassName = '',
  disabled = false,
  ariaLabel
}) {
  const [open, setOpen]       = useState(false);
  const [query, setQuery]     = useState('');
  const [highlight, setHighlight] = useState(-1);
  const [rect, setRect]       = useState(null);

  const triggerRef = useRef(null);
  const panelRef   = useRef(null);
  const inputRef   = useRef(null);

  const selected = options.find(o => o.value === value) || null;
  const shown    = useMemo(() => filterOptions(options, query), [options, query]);
  const showSearch = options.length >= minForSearch;

  // Measure the trigger and decide whether the panel opens down or up.
  const place = () => {
    const el = triggerRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const panelH = Math.min(320, 52 + shown.length * 32);
    const below = window.innerHeight - r.bottom;
    setRect({
      left: Math.min(r.left, window.innerWidth - 260),
      top: below < panelH && r.top > below ? r.top - panelH - 4 : r.bottom + 4,
      width: Math.max(r.width, 220)
    });
  };

  useEffect(() => {
    if (!open) return;
    place();
    // capture:true so scrolling ANY ancestor (the table's own scroller included)
    // repositions the panel rather than leaving it floating over the page.
    const onScroll = () => place();
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onScroll);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, shown.length]);

  useEffect(() => {
    if (open && showSearch) inputRef.current?.focus();
  }, [open, showSearch]);

  // Close on any click that isn't in the trigger or the panel. Pointerdown so it
  // beats the click landing on whatever is underneath.
  useEffect(() => {
    if (!open) return;
    const onDown = (e) => {
      if (triggerRef.current?.contains(e.target)) return;
      if (panelRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, [open]);

  // A shrinking result list must never leave the highlight pointing past the end.
  useEffect(() => {
    setHighlight(h => (h < 0 ? -1 : Math.min(h, shown.length - 1)));
  }, [shown.length]);

  const choose = (v) => {
    onChange(v);
    setOpen(false);
    setQuery('');
    setHighlight(-1);
  };

  const onKeyDown = (e) => {
    if (e.key === 'Escape')      { e.preventDefault(); setOpen(false); return; }
    if (e.key === 'Tab')         { setOpen(false); return; }
    if (e.key === 'ArrowDown')   { e.preventDefault(); setHighlight(h => nextIndex(h,  1, shown.length)); return; }
    if (e.key === 'ArrowUp')     { e.preventDefault(); setHighlight(h => nextIndex(h, -1, shown.length)); return; }
    if (e.key === 'Enter') {
      e.preventDefault();
      // Nothing highlighted but exactly one result: take it. Type three letters,
      // press Enter, done.
      const pick = highlight >= 0 ? shown[highlight] : (shown.length === 1 ? shown[0] : null);
      if (pick) choose(pick.value);
    }
  };

  return (
    <>
      <div
        ref={triggerRef}
        onClick={e => { e.stopPropagation(); if (!disabled) setOpen(o => !o); }}
        onKeyDown={e => {
          if (disabled) return;
          if (!open && (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown')) {
            e.preventDefault(); setOpen(true);
          } else if (open) onKeyDown(e);
        }}
        role="combobox"
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-label={ariaLabel}
        tabIndex={disabled ? -1 : 0}
        className={`outline-none focus:ring-1 focus:ring-brand-500 rounded ${disabled ? 'opacity-60 cursor-default' : 'cursor-pointer'}`}
      >
        {renderTrigger({ selected, open })}
      </div>

      {open && rect && createPortal(
        <div
          ref={panelRef}
          onKeyDown={onKeyDown}
          /* Above everything. The app's top layer is z-[70] (the duplicate-lead
             modal); a picker opened inside any dialog has to clear it. */
          style={{ position: 'fixed', left: rect.left, top: rect.top, width: rect.width, zIndex: 80 }}
          className={`bg-white border border-stone-200 rounded-md shadow-lg overflow-hidden ${panelClassName}`}
        >
          {showSearch && (
            <div className="p-1.5 border-b border-stone-100">
              <input
                ref={inputRef}
                value={query}
                onChange={e => { setQuery(e.target.value); setHighlight(-1); }}
                placeholder={searchPlaceholder}
                className="w-full px-2 py-1.5 text-xs border border-stone-200 rounded focus:outline-none focus:border-brand-500"
              />
            </div>
          )}

          <div className="max-h-64 overflow-y-auto scrollbar-thin py-1" role="listbox">
            {shown.length === 0 ? (
              <div className="px-3 py-3 text-xs text-stone-400 text-center">No matches</div>
            ) : shown.map((o, i) => {
              const isSelected  = o.value === value;
              const isHighlight = i === highlight;
              return (
                <div
                  key={o.value}
                  role="option"
                  aria-selected={isSelected}
                  onMouseEnter={() => setHighlight(i)}
                  onClick={e => { e.stopPropagation(); choose(o.value); }}
                  className={`px-3 py-1.5 text-xs cursor-pointer flex items-center gap-2 ${
                    isHighlight ? 'bg-brand-50' : ''
                  } ${isSelected ? 'font-semibold text-stone-900' : 'text-stone-700'} ${o.italic ? 'italic text-stone-400' : ''}`}
                >
                  <span className="flex-1 truncate">{o.label}</span>
                  {o.hint && <span className="text-[10px] text-stone-400 shrink-0">{o.hint}</span>}
                  {isSelected && <Check size={12} className="text-brand-600 shrink-0"/>}
                </div>
              );
            })}
          </div>
        </div>,
        document.body
      )}
    </>
  );
}

function FilterSelect({ value, onChange, options, label, labelMap, searchable = false }) {
  // Nothing to choose between — render nothing rather than a dead control.
  if (!options || options.length <= 1) return null;

  // Long option lists (the rep roster) get the type-to-filter panel instead.
  if (searchable) {
    const text = (o) => labelMap?.[o] ?? o;
    return (
      <SearchableSelect
        value={value}
        onChange={onChange}
        options={options.map(o => ({ value: o, label: text(o) }))}
        ariaLabel={label}
        searchPlaceholder={`Search ${label.toLowerCase()}…`}
        renderTrigger={({ open }) => (
          <div className={`text-xs font-medium pl-2.5 pr-7 py-2 border rounded-md bg-white relative whitespace-nowrap ${
            open ? 'border-brand-500' : 'border-stone-200 hover:border-stone-300'
          }`}>
            {label}: {text(value)}
            <ChevronDown size={12} className="absolute right-2 top-1/2 -translate-y-1/2 text-stone-400"/>
          </div>
        )}
      />
    );
  }

  return (
    <div className="relative">
      <select value={value} onChange={e => onChange(e.target.value)}
        className="appearance-none text-xs font-medium pl-2.5 pr-7 py-2 border border-stone-200 rounded-md bg-white hover:border-stone-300 focus:outline-none focus:border-brand-500 cursor-pointer">
        {options.map(o => <option key={o} value={o}>{label}: {labelMap?.[o] ?? o}</option>)}
      </select>
      <ChevronDown size={12} className="absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none text-stone-400" />
    </div>
  );
}

function StatusBadge({ status }) {
  const c = STATUS_COLORS[status] || STATUS_COLORS.New;
  return (
    <span className={`inline-flex items-center gap-1.5 px-2 py-1 rounded text-xs font-medium ${c.bg} ${c.text}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${c.dot}`}/>{status}
    </span>
  );
}

function InlineStatusSelect({ value, options, onChange, fullWidth, readOnly }) {
  const c = STATUS_COLORS[value] || STATUS_COLORS.New;

  if (readOnly) {
    return (
      <span className={`relative inline-block pl-5 pr-2 py-1 rounded text-xs font-medium ${c.bg} ${c.text} ${fullWidth ? 'w-full' : ''}`}>
        <span className={`absolute left-2 top-1/2 -translate-y-1/2 w-1.5 h-1.5 rounded-full ${c.dot}`}/>
        {value}
      </span>
    );
  }

  return (
    <div className={`relative group ${fullWidth ? 'block w-full' : 'inline-block'}`} onClick={e => e.stopPropagation()}>
      <select
        value={value}
        onChange={e => onChange(e.target.value)}
        className={`appearance-none cursor-pointer pl-5 pr-6 py-1 rounded text-xs font-medium border border-transparent hover:border-stone-300 focus:outline-none focus:ring-1 focus:ring-brand-500 transition-colors ${c.bg} ${c.text} ${fullWidth ? 'w-full' : ''}`}
        title="Click to change status"
      >
        {options.map(s => <option key={s} value={s}>{s}</option>)}
      </select>
      <span className={`absolute left-2 top-1/2 -translate-y-1/2 w-1.5 h-1.5 rounded-full pointer-events-none ${c.dot}`}/>
      <ChevronDown size={10} className="absolute right-1.5 top-1/2 -translate-y-1/2 pointer-events-none opacity-50 group-hover:opacity-100 transition-opacity"/>
    </div>
  );
}

function AgeIndicator({ staleness }) {
  if (!staleness) return null;
  const { hours, stale, approaching, tracked } = staleness;
  const ageText = formatAge(hours);

  if (stale) {
    return (
      <div className="text-[10px] font-bold mt-1 flex items-center gap-1 text-rose-600 font-mono">
        <AlertCircle size={9}/>
        <span>{ageText} · STALE</span>
      </div>
    );
  }
  if (approaching) {
    return (
      <div className="text-[10px] font-semibold mt-1 flex items-center gap-1 text-amber-600 font-mono">
        <Clock size={9}/>
        <span>{ageText}</span>
      </div>
    );
  }
  return (
    <div className="text-[10px] mt-1 text-stone-400 font-mono">{ageText}{!tracked ? '' : ''}</div>
  );
}

function InlineAssignSelect({ value, users, onChange, fullWidth, readOnly }) {
  const user = users.find(u => u.id === value);
  const isUnassigned = !user || user.isSystem;

  // Watch-only tables (My Created Leads for non-admins) show the name as plain
  // text. A disabled <select> would still look like a control you could use.
  if (readOnly) {
    return (
      <span className={`inline-block pl-2 pr-1 py-1 text-xs ${fullWidth ? 'w-full' : 'max-w-[140px] truncate'} ${isUnassigned ? 'text-stone-400 italic' : 'text-stone-700'}`}>
        {isUnassigned ? '— Unassigned —' : user.name}
      </span>
    );
  }
  // Hide LOA users from the picker so they can't receive new assignments.
  // But still show the current value if it happens to be a LOA user (data consistency).
  const visibleUsers = users.filter(u => u.isSystem || !u.onLeaveOfAbsence || u.id === value);
  const options = visibleUsers.map(u => ({
    value: u.id,
    label: u.isSystem ? '— Unassigned —' : u.name,
    hint: u.onLeaveOfAbsence ? 'on leave' : undefined,
    italic: u.isSystem
  }));

  return (
    <div className={fullWidth ? 'block w-full' : 'inline-block'} onClick={e => e.stopPropagation()}>
      <SearchableSelect
        value={value}
        onChange={onChange}
        options={options}
        ariaLabel="Assigned to"
        searchPlaceholder="Search reps…"
        renderTrigger={({ open }) => (
          <div
            title="Click to reassign"
            className={`group relative flex items-center pl-2 pr-6 py-1 rounded text-xs border transition-colors ${
              open ? 'border-stone-300 bg-white' : 'border-transparent hover:border-stone-300 hover:bg-white'
            } ${fullWidth ? 'w-full' : 'max-w-[140px]'} ${isUnassigned ? 'text-stone-400 italic' : 'text-stone-700'}`}
          >
            <span className="truncate">{isUnassigned ? '— Unassigned —' : user.name}</span>
            <ChevronDown size={10} className={`absolute right-1.5 top-1/2 -translate-y-1/2 transition-opacity ${open ? 'opacity-100' : 'opacity-40 group-hover:opacity-100'}`}/>
          </div>
        )}
      />
    </div>
  );
}

/* ===================== ADD LEAD ===================== */
// `preset` is the + New menu's Prospect / Want entry: the same form, starting
// in that status and owned by whoever adds it.
function AddLeadView({ config, onAdd, currentUser, preset = null }) {
  const defaultDept = (config.departments && config.departments[0]) || '';
  const [form, setForm] = useState({
    customerName: '', companyName: '', contactEmail: '', phone: '', comment: '',
    branch: '', zip: '', formTitle: preset ? `Manual ${preset}` : 'Manual Entry',
    department: defaultDept,
    leadSource: MANUAL_SOURCE, status: preset || NEW_STATUS,
    // A rep keying in their own lead gets it; an admin (front desk, manager)
    // starts Unassigned and picks the rep. Either way it can stay in New.
    assignedTo: currentUser && currentUser.id && (preset || currentUser.role !== 'admin') ? currentUser.id : 'u_1',
    temperature: '', prospectKeywords: '',
    dateSubmitted: toLocalDateTimeInputValue(),
    // Defaults to whoever is signed in, but stays editable — somebody often keys
    // in a lead that a colleague took over the phone.
    submittedBy: currentUser?.name || ''
  });
  const [errors, setErrors] = useState({});

  // Compute nearest-branch suggestion whenever ZIP changes
  const branchSuggestion = useMemo(
    () => nearestBranchForZip(form.zip, config.branches),
    [form.zip, config.branches]
  );

  const handleSubmit = () => {
    const errs = {};
    if (!form.customerName.trim()) errs.customerName = 'Required';
    if (!form.contactEmail.trim() && !form.phone.trim()) {
      errs.contactEmail = 'Email or phone required';
      errs.phone = 'Email or phone required';
    }
    // A lead only reaches Working / Pending Deals once a rep owns it.
    if (OWNED_STAGES.includes(stageOfStatus(form.status)) && isUnassigned(form)) {
      errs.status = 'Assign a rep to add this straight to Working or Pending Deals';
    }
    if (Object.keys(errs).length) { setErrors(errs); return; }
    const payload = {
      ...form,
      dateSubmitted: new Date(form.dateSubmitted).toISOString(),
      dateAssigned: form.assignedTo && form.assignedTo !== 'u_1' ? new Date().toISOString() : null,
      // Only meaningful for manual entry. Anything arriving from a form or an
      // import has no submitter, so don't leave a stale name on the record.
      submittedBy: form.leadSource === MANUAL_SOURCE ? (form.submittedBy || '').trim() : '',
      prospectKeywords: PROSPECT_GROUP_STATUSES.includes(form.status) ? (form.prospectKeywords || '').trim() : ''
    };
    onAdd(payload);
  };

  const update = (field, value) => {
    setForm(f => {
      const next = { ...f, [field]: value };
      // Special case: when ZIP changes and branch is empty, auto-fill from routing
      if (field === 'zip' && !f.branch) {
        const suggestion = nearestBranchForZip(value, config.branches);
        if (suggestion) next.branch = suggestion.branch;
      }
      return next;
    });
    if (errors[field]) setErrors(e => ({ ...e, [field]: undefined }));
    // Picking a rep clears the "assign a rep" complaint on Status.
    if (field === 'assignedTo' && errors.status) setErrors(e => ({ ...e, status: undefined }));
  };

  return (
    <div className="max-w-3xl lmt-easyread">
      <div className="lmt-easyread-card bg-white border border-stone-200 rounded-lg p-4 md:p-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="Customer Name" required error={errors.customerName}>
            <input type="text" value={form.customerName} onChange={e => update('customerName', e.target.value)}
              className="w-full px-3 py-2 border border-stone-200 rounded-md focus:outline-none focus:border-brand-500 text-sm"/>
          </Field>
          <Field label="Company Name">
            <input type="text" value={form.companyName} onChange={e => update('companyName', e.target.value)}
              placeholder="Optional"
              className="w-full px-3 py-2 border border-stone-200 rounded-md focus:outline-none focus:border-brand-500 text-sm"/>
          </Field>
          <Field label="Form Title">
            <input type="text" value={form.formTitle} onChange={e => update('formTitle', e.target.value)}
              className="w-full px-3 py-2 border border-stone-200 rounded-md focus:outline-none focus:border-brand-500 text-sm"/>
          </Field>
          <Field label="Contact Email" error={errors.contactEmail}>
            <input type="email" value={form.contactEmail} onChange={e => update('contactEmail', e.target.value)}
              className="w-full px-3 py-2 border border-stone-200 rounded-md focus:outline-none focus:border-brand-500 text-sm"/>
          </Field>
          <Field label="Phone" error={errors.phone}>
            <input type="tel" value={form.phone} onChange={e => update('phone', e.target.value)}
              className="w-full px-3 py-2 border border-stone-200 rounded-md focus:outline-none focus:border-brand-500 text-sm"/>
          </Field>
          <Field label="Branch">
            <select value={form.branch} onChange={e => update('branch', e.target.value)}
              className="w-full px-3 py-2 border border-stone-200 rounded-md focus:outline-none focus:border-brand-500 text-sm bg-white">
              <option value="">— Select —</option>
              {config.branches.map(b => <option key={b} value={b}>{b}</option>)}
            </select>
          </Field>
          <Field label="Department">
            <select value={form.department} onChange={e => update('department', e.target.value)}
              className="w-full px-3 py-2 border border-stone-200 rounded-md focus:outline-none focus:border-brand-500 text-sm bg-white">
              <option value="">— Select —</option>
              {(config.departments || []).map(d => <option key={d} value={d}>{d}</option>)}
            </select>
          </Field>
          <Field label="ZIP">
            <input type="text" value={form.zip} onChange={e => update('zip', e.target.value)}
              className="w-full px-3 py-2 border border-stone-200 rounded-md focus:outline-none focus:border-brand-500 text-sm font-mono"/>
            {branchSuggestion && (
              <div className="text-[11px] text-stone-500 mt-1 flex items-center gap-1">
                <MapPin size={11} className="text-stone-400"/>
                Nearest branch: <span className="font-semibold text-stone-700">{branchSuggestion.branch}</span>
                <span className="text-stone-400">(~{branchSuggestion.distanceMiles} mi)</span>
              </div>
            )}
          </Field>
          <Field label="Date Submitted">
            <input type="datetime-local" value={form.dateSubmitted} onChange={e => update('dateSubmitted', e.target.value)}
              className="w-full px-3 py-2 border border-stone-200 rounded-md focus:outline-none focus:border-brand-500 text-sm"/>
          </Field>
          <Field label="Lead Source">
            <select value={form.leadSource} onChange={e => update('leadSource', e.target.value)}
              className="w-full px-3 py-2 border border-stone-200 rounded-md focus:outline-none focus:border-brand-500 text-sm bg-white">
              {config.sources.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </Field>
          {form.leadSource === MANUAL_SOURCE && (
            <Field label="Submitter">
              <input type="text" value={form.submittedBy}
                onChange={e => update('submittedBy', e.target.value)}
                placeholder="Who is entering this lead"
                className="w-full px-3 py-2 border border-stone-200 rounded-md focus:outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500 text-sm"/>
              <div className="text-[11px] text-stone-400 mt-1">
                Recorded as &ldquo;{formatLeadSource({ leadSource: MANUAL_SOURCE, submittedBy: form.submittedBy })}&rdquo;
              </div>
            </Field>
          )}
          <Field label="Assigned To">
            <SearchableSelect
              value={form.assignedTo}
              onChange={(userId) => update('assignedTo', userId)}
              options={config.users
                .filter(u => u.isSystem || !u.onLeaveOfAbsence)
                .map(u => ({ value: u.id, label: u.name, italic: u.isSystem }))}
              ariaLabel="Assign this lead to"
              searchPlaceholder="Search reps…"
              renderTrigger={({ selected, open }) => (
                <div className={`w-full px-3 py-2 border rounded-md text-sm bg-white flex items-center justify-between gap-2 ${
                  open ? 'border-brand-500' : 'border-stone-200'
                }`}>
                  <span className="truncate">{selected?.label || 'Unassigned'}</span>
                  <ChevronDown size={13} className="text-stone-400 shrink-0"/>
                </div>
              )}
            />
          </Field>
          <Field label="Status" error={errors.status}>
            {/* New first and the default (Erin, Nov 30): most leads are walk-ins
                and call-ins that someone assigns and leaves in New; the rep
                processes it the first time they open it. Anything else but
                Completed (that needs a Sales Submittal) and Junk. */}
            <select value={form.status} onChange={e => update('status', e.target.value)} aria-label="Status"
              className="w-full px-3 py-2 border border-stone-200 rounded-md focus:outline-none focus:border-brand-500 text-sm bg-white">
              {[NEW_STATUS, ...config.statuses.filter(s => s !== NEW_STATUS && s !== WON_STATUS && s !== JUNK_STATUS)]
                .map(s => <option key={s} value={s}>{s === NEW_STATUS ? 'New — the rep sorts it when they open it' : s}</option>)}
            </select>
            {form.status === NEW_STATUS && (
              <div className="text-[11px] text-stone-500 mt-1">
                {isUnassigned(form)
                  ? 'Stays in New, unassigned, until someone picks a rep.'
                  : form.assignedTo === currentUser?.id
                    ? 'Stays in your New list. You’ll pick Hot / Warm / Cold, Prospect or Wanted the first time you open it.'
                    : `Stays in New for ${(config.users.find(u => u.id === form.assignedTo) || {}).name || 'that rep'}. They pick Hot / Warm / Cold, Prospect or Wanted the first time they open it.`}
              </div>
            )}
          </Field>
          <Field label="Temperature">
            <TemperaturePicker value={form.temperature} onChange={t => update('temperature', t)}/>
          </Field>
        </div>

        {PROSPECT_GROUP_STATUSES.includes(form.status) && (
          <div className="mt-4">
            <Field label="Interested in (tags)">
              <TagInput value={form.prospectKeywords} onChange={v => update('prospectKeywords', v)}/>
            </Field>
          </div>
        )}

        <div className="mt-4">
          <Field label="Customer Comment (from form)">
            <textarea value={form.comment} onChange={e => update('comment', e.target.value)} rows={4}
              className="w-full px-3 py-2 border border-stone-200 rounded-md focus:outline-none focus:border-brand-500 text-sm resize-none"/>
          </Field>
        </div>

        <div className="mt-6 flex items-center justify-end gap-2 pt-4 border-t border-stone-100">
          <button onClick={handleSubmit}
            className="lmt-easyread-save px-5 py-2.5 bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold rounded-md transition-colors flex items-center gap-2">
            <Plus size={15}/> Save Lead
          </button>
        </div>
      </div>
    </div>
  );
}

function Field({ label, children, required, error }) {
  return (
    <div>
      <label className="block text-[10px] uppercase tracking-widest text-stone-500 font-semibold mb-1.5">
        {label}{required && <span className="text-brand-500 ml-0.5">*</span>}
      </label>
      {children}
      {error && <div className="text-xs text-rose-600 mt-1">{error}</div>}
    </div>
  );
}

/* ===================== IMPORT ===================== */
function ImportView({ config, onImport, leads }) {
  const [csvData, setCsvData] = useState(null);
  const [headers, setHeaders] = useState([]);
  const [mapping, setMapping] = useState({});
  const [defaultSource, setDefaultSource] = useState('CSV Import');
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const fileRef = useRef(null);

  const fieldOptions = [
    { key: 'customerName',   label: 'Customer Name'  },
    { key: 'companyName',    label: 'Company Name'   },
    { key: 'contactEmail',   label: 'Contact Email'  },
    { key: 'phone',          label: 'Phone'          },
    { key: 'comment',        label: 'Comment'        },
    { key: 'branch',         label: 'Branch'         },
    { key: 'department',     label: 'Department'     },
    { key: 'zip',            label: 'Zip'            },
    { key: 'dateSubmitted',  label: 'Date Submitted' },
    { key: 'formTitle',      label: 'Form Title'     },
    { key: 'leadSource',     label: 'Lead Source'    },
    { key: 'status',         label: 'Status'         }
  ];

  const handleFile = (file) => {
    Papa.parse(file, {
      header: true, skipEmptyLines: true,
      complete: (results) => {
        setCsvData(results.data);
        const heads = results.meta.fields || [];
        setHeaders(heads);
        const auto = {};
        heads.forEach(h => {
          const low = h.toLowerCase().replace(/[^a-z0-9]/g, '');
          const match = fieldOptions.find(f => f.label.toLowerCase().replace(/[^a-z0-9]/g,'') === low);
          if (match) auto[match.key] = h;
        });
        setMapping(auto);
      }
    });
  };

  const handleDrop = (e) => {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (file && file.name.endsWith('.csv')) handleFile(file);
  };

  // Map a CSV row to a lead-shaped object
  const mapRow = (row) => {
    const obj = {};
    fieldOptions.forEach(f => {
      if (mapping[f.key]) obj[f.key] = row[mapping[f.key]] || '';
    });
    if (!obj.leadSource) obj.leadSource = defaultSource;
    return obj;
  };

  // Pre-compute which rows are duplicates (for preview + import decision)
  const rowAnalysis = useMemo(() => {
    if (!csvData) return [];
    return csvData.map(row => {
      const mapped = mapRow(row);
      const valid = !!(mapped.customerName || mapped.companyName || mapped.contactEmail || mapped.phone);
      const dups = valid ? findDuplicates(mapped, leads, config.duplicateDetection) : [];
      return { row, mapped, valid, duplicates: dups };
    });
  }, [csvData, mapping, defaultSource, leads, config.duplicateDetection]);

  const duplicateCount = rowAnalysis.filter(r => r.duplicates.length > 0).length;
  const importableCount = rowAnalysis.filter(r => r.valid && (!skipDuplicates || r.duplicates.length === 0)).length;

  const doImport = () => {
    const rows = rowAnalysis
      .filter(r => r.valid && (!skipDuplicates || r.duplicates.length === 0))
      .map(r => r.mapped);
    onImport(rows);
    reset();
  };

  const reset = () => {
    setCsvData(null); setHeaders([]); setMapping({});
    if (fileRef.current) fileRef.current.value = '';
  };

  // Download a starter CSV with all expected columns so reps don't have to guess.
  // Includes one sample row demonstrating expected formatting.
  const downloadTemplate = () => {
    const headers = fieldOptions.map(f => f.label);
    const sampleRow = {
      'Customer Name': 'Jane Smith',
      'Company Name': 'Acme Warehousing',
      'Contact Email': 'jane@example.com',
      'Phone': '317-555-0123',
      'Comment': 'Interested in a skid steer for landscaping work',
      'Branch': (config.branches && config.branches[0]) || 'Indy',
      'Department': (config.departments && config.departments[0]) || 'Sales',
      'Zip': '77584',
      'Date Submitted': new Date().toISOString().slice(0, 10),
      'Form Title': 'Equipment Inquiry',
      'Lead Source': 'Manual Entry',
      'Status': (config.statuses && config.statuses[0]) || 'New'
    };
    const csv = Papa.unparse([sampleRow], { columns: headers });
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'ind-lmt-import-template.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-4xl">
      {!csvData ? (
        <div onDragOver={e => e.preventDefault()} onDrop={handleDrop}
          className="bg-white border-2 border-dashed border-stone-300 rounded-lg p-12 text-center hover:border-brand-400 transition-colors">
          <Upload size={36} className="mx-auto text-stone-400 mb-3"/>
          <div className="font-semibold text-stone-900 mb-1">Upload CSV File</div>
          <div className="text-sm text-stone-500 mb-4">Drag a file here or click to browse</div>
          <input ref={fileRef} type="file" accept=".csv" onChange={e => e.target.files[0] && handleFile(e.target.files[0])} className="hidden" />
          <div className="flex items-center justify-center gap-2 flex-wrap">
            <button onClick={() => fileRef.current?.click()}
              className="px-4 py-2 bg-stone-900 hover:bg-stone-800 text-white text-sm font-medium rounded-md">
              Choose File
            </button>
            <button onClick={downloadTemplate}
              className="px-4 py-2 border border-stone-300 hover:bg-stone-50 text-stone-700 text-sm font-medium rounded-md flex items-center gap-1.5"
              title="Download a sample CSV with all expected columns">
              <Download size={14}/> Download Template
            </button>
          </div>
          <div className="mt-6 text-xs text-stone-500">
            CSV should include columns like Customer Name, Email, Phone, etc. You'll map them in the next step.
            <br/>Not sure how to format your file? Download the template above for a working example.
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="bg-white border border-stone-200 rounded-lg p-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <div className="font-semibold text-stone-900">Map Columns</div>
                <div className="text-xs text-stone-500 mt-0.5">{csvData.length} rows detected · Match your CSV columns to lead fields</div>
              </div>
              <button onClick={reset} className="text-xs text-stone-500 hover:text-stone-900 flex items-center gap-1">
                <X size={12}/> Cancel
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {fieldOptions.map(f => (
                <div key={f.key} className="flex items-center gap-2">
                  <div className="text-xs font-medium text-stone-700 w-32 shrink-0">{f.label}</div>
                  <select value={mapping[f.key] || ''} onChange={e => setMapping(m => ({ ...m, [f.key]: e.target.value }))}
                    className="flex-1 px-2.5 py-1.5 border border-stone-200 rounded text-xs bg-white">
                    <option value="">— Don't import —</option>
                    {headers.map(h => <option key={h} value={h}>{h}</option>)}
                  </select>
                </div>
              ))}
            </div>

            <div className="mt-5 pt-4 border-t border-stone-100">
              <Field label="Default Lead Source (used if not mapped)">
                <select value={defaultSource} onChange={e => setDefaultSource(e.target.value)}
                  className="w-full px-3 py-2 border border-stone-200 rounded-md text-sm bg-white">
                  {config.sources.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </Field>
            </div>
          </div>

          <div className="bg-white border border-stone-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-stone-200 flex items-center justify-between gap-3 flex-wrap">
              <div>
                <div className="text-xs font-semibold uppercase tracking-widest text-stone-500">Preview</div>
                <div className="text-[11px] text-stone-500 mt-0.5">
                  Showing first 5 of {csvData.length} rows · {importableCount} will be imported
                  {duplicateCount > 0 && <> · <span className="text-amber-700 font-semibold">{duplicateCount} duplicate{duplicateCount === 1 ? '' : 's'} detected</span></>}
                </div>
              </div>
              <div className="flex items-center gap-3">
                {duplicateCount > 0 && (
                  <label className="flex items-center gap-1.5 text-xs cursor-pointer">
                    <input type="checkbox" checked={skipDuplicates} onChange={e => setSkipDuplicates(e.target.checked)}
                      className="accent-brand-500"/>
                    <span className="font-semibold text-stone-700">Skip duplicates</span>
                  </label>
                )}
                <button onClick={doImport} disabled={importableCount === 0}
                  className="px-4 py-2 bg-brand-600 hover:bg-brand-700 disabled:bg-stone-300 text-white text-xs font-semibold uppercase tracking-wider rounded-md flex items-center gap-1.5">
                  <Upload size={12}/> Import {importableCount} lead{importableCount === 1 ? '' : 's'}
                </button>
              </div>
            </div>

            {duplicateCount > 0 && (
              <div className="px-4 py-2.5 bg-amber-50 border-b border-amber-200 flex items-start gap-2">
                <AlertTriangle size={13} className="text-amber-600 mt-0.5 shrink-0"/>
                <div className="text-[11px] text-amber-900 leading-relaxed">
                  <strong>{duplicateCount}</strong> row{duplicateCount === 1 ? ' matches' : 's match'} existing leads created within the last {config.duplicateDetection?.withinDays || 90} days (by email or phone).
                  {skipDuplicates ? ' They will be skipped.' : ' They will be imported as new records.'}
                </div>
              </div>
            )}

            <div className="overflow-x-auto scrollbar-thin">
              <table className="w-full text-xs">
                <thead className="bg-stone-50 text-[10px] uppercase tracking-widest text-stone-500">
                  <tr>
                    <th className="px-3 py-2 w-8"/>
                    {fieldOptions.filter(f => mapping[f.key]).map(f => (
                      <th key={f.key} className="px-3 py-2 text-left font-semibold">{f.label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rowAnalysis.slice(0, 5).map((analysis, i) => {
                    const isDup = analysis.duplicates.length > 0;
                    return (
                      <tr key={i} className={`border-b border-stone-100 ${isDup ? 'bg-amber-50/50' : ''}`}>
                        <td className="px-3 py-2 text-center">
                          {isDup
                            ? <span title={`Matches ${analysis.duplicates.length} existing lead(s)`}
                                className="inline-block text-[9px] font-bold uppercase tracking-wider bg-amber-200 text-amber-800 px-1.5 py-0.5 rounded">
                                Dup
                              </span>
                            : null}
                        </td>
                        {fieldOptions.filter(f => mapping[f.key]).map(f => (
                          <td key={f.key} className="px-3 py-2 text-stone-700 truncate max-w-[200px]">{analysis.row[mapping[f.key]] || '—'}</td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ===================== USERS VIEW ===================== */
/* ===================== TELEMATICS — BOARD & CASES ===================== */
// Carter's board (CLAUDE.md → "Telematics"). A case is one machine's critical
// fault. Tabs derive from status (CASE_TABS). Winning a case saves the win and
// emails that destination (sendTelematicsHandoff); the people it goes to come
// from Telematics Settings, never typed in by Carter.
const CASE_STATUS_TONE = {
  new:       'bg-blue-50 text-blue-700 border-blue-200',
  working:   'bg-violet-50 text-violet-700 border-violet-200',
  sent:      'bg-orange-50 text-orange-800 border-orange-200',
  completed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  lost:      'bg-stone-100 text-stone-600 border-stone-200',
  closed:    'bg-stone-100 text-stone-600 border-stone-200'
};
const WIN_TIER_ICON = { field: Truck, shop: Wrench, parts: Package };
const TELEMATICS_ACCENT = { soft: 'bg-orange-50', text: 'text-orange-700' };

// "Work order due Nov 14 9:00 AM" / "Bumped 2× · next …" / "Escalated".
const FOLLOW_UP_TONE = { stone: 'text-stone-500', amber: 'text-amber-800', rose: 'text-rose-700' };
function FollowUpChip({ c, settings, wipReceivedAt }) {
  const l = followUpLabel(c, settings, { wipReceivedAt });
  if (!l) return null;
  return <div className={`text-[11px] font-semibold mt-0.5 ${FOLLOW_UP_TONE[l.tone] || FOLLOW_UP_TONE.stone}`}>{l.text}</div>;
}

function CaseStatusBadge({ status }) {
  return (
    <span className={`inline-block text-[10px] uppercase tracking-widest font-bold px-1.5 py-0.5 rounded border whitespace-nowrap ${CASE_STATUS_TONE[status || 'new'] || CASE_STATUS_TONE.new}`}>
      {caseStatusLabel(status || 'new')}
    </span>
  );
}

// The code as the Code List classifies it — Critical / Non-critical / Ignore,
// and whether anyone has reviewed it yet.
// `repeat` = case.repeatCritical: a non-critical code that kept repeating
// shows as Critical with a "Repeat" tag (Nov 20).
function CaseCodeChip({ code, codesById, repeat = null }) {
  if (!code) return <span className="text-stone-400">—</span>;
  const k = classifyCode(code, codesById);
  const level = repeat ? 'critical' : k.level;
  const tone = (LEVEL_STYLE[level] || LEVEL_STYLE.critical).text;
  return (
    <span className="whitespace-nowrap">
      <span className="font-mono text-xs font-semibold text-stone-900">{k.code}</span>
      <span className={`ml-1.5 text-[10px] uppercase tracking-widest font-bold ${tone}`}>{codeLevelLabel(level)}</span>
      {repeat && (
        <span className="ml-1.5 text-[10px] uppercase tracking-wider font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded px-1"
          title={`Sent ${repeat.seen} times in ${repeat.days} days — ${codeLevelLabel(repeat.level)} on the Code List`}>Repeat ×{repeat.seen}</span>
      )}
      {!repeat && !k.reviewed && <span className="ml-1 text-[10px] text-amber-700" title="Not reviewed on the Code List yet">•</span>}
    </span>
  );
}

// "1500 HR SERVICE" on Service Due rows and the case page.
function ServiceChip({ c }) {
  return <span className="whitespace-nowrap text-xs font-bold text-amber-800 uppercase tracking-wider">{serviceLabel(c)}</span>;
}

const fmtWhen = (iso) => iso ? fmtDateTime(iso) : '—';
const daysAgo = (iso) => {
  if (!iso) return '';
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 864e5);
  return d <= 0 ? 'today' : d === 1 ? '1 day ago' : `${d} days ago`;
};

// "Field Service" when the tier and destination say the same thing, else
// "Shop (in-house) → Anderson Service".
function wonToLabel(tierId, destinationName) {
  const t = winTier(tierId);
  const label = t ? t.label : 'Won';
  return destinationName && destinationName !== label ? `${label} → ${destinationName}` : label;
}

// What the row says about where the case stands.
function caseOutcomeLine(c) {
  const o = c.outcome || {};
  if (o.result === 'won') {
    const email = o.email && o.email.status === 'failed' ? ' · email not sent' : '';
    return `${wonToLabel(o.tier, o.destinationName)} · ${daysAgo(o.sentAt)}${email}`;
  }
  if (o.result === 'lost') return `Lost · ${o.reason || ''}`;
  if (c.closure) return `Closed · ${c.closure.reason || ''}`;
  return '';
}

// Service Due rows: one amber bar (no Code List levels for these).
const SERVICE_ROW_STYLE = { bar: 'border-l-amber-500', row: 'bg-white' };

// One board per kind (Nov 19): kind 'fault' = Fault Codes, 'service' = Service Due.
// Export (Nov 20, Erin): this view (tab + filters + search, every page) or
// the whole board (Excel: an "All" sheet plus one per tab), as Excel or CSV.
function downloadTable(t, file, format, sheetName = 'Sheet1') {
  if (format === 'csv') {
    const csv = Papa.unparse({ fields: t.headers, data: t.rows });
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url; a.download = file;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    URL.revokeObjectURL(url);
    return;
  }
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([t.headers, ...t.rows]);
  ws['!cols'] = t.headers.map(h => ({ wch: Math.min(40, Math.max(12, h.length + 2)) }));
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  XLSX.writeFile(wb, file);
}
// Every saved service contact (client, Dec 11).
function downloadServiceContacts({ contactList, cases, users, format }) {
  const names = Object.fromEntries((users || []).map(u => [u.id, u.name || u.email || '']));
  const t = serviceContactExportTable(contactList, cases, (id) => names[id] || '');
  downloadTable(t, `ind-service-contacts-${new Date().toISOString().slice(0, 10)}.${format === 'csv' ? 'csv' : 'xlsx'}`, format, 'Service contacts');
}

function downloadCaseExport({ kind, scope, format, cases, codesById, users, contacts = {} }) {
  const names = Object.fromEntries((users || []).map(u => [u.id, u.name || u.email || '']));
  const opts = {
    contacts,
    codesById,
    userName: (id) => names[id] || '',
    caseUrl: (id) => { try { const u = new URL(window.location.origin); u.searchParams.set('case', id); return u.toString(); } catch { return ''; } }
  };
  const file = exportFileName(kind, scope.label, format);
  if (format === 'csv') {
    const t = caseExportTable(cases, kind, opts);
    const csv = Papa.unparse({ fields: t.headers, data: t.rows });
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = file;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    URL.revokeObjectURL(url);
    return;
  }
  const wb = XLSX.utils.book_new();
  const sheets = scope.all ? caseExportSheets(cases, kind, opts) : [{ name: scope.label.slice(0, 31) || 'Cases', ...caseExportTable(cases, kind, opts) }];
  for (const sh of sheets) {
    const ws = XLSX.utils.aoa_to_sheet([sh.headers, ...sh.rows]);
    ws['!cols'] = sh.headers.map(h => ({ wch: Math.min(40, Math.max(10, h.length + 2)) }));
    XLSX.utils.book_append_sheet(wb, ws, sh.name.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31));
  }
  XLSX.writeFile(wb, file);
}

/* ===================== CUSTOMER MAP (client, Dec 17) =====================
   Every customer this person can see in Lead Management, on a map. Leads are
   placed by ZIP (zipGeo, filled by the geocodeZips function the first time a
   ZIP is seen) — one marker per ZIP, sized by count, coloured by stage or
   temperature. Click a marker for its customers; click a name to open the
   lead. People with Customer Asset Management access can also show machines
   (from the Bobcat emails' coordinates). Leaflet + OpenStreetMap tiles,
   loaded only when the map is opened. Logic: src/lib/customerMap.js. */
const escHtml = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
function CustomerMapView({ leads = [], zipGeo, config, isAdmin, hidden = false, stepOf, tempOf, onOpenLead, machines = null, onOpenCase }) {
  const el = useRef(null);
  const mapRef = useRef(null);
  const layerRef = useRef(null);
  const machineLayerRef = useRef(null);
  const markersRef = useRef({});
  const LRef = useRef(null);
  const listRef = useRef(null);
  const fitted = useRef(false);
  const cb = useRef({});
  const [ready, setReady] = useState(false);
  const [loadErr, setLoadErr] = useState('');
  const [f, setF] = useState({ steps: [], branches: [], reps: [], temps: [], q: '' });
  const [colorBy, setColorBy] = useState('step');
  const [showMachines, setShowMachines] = useState(false);
  const [selectedZip, setSelectedZip] = useState('');
  // Hovering a customer (or a ZIP header) in the list lights up its dot (Erin, Dec 17).
  const [hoveredZip, setHoveredZip] = useState('');
  const hoverPrev = useRef('');
  const [limit, setLimit] = useState(60);
  const [locating, setLocating] = useState({ state: 'idle', note: '' });
  cb.current = { onOpenCase, select: (z) => setSelectedZip(z) };
  const userName = useMemo(() => Object.fromEntries((config.users || []).map(u => [u.id, u.name])), [config.users]);
  const geo = zipGeo || {};
  const result = useMemo(() => mapPoints(leads, geo, f, { stepOf, tempOf, colorBy }), [leads, zipGeo, f, colorBy]);   // eslint-disable-line react-hooks/exhaustive-deps
  const missing = useMemo(() => (zipGeo ? missingZips(leads, zipGeo) : []), [leads, zipGeo]);
  const noZipLeads = useMemo(() => leads.filter(l => !/^\d{5}/.test(String(l.zip || '').replace(/\D/g, ''))), [leads]);
  const stepColor = (l) => (MAP_STEPS.find(s => s.id === stepOf(l)) || MAP_STEPS[0]).color;
  useEffect(() => { setLimit(60); }, [f, selectedZip]);
  useEffect(() => { if (selectedZip && !result.points.some(p => p.zip === selectedZip)) setSelectedZip(''); }, [result, selectedZip]);

  // Load Leaflet and make the map once.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const mod = await import('leaflet');
        await import('leaflet/dist/leaflet.css');
        if (cancelled || !el.current || mapRef.current) return;
        const L = mod.default || mod;
        LRef.current = L;
        const map = L.map(el.current, { scrollWheelZoom: true, zoomControl: true }).setView([39.77, -86.16], 8);
        // OpenStreetMap's standard tiles — free with attribution, no key. (CARTO's
        // free basemaps now need an API key and showed "API KEY REQUIRED", Dec 17.)
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 19,
          attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        }).addTo(map);
        layerRef.current = L.layerGroup().addTo(map);
        machineLayerRef.current = L.layerGroup();
        map.on('popupopen', (e) => {
          const node = e.popup.getElement();
          if (node) node.querySelectorAll('[data-case]').forEach(b => b.addEventListener('click', () => cb.current.onOpenCase && cb.current.onOpenCase(b.getAttribute('data-case'))));
        });
        mapRef.current = map;
        setReady(true);
      } catch (e) {
        console.error('[customer-map] could not load the map', e);
        setLoadErr('The map couldn’t load. Check your connection and reload.');
      }
    })();
    return () => { cancelled = true; if (mapRef.current) { mapRef.current.remove(); mapRef.current = null; } };
  }, []);

  useEffect(() => { if (!hidden && mapRef.current) setTimeout(() => mapRef.current && mapRef.current.invalidateSize(), 50); }, [hidden]);

  // Lead markers: one per ZIP. Clicking one shows that ZIP's customers in the list.
  useEffect(() => {
    const L = LRef.current, layer = layerRef.current, map = mapRef.current;
    if (!ready || !L || !layer || !map) return;
    layer.clearLayers();
    markersRef.current = {};
    for (const p of result.points) {
      const n = p.leads.length;
      const on = p.zip === selectedZip;
      const base = { radius: markerRadius(n) + (on ? 3 : 0), color: on ? '#1c1917' : '#ffffff', weight: on ? 3 : 2 };
      const m = L.circleMarker([p.lat, p.lng], { ...base, fillColor: p.color, fillOpacity: 0.9 })
        .bindTooltip(`${p.place || p.zip} · ${n} customer${n === 1 ? '' : 's'}`)
        .on('click', () => cb.current.select(p.zip))
        .addTo(layer);
      markersRef.current[p.zip] = { m, base };
    }
    hoverPrev.current = '';
    lightUp(hoveredZip);
    if (!fitted.current && result.points.length) {
      fitted.current = true;
      map.fitBounds(L.latLngBounds(result.points.map(p => [p.lat, p.lng])).pad(0.15), { maxZoom: 11 });
    }
  }, [ready, result, selectedZip]);   // eslint-disable-line react-hooks/exhaustive-deps

  // Highlight one ZIP's dot: bigger, dark ring, on top, label showing. The
  // dot a moment ago goes back to how it was drawn.
  function lightUp(zip) {
    const prev = hoverPrev.current && markersRef.current[hoverPrev.current];
    if (prev) { prev.m.setStyle({ color: prev.base.color, weight: prev.base.weight }); prev.m.setRadius(prev.base.radius); prev.m.closeTooltip(); }
    const cur = zip && markersRef.current[zip];
    if (cur) { cur.m.setStyle({ color: '#1c1917', weight: 4 }); cur.m.setRadius(cur.base.radius + 5); cur.m.bringToFront(); cur.m.openTooltip(); }
    hoverPrev.current = cur ? zip : '';
  }
  useEffect(() => { if (ready) lightUp(hoveredZip); }, [hoveredZip, ready]);   // eslint-disable-line react-hooks/exhaustive-deps

  // Pan to a ZIP picked in the list, and bring the list to the top.
  useEffect(() => {
    const p = result.points.find(x => x.zip === selectedZip);
    if (p && mapRef.current) mapRef.current.panTo([p.lat, p.lng]);
    if (listRef.current) listRef.current.scrollTop = 0;
  }, [selectedZip]);   // eslint-disable-line react-hooks/exhaustive-deps

  // Machines layer (Customer Asset Management).
  useEffect(() => {
    const L = LRef.current, layer = machineLayerRef.current, map = mapRef.current;
    if (!ready || !L || !layer || !map) return;
    layer.clearLayers();
    if (showMachines && machines) {
      for (const m of machines) {
        L.circleMarker([m.lat, m.lng], { radius: 5, color: '#1c1917', weight: 2, fillColor: '#fde047', fillOpacity: 1 })
          .bindTooltip(`${m.customer || 'Machine'} · ${m.model} ${m.serial}`)
          .bindPopup(`<div style="font-size:13px"><b>${escHtml(m.customer || 'Customer')}</b><div style="font-size:12px;color:#57534e">${escHtml(m.model)} · ${escHtml(m.serial)}</div>
            <button type="button" data-case="${escHtml(m.caseId)}" style="margin-top:6px;background:none;border:0;padding:0;color:#b42200;font-weight:600;cursor:pointer">Open its latest case</button></div>`)
          .addTo(layer);
      }
      layer.addTo(map);
    } else if (map.hasLayer(layer)) map.removeLayer(layer);
  }, [ready, showMachines, machines]);

  // Place ZIPs the map hasn't seen yet (60 at a time, once per visit).
  const asked = useRef(new Set());
  useEffect(() => {
    if (!zipGeo || locating.state === 'busy' || locating.state === 'stopped') return;
    const todo = missing.filter(z => !asked.current.has(z)).slice(0, 60);
    if (!todo.length) return;
    todo.forEach(z => asked.current.add(z));
    setLocating({ state: 'busy', note: `Placing ${missing.length} new ZIP${missing.length === 1 ? '' : 's'} on the map…` });
    geocodeZipsViaFunction(todo).then(r => {
      if (r && r.reason === 'no-key') setLocating({ state: 'stopped', note: 'New ZIPs can’t be placed: the Google Maps key isn’t set up (GOOGLE_MAPS_KEY).' });
      else if (r && r.reason === 'key-denied') setLocating({ state: 'stopped', note: 'New ZIPs can’t be placed: Google refused the Maps key — the Geocoding API must be enabled for it.' });
      else if (r && r.ok === false) setLocating({ state: 'stopped', note: 'Some ZIPs couldn’t be placed right now. Reload to try again.' });
      else setLocating({ state: 'idle', note: '' });
    });
  }, [zipGeo, missing]);   // eslint-disable-line react-hooks/exhaustive-deps

  const reps = (config.users || []).filter(u => !u.isSystem).sort((a, b) => String(a.name).localeCompare(String(b.name)));
  const legend = colorBy === 'temp' ? MAP_TEMPS.map(x => ({ id: x.label || x.id, color: x.color })) : MAP_STEPS;
  const filtered = f.steps.length || f.branches.length || f.reps.length || f.temps.length || f.q;
  const sel = 'w-full px-2.5 py-1.5 border border-stone-200 rounded-md text-sm bg-white';
  // The list: the picked ZIP, else every ZIP (biggest first), customers A–Z.
  const groups = (selectedZip ? result.points.filter(p => p.zip === selectedZip) : result.points);
  let budget = limit;
  const shownGroups = [];
  for (const g of groups) {
    if (budget <= 0) break;
    const ls = g.leads.slice().sort((a, b) => String(a.customerName || a.companyName || '').localeCompare(String(b.customerName || b.companyName || '')));
    shownGroups.push({ ...g, leads: ls.slice(0, budget), more: Math.max(0, ls.length - budget) });
    budget -= ls.length;
  }
  const remaining = groups.reduce((n, g) => n + g.leads.length, 0) - Math.min(limit, groups.reduce((n, g) => n + g.leads.length, 0));
  const dirUrl = (l, g) => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent([l.companyName, g.place || g.zip].filter(Boolean).join(', '))}`;
  const tel = (p) => `tel:${String(p).replace(/[^\d+]/g, '')}`;

  return (
    <div className="space-y-3">
      <section className="bg-white border border-stone-200 rounded-xl overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-stone-200">
          <h2 className="font-bold text-stone-900">Customer map</h2>
          <div className="flex flex-wrap items-center gap-2">
            {machines && (
              <label className="flex items-center gap-1.5 text-xs font-semibold text-stone-700">
                <input type="checkbox" checked={showMachines} onChange={e => setShowMachines(e.target.checked)} className="accent-brand-500"/>
                Machines ({machines.length})
              </label>
            )}
            <div className="flex rounded-full border border-stone-200 overflow-hidden text-xs font-semibold" role="group" aria-label="Colour by">
              {[['step', 'Stage'], ['temp', 'Temperature']].map(([id, l]) => (
                <button key={id} type="button" aria-pressed={colorBy === id} onClick={() => setColorBy(id)}
                  className={`px-2.5 py-1 ${colorBy === id ? 'bg-stone-900 text-white' : 'bg-white text-stone-600 hover:bg-stone-50'}`}>{l}</button>
              ))}
            </div>
            <span className="text-xs font-semibold text-stone-700 border border-stone-200 rounded-full px-2.5 py-1 bg-stone-50">
              {result.shown.toLocaleString()} customer{result.shown === 1 ? '' : 's'} · {result.points.length} ZIP{result.points.length === 1 ? '' : 's'}
            </span>
          </div>
        </div>

        <div className="grid md:grid-cols-[minmax(300px,380px)_1fr]">
          {/* Map first on a phone, list on the left on a computer. */}
          <div className="relative order-1 md:order-2 border-b md:border-b-0 md:border-l border-stone-200">
            <div ref={el} className="h-[48vh] md:h-[70vh] min-h-[320px] w-full bg-stone-100 z-0" role="region" aria-label="Customer map"/>
            {!ready && !loadErr && <div className="absolute inset-0 flex items-center justify-center text-sm text-stone-500">Loading the map…</div>}
            {loadErr && <div className="absolute inset-0 flex items-center justify-center text-sm text-rose-700 px-6 text-center">{loadErr}</div>}
            <div className="hidden md:block absolute bottom-3 left-3 z-[400] bg-white/95 border border-stone-200 rounded-md px-2.5 py-2 text-[11px] text-stone-700 space-y-1 shadow-sm">
              {legend.map(x => <div key={x.id} className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full" style={{ background: x.color }}/>{x.id}</div>)}
              {showMachines && machines && <div className="flex items-center gap-1.5 pt-1 border-t border-stone-100"><span className="w-2.5 h-2.5 rounded-full border-2 border-stone-900 bg-yellow-300"/>Machine</div>}
            </div>
          </div>

          <div className="order-2 md:order-1 flex flex-col md:h-[70vh] min-h-0">
            <div className="p-3 space-y-2 border-b border-stone-200">
              <div className="relative">
                <MapPin size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-stone-400"/>
                <input value={f.q} onChange={e => setF(x => ({ ...x, q: e.target.value }))} placeholder="Search customer, company, ZIP…" aria-label="Search the map"
                  className="w-full pl-8 pr-3 py-2 border border-stone-200 rounded-md text-sm"/>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <select value={f.steps[0] || ''} onChange={e => setF(x => ({ ...x, steps: e.target.value ? [e.target.value] : [] }))} aria-label="Stage" className={sel}>
                  <option value="">All stages</option>
                  {MAP_STEPS.map(s => <option key={s.id} value={s.id}>{s.id}</option>)}
                </select>
                <select value={f.temps.length ? f.temps[0] || 'none' : ''} onChange={e => setF(x => ({ ...x, temps: e.target.value === '' ? [] : [e.target.value === 'none' ? '' : e.target.value] }))} aria-label="Temperature" className={sel}>
                  <option value="">Any temperature</option><option>Hot</option><option>Warm</option><option>Cold</option><option value="none">Not set</option>
                </select>
                {(config.branches || []).length > 1 && (
                  <select value={f.branches[0] || ''} onChange={e => setF(x => ({ ...x, branches: e.target.value ? [e.target.value] : [] }))} aria-label="Branch" className={sel}>
                    <option value="">All branches</option>
                    {config.branches.map(b => <option key={b} value={b}>{b}</option>)}
                  </select>
                )}
                {isAdmin && (
                  <select value={f.reps[0] || ''} onChange={e => setF(x => ({ ...x, reps: e.target.value ? [e.target.value] : [] }))} aria-label="Rep" className={sel}>
                    <option value="">All reps</option>
                    <option value="u_1">Unassigned</option>
                    {reps.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
                  </select>
                )}
              </div>
              <div className="flex items-center justify-between gap-2 text-[11px] text-stone-500">
                <span>
                  {result.noZip > 0 && <span className="text-amber-800">{result.noZip} with no ZIP · </span>}
                  {result.unplaced > 0 && <span>{result.unplaced} not placed yet · </span>}
                  {locating.note && <span className={locating.state === 'stopped' ? 'text-rose-700' : ''}>{locating.note}</span>}
                </span>
                {filtered && <button type="button" onClick={() => setF({ steps: [], branches: [], reps: [], temps: [], q: '' })} className="font-semibold text-stone-600 hover:text-stone-900 shrink-0">Clear filters</button>}
              </div>
            </div>

            {selectedZip && (
              <div className="flex items-center justify-between px-4 py-2 bg-brand-50 border-b border-brand-100 text-xs">
                <span className="font-semibold text-brand-800">Showing {selectedZip} only</span>
                <button type="button" onClick={() => setSelectedZip('')} className="font-semibold text-brand-700 hover:underline">Show all</button>
              </div>
            )}

            <div ref={listRef} className="flex-1 overflow-y-auto max-h-[60vh] md:max-h-none" aria-label="Customers">
              {shownGroups.length === 0 && (
                <div className="px-4 py-10 text-center text-sm text-stone-500">{filtered ? 'No customers match.' : 'No customers on the map yet.'}</div>
              )}
              {shownGroups.map(g => (
                <div key={g.zip} onMouseEnter={() => setHoveredZip(g.zip)} onMouseLeave={() => setHoveredZip(z => (z === g.zip ? '' : z))}>
                  <button type="button" onClick={() => setSelectedZip(g.zip === selectedZip ? '' : g.zip)}
                    className="w-full text-left px-4 py-2.5 bg-stone-50 border-y border-stone-200 hover:bg-stone-100 sticky top-0 z-[1]">
                    <div className="font-bold text-sm text-stone-900">{g.place || g.zip}</div>
                    <div className="text-[11px] text-stone-500">{g.zip} · {g.leads.length + g.more} customer{g.leads.length + g.more === 1 ? '' : 's'}</div>
                  </button>
                  {g.leads.map(l => (
                    <div key={l.id} className={`px-4 py-3 border-b border-stone-100 transition-colors ${hoveredZip === g.zip ? 'bg-amber-50/60' : ''}`}>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-[11px] font-bold uppercase tracking-wide" style={{ color: stepColor(l) }}>
                            {stepOf(l)}{tempOf(l) ? ` · ${tempOf(l)}` : ''}
                          </div>
                          <div className="font-semibold text-stone-900 truncate">{l.customerName || l.companyName || 'No name'}</div>
                          {l.companyName && l.customerName && <div className="text-xs text-stone-600 truncate">{l.companyName}</div>}
                        </div>
                        <span className="text-[11px] text-stone-500 border border-stone-200 rounded px-1.5 py-0.5 shrink-0 bg-white">
                          {l.assignedTo && l.assignedTo !== 'u_1' ? (userName[l.assignedTo] || 'Rep') : 'Unassigned'}
                        </span>
                      </div>
                      <div className="mt-1.5 space-y-0.5 text-xs">
                        {l.phone && <a href={tel(l.phone)} className="flex items-center gap-1.5 text-brand-700 hover:underline"><Phone size={12} className="text-stone-400"/>{l.phone}</a>}
                        {l.contactEmail && <a href={`mailto:${l.contactEmail}`} className="flex items-center gap-1.5 text-brand-700 hover:underline truncate"><Mail size={12} className="text-stone-400"/>{l.contactEmail}</a>}
                        <div className="flex items-center gap-1.5 text-stone-600"><MapPin size={12} className="text-stone-400"/>{[g.place, l.branch].filter(Boolean).join(' · ') || g.zip}</div>
                      </div>
                      <div className="mt-2 flex gap-2">
                        <button type="button" onClick={() => onOpenLead(l)}
                          className="px-3 py-1.5 rounded-md text-xs font-semibold bg-brand-50 text-brand-700 border border-brand-200 hover:bg-brand-100">Open lead</button>
                        {l.phone && <a href={tel(l.phone)} className="px-3 py-1.5 rounded-md text-xs font-semibold border border-stone-200 text-stone-700 hover:bg-stone-50 flex items-center gap-1"><Phone size={12}/>Call</a>}
                        <a href={dirUrl(l, g)} target="_blank" rel="noreferrer"
                          className="px-3 py-1.5 rounded-md text-xs font-semibold border border-stone-200 text-stone-700 hover:bg-stone-50 flex items-center gap-1"><Navigation size={12}/>Directions</a>
                      </div>
                    </div>
                  ))}
                </div>
              ))}
              {remaining > 0 && (
                <div className="p-3 text-center">
                  <button type="button" onClick={() => setLimit(n => n + 60)} className="px-3 py-1.5 rounded-md text-xs font-semibold border border-stone-200 text-stone-700 hover:bg-stone-50">
                    Show more ({remaining.toLocaleString()} left)
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {noZipLeads.length > 0 && (
        <details className="bg-white border border-stone-200 rounded-lg">
          <summary className="px-4 py-2.5 text-sm font-semibold text-stone-700 cursor-pointer">{noZipLeads.length} customer{noZipLeads.length === 1 ? '' : 's'} with no ZIP — add one to put them on the map</summary>
          <div className="px-4 pb-3 flex flex-wrap gap-1.5">
            {noZipLeads.slice(0, 200).map(l => (
              <button key={l.id} type="button" onClick={() => onOpenLead(l)} className="text-xs px-2 py-1 rounded border border-stone-200 hover:border-brand-500 text-stone-700">
                {l.customerName || l.companyName || 'No name'}
              </button>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}

/* ===================== TELEMATICS → EXPORTS (Dec 11) =====================
   Build any export in one place: what (cases / service contacts / Code List),
   which cases (board, status, level, branch, dates, where it was sent,
   service contact, search), which columns (presets or pick), and Excel or
   CSV. The logic is buildReport in src/lib/telematicsExport.js. The last
   choices are remembered in this browser (localStorage, best effort). */
const EXPORT_PREFS_KEY = 'lmt.exportBuilder';
const EXPORT_RANGES = [['all', 'All time'], ['today', 'Today'], ['7d', 'Last 7 days'], ['30d', 'Last 30 days'], ['month', 'This month'], ['last-month', 'Last month'], ['year', 'This year']];
function TelematicsExportsView({ cases, error, contacts = {}, contactList = [], codes = [], codesById = {}, users = [], branches = [], destinations = [] }) {
  const saved = useMemo(() => { try { return JSON.parse(localStorage.getItem(EXPORT_PREFS_KEY) || 'null') || {}; } catch { return {}; } }, []);
  const [dataset, setDataset] = useState(saved.dataset || 'cases');
  const [filters, setFilters] = useState(() => ({ ...DEFAULT_REPORT_FILTERS, ...(saved.filters || {}), from: '', to: '', q: '' }));
  const [range, setRange] = useState('all');
  const [columns, setColumns] = useState(() => (Array.isArray(saved.columns) && saved.columns.length ? saved.columns : REPORT_PRESETS[0].columns));
  const [split, setSplit] = useState(saved.split || 'none');
  const [format, setFormat] = useState(saved.format || 'xlsx');
  useEffect(() => {
    try { localStorage.setItem(EXPORT_PREFS_KEY, JSON.stringify({ dataset, filters: { ...filters, from: '', to: '', q: '' }, columns, split, format })); } catch { /* private window etc. */ }
  }, [dataset, filters, columns, split, format]);
  const set = (k, v) => setFilters(f => ({ ...f, [k]: v }));
  const toggleIn = (k, v) => setFilters(f => ({ ...f, [k]: f[k].includes(v) ? f[k].filter(x => x !== v) : [...f[k], v] }));
  const pickRange = (id) => { setRange(id); const r = reportRange(id); setFilters(f => ({ ...f, from: r.from, to: r.to })); };
  const names = useMemo(() => Object.fromEntries((users || []).map(u => [u.id, u.name || u.email || ''])), [users]);
  const report = useMemo(() => buildReport({
    dataset, cases: cases || [], filters, columns, split: format === 'csv' ? 'none' : split, codesById, contacts, contactList, codes,
    userName: (id) => names[id] || '',
    caseUrl: (id) => { try { const u = new URL(window.location.origin); u.searchParams.set('case', id); return u.toString(); } catch { return ''; } }
  }), [dataset, cases, filters, columns, split, format, codesById, contacts, contactList, codes, names]);
  const preview = report.sheets[0];
  const download = () => {
    const file = reportFileName(dataset, format);
    if (format === 'csv') { downloadTable(preview, file, 'csv'); return; }
    const wb = XLSX.utils.book_new();
    for (const sh of report.sheets) {
      const ws = XLSX.utils.aoa_to_sheet([sh.headers, ...sh.rows]);
      ws['!cols'] = sh.headers.map(h => ({ wch: Math.min(40, Math.max(12, h.length + 2)) }));
      XLSX.utils.book_append_sheet(wb, ws, String(sh.name).replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || 'Sheet');
    }
    XLSX.writeFile(wb, file);
  };
  const destNames = [...new Set([...(destinations || []).map(d => d && d.name), ...(cases || []).map(c => c && c.outcome && c.outcome.result === 'won' && c.outcome.destinationName)].filter(Boolean))].sort();
  const chip = (on) => `px-3 py-1.5 rounded-full text-xs font-semibold border ${on ? 'bg-stone-900 text-white border-stone-900' : 'bg-white text-stone-600 border-stone-200 hover:bg-stone-50'}`;
  const card = 'bg-white border border-stone-200 rounded-lg p-4 space-y-3';
  const h = (n, t) => <h3 className="text-sm font-bold text-stone-900 flex items-center gap-2"><span className="w-5 h-5 rounded-full bg-stone-900 text-white text-[11px] flex items-center justify-center">{n}</span>{t}</h3>;
  const label = 'block text-[11px] uppercase tracking-widest font-semibold text-stone-500 mb-1.5';
  const isCases = dataset === 'cases';
  const faultIncluded = !filters.kinds.length || filters.kinds.includes('fault');

  if (error) return <div className="text-sm text-rose-700">The cases couldn’t be loaded{error === 'permission-denied' ? ' (permission denied)' : ''}.</div>;
  if (cases === null) return <div className="text-sm text-stone-500 py-8">Loading…</div>;

  return (
    <div className="grid lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)] gap-4 items-start">
      <div className="space-y-4">
        <section className={card}>
          {h(1, 'What to export')}
          <div className="space-y-1.5" role="radiogroup" aria-label="What to export">
            {REPORT_DATASETS.map(d => (
              <label key={d.id} className={`flex items-start gap-2.5 p-2.5 rounded-md border cursor-pointer ${dataset === d.id ? 'border-brand-500 bg-brand-50' : 'border-stone-200 hover:bg-stone-50'}`}>
                <input type="radio" name="export-dataset" checked={dataset === d.id} onChange={() => setDataset(d.id)} className="mt-0.5 accent-brand-500"/>
                <span><span className="text-sm font-semibold text-stone-900">{d.label}</span><span className="block text-xs text-stone-500">{d.hint}</span></span>
              </label>
            ))}
          </div>
        </section>

        {isCases && (
          <section className={card}>
            {h(2, 'Which cases')}
            <div>
              <span className={label}>Board</span>
              <div className="flex flex-wrap gap-1.5">
                {[['fault', 'Fault Codes'], ['service', 'Service Due']].map(([id, l]) => (
                  <button key={id} type="button" aria-pressed={filters.kinds.includes(id)} onClick={() => toggleIn('kinds', id)} className={chip(filters.kinds.includes(id))}>{l}</button>
                ))}
              </div>
            </div>
            <div>
              <span className={label}>Status <span className="normal-case tracking-normal font-normal">(none picked = all)</span></span>
              <div className="flex flex-wrap gap-1.5">
                {CASE_STATUSES.map(s => (
                  <button key={s.id} type="button" aria-pressed={filters.statuses.includes(s.id)} onClick={() => toggleIn('statuses', s.id)} className={chip(filters.statuses.includes(s.id))}>{s.label}</button>
                ))}
              </div>
            </div>
            {faultIncluded && (
              <div>
                <span className={label}>Code level <span className="normal-case tracking-normal font-normal">(Fault Codes)</span></span>
                <div className="flex flex-wrap gap-1.5">
                  {CODE_LEVELS.map(l => (
                    <button key={l.id} type="button" aria-pressed={filters.levels.includes(l.id)} onClick={() => toggleIn('levels', l.id)} className={chip(filters.levels.includes(l.id))}>{l.label}</button>
                  ))}
                </div>
              </div>
            )}
            {branches.length > 0 && (
              <div>
                <span className={label}>Branch</span>
                <div className="flex flex-wrap gap-1.5">
                  {branches.map(b => (
                    <button key={b} type="button" aria-pressed={filters.branches.includes(b)} onClick={() => toggleIn('branches', b)} className={chip(filters.branches.includes(b))}>{b}</button>
                  ))}
                </div>
              </div>
            )}
            <div>
              <span className={label}>Dates</span>
              <select value={filters.dateField} onChange={e => set('dateField', e.target.value)} aria-label="Which date"
                className="w-full px-3 py-2 border border-stone-200 rounded-md text-sm bg-white mb-2">
                {REPORT_DATE_FIELDS.map(d => <option key={d.id} value={d.id}>{d.label}</option>)}
              </select>
              <div className="flex flex-wrap gap-1.5 mb-2">
                {EXPORT_RANGES.map(([id, l]) => <button key={id} type="button" aria-pressed={range === id} onClick={() => pickRange(id)} className={chip(range === id)}>{l}</button>)}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-xs text-stone-600">From<input type="date" value={filters.from} onChange={e => { setRange('custom'); set('from', e.target.value); }}
                  className="mt-0.5 w-full px-2 py-1.5 border border-stone-200 rounded-md text-sm bg-white"/></label>
                <label className="text-xs text-stone-600">To<input type="date" value={filters.to} onChange={e => { setRange('custom'); set('to', e.target.value); }}
                  className="mt-0.5 w-full px-2 py-1.5 border border-stone-200 rounded-md text-sm bg-white"/></label>
              </div>
            </div>
            <div className="grid sm:grid-cols-2 gap-2">
              <label className="text-xs text-stone-600">Sent to
                <select value={filters.destination} onChange={e => set('destination', e.target.value)}
                  className="mt-0.5 w-full px-2 py-1.5 border border-stone-200 rounded-md text-sm bg-white">
                  <option value="">Anywhere / not sent</option>
                  {destNames.map(n => <option key={n} value={n}>{n}</option>)}
                </select>
              </label>
              <label className="text-xs text-stone-600">Service contact
                <select value={filters.contact} onChange={e => set('contact', e.target.value)}
                  className="mt-0.5 w-full px-2 py-1.5 border border-stone-200 rounded-md text-sm bg-white">
                  <option value="any">Any</option><option value="yes">Has one</option><option value="no">Doesn’t have one</option>
                </select>
              </label>
            </div>
            <label className="block text-xs text-stone-600">Search
              <input value={filters.q} onChange={e => set('q', e.target.value)} placeholder="Customer, serial, model, code, contact…"
                className="mt-0.5 w-full px-3 py-2 border border-stone-200 rounded-md text-sm bg-white"/>
            </label>
            <button type="button" onClick={() => { setFilters({ ...DEFAULT_REPORT_FILTERS }); setRange('all'); }} className="text-xs font-semibold text-stone-600 hover:text-stone-900">Clear filters</button>
          </section>
        )}

        {isCases && (
          <section className={card}>
            {h(3, 'Columns')}
            <div className="flex flex-wrap gap-1.5">
              {REPORT_PRESETS.map(p => {
                const on = p.columns.length === columns.length && p.columns.every(id => columns.includes(id));
                return <button key={p.id} type="button" aria-pressed={on} onClick={() => setColumns(p.columns)} className={chip(on)}>{p.label}</button>;
              })}
              <button type="button" onClick={() => setColumns([])} className="px-3 py-1.5 text-xs font-semibold text-stone-600 hover:text-stone-900">None</button>
            </div>
            <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
              {REPORT_GROUPS.map(g => {
                const cols = REPORT_COLUMNS.filter(c => c.group === g);
                const all = cols.every(c => columns.includes(c.id));
                return (
                  <div key={g}>
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-stone-700">{g}</span>
                      <button type="button" onClick={() => setColumns(cs => all ? cs.filter(id => !cols.some(c => c.id === id)) : [...new Set([...cs, ...cols.map(c => c.id)])])}
                        className="text-[11px] font-semibold text-brand-700 hover:underline">{all ? 'None' : 'All'}</button>
                    </div>
                    <div className="grid grid-cols-2 gap-x-3 gap-y-1 mt-1">
                      {cols.map(c => (
                        <label key={c.id} className="flex items-center gap-1.5 text-xs text-stone-700">
                          <input type="checkbox" checked={columns.includes(c.id)} className="accent-brand-500"
                            onChange={() => setColumns(cs => cs.includes(c.id) ? cs.filter(x => x !== c.id) : [...cs, c.id])}/>
                          {c.label}
                        </label>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
            {!columns.length && <div className="text-xs text-amber-700">No columns picked — the export will include all of them.</div>}
          </section>
        )}
      </div>

      <div className="space-y-4 lg:sticky lg:top-4">
        <section className={card}>
          {h(isCases ? 4 : 2, 'Download')}
          <div className="flex flex-wrap items-center gap-2">
            {[['xlsx', 'Excel'], ['csv', 'CSV']].map(([id, l]) => <button key={id} type="button" aria-pressed={format === id} onClick={() => setFormat(id)} className={chip(format === id)}>{l}</button>)}
            {isCases && format === 'xlsx' && (
              <select value={split} onChange={e => setSplit(e.target.value)} aria-label="Sheets" className="px-3 py-1.5 border border-stone-200 rounded-full text-xs font-semibold bg-white">
                {REPORT_SPLITS.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
              </select>
            )}
          </div>
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="text-sm text-stone-700"><span className="font-bold text-stone-900 text-lg">{report.count.toLocaleString()}</span> row{report.count === 1 ? '' : 's'}
              {isCases && format === 'xlsx' && report.sheets.length > 1 ? <span className="text-stone-500"> · {report.sheets.length} sheets</span> : ''}
              <span className="text-stone-500"> · {preview.headers.length} columns</span></div>
            <button type="button" onClick={download} disabled={!report.count}
              className="px-4 py-2 bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-sm font-semibold rounded-md flex items-center gap-1.5">
              <Download size={15}/> Download {format === 'csv' ? 'CSV' : 'Excel'}
            </button>
          </div>
        </section>
        <section className="bg-white border border-stone-200 rounded-lg overflow-hidden">
          <div className="px-4 py-2.5 border-b border-stone-100 text-xs font-semibold text-stone-600">Preview — first {Math.min(10, preview.rows.length)} of {preview.rows.length.toLocaleString()}</div>
          {preview.rows.length ? (
            <div className="overflow-x-auto">
              <table className="text-xs whitespace-nowrap">
                <thead className="bg-stone-50 text-stone-500"><tr>{preview.headers.map(x => <th key={x} className="text-left px-3 py-2 font-semibold">{x}</th>)}</tr></thead>
                <tbody>
                  {preview.rows.slice(0, 10).map((r, i) => (
                    <tr key={i} className={i % 2 ? 'bg-stone-50' : 'bg-white'}>{r.map((v, j) => <td key={j} className="px-3 py-1.5 text-stone-800 max-w-[260px] truncate">{String(v)}</td>)}</tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <div className="px-4 py-8 text-sm text-stone-500 text-center">Nothing matches these choices.</div>}
        </section>
      </div>
    </div>
  );
}

function CaseExportMenu({ kind, viewCases, viewLabel, allCases, codesById, users, contacts = {}, contactList = [], everyCase = [] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const close = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);
  const board = kind === 'service' ? 'Service Due' : 'Fault Codes';
  const go = (scope, format) => {
    setOpen(false);
    if (scope.contacts) { downloadServiceContacts({ contactList, cases: everyCase, users, format }); return; }
    downloadCaseExport({ kind, scope, format, cases: scope.all ? allCases : viewCases, codesById, users, contacts });
  };
  const nContacts = contactList.filter(d => d && (d.name || d.phone)).length;
  const item = (label, sub, scope, format, n) => (
    <button type="button" role="menuitem" disabled={!n} onClick={() => go(scope, format)}
      className="w-full text-left px-3 py-2 hover:bg-stone-50 disabled:opacity-40 disabled:hover:bg-white">
      <div className="text-sm font-medium text-stone-900">{label}</div>
      <div className="text-[11px] text-stone-500">{sub}</div>
    </button>
  );
  return (
    <div className="relative" ref={ref}>
      <button type="button" onClick={() => setOpen(o => !o)} aria-haspopup="menu" aria-expanded={open}
        className="w-full sm:w-auto px-3 py-2 border border-stone-200 bg-white hover:bg-stone-50 text-stone-700 text-sm font-semibold rounded-md flex items-center justify-center gap-1.5">
        <Download size={14}/> Export
      </button>
      {open && (
        <div role="menu" className="absolute right-0 mt-1 w-72 bg-white border border-stone-200 rounded-lg shadow-lg z-30 py-1 divide-y divide-stone-100">
          <div>
            {item(`This view — Excel`, `${viewLabel} · ${viewCases.length} case${viewCases.length === 1 ? '' : 's'}, every page`, { label: viewLabel }, 'xlsx', viewCases.length)}
            {item(`This view — CSV`, `${viewLabel} · ${viewCases.length} case${viewCases.length === 1 ? '' : 's'}`, { label: viewLabel }, 'csv', viewCases.length)}
          </div>
          <div>
            {item(`All of ${board} — Excel`, `${allCases.length} cases · a sheet for each tab (New, Working, Sent On, Completed, Archive)`, { label: 'all', all: true }, 'xlsx', allCases.length)}
            {item(`All of ${board} — CSV`, `${allCases.length} cases · one file, with a Tab column`, { label: 'all', all: true }, 'csv', allCases.length)}
          </div>
          <div>
            {item('Service contacts — Excel', `${nContacts} machine${nContacts === 1 ? '' : 's'} with a service contact (both boards)`, { contacts: true }, 'xlsx', nContacts)}
            {item('Service contacts — CSV', `${nContacts} machine${nContacts === 1 ? '' : 's'}`, { contacts: true }, 'csv', nContacts)}
          </div>
        </div>
      )}
    </div>
  );
}

function TelematicsBoardView({ kind = 'fault', cases, error, isAdmin, codesById, codes, branches, currentUser, users = [], onOpen, onAdd, onDelete = null, onCloseMany = null, contacts = {}, contactList = [], allCases = [], settings = null, wipReceivedAt = '' }) {
  const isService = kind === 'service';
  const [tab, setTab] = useState('new');
  const [archiveFilter, setArchiveFilter] = useState('all');
  const [levelFilter, setLevelFilter] = useState('all');
  const [branchFilter, setBranchFilter] = useState('All');
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  const list = cases || [];
  const counts = useMemo(() => caseCounts(list), [list]);
  // The level comes from the Code List as it is now, so re-classifying a code
  // recolours its cases straight away. Unknown / unreviewed = critical.
  // Repeats moved to Critical count as Critical (caseLevel).
  const levelOf = (c) => caseLevel(c, codesById) || 'critical';
  const rowStyle = (c) => (isService ? SERVICE_ROW_STYLE : (LEVEL_STYLE[levelOf(c)] || LEVEL_STYLE.critical));
  const inTab = useMemo(() => list.filter(c =>
    caseTab(c) === tab
    && (tab !== 'archive' || archiveFilter === 'all' || c.status === archiveFilter)
    && (branchFilter === 'All' || (c.branch || '') === branchFilter)
    && caseMatchesQuery(c, q, serviceContactFor(c, contacts))), [list, tab, archiveFilter, branchFilter, q, contacts]);   // eslint-disable-line react-hooks/exhaustive-deps
  const levelCounts = useMemo(() => {
    const n = { all: inTab.length, critical: 0, noncritical: 0, ignore: 0 };
    inTab.forEach(c => { n[levelOf(c)]++; });
    return n;
  }, [inTab, codesById]);   // eslint-disable-line react-hooks/exhaustive-deps
  // Fault Codes: Critical first — they're worked first (Erin, Nov 20).
  const rows = useMemo(() => (isService ? sortCases : (l) => sortFaultCases(l, codesById))(inTab.filter(c => isService || levelFilter === 'all' || levelOf(c) === levelFilter)),
    [inTab, levelFilter, codesById]);   // eslint-disable-line react-hooks/exhaustive-deps
  const paged = usePaged(rows, { resetKey: `${tab}|${archiveFilter}|${levelFilter}|${branchFilter}|${q}` });
  // Admin delete (Dec 7): tick rows, then Delete. Ticks clear when the view changes.
  const canDelete = !!(isAdmin && (onDelete || onCloseMany));
  const [closingMany, setClosingMany] = useState(false);
  const [picked, setPicked] = useState(() => new Set());
  const [deleting, setDeleting] = useState(false);
  const pickedClosable = list.filter(c => picked.has(c.id) && (c.status || 'new') !== 'closed');
  useEffect(() => { setPicked(new Set()); }, [tab, archiveFilter, levelFilter, branchFilter, q, kind]);
  const pageIds = paged.rows.map(c => c.id);
  const allOnPage = pageIds.length > 0 && pageIds.every(id => picked.has(id));
  const togglePick = (id) => setPicked(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const togglePage = () => setPicked(s => { const n = new Set(s); pageIds.forEach(id => (allOnPage ? n.delete(id) : n.add(id))); return n; });
  const deletePicked = async () => {
    const ids = [...picked].filter(id => list.some(c => c.id === id));
    if (!ids.length) return;
    if (!window.confirm(`Permanently delete ${ids.length} case${ids.length === 1 ? '' : 's'}? This can’t be undone — the notes, call log and history go too.`)) return;
    setDeleting(true);
    try { if (await onDelete(ids)) setPicked(new Set()); } finally { setDeleting(false); }
  };

  if (error) {
    return (
      <div className="max-w-2xl px-4 py-3 bg-rose-50 border border-rose-200 rounded-lg text-sm text-rose-800 flex gap-2">
        <AlertCircle size={16} className="shrink-0 mt-0.5"/>
        <div>
          The board couldn’t be loaded{error === 'permission-denied' ? ' (permission denied)' : ''}.
          {isAdmin
            ? <> If the latest Telematics rules haven’t been deployed yet, run <code className="font-mono text-xs bg-white px-1 rounded">firebase deploy --only firestore:rules</code>, then reload.</>
            : ' Ask an admin to check your Telematics access.'}
        </div>
      </div>
    );
  }
  if (cases === null) return <div className="text-sm text-stone-500 py-8">Loading the board…</div>;

  return (
    <div className="space-y-4">
      <SubTabs value={tab} onChange={setTab} tabs={CASE_TABS.map(t => [t.id, t.label, counts[t.id]])}/>
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400"/>
          <input value={q} onChange={e => setQ(e.target.value)} placeholder={isService ? 'Search customer, serial, model, interval, phone…' : 'Search customer, serial, model, code, phone…'}
            className="w-full pl-8 pr-3 py-2 border border-stone-200 rounded-md text-sm bg-white"/>
        </div>
        <CaseExportMenu kind={kind} codesById={codesById} users={users} allCases={list} contacts={contacts} contactList={contactList} everyCase={allCases}
          viewCases={rows}
          viewLabel={[CASE_TABS.find(t => t.id === tab).label, tab === 'archive' && archiveFilter !== 'all' ? archiveFilter : '',
            !isService && levelFilter !== 'all' ? codeLevelLabel(levelFilter) : '', branchFilter !== 'All' ? branchFilter : '', q ? 'search' : ''].filter(Boolean).join(' · ')}/>
        <button onClick={() => setAdding(true)}
          className="px-3 py-2 bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold rounded-md flex items-center justify-center gap-1.5">
          <Plus size={14}/> Add case
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label={isService ? 'Filters' : 'Filter by code level'}>
        {!isService && [['all', 'All codes'], ...CODE_LEVELS.map(l => [l.id, l.label])].map(([id, label]) => {
          const on = levelFilter === id;
          const st = LEVEL_STYLE[id];
          return (
            <button key={id} type="button" onClick={() => setLevelFilter(id)} aria-pressed={on}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold border flex items-center gap-1.5 ${
                on ? (id === 'all' ? 'bg-stone-900 text-white border-stone-900' : CODE_LEVEL_TONE[id]) : 'bg-white text-stone-600 border-stone-200 hover:bg-stone-50'}`}>
              {st && <span className={`w-2 h-2 rounded-full ${on ? 'bg-white' : st.dot}`} aria-hidden="true"/>}
              {label} <span className="font-mono opacity-70">{levelCounts[id] || 0}</span>
            </button>
          );
        })}
        {branches.length > 1 && (
          <select value={branchFilter} onChange={e => setBranchFilter(e.target.value)} aria-label="Branch"
            className="ml-auto px-3 py-1.5 border border-stone-200 rounded-full text-xs font-semibold bg-white text-stone-700">
            <option value="All">All branches</option>
            {branches.map(b => <option key={b} value={b}>{b}</option>)}
          </select>
        )}
      </div>
      {tab === 'archive' && (
        <div className="flex gap-2">
          {(isService ? [['all', 'All'], ['lost', 'Lost']] : [['all', 'All'], ['lost', 'Lost'], ['closed', 'Closed']]).map(([id, label]) => (
            <button key={id} type="button" onClick={() => setArchiveFilter(id)} aria-pressed={archiveFilter === id}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold border ${
                archiveFilter === id ? 'bg-stone-900 text-white border-stone-900' : 'bg-white text-stone-600 border-stone-200 hover:bg-stone-50'}`}>
              {label}
            </button>
          ))}
        </div>
      )}

      {canDelete && picked.size > 0 && (
        <div className="flex items-center justify-between gap-3 px-3 py-2 bg-rose-50 border border-rose-200 rounded-lg text-sm">
          <span className="text-rose-900 font-medium">{picked.size} selected</span>
          <div className="flex gap-2">
            <button type="button" onClick={() => setPicked(new Set())} className="px-3 py-1.5 text-stone-600 hover:text-stone-900 font-medium">Clear</button>
            {onCloseMany && (
              <button type="button" onClick={() => setClosingMany(true)} disabled={deleting || !pickedClosable.length}
                title={pickedClosable.length ? 'Close them — they move to the Archive' : 'Already closed'}
                className="px-3 py-1.5 bg-white border border-stone-300 hover:bg-stone-50 disabled:opacity-50 text-stone-800 font-semibold rounded-md flex items-center gap-1.5">
                <Archive size={14}/> Close {pickedClosable.length}
              </button>
            )}
            {onDelete && <button type="button" onClick={deletePicked} disabled={deleting}
              className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white font-semibold rounded-md flex items-center gap-1.5">
              <Trash2 size={14}/> {deleting ? 'Deleting…' : `Delete ${picked.size}`}
            </button>}
          </div>
        </div>
      )}
      {rows.length === 0 ? (
        <div className="text-center py-14 border border-dashed border-stone-200 rounded-lg bg-white px-6">
          <Activity size={28} className="mx-auto text-stone-300 mb-3"/>
          <div className="text-sm font-semibold text-stone-700">
            {q || levelFilter !== 'all' || branchFilter !== 'All' ? 'No cases match' : list.length ? `Nothing in ${CASE_TABS.find(t => t.id === tab).label}` : 'No cases yet'}
          </div>
          {!list.length && (
            <div className="text-xs text-stone-500 mt-1 max-w-md mx-auto leading-relaxed">
              Cases arrive on their own from Bobcat’s {isService ? '“Hr Service Due”' : 'critical fault code'} emails, forwarded to the
              LMT’s receiving address (Telematics Settings → LMT inbox). You can also add one by hand with <b>Add case</b>.
            </div>
          )}
        </div>
      ) : (
        <>
          <div className="hidden md:block bg-white border border-stone-200 rounded-lg overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-stone-50 text-[10px] uppercase tracking-widest text-stone-500">
                <tr>
                  {canDelete && (
                    <th className="pl-3 pr-1 py-2.5 w-8">
                      <input type="checkbox" aria-label="Select every case on this page" checked={allOnPage} onChange={togglePage} className="accent-brand-500"/>
                    </th>
                  )}
                  <th className="text-left px-4 py-2.5 font-semibold">{isService ? 'Came due' : 'Fault started'}</th>
                  <th className="text-left px-4 py-2.5 font-semibold">Customer</th>
                  <th className="text-left px-4 py-2.5 font-semibold">Machine</th>
                  <th className="text-left px-4 py-2.5 font-semibold">{isService ? 'Service' : 'Code'}</th>
                  <th className="text-left px-4 py-2.5 font-semibold">Branch</th>
                  <th className="text-left px-4 py-2.5 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {paged.rows.map(c => {
                  const st = rowStyle(c);
                  return (
                  <tr key={c.id} onClick={() => onOpen(c)} className={`cursor-pointer ${st.row} hover:bg-stone-100`}>
                    {canDelete && (
                      <td className="pl-3 pr-1 py-2.5" onClick={e => e.stopPropagation()}>
                        <input type="checkbox" aria-label={`Select ${caseCustomerName(c) || c.serial}`}
                          checked={picked.has(c.id)} onChange={() => togglePick(c.id)} className="accent-brand-500"/>
                      </td>
                    )}
                    <td className={`px-4 py-2.5 text-xs text-stone-600 whitespace-nowrap border-l-4 ${st.bar}`}>{fmtWhen(caseRaisedAt(c))}</td>
                    <td className="px-4 py-2.5">
                      <div className="font-medium text-stone-900">{caseCustomerName(c) || '—'}</div>
                      {c.customer && c.customer.phone && <div className="text-xs text-stone-500 font-mono">{c.customer.phone}</div>}
                      <ServiceContactLine contact={serviceContactFor(c, contacts)}/>
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="text-stone-800">{c.model || '—'}</div>
                      <div className="text-xs text-stone-500 font-mono">{c.serial}</div>
                    </td>
                    <td className="px-4 py-2.5">
                      {isService ? <ServiceChip c={c}/> : <CaseCodeChip code={c.fault && c.fault.code} codesById={codesById} repeat={c.repeatCritical}/>}
                      {c.alertCount > 1 && <span className="ml-1.5 text-[10px] font-bold text-stone-500" title={`Bobcat has sent ${c.alertCount} alerts on this case`}>×{c.alertCount}</span>}
                      {isService
                        ? <div className="text-xs text-stone-500 whitespace-nowrap">{[c.hours != null ? `${c.hours} hrs now` : '', c.service && c.service.kitNumber ? `kit ${c.service.kitNumber}` : ''].filter(Boolean).join(' · ')}</div>
                        : c.fault && c.fault.summary && <div className="text-xs text-stone-500 truncate max-w-[240px]">{c.fault.summary}</div>}
                    </td>
                    <td className="px-4 py-2.5 text-stone-700">{c.branch || '—'}</td>
                    <td className="px-4 py-2.5">
                      <CaseStatusBadge status={c.status}/>
                      {caseOutcomeLine(c) && <div className="text-[11px] text-stone-500 mt-0.5 max-w-[260px] truncate">{caseOutcomeLine(c)}</div>}
                      <FollowUpChip c={c} settings={settings} wipReceivedAt={wipReceivedAt}/>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="md:hidden space-y-2.5">
            {paged.rows.map(c => (
              <button key={c.id} type="button" onClick={() => onOpen(c)}
                className={`w-full text-left p-3 border border-stone-200 border-l-4 ${rowStyle(c).bar} ${rowStyle(c).row} rounded-lg space-y-1`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="font-semibold text-stone-900 text-sm">{caseCustomerName(c) || '—'}</div>
                  <CaseStatusBadge status={c.status}/>
                </div>
                <div className="text-xs text-stone-600">{[c.model, c.serial].filter(Boolean).join(' · ')}</div>
                <ServiceContactLine contact={serviceContactFor(c, contacts)}/>
                <div>{isService
                  ? <><ServiceChip c={c}/> <span className="text-xs text-stone-500">{c.hours != null ? `${c.hours} hrs now` : ''}</span></>
                  : <><CaseCodeChip code={c.fault && c.fault.code} codesById={codesById} repeat={c.repeatCritical}/> <span className="text-xs text-stone-500">{c.fault && c.fault.summary}</span></>}</div>
                <div className="text-[11px] text-stone-500">{fmtWhen(caseRaisedAt(c))}{c.branch ? ` · ${c.branch}` : ''}</div>
                {caseOutcomeLine(c) && <div className="text-[11px] text-stone-500">{caseOutcomeLine(c)}</div>}
                <FollowUpChip c={c} settings={settings} wipReceivedAt={wipReceivedAt}/>
              </button>
            ))}
          </div>
          {paged.controls}
        </>
      )}

      {closingMany && (
        <CaseReasonModal title={`Close ${pickedClosable.length} case${pickedClosable.length === 1 ? '' : 's'}`}
          subtitle="Moves them to the Archive, whatever their status. They can be reopened from there."
          reasons={isService ? CLOSE_REASONS.filter(r => r !== 'Code cleared on its own') : CLOSE_REASONS}
          onCancel={() => setClosingMany(false)}
          onSave={async (args) => { if (await onCloseMany(pickedClosable, args)) { setClosingMany(false); setPicked(new Set()); } }}/>
      )}
      {adding && (
        <AddCaseModal kind={kind} codes={codes} codesById={codesById} branches={branches} currentUser={currentUser}
          onCancel={() => setAdding(false)}
          onSave={async (doc) => { if (await onAdd(doc)) setAdding(false); }}/>
      )}
    </div>
  );
}

// A case entered by hand. Email intake (step 3) creates them automatically.
function AddCaseModal({ kind = 'fault', codes = [], codesById = {}, branches = [], currentUser, onSave, onCancel }) {
  const isService = kind === 'service';
  const [f, setF] = useState({ kind, customerName: '', phone: '', address: '', serial: '', model: '', hours: '',
    code: '', summary: '', interval: '', kitNumber: '', branch: '', city: '', lat: '', lng: '', note: '' });
  const [errors, setErrors] = useState([]);
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setF(prev => {
    const next = { ...prev, [k]: v };
    // Picking a known code fills its summary.
    if (k === 'code') {
      const known = codesById[normalizeCode(v)];
      if (known && (!prev.summary || prev.summary === (codesById[normalizeCode(prev.code)] || {}).summary)) next.summary = known.summary || '';
    }
    return next;
  });
  const save = async () => {
    const { errors: errs, doc } = buildManualCase(f, currentUser.id);
    setErrors(errs);
    if (errs.length) return;
    const note = noteEntry(f.note, currentUser.id, doc.createdAt);
    if (note) doc.notes = [note];
    setBusy(true);
    try { await onSave(doc); } finally { setBusy(false); }
  };
  const input = (k, label, props = {}) => (
    <label className="block">
      <span className="text-xs font-semibold text-stone-600">{label}</span>
      <input value={f[k]} onChange={e => set(k, e.target.value)} {...props}
        className={`mt-1 w-full px-3 py-2 border border-stone-200 rounded-md text-sm bg-white ${props.className || ''}`}/>
    </label>
  );
  return (
    <ModalShell label="Add telematics case" icon={Activity} accent={TELEMATICS_ACCENT} onCancel={() => { if (!busy) onCancel(); }}
      title="Add a case" subtitle={isService ? 'For a service coming due that didn’t come in by email. It starts in New.' : 'For a fault code that didn’t come in by email. It starts in New.'}
      footer={<>
        <button onClick={onCancel} disabled={busy} className="px-3 py-2 text-sm text-stone-600 hover:text-stone-900 font-medium">Cancel</button>
        <button onClick={save} disabled={busy}
          className="px-4 py-2 bg-brand-600 hover:bg-brand-700 disabled:opacity-60 text-white text-sm font-semibold rounded-md">
          {busy ? 'Saving…' : 'Add case'}
        </button>
      </>}>
      <div className="grid sm:grid-cols-2 gap-3">
        {input('customerName', 'Customer *')}
        {input('phone', 'Phone', { inputMode: 'tel' })}
        <div className="sm:col-span-2">{input('address', 'Customer address')}</div>
        {input('serial', 'Serial number *', { className: 'font-mono uppercase' })}
        {input('model', 'Model', { placeholder: 'e.g. T770 T4' })}
        {input('hours', 'Hours', { inputMode: 'decimal' })}
        <label className="block">
          <span className="text-xs font-semibold text-stone-600">Branch</span>
          <select value={f.branch} onChange={e => set('branch', e.target.value)}
            className="mt-1 w-full px-3 py-2 border border-stone-200 rounded-md text-sm bg-white">
            <option value="">—</option>
            {branches.map(b => <option key={b} value={b}>{b}</option>)}
          </select>
        </label>
        {isService ? <>
          {input('interval', 'Service interval (hours) *', { inputMode: 'numeric', placeholder: 'e.g. 1500' })}
          {input('kitNumber', 'Kit number', { className: 'font-mono', placeholder: 'e.g. 7402488' })}
        </> : <>
          {input('code', 'Fault code', { list: 'telematics-code-options', className: 'font-mono uppercase', placeholder: 'e.g. M0217' })}
          <datalist id="telematics-code-options">
            {codes.map(c => <option key={c.code} value={c.code}>{c.summary}</option>)}
          </datalist>
          {input('summary', 'Fault summary')}
        </>}
        {input('city', 'Machine near (city)')}
        <div className="grid grid-cols-2 gap-2">
          {input('lat', 'Latitude', { inputMode: 'decimal' })}
          {input('lng', 'Longitude', { inputMode: 'decimal' })}
        </div>
        <label className="block sm:col-span-2">
          <span className="text-xs font-semibold text-stone-600">Note</span>
          <textarea value={f.note} onChange={e => set('note', e.target.value)} rows={2}
            className="mt-1 w-full px-3 py-2 border border-stone-200 rounded-md text-sm bg-white"/>
        </label>
      </div>
      {errors.length > 0 && (
        <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-md px-3 py-2 space-y-0.5">
          {errors.map(e => <div key={e}>{e}</div>)}
        </div>
      )}
    </ModalShell>
  );
}

// One line on the board: who to call about servicing this machine.
function ServiceContactLine({ contact }) {
  if (!contact) return null;
  return (
    <div className="text-xs text-emerald-800 mt-0.5 flex items-center gap-1" title={contact.scope === 'customer' ? `Service contact for every ${contact.customerName || 'customer'} machine` : 'Service contact for this machine'}>
      <Phone size={11} className="shrink-0"/>
      <span className="truncate">{[contact.name, contact.phone].filter(Boolean).join(' · ')}</span>
    </div>
  );
}

// Customer card → Service contact (client, Dec 11). Saved for this machine
// (serial) or for every machine of the customer (customer-wide); a machine's
// own contact wins over its customer's. Bobcat's customer details below are
// left as they are.
function ServiceContactBlock({ contact, serial, customer = '', customerMachines = 0, who, onSave }) {
  const [editing, setEditing] = useState(false);
  const [f, setF] = useState({ name: '', phone: '' });
  const [scope, setScope] = useState('machine');
  const [busy, setBusy] = useState(false);
  const start = () => {
    setF({ name: (contact && contact.name) || '', phone: (contact && contact.phone) || '' });
    setScope(contact ? contact.scope : 'machine');
    setEditing(true);
  };
  const save = async (form, sc) => { setBusy(true); try { if (await onSave(form, sc)) setEditing(false); } finally { setBusy(false); } };
  const tel = (p) => `tel:${String(p).replace(/[^\d+]/g, '')}`;
  const machines = `${customerMachines || 1} machine${(customerMachines || 1) === 1 ? '' : 's'} on the board`;
  if (!serial && !customer) return null;
  const scopeLine = (d) => (d.scope === 'customer'
    ? <>For every <b>{customer || d.customerName}</b> machine ({machines})</>
    : <>This machine only (<span className="font-mono">{serial}</span>)</>);
  return (
    <div className="mb-2 -mx-1 px-3 py-2.5 rounded-md bg-emerald-50 border border-emerald-100">
      <div className="flex items-center justify-between gap-2">
        <div className="text-[11px] uppercase tracking-widest font-bold text-emerald-800">Service contact</div>
        {!editing && (
          <button type="button" onClick={start} className="text-xs font-semibold text-emerald-800 hover:underline">
            {contact ? 'Edit' : '+ Add'}
          </button>
        )}
      </div>
      {!editing && (contact ? (
        <div className="mt-1 text-sm">
          <div className="text-stone-900 font-medium">{contact.name || <span className="text-stone-500 font-normal">No name</span>}</div>
          {contact.phone && <a className="text-brand-700 hover:underline" href={tel(contact.phone)}>{contact.phone}</a>}
          <div className="text-[11px] text-stone-600 mt-0.5">{scopeLine(contact)}</div>
          {contact.updatedAt && <div className="text-[11px] text-stone-500">Updated {fmtWhen(contact.updatedAt)} by {who(contact.updatedBy)}</div>}
          {contact.customerWide && (
            <div className="text-[11px] text-stone-500 mt-1 pt-1 border-t border-emerald-100">
              {customer}’s contact for their other machines: {[contact.customerWide.name, contact.customerWide.phone].filter(Boolean).join(' · ')}
            </div>
          )}
        </div>
      ) : (
        <div className="mt-1 text-xs text-stone-600">Who to call about service, if it isn’t the customer Bobcat lists. Save it for this machine, or for every machine this customer has.</div>
      ))}
      {editing && (
        <div className="mt-2 space-y-2">
          <div className="grid sm:grid-cols-2 gap-2">
            <input value={f.name} onChange={e => setF({ ...f, name: e.target.value })} placeholder="Name" aria-label="Service contact name" autoFocus
              className="w-full px-3 py-2 border border-stone-200 rounded-md text-sm bg-white"/>
            <input value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} placeholder="Phone" aria-label="Service contact phone" inputMode="tel"
              className="w-full px-3 py-2 border border-stone-200 rounded-md text-sm bg-white"/>
          </div>
          <div className="space-y-1" role="radiogroup" aria-label="Use this contact for">
            {serial && (
              <label className="flex items-start gap-2 text-xs text-stone-700">
                <input type="radio" name="contact-scope" checked={scope === 'machine'} onChange={() => setScope('machine')} className="mt-0.5 accent-emerald-700"/>
                <span>This machine only <span className="font-mono text-stone-500">({serial})</span></span>
              </label>
            )}
            {customer && (
              <label className="flex items-start gap-2 text-xs text-stone-700">
                <input type="radio" name="contact-scope" checked={scope === 'customer'} onChange={() => setScope('customer')} className="mt-0.5 accent-emerald-700"/>
                <span>Every <b>{customer}</b> machine <span className="text-stone-500">({machines}, and any that come in later; a machine with its own contact keeps it)</span></span>
              </label>
            )}
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <button type="button" onClick={() => save(f, scope)} disabled={busy || (!f.name.trim() && !f.phone.trim())}
              className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-sm font-semibold rounded-md">{busy ? 'Saving…' : 'Save'}</button>
            <button type="button" onClick={() => setEditing(false)} disabled={busy} className="px-3 py-1.5 text-sm text-stone-600 hover:text-stone-900">Cancel</button>
            {contact && (
              <button type="button" disabled={busy}
                onClick={() => { if (window.confirm(contact.scope === 'customer'
                  ? `Remove ${customer}’s contact? It disappears from every ${customer} machine without its own contact.`
                  : 'Remove this machine’s service contact? It disappears from every case for this machine.')) save({ name: '', phone: '' }, contact.scope); }}
                className="ml-auto px-2 py-1.5 text-xs font-semibold text-rose-700 hover:underline">Remove</button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function CaseField({ label, children }) {
  if (children === null || children === undefined || children === '' || children === false) return null;
  return (
    <div className="flex gap-3 py-1 text-sm">
      <div className="w-32 shrink-0 text-stone-500">{label}</div>
      <div className="min-w-0 text-stone-900 break-words">{children}</div>
    </div>
  );
}

function CaseCard({ title, children, action = null }) {
  return (
    <div className="bg-white border border-stone-200 rounded-lg">
      <div className="px-4 py-2.5 border-b border-stone-100 flex items-center justify-between gap-2">
        <div className="text-[11px] uppercase tracking-widest font-bold text-stone-500">{title}</div>
        {action}
      </div>
      <div className="px-4 py-2">{children}</div>
    </div>
  );
}

const CASE_EVENT_LABEL = {
  created: 'Case created', status: 'Started working', won: 'Won', lost: 'Lost', closed: 'Closed',
  reopened: 'Reopened', emailed: 'Hand-off email', work_order: 'Work order confirmed', alert: 'Bobcat sent the code again',
  contact: 'Service contact'
};

function caseEventText(e) {
  if (e.type === 'contact') {
    const scope = e.scope === 'customer' ? ` (every ${e.customer || 'customer'} machine)` : '';
    return e.cleared ? `Service contact removed${scope}` : `Service contact set — ${[e.name, e.phone].filter(Boolean).join(' · ')}${scope}`;
  }
  if (e.type === 'won') return `Won — ${wonToLabel(e.tier, e.destination)}`;
  if (e.type === 'lost' || e.type === 'closed') return `${CASE_EVENT_LABEL[e.type]} — ${e.reason || ''}`;
  if (e.type === 'emailed') return e.status === 'sent'
    ? `Hand-off emailed to ${(e.to || []).join(', ')}${(e.cc || []).length ? ` (cc ${e.cc.join(', ')})` : ''}`
    : `Hand-off email not sent${e.reason === 'no-recipients' ? ' — no one to send to' : ''}`;
  if (e.type === 'work_order') return e.source === 'wip'
    ? `Work order ${e.number || ''} found in the WIP report${e.openedOn ? ` (opened ${fmtDay(e.openedOn)})` : ''} — completed`
    : `Work order confirmed${e.number ? ` — ${e.number}` : ''}`;
  if (e.type === 'bump') return e.status === 'sent'
    ? `Reminder ${e.n} emailed — no work order yet (${(e.to || []).join(', ')}${(e.cc || []).length ? `, cc ${e.cc.join(', ')}` : ''})`
    : `Reminder ${e.n} not sent — no one to email`;
  if (e.type === 'escalated') return e.status === 'sent'
    ? `Escalated — no work order after the reminders (${(e.to || []).join(', ')})`
    : 'Escalation not sent — no one on the escalation list';
  if (e.type === 'repeat_critical') return `Moved to Critical — ${e.code} sent ${e.seen} times in ${e.days} days (${codeLevelLabel(e.level)} on the Code List)`;
  if (e.type === 'alert' && e.kind === 'service') return `Bobcat sent a service reminder again — ${e.interval ? `${e.interval} hr service` : ''}`;
  if (e.type === 'created') return e.source === 'manual' ? 'Case added by hand'
    : `Case created from Bobcat email${e.autoClosed ? ` — filed in the Archive (${e.autoClosed.toLowerCase()})` : ''}`;
  if (e.type === 'alert') return `Bobcat sent the code again — ${[e.code, e.summary].filter(Boolean).join(' ')}`;
  return CASE_EVENT_LABEL[e.type] || e.type;
}

function TelematicsCasePage({ c, codesById, users = [], isAdmin = false, serviceContact = null, onSaveContact = null, customerMachines = 0, destinations = [], onBack, onAddNote, onLogCall, onStartWorking, onWin, onLose,
  onCloseCase, onConfirmWorkOrder, onReopen, onResend, onOpenSettings, onDelete = null, settings = null, wipReceivedAt = '' }) {
  const userMap = useMemo(() => Object.fromEntries(users.map(u => [u.id, u])), [users]);
  const who = (id) => (userMap[id] && userMap[id].name) || (id ? 'Someone' : 'The LMT');
  const [note, setNote] = useState('');
  const [modal, setModal] = useState(null);   // 'win' | 'lost' | 'close' | 'wo'
  const [busy, setBusy] = useState(false);
  const run = async (fn) => { setBusy(true); try { return await fn(); } finally { setBusy(false); } };
  const status = c.status || 'new';
  const cust = c.customer || {}, loc = c.location || {}, fault = c.fault || {}, o = c.outcome || {};
  const maps = mapsUrl(loc.lat, loc.lng);
  const asset = assetUrl(c.serial);
  const isOpenStatus = status === 'new' || status === 'working';
  const isService = caseKind(c) === 'service';
  const svc = c.service || {};
  // Service Due: only Won or Lost. Critical faults (repeats too): no Close.
  const closable = canCloseCase(c, codesById, { isAdmin });
  const [callResult, setCallResult] = useState('');
  const [callNote, setCallNote] = useState('');
  const callLog = useMemo(() => (c.notes || []).filter(n => n && n.call).sort((a, b) => String(b.at).localeCompare(String(a.at))), [c.notes]);
  const calls = callCount(c);
  const logCall = async () => { if (await run(() => onLogCall({ result: callResult, text: callNote }))) { setCallNote(''); setCallResult(''); } };
  const timeline = [
    // The repeat move is told by its note (shown in red); skip the bare event.
    ...(c.history || []).filter(e => e.type !== 'repeat_critical').map(e => ({ ...e, kind: 'event' })),
    ...(c.notes || []).map(n => ({ ...n, kind: 'note' }))
  ].sort((a, b) => String(b.at).localeCompare(String(a.at)));

  const addNote = async () => { if (await run(() => onAddNote(note))) setNote(''); };
  const btn = 'px-3 py-2 text-sm font-semibold rounded-md flex items-center justify-center gap-1.5 disabled:opacity-60';

  return (
    <div className="space-y-4">
      <button onClick={onBack} className="text-sm text-stone-600 hover:text-stone-900 flex items-center gap-1">
        <ChevronLeft size={14}/> Back to {isService ? 'Service Due' : 'Fault Codes'}
      </button>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="font-display text-2xl font-bold text-stone-900">{caseCustomerName(c) || 'Customer'}</h2>
            <CaseStatusBadge status={status}/>
          </div>
          <div className="text-sm text-stone-600 mt-0.5">
            {[c.model, c.serial].filter(Boolean).join(' · ')} · {isService
              ? <><ServiceChip c={c}/> due{c.hours != null ? ` · ${c.hours} hrs now` : ''}</>
              : <><CaseCodeChip code={fault.code} codesById={codesById} repeat={c.repeatCritical}/> {fault.summary}</>}
          </div>
        </div>
        {onDelete && (
          <button type="button" disabled={busy}
            onClick={() => { if (window.confirm('Permanently delete this case? This can’t be undone — the notes, call log and history go too.')) run(onDelete); }}
            className="px-3 py-2 text-sm font-semibold rounded-md border border-rose-200 text-rose-700 hover:bg-rose-50 disabled:opacity-60 flex items-center gap-1.5">
            <Trash2 size={14}/> Delete case
          </button>
        )}
      </div>

      <div className="grid md:grid-cols-3 gap-4 items-start">
        <div className="md:col-span-2 space-y-4">
          {isService ? (
          <CaseCard title="Service due">
            <CaseField label="Interval">{svc.interval ? `${svc.interval} hour service` : null}</CaseField>
            <CaseField label="Hours now">{c.hours != null ? String(c.hours) : null}</CaseField>
            <CaseField label="Kit number">{svc.kitNumber ? <span className="font-mono">{svc.kitNumber}</span> : null}</CaseField>
            <CaseField label="Came due">{svc.dueAt ? fmtWhen(svc.dueAt) : null}</CaseField>
            <CaseField label="PM plan ends">{svc.pmEndDate || svc.pmEndHours ? [svc.pmEndDate, svc.pmEndHours && `${svc.pmEndHours} hrs`].filter(Boolean).join(' · ') : null}</CaseField>
            {c.alertCount > 1 && <CaseField label="Sent again">{`${c.alertCount - 1} more time${c.alertCount === 2 ? '' : 's'}, last ${fmtWhen(c.lastAlertAt)}`}</CaseField>}
            <div className="text-xs text-stone-500 py-1">Bobcat: contact the customer to set up a service appointment, or sell the parts to complete this service.</div>
          </CaseCard>
          ) : (
          <CaseCard title="Fault">
            <CaseField label="Code">{fault.code ? `${fault.severity ? `${fault.severity} - ` : ''}${fault.code}` : null}</CaseField>
            <CaseField label="Summary">{fault.summary}</CaseField>
            <CaseField label="Started">{fault.startAt ? fmtWhen(fault.startAt) : null}</CaseField>
            {(fault.otherCodes || []).length > 0 && (
              <CaseField label="Other codes">
                {fault.otherCodes.map((x, i) => <div key={i}>{[x.severity, x.code, x.summary].filter(Boolean).join(' - ')}</div>)}
              </CaseField>
            )}
            {c.alertCount > 1 && <CaseField label="Sent again">{`${c.alertCount - 1} more time${c.alertCount === 2 ? '' : 's'}, last ${fmtWhen(c.lastAlertAt)}`}</CaseField>}
            {(fault.description || fault.possibleCause) && (
              <details className="py-1 text-sm">
                <summary className="cursor-pointer text-xs font-semibold text-brand-700">Bobcat’s description and possible causes</summary>
                {fault.description && <div className="mt-2 text-stone-700 whitespace-pre-wrap">{fault.description}</div>}
                {fault.possibleCause && <div className="mt-2"><div className="text-[11px] uppercase tracking-widest font-bold text-stone-500">Possible causes</div><div className="text-stone-700 whitespace-pre-wrap">{fault.possibleCause}</div></div>}
              </details>
            )}
            {(c.alerts || []).length > 1 && (
              <details className="py-1 text-sm">
                <summary className="cursor-pointer text-xs font-semibold text-brand-700">Every alert on this case ({c.alerts.length})</summary>
                <div className="mt-1 divide-y divide-stone-100">
                  {[...c.alerts].sort((x, y) => String(y.at).localeCompare(String(x.at))).map((x, i) => (
                    <div key={i} className="py-1 text-xs text-stone-700"><span className="text-stone-500">{fmtWhen(x.at)}</span> · <span className="font-mono font-semibold">{x.code}</span> {x.summary}</div>
                  ))}
                </div>
              </details>
            )}
          </CaseCard>
          )}
          <div className="grid sm:grid-cols-2 gap-4">
            <CaseCard title="Customer">
              {onSaveContact && <ServiceContactBlock contact={serviceContact} serial={c.serial} customer={caseCustomerName(c)} customerMachines={customerMachines} who={who} onSave={onSaveContact}/>}
              <CaseField label="Name">{cust.name}</CaseField>
              <CaseField label="Phone">{cust.phone ? <a className="text-brand-700 hover:underline" href={`tel:${cust.phone.replace(/[^\d+]/g, '')}`}>{cust.phone}</a> : null}</CaseField>
              <CaseField label="Address">{cust.address}</CaseField>
              <CaseField label="Owner account">{cust.ownerAccount && cust.ownerAccount !== cust.name ? cust.ownerAccount : null}</CaseField>
              <CaseField label="Owner contact">{cust.ownerContact || null}</CaseField>
              <CaseField label="Owner email">{cust.ownerEmail ? <a className="text-brand-700 hover:underline" href={`mailto:${cust.ownerEmail}`}>{cust.ownerEmail}</a> : null}</CaseField>
            </CaseCard>
            <CaseCard title="Machine"
              action={asset ? <a href={asset} target="_blank" rel="noreferrer" className="text-xs font-semibold text-brand-700 hover:underline flex items-center gap-1">Bobcat portal <ExternalLink size={11}/></a> : null}>
              <CaseField label="Model">{c.model}</CaseField>
              <CaseField label="Serial">{c.serial ? <span className="font-mono">{c.serial}</span> : null}</CaseField>
              <CaseField label="Hours">{c.hours != null ? String(c.hours) : null}</CaseField>
              <CaseField label="Status">{c.inventoryStatus}</CaseField>
              <CaseField label="Branch">{c.branch}</CaseField>
              <CaseField label="Dealer">{c.dealer && c.dealer.name ? `${c.dealer.name}${c.dealer.ar ? ` (AR ${c.dealer.ar})` : ''}` : null}</CaseField>
              <CaseField label="PM due">{c.planned && (c.planned.endDate || c.planned.endHours) ? [c.planned.endDate, c.planned.endHours && `${c.planned.endHours} hrs`].filter(Boolean).join(' · ') : null}</CaseField>
            </CaseCard>
          </div>
          <CaseCard title="Location"
            action={maps ? <a href={maps} target="_blank" rel="noreferrer" className="text-xs font-semibold text-brand-700 hover:underline flex items-center gap-1"><MapPin size={11}/> Open in Google Maps</a> : null}>
            <CaseField label="Machine at">{loc.address}</CaseField>
            <CaseField label="Near">{loc.city}</CaseField>
            <CaseField label="Coordinates">{maps ? `${loc.lat}, ${loc.lng}` : null}</CaseField>
            {!loc.address && maps && loc.geocodeStatus === 'error' && <div className="text-xs text-stone-400 py-1">The street address couldn’t be looked up — use the map link.</div>}
            {!loc.address && !loc.city && !maps && <div className="text-sm text-stone-400 py-1">No location on this case.</div>}
          </CaseCard>

          <CaseCard title="Notes & activity">
            <div className="py-2 space-y-2">
              <textarea value={note} onChange={e => setNote(e.target.value)} rows={2}
                placeholder={status === 'new' ? 'A note — adding one moves the case to Working' : 'A note'}
                className="w-full px-3 py-2 border border-stone-200 rounded-md text-sm bg-white"/>
              <button onClick={addNote} disabled={busy || !note.trim()}
                className="px-3 py-1.5 bg-stone-900 hover:bg-stone-800 disabled:bg-stone-300 text-white text-sm font-medium rounded-md">Add note</button>
            </div>
            <div className="divide-y divide-stone-100">
              {timeline.map(e => (
                <div key={e.id} className="py-2 text-sm">
                  <div className="text-[11px] text-stone-500">{fmtWhen(e.at)} · {who(e.by)}</div>
                  {e.kind === 'note' && e.call && (
                    <div className="text-stone-900 font-semibold flex items-center gap-1.5"><Phone size={12} className="text-brand-600"/> Called — {e.call.result}</div>
                  )}
                  {e.kind === 'note'
                    ? e.text && <div className={`whitespace-pre-wrap ${e.system ? 'text-rose-800 bg-rose-50 border border-rose-100 rounded px-2 py-1' : 'text-stone-900'}`}>{e.text}</div>
                    : <div className="text-stone-600 italic">{caseEventText(e)}</div>}
                </div>
              ))}
            </div>
          </CaseCard>
        </div>

        {/* First on a phone, so Won / Lost is right under the header. */}
        <div className="space-y-4 order-first md:order-none">
          <CaseCard title="Outcome">
            <div className="py-2 space-y-2">
              {isOpenStatus && (
                <>
                  <button onClick={() => setModal('win')} disabled={busy} className={`${btn} w-full bg-brand-600 hover:bg-brand-700 text-white`}>
                    <CheckCircle2 size={14}/> Won — send it on
                  </button>
                  <div className={`grid gap-2 ${isService && !isAdmin ? 'grid-cols-1' : 'grid-cols-2'}`}>
                    <button onClick={() => setModal('lost')} disabled={busy} className={`${btn} border border-stone-200 hover:bg-stone-50 text-stone-700`}>Lost</button>
                    {(!isService || isAdmin) && (
                      <button onClick={() => setModal('close')} disabled={busy || !closable}
                        title={closable ? 'Nothing to sell — move it to the Archive' : 'Critical cases can’t be closed — mark them Won or Lost'}
                        className={`${btn} border border-stone-200 hover:bg-stone-50 text-stone-700 disabled:hover:bg-white disabled:cursor-not-allowed`}>Close</button>
                    )}
                  </div>
                  {!isService && !closable && !isAdmin && (
                    <div className="text-[11px] text-stone-500">Critical{c.repeatCritical ? ' (repeat)' : ''} — work it to Won or Lost; it can’t be closed.</div>
                  )}
                  {status === 'new' && (
                    <button onClick={() => run(onStartWorking)} disabled={busy} className={`${btn} w-full border border-stone-200 hover:bg-stone-50 text-stone-700`}>Start working</button>
                  )}
                </>
              )}

              {o.result === 'won' && (
                <div className="text-sm space-y-1">
                  <div className="font-semibold text-stone-900">Won — {wonToLabel(o.tier, o.destinationName)}</div>
                  <div className="text-xs text-stone-500">{fmtWhen(o.sentAt)} by {who(o.sentBy)}</div>
                  {o.message && <div className="text-xs text-stone-700 whitespace-pre-wrap bg-stone-50 border border-stone-100 rounded px-2 py-1.5">{o.message}</div>}
                  <HandoffEmailState email={o.email}/>
                  {o.email && o.email.status !== 'sent' && o.email.status !== 'pending' && (
                    <div className="flex gap-2 flex-wrap pt-1">
                      <button onClick={() => run(onResend)} disabled={busy} className={`${btn} bg-brand-600 hover:bg-brand-700 text-white`}><Send size={13}/> Send again</button>
                      {o.email.reason === 'no-recipients' && <button onClick={onOpenSettings} className={`${btn} border border-stone-200 hover:bg-stone-50 text-stone-700`}>Settings</button>}
                    </div>
                  )}
                  {o.email && o.email.status === 'sent' && (
                    <button onClick={() => run(onResend)} disabled={busy} className="text-xs font-semibold text-brand-700 hover:underline">Send the email again</button>
                  )}
                </div>
              )}
              {status === 'sent' && (
                <div className="pt-2 border-t border-stone-100 space-y-2">
                  <div className="text-xs text-stone-500 leading-relaxed">
                    Waiting for a work order on <span className="font-mono">{c.serial}</span>. The daily WIP report completes this case on its own when one opens;
                    you can also confirm it here.
                  </div>
                  <FollowUpChip c={c} settings={settings} wipReceivedAt={wipReceivedAt}/>
                  {c.followUp && (c.followUp.bumps || c.followUp.escalatedAt) && (
                    <div className="text-[11px] text-stone-500">
                      {c.followUp.bumps ? `${c.followUp.bumps} reminder${c.followUp.bumps === 1 ? '' : 's'} sent, last ${fmtWhen(c.followUp.lastBumpAt)}. ` : ''}
                      {c.followUp.escalatedAt ? `Escalated ${fmtWhen(c.followUp.escalatedAt)} — reopen it and record what happened once you know.` : ''}
                    </div>
                  )}
                  <button onClick={() => setModal('wo')} disabled={busy} className={`${btn} w-full border border-stone-200 hover:bg-stone-50 text-stone-700`}>Work order opened</button>
                </div>
              )}
              {c.workOrder && (
                <div className="text-sm"><span className="text-stone-500">Work order</span> <span className="font-mono font-semibold">{c.workOrder.number || '—'}</span>
                  <div className="text-xs text-stone-500">{c.workOrder.source === 'wip'
                    ? `from the WIP report${c.workOrder.openedOn ? ` · opened ${fmtDay(c.workOrder.openedOn)}` : ''}${c.workOrder.kind ? ` · ${c.workOrder.kind === 'field' ? 'field' : 'shop'}${c.workOrder.branch ? ` (${c.workOrder.branch})` : ''}` : ''}`
                    : `confirmed ${fmtWhen(c.workOrder.confirmedAt)} by ${who(c.workOrder.confirmedBy)}`}</div></div>
              )}
              {o.result === 'lost' && status === 'lost' && (
                <div className="text-sm"><div className="font-semibold text-stone-900">Lost — {o.reason}</div>
                  {o.note && <div className="text-xs text-stone-600 whitespace-pre-wrap">{o.note}</div>}
                  <div className="text-xs text-stone-500">{fmtWhen(o.at)} by {who(o.by)}</div></div>
              )}
              {status === 'closed' && c.closure && (
                <div className="text-sm"><div className="font-semibold text-stone-900">Closed — {c.closure.reason}</div>
                  {c.closure.auto && <div className="text-xs text-stone-500">Filed automatically (before Nov 19, non-critical codes went straight to the Archive). Reopen to work it.</div>}
                  {c.closure.note && <div className="text-xs text-stone-600 whitespace-pre-wrap">{c.closure.note}</div>}
                  {!c.closure.auto && <div className="text-xs text-stone-500">{fmtWhen(c.closure.at)} by {who(c.closure.by)}</div>}</div>
              )}
              {/* Admins close any case at any time (Erin, Dec 7). */}
              {!isOpenStatus && isAdmin && closable && (
                <button onClick={() => setModal('close')} disabled={busy} className={`${btn} w-full border border-stone-200 hover:bg-stone-50 text-stone-700`}>
                  <Archive size={14}/> Close (admin)
                </button>
              )}
              {!isOpenStatus && (
                <button onClick={() => run(onReopen)} disabled={busy} className="text-xs font-semibold text-stone-600 hover:text-stone-900 flex items-center gap-1 pt-1">
                  <RotateCcw size={12}/> Reopen (back to Working)
                </button>
              )}
            </div>
          </CaseCard>

          {/* Call log (Nov 20, Erin): right under Outcome. */}
          <CaseCard title="Call log" action={calls ? <span className="text-[11px] text-stone-500">{calls} call{calls === 1 ? '' : 's'}</span> : null}>
            <div className="py-2 space-y-2">
              <div className="text-xs font-semibold text-stone-600 flex items-center gap-1"><Phone size={12}/> I called —</div>
              <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="Call result">
                {CALL_RESULTS.map(r => (
                  <button key={r} type="button" role="radio" aria-checked={callResult === r} onClick={() => setCallResult(callResult === r ? '' : r)}
                    className={`px-2 py-1.5 rounded-md text-xs font-semibold border text-center ${callResult === r ? 'bg-stone-900 text-white border-stone-900' : 'bg-white text-stone-600 border-stone-200 hover:bg-stone-50'}`}>{r}</button>
                ))}
              </div>
              <textarea value={callNote} onChange={e => setCallNote(e.target.value)} rows={2} aria-label="Call notes"
                placeholder="Notes from the call (optional)"
                className="w-full px-3 py-2 border border-stone-200 rounded-md text-sm bg-white"/>
              <button onClick={logCall} disabled={busy || !callResult}
                className={`${btn} w-full bg-brand-600 hover:bg-brand-700 disabled:bg-stone-300 text-white`}><Phone size={13}/> Log call</button>
              {status === 'new' && <div className="text-[11px] text-stone-500">Logging a call moves the case to Working.</div>}
            </div>
            {callLog.length > 0 && (
              <div className="divide-y divide-stone-100 border-t border-stone-100">
                {callLog.slice(0, 5).map(n => (
                  <div key={n.id} className="py-2 text-sm">
                    <div className="font-semibold text-stone-900">{n.call.result}</div>
                    <div className="text-[11px] text-stone-500">{fmtWhen(n.at)} · {who(n.by)}</div>
                    {n.text && <div className="text-xs text-stone-700 whitespace-pre-wrap mt-0.5">{n.text}</div>}
                  </div>
                ))}
                {callLog.length > 5 && <div className="py-2 text-[11px] text-stone-500">{callLog.length - 5} earlier call{callLog.length - 5 === 1 ? '' : 's'} in Notes &amp; activity.</div>}
              </div>
            )}
          </CaseCard>
        </div>
      </div>

      {modal === 'win' && (
        <WinCaseModal c={c} destinations={destinations} onOpenSettings={onOpenSettings}
          onCancel={() => setModal(null)}
          onSend={async (args) => { if (await run(() => onWin(args))) setModal(null); }}/>
      )}
      {modal === 'lost' && (
        <CaseReasonModal title="Lost" subtitle="The customer didn’t take the service. Moves the case to the Archive." reasons={lostReasonsFor(c)}
          onCancel={() => setModal(null)}
          onSave={async (args) => { if (await run(() => onLose(args))) setModal(null); }}/>
      )}
      {modal === 'close' && (
        <CaseReasonModal title="Close the case" subtitle="Nothing to sell here. Moves the case to the Archive."
          reasons={isService ? CLOSE_REASONS.filter(r => r !== 'Code cleared on its own') : CLOSE_REASONS}
          onCancel={() => setModal(null)}
          onSave={async (args) => { if (await run(() => onCloseCase(args))) setModal(null); }}/>
      )}
      {modal === 'wo' && (
        <WorkOrderModal serial={c.serial} onCancel={() => setModal(null)}
          onSave={async (args) => { if (await run(() => onConfirmWorkOrder(args))) setModal(null); }}/>
      )}
    </div>
  );
}

function HandoffEmailState({ email }) {
  if (!email) return null;
  if (email.status === 'pending') return <div className="text-xs text-stone-500">Sending the email…</div>;
  if (email.status === 'sent') return (
    <div className="text-xs text-emerald-700"><CheckCircle2 size={11} className="inline -mt-0.5 mr-1"/>
      Emailed {(email.to || []).join(', ')}{(email.cc || []).length ? `, cc ${email.cc.join(', ')}` : ''} · {fmtWhen(email.at)}</div>
  );
  const why = email.reason === 'no-recipients' ? `${email.destination || 'That destination'} has no one to email yet.`
    : email.reason === 'no-destination' ? 'That destination was removed from Telematics Settings.'
    : 'The email didn’t send.';
  return <div className="text-xs text-rose-700"><AlertCircle size={11} className="inline -mt-0.5 mr-1"/>Not emailed. {why}</div>;
}

function WinCaseModal({ c, destinations = [], onSend, onCancel, onOpenSettings }) {
  const [tierId, setTierId] = useState('field');
  const [destId, setDestId] = useState(() => (suggestedDestination('field', c.branch, destinations) || {}).id || '');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const options = destinationsForTier(tierId, destinations);
  const dest = options.find(d => d.id === destId) || null;
  const rec = dest ? resolveRecipients(dest) : { to: [], cc: [] };
  const pickTier = (id) => { setTierId(id); setDestId((suggestedDestination(id, c.branch, destinations) || {}).id || ''); };
  const send = async () => { setBusy(true); try { await onSend({ tierId, destination: dest, message }); } finally { setBusy(false); } };
  const tier = winTier(tierId);
  return (
    <ModalShell label="Won" icon={CheckCircle2} accent={TELEMATICS_ACCENT} onCancel={() => { if (!busy) onCancel(); }}
      title="Won — where does it go?" subtitle={`${caseCustomerName(c) || 'This customer'} · ${[c.model, c.serial].filter(Boolean).join(' ')}`}
      footer={<>
        <button onClick={onCancel} disabled={busy} className="px-3 py-2 text-sm text-stone-600 hover:text-stone-900 font-medium">Cancel</button>
        <button onClick={send} disabled={busy || !dest || !rec.to.length}
          className="px-4 py-2 bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-sm font-semibold rounded-md flex items-center gap-2">
          <Send size={14}/> {busy ? 'Sending…' : dest ? `Send to ${dest.name}` : 'Send'}
        </button>
      </>}>
      <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Won to">
        {WIN_TIERS.map(t => {
          const Icon = WIN_TIER_ICON[t.id];
          const on = tierId === t.id;
          return (
            <button key={t.id} type="button" role="radio" aria-checked={on} onClick={() => pickTier(t.id)}
              className={`p-3 rounded-md border text-left ${on ? 'border-brand-600 ring-2 ring-brand-500/30 bg-orange-50' : 'border-stone-200 hover:bg-stone-50'}`}>
              <Icon size={16} className={on ? 'text-brand-700' : 'text-stone-500'}/>
              <div className="text-sm font-semibold text-stone-900 mt-1">{t.label}</div>
            </button>
          );
        })}
      </div>
      {options.length === 0 ? (
        <div className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
          No {DESTINATION_KINDS.find(k => k.id === tier.destKind).label} destinations yet.{' '}
          <button onClick={onOpenSettings} className="font-semibold underline">Add one in Telematics Settings</button>.
        </div>
      ) : (
        <label className="block">
          <span className="text-xs font-semibold text-stone-600">Send to</span>
          <select value={destId} onChange={e => setDestId(e.target.value)}
            className="mt-1 w-full px-3 py-2 border border-stone-200 rounded-md text-sm bg-white">
            {options.map(d => <option key={d.id} value={d.id}>{d.name}{d.branch && d.branch === c.branch ? ' (this branch)' : ''}</option>)}
          </select>
        </label>
      )}
      {dest && (
        <div className="text-xs bg-stone-50 border border-stone-200 rounded-md px-3 py-2 space-y-0.5">
          {rec.to.length ? <>
            <div><span className="text-stone-500">To:</span> {rec.to.join(', ')}</div>
            {rec.cc.length > 0 && <div><span className="text-stone-500">Cc:</span> {rec.cc.join(', ')}</div>}
            {rec.promotedCc && <div className="text-stone-500">No one is set as To, so it goes To the CC.</div>}
          </> : <div className="text-rose-700">{dest.name} has no one to email. <button onClick={onOpenSettings} className="font-semibold underline">Add people</button>.</div>}
        </div>
      )}
      <label className="block">
        <span className="text-xs font-semibold text-stone-600">Message for {dest ? dest.name : 'them'}</span>
        <textarea value={message} onChange={e => setMessage(e.target.value)} rows={3}
          placeholder="What the customer said, when they’re available… Your last few call notes are included too."
          className="mt-1 w-full px-3 py-2 border border-stone-200 rounded-md text-sm bg-white"/>
      </label>
      <div className="text-[11px] text-stone-500">
        {tier.needsWorkOrder
          ? 'The case moves to Sent On until a work order opens on this serial number.'
          : 'Parts wins are complete once sent — there’s no work order to wait for.'}
      </div>
    </ModalShell>
  );
}

function CaseReasonModal({ title, subtitle, reasons, onSave, onCancel }) {
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!reason) return setErr('Pick a reason.');
    if (reason === 'Other' && !note.trim()) return setErr('Say why in the note.');
    setBusy(true); try { await onSave({ reason, note }); } finally { setBusy(false); }
  };
  return (
    <ModalShell label={title} icon={X} accent={{ soft: 'bg-stone-100', text: 'text-stone-600' }} wide={false}
      onCancel={() => { if (!busy) onCancel(); }} title={title} subtitle={subtitle}
      footer={<>
        <button onClick={onCancel} disabled={busy} className="px-3 py-2 text-sm text-stone-600 hover:text-stone-900 font-medium">Cancel</button>
        <button onClick={save} disabled={busy} className="px-4 py-2 bg-stone-900 hover:bg-stone-800 disabled:opacity-60 text-white text-sm font-semibold rounded-md">{busy ? 'Saving…' : 'Save'}</button>
      </>}>
      <div className="space-y-1.5" role="radiogroup" aria-label="Reason">
        {reasons.map(r => (
          <label key={r} className="flex items-center gap-2 text-sm cursor-pointer">
            <input type="radio" name="case-reason" checked={reason === r} onChange={() => { setReason(r); setErr(''); }}/> {r}
          </label>
        ))}
      </div>
      <textarea value={note} onChange={e => setNote(e.target.value)} rows={2} placeholder="Note (optional)"
        className="w-full px-3 py-2 border border-stone-200 rounded-md text-sm bg-white"/>
      {err && <div className="text-xs text-rose-600">{err}</div>}
    </ModalShell>
  );
}

function WorkOrderModal({ serial, onSave, onCancel }) {
  const [wo, setWo] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <ModalShell label="Work order opened" icon={ClipboardList} accent={{ soft: 'bg-emerald-50', text: 'text-emerald-700' }} wide={false}
      onCancel={() => { if (!busy) onCancel(); }} title="Work order opened"
      subtitle={<>Service opened a work order on <span className="font-mono">{serial}</span>. Moves the case to Completed.</>}
      footer={<>
        <button onClick={onCancel} disabled={busy} className="px-3 py-2 text-sm text-stone-600 hover:text-stone-900 font-medium">Cancel</button>
        <button onClick={async () => { setBusy(true); try { await onSave({ workOrder: wo }); } finally { setBusy(false); } }} disabled={busy}
          className="px-4 py-2 bg-stone-900 hover:bg-stone-800 disabled:opacity-60 text-white text-sm font-semibold rounded-md">{busy ? 'Saving…' : 'Confirm'}</button>
      </>}>
      <input value={wo} onChange={e => setWo(e.target.value)} placeholder="Work order number, e.g. M1063768 (optional)"
        className="w-full px-3 py-2 border border-stone-200 rounded-md text-sm bg-white font-mono"/>
    </ModalShell>
  );
}

/* ===================== TELEMATICS — DASHBOARD ===================== */
// "How are we doing" for Tanner, Scott and Carter (phase 2 of the discovery
// call). Every figure comes from src/lib/telematicsStats.js (pure, tested).
// Colours: code levels keep the board's red / blue / grey; everything else is
// one validated series blue, plus orange for "won" on the weekly trend
// (dataviz palette slots 1–2, checked with validate_palette.js).
const VIZ = { s1: '#2a78d6', s2: '#eb6834', grid: '#e7e5e4', axis: '#78716c', ink: '#1c1917' };
const VIZ_LEVEL = { critical: '#e11d48', noncritical: '#2563eb', ignore: '#78716c' };
const vizTip = { contentStyle: { fontSize: 12, border: '1px solid #e7e5e4', borderRadius: 6, padding: '6px 10px' }, labelStyle: { fontWeight: 600, color: '#1c1917' }, cursor: { fill: '#fafaf9' } };
const axisTick = { fontSize: 10, fill: VIZ.axis };

function VizLegend({ items }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 mb-2 text-xs text-stone-600">
      {items.map(i => (
        <span key={i.label} className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm" style={{ background: i.color }} aria-hidden="true"/>{i.label}
        </span>
      ))}
    </div>
  );
}

function VizTable({ cols, rows, empty = 'Nothing yet.' }) {
  if (!rows.length) return <div className="text-xs text-stone-400 py-3">{empty}</div>;
  return (
    <div className="overflow-x-auto -mx-1">
      <table className="w-full text-sm">
        <thead><tr className="text-[10px] uppercase tracking-widest text-stone-500">
          {cols.map(c => <th key={c.key} className={`px-1 py-1.5 font-semibold ${c.right ? 'text-right' : 'text-left'}`}>{c.label}</th>)}
        </tr></thead>
        <tbody className="divide-y divide-stone-100">
          {rows.map((r, i) => (
            <tr key={i}>
              {cols.map(c => <td key={c.key} className={`px-1 py-1.5 ${c.right ? 'text-right font-mono text-xs' : ''} ${c.mono ? 'font-mono text-xs' : ''}`}>{c.render ? c.render(r) : r[c.key]}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Service Due by interval: how many came due, won, and the work orders.
function ServiceIntervalsCard({ rows }) {
  return (
    <ChartCard title="Service due by interval" subtitle="Bobcat’s maintenance reminders, by the hour mark">
      <VizTable rows={rows} empty="No service due cases in this period." cols={[
        { key: 'label', label: 'Interval' },
        { key: 'cases', label: 'Cases', right: true },
        { key: 'won', label: 'Won', right: true },
        { key: 'winRate', label: 'Win rate', right: true, render: r => formatPct(r.winRate) },
        { key: 'workOrders', label: 'Work orders', right: true }
      ]}/>
    </ChartCard>
  );
}

function TelematicsDashboardView({ cases, error, codesById = {}, branches = [] }) {
  const [period, setPeriod] = useState('90');
  const [branch, setBranch] = useState('All');
  const [kind, setKind] = useState('all');   // Fault codes / Service due / both (Nov 19)
  const all = cases || [];
  const scoped = useMemo(() => ofKind(all, kind).filter(c => branch === 'All' || (branch === 'No branch' ? !c.branch : c.branch === branch)), [all, branch, kind]);
  const list = useMemo(() => scoped.filter(c => inPeriod(c, period)), [scoped, period]);
  const s = useMemo(() => summary(list), [list]);
  const outcomes = useMemo(() => outcomeBreakdown(list), [list]);
  const codes = useMemo(() => topCodes(list, codesById, 10), [list, codesById]);
  const levels = useMemo(() => levelCounts(list, codesById), [list, codesById]);
  const machines = useMemo(() => topMachines(list, 10), [list]);
  const breaks = useMemo(() => serialBreaks(list, 10), [list]);
  const branchRows = useMemo(() => byBranch(list, branches), [list, branches]);
  const dests = useMemo(() => byDestination(list), [list]);
  const lost = useMemo(() => lostReasons(list), [list]);
  const weeks = useMemo(() => weekly(scoped, 12), [scoped]);
  const intervals = useMemo(() => topIntervals(list), [list]);
  const showCodes = kind !== 'service', showService = kind !== 'fault';

  if (error) return <div className="max-w-2xl px-4 py-3 bg-rose-50 border border-rose-200 rounded-lg text-sm text-rose-800">The report couldn’t load the cases ({error}).</div>;
  if (cases === null) return <div className="text-sm text-stone-500 py-8">Loading…</div>;

  const periodLabel = PERIODS.find(p => p.id === period).label.toLowerCase();
  const barH = (n) => Math.max(120, n * 30 + 20);

  return (
    <div className="space-y-4">
      {/* Filters — one row, above everything they change */}
      <div className="flex flex-wrap items-center gap-2">
        <select value={period} onChange={e => setPeriod(e.target.value)} aria-label="Period"
          className="px-3 py-1.5 border border-stone-200 rounded-md text-sm bg-white font-semibold text-stone-700">
          {PERIODS.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
        </select>
        <select value={kind} onChange={e => setKind(e.target.value)} aria-label="Which cases"
          className="px-3 py-1.5 border border-stone-200 rounded-md text-sm bg-white font-semibold text-stone-700">
          {REPORT_KINDS.map(k => <option key={k.id} value={k.id}>{k.label}</option>)}
        </select>
        <select value={branch} onChange={e => setBranch(e.target.value)} aria-label="Branch"
          className="px-3 py-1.5 border border-stone-200 rounded-md text-sm bg-white font-semibold text-stone-700">
          <option value="All">All branches</option>
          {branches.map(b => <option key={b} value={b}>{b}</option>)}
          <option value="No branch">No branch</option>
        </select>
        <span className="text-xs text-stone-500">{s.cases} case{s.cases === 1 ? '' : 's'} created in the {periodLabel}</span>
      </div>

      {!all.length ? (
        <div className="text-center py-16 border border-dashed border-stone-200 rounded-lg bg-white text-sm text-stone-500">
          No cases yet — the report fills in as Bobcat’s fault code and service due emails arrive and Carter works them.
        </div>
      ) : (
      <>
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
        <KpiCard label="Cases" value={s.cases} subtitle={`${s.open} still New / Working`}/>
        <KpiCard label="Win rate" value={formatPct(s.winRate)} subtitle={s.won + s.lost ? `${s.won} won · ${s.lost} lost` : 'nothing decided yet'}/>
        <KpiCard label="Work orders opened" value={formatPct(s.workOrderRate)} subtitle={s.fieldShopWins ? `${s.workOrders} of ${s.fieldShopWins} field / shop wins` : 'no field / shop wins yet'}/>
        <KpiCard label="First response" value={formatHours(s.medianFirstResponseHours)} subtitle={s.firstResponseCount ? 'median, email in → first action' : 'no responses yet'}/>
        <KpiCard label="Win → work order" value={formatDays(s.medianDaysToWorkOrder)} subtitle={s.workOrderTimingCount ? `median of ${s.workOrderTimingCount}` : 'no work orders yet'}/>
        <KpiCard label="Waiting on service" value={s.waitingOnService} subtitle={`${s.reminders} reminder${s.reminders === 1 ? '' : 's'} · ${s.escalated} escalated`} accent={s.escalated ? 'bad' : null}/>
      </div>

      <ChartCard title="Cases and wins per week" subtitle={`Last 12 weeks${branch !== 'All' ? ` · ${branch}` : ''}`}>
        <VizLegend items={[{ label: 'New cases', color: VIZ.s1 }, { label: 'Won', color: VIZ.s2 }]}/>
        <ResponsiveContainer width="100%" height={220}>
          <LineChart data={weeks} margin={{ top: 5, right: 12, bottom: 5, left: -16 }}>
            <CartesianGrid stroke={VIZ.grid} vertical={false}/>
            <XAxis dataKey="label" tick={axisTick} tickLine={false} axisLine={{ stroke: VIZ.grid }}/>
            <YAxis tick={axisTick} allowDecimals={false} tickLine={false} axisLine={false}/>
            <Tooltip {...vizTip} cursor={{ stroke: VIZ.axis, strokeDasharray: '3 3' }} labelFormatter={(l) => `Week of ${l}`}/>
            <Line type="monotone" dataKey="cases" name="New cases" stroke={VIZ.s1} strokeWidth={2} dot={{ r: 4, fill: VIZ.s1, strokeWidth: 2, stroke: '#fff' }} activeDot={{ r: 5, fill: VIZ.s1, stroke: '#fff', strokeWidth: 2 }}/>
            <Line type="monotone" dataKey="won" name="Won" stroke={VIZ.s2} strokeWidth={2} dot={{ r: 4, fill: VIZ.s2, strokeWidth: 2, stroke: '#fff' }} activeDot={{ r: 5, fill: VIZ.s2, stroke: '#fff', strokeWidth: 2 }}/>
          </LineChart>
        </ResponsiveContainer>
      </ChartCard>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {showService && !showCodes && (
          <ServiceIntervalsCard rows={intervals}/>
        )}
        {showCodes && (
        <ChartCard title="Most common codes" subtitle={`Top ${codes.length} by cases · coloured by the Code List`}>
          <VizLegend items={[
            { label: `Critical (${levels.critical})`, color: VIZ_LEVEL.critical },
            { label: `Non-critical (${levels.noncritical})`, color: VIZ_LEVEL.noncritical },
            { label: `Ignore (${levels.ignore})`, color: VIZ_LEVEL.ignore }
          ]}/>
          {codes.length ? (
            <ResponsiveContainer width="100%" height={barH(codes.length)}>
              <BarChart data={codes} layout="vertical" margin={{ top: 0, right: 16, bottom: 0, left: 0 }} barCategoryGap={4}>
                <CartesianGrid stroke={VIZ.grid} horizontal={false}/>
                <XAxis type="number" tick={axisTick} allowDecimals={false} tickLine={false} axisLine={false}/>
                <YAxis type="category" dataKey="code" width={86} tick={{ ...axisTick, fontFamily: 'ui-monospace, monospace' }} tickLine={false} axisLine={false}/>
                <Tooltip {...vizTip} formatter={(v, k, p) => [`${v} cases · ${p.payload.alerts} alerts · ${p.payload.won} won`, `${p.payload.summary} (${codeLevelLabel(p.payload.level)})`]}/>
                <Bar dataKey="cases" radius={[0, 4, 4, 0]}>
                  {codes.map(c => <Cell key={c.code} fill={VIZ_LEVEL[c.level] || VIZ_LEVEL.critical}/>)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          ) : <div className="text-xs text-stone-400 py-3">No codes in this period.</div>}
        </ChartCard>
        )}

        <ChartCard title="How cases end" subtitle={`Cases created in the ${periodLabel}`}>
          <ResponsiveContainer width="100%" height={barH(outcomes.length)}>
            <BarChart data={outcomes} layout="vertical" margin={{ top: 0, right: 16, bottom: 0, left: 0 }} barCategoryGap={4}>
              <CartesianGrid stroke={VIZ.grid} horizontal={false}/>
              <XAxis type="number" tick={axisTick} allowDecimals={false} tickLine={false} axisLine={false}/>
              <YAxis type="category" dataKey="label" width={150} tick={axisTick} tickLine={false} axisLine={false}/>
              <Tooltip {...vizTip} formatter={(v) => [v, 'Cases']}/>
              <Bar dataKey="count" fill={VIZ.s1} radius={[0, 4, 4, 0]}/>
            </BarChart>
          </ResponsiveContainer>
          {lost.length > 0 && (
            <div className="mt-3 pt-3 border-t border-stone-100">
              <div className="text-[10px] uppercase tracking-widest font-semibold text-stone-500 mb-1">Why we lost</div>
              <VizTable cols={[{ key: 'reason', label: 'Reason' }, { key: 'count', label: 'Cases', right: true }]} rows={lost}/>
            </div>
          )}
        </ChartCard>
      </div>

      {showService && showCodes && <ServiceIntervalsCard rows={intervals}/>}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <ChartCard title="Machines that come up most" subtitle="Cases by model">
          {machines.length ? (
            <ResponsiveContainer width="100%" height={barH(machines.length)}>
              <BarChart data={machines} layout="vertical" margin={{ top: 0, right: 16, bottom: 0, left: 0 }} barCategoryGap={4}>
                <CartesianGrid stroke={VIZ.grid} horizontal={false}/>
                <XAxis type="number" tick={axisTick} allowDecimals={false} tickLine={false} axisLine={false}/>
                <YAxis type="category" dataKey="model" width={86} tick={axisTick} tickLine={false} axisLine={false}/>
                <Tooltip {...vizTip} formatter={(v, k, p) => [`${v} cases · ${p.payload.won} won · ${p.payload.workOrders} work orders`, `Most common code: ${p.payload.topCode || '—'}`]}/>
                <Bar dataKey="cases" fill={VIZ.s1} radius={[0, 4, 4, 0]}/>
              </BarChart>
            </ResponsiveContainer>
          ) : <div className="text-xs text-stone-400 py-3">No machines in this period.</div>}
        </ChartCard>

        <ChartCard title="By model and serial break" subtitle="First four characters of the serial number">
          <VizTable rows={breaks} cols={[
            { key: 'model', label: 'Model' },
            { key: 'prefix', label: 'Serial', mono: true },
            { key: 'machines', label: 'Machines', right: true },
            { key: 'cases', label: 'Cases', right: true },
            ...(showCodes ? [{ key: 'topCode', label: 'Top code', mono: true }] : [])
          ]}/>
        </ChartCard>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <ChartCard title="Who follows through" subtitle="Wins sent to each destination, and the work orders that followed">
          <VizTable rows={dests} empty="No wins in this period." cols={[
            { key: 'destination', label: 'Destination' },
            { key: 'wins', label: 'Wins', right: true },
            { key: 'workOrderRate', label: 'Work orders', right: true, render: r => r.fieldShop ? `${r.workOrders}/${r.fieldShop} · ${formatPct(r.workOrderRate)}` : 'parts' },
            { key: 'medianDays', label: 'Days', right: true, render: r => r.medianDays == null ? '—' : formatDays(r.medianDays) },
            { key: 'escalated', label: 'Escalated', right: true, render: r => r.escalated ? <span className="text-rose-700 font-semibold">{r.escalated}</span> : 0 }
          ]}/>
        </ChartCard>
        <ChartCard title="By branch" subtitle="Branch from the servicing dealer on Bobcat’s email">
          <VizTable rows={branchRows} empty="No cases in this period." cols={[
            { key: 'branch', label: 'Branch' },
            { key: 'cases', label: 'Cases', right: true },
            { key: 'won', label: 'Won', right: true },
            { key: 'winRate', label: 'Win rate', right: true, render: r => formatPct(r.winRate) }
          ]}/>
        </ChartCard>
      </div>
      <div className="text-[11px] text-stone-500 leading-relaxed">
        Win rate = won ÷ (won + lost); closed cases (no action, duplicates) aren’t counted.
        Work orders opened = field and shop wins with a work order from the WIP report or confirmed by hand.
        First response = case created → the first note or status change by a person.
        Service due cases are counted the same way as fault codes, so the totals cover both unless you pick one above.
      </div>
      </>
      )}
    </div>
  );
}

/* ===================== TELEMATICS — SETTINGS ===================== */
// Destinations: who a win is emailed to. Edited as a draft and saved together.
// Up to four people each; To or CC (Sean, discovery call).
const newDestinationId = () => `d_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const toDraft = (list) => (list || []).map(d => ({
  id: d.id, kind: d.kind, name: d.name || '', branch: d.branch || '',
  people: [...(d.to || []).map(p => ({ ...p, role: 'to' })), ...(d.cc || []).map(p => ({ ...p, role: 'cc' }))]
}));
const fromDraft = (list) => list.map(d => ({
  id: d.id, kind: d.kind, name: d.name.trim(), branch: d.branch,
  to: d.people.filter(p => p.role === 'to' && (p.email || p.name)).map(p => ({ name: (p.name || '').trim(), email: (p.email || '').trim() })),
  cc: d.people.filter(p => p.role === 'cc' && (p.email || p.name)).map(p => ({ name: (p.name || '').trim(), email: (p.email || '').trim() }))
}));

function TelematicsSettingsView({ settings, error, isAdmin, branches = [], onSave, wipStatus = null, cases = [], onCloseServiced = null }) {
  const saved = settings && Array.isArray(settings.destinations) ? settings.destinations : [];
  const [draft, setDraft] = useState(() => toDraft(saved));
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  // Follow the live doc until the user starts editing.
  useEffect(() => { if (!dirty) setDraft(toDraft(saved)); }, [settings]);   // eslint-disable-line react-hooks/exhaustive-deps

  if (error) {
    return (
      <div className="max-w-2xl px-4 py-3 bg-rose-50 border border-rose-200 rounded-lg text-sm text-rose-800 flex gap-2">
        <AlertCircle size={16} className="shrink-0 mt-0.5"/>
        <div>Telematics settings couldn’t be loaded{error === 'permission-denied' ? ' (permission denied)' : ''}.
          {isAdmin ? <> Run <code className="font-mono text-xs bg-white px-1 rounded">firebase deploy --only firestore:rules</code>, then reload.</> : ' Ask an admin.'}</div>
      </div>
    );
  }
  if (settings === undefined) return <div className="text-sm text-stone-500 py-8">Loading…</div>;

  const edit = (fn) => { setDraft(d => fn(d.map(x => ({ ...x, people: x.people.map(p => ({ ...p })) })))); setDirty(true); };
  const setDest = (id, k, v) => edit(d => d.map(x => x.id === id ? { ...x, [k]: v } : x));
  const setPerson = (id, i, k, v) => edit(d => d.map(x => x.id === id ? { ...x, people: x.people.map((p, j) => j === i ? { ...p, [k]: v } : p) } : x));
  const addPerson = (id) => edit(d => d.map(x => x.id === id && x.people.length < MAX_DESTINATION_RECIPIENTS
    ? { ...x, people: [...x.people, { name: '', email: '', role: x.people.some(p => p.role === 'to') ? 'cc' : 'to' }] } : x));
  const removePerson = (id, i) => edit(d => d.map(x => x.id === id ? { ...x, people: x.people.filter((_, j) => j !== i) } : x));
  const addDest = (kind) => edit(d => [...d, { id: newDestinationId(), kind, name: '', branch: '', people: [{ name: '', email: '', role: 'to' }] }]);
  const removeDest = (id) => { if (window.confirm('Remove this destination? Cases already sent there keep their history.')) edit(d => d.filter(x => x.id !== id)); };
  const out = fromDraft(draft);
  const problems = Object.fromEntries(out.map(d => [d.id, destinationProblems(d)]));
  const blocking = out.some(d => problems[d.id].some(p => p !== 'No one to send to'));
  const save = async () => { setBusy(true); try { if (await onSave({ destinations: out })) setDirty(false); } finally { setBusy(false); } };
  const loadSheet = async () => { setBusy(true); try { await onSave({ destinations: TELEMATICS_SEED_DESTINATIONS }); setDirty(false); } finally { setBusy(false); } };

  const extras = (
    <>
      <WipReportCard settings={settings} wipStatus={wipStatus} onSave={onSave}/>
      {isAdmin && onCloseServiced && <ServicedCleanupCard cases={cases} wipStatus={wipStatus} onClose={onCloseServiced}/>}
      <RepeatCodesCard settings={settings} onSave={onSave}/>
      <FollowUpSettingsCard settings={settings} onSave={onSave}/>
    </>
  );

  if (!saved.length && !draft.length) {
    return (
      <div className="max-w-4xl space-y-6">
      <div className="max-w-2xl text-center py-12 border border-dashed border-stone-200 rounded-lg bg-white px-6">
        <Send size={26} className="mx-auto text-stone-300 mb-3"/>
        <div className="text-sm font-semibold text-stone-800">No destinations yet</div>
        <div className="text-xs text-stone-500 mt-1 leading-relaxed">
          Load the {TELEMATICS_SEED_DESTINATIONS.length} from Tanner’s CRM contact sheet — Service and Parts for each branch, plus an
          empty Field Service to fill in. Two misspelled addresses (<span className="font-mono">bobctofindy.com</span>) were corrected to bobcatofindy.com.
        </div>
        <div className="mt-4 flex justify-center gap-2 flex-wrap">
          <button onClick={loadSheet} disabled={busy}
            className="px-3 py-2 bg-brand-600 hover:bg-brand-700 disabled:opacity-60 text-white text-sm font-semibold rounded-md">
            {busy ? 'Loading…' : 'Load contact sheet'}
          </button>
          <button onClick={() => addDest('field')} className="px-3 py-2 border border-stone-200 hover:bg-stone-50 text-sm font-semibold rounded-md text-stone-700">Start from scratch</button>
        </div>
      </div>
      {extras}
      </div>
    );
  }

  return (
    <div className="max-w-4xl space-y-6 pb-20">
      <div className="text-xs text-stone-600 bg-stone-100 border border-stone-200 rounded-lg px-3.5 py-3 leading-relaxed">
        When Carter wins a case he picks a destination and these people get the hand-off email. They don’t need an LMT account.
        Up to {MAX_DESTINATION_RECIPIENTS} people each. If a destination has only CCs, the email goes To them.
      </div>
      <h3 className="text-base font-bold text-stone-900 pt-1">Destinations</h3>
      {DESTINATION_KINDS.map(kind => (
        <section key={kind.id} className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-stone-900">{kind.label}</h3>
            <button onClick={() => addDest(kind.id)} className="text-xs font-semibold text-brand-700 hover:underline flex items-center gap-1"><Plus size={12}/> Add {kind.label} destination</button>
          </div>
          {draft.filter(d => d.kind === kind.id).length === 0 && <div className="text-xs text-stone-400">None yet.</div>}
          {draft.filter(d => d.kind === kind.id).map(d => (
            <div key={d.id} className="bg-white border border-stone-200 rounded-lg p-3 space-y-2">
              <div className="flex flex-col sm:flex-row gap-2">
                <input value={d.name} onChange={e => setDest(d.id, 'name', e.target.value)} placeholder="Name, e.g. Anderson Service" aria-label="Destination name"
                  className="flex-1 px-3 py-1.5 border border-stone-200 rounded-md text-sm font-semibold"/>
                <select value={d.branch} onChange={e => setDest(d.id, 'branch', e.target.value)} aria-label="Branch"
                  className="sm:w-44 px-3 py-1.5 border border-stone-200 rounded-md text-sm bg-white">
                  <option value="">Any branch</option>
                  {branches.map(b => <option key={b} value={b}>{b}</option>)}
                </select>
                <button onClick={() => removeDest(d.id)} className="text-stone-400 hover:text-rose-600 p-1 self-end sm:self-center" title="Remove destination"><Trash2 size={14}/></button>
              </div>
              {d.people.map((p, i) => (
                <div key={i} className="flex flex-col sm:flex-row gap-2 sm:items-center">
                  <select value={p.role} onChange={e => setPerson(d.id, i, 'role', e.target.value)} aria-label="To or CC"
                    className="sm:w-20 px-2 py-1.5 border border-stone-200 rounded-md text-xs font-semibold bg-white">
                    <option value="to">To</option><option value="cc">CC</option>
                  </select>
                  <input value={p.name} onChange={e => setPerson(d.id, i, 'name', e.target.value)} placeholder="Name" aria-label="Name"
                    className="sm:w-48 px-3 py-1.5 border border-stone-200 rounded-md text-sm"/>
                  <input value={p.email} onChange={e => setPerson(d.id, i, 'email', e.target.value)} placeholder="email@bobcatofindy.com" aria-label="Email"
                    className={`flex-1 px-3 py-1.5 border rounded-md text-sm font-mono ${p.email && !isEmail(p.email) ? 'border-rose-300 bg-rose-50' : 'border-stone-200'}`}/>
                  <button onClick={() => removePerson(d.id, i)} className="text-stone-400 hover:text-rose-600 p-1 self-end sm:self-center" title="Remove"><X size={14}/></button>
                </div>
              ))}
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <button onClick={() => addPerson(d.id)} disabled={d.people.length >= MAX_DESTINATION_RECIPIENTS}
                  className="text-xs font-semibold text-stone-600 hover:text-stone-900 disabled:text-stone-300 flex items-center gap-1"><UserPlus size={12}/> Add person</button>
                {problems[d.id].length > 0 && (
                  <div className={`text-xs ${problems[d.id].every(x => x === 'No one to send to') ? 'text-amber-700' : 'text-rose-700'}`}>{problems[d.id].join(' · ')}</div>
                )}
              </div>
            </div>
          ))}
        </section>
      ))}
      {extras}
      {dirty && (
        <div className="fixed bottom-4 left-4 right-4 md:left-auto md:right-8 z-30 bg-white border border-stone-200 shadow-lg rounded-lg px-4 py-3 flex items-center gap-3">
          <div className="text-sm text-stone-700 flex-1">{blocking ? 'Fix the problems marked in red to save.' : 'Unsaved destination changes'}</div>
          <button onClick={() => { setDraft(toDraft(saved)); setDirty(false); }} className="text-sm text-stone-600 hover:text-stone-900">Discard</button>
          <button onClick={save} disabled={busy || blocking}
            className="px-4 py-2 bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-sm font-semibold rounded-md">{busy ? 'Saving…' : 'Save'}</button>
        </div>
      )}
    </div>
  );
}

// Settings → WIP report: the private address the daily WIP export emails
// (a Resend receiving address — SETUP.md §9b), who may send it, and what
// the last report did. Saved on its own.
function WipReportCard({ settings, wipStatus, onSave }) {
  const cur = (settings && settings.wip) || {};
  const [inbox, setInbox] = useState(cur.inboxAddress || '');
  const [senders, setSenders] = useState((cur.allowedSenders || []).join(', '));
  const [alertSenders, setAlertSenders] = useState((cur.alertSenders || []).join(', '));
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setInbox(cur.inboxAddress || ''); setSenders((cur.allowedSenders || []).join(', ')); setAlertSenders((cur.alertSenders || []).join(', '));
  }, [settings]);   // eslint-disable-line react-hooks/exhaustive-deps
  const split = (v) => v.split(/[\s,;]+/).map(x => x.trim()).filter(Boolean);
  const list = split(senders), alertList = split(alertSenders);
  const bad = (inbox && !isEmail(inbox)) || list.some(x => !isEmail(x)) || alertList.some(x => !isEmail(x));
  const dirty = inbox.trim() !== (cur.inboxAddress || '') || list.join(',') !== (cur.allowedSenders || []).join(',')
    || alertList.join(',') !== (cur.alertSenders || []).join(',');
  const save = async () => {
    setBusy(true);
    try {
      await onSave({ wip: { ...cur, inboxAddress: inbox.trim().toLowerCase(), allowedSenders: list.map(x => x.toLowerCase()), alertSenders: alertList.map(x => x.toLowerCase()) } });
    } finally { setBusy(false); }
  };
  const lastAlert = wipStatus && wipStatus.lastAlert;
  const good = wipStatus && wipStatus.lastGood;
  const last = wipStatus && wipStatus.lastAttempt;
  const stale = good ? (Date.now() - new Date(good.receivedAt).getTime()) > followUpSettings(settings).wipStaleHours * 3600e3 : true;
  return (
    <section className="bg-white border border-stone-200 rounded-lg p-4 space-y-3">
      <div>
        <h3 className="text-base font-bold text-stone-900">LMT inbox — WIP report and Bobcat emails</h3>
        <div className="text-xs text-stone-600 mt-0.5 leading-relaxed">
          Two things are emailed to this private address. The daily <b>WIP export</b> (a CSV): a work order on a “Sent On” case’s serial
          number, opened on or after the day it was sent, completes the case. And Bobcat’s <b>Critical Fault Code</b> and <b>Hr Service Due</b>{' '}
          emails, forwarded as they arrive — each becomes a case on Fault Codes or Service Due. Keep the address to yourselves.
        </div>
      </div>
      <div className="grid sm:grid-cols-2 gap-3">
        <label className="block"><span className="text-xs font-semibold text-stone-600">Receiving address</span>
          <input value={inbox} onChange={e => setInbox(e.target.value)} placeholder="wip-…@….resend.app"
            className={`mt-1 w-full px-3 py-2 border rounded-md text-sm font-mono ${inbox && !isEmail(inbox) ? 'border-rose-300 bg-rose-50' : 'border-stone-200'}`}/></label>
        <label className="block"><span className="text-xs font-semibold text-stone-600">Only accept the WIP report from (optional)</span>
          <input value={senders} onChange={e => setSenders(e.target.value)} placeholder="reports@berrycompaniesinc.com"
            className={`mt-1 w-full px-3 py-2 border rounded-md text-sm font-mono ${list.some(x => !isEmail(x)) ? 'border-rose-300 bg-rose-50' : 'border-stone-200'}`}/></label>
        <label className="block sm:col-start-2"><span className="text-xs font-semibold text-stone-600">Only accept Bobcat emails forwarded by (optional)</span>
          <input value={alertSenders} onChange={e => setAlertSenders(e.target.value)} placeholder="you@berrycompaniesinc.com, no-reply@bobcat.com"
            className={`mt-1 w-full px-3 py-2 border rounded-md text-sm font-mono ${alertList.some(x => !isEmail(x)) ? 'border-rose-300 bg-rose-50' : 'border-stone-200'}`}/></label>
      </div>
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="text-xs">
          {good
            ? <span className={stale ? 'text-amber-800' : 'text-emerald-700'}>{stale ? 'Overdue — ' : ''}Last report {fmtWhen(good.receivedAt)}: {good.workOrderCount} work orders, {good.matched} case{good.matched === 1 ? '' : 's'} completed.</span>
            : <span className="text-stone-500">No WIP report received yet.</span>}
          {last && last.status !== 'ok' && <div className="text-rose-700 mt-0.5">Last attempt {fmtWhen(last.at)} {last.status === 'refused' ? 'refused' : 'failed'}: {last.reason}</div>}
          {lastAlert
            ? <div className={`mt-0.5 ${lastAlert.status === 'ok' && lastAlert.action !== 'skipped' ? 'text-emerald-700' : lastAlert.status === 'ok' ? 'text-stone-500' : 'text-rose-700'}`}>
                Last Bobcat email {fmtWhen(lastAlert.at)}: {lastAlert.status === 'refused' ? `refused — ${lastAlert.reason}`
                  : lastAlert.status === 'failed' ? `failed — ${lastAlert.reason || lastAlert.action}`
                  : lastAlert.action === 'created' ? `new ${lastAlert.kind === 'service' ? 'Service Due' : 'Fault Codes'} case`
                  : lastAlert.action === 'attached' ? `added to an open ${lastAlert.kind === 'service' ? 'Service Due' : 'Fault Codes'} case`
                  : lastAlert.action === 'duplicate' ? 'already had it'
                  : `skipped — ${lastAlert.reason || 'not a Bobcat email'}`}
              </div>
            : <div className="text-stone-500 mt-0.5">No Bobcat email received here yet.</div>}
        </div>
        <button onClick={save} disabled={busy || !dirty || bad}
          className="px-3 py-1.5 bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-sm font-semibold rounded-md">{busy ? 'Saving…' : 'Save'}</button>
      </div>
    </section>
  );
}

// Settings → Clear cases already serviced (Erin, Dec 2). The service report
// lists completed orders; during testing, cases piled up in New. This finds
// New / Working cases whose serial is on the last report (any date), shows
// them, and closes the ticked ones as "Already serviced" (Archive). Admins
// only. The daily match itself is unchanged.
function ServicedCleanupCard({ cases = [], wipStatus, onClose }) {
  const [rows, setRows] = useState(null);      // null = not looked yet
  const [picked, setPicked] = useState(() => new Set());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const good = wipStatus && wipStatus.lastGood;
  const find = async () => {
    setBusy(true); setErr('');
    try {
      const latest = await getTelematicsWipLatest();
      const found = servicedCleanupMatches(cases, (latest && latest.workOrders) || []);
      setRows(found); setPicked(new Set(found.map(x => x.c.id)));
      if (!latest) setErr('No service report has been read yet.');
    } catch (e) {
      console.error('[telematics] could not read the last service report', e);
      setErr('Couldn’t read the last service report.');
    } finally { setBusy(false); }
  };
  const toggle = (id) => setPicked(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const chosen = (rows || []).filter(x => picked.has(x.c.id));
  const run = async () => {
    if (!chosen.length) return;
    if (!window.confirm(`Close ${chosen.length} case${chosen.length === 1 ? '' : 's'} as “Already serviced”? They move to the Archive and can be reopened from there.`)) return;
    setBusy(true);
    try { await onClose(chosen); setRows(null); setPicked(new Set()); }
    finally { setBusy(false); }
  };
  return (
    <section className="bg-white border border-stone-200 rounded-lg p-4 space-y-3">
      <div>
        <h3 className="text-base font-bold text-stone-900">Clear cases already serviced</h3>
        <div className="text-xs text-stone-600 mt-0.5 leading-relaxed">
          Finds Fault Codes and Service Due cases in <b>New</b> or <b>Working</b> whose serial number is on the last service report
          {good ? <> ({fmtWhen(good.receivedAt)}, {good.workOrderCount} orders)</> : ''} — any date — so you can close them as
          “Already serviced”. Nothing changes until you confirm. Closed cases go to the Archive and can be reopened.
        </div>
      </div>
      {err && <div className="text-xs text-rose-700">{err}</div>}
      {rows && rows.length === 0 && !err && <div className="text-sm text-stone-600">No New or Working case is on the last report.</div>}
      {rows && rows.length > 0 && (
        <div className="border border-stone-200 rounded-md overflow-x-auto max-h-96 overflow-y-auto">
          <table className="w-full text-sm">
            <thead className="bg-stone-50 text-[10px] uppercase tracking-widest text-stone-500 sticky top-0">
              <tr>
                <th className="px-2 py-2 w-8"><input type="checkbox" aria-label="Select all" checked={chosen.length === rows.length}
                  onChange={() => setPicked(chosen.length === rows.length ? new Set() : new Set(rows.map(x => x.c.id)))} className="accent-brand-500"/></th>
                <th className="px-2 py-2 text-left">Customer</th><th className="px-2 py-2 text-left">Serial</th>
                <th className="px-2 py-2 text-left">Board</th><th className="px-2 py-2 text-left">Status</th>
                <th className="px-2 py-2 text-left">Came in</th><th className="px-2 py-2 text-left">Service order</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ c, order }, i) => (
                <tr key={c.id} className={`border-t border-stone-100 ${i % 2 ? 'bg-stone-50' : 'bg-white'}`}>
                  <td className="px-2 py-1.5"><input type="checkbox" aria-label={`Close ${caseCustomerName(c) || c.serial}`}
                    checked={picked.has(c.id)} onChange={() => toggle(c.id)} className="accent-brand-500"/></td>
                  <td className="px-2 py-1.5">{caseCustomerName(c) || <span className="text-stone-400">—</span>}</td>
                  <td className="px-2 py-1.5 font-mono text-xs">{c.serial}</td>
                  <td className="px-2 py-1.5 text-xs">{caseKind(c) === 'service' ? 'Service Due' : 'Fault Codes'}</td>
                  <td className="px-2 py-1.5 text-xs">{caseStatusLabel(c.status)}</td>
                  <td className="px-2 py-1.5 text-xs whitespace-nowrap">{fmtWhen(c.createdAt)}</td>
                  <td className="px-2 py-1.5 text-xs font-mono whitespace-nowrap">{order.order}{order.openedOn ? ` · ${fmtDay(order.openedOn)}` : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="flex items-center justify-end gap-2">
        {rows && rows.length > 0 && (
          <button onClick={run} disabled={busy || !chosen.length}
            className="px-3 py-1.5 bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-sm font-semibold rounded-md">
            {busy ? 'Closing…' : `Close ${chosen.length} as already serviced`}
          </button>
        )}
        <button onClick={find} disabled={busy}
          className="px-3 py-1.5 border border-stone-300 hover:bg-stone-50 disabled:opacity-50 text-sm font-semibold rounded-md">
          {busy && !rows ? 'Looking…' : rows ? 'Look again' : 'Find cases already serviced'}
        </button>
      </div>
    </section>
  );
}

// Settings → Repeat codes (Nov 20, Erin): a Non-critical / Ignore code sent
// for the same machine this many times in this many days moves to Critical.
function RepeatCodesCard({ settings, onSave }) {
  const cfg = repeatSettings(settings);
  const [f, setF] = useState({ count: String(cfg.count), days: String(cfg.days) });
  const [busy, setBusy] = useState(false);
  useEffect(() => { const c = repeatSettings(settings); setF({ count: String(c.count), days: String(c.days) }); }, [settings]);   // eslint-disable-line react-hooks/exhaustive-deps
  const next = { count: Number(f.count), days: Number(f.days) };
  const checked = repeatSettings({ repeat: next });
  const bad = checked.count !== next.count || checked.days !== next.days;
  const dirty = next.count !== cfg.count || next.days !== cfg.days;
  const save = async () => { setBusy(true); try { await onSave({ repeat: next }); } finally { setBusy(false); } };
  return (
    <section className="bg-white border border-stone-200 rounded-lg p-4 space-y-3">
      <div>
        <h3 className="text-base font-bold text-stone-900">Repeat codes</h3>
        <div className="text-xs text-stone-600 mt-0.5 leading-relaxed">
          When Bobcat sends the same <b>Non-critical</b> or <b>Ignore</b> code for the same machine (serial number) this many times within
          this many days, the case moves to <b>Critical</b>, with a note saying why. Different machines are never combined, even for the same customer.
        </div>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label className="block"><span className="text-xs font-semibold text-stone-600">Times</span>
          <input value={f.count} onChange={e => setF({ ...f, count: e.target.value })} inputMode="numeric" aria-label="Times"
            className="mt-1 w-24 px-3 py-2 border border-stone-200 rounded-md text-sm"/>
          <span className="block text-[11px] text-stone-500">default {REPEAT_DEFAULTS.count}</span></label>
        <label className="block"><span className="text-xs font-semibold text-stone-600">Within (days)</span>
          <input value={f.days} onChange={e => setF({ ...f, days: e.target.value })} inputMode="numeric" aria-label="Within days"
            className="mt-1 w-24 px-3 py-2 border border-stone-200 rounded-md text-sm"/>
          <span className="block text-[11px] text-stone-500">default {REPEAT_DEFAULTS.days}</span></label>
        <div className="flex-1"/>
        {bad && <span className="text-xs text-rose-700">Times: 2–20 · Days: 1–60, whole numbers.</span>}
        <button onClick={save} disabled={busy || bad || !dirty}
          className="px-3 py-1.5 bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-sm font-semibold rounded-md">{busy ? 'Saving…' : 'Save'}</button>
      </div>
    </section>
  );
}

// Settings → Follow-ups: when a "Sent On" case with no work order is
// bumped, how often, how many times, and who gets the escalation (Tanner).
function FollowUpSettingsCard({ settings, onSave }) {
  const cfg = followUpSettings(settings);
  const curEsc = ((settings && settings.escalation) || {}).to || [];
  const init = () => ({ fieldHours: String(cfg.fieldHours), shopDays: String(+(cfg.shopHours / 24).toFixed(2)), bumpEveryHours: String(cfg.bumpEveryHours),
    maxBumps: String(cfg.maxBumps), wipStaleHours: String(cfg.wipStaleHours), people: curEsc.map(p => ({ name: p.name || '', email: p.email || '' })) });
  const [f, setF] = useState(init);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setF(init()); }, [settings]);   // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k, v) => setF(x => ({ ...x, [k]: v }));
  const followUps = { fieldHours: Number(f.fieldHours), shopHours: Math.round(Number(f.shopDays) * 24), bumpEveryHours: Number(f.bumpEveryHours),
    maxBumps: Number(f.maxBumps), wipStaleHours: Number(f.wipStaleHours) };
  const checked = followUpSettings({ followUps });
  const badNums = Object.keys(followUps).some(k => checked[k] !== followUps[k]);
  const people = f.people.filter(p => p.email || p.name);
  const badPeople = people.some(p => !isEmail(p.email)) || people.length > MAX_DESTINATION_RECIPIENTS;
  const save = async () => { setBusy(true); try { await onSave({ followUps, escalation: { to: people.map(p => ({ name: p.name.trim(), email: p.email.trim() })) } }); } finally { setBusy(false); } };
  const num = (k, label, hint) => (
    <label className="block"><span className="text-xs font-semibold text-stone-600">{label}</span>
      <input value={f[k]} onChange={e => set(k, e.target.value)} inputMode="decimal"
        className="mt-1 w-full px-3 py-2 border border-stone-200 rounded-md text-sm"/>
      {hint && <span className="text-[11px] text-stone-500">{hint}</span>}</label>
  );
  return (
    <section className="bg-white border border-stone-200 rounded-lg p-4 space-y-3">
      <div>
        <h3 className="text-base font-bold text-stone-900">Follow-ups</h3>
        <div className="text-xs text-stone-600 mt-0.5 leading-relaxed">
          When a Field or Shop win still has no work order, the destination’s people get a reminder, cc whoever sent it.
          After the last reminder it goes to the escalation list. Reminders only go out once a WIP report received after the deadline
          still shows no work order — if the report stops arriving, reminders pause.
        </div>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {num('fieldHours', 'Field Service: hours', `default ${FOLLOW_UP_DEFAULTS.fieldHours}`)}
        {num('shopDays', 'Shop: days', `default ${FOLLOW_UP_DEFAULTS.shopHours / 24}`)}
        {num('bumpEveryHours', 'Then every (hours)', `default ${FOLLOW_UP_DEFAULTS.bumpEveryHours}`)}
        {num('maxBumps', 'Reminders', `default ${FOLLOW_UP_DEFAULTS.maxBumps}`)}
        {num('wipStaleHours', 'WIP overdue after (hours)', `default ${FOLLOW_UP_DEFAULTS.wipStaleHours}`)}
      </div>
      <div className="space-y-2">
        <div className="text-xs font-semibold text-stone-600">Escalation goes to</div>
        {f.people.map((p, i) => (
          <div key={i} className="flex flex-col sm:flex-row gap-2">
            <input value={p.name} onChange={e => set('people', f.people.map((x, j) => j === i ? { ...x, name: e.target.value } : x))} placeholder="Name" aria-label="Escalation name"
              className="sm:w-48 px-3 py-1.5 border border-stone-200 rounded-md text-sm"/>
            <input value={p.email} onChange={e => set('people', f.people.map((x, j) => j === i ? { ...x, email: e.target.value } : x))} placeholder="email" aria-label="Escalation email"
              className={`flex-1 px-3 py-1.5 border rounded-md text-sm font-mono ${p.email && !isEmail(p.email) ? 'border-rose-300 bg-rose-50' : 'border-stone-200'}`}/>
            <button onClick={() => set('people', f.people.filter((_, j) => j !== i))} className="text-stone-400 hover:text-rose-600 p-1 self-end sm:self-center" title="Remove"><X size={14}/></button>
          </div>
        ))}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <button onClick={() => set('people', [...f.people, { name: '', email: '' }])} disabled={f.people.length >= MAX_DESTINATION_RECIPIENTS}
            className="text-xs font-semibold text-stone-600 hover:text-stone-900 disabled:text-stone-300 flex items-center gap-1"><UserPlus size={12}/> Add person</button>
          {!people.length && <span className="text-xs text-amber-700">No one yet — escalations will go to whoever sent the case.</span>}
        </div>
      </div>
      <div className="flex items-center justify-end gap-3">
        {badNums && <span className="text-xs text-rose-700">Check the numbers — whole hours, 1 or more.</span>}
        <button onClick={save} disabled={busy || badNums || badPeople}
          className="px-3 py-1.5 bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-sm font-semibold rounded-md">{busy ? 'Saving…' : 'Save'}</button>
      </div>
    </section>
  );
}

/* ===================== MODULE ACCESS ===================== */
// The Leads / Telematics switches on a non-admin row of the Users page.
// Admins always have both, so their rows don't show these.
function UserAccessToggles({ user, onSetAccess }) {
  const leads = hasLeadAccess(user), tele = hasTelematicsAccess(user);
  const pill = (on, label, title, patch) => (
    <button type="button" onClick={() => onSetAccess(user.id, patch)} title={title} aria-pressed={on}
      className={`px-2 py-1 text-[10px] uppercase tracking-widest font-bold rounded border ${
        on ? 'bg-stone-900 text-white border-stone-900' : 'bg-white text-stone-400 border-stone-200 hover:text-stone-700'}`}>
      {label}
    </button>
  );
  return (
    <div className="hidden sm:flex items-center gap-1" role="group" aria-label={`${user.name} access`}>
      {pill(leads, 'Leads', leads ? 'Click to remove lead access (telematics only)' : 'Click to give lead access', { leadAccess: !leads })}
      {pill(tele, 'Telematics', tele ? 'Click to remove telematics access' : 'Click to give telematics access', { telematicsAccess: !tele })}
    </div>
  );
}

function NoAccessView() {
  return (
    <div className="max-w-lg mx-auto text-center py-16 border border-dashed border-stone-200 rounded-lg bg-white">
      <Lock size={28} className="mx-auto text-stone-300 mb-3"/>
      <div className="text-sm font-semibold text-stone-800">Your account doesn’t have access to anything yet</div>
      <div className="text-xs text-stone-500 mt-1">Ask an admin to turn on Leads or Telematics for you on the Users page.</div>
    </div>
  );
}

/* ===================== TELEMATICS — CODE LIST ===================== */
// The critical code master list (src/lib/telematics.js). Bobcat labels every
// fault email CRITICAL; here Tanner decides which codes Carter calls on.
// Codes not reviewed yet count as Critical (Erin, Nov 2026).
// Date-only values ("2026-11-11") read as local noon, so they don't show the day before.
const fmtDay = (d) => fmtDate(/^\d{4}-\d{2}-\d{2}$/.test(String(d || '')) ? `${d}T12:00:00` : d);

// Red / blue / grey everywhere a level shows (Erin, Nov 2026) — the Code
// List buttons, the board's rows and chips. LEVEL_STYLE below is the board's.
const CODE_LEVEL_TONE = {
  critical:    'bg-rose-600 text-white border-rose-600',
  noncritical: 'bg-blue-600 text-white border-blue-600',
  ignore:      'bg-stone-500 text-white border-stone-500'
};
const LEVEL_STYLE = {
  critical:    { text: 'text-rose-700',  bar: 'border-l-rose-500',  row: 'bg-rose-50/50',  dot: 'bg-rose-500' },
  noncritical: { text: 'text-blue-700',  bar: 'border-l-blue-500',  row: 'bg-blue-50/50',  dot: 'bg-blue-500' },
  ignore:      { text: 'text-stone-500', bar: 'border-l-stone-300', row: 'bg-stone-50',    dot: 'bg-stone-400' }
};

function CodeLevelPicker({ doc, onSetLevel }) {
  return (
    <div className="inline-flex rounded-md overflow-hidden border border-stone-200" role="group" aria-label={`Treat ${doc.code} as`}>
      {CODE_LEVELS.map((l, i) => {
        const on = (doc.level || 'critical') === l.id;
        return (
          <button key={l.id} type="button" title={l.hint} aria-pressed={on}
            onClick={() => onSetLevel(doc.code, l.id)}
            className={`px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${i ? 'border-l border-stone-200' : ''} ${
              on ? CODE_LEVEL_TONE[l.id] : 'bg-white text-stone-600 hover:bg-stone-50'}`}>
            {l.label}
          </button>
        );
      })}
    </div>
  );
}

function CodeReviewState({ doc, userMap, onSetLevel }) {
  if (doc.reviewed === true) {
    const who = userMap[doc.reviewedBy];
    return (
      <span className="text-[11px] text-stone-500">
        <CheckCircle2 size={11} className="inline -mt-0.5 mr-1 text-emerald-600"/>
        Reviewed{who ? ` by ${who.name}` : ''}{doc.reviewedAt ? ` · ${fmtDay(doc.reviewedAt)}` : ''}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-2">
      <span className="text-[10px] uppercase tracking-widest font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-200 whitespace-nowrap">Not reviewed</span>
      <button type="button" onClick={() => onSetLevel(doc.code, doc.level || 'critical')}
        className="text-xs font-semibold text-brand-700 hover:underline whitespace-nowrap">
        Confirm {codeLevelLabel(doc.level)}
      </button>
    </span>
  );
}

function TelematicsCodesView({ codes, error, users = [], isAdmin = false, onSetLevel, onAddCode, onSeed }) {
  const [filter, setFilter] = useState('all');
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState({ code: '', summary: '' });
  const [draftErr, setDraftErr] = useState('');
  const [seeding, setSeeding] = useState(false);
  const userMap = useMemo(() => Object.fromEntries(users.map(u => [u.id, u])), [users]);
  const list = codes || [];
  const counts = useMemo(() => codeCounts(list), [list]);
  const rows = useMemo(
    () => sortCodes(list.filter(d => codeMatchesFilter(d, filter) && codeMatchesQuery(d, q))),
    [list, filter, q]);
  const paged = usePaged(rows, { resetKey: `${filter}|${q}`, idOf: (d) => d.code });

  if (error) {
    return (
      <div className="max-w-2xl px-4 py-3 bg-rose-50 border border-rose-200 rounded-lg text-sm text-rose-800 flex gap-2">
        <AlertCircle size={16} className="shrink-0 mt-0.5"/>
        <div>
          The code list couldn’t be loaded{error === 'permission-denied' ? ' (permission denied)' : ''}.
          {isAdmin
            ? <> If the Telematics rules haven’t been deployed yet, run <code className="font-mono text-xs bg-white px-1 rounded">firebase deploy --only firestore:rules</code>, then reload.</>
            : ' Ask an admin to check your Telematics access.'}
        </div>
      </div>
    );
  }
  if (codes === null) return <div className="text-sm text-stone-500 py-8">Loading the code list…</div>;

  const submitDraft = async () => {
    setDraftErr('');
    const code = normalizeCode(draft.code);
    if (!isValidCode(code)) return setDraftErr('Use the code as Bobcat shows it — letters, numbers and dashes, e.g. M0217.');
    if (list.some(d => d.code === code)) return setDraftErr(`${code} is already on the list.`);
    if (await onAddCode({ code, summary: draft.summary })) {
      setDraft({ code: '', summary: '' }); setAdding(false);
    }
  };
  const seed = async () => { setSeeding(true); try { await onSeed(); } finally { setSeeding(false); } };

  const addForm = adding && (
    <div className="p-4 bg-stone-50 border border-stone-200 rounded-lg space-y-2">
      <div className="flex flex-col sm:flex-row gap-2">
        <input value={draft.code} onChange={e => setDraft({ ...draft, code: e.target.value })} placeholder="Code, e.g. M0217"
          className="sm:w-44 px-3 py-2 border border-stone-200 rounded-md text-sm bg-white font-mono"/>
        <input value={draft.summary} onChange={e => setDraft({ ...draft, summary: e.target.value })} placeholder="Summary, e.g. Hydraulic Filter Plugged"
          className="flex-1 px-3 py-2 border border-stone-200 rounded-md text-sm bg-white"/>
      </div>
      <div className="flex gap-2">
        <button onClick={submitDraft} className="px-3 py-1.5 bg-stone-900 hover:bg-stone-800 text-white text-sm font-medium rounded-md">Add code</button>
        <button onClick={() => { setAdding(false); setDraftErr(''); }} className="px-3 py-1.5 text-stone-600 hover:text-stone-900 text-sm">Cancel</button>
      </div>
      {draftErr && <div className="text-xs text-rose-600">{draftErr}</div>}
      <div className="text-[11px] text-stone-500">New codes start as Critical and not reviewed.</div>
    </div>
  );

  if (!list.length) {
    return (
      <div className="max-w-2xl space-y-4">
        <div className="text-center py-12 border border-dashed border-stone-200 rounded-lg bg-white px-6">
          <Activity size={28} className="mx-auto text-stone-300 mb-3"/>
          <div className="text-sm font-semibold text-stone-800">The code list is empty</div>
          <div className="text-xs text-stone-500 mt-1 leading-relaxed">
            Load the {TELEMATICS_SEED_CODES.length} codes from Tanner’s critical code log
            ({TELEMATICS_SEED_SOURCE.rows.toLocaleString()} Bobcat emails, {fmtDay(TELEMATICS_SEED_SOURCE.from)} – {fmtDay(TELEMATICS_SEED_SOURCE.to)}).
            They start as Critical and not reviewed.
          </div>
          <div className="mt-4 flex justify-center gap-2 flex-wrap">
            <button onClick={seed} disabled={seeding}
              className="px-3 py-2 bg-brand-600 hover:bg-brand-700 disabled:bg-stone-300 text-white text-sm font-semibold rounded-md">
              {seeding ? 'Loading…' : `Load starter list (${TELEMATICS_SEED_CODES.length} codes)`}
            </button>
            <button onClick={() => setAdding(true)} className="px-3 py-2 border border-stone-200 hover:bg-stone-50 text-sm font-semibold rounded-md text-stone-700">Add a code</button>
          </div>
        </div>
        {addForm}
      </div>
    );
  }

  const chips = [['all', 'All'], ['unreviewed', 'Not reviewed'], ...CODE_LEVELS.map(l => [l.id, l.label])];
  return (
    <div className="space-y-4">
      <div className="flex items-start gap-3 px-3.5 py-3 bg-stone-100 border border-stone-200 rounded-lg text-xs text-stone-600 leading-relaxed">
        <Activity size={16} className="text-stone-500 shrink-0 mt-0.5"/>
        <div>
          Bobcat marks every fault code critical. Choose what each one really is. Every case still lands in
          <b> New</b> for Carter to sort through; the level colours it — <b>Critical</b> red, <b>Non-critical</b> blue,
          <b>Ignore</b> grey — and the level filter on Fault Codes hides what he doesn’t need. Codes nobody has reviewed yet count as Critical.
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {chips.map(([id, label]) => (
          <button key={id} type="button" onClick={() => setFilter(id)} aria-pressed={filter === id}
            className={`px-3 py-1.5 rounded-full text-xs font-semibold border ${
              filter === id ? 'bg-stone-900 text-white border-stone-900' : 'bg-white text-stone-600 border-stone-200 hover:bg-stone-50'}`}>
            {label} <span className="font-mono opacity-70">{counts[id] || 0}</span>
          </button>
        ))}
      </div>

      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400"/>
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search code, summary or model…"
            className="w-full pl-8 pr-3 py-2 border border-stone-200 rounded-md text-sm bg-white"/>
        </div>
        {!adding && (
          <button onClick={() => setAdding(true)}
            className="px-3 py-2 bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold rounded-md flex items-center justify-center gap-1.5">
            <Plus size={14}/> Add code
          </button>
        )}
      </div>
      {addForm}

      {rows.length === 0 ? (
        <div className="text-center py-10 text-sm text-stone-500 border border-dashed border-stone-200 rounded-lg">No codes match.</div>
      ) : (
        <>
          {/* Desktop table */}
          <div className="hidden md:block bg-white border border-stone-200 rounded-lg overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-stone-50 text-[10px] uppercase tracking-widest text-stone-500">
                <tr>
                  <th className="text-left px-4 py-2.5 font-semibold">Code</th>
                  <th className="text-left px-4 py-2.5 font-semibold">Summary</th>
                  <th className="text-right px-4 py-2.5 font-semibold">Seen</th>
                  <th className="text-left px-4 py-2.5 font-semibold">Treat as</th>
                  <th className="text-left px-4 py-2.5 font-semibold">Review</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {paged.rows.map(d => (
                  <tr key={d.code} className={d.reviewed === true ? '' : 'bg-amber-50/40'}>
                    <td className="px-4 py-2.5 font-mono text-xs font-semibold text-stone-900 whitespace-nowrap">{d.code}</td>
                    <td className="px-4 py-2.5">
                      <div className="text-stone-800">{d.summary || <span className="text-stone-400">—</span>}</div>
                      {d.topModels && d.topModels.length > 0 && (
                        <div className="text-[11px] text-stone-500">Mostly {d.topModels.join(', ')}</div>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap">
                      <div className="font-mono text-xs text-stone-800">{(Number(d.seenCount) || 0).toLocaleString()}</div>
                      {d.lastSeen && <div className="text-[11px] text-stone-500">last {fmtDay(d.lastSeen)}</div>}
                    </td>
                    <td className="px-4 py-2.5"><CodeLevelPicker doc={d} onSetLevel={onSetLevel}/></td>
                    <td className="px-4 py-2.5"><CodeReviewState doc={d} userMap={userMap} onSetLevel={onSetLevel}/></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <div className="md:hidden space-y-2.5">
            {paged.rows.map(d => (
              <div key={d.code} className={`p-3 border rounded-lg space-y-2 ${d.reviewed === true ? 'bg-white border-stone-200' : 'bg-amber-50/40 border-amber-200'}`}>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-stone-900">{d.code}</span>
                  <span className="font-mono text-[11px] text-stone-500">{(Number(d.seenCount) || 0).toLocaleString()} seen</span>
                </div>
                <div className="text-sm text-stone-800">{d.summary}</div>
                {d.topModels && d.topModels.length > 0 && <div className="text-[11px] text-stone-500">Mostly {d.topModels.join(', ')}</div>}
                <CodeLevelPicker doc={d} onSetLevel={onSetLevel}/>
                <div><CodeReviewState doc={d} userMap={userMap} onSetLevel={onSetLevel}/></div>
              </div>
            ))}
          </div>
          {paged.controls}
        </>
      )}
    </div>
  );
}

function UsersView({ config, onSave, leads, onApprove, onDeny, onToggleRole, onSetAccess, currentUserId, currentUserRole }) {
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({
    name: '', email: '', password: '',
    role: 'user', access: 'leads'
  });
  const [addErr, setAddErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [showPw, setShowPw] = useState(false);
  const [copied, setCopied] = useState(false);

  // Reset-password modal state. Holds the target user, plus busy/result/error
  // so we can show progress and the outcome inline. Separated from `busy` above
  // so the create-user form and reset-password modal don't collide.
  const [resetTarget, setResetTarget] = useState(null);
  const [resetBusy, setResetBusy] = useState(false);
  const [resetResult, setResetResult] = useState(null);  // { emailSentTo } on success
  const [resetError, setResetError] = useState('');

  const pwStrength = useMemo(() => scorePassword(form.password), [form.password]);

  const handleGenerate = () => {
    const pw = generateStrongPassword(16);
    setForm({ ...form, password: pw });
    setShowPw(true); // reveal so admin can copy/share
  };

  const handleCopy = async () => {
    if (!form.password) return;
    try {
      await navigator.clipboard.writeText(form.password);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch (e) {
      // Fallback: ignore — clipboard access may be blocked in some contexts
    }
  };

  const addUser = async () => {
    setAddErr('');
    if (!form.name.trim()) return setAddErr('Name is required.');
    if (!validEmail(form.email)) return setAddErr('Enter a valid email.');
    if (form.password.length < 6) return setAddErr('Password must be at least 6 characters.');
    if (config.users.some(u => (u.email || '').toLowerCase() === form.email.trim().toLowerCase())) {
      return setAddErr('A user with that email already exists.');
    }

    setBusy(true);
    try {
      const trimmedEmail = form.email.trim();
      const trimmedName = form.name.trim();
      const password = form.password;

      // Create the Firebase Auth user via a secondary app so admin stays signed in
      const newUid = await createUserOnSecondaryApp(trimmedEmail, password);

      // Create their Firestore profile
      // Admins get every module; a non-admin gets the chosen access preset.
      const accessFields = form.role === 'admin' ? {}
        : ((ACCESS_PRESETS.find(p => p.id === form.access) || ACCESS_PRESETS[0]).fields);
      await saveUserDoc(newUid, {
        name: trimmedName,
        email: trimmedEmail,
        role: form.role,
        ...accessFields,
        isSystem: false,
        createdAt: new Date().toISOString()
      });

      // Send welcome email (best-effort — user is already created either way)
      try {
        await sendWelcomeEmailToUser({
          email: trimmedEmail,
          name: trimmedName,
          password
        });
      } catch (emailErr) {
        // User exists, just the welcome email failed. Surface credentials so the
        // admin can share manually, then carry on.
        console.error('Welcome email failed:', emailErr);
        window.alert(
          `User created successfully, but the welcome email could not be sent.\n` +
          `Reason: ${welcomeEmailReason(emailErr)}\n\n` +
          `Share these credentials with ${trimmedName} manually:\n\n` +
          `Email:    ${trimmedEmail}\n` +
          `Password: ${password}\n\n` +
          `They can change their password after signing in (Forgot password? on the sign-in screen).`
        );
      }

      setForm({ name: '', email: '', password: '', role: 'user', access: 'leads' });
      setAdding(false);
      setShowPw(false);
      setCopied(false);
    } catch (err) {
      const code = err?.code || '';
      if (code.includes('email-already-in-use')) {
        setAddErr('That email already has a Firebase account.');
      } else if (code.includes('weak-password')) {
        setAddErr('Password is too weak (minimum 6 characters).');
      } else {
        setAddErr('Could not add user: ' + (err.message || code || 'unknown error'));
      }
    } finally {
      setBusy(false);
    }
  };

  // When the admin acts on a user (delete OR set leave-of-absence), decide what to show:
  //   - If user has no leads → simple confirm, then do the action
  //   - If user has leads → open the reassignment modal so admin picks where leads go first
  // reassignTarget carries an `action` field: 'delete' or 'loa' to drive copy and behavior.
  const [reassignTarget, setReassignTarget] = useState(null);
  const [reassignBusy, setReassignBusy] = useState(false);

  const removeUser = (id) => {
    if (id === 'u_1' || id === currentUserId) return;
    const user = config.users.find(u => u.id === id);
    if (!user) return;
    const assigned = leads.filter(l => l.assignedTo === id).length;

    if (assigned > 0) {
      setReassignTarget({
        id, name: user.name || user.email || 'this user',
        leadCount: assigned, action: 'delete'
      });
    } else {
      if (!window.confirm('Remove this user from the LMT? Their Firebase Auth login will remain — you can disable it separately in the Firebase Console.')) return;
      deleteUserDoc(id).catch(e =>
        alert('Could not remove user: ' + (e.message || 'unknown error'))
      );
    }
  };

  // State for the "return from LOA" modal — appears when a returning user has leads
  // that were reassigned to others during their leave.
  const [loaReturnTarget, setLoaReturnTarget] = useState(null);  // { id, name, restorable: [...] } or null
  const [loaReturnBusy, setLoaReturnBusy] = useState(false);

  // Helper: find leads that were moved away from this user via an LOA bulk reassignment
  // and are still assigned to the interim assignee from that event.
  const findLoaReassignedLeads = (userId) => {
    return leads.filter(lead => {
      const history = lead.history || [];
      const loaEvent = [...history].reverse().find(h =>
        h.type === 'assignment_change' &&
        h.bulkReassignment &&
        h.fromUser === userId &&
        h.mode === 'loa'
      );
      if (!loaEvent) return false;
      // Only consider restorable if the lead hasn't been moved since the LOA event
      return lead.assignedTo === loaEvent.toUser;
    });
  };

  // Open the reset-password confirm modal for a user.
  // Actual work happens in confirmResetPassword when the admin clicks through.
  const openResetPassword = (id) => {
    const user = config.users.find(u => u.id === id);
    if (!user || user.isSystem || id === currentUserId) return;
    setResetTarget({
      id, name: user.name || user.email || 'this user', email: user.email
    });
    setResetResult(null);
    setResetError('');
  };

  // `password` set = "Set it myself" (no email); otherwise emailed.
  const confirmResetPassword = async (password) => {
    if (!resetTarget) return;
    setResetBusy(true);
    setResetError('');
    try {
      const result = await adminResetUserPasswordViaFunction({ targetUid: resetTarget.id, password });
      setResetResult(result);  // { ok: true, emailSentTo } or { ok: true, manual: true }
    } catch (err) {
      // If email failed but password DID reset, the error message contains the new password.
      // Show it to the admin so they can share it manually.
      setResetError(err?.message || 'Password reset failed. Please try again.');
    } finally {
      setResetBusy(false);
    }
  };

  const closeResetPassword = () => {
    if (resetBusy) return;
    setResetTarget(null);
    setResetResult(null);
    setResetError('');
  };

  // Set or unset a user's "Leave of Absence" status.
  // When SETTING LOA: prompts to reassign their leads first (since LOA users can't be assignees).
  // When CLEARING LOA: if there are restorable leads, opens the LOA-return modal; otherwise
  //   a simple confirm + flag flip.
  const setUserLoa = (id, isOnLoa) => {
    if (id === 'u_1' || id === currentUserId) return;
    const user = config.users.find(u => u.id === id);
    if (!user) return;

    // Returning from leave
    if (!isOnLoa) {
      const restorable = findLoaReassignedLeads(id);
      if (restorable.length > 0) {
        // Open modal — admin chooses whether to pull leads back
        setLoaReturnTarget({
          id, name: user.name || user.email || 'this user',
          restorableCount: restorable.length
        });
      } else {
        // No restorable leads — simple confirm + clear flag
        if (!window.confirm(`Return ${user.name} from leave of absence? They'll appear in lead assignment dropdowns again.`)) return;
        saveUserDoc(id, { onLeaveOfAbsence: false }).catch(e =>
          alert('Could not update user: ' + (e.message || 'unknown error'))
        );
      }
      return;
    }

    // Going on leave — handle leads first if any are assigned
    const assigned = leads.filter(l => l.assignedTo === id).length;
    if (assigned > 0) {
      setReassignTarget({
        id, name: user.name || user.email || 'this user',
        leadCount: assigned, action: 'loa'
      });
    } else {
      // No leads — straight to confirm + flag
      if (!window.confirm(`Set ${user.name} as on Leave of Absence? They'll be removed from lead assignment dropdowns but their account stays active.`)) return;
      saveUserDoc(id, { onLeaveOfAbsence: true }).catch(e =>
        alert('Could not update user: ' + (e.message || 'unknown error'))
      );
    }
  };

  // Confirm the LOA-return action: either restore the leads + clear LOA, or just clear LOA.
  const confirmLoaReturn = async (restoreLeads) => {
    if (!loaReturnTarget) return;
    setLoaReturnBusy(true);
    try {
      if (restoreLeads) {
        await restoreLoaLeadsForUserViaFunction({ userId: loaReturnTarget.id });
      }
      await saveUserDoc(loaReturnTarget.id, { onLeaveOfAbsence: false });
      setLoaReturnTarget(null);
    } catch (e) {
      alert(
        'Could not complete the operation:\n\n' + (e.message || 'Unknown error') +
        '\n\nCheck the user list and leads view to verify the final state.'
      );
    } finally {
      setLoaReturnBusy(false);
    }
  };

  // Confirms reassignment + the follow-up action (delete or LOA flag).
  const confirmReassign = async (targetUserId) => {
    if (!reassignTarget) return;
    setReassignBusy(true);
    try {
      // Step 1: bulk-reassign all the leads (Cloud Function handles batches + summary email).
      // Pass mode so the lead history records *why* (delete vs. loa) — return-from-LOA
      // uses this to identify restorable leads.
      await reassignUserLeadsViaFunction({
        fromUserId: reassignTarget.id,
        toUserId: targetUserId,
        deletedUserName: reassignTarget.name,
        mode: reassignTarget.action  // 'delete' or 'loa'
      });

      // Step 2: the follow-up action depends on whether this was a delete or LOA
      if (reassignTarget.action === 'delete') {
        await deleteUserDoc(reassignTarget.id);
      } else if (reassignTarget.action === 'loa') {
        await saveUserDoc(reassignTarget.id, { onLeaveOfAbsence: true });
      }

      setReassignTarget(null);
    } catch (e) {
      alert(
        'Could not complete the operation:\n\n' + (e.message || 'Unknown error') +
        '\n\nThe leads may have been partially reassigned. Check the leads view to verify.'
      );
    } finally {
      setReassignBusy(false);
    }
  };

  const userLeadCounts = useMemo(() => {
    const counts = {};
    leads.forEach(l => { counts[l.assignedTo] = (counts[l.assignedTo] || 0) + 1; });
    return counts;
  }, [leads]);

  const pending = config.accessRequests || [];

  return (
    <div className="max-w-3xl space-y-4">
      {/* Pending Access Requests */}
      {pending.length > 0 && (
        <div className="bg-white border border-brand-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3 border-b border-brand-200 bg-brand-50 flex items-center gap-2">
            <Clock size={14} className="text-brand-700"/>
            <div className="text-sm font-semibold text-stone-900">
              Pending Access Requests
              <span className="ml-2 font-mono text-xs bg-brand-600 text-white px-1.5 py-0.5 rounded">{pending.length}</span>
            </div>
          </div>
          <div className="divide-y divide-stone-100">
            {pending.map(req => (
              <div key={req.id} className="px-5 py-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="font-semibold text-stone-900">{req.name}</div>
                    <div className="text-xs text-stone-600 mt-0.5">{req.email}</div>
                    {req.reason && (
                      <div className="text-xs text-stone-500 mt-1.5 italic bg-stone-50 px-2 py-1 rounded">
                        "{req.reason}"
                      </div>
                    )}
                    <div className="text-[10px] font-mono uppercase tracking-wider text-stone-400 mt-1.5">
                      Requested {fmtDateTime(req.requestedAt)}
                    </div>
                  </div>
                  <div className="flex gap-1.5 shrink-0">
                    <button onClick={() => onApprove(req.id)}
                      className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded flex items-center gap-1">
                      <Check size={12}/> Approve
                    </button>
                    <button onClick={() => onDeny(req.id)}
                      className="px-2.5 py-1.5 border border-stone-200 hover:bg-stone-50 text-stone-700 text-xs font-semibold rounded flex items-center gap-1">
                      <X size={12}/> Deny
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Team Members */}
      <div className="bg-white border border-stone-200 rounded-lg">
        <div className="px-5 py-4 border-b border-stone-200 flex items-center justify-between">
          <div className="text-sm font-semibold text-stone-900">Team Members</div>
          {!adding && (
            <button onClick={() => setAdding(true)}
              className="px-3 py-1.5 bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold rounded-md flex items-center gap-1.5">
              <Plus size={12}/> Add User
            </button>
          )}
        </div>

        {adding && (
          <div className="px-5 py-4 border-b border-stone-200 bg-stone-50 space-y-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input type="text" placeholder="Name" value={form.name} onChange={e => setForm({...form, name: e.target.value})}
                className="px-3 py-2 border border-stone-200 rounded-md text-sm bg-white" autoFocus />
              <input type="email" placeholder="Email" value={form.email} onChange={e => setForm({...form, email: e.target.value})}
                className="px-3 py-2 border border-stone-200 rounded-md text-sm bg-white" />

              {/* Password field with eye toggle + copy + generate */}
              <div className="relative">
                <input
                  type={showPw ? 'text' : 'password'}
                  placeholder="Password (6+ chars)"
                  value={form.password}
                  onChange={e => setForm({...form, password: e.target.value})}
                  className="w-full px-3 py-2 pr-20 border border-stone-200 rounded-md text-sm bg-white font-mono"
                />
                <div className="absolute right-1 top-1/2 -translate-y-1/2 flex items-center">
                  <button
                    type="button"
                    onClick={handleCopy}
                    disabled={!form.password}
                    title={copied ? 'Copied!' : 'Copy password'}
                    className="p-1.5 text-stone-400 hover:text-stone-700 disabled:opacity-30 disabled:hover:text-stone-400 rounded">
                    {copied ? <Check size={14} className="text-emerald-600"/> : <Copy size={14}/>}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowPw(s => !s)}
                    title={showPw ? 'Hide password' : 'Show password'}
                    className="p-1.5 text-stone-400 hover:text-stone-700 rounded">
                    {showPw ? <EyeOff size={14}/> : <Eye size={14}/>}
                  </button>
                </div>
              </div>

              <select value={form.role} onChange={e => setForm({...form, role: e.target.value})}
                className="px-3 py-2 border border-stone-200 rounded-md text-sm bg-white">
                <option value="user">Sales Rep</option>
                <option value="admin">Admin</option>
              </select>
              {form.role !== 'admin' && (
                <select value={form.access} onChange={e => setForm({...form, access: e.target.value})}
                  aria-label="Access"
                  className="px-3 py-2 border border-stone-200 rounded-md text-sm bg-white">
                  {ACCESS_PRESETS.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
                </select>
              )}
            </div>

            {/* Generate password + strength meter */}
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handleGenerate}
                className="px-2.5 py-1.5 border border-stone-200 hover:bg-white text-xs font-semibold rounded-md flex items-center gap-1.5 text-stone-700 shrink-0">
                <Sparkles size={12} className="text-brand-500"/> Generate strong password
              </button>

              {form.password && (
                <div className="flex-1 flex items-center gap-2 min-w-0">
                  <div className="flex-1 flex gap-1">
                    {[0, 1, 2, 3].map(i => (
                      <div
                        key={i}
                        className={`h-1.5 flex-1 rounded-full transition-colors ${
                          i < pwStrength.segments ? pwStrength.barColor : 'bg-stone-200'
                        }`}
                      />
                    ))}
                  </div>
                  <span className={`text-[10px] uppercase tracking-wider font-semibold whitespace-nowrap ${pwStrength.textColor}`}>
                    {pwStrength.label}
                  </span>
                </div>
              )}
            </div>
            <div className="flex gap-2">
              <button onClick={addUser} disabled={busy}
                className="px-3 py-1.5 bg-stone-900 hover:bg-stone-800 disabled:bg-stone-400 text-white text-sm font-medium rounded-md">
                {busy ? 'Creating…' : 'Create User'}
              </button>
              <button onClick={() => { setAdding(false); setAddErr(''); setShowPw(false); setCopied(false); setForm({ name: '', email: '', password: '', role: 'user', access: 'leads' }); }} className="px-3 py-1.5 text-stone-600 hover:text-stone-900 text-sm">Cancel</button>
            </div>
            {addErr && (
              <div className="text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-md px-3 py-2 flex items-center gap-2">
                <AlertCircle size={12}/> {addErr}
              </div>
            )}
          </div>
        )}

        <div className="divide-y divide-stone-100">
          {config.users.map(u => {
            const isCurrent = u.id === currentUserId;
            const isLoa = u.onLeaveOfAbsence === true;
            return (
              <div key={u.id} className={`px-5 py-3 flex items-center gap-3 ${isLoa ? 'bg-stone-50/60' : ''}`}>
                <div className={`w-9 h-9 rounded-full bg-stone-100 flex items-center justify-center text-stone-600 text-xs font-semibold uppercase ${isLoa ? 'opacity-50' : ''}`}>
                  {u.isSystem ? '—' : (u.name.split(' ').map(s => s[0]).join('').slice(0,2))}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium text-stone-900 flex items-center gap-2 flex-wrap">
                    <span className={isLoa ? 'text-stone-500' : ''}>{u.name}</span>
                    {isCurrent && <span className="text-[10px] uppercase tracking-widest text-brand-600 font-semibold">(You)</span>}
                    {u.isSystem && <span className="text-[10px] uppercase tracking-widest text-stone-400">(System)</span>}
                    {isLoa && (
                      <span className="text-[10px] uppercase tracking-widest font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-200">
                        On Leave
                      </span>
                    )}
                  </div>
                  {u.email && <div className="text-xs text-stone-500 truncate">{u.email}</div>}
                </div>
                {!u.isSystem && (
                  <button onClick={() => onToggleRole(u.id)} disabled={isCurrent}
                    className={`px-2 py-1 text-[10px] uppercase tracking-widest font-bold rounded ${
                      u.role === 'admin'
                        ? 'bg-brand-100 text-brand-700 hover:bg-brand-200'
                        : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                    } ${isCurrent ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}
                    title={isCurrent ? "Can't change your own role" : 'Click to toggle role'}>
                    {u.role === 'admin' ? 'Admin' : (hasLeadAccess(u) ? 'Sales Rep' : 'User')}
                  </button>
                )}
                {!u.isSystem && u.role !== 'admin' && onSetAccess && (
                  <UserAccessToggles user={u} onSetAccess={onSetAccess}/>
                )}
                <div className="font-mono text-xs text-stone-500 w-16 text-right">{userLeadCounts[u.id] || 0} leads</div>
                {!u.isSystem && !isCurrent && (
                  <>
                    <button
                      onClick={() => openResetPassword(u.id)}
                      className="text-stone-400 hover:text-brand-600 hover:bg-brand-50 p-1 rounded"
                      title={`Reset password — email ${u.name || 'user'} a temporary password, or set one yourself`}>
                      <Key size={14}/>
                    </button>
                    <button
                      onClick={() => setUserLoa(u.id, !isLoa)}
                      className={`p-1 rounded ${isLoa ? 'text-emerald-600 hover:bg-emerald-50' : 'text-stone-400 hover:text-amber-600 hover:bg-amber-50'}`}
                      title={isLoa ? 'Return from leave of absence' : 'Set as on leave of absence'}>
                      {isLoa ? <RotateCcw size={14}/> : <CalendarOff size={14}/>}
                    </button>
                    <button onClick={() => removeUser(u.id)} className="text-stone-400 hover:text-rose-600 p-1" title="Remove user">
                      <Trash2 size={14}/>
                    </button>
                  </>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {reassignTarget && (
        <ReassignLeadsModal
          target={reassignTarget}
          users={config.users}
          currentUserId={currentUserId}
          busy={reassignBusy}
          onConfirm={confirmReassign}
          onCancel={() => !reassignBusy && setReassignTarget(null)}
        />
      )}

      {loaReturnTarget && (
        <ReturnFromLoaModal
          target={loaReturnTarget}
          busy={loaReturnBusy}
          onConfirm={confirmLoaReturn}
          onCancel={() => !loaReturnBusy && setLoaReturnTarget(null)}
        />
      )}

      {resetTarget && (
        <ResetPasswordModal
          target={resetTarget}
          busy={resetBusy}
          result={resetResult}
          error={resetError}
          onConfirm={confirmResetPassword}
          onClose={closeResetPassword}
        />
      )}
    </div>
  );
}

/* ===================== REASSIGN LEADS MODAL ===================== */
function ReassignLeadsModal({ target, users, currentUserId, busy, onConfirm, onCancel }) {
  // Eligible targets: any active user EXCEPT the one being changed AND not on LOA.
  // 'u_1' (Unassigned) is always available as a safe default.
  const eligibleUsers = users.filter(u =>
    u.id !== target.id && u.id !== 'u_1' && !u.onLeaveOfAbsence
  );
  const [selected, setSelected] = useState('u_1');

  const selectedName =
    selected === 'u_1' ? 'Unassigned' :
    eligibleUsers.find(u => u.id === selected)?.name || 'this user';

  const isLoa = target.action === 'loa';
  const title = isLoa ? 'Set as Leave of Absence' : 'Reassign leads before deleting';
  const intro = isLoa
    ? <><strong>{target.name}</strong> has {target.leadCount} lead{target.leadCount === 1 ? '' : 's'} assigned. While they're on leave, their leads need to move to someone else.</>
    : <><strong>{target.name}</strong> has {target.leadCount} lead{target.leadCount === 1 ? '' : 's'} assigned. Choose where these leads should go.</>;
  const confirmLabel = isLoa ? 'Reassign and Set on Leave' : 'Reassign and Delete';
  const confirmIcon = isLoa ? <CalendarOff size={13}/> : <Trash2 size={13}/>;
  const confirmClass = isLoa
    ? 'bg-amber-600 hover:bg-amber-700 disabled:bg-amber-300'
    : 'bg-rose-600 hover:bg-rose-700 disabled:bg-rose-300';

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
      <div className="bg-white rounded-lg max-w-md w-full shadow-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-stone-200">
          <div className="text-base font-semibold text-stone-900">{title}</div>
          <div className="text-xs text-stone-500 mt-1">{intro}</div>
        </div>

        <div className="px-5 py-4">
          <label className="block text-[11px] uppercase tracking-widest text-stone-500 font-semibold mb-2">Reassign to</label>
          <select
            value={selected}
            onChange={(e) => setSelected(e.target.value)}
            disabled={busy}
            className="w-full px-3 py-2 border border-stone-200 rounded-md text-sm focus:outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500 disabled:bg-stone-50">
            <option value="u_1">Unassigned (admin will redistribute later)</option>
            {eligibleUsers.length > 0 && <optgroup label="Sales team">
              {eligibleUsers.map(u => (
                <option key={u.id} value={u.id}>
                  {u.name}{u.id === currentUserId ? ' (you)' : ''}{u.role === 'admin' ? ' · admin' : ''}
                </option>
              ))}
            </optgroup>}
          </select>

          <div className="mt-3 px-3 py-2 bg-stone-50 border border-stone-200 rounded text-xs text-stone-600 leading-relaxed">
            {selected === 'u_1'
              ? <>All {target.leadCount} lead{target.leadCount === 1 ? '' : 's'} will be marked Unassigned. No email will be sent.</>
              : <><strong>{selectedName}</strong> will receive a single summary email listing all {target.leadCount} reassigned lead{target.leadCount === 1 ? '' : 's'}.</>
            }
            {isLoa && (
              <div className="mt-1.5 text-stone-500">
                <strong>{target.name}</strong>'s account stays active — they can still sign in and view My Closed.
                They won't appear in lead-assignment dropdowns until you return them from leave.
              </div>
            )}
          </div>
        </div>

        <div className="px-5 py-3 bg-stone-50 border-t border-stone-200 flex justify-end gap-2">
          <button
            onClick={onCancel}
            disabled={busy}
            className="px-3 py-1.5 border border-stone-200 hover:bg-white text-stone-700 text-sm font-semibold rounded-md disabled:opacity-50">
            Cancel
          </button>
          <button
            onClick={() => onConfirm(selected)}
            disabled={busy}
            className={`px-3 py-1.5 ${confirmClass} text-white text-sm font-semibold rounded-md flex items-center gap-1.5`}>
            {busy
              ? <><RefreshCw size={13} className="animate-spin"/> Working…</>
              : <>{confirmIcon} {confirmLabel}</>
            }
          </button>
        </div>
      </div>
    </div>
  );
}

function ReturnFromLoaModal({ target, busy, onConfirm, onCancel }) {
  // Default to "reassign back" since that's the usual intent when someone returns from leave.
  const [reassignBack, setReassignBack] = useState(true);

  const count = target.restorableCount;

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
      <div className="bg-white rounded-lg max-w-md w-full shadow-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-stone-200">
          <div className="text-base font-semibold text-stone-900">Return {target.name} from leave</div>
          <div className="text-xs text-stone-500 mt-1">
            <strong>{target.name}</strong> has {count} lead{count === 1 ? '' : 's'} that {count === 1 ? 'was' : 'were'} reassigned to other reps when they went on leave. How would you like to handle {count === 1 ? 'it' : 'them'}?
          </div>
        </div>

        <div className="px-5 py-4 space-y-2">
          <label className={`flex items-start gap-3 p-3 border rounded-md cursor-pointer transition-colors ${
            reassignBack ? 'border-brand-400 bg-brand-50' : 'border-stone-200 hover:bg-stone-50'
          }`}>
            <input
              type="radio"
              checked={reassignBack}
              onChange={() => setReassignBack(true)}
              disabled={busy}
              className="mt-0.5 accent-brand-500"
            />
            <div className="flex-1 min-w-0">
              <div className="text-sm font-semibold text-stone-900">Reassign {count} lead{count === 1 ? '' : 's'} back to {target.name}</div>
              <div className="text-xs text-stone-500 mt-0.5">
                {target.name} gets a welcome-back email with a summary. Leads that have been intentionally moved elsewhere since they left aren't touched.
              </div>
            </div>
          </label>

          <label className={`flex items-start gap-3 p-3 border rounded-md cursor-pointer transition-colors ${
            !reassignBack ? 'border-brand-400 bg-brand-50' : 'border-stone-200 hover:bg-stone-50'
          }`}>
            <input
              type="radio"
              checked={!reassignBack}
              onChange={() => setReassignBack(false)}
              disabled={busy}
              className="mt-0.5 accent-brand-500"
            />
            <div className="flex-1 min-w-0">
              <div className="text-sm font-semibold text-stone-900">Leave the leads with their current assignees</div>
              <div className="text-xs text-stone-500 mt-0.5">
                {target.name} returns to the assignment rotation but starts with no leads. The reps who took over keep them.
              </div>
            </div>
          </label>
        </div>

        <div className="px-5 py-3 bg-stone-50 border-t border-stone-200 flex justify-end gap-2">
          <button
            onClick={onCancel}
            disabled={busy}
            className="px-3 py-1.5 border border-stone-200 hover:bg-white text-stone-700 text-sm font-semibold rounded-md disabled:opacity-50">
            Cancel
          </button>
          <button
            onClick={() => onConfirm(reassignBack)}
            disabled={busy}
            className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-300 text-white text-sm font-semibold rounded-md flex items-center gap-1.5">
            {busy
              ? <><RefreshCw size={13} className="animate-spin"/> Working…</>
              : <><RotateCcw size={13}/> Return from Leave</>
            }
          </button>
        </div>
      </div>
    </div>
  );
}

/* ===================== RESET PASSWORD MODAL =====================
 * Confirms an admin wants to reset another user's password, then shows
 * the outcome inline (success or error). Two ways (Nov 2026, Erin):
 *
 *   Email  — the Cloud Function generates a random password and emails it
 *            straight to the user; the admin never sees it (unless the email
 *            fails, when the error message carries it so it can be shared).
 *   Manual — the admin types one (or clicks Generate), it's applied with no
 *            email, and shown here once to copy and share by text / in person.
 *
 * Either way the user is asked to choose their own at their next sign-in
 * (users/{uid}.mustChangePassword → ChangePasswordScreen).
 */
function ResetPasswordModal({ target, busy, result, error, onConfirm, onClose }) {
  // Three states rendered as three different bodies:
  //   1. Initial     — confirm the action
  //   2. Success     — result is set
  //   3. Error       — error is set (email mode: usually with the new password embedded)
  const state = result ? 'success' : error ? 'error' : 'confirm';
  const canEmail = !!target.email;
  const [mode, setMode] = useState(canEmail ? 'email' : 'manual');
  const [pw, setPw] = useState(canEmail ? '' : generateStrongPassword(12));
  const [copied, setCopied] = useState(false);
  const pwIssue = mode === 'manual' ? passwordProblem(pw) : '';
  const strength = useMemo(() => scorePassword(pw), [pw]);

  const chooseMode = (m) => {
    setMode(m);
    if (m === 'manual' && !pw) setPw(generateStrongPassword(12));
  };
  const copyPw = async () => {
    try { await navigator.clipboard.writeText(pw); setCopied(true); setTimeout(() => setCopied(false), 1800); }
    catch { /* clipboard blocked — the password is on screen to copy by hand */ }
  };
  const submit = () => {
    if (busy) return;
    if (mode === 'manual') { if (!pwIssue) onConfirm(pw); }
    else onConfirm();
  };

  const modeBtn = (m, label, disabled) => (
    <button type="button" onClick={() => chooseMode(m)} disabled={disabled || busy}
      aria-pressed={mode === m}
      className={`flex-1 px-3 py-2 text-xs font-semibold rounded-md border transition-colors disabled:opacity-40 ${
        mode === m ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-stone-200 bg-white text-stone-600 hover:bg-stone-50'}`}>
      {label}
    </button>
  );

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
      <div className="bg-white rounded-lg max-w-md w-full shadow-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-stone-200">
          <div className="flex items-center gap-2 mb-1">
            <Key size={18} className={state === 'success' ? 'text-emerald-600 shrink-0' : state === 'error' ? 'text-amber-600 shrink-0' : 'text-brand-600 shrink-0'}/>
            <div className="text-base font-semibold text-stone-900">
              {state === 'success' && (result.manual ? 'Password set' : 'Password reset')}
              {state === 'error'   && (mode === 'manual' ? 'Password not changed' : 'Password reset — email failed')}
              {state === 'confirm' && 'Reset password'}
            </div>
          </div>
          <div className="text-xs text-stone-500 mt-1 truncate">
            For <strong>{target.name}</strong>{target.email ? ` (${target.email})` : ''}
          </div>
        </div>

        <div className="px-5 py-4 space-y-3">
          {state === 'confirm' && (
            <>
              <div className="flex gap-2" role="group" aria-label="How to reset">
                {modeBtn('email', 'Email a temporary password', !canEmail)}
                {modeBtn('manual', 'Set it myself', false)}
              </div>
              <div className="text-sm text-stone-700 leading-relaxed">
                {target.name}'s current password stops working immediately.
              </div>
              {mode === 'email' ? (
                <div className="p-3 border border-stone-200 rounded-md bg-stone-50 text-xs text-stone-700 leading-relaxed">
                  <strong>What happens next:</strong>
                  <ol className="mt-1.5 ml-4 list-decimal space-y-0.5">
                    <li>{target.name} receives an email with a new temporary password</li>
                    <li>When they sign in with it, they're asked to choose their own</li>
                    <li>You never see the new password — it's sent straight to their inbox</li>
                  </ol>
                </div>
              ) : (
                <div className="space-y-2">
                  <label className="block text-[11px] uppercase tracking-wider font-semibold text-stone-500" htmlFor="reset-manual-pw">
                    New temporary password
                  </label>
                  <div className="flex gap-2">
                    <input id="reset-manual-pw" type="text" value={pw} autoComplete="off" spellCheck={false}
                      onChange={e => setPw(e.target.value)} disabled={busy}
                      className="flex-1 min-w-0 px-3 py-2 border border-stone-200 rounded-md text-sm font-mono focus:outline-none focus:ring-2 focus:ring-brand-500/30"/>
                    <button type="button" onClick={() => setPw(generateStrongPassword(12))} disabled={busy}
                      className="px-2.5 py-1.5 border border-stone-200 hover:bg-stone-50 text-xs font-semibold rounded-md flex items-center gap-1.5 text-stone-700 shrink-0"
                      title="Generate a strong password">
                      <Sparkles size={12} className="text-brand-500"/> Generate
                    </button>
                  </div>
                  {pw && (
                    <div className="flex items-center gap-2">
                      <div className="flex-1 flex gap-1">
                        {[0, 1, 2, 3].map(i => (
                          <div key={i} className={`h-1.5 flex-1 rounded-full ${i < strength.segments ? strength.barColor : 'bg-stone-200'}`}/>
                        ))}
                      </div>
                      <span className={`text-[10px] uppercase tracking-wider font-semibold whitespace-nowrap ${strength.textColor}`}>{strength.label}</span>
                    </div>
                  )}
                  {pwIssue && pw && <div className="text-xs text-rose-600">{pwIssue}</div>}
                  <div className="p-3 border border-stone-200 rounded-md bg-stone-50 text-xs text-stone-700 leading-relaxed">
                    No email is sent. You'll share this password with {target.name} yourself; when they sign in with it, they're asked to choose their own.
                  </div>
                </div>
              )}
            </>
          )}

          {state === 'success' && !result.manual && (
            <div className="p-3 border border-emerald-200 rounded-md bg-emerald-50">
              <div className="flex items-start gap-2">
                <Check size={16} className="text-emerald-600 shrink-0 mt-0.5"/>
                <div className="text-sm text-emerald-900 leading-relaxed">
                  New temporary password sent to <strong>{result.emailSentTo || target.email}</strong>. They can sign in with it right away.
                </div>
              </div>
            </div>
          )}

          {state === 'success' && result.manual && (
            <div className="p-3 border border-emerald-200 rounded-md bg-emerald-50 space-y-2">
              <div className="flex items-start gap-2">
                <Check size={16} className="text-emerald-600 shrink-0 mt-0.5"/>
                <div className="text-sm text-emerald-900 leading-relaxed">
                  Password changed. Share it with <strong>{target.name}</strong> directly — it won't be shown again.
                </div>
              </div>
              <div className="flex gap-2">
                <div className="flex-1 min-w-0 px-3 py-2 bg-white border border-emerald-200 rounded-md text-sm font-mono text-stone-900 break-all select-all" data-testid="reset-manual-result">{pw}</div>
                <button type="button" onClick={copyPw}
                  className="px-2.5 py-1.5 border border-emerald-200 bg-white hover:bg-emerald-50 text-xs font-semibold rounded-md flex items-center gap-1.5 text-emerald-800 shrink-0">
                  {copied ? <><Check size={12}/> Copied</> : <><Copy size={12}/> Copy</>}
                </button>
              </div>
              <div className="text-xs text-emerald-800">They'll be asked to choose their own password when they sign in.</div>
            </div>
          )}

          {state === 'error' && (
            <div className="p-3 border border-amber-200 rounded-md bg-amber-50">
              <div className="flex items-start gap-2">
                <AlertTriangle size={16} className="text-amber-700 shrink-0 mt-0.5"/>
                <div className="text-sm text-amber-900 leading-relaxed break-words">
                  {error}
                </div>
              </div>
              {mode === 'email' && (
                <div className="mt-2 text-xs text-amber-800">
                  If the message above contains a password, share it with {target.name} directly (e.g. text or in-person). Their old password no longer works.
                </div>
              )}
            </div>
          )}
        </div>

        <div className="px-5 py-3 bg-stone-50 border-t border-stone-200 flex justify-end gap-2">
          {state === 'confirm' ? (
            <>
              <button
                onClick={onClose}
                disabled={busy}
                className="px-3 py-1.5 border border-stone-200 hover:bg-white text-stone-700 text-sm font-semibold rounded-md disabled:opacity-50">
                Cancel
              </button>
              <button
                onClick={submit}
                disabled={busy || !!pwIssue}
                className="px-3 py-1.5 bg-brand-600 hover:bg-brand-700 disabled:bg-brand-300 text-white text-sm font-semibold rounded-md flex items-center gap-1.5">
                {busy
                  ? <><RefreshCw size={13} className="animate-spin"/> Resetting…</>
                  : mode === 'manual'
                    ? <><Key size={13}/> Set password</>
                    : <><Key size={13}/> Reset & email new password</>
                }
              </button>
            </>
          ) : (
            <button
              onClick={onClose}
              className="px-3 py-1.5 bg-stone-900 hover:bg-stone-800 text-white text-sm font-semibold rounded-md">
              Close
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/* ===================== CHANGE PASSWORD SCREEN =====================
 * Shown instead of the app when users/{uid}.mustChangePassword is set — after
 * an admin reset (Nov 2026). The user confirms the temporary password and
 * chooses their own; App then clears the flag.
 */
function ChangePasswordScreen({ user, onChanged, onSignOut }) {
  const [form, setForm] = useState({ current: '', next: '', confirm: '' });
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const strength = useMemo(() => scorePassword(form.next), [form.next]);
  const set = (k) => (e) => { setForm(f => ({ ...f, [k]: e.target.value })); setErr(''); };

  const submit = async (e) => {
    e.preventDefault();
    const problem = newPasswordProblem(form);
    if (problem) { setErr(problem); return; }
    setBusy(true);
    try {
      await changeOwnPassword(form.current, form.next);
      await onChanged();
    } catch (ex) {
      setErr(changePasswordError(ex?.code || ''));
      setBusy(false);
    }
  };

  const field = (k, label, autoComplete) => (
    <div>
      <label htmlFor={`cpw-${k}`} className="block text-[11px] uppercase tracking-wider font-semibold text-stone-500 mb-1">{label}</label>
      <input id={`cpw-${k}`} type={show ? 'text' : 'password'} value={form[k]} onChange={set(k)} disabled={busy}
        autoComplete={autoComplete}
        className="w-full px-3 py-2 border border-stone-200 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-brand-500/30"/>
    </div>
  );

  return (
    <AuthShell subtitle="LMT · Choose a new password">
      <form onSubmit={submit} className="space-y-4">
        <div>
          <div className="font-semibold text-stone-900">Hi {user.name || user.email}, choose your own password</div>
          <div className="text-xs text-stone-500 mt-1 leading-relaxed">
            An administrator reset your password. Enter the temporary one you just signed in with, then pick a new one only you know.
          </div>
        </div>
        {field('current', 'Temporary password', 'current-password')}
        {field('next', 'New password', 'new-password')}
        {form.next && (
          <div className="flex items-center gap-2 -mt-2">
            <div className="flex-1 flex gap-1">
              {[0, 1, 2, 3].map(i => (
                <div key={i} className={`h-1.5 flex-1 rounded-full ${i < strength.segments ? strength.barColor : 'bg-stone-200'}`}/>
              ))}
            </div>
            <span className={`text-[10px] uppercase tracking-wider font-semibold whitespace-nowrap ${strength.textColor}`}>{strength.label}</span>
          </div>
        )}
        {field('confirm', 'Confirm new password', 'new-password')}
        <label className="flex items-center gap-2 text-xs text-stone-600">
          <input type="checkbox" checked={show} onChange={e => setShow(e.target.checked)}/> Show passwords
        </label>
        {err && (
          <div className="text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-md px-3 py-2 flex items-center gap-2" role="alert">
            <AlertCircle size={12}/> {err}
          </div>
        )}
        <button type="submit" disabled={busy}
          className="w-full px-3 py-2.5 bg-stone-900 hover:bg-stone-800 disabled:bg-stone-400 text-white text-sm font-semibold rounded-md">
          {busy ? 'Saving…' : 'Save new password'}
        </button>
        <div className="text-center">
          <button type="button" onClick={onSignOut} disabled={busy} className="text-xs text-stone-500 hover:text-stone-900">
            Sign out
          </button>
        </div>
      </form>
    </AuthShell>
  );
}

/* ===================== SCORING RULES VIEW ===================== */











/* ===================== SETTINGS VIEW ===================== */
/* ===================== REPORTS VIEW ===================== */

const CHART_COLORS = ['#ff3300', '#0ea5e9', '#10b981', '#8b5cf6', '#f59e0b', '#ec4899', '#06b6d4', '#84cc16'];

const RANGE_OPTIONS = [
  { value: 7,    label: '7d' },
  { value: 30,   label: '30d' },
  { value: 90,   label: '90d' },
  { value: null, label: 'All' }
];

function filterByRange(leads, days) {
  if (!days) return leads;
  const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
  return leads.filter(l => new Date(l.createdDate).getTime() >= cutoff);
}

function getPriorRange(leads, days) {
  if (!days) return [];
  const now = Date.now();
  const start = now - days * 24 * 60 * 60 * 1000;
  const priorStart = start - days * 24 * 60 * 60 * 1000;
  return leads.filter(l => {
    const t = new Date(l.createdDate).getTime();
    return t >= priorStart && t < start;
  });
}

function pctChange(curr, prior) {
  if (prior === 0) return curr > 0 ? null : 0;
  return ((curr - prior) / prior) * 100;
}

function avgTimeToFirstContactHours(leads) {
  const times = [];
  leads.forEach(l => {
    const firstChange = (l.history || []).find(h => h.type === 'status_change');
    if (firstChange) {
      times.push((new Date(firstChange.timestamp) - new Date(l.createdDate)) / (1000 * 60 * 60));
    }
  });
  if (!times.length) return null;
  return times.reduce((a, b) => a + b, 0) / times.length;
}

function bucketLeadsByDay(leads, days) {
  const buckets = {};
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  const dayCount = days || 30;
  for (let i = dayCount - 1; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
    const key = d.toISOString().slice(0, 10);
    buckets[key] = { date: key, count: 0, label: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) };
  }
  leads.forEach(l => {
    const key = new Date(l.createdDate).toISOString().slice(0, 10);
    if (buckets[key]) buckets[key].count++;
  });
  return Object.values(buckets);
}

function ReportsView({ leads, config }) {
  const [range, setRange] = useState(30);
  // 'all' = the unscoped dashboard (the default). Otherwise a user id.
  const [repFilter, setRepFilter] = useState('all');

  // Scoping happens once, before the range split, so every KPI, chart, table and
  // export downstream inherits it without needing to know the filter exists.
  const scopedLeads = useMemo(
    // Primary only, deliberately. Counting a lead for both its assignee and its
    // secondary would make team totals exceed the real lead count.
    () => repFilter === 'all' ? leads : leads.filter(l => l.assignedTo === repFilter),
    [leads, repFilter]
  );
  const selectedRep = useMemo(
    () => repFilter === 'all' ? null : (config.users || []).find(u => u.id === repFilter) || null,
    [repFilter, config.users]
  );

  const rangeLeads = useMemo(() => filterByRange(scopedLeads, range), [scopedLeads, range]);
  const priorLeads = useMemo(() => getPriorRange(scopedLeads, range), [scopedLeads, range]);

  // ---- KPIs ----
  const kpis = useMemo(() => {
    const total = rangeLeads.length;
    const priorTotal = priorLeads.length;

    const won = rangeLeads.filter(l => l.status === WON_STATUS).length;
    const lost = rangeLeads.filter(l => l.status === 'Lost').length;
    const closed = won + lost;
    const winRate = closed > 0 ? won / closed : null;

    const open = rangeLeads.filter(l => !getClosedStatuses(config).includes(l.status)).length;
    const hot = rangeLeads.filter(l => leadTemperature(l) === 'Hot').length;

    const avgFirstContact = avgTimeToFirstContactHours(rangeLeads);

    return {
      total, priorTotal, totalChange: pctChange(total, priorTotal),
      won, lost, closed, winRate,
      open, hot, avgFirstContact
    };
  }, [rangeLeads, priorLeads]);

  // ---- Time series ----
  const overTimeData = useMemo(
    () => bucketLeadsByDay(rangeLeads, range || 30),
    [rangeLeads, range]
  );

  // ---- Status funnel ----
  const statusData = useMemo(() => config.statuses.map(s => ({
    name: s,
    count: rangeLeads.filter(l => l.status === s).length
  })), [rangeLeads, config.statuses]);

  // ---- Source breakdown ----
  const sourceData = useMemo(() => {
    const counts = {};
    rangeLeads.forEach(l => { counts[l.leadSource] = (counts[l.leadSource] || 0) + 1; });
    return Object.entries(counts).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
  }, [rangeLeads]);

  // ---- Temperature distribution (set by the rep) ----
  const heatData = useMemo(() => {
    const tiers = { Hot: 0, Warm: 0, Cold: 0, 'Not set': 0 };
    rangeLeads.forEach(l => { tiers[leadTemperature(l) || 'Not set']++; });
    return ['Hot', 'Warm', 'Cold', 'Not set'].map(name => ({ name, value: tiers[name] }));
  }, [rangeLeads]);

  // ---- Branch breakdown ----
  const branchData = useMemo(() => {
    const counts = {};
    rangeLeads.forEach(l => {
      const b = l.branch || '— No branch —';
      counts[b] = (counts[b] || 0) + 1;
    });
    return Object.entries(counts).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
  }, [rangeLeads]);

  // ---- Department breakdown ----
  const departmentData = useMemo(() => {
    const counts = {};
    rangeLeads.forEach(l => {
      const d = l.department || '— No department —';
      counts[d] = (counts[d] || 0) + 1;
    });
    return Object.entries(counts).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
  }, [rangeLeads]);

  // ---- Rep leaderboard ----
  const repStats = useMemo(() => {
    return config.users.filter(u => !u.isSystem).map(u => {
      const userLeads = rangeLeads.filter(l => l.assignedTo === u.id);  // primary only — no double counting
      const won = userLeads.filter(l => l.status === WON_STATUS).length;
      const lost = userLeads.filter(l => l.status === 'Lost').length;
      const closed = won + lost;
      const hot = userLeads.filter(l => leadTemperature(l) === 'Hot').length;
      const open = userLeads.filter(l => !getClosedStatuses(config).includes(l.status)).length;
      const stale = userLeads.filter(l => isLeadStale(l, config.staleness)).length;
      return {
        user: u, total: userLeads.length, open, won, closed, hot, stale,
        winRate: closed > 0 ? won / closed : null
      };
    }).sort((a, b) => b.total - a.total);
  }, [rangeLeads, config.users, config.staleness]);

  if (leads.length === 0) {
    return <EmptyState icon={BarChart3} title="No data to report yet" subtitle="Add some leads to start seeing pipeline metrics here."/>;
  }

  // ---- Exports ----
  const rangeLabel = range ? `Last ${range} days` : 'All time';
  const generatedAt = new Date().toLocaleString();

  const exportExcel = () => {
    const wb = XLSX.utils.book_new();
    const userMap = Object.fromEntries(config.users.map(u => [u.id, u]));

    // Summary sheet
    const summary = [
      ['Bobcat of Indy · LMT Report'],
      [],
      ['Generated', generatedAt],
      ['Range', rangeLabel],
      ['Sales Rep', selectedRep ? selectedRep.name : 'All reps'],
      ['Leads in range', rangeLeads.length],
      [],
      ['KPI', 'Value'],
      ['Total Leads', kpis.total],
      ['Open Pipeline', kpis.open],
      ['Hot Leads', kpis.hot],
      ['Won', kpis.won],
      ['Lost', kpis.lost],
      ['Closed', kpis.closed],
      ['Win Rate', kpis.winRate !== null ? Math.round(kpis.winRate * 100) + '%' : '—'],
      ['Avg Time to First Contact', kpis.avgFirstContact !== null ? formatAge(kpis.avgFirstContact) : '—']
    ];
    if (range && kpis.totalChange !== null && kpis.totalChange !== undefined) {
      summary.push(['Total vs Prior Period', (kpis.totalChange > 0 ? '+' : '') + Math.round(kpis.totalChange) + '%']);
    }
    const summarySheet = XLSX.utils.aoa_to_sheet(summary);
    summarySheet['!cols'] = [{ wch: 28 }, { wch: 20 }];
    XLSX.utils.book_append_sheet(wb, summarySheet, 'Summary');

    // Leads Over Time
    const timeSheet = XLSX.utils.aoa_to_sheet([['Date', 'Count'], ...overTimeData.map(d => [d.date, d.count])]);
    timeSheet['!cols'] = [{ wch: 14 }, { wch: 10 }];
    XLSX.utils.book_append_sheet(wb, timeSheet, 'Leads Over Time');

    // By Status
    const statusSheet = XLSX.utils.aoa_to_sheet([['Status', 'Count'], ...statusData.map(s => [s.name, s.count])]);
    statusSheet['!cols'] = [{ wch: 18 }, { wch: 10 }];
    XLSX.utils.book_append_sheet(wb, statusSheet, 'By Status');

    // By Source
    const sourceSheet = XLSX.utils.aoa_to_sheet([['Source', 'Count'], ...sourceData.map(s => [s.name, s.value])]);
    sourceSheet['!cols'] = [{ wch: 22 }, { wch: 10 }];
    XLSX.utils.book_append_sheet(wb, sourceSheet, 'By Source');

    // By Heat
    const heatSheet = XLSX.utils.aoa_to_sheet([['Temperature', 'Count'], ...heatData.map(h => [h.name, h.value])]);
    heatSheet['!cols'] = [{ wch: 14 }, { wch: 10 }];
    XLSX.utils.book_append_sheet(wb, heatSheet, 'By Temperature');

    // By Branch
    const branchSheet = XLSX.utils.aoa_to_sheet([['Branch', 'Count'], ...branchData.map(b => [b.name, b.value])]);
    branchSheet['!cols'] = [{ wch: 22 }, { wch: 10 }];
    XLSX.utils.book_append_sheet(wb, branchSheet, 'By Branch');

    const deptSheet = XLSX.utils.aoa_to_sheet([['Department', 'Count'], ...departmentData.map(d => [d.name, d.value])]);
    deptSheet['!cols'] = [{ wch: 22 }, { wch: 10 }];
    XLSX.utils.book_append_sheet(wb, deptSheet, 'By Department');

    // Rep Performance
    const repHeaders = ['Rep', 'Email', 'Role', 'Total', 'Open', 'Hot', 'Stale', 'Won', 'Lost', 'Closed', 'Win Rate'];
    const repRows = repStats.map(r => [
      r.user.name, r.user.email, r.user.role === 'admin' ? 'Admin' : 'Sales Rep',
      r.total, r.open, r.hot, r.stale, r.won, r.closed - r.won, r.closed,
      r.winRate !== null ? Math.round(r.winRate * 100) + '%' : '—'
    ]);
    const repSheet = XLSX.utils.aoa_to_sheet([repHeaders, ...repRows]);
    repSheet['!cols'] = [{ wch: 22 }, { wch: 24 }, { wch: 10 }, { wch: 8 }, { wch: 8 }, { wch: 8 }, { wch: 8 }, { wch: 8 }, { wch: 8 }, { wch: 8 }, { wch: 10 }];
    XLSX.utils.book_append_sheet(wb, repSheet, 'Rep Performance');

    // Lead Detail
    const leadHeaders = [
      'Customer Name', 'Company Name', 'Email', 'Phone', 'Branch', 'ZIP', 'Status', 'Lead Source',
      'Temperature', 'Keywords', 'Form Title', 'Comment',
      'Date Submitted', 'Created Date', 'Date Assigned', 'Assigned To'
    ];
    const leadRows = rangeLeads.map(l => {
      return [
        l.customerName, l.companyName || '', l.contactEmail, l.phone, l.branch, l.zip, l.status, formatLeadSource(l),
        leadTemperature(l), l.prospectKeywords || '', l.formTitle, l.comment,
        l.dateSubmitted, l.createdDate, l.dateAssigned || '',
        userMap[l.assignedTo]?.name || ''
      ];
    });
    const leadSheet = XLSX.utils.aoa_to_sheet([leadHeaders, ...leadRows]);
    leadSheet['!cols'] = leadHeaders.map(h => ({ wch: Math.min(h.length + 6, 30) }));
    XLSX.utils.book_append_sheet(wb, leadSheet, 'Lead Detail');

    const dateStr = new Date().toISOString().slice(0, 10);
    const rangeStr = range ? `${range}d` : 'all';
    // Slugged rep name in the filename so a folder of exports stays legible.
    const repStr = selectedRep
      ? '-' + selectedRep.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
      : '';
    XLSX.writeFile(wb, `ind-lmt-report${repStr}-${rangeStr}-${dateStr}.xlsx`);
  };

  const printReport = () => {
    window.print();
  };

  return (
    <div className="space-y-4">
      {/* Print-only header (only visible when printing) */}
      <div className="print-only mb-6 pb-4 border-b border-stone-300">
        <div className="flex items-center gap-3 mb-2">
          <div className="w-10 h-10 bg-brand-500 flex items-center justify-center rounded-sm">
            <span className="font-display text-2xl font-bold text-white">B</span>
          </div>
          <div>
            <div className="font-display text-2xl font-bold tracking-wide">BOBCAT OF INDY</div>
            <div className="text-xs uppercase tracking-widest text-stone-500">
              LMT Report{selectedRep ? ` · ${selectedRep.name}` : ''}
            </div>
          </div>
        </div>
        <div className="text-xs text-stone-600 mt-3">
          <span className="font-semibold">Sales Rep:</span> {selectedRep ? selectedRep.name : 'All reps'}{' · '}
          <span className="font-semibold">Range:</span> {rangeLabel}{' · '}
          <span className="font-semibold">Generated:</span> {generatedAt}{' · '}
          <span className="font-semibold">Leads in range:</span> {rangeLeads.length}
        </div>
      </div>

      {/* Range selector + Export toolbar (hidden in print) */}
      <div className="flex items-center justify-between gap-3 flex-wrap no-print">
        <div className="text-sm text-stone-600">
          Showing {rangeLeads.length} lead{rangeLeads.length === 1 ? '' : 's'}
          {selectedRep && <> assigned to <span className="font-semibold text-stone-900">{selectedRep.name}</span></>}
          {range && <> created in the last <span className="font-semibold text-stone-900">{range} days</span></>}
          {!range && <> (all time)</>}
        </div>
        <div className="flex items-center gap-2">
          <button onClick={exportExcel}
            className="px-3 py-2 text-xs font-semibold border border-stone-200 hover:bg-stone-50 rounded-md flex items-center gap-1.5 text-stone-700">
            <FileSpreadsheet size={13} className="text-emerald-700"/> Export Excel
          </button>
          <button onClick={printReport}
            className="px-3 py-2 text-xs font-semibold border border-stone-200 hover:bg-stone-50 rounded-md flex items-center gap-1.5 text-stone-700">
            <Printer size={13}/> Print / PDF
          </button>
          <div className="w-px h-6 bg-stone-200 mx-1"/>
          <RepSelector value={repFilter} onChange={setRepFilter} config={config}/>
          <RangeSelector value={range} onChange={setRange}/>
        </div>
      </div>

      {selectedRep && rangeLeads.length === 0 && (
        <div className="flex items-start gap-3 px-3.5 py-3 bg-stone-100 border border-stone-200 rounded-lg no-print">
          <AlertCircle size={16} className="text-stone-500 shrink-0 mt-0.5"/>
          <div className="text-xs text-stone-600 leading-relaxed">
            <span className="font-semibold text-stone-800">{selectedRep.name}</span> has no leads
            {range ? ` created in the last ${range} days` : ''}. Try a wider range, or{' '}
            <button onClick={() => setRepFilter('all')} className="underline font-semibold text-brand-700 hover:text-brand-800">
              show all reps
            </button>.
          </div>
        </div>
      )}

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <KpiCard label="Total Leads"    value={kpis.total}    change={range ? kpis.totalChange : null}/>
        <KpiCard label="Open Pipeline"  value={kpis.open}     subtitle={`${kpis.hot} hot`}/>
        <KpiCard label="Won / Lost"     value={`${kpis.won} / ${kpis.lost}`} subtitle={kpis.closed > 0 ? `${kpis.closed} closed` : 'no closed deals yet'}/>
        <KpiCard label="Win Rate"       value={kpis.winRate !== null ? `${Math.round(kpis.winRate * 100)}%` : '—'} subtitle={kpis.closed > 0 ? `of ${kpis.closed} closed` : 'no closed deals'} accent={kpis.winRate !== null && kpis.winRate >= 0.5 ? 'good' : null}/>
        <KpiCard label="Avg First Contact" value={kpis.avgFirstContact !== null ? formatAge(kpis.avgFirstContact) : '—'} subtitle="created → first status change"/>
      </div>

      {/* Leads Over Time */}
      <ChartCard title="Leads Over Time" subtitle="New leads created per day">
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={overTimeData} margin={{ top: 5, right: 12, bottom: 5, left: -16 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" vertical={false}/>
            <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#78716c' }} interval={Math.max(0, Math.floor(overTimeData.length / 12))}/>
            <YAxis tick={{ fontSize: 10, fill: '#78716c' }} allowDecimals={false}/>
            <Tooltip
              cursor={{ fill: '#fafaf9' }}
              contentStyle={{ fontSize: 12, border: '1px solid #e7e5e4', borderRadius: 6, padding: '6px 10px' }}
              labelStyle={{ fontWeight: 600, color: '#1c1917' }}
            />
            <Bar dataKey="count" fill="#ff3300" radius={[3, 3, 0, 0]}/>
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>

      {/* Two-column row: Status & Source */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <ChartCard title="Pipeline by Status" subtitle="Where leads sit right now">
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={statusData} layout="vertical" margin={{ top: 5, right: 12, bottom: 5, left: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" horizontal={false}/>
              <XAxis type="number" tick={{ fontSize: 10, fill: '#78716c' }} allowDecimals={false}/>
              <YAxis type="category" dataKey="name" width={92} tick={{ fontSize: 11, fill: '#44403c' }}/>
              <Tooltip
                cursor={{ fill: '#fafaf9' }}
                contentStyle={{ fontSize: 12, border: '1px solid #e7e5e4', borderRadius: 6 }}
              />
              <Bar dataKey="count" radius={[0, 3, 3, 0]}>
                {statusData.map((entry, i) => (
                  <Cell key={i} fill={statusBarColor(entry.name)}/>
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Lead Source Mix" subtitle="Where new leads came from">
          {sourceData.length === 0 ? (
            <div className="h-[240px] flex items-center justify-center text-sm text-stone-400 italic">No data</div>
          ) : (
            <ResponsiveContainer width="100%" height={240}>
              <PieChart>
                <Pie data={sourceData} dataKey="value" nameKey="name" cx="40%" cy="50%" outerRadius={80} innerRadius={45} paddingAngle={2}>
                  {sourceData.map((_, i) => <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]}/>)}
                </Pie>
                <Tooltip
                  contentStyle={{ fontSize: 12, border: '1px solid #e7e5e4', borderRadius: 6 }}
                  formatter={(value, name) => [`${value} lead${value === 1 ? '' : 's'}`, name]}
                />
              </PieChart>
            </ResponsiveContainer>
          )}
          {/* Manual legend so we can show counts */}
          {sourceData.length > 0 && (
            <div className="flex flex-wrap gap-x-4 gap-y-1.5 mt-2 px-1">
              {sourceData.map((s, i) => (
                <div key={s.name} className="flex items-center gap-1.5 text-xs">
                  <span className="w-2.5 h-2.5 rounded-sm" style={{ background: CHART_COLORS[i % CHART_COLORS.length] }}/>
                  <span className="text-stone-700">{s.name}</span>
                  <span className="text-stone-500 font-mono">{s.value}</span>
                </div>
              ))}
            </div>
          )}
        </ChartCard>
      </div>

      {/* Two-column row: Temperature & Branch */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <ChartCard title="Temperature" subtitle="Hot, warm and cold, as set by the reps">
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={heatData} layout="vertical" margin={{ top: 5, right: 12, bottom: 5, left: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" horizontal={false}/>
              <XAxis type="number" tick={{ fontSize: 10, fill: '#78716c' }} allowDecimals={false}/>
              <YAxis type="category" dataKey="name" width={60} tick={{ fontSize: 11, fill: '#44403c' }}/>
              <Tooltip cursor={{ fill: '#fafaf9' }} contentStyle={{ fontSize: 12, border: '1px solid #e7e5e4', borderRadius: 6 }}/>
              <Bar dataKey="value" radius={[0, 3, 3, 0]}>
                {heatData.map((entry, i) => (
                  <Cell key={i} fill={heatBarColor(entry.name)}/>
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Leads by Branch" subtitle="Geographic distribution">
          {branchData.length === 0 ? (
            <div className="h-[200px] flex items-center justify-center text-sm text-stone-400 italic">No data</div>
          ) : (
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={branchData} layout="vertical" margin={{ top: 5, right: 12, bottom: 5, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" horizontal={false}/>
                <XAxis type="number" tick={{ fontSize: 10, fill: '#78716c' }} allowDecimals={false}/>
                <YAxis type="category" dataKey="name" width={100} tick={{ fontSize: 11, fill: '#44403c' }}/>
                <Tooltip cursor={{ fill: '#fafaf9' }} contentStyle={{ fontSize: 12, border: '1px solid #e7e5e4', borderRadius: 6 }}/>
                <Bar dataKey="value" fill="#0ea5e9" radius={[0, 3, 3, 0]}/>
              </BarChart>
            </ResponsiveContainer>
          )}
        </ChartCard>

        <ChartCard title="Leads by Department" subtitle="Category breakdown">
          {departmentData.length === 0 ? (
            <div className="h-[200px] flex items-center justify-center text-sm text-stone-400 italic">No data</div>
          ) : (
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={departmentData} layout="vertical" margin={{ top: 5, right: 12, bottom: 5, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" horizontal={false}/>
                <XAxis type="number" tick={{ fontSize: 10, fill: '#78716c' }} allowDecimals={false}/>
                <YAxis type="category" dataKey="name" width={100} tick={{ fontSize: 11, fill: '#44403c' }}/>
                <Tooltip cursor={{ fill: '#fafaf9' }} contentStyle={{ fontSize: 12, border: '1px solid #e7e5e4', borderRadius: 6 }}/>
                <Bar dataKey="value" fill="#8b5cf6" radius={[0, 3, 3, 0]}/>
              </BarChart>
            </ResponsiveContainer>
          )}
        </ChartCard>
      </div>

      {/* Rep Leaderboard — hidden when scoped to a single rep, where a
          one-row "leaderboard" says nothing the KPI cards above haven't. */}
      {!selectedRep && (
      <ChartCard title="Sales Team Performance" subtitle="Activity and outcomes per rep" icon={Trophy}>
        {repStats.length === 0 ? (
          <div className="py-8 text-center text-sm text-stone-400 italic">No sales reps yet — add team members in Users.</div>
        ) : (
          <div className="overflow-x-auto scrollbar-thin -mx-4">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-[10px] uppercase tracking-widest text-stone-500 border-b border-stone-200">
                  <th className="px-4 py-2 text-left font-semibold">Rep</th>
                  <th className="px-3 py-2 text-right font-semibold">Total</th>
                  <th className="px-3 py-2 text-right font-semibold">Open</th>
                  <th className="px-3 py-2 text-right font-semibold">Hot</th>
                  <th className="px-3 py-2 text-right font-semibold">Stale</th>
                  <th className="px-3 py-2 text-right font-semibold">Won</th>
                  <th className="px-3 py-2 text-right font-semibold">Win Rate</th>
                </tr>
              </thead>
              <tbody>
                {repStats.map(rep => (
                  <tr key={rep.user.id} className="border-b border-stone-100 hover:bg-stone-50">
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2">
                        <div className="w-7 h-7 rounded-full bg-stone-100 text-stone-600 text-[10px] font-semibold uppercase flex items-center justify-center">
                          {rep.user.name.split(' ').map(s => s[0]).join('').slice(0, 2)}
                        </div>
                        <div>
                          <div className="font-medium text-stone-900">{rep.user.name}</div>
                          {rep.user.role === 'admin' && <div className="text-[10px] uppercase tracking-wider text-brand-700 font-semibold">Admin</div>}
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono font-semibold text-stone-900">{rep.total}</td>
                    <td className="px-3 py-2.5 text-right font-mono text-stone-700">{rep.open}</td>
                    <td className="px-3 py-2.5 text-right font-mono text-brand-700 font-semibold">{rep.hot || ''}</td>
                    <td className="px-3 py-2.5 text-right font-mono">{rep.stale > 0 ? <span className="text-rose-600 font-semibold">{rep.stale}</span> : <span className="text-stone-300">—</span>}</td>
                    <td className="px-3 py-2.5 text-right font-mono text-emerald-700">{rep.won || ''}</td>
                    <td className="px-3 py-2.5 text-right font-mono">
                      {rep.winRate !== null
                        ? <span className={rep.winRate >= 0.5 ? 'text-emerald-700 font-semibold' : 'text-stone-700'}>{Math.round(rep.winRate * 100)}%</span>
                        : <span className="text-stone-300">—</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </ChartCard>
      )}
    </div>
  );
}

// Scopes the whole Reports tab to one rep. Defaults to 'all' — the unscoped
// dashboard — so the tab opens exactly as it did before this existed.
// "Unassigned" is offered deliberately: leads parked on the system user are
// worth being able to look at on their own.
function RepSelector({ value, onChange, config }) {
  const users = config.users || [];
  const reps = sortUsersByName(users.filter(u => !u.isSystem));
  const unassigned = users.find(u => u.isSystem);
  const scoped = value !== 'all';

  const options = [
    { value: 'all', label: 'All Reps' },
    ...reps.map(u => ({ value: u.id, label: u.name, hint: u.onLeaveOfAbsence ? 'on leave' : undefined })),
    ...(unassigned ? [{ value: unassigned.id, label: unassigned.name, italic: true }] : [])
  ];

  return (
    <div className="inline-block">
      <SearchableSelect
        value={value}
        onChange={onChange}
        options={options}
        ariaLabel="Filter reporting by sales rep"
        searchPlaceholder="Search reps…"
        renderTrigger={({ selected, open }) => (
          <div className={`relative pl-7 pr-7 py-2 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap ${
            scoped
              ? 'bg-brand-50 border-brand-200 text-brand-700'
              : `bg-white text-stone-700 hover:bg-stone-50 ${open ? 'border-brand-500' : 'border-stone-200'}`
          }`}>
            {selected?.label || 'All Reps'}
            <User size={13} className={`absolute left-2.5 top-1/2 -translate-y-1/2 ${scoped ? 'text-brand-700' : 'text-stone-400'}`}/>
            <ChevronDown size={13} className={`absolute right-2 top-1/2 -translate-y-1/2 ${scoped ? 'text-brand-700' : 'text-stone-400'}`}/>
          </div>
        )}
      />
    </div>
  );
}

function RangeSelector({ value, onChange }) {
  return (
    <div className="flex items-center gap-0.5 bg-stone-100 rounded-md p-1">
      {RANGE_OPTIONS.map(r => (
        <button key={r.label} onClick={() => onChange(r.value)}
          className={`px-3 py-1 text-xs font-semibold rounded transition-colors ${
            value === r.value ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-500 hover:text-stone-700'
          }`}>
          {r.label}
        </button>
      ))}
    </div>
  );
}

function KpiCard({ label, value, change, subtitle, accent }) {
  const accentClass = accent === 'good' ? 'text-emerald-700' : accent === 'bad' ? 'text-rose-700' : 'text-stone-900';
  return (
    <div className="bg-white border border-stone-200 rounded-lg p-3 md:p-4">
      <div className="text-[10px] uppercase tracking-widest font-semibold text-stone-500">{label}</div>
      <div className={`font-display text-xl md:text-2xl font-bold mt-1 leading-tight ${accentClass}`}>{value}</div>
      {change !== null && change !== undefined && (
        <div className={`text-[11px] mt-1 flex items-center gap-1 font-medium ${
          change > 0 ? 'text-emerald-700' : change < 0 ? 'text-rose-700' : 'text-stone-500'
        }`}>
          {change > 0 ? <TrendingUp size={11}/> : change < 0 ? <TrendingDown size={11}/> : null}
          {change > 0 ? '+' : ''}{Math.round(change)}% vs prior
        </div>
      )}
      {subtitle && (!change && change !== 0) && (
        <div className="text-[11px] mt-1 text-stone-500">{subtitle}</div>
      )}
      {subtitle && (change !== null && change !== undefined) && (
        <div className="text-[11px] mt-0.5 text-stone-400">{subtitle}</div>
      )}
    </div>
  );
}

function ChartCard({ title, subtitle, icon: Icon, children }) {
  return (
    <div className="bg-white border border-stone-200 rounded-lg p-3 md:p-4">
      <div className="mb-3 flex items-center gap-2">
        {Icon && <Icon size={14} className="text-stone-500"/>}
        <div className="min-w-0">
          <div className="text-sm font-semibold text-stone-900 truncate">{title}</div>
          {subtitle && <div className="text-xs text-stone-500 truncate">{subtitle}</div>}
        </div>
      </div>
      {children}
    </div>
  );
}

function statusBarColor(status) {
  const map = {
    New: '#3b82f6', Contacted: '#f59e0b', Working: '#8b5cf6', Qualified: '#8b5cf6', Quoted: '#06b6d4',
    Won: '#10b981', Completed: '#10b981', Lost: '#f43f5e', Unqualified: '#a8a29e',
    Prospect: '#0ea5e9', Pending: '#f59e0b', Wanted: '#06b6d4', Cancelled: '#a8a29e', Dead: '#57534e'
  };
  return map[status] || '#a8a29e';
}

function heatBarColor(tier) {
  const map = { Hot: '#f43f5e', Warm: '#f59e0b', Cold: '#0ea5e9', 'Not set': '#d6d3d1' };
  return map[tier] || '#a8a29e';
}

/* ===================== LEAD ROUTING VIEW ===================== */
// Collects, per location and department, who a lead should go to. The routing
// LOGIC is not built yet — intake still uses branchRouting.js. This tab only
// stores the configuration that logic will read, which is why the banner says so
// plainly rather than letting an admin assume leads are already flowing here.
function LeadRoutingView({ config, onSave, onCreateUser, canEdit = true }) {
  const branches = config.branches || [];
  const departments = getRoutingDepartments(config);
  const [activeBranch, setActiveBranch] = useState(branches[0] || '');
  const [addingFor, setAddingFor] = useState(null);   // routing key awaiting a new rep
  const [showOverview, setShowOverview] = useState(false);

  // Keep the selected tab valid if branches change in Settings underneath us.
  useEffect(() => {
    if (branches.length > 0 && !branches.includes(activeBranch)) setActiveBranch(branches[0]);
  }, [branches, activeBranch]);

  const updateSlot = (branch, department, slotKey, value) => {
    const key = routingKey(branch, department);
    const entry = getRoutingEntry(config, branch, department);
    onSave({
      ...config,
      leadRouting: {
        ...(config.leadRouting || {}),
        [key]: { ...entry, [slotKey]: value }
      }
    });
  };

  // Assignable people: everyone with a real account who is not on leave.
  const assignableUsers = useMemo(
    () => sortUsersByName((config.users || []).filter(u => !u.isSystem && !u.onLeaveOfAbsence)),
    [config.users]
  );

  // Coverage across the whole location, for the tab badges.
  const branchFilled = (branch) => departments.reduce(
    (n, d) => n + countRoutingFilled(getRoutingEntry(config, branch, d)), 0
  );
  const branchTotal = departments.length * ROUTING_SLOTS.length;

  if (branches.length === 0) {
    return <EmptyState icon={Route} title="No locations configured"
      subtitle="Add branches under Settings before setting up lead routing."/>;
  }

  // A rep only ever gets the report — showing them a disabled editor would be
  // worse than not showing the editor at all. No "Back to setup" for them, since
  // there is no setup to go back to.
  if (!canEdit) {
    return <RoutingOverview config={config} readOnly/>;
  }

  // Swapped in rather than layered over, so window.print() picks up the report and
  // not the editor behind it.
  if (showOverview) {
    return <RoutingOverview config={config} onBack={() => setShowOverview(false)}/>;
  }

  return (
    <div className="space-y-4">
      {/* Live. Says plainly what happens and what happens when it can't — an admin
          needs to know a blank Local Primary means the lead falls back, not that it
          quietly goes nowhere. */}
      <div className="flex items-start gap-3 px-3.5 py-3 bg-emerald-50 border border-emerald-200 rounded-lg">
        <CheckCircle2 size={16} className="text-emerald-700 shrink-0 mt-0.5"/>
        <div className="text-xs text-stone-700 leading-relaxed">
          <span className="font-semibold text-stone-900">Routing is live.</span> An incoming lead is matched on
          its location and department. The <span className="font-semibold">Local Primary</span> (or the rep whose
          <span className="font-semibold"> ZIP split</span> matches) is assigned the lead and emailed;
          the <span className="font-semibold">Local Backup</span>, the <span className="font-semibold">Branch Manager</span> and
          the CCs are copied. A form that sends no location still routes when a ZIP split claims its ZIP.
          <span className="block mt-1">
            If it can&rsquo;t match &mdash; no location, no department, a department with no routing set up,
            or a Local Primary who has been removed or is on leave &mdash; the lead stays
            unassigned and notifies
            <span className="font-semibold"> Settings &rarr; Email Notifications &rarr; New Leads</span> instead.
          </span>
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="text-xs text-stone-500">
          Set who each location and department sends leads to.
        </div>
        <button
          onClick={() => setShowOverview(true)}
          className="px-3 py-2 text-xs font-semibold border border-stone-200 hover:bg-stone-50 rounded-md flex items-center gap-1.5 text-stone-700">
          <FileText size={13}/> Routing Logic Overview
        </button>
      </div>

      {/* Location tabs */}
      <div className="flex items-center gap-1 overflow-x-auto scrollbar-thin border-b border-stone-200 -mx-1 px-1">
        {branches.map(branch => {
          const filled = branchFilled(branch);
          const active = branch === activeBranch;
          return (
            <button key={branch} onClick={() => setActiveBranch(branch)}
              className={`shrink-0 px-4 py-2.5 text-sm font-semibold border-b-2 -mb-px transition-colors flex items-center gap-2 ${
                active ? 'border-brand-500 text-stone-900' : 'border-transparent text-stone-500 hover:text-stone-800'
              }`}>
              {branch}
              <span className={`font-mono text-[10px] px-1.5 py-0.5 rounded ${
                filled === 0 ? 'bg-stone-100 text-stone-400'
                : filled === branchTotal ? 'bg-emerald-50 text-emerald-700'
                : 'bg-brand-50 text-brand-700'
              }`}>{filled}/{branchTotal}</span>
            </button>
          );
        })}
      </div>

      {/* Branch manager: copied on every lead alert for this location */}
      <div className="bg-white border border-stone-200 rounded-lg px-5 py-4 grid grid-cols-1 sm:grid-cols-[150px_1fr] gap-1.5 sm:gap-3 sm:items-center">
        <div>
          <div className="text-xs font-medium text-stone-700">Branch Manager</div>
          <div className="text-[10px] text-stone-400 leading-tight mt-0.5">Copied on every lead alert for {activeBranch}</div>
        </div>
        <select value={(config.branchManagers || {})[activeBranch] || ''} aria-label={`Branch manager for ${activeBranch}`}
          onChange={e => onSave({ ...config, branchManagers: { ...(config.branchManagers || {}), [activeBranch]: e.target.value } })}
          className="w-full sm:max-w-sm px-2.5 py-1.5 border border-stone-200 rounded text-sm bg-white">
          <option value="">— None —</option>
          {assignableUsers.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
      </div>

      {/* Department cards for the selected location */}
      <div className="space-y-4">
        {departments.map(department => (
          <RoutingDepartmentCard
            key={`${activeBranch}::${department}`}
            branch={activeBranch}
            department={department}
            entry={getRoutingEntry(config, activeBranch, department)}
            users={assignableUsers}
            onChange={(slotKey, value) => updateSlot(activeBranch, department, slotKey, value)}
            onZipSplitsChange={String(department).toLowerCase() === 'sales'
              ? (splits) => updateSlot(activeBranch, department, 'zipSplits', splits) : null}
            onAddNew={(slotKey) => setAddingFor({ branch: activeBranch, department, slotKey })}
          />
        ))}
      </div>

      <SharedAreasCard config={config} onSave={onSave} departments={departments} users={assignableUsers}/>

      <div className="text-[11px] text-stone-400 leading-relaxed px-1">
        A lead is matched by its own department field against the names below, so these must match the
        department values your web forms send. Equipment leads use the Sales department; ZIP splits and
        shared areas apply to Sales leads only.
      </div>

      {addingFor && (
        <AddRoutingRepModal
          branch={addingFor.branch}
          department={addingFor.department}
          existingUsers={config.users || []}
          onCancel={() => setAddingFor(null)}
          onCreated={(newUid) => {
            updateSlot(addingFor.branch, addingFor.department, addingFor.slotKey || 'primaryUserId', newUid);
            setAddingFor(null);
          }}
          onCreateUser={onCreateUser}
        />
      )}
    </div>
  );
}

// A read-only, printable picture of the whole routing table. The config UI shows
// one location at a time, which is right for editing and useless for answering
// "where do our leads actually go?" — this shows all of it at once.
//
// Rendered as a view swap rather than a modal so printing works with the app's
// existing rules (sidebar hidden by `aside`, controls by `.no-print`) instead of
// fighting a fixed overlay.
function RoutingOverview({ config, onBack, readOnly = false }) {
  const branches = config.branches || [];
  const departments = getRoutingDepartments(config);
  const users = config.users || [];
  const generatedAt = new Date().toLocaleString();

  const userById = useMemo(
    () => Object.fromEntries(users.map(u => [u.id, u])),
    [users]
  );

  // Resolve one department row the same way the backend does, so the report
  // reflects what will actually happen rather than what was typed in.
  const resolveRow = (branch, department) => {
    const entry = getRoutingEntry(config, branch, department);
    const primary = entry.primaryUserId ? userById[entry.primaryUserId] : null;
    const secondary = entry.backupUserId ? userById[entry.backupUserId] : null;
    const primaryUnavailable = !!entry.primaryUserId && (!primary || primary.onLeaveOfAbsence);
    const secondaryUnavailable = !!entry.backupUserId && (!secondary || secondary.onLeaveOfAbsence);
    // Routing only assigns when it can produce a real, available owner.
    const routes = !!primary && !primary.onLeaveOfAbsence;
    return {
      branch, department, entry, primary, secondary,
      primaryUnavailable, secondaryUnavailable, routes,
      ccs: [entry.cc1, entry.cc2, entry.cc3].map(c => (c || '').trim()).filter(Boolean)
    };
  };

  const rows = useMemo(
    () => branches.flatMap(b => departments.map(d => resolveRow(b, d))),
    [branches, departments, config, userById]
  );

  const routedCount = rows.filter(r => r.routes).length;
  const fallbackRecipients = Array.isArray(config.notifications?.newLeadEmails)
    ? config.notifications.newLeadEmails : [];

  const exportExcel = () => {
    const header = ['Location', 'Department', 'Routes?', 'Local Primary', 'Primary Email',
                    'Local Backup', 'Backup Email', 'CC 1', 'CC 2', 'CC 3', 'Notes'];
    const body = rows.map(r => [
      r.branch, r.department, r.routes ? 'Yes' : 'No — falls back',
      r.primary?.name || '', r.primary?.email || '',
      r.secondary?.name || '', r.secondary?.email || '',
      r.ccs[0] || '', r.ccs[1] || '', r.ccs[2] || '',
      r.primaryUnavailable ? 'Primary unavailable (removed or on leave)'
        : !r.entry.primaryUserId ? 'No Local Primary set'
        : r.secondaryUnavailable ? 'Backup unavailable (removed or on leave)' : ''
    ]);
    const meta = [
      ['Bobcat of Indy · Routing Logic Overview'],
      ['Generated', generatedAt],
      ['Departments routing', `${routedCount} of ${rows.length}`],
      ['Fallback recipients', fallbackRecipients.join(', ') || '— none configured —'],
      []
    ];
    const wb = XLSX.utils.book_new();
    const sheet = XLSX.utils.aoa_to_sheet([...meta, header, ...body]);
    sheet['!cols'] = header.map(h => ({ wch: Math.min(Math.max(h.length + 6, 14), 34) }));
    XLSX.utils.book_append_sheet(wb, sheet, 'Routing Logic');
    XLSX.writeFile(wb, `ind-routing-overview-${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  return (
    <div className="space-y-4">
      {/* Print header — only appears on paper */}
      <div className="print-only mb-6 pb-4 border-b border-stone-300">
        <div className="flex items-center gap-3 mb-2">
          <div className="w-10 h-10 bg-brand-500 flex items-center justify-center rounded-sm">
            <span className="font-display text-2xl font-bold text-white">B</span>
          </div>
          <div>
            <div className="font-display text-2xl font-bold tracking-wide">BOBCAT OF INDY</div>
            <div className="text-xs uppercase tracking-widest text-stone-500">Routing Logic Overview</div>
          </div>
        </div>
        <div className="text-xs text-stone-600 mt-3">
          <span className="font-semibold">Generated:</span> {generatedAt}{' · '}
          <span className="font-semibold">Departments routing:</span> {routedCount} of {rows.length}
        </div>
      </div>

      {/* Toolbar */}
      <div className="flex items-center justify-between gap-3 flex-wrap no-print">
        <div>
          <div className="font-display text-xl font-bold text-stone-900">Routing Logic Overview</div>
          <div className="text-xs text-stone-500 mt-0.5">
            {routedCount} of {rows.length} location/department pairs route to a person · everything else falls back
          </div>
          {readOnly && (
            <div className="text-[11px] text-stone-400 mt-1 flex items-center gap-1">
              <Lock size={11}/> View only — an administrator maintains these settings
            </div>
          )}
        </div>
        <div className="flex items-center gap-2">
          {onBack && (
            <button onClick={onBack}
              className="px-3 py-2 text-xs font-semibold border border-stone-200 hover:bg-stone-50 rounded-md flex items-center gap-1.5 text-stone-700">
              <ChevronLeft size={13}/> Back to setup
            </button>
          )}
          <button onClick={exportExcel}
            className="px-3 py-2 text-xs font-semibold border border-stone-200 hover:bg-stone-50 rounded-md flex items-center gap-1.5 text-stone-700">
            <FileSpreadsheet size={13} className="text-emerald-700"/> Export Excel
          </button>
          <button onClick={() => window.print()}
            className="px-3 py-2 text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white rounded-md flex items-center gap-1.5">
            <Printer size={13}/> Print / PDF
          </button>
        </div>
      </div>

      {/* One table per location */}
      {branches.map(branch => {
        const branchRows = rows.filter(r => r.branch === branch);
        const branchRouted = branchRows.filter(r => r.routes).length;
        return (
          <div key={branch} className="bg-white border border-stone-200 rounded-lg overflow-hidden print-break-avoid">
            <div className="px-5 py-3 border-b border-stone-200 bg-stone-50 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Building size={14} className="text-stone-400"/>
                <div className="text-sm font-semibold text-stone-900">{branch}</div>
              </div>
              <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-stone-100 text-stone-500">
                {branchRouted}/{branchRows.length} routing
              </span>
            </div>

            <div className="overflow-x-auto scrollbar-thin">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-[10px] uppercase tracking-widest text-stone-500 border-b border-stone-200">
                    <th className="px-4 py-2 text-left font-semibold">Department</th>
                    <th className="px-3 py-2 text-left font-semibold">Assigned to</th>
                    <th className="px-3 py-2 text-left font-semibold">Also sees it</th>
                    <th className="px-3 py-2 text-left font-semibold">Copied on email</th>
                  </tr>
                </thead>
                <tbody>
                  {branchRows.map(r => (
                    <tr key={r.department} className="border-b border-stone-100 align-top">
                      <td className="px-4 py-2.5 font-medium text-stone-800 whitespace-nowrap">{r.department}</td>

                      <td className="px-3 py-2.5">
                        {r.routes ? (
                          <div>
                            <div className="text-stone-900">{r.primary.name}</div>
                            {r.primary.email && <div className="text-[11px] text-stone-400">{r.primary.email}</div>}
                          </div>
                        ) : (
                          <div className="text-stone-500 italic">
                            Falls back
                            <div className="text-[11px] text-amber-700 not-italic">
                              {r.primaryUnavailable
                                ? 'Primary removed or on leave'
                                : 'No Local Primary set'}
                            </div>
                          </div>
                        )}
                      </td>

                      <td className="px-3 py-2.5">
                        {r.secondary && !r.secondaryUnavailable ? (
                          <div>
                            <div className="text-stone-800">{r.secondary.name}</div>
                            {r.secondary.email && <div className="text-[11px] text-stone-400">{r.secondary.email}</div>}
                          </div>
                        ) : r.secondaryUnavailable ? (
                          <span className="text-[11px] text-amber-700">Backup removed or on leave</span>
                        ) : (
                          <span className="text-stone-300">—</span>
                        )}
                      </td>

                      <td className="px-3 py-2.5">
                        {r.ccs.length === 0
                          ? <span className="text-stone-300">—</span>
                          : <div className="space-y-0.5">
                              {r.ccs.map(c => <div key={c} className="text-[11px] text-stone-600">{c}</div>)}
                            </div>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      })}

      {/* What happens when nothing matches */}
      <div className="bg-white border border-stone-200 rounded-lg overflow-hidden print-break-avoid">
        <div className="px-5 py-3 border-b border-stone-200 bg-stone-50">
          <div className="text-sm font-semibold text-stone-900">When a lead doesn&rsquo;t match</div>
          <div className="text-xs text-stone-500 mt-0.5">It stays unassigned and these people are emailed instead</div>
        </div>
        <div className="p-5 space-y-3">
          {fallbackRecipients.length === 0 ? (
            <div className="text-xs text-amber-700 flex items-start gap-1.5">
              <AlertTriangle size={13} className="shrink-0 mt-0.5"/>
              No fallback recipients configured. Unmatched leads will arrive with nobody notified &mdash;
              add addresses under Settings &rarr; Email Notifications &rarr; New Leads.
            </div>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {fallbackRecipients.map(e => (
                <span key={e} className="inline-flex items-center gap-1.5 px-2 py-1 bg-stone-100 text-stone-700 text-xs rounded">
                  <Mail size={11} className="text-stone-400"/>{e}
                </span>
              ))}
            </div>
          )}

          <div className="text-xs text-stone-600 leading-relaxed pt-1">
            A lead falls back when it has <span className="font-medium">no location</span>, <span className="font-medium">no
            department</span>, a department with no routing set up, no Local Primary
            chosen, or a Local Primary who has been removed or put on leave.
          </div>
        </div>
      </div>

      <div className="text-[11px] text-stone-400 leading-relaxed px-1 print-break-avoid">
        Leads are matched on the department value sent by the web form against the department names above.
        Reporting counts a lead against the person it is assigned to; a secondary sees it in their My Open but
        it is not counted twice.
      </div>
    </div>
  );
}

function RoutingDepartmentCard({ branch, department, entry, users, onChange, onAddNew, onZipSplitsChange }) {
  const filled = countRoutingFilled(entry);
  // A user slot that no longer resolves — deleted or put on leave after being set
  // here. Silently showing "not set" would hide a broken routing rule.
  const isOrphaned = (slotKey) => entry[slotKey] && !users.find(u => u.id === entry[slotKey]);
  // Local Backup used to be a free-text email. Surface any leftover value so it can
  // be re-picked as a user rather than vanishing without trace.
  const legacyBackupEmail = (entry.backupEmail || '').trim();
  const legacyMatch = legacyBackupEmail
    ? users.find(u => (u.email || '').toLowerCase() === legacyBackupEmail.toLowerCase())
    : null;

  return (
    <div className="bg-white border border-stone-200 rounded-lg overflow-hidden">
      <div className="px-5 py-3 border-b border-stone-200 bg-stone-50 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <Building size={14} className="text-stone-400 shrink-0"/>
          <div className="text-sm font-semibold text-stone-900 truncate">{department}</div>
          <span className="text-xs text-stone-400 truncate">· {branch}</span>
        </div>
        <span className={`shrink-0 font-mono text-[10px] px-1.5 py-0.5 rounded ${
          filled === 0 ? 'bg-stone-100 text-stone-400'
          : filled === ROUTING_SLOTS.length ? 'bg-emerald-50 text-emerald-700'
          : 'bg-brand-50 text-brand-700'
        }`}>{filled}/{ROUTING_SLOTS.length}</span>
      </div>

      <div className="p-5 space-y-3">
        {ROUTING_SLOTS.map(slot => (
          <div key={slot.key} className="grid grid-cols-1 sm:grid-cols-[150px_1fr] gap-1.5 sm:gap-3 sm:items-start">
            <div className="pt-1.5">
              <div className="text-xs font-medium text-stone-700">{slot.label}</div>
              {slot.hint && <div className="text-[10px] text-stone-400 leading-tight mt-0.5">{slot.hint}</div>}
            </div>

            {slot.type === 'user' ? (
              <div>
                <SearchableSelect
                  value={isOrphaned(slot.key) ? '' : (entry[slot.key] || '')}
                  onChange={(v) => {
                    if (v === '__add__') { onAddNew(slot.key); return; }
                    onChange(slot.key, v);
                  }}
                  options={[
                    { value: '', label: slot.optional ? '— None —' : '— Not set —', italic: true },
                    ...users.map(u => ({ value: u.id, label: u.name })),
                    { value: '__add__', label: '+ Add new rep…', italic: true }
                  ]}
                  ariaLabel={slot.label}
                  searchPlaceholder="Search reps…"
                  renderTrigger={({ selected, open }) => (
                    <div className={`w-full px-2.5 py-1.5 border rounded text-sm bg-white flex items-center justify-between gap-2 ${
                      open ? 'border-brand-500 ring-1 ring-brand-500' : 'border-stone-200'
                    }`}>
                      <span className={`truncate ${selected && selected.value ? '' : 'text-stone-400'}`}>
                        {selected ? selected.label : (slot.optional ? '— None —' : '— Not set —')}
                      </span>
                      <ChevronDown size={13} className="text-stone-400 shrink-0"/>
                    </div>
                  )}
                />
                {isOrphaned(slot.key) && (
                  <div className="text-[11px] text-amber-700 mt-1 flex items-center gap-1">
                    <AlertTriangle size={11}/>
                    Previously-set user is no longer available (removed or on leave). Pick someone else.
                  </div>
                )}
                {slot.key === 'backupUserId' && !entry.backupUserId && legacyBackupEmail && (
                  <div className="text-[11px] text-amber-700 mt-1 flex items-start gap-1">
                    <AlertTriangle size={11} className="shrink-0 mt-0.5"/>
                    <span>
                      Was <span className="font-mono">{legacyBackupEmail}</span>. Local Backup is now a user, so
                      they also see the lead in My Open.
                      {legacyMatch
                        ? <> That address matches <span className="font-semibold">{legacyMatch.name}</span> — pick them above.</>
                        : <> No account matches that address — pick someone, or add them.</>}
                    </span>
                  </div>
                )}
              </div>
            ) : (
              <RoutingEmailField
                value={entry[slot.key] || ''}
                onCommit={(v) => onChange(slot.key, v)}
                placeholder="name@berrycompaniesinc.com"
              />
            )}
          </div>
        ))}
        {onZipSplitsChange && (
          <ZipSplitsEditor splits={Array.isArray(entry.zipSplits) ? entry.zipSplits : []} users={users} onChange={onZipSplitsChange}/>
        )}
      </div>
    </div>
  );
}

// "By Zip": the first rep whose ZIP list matches the lead's ZIP is assigned
// instead of the Local Primary. 5-digit ZIPs match exactly; 3-digit ones
// (e.g. 460) match every ZIP that starts with them.
function ZipSplitsEditor({ splits, users, onChange }) {
  const set = (i, patch) => onChange(splits.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  return (
    <div className="grid grid-cols-1 sm:grid-cols-[150px_1fr] gap-1.5 sm:gap-3 sm:items-start pt-2 border-t border-stone-100">
      <div className="pt-1.5">
        <div className="text-xs font-medium text-stone-700">Split by ZIP</div>
        <div className="text-[10px] text-stone-400 leading-tight mt-0.5">Sales leads only. A matching ZIP goes to that rep instead of the Local Primary</div>
      </div>
      <div className="space-y-2">
        {splits.map((s, i) => (
          <div key={i} className="flex flex-col md:flex-row gap-2 md:items-start">
            <select value={s.userId || ''} onChange={e => set(i, { userId: e.target.value })} aria-label="Rep for these ZIPs"
              className="md:w-48 px-2.5 py-1.5 border border-stone-200 rounded text-sm bg-white">
              <option value="">— Pick a rep —</option>
              {users.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
            <ZipListField value={s.zips || ''} onCommit={v => set(i, { zips: v })}/>
            <button type="button" onClick={() => onChange(splits.filter((_, j) => j !== i))}
              className="text-xs text-stone-500 hover:text-rose-700 px-1 py-1.5" aria-label="Remove this ZIP split"><X size={14}/></button>
          </div>
        ))}
        <button type="button" onClick={() => onChange([...splits, { userId: '', zips: '' }])}
          className="text-xs font-medium text-brand-700 hover:underline inline-flex items-center gap-1">
          <Plus size={12}/> Add a ZIP split
        </button>
      </div>
    </div>
  );
}

// Commits on blur so typing a long list doesn't save on every keystroke.
function ZipListField({ value, onCommit, rows = 2 }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => { setDraft(value); }, [value]);
  const count = String(draft || '').split(/[\s,;]+/).filter(z => /^\d{3,5}$/.test(z.trim())).length;
  return (
    <div className="flex-1">
      <textarea value={draft} rows={rows} onChange={e => setDraft(e.target.value)} onBlur={() => { if (draft !== value) onCommit(draft); }}
        placeholder="46011, 46012, 460…" aria-label="ZIP codes"
        className="w-full px-2.5 py-1.5 border border-stone-200 rounded text-sm font-mono resize-y"/>
      <div className="text-[10px] text-stone-400">{count} ZIP{count === 1 ? '' : 's'} / prefixes</div>
    </div>
  );
}

// Areas that more than one branch covers (Marion County: Indy and Indy North
// sales). A lead from one of these ZIPs, for that department, goes to the
// routed rep of every listed branch.
const MARION_COUNTY_ZIPS = '46107, 46183, 46201, 46202, 46203, 46204, 46205, 46206, 46207, 46208, 46209, 46213, 46214, 46216, 46217, 46218, 46219, 46220, 46221, 46222, 46224, 46225, 46226, 46227, 46228, 46229, 46230, 46231, 46234, 46235, 46236, 46237, 46239, 46240, 46241, 46242, 46244, 46247, 46249, 46250, 46251, 46253, 46254, 46255, 46256, 46259, 46260, 46262, 46268, 46277, 46278, 46282, 46283, 46285, 46288, 46298';
function SharedAreasCard({ config, onSave, departments }) {
  const areas = Array.isArray(config.sharedAreas) ? config.sharedAreas : [];
  const branches = config.branches || [];
  const save = (next) => onSave({ ...config, sharedAreas: next });
  const set = (i, patch) => save(areas.map((a, j) => (j === i ? { ...a, ...patch } : a)));
  const hasMarion = areas.some(a => /marion/i.test(a.name || ''));
  return (
    <div className="bg-white border border-stone-200 rounded-lg overflow-hidden">
      <div className="px-5 py-3 border-b border-stone-200 bg-stone-50">
        <div className="text-sm font-semibold text-stone-900">Shared Areas</div>
        <div className="text-xs text-stone-500"><span className="font-semibold text-stone-700">Sales leads only.</span> ZIPs that more than one location covers. A sales lead from one goes to every listed location&rsquo;s sales rep: its own location&rsquo;s rep is assigned, the others see it too and are copied.</div>
      </div>
      <div className="p-5 space-y-4">
        {areas.map((a, i) => (
          <div key={i} className="border border-stone-200 rounded-md p-3 space-y-2">
            <div className="flex flex-col md:flex-row gap-2">
              <input value={a.name || ''} onChange={e => set(i, { name: e.target.value })} placeholder="Area name" aria-label="Area name"
                className="md:w-56 px-2.5 py-1.5 border border-stone-200 rounded text-sm"/>
              <button type="button" onClick={() => save(areas.filter((_, j) => j !== i))}
                className="md:ml-auto text-xs text-stone-500 hover:text-rose-700 inline-flex items-center gap-1"><Trash2 size={12}/> Remove</button>
            </div>
            <div className="flex flex-wrap gap-3">
              {branches.map(b => (
                <label key={b} className="flex items-center gap-1.5 text-sm text-stone-700">
                  <input type="checkbox" className="accent-brand-500" checked={(a.branches || []).includes(b)}
                    onChange={e => set(i, { branches: e.target.checked ? [...(a.branches || []), b] : (a.branches || []).filter(x => x !== b) })}/>
                  {b}
                </label>
              ))}
            </div>
            <ZipListField value={a.zips || ''} onCommit={v => set(i, { zips: v })} rows={3}/>
          </div>
        ))}
        <div className="flex flex-wrap gap-3">
          {!hasMarion && branches.includes('Indy') && branches.includes('Indy North') && (
            <button type="button" onClick={() => save([...areas, { name: 'Marion County', branches: ['Indy', 'Indy North'], zips: MARION_COUNTY_ZIPS }])}
              className="text-xs px-3 py-2 bg-brand-600 hover:bg-brand-700 text-white font-semibold rounded-md inline-flex items-center gap-1.5">
              <Plus size={12}/> Add Marion County (Indy + Indy North)
            </button>
          )}
          <button type="button" onClick={() => save([...areas, { name: '', department: '', branches: [], zips: '' }])}
            className="text-xs font-medium text-brand-700 hover:underline inline-flex items-center gap-1">
            <Plus size={12}/> Add a shared area
          </button>
        </div>
      </div>
    </div>
  );
}

// Local draft state so typing doesn't write to Firestore on every keystroke —
// commits on blur or Enter. Flags a malformed address without blocking the save,
// since a half-typed value being rejected outright is worse than a warning.
function RoutingEmailField({ value, onCommit, placeholder }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => { setDraft(value); }, [value]);

  const commit = () => {
    const trimmed = draft.trim();
    if (trimmed !== (value || '')) onCommit(trimmed);
  };
  const invalid = draft.trim() !== '' && !validEmail(draft.trim());

  return (
    <div>
      <input
        type="email"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => { if (e.key === 'Enter') { commit(); e.currentTarget.blur(); } }}
        placeholder={placeholder}
        className={`w-full px-2.5 py-1.5 border rounded text-sm focus:outline-none focus:ring-1 ${
          invalid
            ? 'border-amber-300 focus:border-amber-400 focus:ring-amber-300'
            : 'border-stone-200 focus:border-brand-500 focus:ring-brand-500'
        }`}
      />
      {invalid && (
        <div className="text-[11px] text-amber-700 mt-1 flex items-center gap-1">
          <AlertTriangle size={11}/> That does not look like a valid email address.
        </div>
      )}
    </div>
  );
}

// Inline rep creation from the routing tab. Deliberately reuses the same
// create-auth-user → write-profile → welcome-email path as the Users tab rather
// than a lighter shortcut: a Local Primary must be a real assignable account, or
// routing would resolve to somebody who cannot own a lead.
function AddRoutingRepModal({ branch, department, existingUsers, onCancel, onCreated, onCreateUser }) {
  const [form, setForm] = useState({ name: '', email: '', password: generateStrongPassword(), role: 'user' });
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const submit = async () => {
    setErr('');
    if (!form.name.trim()) return setErr('Name is required.');
    if (!validEmail(form.email)) return setErr('Enter a valid email address.');
    if (form.password.length < 6) return setErr('Password must be at least 6 characters.');
    if (existingUsers.some(u => (u.email || '').toLowerCase() === form.email.trim().toLowerCase())) {
      return setErr('A user with that email already exists — pick them from the dropdown instead.');
    }

    setBusy(true);
    try {
      const newUid = await onCreateUser({
        name: form.name.trim(),
        email: form.email.trim(),
        password: form.password,
        role: form.role
      });
      onCreated(newUid);
    } catch (e) {
      setErr(e?.message || 'Could not create the user.');
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-900/50">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-md">
        <div className="px-5 py-4 border-b border-stone-200">
          <div className="text-sm font-semibold text-stone-900">Add a new rep</div>
          <div className="text-xs text-stone-500 mt-0.5">
            They will be set as Local Primary for <span className="font-medium text-stone-700">{department} · {branch}</span>
          </div>
        </div>

        <div className="p-5 space-y-3">
          <Field label="Name" required>
            <input type="text" value={form.name} autoFocus
              onChange={(e) => { setForm({ ...form, name: e.target.value }); setErr(''); }}
              className="w-full px-3 py-2 border border-stone-200 rounded-md text-sm focus:outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500"/>
          </Field>

          <Field label="Email" required>
            <input type="email" value={form.email}
              onChange={(e) => { setForm({ ...form, email: e.target.value }); setErr(''); }}
              placeholder="name@berrycompaniesinc.com"
              className="w-full px-3 py-2 border border-stone-200 rounded-md text-sm focus:outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500"/>
          </Field>

          <Field label="Temporary password" required>
            <div className="flex gap-2">
              <input type={showPw ? 'text' : 'password'} value={form.password}
                onChange={(e) => { setForm({ ...form, password: e.target.value }); setErr(''); }}
                className="flex-1 px-3 py-2 border border-stone-200 rounded-md text-sm font-mono focus:outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500"/>
              <button onClick={() => setShowPw(!showPw)} type="button"
                className="px-2.5 text-stone-500 hover:text-stone-800 border border-stone-200 rounded-md"
                title={showPw ? 'Hide' : 'Show'}>
                {showPw ? <EyeOff size={14}/> : <Eye size={14}/>}
              </button>
            </div>
            <button type="button"
              onClick={() => setForm({ ...form, password: generateStrongPassword() })}
              className="mt-1.5 text-[11px] text-stone-500 hover:text-brand-700 inline-flex items-center gap-1">
              <Sparkles size={11}/> Generate a new one
            </button>
          </Field>

          <Field label="Role">
            <select value={form.role}
              onChange={(e) => setForm({ ...form, role: e.target.value })}
              className="w-full px-3 py-2 border border-stone-200 rounded-md text-sm bg-white focus:outline-none focus:border-brand-500">
              <option value="user">Sales Rep</option>
              <option value="admin">Admin</option>
            </select>
          </Field>

          <div className="text-[11px] text-stone-500 leading-relaxed">
            They receive a welcome email with these credentials and can change the password after signing in.
          </div>

          {err && (
            <div className="text-xs text-rose-600 flex items-start gap-1.5">
              <AlertCircle size={13} className="shrink-0 mt-0.5"/> {err}
            </div>
          )}
        </div>

        <div className="px-5 py-3 border-t border-stone-200 flex gap-2 justify-end">
          <button onClick={onCancel} disabled={busy}
            className="px-3 py-2 text-sm text-stone-600 hover:text-stone-900 disabled:opacity-50">
            Cancel
          </button>
          <button onClick={submit} disabled={busy}
            className="px-3 py-2 bg-brand-600 hover:bg-brand-700 disabled:bg-stone-300 text-white text-sm font-semibold rounded-md flex items-center gap-1.5">
            {busy ? <RefreshCw size={13} className="animate-spin"/> : <UserPlus size={13}/>}
            {busy ? 'Creating…' : 'Create and assign'}
          </button>
        </div>
      </div>
    </div>
  );
}

function SettingsConfigView({ config, onSave, leads }) {
  return (
    <div className="max-w-3xl space-y-4">
      <ListEditor title="Statuses"     items={config.statuses} onChange={items => onSave({ ...config, statuses: items })} />
      <ClosedStatusesEditor config={config} onSave={onSave} />
      <ListEditor title="Branches"     items={config.branches} onChange={items => onSave({ ...config, branches: items })} />
      <ListEditor title="Departments"  items={config.departments || []} onChange={items => onSave({ ...config, departments: items })} />
      <ListEditor title="Lead Sources" items={config.sources}  onChange={items => onSave({ ...config, sources: items  })} />
      <ListEditor title="Routing Departments" items={getRoutingDepartments(config)} onChange={items => onSave({ ...config, routingDepartments: items })} />

      <StalenessConfigCard config={config} onSave={onSave}/>
      <DuplicateDetectionConfigCard config={config} onSave={onSave}/>
      {/* Email recipients live on the Notifications tab. */}

      <div className="bg-white border border-stone-200 rounded-lg p-5">
        <div className="text-sm font-semibold text-stone-900 mb-1">Danger Zone</div>
        <div className="text-xs text-stone-500 mb-3">{leads.length} leads currently stored</div>
        <button
          onClick={async () => {
            if (window.confirm(`Permanently delete all ${leads.length} leads? This cannot be undone.`)) {
              try {
                await clearAllLeads();
                // No reload needed — onSnapshot subscription will reflect the empty state
              } catch (e) {
                alert('Could not clear leads: ' + (e.message || 'unknown error'));
              }
            }
          }}
          className="px-3 py-1.5 border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-semibold rounded-md">
          Clear All Leads
        </button>
      </div>
    </div>
  );
}

// Reusable recipient list. Extracted so the access-request and new-lead sections
// stay identical in behaviour rather than drifting as two near-copies.
function EmailRecipientList({ recipients, onChange, lockLastRow, emptyHint }) {
  const [newEmail, setNewEmail] = useState('');
  const [err, setErr] = useState('');

  const addEmail = () => {
    setErr('');
    const trimmed = newEmail.trim();
    if (!validEmail(trimmed)) return setErr('Enter a valid email address.');
    if (recipients.some(e => e.toLowerCase() === trimmed.toLowerCase())) {
      return setErr('That email is already on the list.');
    }
    onChange([...recipients, trimmed]);
    setNewEmail('');
  };

  return (
    <>
      <div className="space-y-1.5">
        {recipients.length === 0 ? (
          <div className="text-xs text-stone-400 italic px-1 py-2">{emptyHint || 'No recipients yet.'}</div>
        ) : recipients.map((email) => (
          <div key={email} className="flex items-center justify-between bg-stone-50 border border-stone-200 rounded px-3 py-2">
            <div className="flex items-center gap-2 min-w-0">
              <Mail size={13} className="text-stone-400 shrink-0"/>
              <span className="text-sm text-stone-800 truncate">{email}</span>
            </div>
            {!(lockLastRow && recipients.length === 1) && (
              <button
                onClick={() => onChange(recipients.filter(e => e !== email))}
                className="text-stone-400 hover:text-rose-600 p-1"
                title="Remove">
                <X size={14}/>
              </button>
            )}
          </div>
        ))}
      </div>

      <div className="flex gap-2 mt-3">
        <input
          type="email"
          value={newEmail}
          onChange={(e) => { setNewEmail(e.target.value); setErr(''); }}
          onKeyDown={(e) => e.key === 'Enter' && addEmail()}
          placeholder="name@example.com"
          className="flex-1 px-3 py-1.5 border border-stone-200 rounded-md text-sm focus:outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500"
        />
        <button
          onClick={addEmail}
          className="px-3 py-1.5 bg-stone-900 hover:bg-stone-800 text-white text-sm font-semibold rounded-md flex items-center gap-1.5">
          <Plus size={13}/> Add
        </button>
      </div>

      {err && (
        <div className="text-xs text-rose-600 mt-2 flex items-center gap-1">
          <AlertCircle size={12}/> {err}
        </div>
      )}
    </>
  );
}

// Settings → Sign-in (Dec 28): what the ssoSignIn function checks a Microsoft
// sign-in against. The Microsoft side itself (the Azure app, Firebase's
// Microsoft provider) is set up once in SETUP.md §2b.
function SsoSettingsCard({ config, users = [], onSave }) {
  const cur = config.sso || {};
  const join = (v) => (Array.isArray(v) ? v.join(', ') : String(v || ''));
  const [f, setF] = useState({ clientId: cur.clientId || '', allowedDomains: join(cur.allowedDomains), allowedTenants: join(cur.allowedTenants) });
  useEffect(() => { setF({ clientId: cur.clientId || '', allowedDomains: join(cur.allowedDomains), allowedTenants: join(cur.allowedTenants) }); }, [config.sso]);   // eslint-disable-line react-hooks/exhaustive-deps
  const split = (v) => String(v || '').split(/[\s,;]+/).map(x => x.trim().toLowerCase().replace(/^@/, '')).filter(Boolean);
  const guidOk = (v) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
  const bad = (f.clientId && !guidOk(f.clientId.trim())) || split(f.allowedTenants).some(x => !guidOk(x)) || split(f.allowedDomains).some(x => !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(x));
  const dirty = f.clientId.trim() !== (cur.clientId || '') || split(f.allowedDomains).join() !== split(join(cur.allowedDomains)).join() || split(f.allowedTenants).join() !== split(join(cur.allowedTenants)).join();
  const people = users.filter(u => !u.isSystem);
  const viaMs = people.filter(u => u.lastSignInMethod === 'microsoft').length;
  const domains = split(f.allowedDomains);
  const outside = domains.length ? people.filter(u => u.email && !domains.includes(String(u.email).split('@')[1] || '')) : [];
  const save = () => onSave({ sso: { clientId: f.clientId.trim(), allowedDomains: split(f.allowedDomains), allowedTenants: split(f.allowedTenants).map(x => x.toLowerCase()) } });
  const input = 'mt-1 w-full px-3 py-2 border rounded-md text-sm font-mono';
  return (
    <div className="bg-white border border-stone-200 rounded-lg">
      <div className="px-5 py-3 border-b border-stone-100">
        <div className="text-sm font-semibold text-stone-900">Sign in with Microsoft</div>
        <div className="text-xs text-stone-500 mt-0.5 leading-relaxed">
          The main way into the LMT. Each person is matched to their existing account by email address, so their leads, role and access stay the same.
          Someone with no LMT account is turned away. Email and password still works for everyone.
        </div>
      </div>
      <div className="px-5 py-4 space-y-3">
        <label className="block"><span className="text-xs font-semibold text-stone-600">Application (client) ID of the Azure app</span>
          <input value={f.clientId} onChange={e => setF({ ...f, clientId: e.target.value })} placeholder="00000000-0000-0000-0000-000000000000"
            className={`${input} ${f.clientId && !guidOk(f.clientId.trim()) ? 'border-rose-300 bg-rose-50' : 'border-stone-200'}`}/>
          <span className="text-[11px] text-stone-500">The same ID entered in Firebase → Authentication → Microsoft. Until it's set, Microsoft sign-in says it isn't set up.</span></label>
        <label className="block"><span className="text-xs font-semibold text-stone-600">Company email domains allowed</span>
          <input value={f.allowedDomains} onChange={e => setF({ ...f, allowedDomains: e.target.value })} placeholder="berrycompaniesinc.com, bobcatofindy.com"
            className={`${input} ${split(f.allowedDomains).some(x => !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(x)) ? 'border-rose-300 bg-rose-50' : 'border-stone-200'}`}/>
          <span className="text-[11px] text-stone-500">Empty = any domain (the person still needs an LMT account with that email).</span></label>
        <label className="block"><span className="text-xs font-semibold text-stone-600">Microsoft tenant IDs allowed (optional)</span>
          <input value={f.allowedTenants} onChange={e => setF({ ...f, allowedTenants: e.target.value })} placeholder="Directory (tenant) ID of each company"
            className={`${input} ${split(f.allowedTenants).some(x => !guidOk(x)) ? 'border-rose-300 bg-rose-50' : 'border-stone-200'}`}/></label>
        <div className="flex items-center justify-between gap-3 flex-wrap pt-1">
          <div className="text-xs text-stone-600">{viaMs} of {people.length} people have signed in with Microsoft.</div>
          <button onClick={save} disabled={!dirty || bad}
            className="px-3 py-1.5 bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-sm font-semibold rounded-md">Save</button>
        </div>
        {outside.length > 0 && (
          <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
            {outside.length} account{outside.length === 1 ? ' has an email' : 's have emails'} outside these domains and will need to keep using email and password
            (or have their email changed to their work address): {outside.slice(0, 8).map(u => u.email).join(', ')}{outside.length > 8 ? '…' : ''}
          </div>
        )}
      </div>
    </div>
  );
}

function NotificationsConfigCard({ config, onSave }) {
  const DEFAULT_RECIPIENT = 'webadmin@berrycompaniesinc.com';
  const current = config.notifications?.accessRequestEmails;
  // Use configured list if it exists; otherwise show the default as a starting suggestion
  const recipients = Array.isArray(current) && current.length > 0 ? current : [DEFAULT_RECIPIENT];
  const isUsingDefault = !current || current.length === 0;

  // New-lead alerts. No default recipient — an empty list means the feature is
  // simply off, which is the safe state for something that emails people.
  const newLeadEmails = Array.isArray(config.notifications?.newLeadEmails)
    ? config.notifications.newLeadEmails : [];
  const newLeadEnabled = config.notifications?.newLeadAlertsEnabled !== false;
  const listOf = (k) => (Array.isArray(config.notifications?.[k]) ? config.notifications[k] : []);
  const salesRequestEmails = listOf('salesRequestEmails');

  const persistNotifications = (patch) => {
    onSave({ ...config, notifications: { ...(config.notifications || {}), ...patch } });
  };
  const persist = (list) => persistNotifications({ accessRequestEmails: list });

  return (
    <div className="bg-white border border-stone-200 rounded-lg">
      <div className="px-5 py-3 border-b border-stone-100">
        <div className="text-sm font-semibold text-stone-900">Email Notifications</div>
        <div className="text-xs text-stone-500 mt-0.5">Who gets emailed for system events</div>
      </div>

      <div className="px-5 py-4">
        <div className="text-xs uppercase tracking-widest font-semibold text-stone-500 mb-2">Access Requests</div>
        <div className="text-xs text-stone-500 mb-3">
          Send a notification when someone submits a "Request Access" form on the sign-in screen. Recipients can review and approve/deny in the Users tab.
          {isUsingDefault && <span className="block mt-1 text-amber-700">Using default recipient — add one below to save your own list.</span>}
        </div>

        <EmailRecipientList
          recipients={recipients}
          onChange={persist}
          lockLastRow={isUsingDefault}
        />
      </div>

      {/* ---- New leads ---- */}
      <div className="px-5 py-4 border-t border-stone-100">
        <div className="flex items-start justify-between gap-4 mb-2">
          <div>
            <div className="text-xs uppercase tracking-widest font-semibold text-stone-500">New Leads</div>
          </div>
          <label className="flex items-center gap-2 shrink-0 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={newLeadEnabled}
              onChange={(e) => persistNotifications({ newLeadAlertsEnabled: e.target.checked })}
              className="accent-brand-500"
            />
            <span className="text-xs font-medium text-stone-600">{newLeadEnabled ? 'On' : 'Off'}</span>
          </label>
        </div>

        <div className="text-xs text-stone-500 mb-3">
          Email these people whenever a lead arrives <span className="font-semibold text-stone-700">unassigned</span> and
          needs an owner &mdash; which is every lead that comes in through the web forms. This is separate from the
          assignment email, which goes to one rep once somebody has been chosen.
          {newLeadEmails.length === 0 && (
            <span className="block mt-1 text-amber-700">No recipients yet &mdash; these alerts are not being sent.</span>
          )}
          {!newLeadEnabled && newLeadEmails.length > 0 && (
            <span className="block mt-1 text-amber-700">Turned off &mdash; recipients are saved but nothing is being sent.</span>
          )}
        </div>

        <div className={newLeadEnabled ? '' : 'opacity-50 pointer-events-none'}>
          <EmailRecipientList
            recipients={newLeadEmails}
            onChange={(list) => persistNotifications({ newLeadEmails: list })}
            emptyHint="No recipients yet — add one to start receiving new-lead alerts."
          />
        </div>

        <div className="text-[11px] text-stone-400 mt-3 leading-relaxed">
          A CSV import sends one summary email instead of one per lead.
        </div>
      </div>

      {/* ---- Follow Ups schedule (src/lib/todo.js → CADENCE) ---- */}
      <div className="px-5 py-4 border-t border-stone-100">
        <div className="text-xs uppercase tracking-widest font-semibold text-stone-500 mb-2">Follow Ups schedule</div>
        <div className="text-xs text-stone-500 mb-3">
          Check-ins appear in each rep&rsquo;s Follow Ups (no email). The clock restarts whenever someone follows up, adds a note
          or changes the status or temperature. Wanted leads never get one. Turn any of these off:
        </div>
        {CADENCE.map(k => {
          const cur = cadenceSettings(config);
          return (
            <label key={k.id} className="flex items-start gap-3 py-1.5 cursor-pointer select-none">
              <input type="checkbox" checked={cur[k.id]} className="accent-brand-500 mt-0.5"
                onChange={(e) => persistNotifications({ followUpCadence: { ...cur, [k.id]: e.target.checked } })}/>
              <span>
                <span className="text-sm font-medium text-stone-800">{k.label}</span>
                <span className="block text-xs text-stone-500">{k.hint}</span>
              </span>
            </label>
          );
        })}
      </div>

      {/* ---- Daily reminders (dailyLeadReminders function) ---- */}
      <div className="px-5 py-4 border-t border-stone-100">
        <div className="text-xs uppercase tracking-widest font-semibold text-stone-500 mb-2">Daily Reminder Emails</div>
        <label className="flex items-start gap-3 py-1.5 cursor-pointer select-none">
          <input type="checkbox" checked={config.notifications?.dailyReminderEmails === true}
            onChange={(e) => persistNotifications({ dailyReminderEmails: e.target.checked })} className="accent-brand-500 mt-0.5"/>
          <span>
            <span className="text-sm font-medium text-stone-800">Send the 8:00 AM reminder email</span>
            <span className="block text-xs text-stone-500">Off by default (Nov 2026): reminders live in Follow Ups instead. New-lead alert emails are separate and still go out.</span>
          </span>
        </label>
        <div className={`text-xs text-stone-500 mb-3 mt-2 ${config.notifications?.dailyReminderEmails === true ? '' : 'opacity-50'}`}>
          When on, weekday mornings at 8:00 each rep gets one email covering these. Nothing is sent to someone with nothing to do.
        </div>
        {[['followUpDateRemindersEnabled', 'Follow-up dates', 'Follow-up dates reps set on their leads, on the day and until marked done.'],
          ['contactRemindersEnabled', 'Make contact', 'Leads assigned to the rep and still in New, every weekday until they move out of New.'],
          ['followUpRemindersEnabled', '30-day follow-up', 'Once, 30 days after a deal is Completed: a nudge to send the customer a follow-up email.']]
          .map(([key, label, hint]) => {
            const on = config.notifications?.[key] !== false;
            return (
              <label key={key} className="flex items-start gap-3 py-1.5 cursor-pointer select-none">
                <input type="checkbox" checked={on} onChange={(e) => persistNotifications({ [key]: e.target.checked })} className="accent-brand-500 mt-0.5"/>
                <span>
                  <span className="text-sm font-medium text-stone-800">{label}</span>
                  <span className="block text-xs text-stone-500">{hint}</span>
                </span>
              </label>
            );
          })}
      </div>

      {/* ---- System alerts (systemHealthCheck) ---- */}
      <div className="px-5 py-4 border-t border-stone-100">
        <div className="text-xs uppercase tracking-widest font-semibold text-stone-500 mb-2">System Alerts</div>
        <div className="text-xs text-stone-500 mb-3">
          Email these people when the hourly health check finds something broken &mdash; a function the app can&rsquo;t reach,
          email that can&rsquo;t send, a routing slot pointing at someone who left &mdash; and again when it&rsquo;s fixed.
          Details are in Settings &rarr; System Health.
          {listOf('systemAlertEmails').length === 0 && (
            <span className="block mt-1 text-amber-700">No recipients yet &mdash; problems only show in System Health.</span>
          )}
        </div>
        <EmailRecipientList
          recipients={listOf('systemAlertEmails')}
          onChange={(list) => persistNotifications({ systemAlertEmails: list })}
          emptyHint="No recipients yet — add whoever looks after the LMT."
        />
        <label className="flex items-start gap-3 pt-3 cursor-pointer select-none">
          <input type="checkbox" checked={config.notifications?.errorAlertsEnabled !== false}
            onChange={(e) => persistNotifications({ errorAlertsEnabled: e.target.checked })} className="accent-brand-500 mt-0.5"/>
          <span>
            <span className="text-sm font-medium text-stone-800">Email about new errors</span>
            <span className="block text-xs text-stone-500">
              When an error in the app or server happens more than once (or comes back after being fixed), with the GitHub issue
              and whether the repair agent is on it. At most one email an hour; each error is emailed once.
            </span>
          </span>
        </label>
      </div>

      {/* ---- Sales requests ---- */}
      <div className="px-5 py-4 border-t border-stone-100">
        <div className="text-xs uppercase tracking-widest font-semibold text-stone-500 mb-2">Sales Submittals</div>
        <div className="text-xs text-stone-500 mb-3">
          Email these people (the back office) whenever a rep submits a Sales Submittal. The rep who owns the lead
          always gets a copy, and replies go to the rep.
          {salesRequestEmails.length === 0 && (
            <span className="block mt-1 text-amber-700">No recipients yet &mdash; submittals only reach the rep.</span>
          )}
        </div>
        <EmailRecipientList
          recipients={salesRequestEmails}
          onChange={(list) => persistNotifications({ salesRequestEmails: list })}
          emptyHint="No recipients yet — add the back office to start receiving Sales Submittals."
        />
        <div className="text-[11px] text-stone-400 mt-3 leading-relaxed">
          Sales Requests (delivery, get ready, demo, parts, pick up, service) go to this list too.
        </div>
      </div>

      {[['tradeInEmails', 'Trade-In Evaluations', 'Sales managers who value and approve trade-ins.'],
        ['financeEmails', 'Finance', 'The finance team — new finance deals, including ones created automatically from financed Sales Submittals.']]
        .map(([key, title, blurb]) => (
          <div key={key} className="px-5 py-4 border-t border-stone-100">
            <div className="text-xs uppercase tracking-widest font-semibold text-stone-500 mb-2">{title}</div>
            <div className="text-xs text-stone-500 mb-3">
              {blurb} The rep always gets a copy.
              {listOf(key).length === 0 && <span className="block mt-1 text-amber-700">No recipients yet &mdash; only the rep is emailed.</span>}
            </div>
            <EmailRecipientList
              recipients={listOf(key)}
              onChange={(list) => persistNotifications({ [key]: list })}
              emptyHint="No recipients yet."
            />
          </div>
        ))}
    </div>
  );
}

function StalenessConfigCard({ config, onSave }) {
  const s = config.staleness || DEFAULT_STALENESS;

  const updateThreshold = (status, hours) => {
    const value = (!hours || hours <= 0) ? null : hours;
    onSave({
      ...config,
      staleness: { ...s, thresholds: { ...s.thresholds, [status]: value } }
    });
  };

  const toggleEnabled = () => {
    onSave({ ...config, staleness: { ...s, enabled: !s.enabled } });
  };

  const reset = () => {
    if (window.confirm('Reset staleness thresholds to defaults?')) {
      onSave({ ...config, staleness: DEFAULT_STALENESS });
    }
  };

  return (
    <div className="bg-white border border-stone-200 rounded-lg overflow-hidden">
      <div className="px-5 py-4 border-b border-stone-200 flex items-center justify-between">
        <div>
          <div className="text-sm font-semibold text-stone-900">Stale Lead Alerts</div>
          <div className="text-xs text-stone-500 mt-0.5">Flag leads that have sat too long in a status without any activity</div>
        </div>
        <label className="flex items-center gap-2 cursor-pointer">
          <input type="checkbox" checked={s.enabled} onChange={toggleEnabled} className="accent-brand-500 w-4 h-4"/>
          <span className="text-xs font-semibold uppercase tracking-wider text-stone-700">
            {s.enabled ? 'Enabled' : 'Disabled'}
          </span>
        </label>
      </div>
      <div className={`p-5 ${!s.enabled ? 'opacity-50 pointer-events-none' : ''}`}>
        <div className="text-xs text-stone-500 mb-4">
          A lead is "stale" if the time since any activity (status change, note, edit, or assignment) exceeds the threshold for its current status.
          Leave a status at <span className="font-mono">0</span> to never flag it as stale (e.g. for closed states).
        </div>
        <div className="space-y-2">
          {config.statuses.map(status => (
            <div key={status} className="flex items-center gap-3 py-1">
              <div className="w-32 shrink-0"><StatusBadge status={status}/></div>
              <div className="flex-1 text-xs text-stone-500">stale after</div>
              <input
                type="number" min={0}
                value={s.thresholds?.[status] || 0}
                onChange={e => updateThreshold(status, Number(e.target.value))}
                className="w-20 px-2 py-1 border border-stone-200 rounded text-sm font-mono text-right focus:outline-none focus:border-brand-500"
              />
              <span className="text-xs text-stone-500 w-12">hours</span>
              <span className="text-[10px] uppercase tracking-widest text-stone-400 w-16 text-right">
                {s.thresholds?.[status] ? `≈ ${formatAge(s.thresholds[status])}` : '—'}
              </span>
            </div>
          ))}
        </div>
        <div className="mt-5 pt-4 border-t border-stone-100 flex items-center justify-between">
          <div className="text-[11px] text-stone-500">
            Leads approaching their threshold (past 75% of the limit) get an amber "Aging" indicator;
            crossing the threshold turns it into a red "STALE" flag.
          </div>
          <button onClick={reset}
            className="px-3 py-1.5 border border-stone-200 text-stone-700 hover:bg-stone-50 text-xs font-semibold rounded-md flex items-center gap-1.5 shrink-0 ml-3">
            <RefreshCw size={11}/> Reset
          </button>
        </div>
      </div>
    </div>
  );
}

function DuplicateDetectionConfigCard({ config, onSave }) {
  const d = config.duplicateDetection || DEFAULT_DUPLICATE_DETECTION;
  const toggleEnabled = () => onSave({ ...config, duplicateDetection: { ...d, enabled: !d.enabled } });
  const updateDays = (days) => onSave({ ...config, duplicateDetection: { ...d, withinDays: Math.max(1, days || 1) } });

  return (
    <div className="bg-white border border-stone-200 rounded-lg overflow-hidden">
      <div className="px-5 py-4 border-b border-stone-200 flex items-center justify-between">
        <div>
          <div className="text-sm font-semibold text-stone-900">Duplicate Detection</div>
          <div className="text-xs text-stone-500 mt-0.5">
            When new leads come in, check if they match an existing lead's email or phone within a recent time window.
          </div>
        </div>
        <label className="flex items-center gap-2 cursor-pointer">
          <input type="checkbox" checked={d.enabled} onChange={toggleEnabled} className="accent-brand-500 w-4 h-4"/>
          <span className="text-xs font-semibold uppercase tracking-wider text-stone-700">
            {d.enabled ? 'Enabled' : 'Disabled'}
          </span>
        </label>
      </div>
      <div className={`p-5 ${!d.enabled ? 'opacity-50 pointer-events-none' : ''}`}>
        <div className="flex items-center gap-3">
          <label className="text-xs font-medium text-stone-700 w-32 shrink-0">Detection window</label>
          <input
            type="number" min={1}
            value={d.withinDays || 90}
            onChange={e => updateDays(Number(e.target.value))}
            className="w-24 px-3 py-1.5 border border-stone-200 rounded text-sm font-mono focus:outline-none focus:border-brand-500"
          />
          <span className="text-xs text-stone-500">days</span>
          <span className="text-[11px] text-stone-400 ml-2">
            Leads older than this aren't considered as potential duplicates.
          </span>
        </div>
        <div className="text-[11px] text-stone-500 mt-4 leading-relaxed">
          A new lead is flagged as a duplicate if its email <em>or</em> phone (last 10 digits) matches an existing lead created within the window above.
          Manual Add Lead surfaces a confirmation modal; CSV Import flags matching rows in the preview with a "Skip duplicates" toggle.
        </div>
      </div>
    </div>
  );
}

function ListEditor({ title, items, onChange }) {
  const [val, setVal] = useState('');
  return (
    <div className="bg-white border border-stone-200 rounded-lg">
      <div className="px-5 py-4 border-b border-stone-200 text-sm font-semibold text-stone-900">{title}</div>
      <div className="p-3 flex flex-wrap gap-2">
        {items.map(item => (
          <span key={item} className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-stone-100 text-stone-700 text-xs rounded-md">
            {item}
            <button onClick={() => onChange(items.filter(i => i !== item))} className="text-stone-400 hover:text-rose-600">
              <X size={11}/>
            </button>
          </span>
        ))}
      </div>
      <div className="px-3 pb-3 flex gap-2">
        <input type="text" value={val} onChange={e => setVal(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && val.trim()) { onChange([...items, val.trim()]); setVal(''); } }}
          placeholder={`Add ${title.toLowerCase().replace(/s$/,'')}...`}
          className="flex-1 px-3 py-1.5 border border-stone-200 rounded-md text-sm focus:outline-none focus:border-brand-500"/>
        <button onClick={() => { if (val.trim()) { onChange([...items, val.trim()]); setVal(''); } }}
          className="px-3 py-1.5 bg-stone-900 text-white text-xs font-semibold rounded-md hover:bg-stone-800">Add</button>
      </div>
    </div>
  );
}

/* ===================== CLOSED STATUSES EDITOR =====================
 * Lets admins mark which statuses count as "closed" (terminal).
 * A closed status routes leads into My Closed / All Closed, starts the 30-day
 * archive clock, and is excluded from the Open filter.
 *
 * Renders as a checklist of every status in config.statuses. Toggling a
 * checkbox writes back to config.closedStatuses immediately.
 */
function ClosedStatusesEditor({ config, onSave }) {
  const statuses = config.statuses || [];
  const closed = new Set(getClosedStatuses(config));

  const toggleClosed = (status) => {
    const next = new Set(closed);
    if (next.has(status)) next.delete(status);
    else next.add(status);
    // Preserve the order of config.statuses so the array is stable across saves
    const nextArr = statuses.filter(s => next.has(s));
    onSave({ ...config, closedStatuses: nextArr });
  };

  return (
    <div className="bg-white border border-stone-200 rounded-lg p-5">
      <div className="text-sm font-semibold text-stone-900 mb-1">Closed Statuses</div>
      <div className="text-xs text-stone-500 mb-3 leading-relaxed">
        Statuses checked here count as <strong>closed</strong> — leads move into My Closed / All Closed,
        the 30-day archive clock starts, and they're excluded from the Open filter.
        Unchecked statuses count as open.
      </div>

      {statuses.length === 0 ? (
        <div className="text-xs text-stone-500 italic">Add statuses above to configure which count as closed.</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-1.5">
          {statuses.map(s => {
            const isClosed = closed.has(s);
            return (
              <label
                key={s}
                className={`flex items-center gap-2 px-2.5 py-2 rounded border cursor-pointer transition-colors ${
                  isClosed
                    ? 'bg-stone-50 border-stone-300'
                    : 'bg-white border-stone-200 hover:bg-stone-50'
                }`}>
                <input
                  type="checkbox"
                  checked={isClosed}
                  onChange={() => toggleClosed(s)}
                  className="accent-brand-500"
                />
                <StatusBadge status={s}/>
                <span className="text-[10px] uppercase tracking-widest font-bold text-stone-400 ml-auto">
                  {isClosed ? 'Closed' : 'Open'}
                </span>
              </label>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ===================== LEAD DETAIL PANEL ===================== */
function LeadDetailPanel({ lead, config, currentUser, onClose, onUpdate, onDelete, onArchive, onUnarchive, onMarkJunk, onRestoreJunk, onStatusChange, onExtendWorking, leadRecords = { requests: [], tradeIns: [], finance: [] }, onUpdateRequest, onUpdateRecord, onNewRecord, onAddLeadFiles, onRemoveLeadFile, onAddRecordFiles, onRemoveRecordFile, focusRecord = null, backLabel = 'list' }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(lead);
  const [newComment, setNewComment] = useState('');

  useEffect(() => { setDraft(lead); }, [lead.id]);

  const userMap = Object.fromEntries(config.users.map(u => [u.id, u]));
  const assignedUser = userMap[lead.assignedTo];

  const save = () => {
    const patch = { ...draft };
    if (draft.assignedTo !== lead.assignedTo && draft.assignedTo !== 'u_1' && !lead.dateAssigned) {
      patch.dateAssigned = new Date().toISOString();
    }
    if (draft.assignedTo === 'u_1') patch.dateAssigned = null;
    // Mirrors AddLeadView: a submitter only belongs on a manual entry, so switching
    // the source away from Manual Entry clears it rather than leaving a stale name.
    patch.submittedBy = draft.leadSource === MANUAL_SOURCE ? (draft.submittedBy || '').trim() : '';
    onUpdate(lead.id, patch);
    setEditing(false);
  };

  const addComment = () => {
    if (!newComment.trim()) return;
    const comment = {
      id: uid('c'), text: newComment.trim(),
      timestamp: new Date().toISOString(),
      author: currentUser?.id
    };
    onUpdate(lead.id, { internalComments: [...(lead.internalComments || []), comment] });
    setNewComment('');
  };

  const deleteComment = (id) => {
    onUpdate(lead.id, { internalComments: lead.internalComments.filter(c => c.id !== id) });
  };

  const quickAssign = (userId) => {
    onUpdate(lead.id, {
      assignedTo: userId,
      dateAssigned: userId === 'u_1' ? null : (lead.dateAssigned || new Date().toISOString())
    });
  };

  const quickStatus = (status) => onStatusChange(lead.id, status);
  const leadStage = stageOfLead(lead, getClosedStatuses(config));
  const stageInfo = getStage(leadStage);

  const isAdmin = currentUser?.role === 'admin';
  const userMapById = userMap;
  const nFiles = Array.isArray(lead.attachments) ? lead.attachments.length : 0;
  const nNotes = (lead.internalComments || []).length;
  const tabs = [
    { id: 'overview',  label: 'Overview' },
    { id: 'submittal', label: lead.salesRequest ? `Sales Submittal · ${submittalStatus(lead)}` : 'Sales Submittal', show: !!lead.salesRequest },
    { id: 'requests',  label: 'Sales Requests', count: leadRecords.requests.length, show: leadStage !== 'junk' || leadRecords.requests.length > 0 },
    { id: 'tradeIns',  label: 'Trade-Ins', count: leadRecords.tradeIns.length, show: leadStage !== 'junk' || leadRecords.tradeIns.length > 0 },
    { id: 'finance',   label: 'Finance', count: leadRecords.finance.length,
      show: FINANCE_ENABLED && (leadRecords.finance.length > 0 || !!lead.salesRequest || leadStage === STAGE_COMPLETED) },
    { id: 'files',     label: 'Quotes', count: nFiles },
    { id: 'activity',  label: 'Notes & Activity', count: nNotes },
  ].filter(t => t.show !== false);

  // Opens on Overview; a record picked in search opens its own tab.
  const [tab, setTab] = useState(() => (focusRecord && focusRecord.kind) || 'overview');
  useEffect(() => { setTab((focusRecord && focusRecord.kind) || 'overview'); setEditing(false); }, [lead.id]);
  useEffect(() => { if (focusRecord && focusRecord.kind) setTab(focusRecord.kind); }, [focusRecord && focusRecord.id]);
  useEffect(() => { if (!tabs.some(t => t.id === tab)) setTab('overview'); }, [tabs.map(t => t.id).join(','), tab]);
  useEffect(() => { if (editing) setTab('overview'); }, [editing]);

  const card = 'bg-white border border-stone-200 rounded-lg overflow-hidden';

  // Full width (Erin, Nov 24). Text sizes: the app-wide scale in FontStyles.
  return (
    <div>
      {/* Only the rep it's for (Erin, Nov 30) — see mustProcessLead. */}
      {mustProcessLead(lead, currentUser) && (
        <ProcessLeadModal lead={lead} config={config} currentUser={currentUser} onUpdate={onUpdate}
          onJunk={() => { if (window.confirm('Mark this lead as junk? It moves to the Junk tab. You can restore it later.')) onMarkJunk(lead.id); }}
          onClose={onClose}/>
      )}
      <button type="button" onClick={onClose}
        className="mb-3 text-sm font-medium text-stone-600 hover:text-stone-900 inline-flex items-center gap-1">
        <ChevronLeft size={16}/> Back to {backLabel}
      </button>

      {/* Header: who, where they are in the sale, and the actions */}
      <div className={`${card} mb-4`}>
        <div className="p-4 md:p-6 flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 mb-2 flex-wrap">
              {stageInfo && (
                <span className={`text-[10px] uppercase tracking-widest font-bold px-2 py-0.5 rounded flex items-center gap-1 ${STAGE_ACCENTS[stageInfo.id].soft} ${STAGE_ACCENTS[stageInfo.id].text}`}>
                  {(() => { const I = STAGE_ICONS[stageInfo.id]; return <I size={10}/>; })()} {stageInfo.label}
                </span>
              )}
              <StatusBadge status={lead.status}/>
              {isLeadArchived(lead, undefined, config) && (
                <span className="text-[10px] uppercase tracking-widest font-bold px-2 py-0.5 rounded bg-stone-200 text-stone-700 border border-stone-300 flex items-center gap-1">
                  <ArchiveX size={10}/> Archived{lead.manuallyArchived ? ' (manual)' : ''}
                </span>
              )}
              {lead.department && (
                <span className="text-[10px] uppercase tracking-widest font-bold px-2 py-0.5 rounded bg-violet-50 text-violet-700 border border-violet-200 flex items-center gap-1">
                  <LayoutGrid size={10}/> {lead.department}
                </span>
              )}
              {(() => {
                const resubmissions = (lead.history || []).filter(h => h.type === 'resubmission').length;
                if (resubmissions === 0) return null;
                const total = resubmissions + 1;
                return (
                  <span className="text-[10px] uppercase tracking-widest font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-200 flex items-center gap-1">
                    <RefreshCw size={10}/> Submitted {total}×
                  </span>
                );
              })()}
              <span className="font-mono text-[10px] uppercase tracking-widest text-stone-400 truncate">{lead.id}</span>
            </div>
            <h2 className="font-display text-2xl md:text-4xl font-bold text-stone-900 leading-tight break-words">{lead.customerName || 'Unnamed Lead'}</h2>
            {lead.companyName && <div className="text-base font-medium text-stone-600">{lead.companyName}</div>}
            <div className="mt-2 flex items-center gap-x-4 gap-y-1 flex-wrap text-sm">
              {lead.phone && <a href={`tel:${lead.phone}`} className="inline-flex items-center gap-1.5 text-stone-700 hover:text-brand-700 font-mono"><Phone size={13}/>{lead.phone}</a>}
              {lead.contactEmail && <a href={`mailto:${lead.contactEmail}`} className="inline-flex items-center gap-1.5 text-stone-700 hover:text-brand-700 break-all"><Mail size={13}/>{lead.contactEmail}</a>}
              {lead.branch && <span className="inline-flex items-center gap-1.5 text-stone-600"><Building size={13}/>{lead.branch}</span>}
            </div>
            <div className="mt-2 flex items-center gap-3 flex-wrap text-xs text-stone-500">
              <span>Created {fmtDateTime(lead.createdDate)}</span>
              <PanelStalenessChip lead={lead} staleness={config.staleness}/>
            </div>
            <div className="mt-3 flex items-center gap-2">
              <span className="text-[10px] uppercase tracking-widest text-stone-500 font-semibold">Temperature</span>
              <TemperaturePicker value={leadTemperature(lead)} onChange={t => onUpdate(lead.id, { temperature: t })}/>
            </div>
          </div>
          {!editing && (
            <div className="flex items-center gap-2 flex-wrap lg:justify-end lg:max-w-md shrink-0">
            <select value={lead.status} onChange={e => quickStatus(e.target.value)}
              className="text-xs px-2.5 py-1.5 border border-stone-200 rounded bg-white">
              {statusOptionsFor(lead.status, config.statuses, getClosedStatuses(config), { isAdmin: currentUser?.role === 'admin' })
                .map(s => <option key={s} value={s}>{s}</option>)}
            </select>
            {/* The one move worth a button: a done deal means filling in the
                Sales Submittal, which also marks the lead Completed. */}
            {lead.status !== WON_STATUS && leadStage !== 'junk' && !lead.salesRequest && (
              <button onClick={() => quickStatus(WON_STATUS)}
                className="text-xs px-2.5 py-1.5 bg-brand-600 hover:bg-brand-700 text-white font-semibold rounded inline-flex items-center gap-1"
                title="Deal done — fill in the Sales Submittal, send it to the back office, and mark the lead Completed">
                <ClipboardList size={12}/> Sales Submittal
              </button>
            )}
            <SearchableSelect
              value={lead.assignedTo}
              onChange={quickAssign}
              options={config.users
                .filter(u => u.isSystem || !u.onLeaveOfAbsence || u.id === lead.assignedTo)
                .map(u => ({
                  value: u.id,
                  label: u.name,
                  hint: u.onLeaveOfAbsence ? 'on leave' : undefined,
                  italic: u.isSystem
                }))}
              ariaLabel="Assign this lead to"
              searchPlaceholder="Search reps…"
              renderTrigger={({ selected, open }) => (
                <div className={`text-xs px-2.5 py-1.5 border rounded bg-white flex items-center gap-1.5 ${
                  open ? 'border-brand-500' : 'border-stone-200'
                }`}>
                  <span className="truncate max-w-[140px]">{selected?.label || 'Unassigned'}</span>
                  <ChevronDown size={11} className="text-stone-400 shrink-0"/>
                </div>
              )}
            />
            <div className="flex gap-1">
              <button onClick={() => setEditing(true)} className="text-xs px-2.5 py-1.5 border border-stone-200 rounded hover:bg-white flex items-center gap-1">
                <Edit3 size={11}/> Edit
              </button>
              {/* Archive / Unarchive — manually archived leads can be restored back to
                  their previous state via the unarchive button. Auto-archived leads
                  (closed 30+ days) can also be unarchived to bring them back into
                  the active views. Icon-only to keep the action row from wrapping. */}
              {isLeadArchived(lead, undefined, config) ? (
                <button
                  onClick={() => {
                    if (window.confirm('Unarchive this lead? It will reappear in the closed leads views.')) onUnarchive(lead.id);
                  }}
                  className="text-xs px-2.5 py-1.5 text-stone-600 hover:bg-stone-50 rounded"
                  title="Unarchive this lead — bring it back to active views">
                  <RotateCcw size={12}/>
                </button>
              ) : (
                <button
                  onClick={() => {
                    if (window.confirm('Archive this lead? It will be removed from the active views and moved to the Archived tab.')) onArchive(lead.id);
                  }}
                  className="text-xs px-2.5 py-1.5 text-stone-600 hover:bg-stone-50 rounded"
                  title="Archive this lead — move it to the Archived tab">
                  <ArchiveX size={12}/>
                </button>
              )}
              {/* Mark as Junk / Restore. Junk is a normal status underneath, so this
                  is a shortcut for the status dropdown, not a separate mechanism. */}
              {lead.status === JUNK_STATUS ? (
                <button
                  onClick={() => onRestoreJunk(lead.id)}
                  className="text-xs px-2.5 py-1.5 text-stone-700 hover:bg-stone-100 rounded font-medium inline-flex items-center gap-1"
                  title="Restore this lead — put it back into the pipeline">
                  <RotateCcw size={12}/> Restore
                </button>
              ) : (
                <button
                  onClick={() => {
                    if (window.confirm('Mark this lead as junk? It moves to the Junk tab and drops out of the pipeline and reports. You can restore it later.')) onMarkJunk(lead.id);
                  }}
                  className="text-xs px-2.5 py-1.5 text-stone-600 hover:bg-stone-100 rounded"
                  title="Mark as junk — spam or not a real lead">
                  <Trash2 size={12}/>
                </button>
              )}
              <button onClick={() => { if (window.confirm('Delete this lead permanently? This cannot be undone \u2014 use Junk instead if you may want it back.')) onDelete(lead.id); }}
                className="text-xs px-2.5 py-1.5 text-rose-600 hover:bg-rose-50 rounded"
                title="Delete this lead permanently">
                <X size={12}/>
              </button>
            </div>
            </div>
          )}
        </div>

        {/* Tabs */}
        <div className="border-t border-stone-200 px-2 md:px-4 overflow-x-auto scrollbar-thin" role="tablist">
          <div className="flex gap-1 min-w-max">
            {tabs.map(t => (
              <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
                className={`px-3 py-3 text-sm font-medium border-b-2 -mb-px whitespace-nowrap inline-flex items-center gap-1.5 ${
                  tab === t.id ? 'border-brand-600 text-stone-900' : 'border-transparent text-stone-500 hover:text-stone-900'}`}>
                {t.label}
                {t.count > 0 && <span className={`text-[11px] font-semibold px-1.5 rounded-full ${tab === t.id ? 'bg-brand-100 text-brand-800' : 'bg-stone-100 text-stone-600'}`}>{t.count}</span>}
              </button>
            ))}
          </div>
        </div>
      </div>

      {tab === 'overview' && (editing ? (
        <div className={`${card} max-w-2xl`}>
          <div className="p-4 md:p-6 space-y-3">
              {[
                ['customerName', 'Customer Name', 'text'],
                ['companyName',  'Company Name',  'text'],
                ['contactEmail', 'Contact Email', 'email'],
                ['phone',        'Phone',         'tel'],
                ['zip',          'Zip',           'text'],
                ['formTitle',    'Form Title',    'text']
              ].map(([k, label, type]) => (
                <Field key={k} label={label}>
                  <input type={type} value={draft[k] || ''} onChange={e => setDraft({...draft, [k]: e.target.value})}
                    className="w-full px-3 py-2 border border-stone-200 rounded-md text-sm focus:outline-none focus:border-brand-500"/>
                </Field>
              ))}
              <Field label="Branch">
                <select value={draft.branch || ''} onChange={e => setDraft({...draft, branch: e.target.value})}
                  className="w-full px-3 py-2 border border-stone-200 rounded-md text-sm bg-white">
                  <option value="">—</option>
                  {config.branches.map(b => <option key={b} value={b}>{b}</option>)}
                </select>
              </Field>
              <Field label="Department">
                <select value={draft.department || ''} onChange={e => setDraft({...draft, department: e.target.value})}
                  className="w-full px-3 py-2 border border-stone-200 rounded-md text-sm bg-white">
                  <option value="">—</option>
                  {(config.departments || []).map(d => <option key={d} value={d}>{d}</option>)}
                </select>
              </Field>
              <Field label="Lead Source">
                <select value={draft.leadSource} onChange={e => setDraft({...draft, leadSource: e.target.value})}
                  className="w-full px-3 py-2 border border-stone-200 rounded-md text-sm bg-white">
                  {config.sources.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </Field>
              {draft.leadSource === MANUAL_SOURCE && (
                <Field label="Submitter">
                  <input type="text" value={draft.submittedBy || ''}
                    onChange={e => setDraft({...draft, submittedBy: e.target.value})}
                    placeholder="Who entered this lead"
                    className="w-full px-3 py-2 border border-stone-200 rounded-md text-sm focus:outline-none focus:border-brand-500"/>
                  <div className="text-[11px] text-stone-400 mt-1">
                    Shows as &ldquo;{formatLeadSource({ leadSource: MANUAL_SOURCE, submittedBy: draft.submittedBy })}&rdquo;
                  </div>
                </Field>
              )}
              <Field label="Date Submitted">
                <input type="datetime-local"
                  value={draft.dateSubmitted ? toLocalDateTimeInputValue(new Date(draft.dateSubmitted)) : ''}
                  onChange={e => setDraft({...draft, dateSubmitted: new Date(e.target.value).toISOString()})}
                  className="w-full px-3 py-2 border border-stone-200 rounded-md text-sm"/>
              </Field>
              <Field label="Customer Comment">
                <textarea value={draft.comment || ''} onChange={e => setDraft({...draft, comment: e.target.value})} rows={4}
                  className="w-full px-3 py-2 border border-stone-200 rounded-md text-sm resize-none"/>
              </Field>
              <div className="flex gap-2 pt-2">
                <button onClick={save} className="flex-1 px-3 py-2 bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold rounded-md">Save Changes</button>
                <button onClick={() => { setDraft(lead); setEditing(false); }} className="px-3 py-2 text-stone-600 hover:text-stone-900 text-sm">Cancel</button>
              </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
          <div className="lg:col-span-2 space-y-4">
            {lead.comment && (
              <div className={card}>
                <Section title="Customer Comment">
                  <div className="text-sm text-stone-700 whitespace-pre-wrap leading-relaxed">{lead.comment}</div>
                </Section>
              </div>
            )}
            {(PROSPECT_GROUP_STATUSES.includes(lead.status) || lead.status === WANTED_STATUS || lead.prospectKeywords) && (
              <div className={card}><ProspectKeywordsSection lead={lead} onUpdate={onUpdate}/></div>
            )}
            {leadStage !== 'junk' && <div className={card}><DealSection lead={lead} onUpdate={onUpdate}/></div>}
            <div className={card}>
              <Section title="Contact">
                <DetailRow icon={Building2} label="Company" value={lead.companyName}/>
                <DetailRow icon={Mail}     label="Email"  value={lead.contactEmail} href={lead.contactEmail ? `mailto:${lead.contactEmail}` : undefined}/>
                <DetailRow icon={Phone}    label="Phone"  value={lead.phone}        mono href={lead.phone ? `tel:${lead.phone}` : undefined}/>
                <DetailRow icon={MapPin}   label="ZIP"    value={lead.zip}          mono />
                <DetailRow icon={Building} label="Branch" value={lead.branch}/>
                <DetailRow icon={LayoutGrid} label="Department" value={lead.department}/>
              </Section>
              <Section title="Source">
                <DetailRow icon={Tag}      label="Lead Source"    value={formatLeadSource(lead)}/>
                <DetailRow icon={FileText} label="Form Title"     value={lead.formTitle}/>
                <DetailRow icon={Calendar} label="Date Submitted" value={fmtDateTime(lead.dateSubmitted)} mono/>
                <DetailRow icon={Calendar} label="Date Created"   value={fmtDateTime(lead.createdDate)}   mono/>
              </Section>
            </div>
          </div>
          <div className="space-y-4">
            {leadStage !== 'junk' && (
              <div className={card}><FollowUpSection lead={lead} currentUser={currentUser} onUpdate={onUpdate}/></div>
            )}
            <div className={card}>
              <Section title="Status">
                <StatusDetailRows lead={lead} config={config}/>
                <StatusAuditLog lead={lead} config={config} currentUser={currentUser}/>
              </Section>
              <Section title="Assignment">
                <EditableAssignmentRow lead={lead} config={config} onAssign={quickAssign}/>
                <SecondaryAssigneeRow lead={lead} config={config}
                  onChange={(userId) => onUpdate(lead.id, { secondaryAssignedTo: userId })}/>
                <DetailRow icon={Calendar} label="Date Assigned" value={fmtDateTime(lead.dateAssigned)} mono/>
              </Section>
            </div>
            {/* The latest note, so the overview answers "where are we?" */}
            {nNotes > 0 && (() => {
              const last = [...lead.internalComments].sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''))[0];
              return (
                <div className={card}>
                  <Section title="Latest Note">
                    <div className="text-sm text-stone-700 whitespace-pre-wrap line-clamp-6">{last.text}</div>
                    <div className="text-xs text-stone-500 mt-1">{last.isSystem ? (last.authorName || 'System') : (userMapById[last.author]?.name || 'Unknown')} · {fmtDateTime(last.timestamp)}</div>
                    <button type="button" onClick={() => setTab('activity')} className="text-xs font-medium text-brand-700 hover:underline mt-1">
                      All notes &amp; activity{nNotes > 1 ? ` (${nNotes})` : ''}
                    </button>
                  </Section>
                </div>
              );
            })()}
          </div>
        </div>
      ))}

      {tab === 'submittal' && (
        <div className={`${card} max-w-4xl`}>
          <SalesRequestSection lead={lead} config={config} currentUser={currentUser}
            onUpdate={onUpdate} onStatusChange={onStatusChange}
            onUploadDoc={(files, docType) => onAddLeadFiles(lead.id, files, 'submittal', { docType })}/>
        </div>
      )}

      {tab === 'requests' && (
        <RecordTab title="Sales Requests" addLabel="Add request" onAdd={() => onNewRecord('requests', lead.id)}
          empty="Delivery, demo, get ready, parts, pick up or service for this customer."
          items={[...leadRecords.requests].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))}
          focusId={focusRecord?.kind === 'requests' ? focusRecord.id : null}
          header={(r) => ({
            title: (r.requestTypes || []).join(', ') || 'Request',
            subtitle: `Needed ${fmtYmd(r.dateNeeded)} · ${r.fromLocation || ''}${r.toLocation ? ` → ${r.toLocation}` : ''}`,
            status: <RequestStatusControl req={r} isAdmin={isAdmin} onUpdate={onUpdateRequest}/>
          })}
          details={(r) => (
            <RequestDetails r={r} isAdmin={isAdmin} users={config.users || []} currentUser={currentUser} showCheckoffs
              onUpdate={onUpdateRequest}
              onAddFiles={(id, files) => onAddRecordFiles('requests', id, files)}
              onRemoveFile={(id, att) => onRemoveRecordFile('requests', id, att)}/>
          )}/>
      )}

      {tab === 'tradeIns' && (
        <RecordTab title="Trade-Ins" addLabel="Add trade-in" onAdd={() => onNewRecord('tradeIns', lead.id)}
          empty="Evaluate the customer’s machine for a sales manager’s value."
          items={[...leadRecords.tradeIns].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))}
          focusId={focusRecord?.kind === 'tradeIns' ? focusRecord.id : null}
          header={(t) => {
            const st = tradeInStatus(t);
            return {
              title: [t.year, t.make, t.model].filter(Boolean).join(' ') || 'Trade-in',
              subtitle: `${t.hours || '—'} hrs · S/N ${t.serial || '—'}${t.manager?.tradeInValue ? ` · Value ${t.manager.tradeInValue}` : ''}`,
              status: <span className={`text-xs font-medium px-2 py-1 rounded ${TRADE_STATUS_STYLES[st]}`}>{st}</span>
            };
          }}
          details={(t) => (
            <TradeInDetails t={t} isAdmin={isAdmin} userMap={userMapById} currentUser={currentUser}
              onUpdate={(id, patch, note) => onUpdateRecord('tradeIns', id, patch, note)}
              onAddFiles={(id, files) => onAddRecordFiles('tradeIns', id, files)}
              onRemoveFile={(id, att) => onRemoveRecordFile('tradeIns', id, att)}/>
          )}/>
      )}

      {tab === 'finance' && (
        <RecordTab title="Finance" addLabel={leadRecords.finance.length ? null : 'Add finance deal'} onAdd={() => onNewRecord('finance', lead.id)}
          empty="Financed submittals create this automatically."
          items={leadRecords.finance}
          focusId={focusRecord?.kind === 'finance' ? focusRecord.id : null}
          header={(d) => {
            const st = d.admin?.dealStatus || 'Submitted';
            return {
              title: d.assetToFinance || 'Finance deal',
              subtitle: [d.dealType, d.amount, d.admin?.lenderName].filter(Boolean).join(' · '),
              status: <span className={`text-xs font-medium px-2 py-1 rounded ${FINANCE_STATUS_STYLES[st] || ''}`}>{st}</span>
            };
          }}
          details={(d) => (
            <FinanceDetails d={d} isAdmin={isAdmin} onUpdate={(id, patch, note) => onUpdateRecord('finance', id, patch, note)}/>
          )}/>
      )}

      {tab === 'files' && (
        <div className={`${card} max-w-3xl`}>
          <Section title="Quotes">
            <AttachmentList attachments={Array.isArray(lead.attachments) ? lead.attachments : []} currentUser={currentUser}
              emptyText="Quotes, and anything else for this customer: photos, spec sheets, signed paperwork."
              onAdd={(files) => onAddLeadFiles(lead.id, files)}
              onRemove={(att) => onRemoveLeadFile(lead.id, att)}/>
          </Section>
          {(leadRecords.requests.some(r => Array.isArray(r.attachments) && r.attachments.length) ||
            leadRecords.tradeIns.some(t => Array.isArray(t.attachments) && t.attachments.length)) && (
            <div className="px-4 md:px-6 pb-4 text-xs text-stone-500">
              Files attached to a sales request or trade-in are on that tab.
            </div>
          )}
        </div>
      )}

      {tab === 'activity' && (
        <div className={`${card} max-w-4xl`}>
          <ActivityTimeline
            lead={lead} config={config}
            newComment={newComment}
            setNewComment={setNewComment}
            onAddComment={addComment}
            onDeleteComment={deleteComment}
          />
        </div>
      )}
    </div>
  );
}

// A lead page tab listing one kind of record as cards. Each card opens to its
// full details; with one or two records they start open.
function RecordTab({ title, addLabel, onAdd, empty, items, header, details, focusId }) {
  const [open, setOpen] = useState(() => new Set(focusId ? [focusId] : items.length <= 2 ? items.map(i => i.id) : []));
  useEffect(() => { if (focusId) setOpen(o => new Set([...o, focusId])); }, [focusId]);
  const toggle = (id) => setOpen(o => { const n = new Set(o); n.has(id) ? n.delete(id) : n.add(id); return n; });
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="text-[10px] uppercase tracking-widest text-stone-500 font-semibold">{title}</div>
        {addLabel && (
          <button type="button" onClick={onAdd}
            className="text-xs px-3 py-2 bg-brand-600 hover:bg-brand-700 text-white font-semibold rounded-md inline-flex items-center gap-1.5">
            <Plus size={13}/> {addLabel}
          </button>
        )}
      </div>
      {items.length === 0 && (
        <div className="bg-white border border-stone-200 rounded-lg px-4 py-8 text-center text-sm text-stone-500">{empty}</div>
      )}
      {items.map(it => {
        const h = header(it);
        const isOpen = open.has(it.id);
        return (
          <div key={it.id} id={`rec-${it.id}`} className="bg-white border border-stone-200 rounded-lg overflow-hidden">
            <div className="flex items-start justify-between gap-3 px-4 md:px-5 py-3">
              <button type="button" onClick={() => toggle(it.id)} aria-expanded={isOpen}
                className="min-w-0 flex-1 text-left group flex items-start gap-2">
                <ChevronRight size={16} className={`mt-0.5 shrink-0 text-stone-400 group-hover:text-brand-700 transition-transform ${isOpen ? 'rotate-90' : ''}`}/>
                <span className="min-w-0">
                  <span className="block font-semibold text-stone-900 group-hover:text-brand-700">{h.title}</span>
                  <span className="block text-xs text-stone-500">{h.subtitle}</span>
                </span>
              </button>
              <div className="shrink-0">{h.status}</div>
            </div>
            {isOpen && <div className="border-t border-stone-100 bg-stone-50/60 px-4 md:px-5 py-4">{details(it)}</div>}
          </div>
        );
      })}
    </div>
  );
}

function Section({ title, children }) {
  return (
    <div className="px-4 md:px-6 py-3 md:py-4 border-b border-stone-100">
      <div className="text-[10px] uppercase tracking-widest text-stone-500 font-semibold mb-2.5">{title}</div>
      <div className="space-y-1.5">{children}</div>
    </div>
  );
}

// Current status + when it was last changed, laid out to match the Assignment
// block above it. The elapsed time is the useful half — "Quoted, 9 days" tells a
// rep more at a glance than the raw timestamp does.
/* ===================== PROCESS A NEW LEAD (Derek, Nov 2026) =====================
 * Opening a New lead asks what it is before anything else: Prospect, Hot, Warm,
 * Cold or Wanted. Hot / Warm / Cold → Working with that temperature (on its
 * Follow Ups schedule); Prospect → Prospect (with tags); Wanted → Wanted (no
 * follow-ups). It stays until the lead is processed; "Back to the list" leaves
 * it in New, and it keeps showing in Follow Ups every day. Junk is a small link.
 */
const PROCESS_CHOICES = [
  { id: 'Hot',      label: 'Hot',      hint: 'Ready to buy — follow up tomorrow, then weekly', status: WORKING_STATUS, temperature: 'Hot',  tone: 'border-rose-300 bg-rose-50 text-rose-800' },
  { id: 'Warm',     label: 'Warm',     hint: 'Interested — follow up monthly',                 status: WORKING_STATUS, temperature: 'Warm', tone: 'border-amber-300 bg-amber-50 text-amber-800' },
  { id: 'Cold',     label: 'Cold',     hint: 'Not soon — follow up every 3 months',            status: WORKING_STATUS, temperature: 'Cold', tone: 'border-sky-300 bg-sky-50 text-sky-800' },
  { id: 'Prospect', label: 'Prospect', hint: 'No contact yet — keep mining, every 6 months',    status: PROSPECT_STATUS, tone: 'border-stone-300 bg-stone-50 text-stone-800' },
  { id: 'Wanted',   label: 'Wanted',   hint: 'Wants a unit we don’t have — no follow-ups',      status: WANTED_STATUS,  tone: 'border-cyan-300 bg-cyan-50 text-cyan-800' }
];
function ProcessLeadModal({ lead, config, currentUser, onUpdate, onJunk, onClose }) {
  const [choice, setChoice] = useState(null);
  const [assignee, setAssignee] = useState(() => (currentUser.role !== 'admin' ? currentUser.id : ''));
  const [tags, setTags] = useState(lead.prospectKeywords || '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const unassigned = isUnassigned(lead);
  const reps = sortUsersByName((config.users || []).filter(u => !u.isSystem && !u.onLeaveOfAbsence));
  const c = PROCESS_CHOICES.find(x => x.id === choice);
  const needsOwner = c && c.status === WORKING_STATUS && unassigned;
  const apply = async (ch) => {
    const pick = PROCESS_CHOICES.find(x => x.id === ch);
    const patch = { status: pick.status };
    if (pick.temperature) patch.temperature = pick.temperature;
    if (pick.status === PROSPECT_STATUS) patch.prospectKeywords = tags;
    if (pick.status === WORKING_STATUS && unassigned) {
      if (!assignee) { setErr('Pick who’s working it.'); return; }
      patch.assignedTo = assignee; patch.dateAssigned = new Date().toISOString();
    }
    setBusy(true); setErr('');
    try { const ok = await onUpdate(lead.id, patch); if (ok === false) setErr('That didn’t save — try again.'); }
    finally { setBusy(false); }
  };
  const pickChoice = (id) => {
    const pick = PROCESS_CHOICES.find(x => x.id === id);
    setChoice(id); setErr('');
    // One tap when nothing else is needed.
    if (!(pick.status === WORKING_STATUS && unassigned) && pick.status !== PROSPECT_STATUS) apply(id);
  };
  const name = lead.customerName || lead.companyName || 'This lead';
  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center sm:p-4" role="dialog" aria-modal="true" aria-label="Process this lead">
      <div className="bg-white w-full sm:max-w-lg rounded-t-2xl sm:rounded-xl shadow-2xl max-h-[92vh] overflow-y-auto">
        <div className="px-5 pt-5 pb-3 border-b border-stone-100">
          <div className="text-[11px] uppercase tracking-widest font-bold text-brand-700">New lead — process it</div>
          <div className="font-display text-2xl font-bold text-stone-900 mt-0.5">{name}</div>
          <div className="text-sm text-stone-600">{[lead.companyName && lead.customerName ? lead.companyName : '', lead.phone, lead.contactEmail].filter(Boolean).join(' · ')}</div>
          {lead.comment && <div className="mt-2 text-sm text-stone-700 bg-stone-50 border border-stone-100 rounded-md px-3 py-2 whitespace-pre-wrap max-h-28 overflow-y-auto">{lead.comment}</div>}
        </div>
        <div className="p-4 space-y-2" role="radiogroup" aria-label="What is this lead?">
          {PROCESS_CHOICES.map(x => (
            <button key={x.id} type="button" role="radio" aria-checked={choice === x.id} disabled={busy} onClick={() => pickChoice(x.id)}
              className={`w-full text-left px-4 py-3.5 rounded-lg border-2 flex items-center gap-3 transition ${choice === x.id ? x.tone + ' ring-2 ring-offset-1 ring-stone-900' : 'border-stone-200 bg-white hover:bg-stone-50'}`}>
              <span className="text-lg font-bold w-24 shrink-0">{x.label}</span>
              <span className="text-sm text-stone-600">{x.hint}</span>
            </button>
          ))}
          {needsOwner && (
            <label className="block pt-1"><span className="text-sm font-semibold text-stone-800">Who’s working it?</span>
              <select value={assignee} onChange={e => setAssignee(e.target.value)} aria-label="Assign to"
                className="mt-1 w-full px-3 py-3 border border-stone-300 rounded-md text-base bg-white">
                <option value="">— Choose a rep —</option>
                {reps.map(u => <option key={u.id} value={u.id}>{u.name}{u.id === currentUser.id ? ' (me)' : ''}</option>)}
              </select>
            </label>
          )}
          {c && c.status === PROSPECT_STATUS && (
            <div className="pt-1"><div className="text-sm font-semibold text-stone-800 mb-1">Interested in (optional)</div>
              <TagInput value={tags} onChange={setTags}/></div>
          )}
          {err && <div className="text-sm text-rose-700" role="alert">{err}</div>}
          {(needsOwner || (c && c.status === PROSPECT_STATUS)) && (
            <button type="button" onClick={() => apply(choice)} disabled={busy}
              className="w-full mt-1 px-4 py-3.5 bg-brand-600 hover:bg-brand-700 disabled:opacity-60 text-white text-base font-semibold rounded-lg">
              {busy ? 'Saving…' : `Save as ${c.label}`}
            </button>
          )}
        </div>
        <div className="px-5 pb-5 flex items-center justify-between gap-3 text-sm">
          <button type="button" onClick={onClose} className="text-stone-600 hover:text-stone-900 font-medium flex items-center gap-1"><ChevronLeft size={15}/> Back to the list</button>
          <button type="button" onClick={onJunk} className="text-stone-500 hover:text-rose-700">Junk / not a lead</button>
        </div>
      </div>
    </div>
  );
}

function StatusDetailRows({ lead, config, onExtendWorking }) {
  const changedAt = getStatusChangedAt(lead);
  const elapsed = formatDuration(changedAt);
  const users = config.users || [];
  const actor = lead.statusChangedBy
    ? users.find(u => u.id === lead.statusChangedBy)
    : null;

  return (
    <>
      <div className="flex items-start gap-3 py-1">
        <Tag size={14} className="text-stone-400 mt-0.5 shrink-0"/>
        <div className="text-xs text-stone-500 w-20 md:w-28 shrink-0 pt-0.5">Current Status</div>
        <div className="flex-1"><StatusBadge status={lead.status}/></div>
      </div>

      {lead.status === WORKING_STATUS && (
        <div className="flex items-start gap-3 py-1">
          <CalendarOff size={14} className="text-stone-400 mt-0.5 shrink-0"/>
          <div className="text-xs text-stone-500 w-20 md:w-28 shrink-0 pt-0.5">Working Until</div>
          <div className="flex-1 min-w-0">
            {(() => {
              const until = getWorkingDeadline(lead);
              if (!until) {
                return (
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm text-stone-400 italic">No deadline set</span>
                    {onExtendWorking && (
                      <button onClick={() => onExtendWorking(lead.id)}
                        className="text-[11px] font-semibold text-brand-700 hover:underline">Set one</button>
                    )}
                  </div>
                );
              }
              const ms = new Date(until).getTime() - Date.now();
              const days = Math.max(0, Math.ceil(ms / 86400000));
              const overdue = ms <= 0;
              return (
                <>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={`text-sm font-medium ${overdue ? 'text-rose-700' : 'text-stone-800'}`}>
                      {fmtDate(until)}
                    </span>
                    <span className={`text-[10px] uppercase tracking-widest font-bold px-1.5 py-0.5 rounded ${
                      overdue ? 'bg-rose-100 text-rose-700'
                              : days <= 3 ? 'bg-amber-100 text-amber-800'
                                          : 'bg-stone-100 text-stone-600'
                    }`}>
                      {overdue ? 'Past due' : `${days} day${days === 1 ? '' : 's'} left`}
                    </span>
                  </div>
                  {onExtendWorking && (
                    <button onClick={() => onExtendWorking(lead.id)}
                      className="text-[11px] font-semibold text-brand-700 hover:underline mt-0.5">
                      {overdue ? 'Give it more time' : 'Change'}
                    </button>
                  )}
                </>
              );
            })()}
          </div>
        </div>
      )}

      <div className="flex items-start gap-3 py-1">
        <Clock size={14} className="text-stone-400 mt-0.5 shrink-0"/>
        <div className="text-xs text-stone-500 w-20 md:w-28 shrink-0 pt-0.5">Status Changed</div>
        <div className="flex-1 min-w-0">
          {changedAt ? (
            <>
              <div className="text-sm text-stone-800 font-mono">{fmtDateTime(changedAt)}</div>
              {elapsed && (
                <div className="text-xs text-stone-500 mt-0.5">
                  {elapsed === 'just now' ? 'Changed just now' : `In this status for ${elapsed}`}
                  {actor?.name ? ` \u00b7 by ${actor.name}` : ''}
                </div>
              )}
            </>
          ) : (
            <span className="text-sm text-stone-400 italic">&mdash;</span>
          )}
        </div>
      </div>
    </>
  );
}

// A running log of how the lead moved through the pipeline: when it landed, every
// status change since, who made each one, and how long the lead sat in each step.
//
// Collapsed by default. This is reference material \u2014 you want it when a customer
// asks "when did you last touch this?", not while you're working the lead \u2014 so it
// stays a single line until clicked. The data behind it is append-only, so a lead
// from a year ago opens with its whole trail intact.
function StatusAuditLog({ lead, config, currentUser }) {
  const [open, setOpen] = useState(false);
  const trail = useMemo(() => buildStatusTrail(lead), [lead]);

  if (STATUS_HISTORY_ADMIN_ONLY && currentUser?.role !== 'admin') return null;

  const users = config.users || [];
  const changeCount = trail.filter(e => !e.isOrigin).length;

  return (
    <div className="pt-2">
      {/* Full-width and brand-tinted so it reads as a control, not a footnote.
          brand-700 on brand-50 is 5.13:1 — amber's text shade, never the fill. */}
      <button
        onClick={() => setOpen(o => !o)}
        aria-expanded={open}
        className={`w-full flex items-center gap-2 text-xs font-semibold text-brand-700 bg-brand-50 border border-brand-200 hover:bg-brand-100 hover:border-brand-300 px-3 py-2 transition-colors ${
          open ? 'rounded-t-md' : 'rounded-md'
        }`}>
        <RotateCcw size={13} className="shrink-0"/>
        Status history
        <span className="text-stone-600 font-normal">
          {changeCount === 0 ? '· no changes yet' : `· ${changeCount} change${changeCount === 1 ? '' : 's'}`}
        </span>
        <ChevronDown size={14} className={`ml-auto shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}/>
      </button>

      {open && (
        /* Border-top removed so the open panel and its button read as one object. */
        <div className="border border-t-0 border-brand-200 rounded-b-md bg-white px-3 py-3">
          {trail.map((entry, i) => {
            const next    = trail[i + 1];
            const isLast  = i === trail.length - 1;
            // How long the lead held this status: until the next change, or until
            // now if this is where it still sits.
            const held    = entry.at
              ? formatDuration(entry.at, next?.at ? new Date(next.at) : new Date())
              : null;
            const actor     = entry.actor ? users.find(u => u.id === entry.actor) : null;
            const actorName = entry.actor ? (actor ? actor.name : 'Former user') : null;
            const dot       = (STATUS_COLORS[entry.status] || {}).dot || 'bg-stone-300';

            return (
              <div key={entry.key} className="flex gap-2.5">
                <div className="flex flex-col items-center shrink-0 pt-1.5">
                  <div className={`w-2 h-2 rounded-full ${dot}`}/>
                  {!isLast && <div className="w-px flex-1 bg-stone-200 my-1"/>}
                </div>

                <div className={`min-w-0 flex-1 ${isLast ? '' : 'pb-3'}`}>
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    <span className="text-xs font-semibold text-stone-800">
                      {entry.isOrigin
                        ? (entry.status ? `Submitted as ${entry.status}` : 'Submitted')
                        : entry.status}
                    </span>
                    {held && (
                      <span className="text-[10px] text-stone-400">
                        {isLast ? `${held} so far` : `held ${held}`}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-stone-500 mt-0.5">
                    {entry.at ? fmtDateTime(entry.at) : 'Date unknown'}
                    {actorName ? ` \u00b7 by ${actorName}` : ''}
                  </div>
                  {entry.inferred && (
                    <div className="text-[10px] text-stone-400 mt-0.5 italic">
                      Recorded before change tracking &mdash; earlier steps unknown
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function DetailRow({ icon: Icon, label, value, mono, href }) {
  if (!value) value = <span className="text-stone-400 italic">—</span>;
  const valueClasses = `text-sm text-stone-800 flex-1 break-all ${mono ? 'font-mono' : ''}`;
  return (
    <div className="flex items-start gap-3 py-1">
      <Icon size={14} className="text-stone-400 mt-0.5 shrink-0"/>
      <div className="text-xs text-stone-500 w-20 md:w-28 shrink-0 pt-0.5">{label}</div>
      {href ? (
        <a href={href} className={`${valueClasses} text-brand-600 hover:underline active:text-brand-700`}>{value}</a>
      ) : (
        <div className={valueClasses}>{value}</div>
      )}
    </div>
  );
}



function ActivityTimeline({ lead, config, newComment, setNewComment, onAddComment, onDeleteComment }) {
  const userMap = useMemo(() => Object.fromEntries(config.users.map(u => [u.id, u])), [config.users]);

  const events = useMemo(() => {
    const items = [];

    // Internal comments → 'note' events
    (lead.internalComments || []).forEach(c => {
      items.push({
        id: c.id, type: 'note',
        timestamp: c.timestamp, actor: c.author,
        text: c.text, isComment: true,
        isSystem: c.isSystem === true,
        authorName: c.authorName || null
      });
    });

    // Recorded history events
    (lead.history || []).forEach(h => items.push(h));

    // Fallback: synthesize a 'created' event for older leads without history
    if (!(lead.history || []).some(h => h.type === 'created')) {
      items.push({
        id: 'created_synthetic',
        type: 'created',
        timestamp: lead.createdDate,
        source: formatLeadSource(lead),
        synthetic: true
      });
    }

    return items.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
  }, [lead.internalComments, lead.history, lead.createdDate, lead.leadSource]);

  return (
    <Section title={`Activity (${events.length})`}>
      <div className="flex gap-2 mb-4">
        <textarea value={newComment} onChange={e => setNewComment(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) onAddComment(); }}
          placeholder="Add a note... (Ctrl+Enter to save)"
          rows={2}
          className="flex-1 px-3 py-2 border border-stone-200 rounded-md text-sm resize-none focus:outline-none focus:border-brand-500"/>
        <button onClick={onAddComment} disabled={!newComment.trim()}
          className="px-3 self-stretch bg-stone-900 hover:bg-stone-800 disabled:bg-stone-300 text-white rounded-md flex items-center justify-center">
          <Send size={14}/>
        </button>
      </div>

      <div className="space-y-2.5">
        {events.map(event => (
          <ActivityEvent key={event.id} event={event} userMap={userMap} onDeleteComment={onDeleteComment} />
        ))}
      </div>
    </Section>
  );
}

function ActivityEvent({ event, userMap, onDeleteComment }) {
  const actor = event.actor && userMap[event.actor];
  const actorName = actor ? actor.name : (event.actor ? 'Former user' : 'System');
  const time = fmtDateTime(event.timestamp);

  if (event.type === 'note') {
    // System-generated notes (from the resubmission detector, future automation, etc.)
    // are styled differently so reps can tell at a glance what's machine vs. human.
    if (event.isSystem) {
      return (
        <div className="bg-stone-50 border border-stone-200 rounded-md p-3">
          <div className="flex items-center gap-1.5 text-xs mb-1">
            <RefreshCw size={11} className="text-stone-500"/>
            <span className="font-semibold text-stone-700">{event.authorName || 'System'}</span>
            <span className="text-stone-400">· {time}</span>
            <span className="text-[10px] uppercase tracking-widest font-bold px-1.5 py-0.5 rounded bg-stone-200 text-stone-600 ml-auto">Auto</span>
          </div>
          <div className="text-sm text-stone-700 whitespace-pre-wrap leading-relaxed">{event.text}</div>
        </div>
      );
    }

    return (
      <div className="bg-amber-50 border border-amber-100 rounded-md p-3 group">
        <div className="flex items-start justify-between gap-2 mb-1">
          <div className="flex items-center gap-1.5 text-xs">
            <MessageSquare size={11} className="text-amber-700"/>
            <span className="font-semibold text-amber-900">{actorName}</span>
            <span className="text-stone-500">· {time}</span>
          </div>
          <button onClick={() => onDeleteComment(event.id)} className="text-amber-400 hover:text-rose-600 opacity-0 group-hover:opacity-100 transition-opacity">
            <X size={12}/>
          </button>
        </div>
        <div className="text-sm text-stone-800 whitespace-pre-wrap">{event.text}</div>
      </div>
    );
  }

  if (event.type === 'resubmission') {
    return (
      <div className="space-y-2">
        <div className="flex items-start gap-3 px-1">
          <div className="w-7 h-7 rounded-full bg-blue-100 flex items-center justify-center shrink-0">
            <RefreshCw size={12} className="text-blue-600"/>
          </div>
          <div className="flex-1 min-w-0 pt-0.5">
            <div className="text-sm text-stone-800 leading-snug">
              <span className="font-semibold">{actorName}</span>{' '}
              linked a new submission{event.source ? <> from <span className="font-medium">{event.source}</span></> : null}
              {event.matchedOn?.length > 0 && <span className="text-xs text-stone-500"> · matched on {event.matchedOn.join(' + ')}</span>}
            </div>
            <div className="text-xs text-stone-500 mt-0.5">{time}</div>
          </div>
        </div>
        {event.newComment && (
          <div className="ml-10 bg-blue-50 border border-blue-100 rounded-md p-3 text-sm text-stone-800 whitespace-pre-wrap">
            {event.newComment}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex items-start gap-3 px-1">
      <div className="w-7 h-7 rounded-full bg-stone-100 flex items-center justify-center shrink-0">
        <ActivityIcon type={event.type}/>
      </div>
      <div className="flex-1 min-w-0 pt-0.5">
        <div className="text-sm text-stone-800 leading-snug">
          {event.synthetic ? null : <span className="font-semibold">{actorName}</span>}
          {event.synthetic ? null : ' '}
          {renderEventText(event, userMap)}
        </div>
        <div className="text-xs text-stone-500 mt-0.5">{time}</div>
      </div>
    </div>
  );
}

function ActivityIcon({ type }) {
  const icons = {
    created:           <Sparkles size={12} className="text-emerald-600"/>,
    status_change:     <RefreshCw size={12} className="text-blue-600"/>,
    assignment_change: <User size={12} className="text-violet-600"/>,
    edited:            <Edit3 size={12} className="text-stone-600"/>,
    sales_request:     <ClipboardList size={12} className="text-orange-600"/>
  };
  return icons[type] || <ChevronDown size={12} className="text-stone-400"/>;
}

const FIELD_LABELS = {
  customerName: 'Customer Name', companyName: 'Company Name', contactEmail: 'Email', phone: 'Phone',
  comment: 'Customer Comment', branch: 'Branch', zip: 'ZIP',
  formTitle: 'Form Title', leadSource: 'Lead Source', dateSubmitted: 'Date Submitted',
  deal: 'Deal details', salesRequest: 'Sales Submittal'
};

function renderEventText(event, userMap) {
  switch (event.type) {
    case 'created':
      if (event.synthetic) return <>Lead created{event.source ? <> from <span className="font-medium">{event.source}</span></> : null}</>;
      return event.viaImport
        ? <>imported this lead from <span className="font-medium">{event.source || 'CSV'}</span></>
        : (event.source ? <>created this lead from <span className="font-medium">{event.source}</span></> : <>created this lead</>);

    case 'sales_request':
      return <>submitted the Sales Submittal{event.equipment ? <> for <span className="font-medium">{event.equipment}</span></> : null}</>;

    case 'status_change':
      return <>changed status from <span className="font-medium">{event.from}</span> to <span className="font-medium">{event.to}</span></>;

    case 'assignment_change': {
      const fromUser = event.from && userMap[event.from];
      const toUser   = event.to   && userMap[event.to];
      const fromName = fromUser && !fromUser.isSystem ? fromUser.name : null;
      const toName   = toUser   && !toUser.isSystem   ? toUser.name   : null;
      if (!fromName && toName)  return <>assigned this lead to <span className="font-medium">{toName}</span></>;
      if (fromName && !toName)  return <>unassigned this lead (was <span className="font-medium">{fromName}</span>)</>;
      if (fromName && toName)   return <>reassigned from <span className="font-medium">{fromName}</span> to <span className="font-medium">{toName}</span></>;
      return <>updated assignment</>;
    }

    case 'edited': {
      const labels = (event.changes || []).map(c => FIELD_LABELS[c.field] || c.field);
      if (labels.length === 1) return <>edited <span className="font-medium">{labels[0]}</span></>;
      if (labels.length === 2) return <>edited <span className="font-medium">{labels[0]}</span> and <span className="font-medium">{labels[1]}</span></>;
      return <>edited <span className="font-medium">{labels.length} fields</span> ({labels.join(', ')})</>;
    }

    default:
      return <>made a change</>;
  }
}

function PanelStalenessChip({ lead, staleness }) {
  const s = getStaleness(lead, staleness);
  if (!s.tracked) {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] uppercase tracking-widest text-stone-400 font-semibold px-1.5">
        <Clock size={10}/> {formatAge(s.hours)} since activity
      </span>
    );
  }
  if (s.stale) {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] uppercase tracking-widest font-bold px-2 py-1 rounded bg-rose-100 text-rose-700">
        <AlertCircle size={10}/> Stale · {formatAge(s.hours)} idle
      </span>
    );
  }
  if (s.approaching) {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] uppercase tracking-widest font-semibold px-2 py-1 rounded bg-amber-100 text-amber-700">
        <Clock size={10}/> Aging · {formatAge(s.hours)} idle
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-[10px] uppercase tracking-widest text-stone-500 font-semibold px-1.5">
      <Clock size={10}/> Fresh · {formatAge(s.hours)} idle
    </span>
  );
}

// The secondary sees this lead in their My Open alongside the assignee, but does
// not own it — Reports still counts the lead against the primary only. Optional,
// and blank on most leads, so it renders quietly when unset.
function SecondaryAssigneeRow({ lead, config, onChange }) {
  const users = (config.users || []).filter(u => !u.isSystem);
  const secondary = users.find(u => u.id === lead.secondaryAssignedTo);
  // Set, but the account is gone or the person is on leave.
  const orphaned = lead.secondaryAssignedTo && !secondary;

  // "None" is a real option here, not an absent value \u2014 clearing a secondary is a
  // thing people do, and it has to be reachable without a separate control.
  const options = [
    { value: '', label: '\u2014 None \u2014', italic: true },
    ...users
      .filter(u => u.id !== lead.assignedTo)
      .map(u => ({
        value: u.id,
        label: u.name,
        hint: u.onLeaveOfAbsence ? 'on leave' : undefined
      }))
  ];

  return (
    <div className="flex items-start gap-3 py-1">
      <UsersIcon size={14} className="text-stone-400 mt-0.5 shrink-0"/>
      <div className="text-xs text-stone-500 w-20 md:w-28 shrink-0 pt-0.5">Secondary</div>
      <div className="flex-1 min-w-0">
        <SearchableSelect
          value={lead.secondaryAssignedTo || ''}
          onChange={onChange}
          options={options}
          ariaLabel="Secondary assignee"
          searchPlaceholder="Search reps\u2026"
          renderTrigger={({ open }) => (
            <div className={`group w-full text-left -mx-2 px-2 py-1 rounded transition-colors flex items-center gap-2 min-w-0 ${
              open ? 'bg-brand-50' : 'hover:bg-brand-50'
            }`}>
              <span className={`text-sm flex-1 truncate ${secondary ? 'text-stone-800' : 'text-stone-400 italic'}`}>
                {secondary ? secondary.name : orphaned ? 'No longer available' : '\u2014 None \u2014'}
              </span>
              <span className={`text-[10px] uppercase tracking-widest transition-colors font-semibold inline-flex items-center gap-0.5 ${
                open ? 'text-brand-700' : 'text-stone-300 group-hover:text-brand-700'
              }`}>
                <Edit3 size={10}/> {secondary ? 'Change' : 'Add'}
              </span>
            </div>
          )}
        />
      </div>
    </div>
  );
}

function EditableAssignmentRow({ lead, config, onAssign }) {
  const assignedUser = config.users.find(u => u.id === lead.assignedTo);
  const isUnassigned = !assignedUser || assignedUser.isSystem;

  // The row itself is the trigger — no separate "editing" state. The picker owns
  // its own open/close, and an earlier version that kept both fought itself:
  // closing the panel without choosing left the row stuck in edit mode.
  return (
    <div className="flex items-start gap-3 py-1">
      <User size={14} className="text-stone-400 mt-0.5 shrink-0"/>
      <div className="text-xs text-stone-500 w-28 shrink-0 pt-1">Assigned To</div>
      <div className="flex-1 min-w-0">
        <SearchableSelect
          value={lead.assignedTo}
          onChange={onAssign}
          options={config.users
            .filter(u => u.isSystem || !u.onLeaveOfAbsence || u.id === lead.assignedTo)
            .map(u => ({
              value: u.id,
              label: u.isSystem ? '\u2014 Unassigned \u2014' : u.name,
              hint: u.onLeaveOfAbsence ? 'on leave' : undefined,
              italic: u.isSystem
            }))}
          ariaLabel="Assign this lead to"
          searchPlaceholder="Search reps\u2026"
          renderTrigger={({ open }) => (
            <div className={`group w-full text-left -mx-2 px-2 py-1 rounded transition-colors flex items-center gap-2 ${
              open ? 'bg-brand-50' : 'hover:bg-brand-50'
            }`}>
              <span className={`text-sm flex-1 truncate ${isUnassigned ? 'text-stone-400 italic' : 'text-stone-800'}`}>
                {isUnassigned ? '\u2014 Unassigned \u2014' : assignedUser.name}
              </span>
              <span className={`text-[10px] uppercase tracking-widest transition-colors font-semibold inline-flex items-center gap-0.5 ${
                open ? 'text-brand-500' : 'text-stone-300 group-hover:text-brand-500'
              }`}>
                <Edit3 size={10}/> Change
              </span>
            </div>
          )}
        />
      </div>
    </div>
  );
}

// The four length options, shared by the dialog and the manual entry form.
// `value` is only passed by the form, where the choice is a selection that sits
// there until submit; in the dialog a click commits immediately.
function WorkingWeeksChoices({ value, onChange, columns = 'grid-cols-2' }) {
  return (
    <div className={`grid ${columns} gap-2`}>
      {WORKING_WEEK_OPTIONS.map(w => {
        const until = workingDeadlineFrom(w);
        const active = value === w;
        return (
          <button key={w} type="button" onClick={() => onChange(w)}
            aria-pressed={active}
            className={`border rounded-md px-3 py-3 text-left transition-colors group ${
              active
                ? 'border-brand-500 bg-brand-50 ring-1 ring-brand-500'
                : 'border-stone-200 hover:border-brand-400 hover:bg-brand-50'
            }`}>
            <div className={`font-display text-xl font-bold ${active ? 'text-brand-700' : 'text-stone-900 group-hover:text-brand-700'}`}>+{w}</div>
            <div className="text-[10px] uppercase tracking-widest text-stone-400 font-semibold">
              {w === 1 ? '1 week' : `${w} weeks`}
            </div>
            <div className="text-xs text-stone-600 mt-1.5">through {fmtDate(until)}</div>
          </button>
        );
      })}
    </div>
  );
}

// Asked whenever a rep moves a single lead into Working. Cancelling abandons the
// status change entirely — a Working lead without a deadline is the thing this
// feature exists to prevent. Each option shows the real date so "+2" is never
// ambiguous about which day the lead comes back.
function WorkingWeeksModal({ leadName, current, onChoose, onCancel }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onCancel(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onCancel]);

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
         onClick={onCancel} role="dialog" aria-modal="true" aria-label="Choose how long to work this lead">
      <div className="bg-white rounded-lg max-w-md w-full shadow-xl overflow-hidden"
           onClick={e => e.stopPropagation()}>
        <div className="px-5 py-4 border-b border-stone-200">
          <div className="font-display text-lg font-bold text-stone-900">
            {current ? 'Extend this lead' : 'How long are you working this lead?'}
          </div>
          <div className="text-sm text-stone-500 mt-1">
            {leadName ? <><span className="font-medium text-stone-700">{leadName}</span> stays active until the date you pick</> : 'The lead stays active until the date you pick'}
            {' '}&mdash; working it doesn&rsquo;t push the date back.
          </div>
        </div>

        <div className="p-4">
          <WorkingWeeksChoices onChange={onChoose}/>
        </div>

        {current && (
          <div className="px-5 pb-1 -mt-1 text-xs text-stone-500">
            Currently active through <span className="font-medium text-stone-700">{fmtDate(current)}</span>. Picking a new length restarts from today.
          </div>
        )}

        <div className="px-5 py-3 border-t border-stone-200 bg-stone-50 flex justify-end">
          <button onClick={onCancel}
            className="px-3 py-2 text-sm text-stone-600 hover:text-stone-900 font-medium">
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}

/* ===================== PIPELINE: DASHBOARD PICKER ===================== */
// The first screen after sign-in. One card per step, in order, each opening that
// step's dashboard. Counts come from the same buckets the dashboards render, so
// "12 in Working" here is exactly the 12 rows on the other side of the click.
function StageHomeView({ stageLeads, config, currentUser, onOpen, openRequestCount = 0, onOpenRequests, openFinanceCount = 0, onOpenFinance, openSubmittalCount = 0, onOpenSubmittals }) {
  const mine = currentUser.role !== 'admin';
  const backOffice = [
    { label: 'Sales Submittals', count: openSubmittalCount, note: 'open', icon: ClipboardList, accent: STAGE_ACCENTS[STAGE_SALES_REQUEST], onClick: onOpenSubmittals },
    { label: 'Sales Requests',   count: openRequestCount,   note: 'open', icon: Send,          accent: { soft: 'bg-orange-50', text: 'text-orange-700' }, onClick: onOpenRequests },
    ...(FINANCE_ENABLED ? [{ label: 'Finance', count: openFinanceCount, note: 'in progress', icon: Briefcase, accent: { soft: 'bg-violet-50', text: 'text-violet-700' }, onClick: onOpenFinance }] : [])
  ];
  return (
    <div className="max-w-7xl">
      <div className="text-[10px] uppercase tracking-widest text-stone-500 font-semibold mb-2">Lead Management</div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3">
        {PIPELINE_STAGES.map(stage => {
          const list = stageLeads[stage.id] || [];
          const Icon = STAGE_ICONS[stage.id];
          const accent = STAGE_ACCENTS[stage.id];
          const stale = list.filter(l => isLeadStale(l, config.staleness)).length;
          const hot = list.filter(l => leadTemperature(l) === 'Hot').length;
          const unassigned = list.filter(l => isUnassigned(l)).length;
          return (
            <button key={stage.id} type="button" onClick={() => onOpen(stage.view)}
              className="relative flex flex-col items-stretch text-left bg-white border border-stone-200 rounded-lg overflow-hidden hover:border-stone-400 hover:shadow-md transition-all group focus:outline-none focus:ring-2 focus:ring-brand-500">
              <div className={`h-1.5 shrink-0 ${accent.bar}`}/>
              <div className="p-4 flex-1 flex flex-col">
                <div className={`w-9 h-9 rounded-md flex items-center justify-center ${accent.soft}`}>
                  <Icon size={18} className={accent.text}/>
                </div>
                <div className="font-display text-xl font-bold text-stone-900 mt-3">{stage.label}</div>
                <div className="text-xs text-stone-500 mt-1 leading-relaxed flex-1">{stage.blurb}</div>
                <div className="flex items-end justify-between mt-3">
                  <div>
                    <div className="font-display text-4xl font-bold text-stone-900 leading-none">{list.length}</div>
                    <div className="text-[11px] text-stone-500 mt-1">
                      {mine
                        ? (stage.id === STAGE_INCOMING ? 'yours or unassigned' : 'yours')
                        : (list.length === 1 ? 'lead' : 'leads')}
                    </div>
                  </div>
                  <ArrowRight size={18} className="text-stone-300 group-hover:text-brand-600 transition-colors mb-1"/>
                </div>
                <div className="flex flex-wrap gap-1.5 mt-3 min-h-[1.5rem]">
                  {hot > 0 && (stage.id === STAGE_INCOMING || stage.id === STAGE_WORKING || stage.id === STAGE_PENDING) && <HomeChip className="bg-rose-50 text-rose-700">{hot} hot</HomeChip>}
                  {stale > 0 && <HomeChip className="bg-amber-50 text-amber-700">{stale} stale</HomeChip>}
                  {stage.id === STAGE_INCOMING && unassigned > 0 && (
                    <HomeChip className="bg-stone-100 text-stone-700">{unassigned} unassigned</HomeChip>
                  )}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      <div className="text-[10px] uppercase tracking-widest text-stone-500 font-semibold mt-6 mb-2">Back Office</div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {backOffice.map(b => {
          const Icon = b.icon;
          return (
            <button key={b.label} type="button" onClick={b.onClick}
              className="flex items-center gap-3 text-left bg-white border border-stone-200 rounded-lg p-4 hover:border-stone-400 hover:shadow-md transition-all group focus:outline-none focus:ring-2 focus:ring-brand-500">
              <div className={`w-9 h-9 rounded-md flex items-center justify-center shrink-0 ${b.accent.soft}`}>
                <Icon size={18} className={b.accent.text}/>
              </div>
              <div className="min-w-0 flex-1">
                <div className="font-semibold text-stone-900">{b.label}</div>
                <div className="text-xs text-stone-500">{b.count} {b.note}</div>
              </div>
              <div className="font-display text-3xl font-bold text-stone-900">{b.count}</div>
            </button>
          );
        })}
      </div>
      <div className="text-xs text-stone-500 mt-4 leading-relaxed">
        A lead is in one tab at a time; changing its status moves it. Sales Submittals and Sales Requests are their own processes and can be tied to a lead.
      </div>
    </div>
  );
}

function HomeChip({ className, children }) {
  return <span className={`text-[11px] font-semibold px-2 py-0.5 rounded ${className}`}>{children}</span>;
}

/* ===================== PIPELINE: FORM FIELDS ===================== */
// One renderer for the field lists in src/lib/pipeline.js (deal, lost, sales
// submittal, back office), so each form is just "which list, which values".
function PipelineFieldInput({ field, value, onChange, error, idPrefix = 'f' }) {
  const cls = `w-full px-3 py-2 border rounded-md text-sm focus:outline-none focus:border-brand-500 bg-white ${
    error ? 'border-rose-400' : 'border-stone-200'
  }`;
  if (field.type === 'select') {
    return (
      <select value={value || ''} onChange={e => onChange(e.target.value)} className={cls}>
        <option value="">—</option>
        {field.options.map(o => <option key={o} value={o}>{o}</option>)}
      </select>
    );
  }
  if (field.type === 'multi') {
    const picked = Array.isArray(value) ? value : [];
    const toggle = (o) => onChange(picked.includes(o) ? picked.filter(x => x !== o) : [...picked, o]);
    return (
      <div className="flex flex-wrap gap-1.5">
        {field.options.map(o => {
          const on = picked.includes(o);
          return (
            <button key={o} type="button" onClick={() => toggle(o)} aria-pressed={on}
              className={`text-xs px-2.5 py-1.5 rounded-md border transition-colors ${
                on ? 'border-brand-500 bg-brand-50 text-brand-700 font-semibold' : 'border-stone-200 text-stone-600 hover:border-stone-400'
              }`}>
              {o}
            </button>
          );
        })}
      </div>
    );
  }
  if (field.type === 'textarea') {
    return <textarea value={value || ''} onChange={e => onChange(e.target.value)} rows={3}
      placeholder={field.placeholder} className={`${cls} resize-none`}/>;
  }
  const listId = field.suggestions ? `${idPrefix}-${field.key}-list` : undefined;
  return (
    <>
      <input type={field.type} value={value || ''} onChange={e => onChange(e.target.value)}
        min={field.type === 'number' ? 0 : undefined} list={listId}
        placeholder={field.placeholder} className={cls}/>
      {listId && (
        <datalist id={listId}>
          {field.suggestions.map(s => <option key={s} value={s}/>)}
        </datalist>
      )}
    </>
  );
}

// Display value for a stored answer; null when there is nothing to show.
function pipelineFieldDisplay(field, value) {
  if (value === undefined || value === null) return null;
  if (Array.isArray(value)) return value.length ? value.join(', ') : null;
  const v = String(value).trim();
  if (!v) return null;
  if (field.type === 'date') return fmtDate(`${v}T12:00:00`);
  return v;
}

function ModalShell({ label, icon: Icon, accent, title, subtitle, onCancel, footer, children, wide = true }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onCancel(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onCancel]);
  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-start md:items-center justify-center p-4 overflow-y-auto"
         onClick={onCancel} role="dialog" aria-modal="true" aria-label={label}>
      <div className={`bg-white rounded-lg ${wide ? 'max-w-2xl' : 'max-w-md'} w-full shadow-xl overflow-hidden my-4`}
           onClick={e => e.stopPropagation()}>
        <div className="px-5 py-4 border-b border-stone-200 flex items-start gap-3">
          <div className={`w-9 h-9 rounded-md flex items-center justify-center shrink-0 ${accent.soft}`}>
            <Icon size={18} className={accent.text}/>
          </div>
          <div className="min-w-0">
            <div className="font-display text-lg font-bold text-stone-900">{title}</div>
            <div className="text-sm text-stone-500 mt-0.5">{subtitle}</div>
          </div>
        </div>
        <div className="p-5 space-y-4 max-h-[70vh] overflow-y-auto scrollbar-thin">{children}</div>
        <div className="px-5 py-3 border-t border-stone-200 bg-stone-50 flex items-center justify-end gap-2">{footer}</div>
      </div>
    </div>
  );
}

/* ===================== PIPELINE: SALES SUBMITTAL ===================== */
// Opened when a rep marks a Working lead Completed. Submitting saves the
// submittal on the lead, moves it to Sales Request and emails the back office.
// Store is the lead's branch — asked here too because the back office cannot
// act without it, and written back to the lead rather than stored twice. A lead
// sent back to Working keeps its last submittal, so doing it again starts from
// what was already filled in.
// With `newLead`, it is also how a sale that never went through the LMT gets
// entered: the form asks for the customer and the rep as well, and the lead is
// created straight into Sales Request.
function SalesRequestModal({ lead, config, busy, onSubmit, onCancel, newLead = false, currentUser = null }) {
  const [customer, setCustomer] = useState({
    customerName: '', companyName: '', phone: '', contactEmail: '',
    // Reps enter their own sales; an admin picks whose it was.
    assignedTo: currentUser && currentUser.role !== 'admin' ? currentUser.id : ''
  });
  const setCust = (k, v) => {
    setCustomer(c => ({ ...c, [k]: v }));
    if (errors[k]) setErrors(e => ({ ...e, [k]: undefined }));
  };
  const [formState, setForm] = useState(() => {
    const prior = lead.salesRequest || {};
    const init = {};
    for (const f of SALES_REQUEST_FIELDS) init[f.key] = prior[f.key] ?? '';
    // Sensible starting answers, all editable.
    if (!init.customerName) init.customerName = lead.companyName || lead.customerName || '';
    if (!init.model && lead.deal?.model) init.model = lead.deal.model;
    for (const k of ['rebate', 'drSubmission', 'spiff', 'trade']) if (!init[k]) init[k] = 'No';
    if (!init.specialization) init.specialization = 'None';
    return init;
  });
  const [branch, setBranch] = useState(lead.branch || '');
  const [files, setFiles] = useState([]);
  const [errors, setErrors] = useState({});

  const set = (k, v) => {
    setForm(f => ({ ...f, [k]: v }));
    if (errors[k]) setErrors(e => ({ ...e, [k]: undefined }));
  };

  const submit = () => {
    // A walk-in's paperwork name defaults to the company (or contact) typed above.
    const form = (newLead && !String(formState.customerName || '').trim())
      ? { ...formState, customerName: (customer.companyName || customer.customerName).trim() }
      : formState;
    const errs = validateSalesRequest(form);
    if (!branch) errs.branch = 'Required';
    if (newLead) {
      if (!customer.customerName.trim() && !customer.companyName.trim()) errs.customerName = 'Contact or company required';
      if (!customer.phone.trim() && !customer.contactEmail.trim()) errs.phone = 'Phone or email required';
      if (!customer.assignedTo) errs.assignedTo = 'Required';
    }
    if (Object.keys(errs).length) { setErrors(errs); return; }
    const pruned = pruneHiddenAnswers(SALES_REQUEST_FIELDS, form);
    const clean = {};
    for (const f of SALES_REQUEST_FIELDS) clean[f.key] = String(pruned[f.key] ?? '').trim();
    // Back-office answers survive a resubmission.
    if (lead.salesRequest?.backOffice) clean.backOffice = lead.salesRequest.backOffice;
    if (newLead) {
      const c = Object.fromEntries(Object.entries(customer).map(([k, v]) => [k, String(v).trim()]));
      if (!clean.customerName) clean.customerName = c.companyName || c.customerName;
      onSubmit(clean, { branch }, c, files);
      return;
    }
    onSubmit(clean, branch !== lead.branch ? { branch } : {}, null, files);
  };

  const accent = STAGE_ACCENTS[STAGE_SALES_REQUEST];
  return (
    <ModalShell label="Sales submittal" icon={ClipboardList} accent={accent} onCancel={() => { if (!busy) onCancel(); }}
      title={newLead ? 'New Sales Submittal' : 'Sales Submittal'}
      subtitle={newLead
        ? <>For a sale that didn&rsquo;t come through the LMT. Creates the lead in Sales Submittals and emails the back office.</>
        : <>Submitting moves <span className="font-medium text-stone-700">{lead.customerName || lead.companyName || 'this lead'}</span> to Sales Submittals and emails the back office.</>}
      footer={<>
        <button onClick={onCancel} disabled={busy}
          className="px-3 py-2 text-sm text-stone-600 hover:text-stone-900 font-medium disabled:opacity-50">Cancel</button>
        <button onClick={submit} disabled={busy}
          className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold rounded-md flex items-center gap-2 disabled:opacity-60">
          <Send size={14}/> {busy ? 'Sending…' : 'Submit to Back Office'}
        </button>
      </>}>
      {newLead ? (
        <div>
          <div className="text-[10px] uppercase tracking-widest font-semibold text-stone-500 mb-2 pb-1 border-b border-stone-100">Customer</div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-3">
            {[['customerName', 'Contact Name', 'text'], ['companyName', 'Company', 'text'],
              ['phone', 'Phone', 'tel'], ['contactEmail', 'Email', 'email']].map(([k, label, type]) => (
              <Field key={k} label={label} error={errors[k]}>
                <input type={type} value={customer[k]} onChange={e => setCust(k, e.target.value)}
                  className={`w-full px-3 py-2 border rounded-md text-sm focus:outline-none focus:border-brand-500 ${errors[k] ? 'border-rose-400' : 'border-stone-200'}`}/>
              </Field>
            ))}
            <Field label="Sales Rep" required error={errors.assignedTo}>
              <select value={customer.assignedTo} onChange={e => setCust('assignedTo', e.target.value)}
                disabled={currentUser?.role !== 'admin'}
                className={`w-full px-3 py-2 border rounded-md text-sm focus:outline-none focus:border-brand-500 bg-white disabled:bg-stone-50 ${errors.assignedTo ? 'border-rose-400' : 'border-stone-200'}`}>
                <option value="">Choose a rep…</option>
                {(config.users || []).filter(u => !u.isSystem).map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
              </select>
            </Field>
          </div>
        </div>
      ) : (
        <div className="bg-stone-50 border border-stone-200 rounded-md px-4 py-3 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-sm">
          <div><span className="text-stone-500">Contact:</span> <span className="font-medium text-stone-900">{lead.customerName || '—'}</span></div>
          <div><span className="text-stone-500">Company:</span> <span className="text-stone-900">{lead.companyName || '—'}</span></div>
          <div><span className="text-stone-500">Phone:</span> <span className="font-mono text-stone-900">{lead.phone || '—'}</span></div>
          <div className="truncate"><span className="text-stone-500">Email:</span> <span className="text-stone-900">{lead.contactEmail || '—'}</span></div>
        </div>
      )}

      {SALES_REQUEST_SECTIONS.map(section => {
        const fields = SALES_REQUEST_FIELDS.filter(f => f.section === section && isFieldShown(f, formState));
        return (
          <div key={section}>
            <div className="text-[10px] uppercase tracking-widest font-semibold text-stone-500 mb-2 pb-1 border-b border-stone-100">{section}</div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-3">
              {section === 'Unit' && (
                <Field label="Store" required error={errors.branch}>
                  <select value={branch} onChange={e => { setBranch(e.target.value); if (errors.branch) setErrors(er => ({ ...er, branch: undefined })); }}
                    className={`w-full px-3 py-2 border rounded-md text-sm focus:outline-none focus:border-brand-500 bg-white ${errors.branch ? 'border-rose-400' : 'border-stone-200'}`}>
                    <option value="">Choose a store…</option>
                    {(config.branches || []).map(b => <option key={b} value={b}>{b}</option>)}
                  </select>
                </Field>
              )}
              {fields.map(f => (
                <div key={f.key} className={f.type === 'textarea' ? 'md:col-span-2' : ''}>
                  <Field label={f.label} required={f.required} error={errors[f.key]}>
                    <PipelineFieldInput field={f} value={formState[f.key]} onChange={v => set(f.key, v)} error={errors[f.key]} idPrefix="sr"/>
                  </Field>
                </div>
              ))}
            </div>
          </div>
        );
      })}
      <AttachmentStager files={files} onChange={setFiles} label="Paperwork"
        hint="Signed sales agreement, credit application, quote — anything the back office needs."/>
    </ModalShell>
  );
}

// Asked when a single lead is set to Lost.
// Asked when a lead moves into the Prospect group (Prospect, Dead, Unqualified,
// Lost): keywords so the prospect list stays searchable, and for Lost, why.
function LostDealModal({ lead, status = LOST_STATUS, onSubmit, onCancel }) {
  const isLost = status === LOST_STATUS;
  const [form, setForm] = useState({ lostReason: '', competitor: lead.deal?.competitor || '', prospectKeywords: lead.prospectKeywords || '' });
  const [errors, setErrors] = useState({});
  const submit = () => {
    const errs = {};
    if (isLost) for (const f of LOST_FIELDS) if (f.required && !String(form[f.key] || '').trim()) errs[f.key] = 'Required';
    if (Object.keys(errs).length) { setErrors(errs); return; }
    onSubmit({ lostReason: (form.lostReason || '').trim(), competitor: (form.competitor || '').trim(), prospectKeywords: (form.prospectKeywords || '').trim() });
  };
  return (
    <ModalShell label={isLost ? 'Lost deal' : 'Prospect'} icon={isLost ? X : Tag}
      accent={isLost ? { soft: 'bg-rose-50', text: 'text-rose-700' } : { soft: 'bg-sky-50', text: 'text-sky-700' }} wide={false} onCancel={onCancel}
      title={`Mark as ${status}`}
      subtitle={<><span className="font-medium text-stone-700">{lead.customerName || lead.companyName || 'This lead'}</span> moves to Prospect{status !== PROSPECT_STATUS ? ` (${status})` : ''}.</>}
      footer={<>
        <button onClick={onCancel} className="px-3 py-2 text-sm text-stone-600 hover:text-stone-900 font-medium">Cancel</button>
        <button onClick={submit} className="px-4 py-2 bg-stone-900 hover:bg-stone-800 text-white text-sm font-semibold rounded-md">Mark {status}</button>
      </>}>
      <Field label="Interested in (tags)">
        <TagInput value={form.prospectKeywords} onChange={v => setForm(x => ({ ...x, prospectKeywords: v }))}/>
      </Field>
      {isLost && LOST_FIELDS.map(f => (
        <Field key={f.key} label={f.label} required={f.required} error={errors[f.key]}>
          <PipelineFieldInput field={f} value={form[f.key]} error={errors[f.key]}
            onChange={v => { setForm(x => ({ ...x, [f.key]: v })); if (errors[f.key]) setErrors(e => ({ ...e, [f.key]: undefined })); }}/>
        </Field>
      ))}
    </ModalShell>
  );
}

/* ===================== PROSPECT KEYWORDS ===================== */
function ProspectKeywordsSection({ lead, onUpdate }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(lead.prospectKeywords || '');
  useEffect(() => { setDraft(lead.prospectKeywords || ''); setEditing(false); }, [lead.id, lead.prospectKeywords]);
  const typed = new Set(prospectKeywordList(lead).map(tagKey));
  const tags = prospectTags(lead);
  return (
    <Section title={
      <span className="flex items-center justify-between w-full">
        <span>Interested in</span>
        {!editing && (
          <button onClick={() => setEditing(true)} className="normal-case tracking-normal text-xs font-medium text-brand-700 hover:underline inline-flex items-center gap-1">
            <Edit3 size={11}/> {tags.length ? 'Edit tags' : 'Add tags'}
          </button>
        )}
      </span>
    }>
      {editing ? (
        <div className="space-y-2">
          <TagInput value={draft} onChange={setDraft} autoFocus/>
          <div className="flex gap-2">
            <button onClick={() => { onUpdate(lead.id, { prospectKeywords: draft.trim() }); setEditing(false); }}
              className="px-3 py-1.5 bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold rounded-md">Save</button>
            <button onClick={() => { setDraft(lead.prospectKeywords || ''); setEditing(false); }}
              className="px-3 py-1.5 text-stone-600 hover:text-stone-900 text-xs">Cancel</button>
          </div>
        </div>
      ) : tags.length ? (
        <div className="flex flex-wrap gap-1.5">
          {tags.map(k => (
            <span key={k} title={typed.has(tagKey(k)) ? undefined : 'From Machine to Purchase in the Deal section'}
              className={`text-xs px-2 py-0.5 rounded border ${typed.has(tagKey(k)) ? 'bg-sky-50 text-sky-700 border-sky-100' : 'bg-white text-sky-700 border-sky-200 border-dashed'}`}>{k}</span>
          ))}
        </div>
      ) : (
        <div className="text-xs text-stone-500">Tag what they&rsquo;re interested in (CTL, Mini Ex…) so they&rsquo;re easy to find on the Prospect tab.</div>
      )}
    </Section>
  );
}

// Comma-separated tags with one-tap suggestions, so everyone tags the same way.
function TagInput({ value, onChange, autoFocus = false }) {
  const have = new Set(String(value || '').split(/[,;\n]+/).map(tagKey).filter(Boolean));
  return (
    <div>
      <input value={value || ''} onChange={e => onChange(e.target.value)} autoFocus={autoFocus} aria-label="Tags"
        placeholder="e.g. CTL, Cat, needs trailer"
        className="w-full px-3 py-2 border border-stone-200 rounded-md text-sm focus:outline-none focus:border-brand-500"/>
      <div className="flex flex-wrap gap-1.5 mt-2">
        {TAG_SUGGESTIONS.map(t => {
          const on = have.has(tagKey(t));
          return (
            <button key={t} type="button" aria-pressed={on} onClick={() => onChange(toggleKeyword(value, t))}
              className={`text-xs px-2 py-1 rounded-full border ${on ? 'bg-sky-700 border-sky-700 text-white' : 'bg-white border-stone-200 text-stone-700 hover:border-sky-400'}`}>
              {on ? '✓ ' : '+ '}{t}
            </button>
          );
        })}
      </div>
      <div className="text-[11px] text-stone-500 mt-1">Tap a suggestion or type your own, separated by commas.</div>
    </div>
  );
}

/* ===================== PIPELINE: DEAL SECTION ===================== */
// What the customer wants, recorded while the lead is worked. One section on
// every lead — Indy's tracker uses the same columns whatever the status.
function DealSection({ lead, onUpdate }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(lead.deal || {});
  useEffect(() => { setDraft(lead.deal || {}); setEditing(false); }, [lead.id]);

  const deal = lead.deal || {};
  const shown = DEAL_FIELDS.map(f => [f, pipelineFieldDisplay(f, deal[f.key])]).filter(([, v]) => v);

  if (editing) {
    return (
      <Section title="Deal">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-3 pt-1">
          {DEAL_FIELDS.map(f => (
            <div key={f.key} className={f.type === 'multi' ? 'sm:col-span-2' : ''}>
              <Field label={f.label}>
                <PipelineFieldInput field={f} value={draft[f.key]} idPrefix="deal"
                  onChange={v => setDraft(d => ({ ...d, [f.key]: v }))}/>
              </Field>
            </div>
          ))}
        </div>
        <div className="flex gap-2 pt-2">
          <button onClick={() => { onUpdate(lead.id, { deal: { ...(lead.deal || {}), ...draft } }); setEditing(false); }}
            className="px-3 py-1.5 bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold rounded-md">Save Deal</button>
          <button onClick={() => { setDraft(lead.deal || {}); setEditing(false); }}
            className="px-3 py-1.5 text-stone-600 hover:text-stone-900 text-xs">Cancel</button>
        </div>
      </Section>
    );
  }

  return (
    <Section title={
      <span className="flex items-center justify-between w-full">
        <span>Deal</span>
        <button onClick={() => setEditing(true)} className="normal-case tracking-normal text-xs font-medium text-brand-700 hover:underline inline-flex items-center gap-1">
          <Edit3 size={11}/> {shown.length ? 'Edit' : 'Add deal details'}
        </button>
      </span>
    }>
      {shown.length === 0 && !deal.lostReason && (
        <div className="text-xs text-stone-400">What they want, the model, whether it&rsquo;s been quoted.</div>
      )}
      {shown.map(([f, v]) => <DetailRow key={f.key} icon={Tag} label={f.label} value={v}/>)}
      {deal.lostReason && (
        <div className="text-sm text-rose-800 bg-rose-50 p-3 rounded-md border border-rose-100 whitespace-pre-wrap leading-relaxed mt-1">
          <span className="font-semibold">Lost: </span>{deal.lostReason}
        </div>
      )}
    </Section>
  );
}

// The submittal on the lead: what the rep sent, and the back office's fields.
// Shown from Sales Request onwards so the record of the sale stays with the lead.
// Admins (the back office) edit their fields here and close the submittal out.
function SalesRequestSection({ lead, config, currentUser, onUpdate, onStatusChange, onUploadDoc }) {
  const sr = lead.salesRequest;
  const isAdmin = currentUser?.role === 'admin';
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState((sr && sr.backOffice) || {});
  useEffect(() => { setDraft((lead.salesRequest && lead.salesRequest.backOffice) || {}); setEditing(false); }, [lead.id]);
  if (!sr) return null;

  const submitter = (config.users || []).find(u => u.id === sr.submittedBy);
  const bo = sr.backOffice || {};
  const subStatus = submittalStatus(lead);

  const saveBackOffice = (extra = {}) => {
    const backOffice = pruneHiddenAnswers(BACK_OFFICE_FIELDS, { ...draft });
    onUpdate(lead.id, { salesRequest: { ...sr, backOffice }, _salesRequestEdit: true, ...extra });
    setEditing(false);
  };

  return (
    <Section title="Sales Submittal">
      <div className="flex items-center gap-2 mb-1">
        <SubmittalStatusChip status={subStatus}/>
        {subStatus === SUBMITTAL_COMPLETE && sr.completedAt && (
          <span className="text-[11px] text-stone-500">completed {fmtDateTime(sr.completedAt)}</span>
        )}
      </div>
      <DetailRow icon={Building} label="Store" value={lead.branch}/>
      {SALES_REQUEST_SECTIONS.map(section => {
        const rows = SALES_REQUEST_FIELDS
          .filter(f => f.section === section && f.type !== 'textarea')
          .map(f => [f, pipelineFieldDisplay(f, sr[f.key])])
          .filter(([, v]) => v);
        return rows.map(([f, v]) => <DetailRow key={f.key} icon={FileText} label={f.label} value={v}/>);
      })}
      {sr.notes && (
        <div className="text-sm text-stone-700 bg-stone-50 p-3 rounded-md border border-stone-100 whitespace-pre-wrap leading-relaxed mt-1">
          {sr.notes}
        </div>
      )}
      <div className="text-[11px] text-stone-500 pt-1">
        Submitted {fmtDateTime(sr.submittedAt)}{submitter ? ` by ${submitter.name}` : ''}
      </div>

      <PaperworkChecklist lead={lead} currentUser={currentUser} onUpdate={onUpdate} onUploadDoc={onUploadDoc}/>

      {/* ---- Back office ---- */}
      <div className="mt-3 pt-3 border-t border-stone-100">
        <div className="flex items-center justify-between mb-2">
          <div className="text-[10px] uppercase tracking-widest text-stone-500 font-semibold">Back Office</div>
          {isAdmin && !editing && (
            <button onClick={() => setEditing(true)} className="text-xs font-medium text-brand-700 hover:underline inline-flex items-center gap-1">
              <Edit3 size={11}/> Edit
            </button>
          )}
        </div>
        {editing ? (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-3">
              {BACK_OFFICE_FIELDS.filter(f => isFieldShown(f, draft)).map(f => (
                <div key={f.key} className={f.type === 'textarea' ? 'sm:col-span-2' : ''}>
                  <Field label={f.label}>
                    <PipelineFieldInput field={f} value={draft[f.key]} idPrefix="bo"
                      onChange={v => setDraft(d => ({ ...d, [f.key]: v }))}/>
                  </Field>
                </div>
              ))}
            </div>
            <div className="flex gap-2 pt-3">
              <button onClick={() => saveBackOffice()}
                className="px-3 py-1.5 bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold rounded-md">Save</button>
              <button onClick={() => { setDraft(bo); setEditing(false); }}
                className="px-3 py-1.5 text-stone-600 hover:text-stone-900 text-xs">Cancel</button>
            </div>
          </>
        ) : (
          <>
            {BACK_OFFICE_FIELDS.map(f => {
              const v = pipelineFieldDisplay(f, bo[f.key]);
              if (!v) return null;
              return f.type === 'textarea'
                ? <div key={f.key} className="text-sm text-stone-700 bg-stone-50 p-3 rounded-md border border-stone-100 whitespace-pre-wrap mt-1"><span className="font-semibold">{f.label}: </span>{v}</div>
                : <DetailRow key={f.key} icon={FileText} label={f.label} value={v}/>;
            })}
            {!BACK_OFFICE_FIELDS.some(f => pipelineFieldDisplay(f, bo[f.key])) && (
              <div className="text-xs text-stone-400">{isAdmin ? 'Nothing recorded yet.' : 'The back office hasn’t recorded anything yet.'}</div>
            )}
          </>
        )}
        {/* The submittal is the back office's own process: completing it
            doesn't change the lead, which is already a done deal. */}
        {isAdmin && subStatus === SUBMITTAL_OPEN && !editing && (
          <button
            onClick={() => {
              if (!window.confirm('Mark this submittal complete? It leaves the open Sales Submittals queue.')) return;
              const today = new Date().toISOString().slice(0, 10);
              const backOffice = { ...bo, completionDate: bo.completionDate || today };
              onUpdate(lead.id, { salesRequest: { ...sr, backOffice, status: SUBMITTAL_COMPLETE, completedAt: new Date().toISOString() }, _salesRequestEdit: true });
            }}
            className="mt-3 w-full px-3 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-md inline-flex items-center justify-center gap-1.5">
            <CheckCircle2 size={13}/> Mark Submittal Complete
          </button>
        )}
        {isAdmin && subStatus === SUBMITTAL_COMPLETE && !editing && (
          <button
            onClick={() => onUpdate(lead.id, { salesRequest: { ...sr, status: SUBMITTAL_OPEN, completedAt: null }, _salesRequestEdit: true })}
            className="mt-3 text-xs font-medium text-stone-600 hover:text-stone-900 inline-flex items-center gap-1">
            <RotateCcw size={11}/> Reopen submittal
          </button>
        )}
      </div>
    </Section>
  );
}

function SubmittalStatusChip({ status }) {
  if (!status) return null;
  const cls = status === SUBMITTAL_COMPLETE ? 'bg-emerald-50 text-emerald-700' : 'bg-orange-50 text-orange-700';
  return <span className={`text-xs font-medium px-2 py-0.5 rounded ${cls}`}>{status === SUBMITTAL_COMPLETE ? 'Complete' : 'Open'}</span>;
}

/* ===================== TO DO ===================== */
// Everything that needs someone's attention, worked out by src/lib/todo.js.
// Reps see their own leads; admins can switch rep and see the back office.
const TODO_ICONS = {
  process: Inbox, followup: Calendar, cadence: Phone, paperwork: FileText, postsale: Mail,
  submittal: ClipboardList, tradein: RefreshCw, request: Send
};
const TEMP_GROUP_TONE = { Hot: 'text-rose-700', Warm: 'text-amber-700', Cold: 'text-sky-700', Prospect: 'text-sky-800', Other: 'text-stone-600' };
function addDaysYmd(base, n) {
  const d = new Date(base + 'T12:00:00'); d.setDate(d.getDate() + n);
  return todayLocalYmd(d);
}
function TodoView({ leads, records, config, currentUser, onOpen, onUpdateLead }) {
  const isAdmin = currentUser.role === 'admin';
  const [who, setWho] = useState(currentUser.id);
  const [showBackOffice, setShowBackOffice] = useState(isAdmin);
  // "Sort by Hot → Warm → Cold → Prospect" (Derek). Remembered per browser.
  const [groupBy, setGroupBy] = useState(() => { try { return localStorage.getItem('lmt.followUpsGroup') || 'type'; } catch { return 'type'; } });
  const pickGroup = (g) => { setGroupBy(g); try { localStorage.setItem('lmt.followUpsGroup', g); } catch { /* storage blocked */ } };
  const today = todayLocalYmd();
  const users = config.users || [];
  const userMap = useMemo(() => Object.fromEntries(users.map(u => [u.id, u])), [users]);
  const reps = useMemo(() => sortUsersByName(users.filter(u => !u.isSystem)), [users]);
  const items = useMemo(() => buildTodos({
    leads, records, repId: isAdmin ? who : currentUser.id, backOffice: isAdmin && showBackOffice, today, now: Date.now(), config
  }), [leads, records, who, showBackOffice, isAdmin, currentUser.id, today, config]);
  const leadById = useMemo(() => Object.fromEntries(leads.map(l => [l.id, l])), [leads]);
  const showOwner = isAdmin && who !== currentUser.id;

  const setFollowUp = (lead, date) => onUpdateLead(lead.id, { followUp: { ...(lead.followUp || {}), date, setBy: currentUser.id, setAt: new Date().toISOString() } });
  const clearFollowUp = (lead) => onUpdateLead(lead.id, { followUp: null, followUpDoneAt: new Date().toISOString() });

  const markDone = (lead) => onUpdateLead(lead.id, { followUpDoneAt: new Date().toISOString() });
  const sections = groupBy === 'temp'
    ? TEMP_GROUPS.map(g => ({ id: `temp-${g.id}`, label: g.label, tone: TEMP_GROUP_TONE[g.id],
        items: items.filter(i => (i.temp || 'Other') === g.id)
          .sort((a, b) => TODO_SECTIONS.findIndex(x => x.id === a.section) - TODO_SECTIONS.findIndex(x => x.id === b.section) || String(a.sortKey).localeCompare(String(b.sortKey))) }))
        .filter(g => g.items.length)
    : TODO_SECTIONS.map(s => ({ ...s, items: items.filter(i => i.section === s.id) })).filter(s => s.items.length);
  const btn = 'text-xs px-2.5 py-1.5 rounded border border-stone-200 bg-white hover:border-stone-400 text-stone-700 font-medium whitespace-nowrap';

  return (
    <div className="max-w-5xl">
      <div className="flex items-center gap-2 flex-wrap mb-3" role="group" aria-label="Group follow ups">
        <span className="text-xs text-stone-600">Sort by</span>
        {[['type', 'Type'], ['temp', 'Hot → Warm → Cold → Prospect']].map(([id, label]) => (
          <button key={id} type="button" onClick={() => pickGroup(id)} aria-pressed={groupBy === id}
            className={`px-3 py-1.5 rounded-full text-xs font-semibold border ${groupBy === id ? 'bg-stone-900 text-white border-stone-900' : 'bg-white text-stone-600 border-stone-200 hover:bg-stone-50'}`}>{label}</button>
        ))}
      </div>
      {isAdmin && (
        <div className="flex items-center gap-3 flex-wrap mb-4">
          <label className="text-xs text-stone-600 flex items-center gap-2">
            Showing
            <select value={who} onChange={e => setWho(e.target.value)} aria-label="Whose to-dos"
              className="text-sm px-2.5 py-1.5 border border-stone-200 rounded bg-white">
              <option value={currentUser.id}>My leads</option>
              <option value="*">Every rep</option>
              {reps.filter(u => u.id !== currentUser.id).map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </label>
          <label className="text-xs text-stone-600 flex items-center gap-2 cursor-pointer select-none">
            <input type="checkbox" className="accent-brand-500" checked={showBackOffice} onChange={e => setShowBackOffice(e.target.checked)}/>
            Back office
          </label>
        </div>
      )}

      {sections.length === 0 ? (
        <EmptyState icon={CheckCircle2} title="All caught up" subtitle="Nothing needs doing right now. New leads to process, scheduled check-ins (Hot weekly, Warm monthly, Cold every 3 months, Prospect every 6 months) and dates you set show up here."/>
      ) : (
        <div className="space-y-5">
          {sections.map(sec => {
            const Icon = TODO_ICONS[sec.id] || (groupBy === 'temp' ? Flame : CheckCircle2);
            return (
              <div key={sec.id}>
                <div className="flex items-center gap-2 mb-2">
                  <Icon size={14} className={sec.tone || 'text-stone-500'}/>
                  <div className={`text-[11px] uppercase tracking-widest font-semibold ${sec.tone || 'text-stone-600'}`}>{sec.label}</div>
                  <span className="text-[11px] font-mono text-stone-500">{sec.items.length}</span>
                  {sec.backOffice && <span className="text-[10px] uppercase tracking-wider font-semibold px-1.5 py-0.5 rounded bg-stone-100 text-stone-600">Back office</span>}
                </div>
                <div className="bg-white border border-stone-200 rounded-lg divide-y divide-stone-100">
                  {sec.items.map(item => {
                    const lead = item.leadId ? leadById[item.leadId] : null;
                    return (
                      <div key={item.id} className="px-4 py-3 flex flex-col md:flex-row md:items-center gap-2 md:gap-4">
                        <button type="button" onClick={() => onOpen(item)} className="min-w-0 flex-1 text-left group">
                          <div className="font-medium text-stone-900 group-hover:text-brand-700 truncate">{item.title}</div>
                          <div className="text-xs text-stone-500 truncate">{item.subtitle}</div>
                          {showOwner && item.assignedTo && userMap[item.assignedTo] && (
                            <div className="text-[11px] text-stone-400">{userMap[item.assignedTo].name}</div>
                          )}
                        </button>
                        {item.due && (
                          <span className={`text-xs font-medium px-2 py-0.5 rounded shrink-0 ${item.overdue ? 'bg-rose-50 text-rose-700' : 'bg-stone-100 text-stone-600'}`}>{item.due}</span>
                        )}
                        <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                          {item.section === 'followup' && lead && (<>
                            <button type="button" className={btn} onClick={() => clearFollowUp(lead)}><Check size={12} className="inline -mt-0.5"/> Done</button>
                            <button type="button" className={btn} onClick={() => setFollowUp(lead, addDaysYmd(today, 1))}>Tomorrow</button>
                            <button type="button" className={btn} onClick={() => setFollowUp(lead, addDaysYmd(today, 7))}>Next week</button>
                          </>)}
                          {item.section === 'cadence' && lead && (<>
                            <button type="button" className={btn} onClick={() => markDone(lead)} title="Followed up — the next one is scheduled from today"><Check size={12} className="inline -mt-0.5"/> Done</button>
                            <button type="button" className={btn} onClick={() => setFollowUp(lead, addDaysYmd(today, 1))}>Tomorrow</button>
                            <button type="button" className={btn} onClick={() => setFollowUp(lead, addDaysYmd(today, 7))}>Next week</button>
                          </>)}
                          {item.section === 'postsale' && lead && (
                            <button type="button" className={btn} onClick={() => onUpdateLead(lead.id, { postSaleFollowUpDoneAt: new Date().toISOString() })}>
                              <Check size={12} className="inline -mt-0.5"/> Checked in
                            </button>
                          )}
                          <button type="button" className={btn} onClick={() => onOpen(item)}>
                            {item.section === 'paperwork' ? 'Add paperwork' : item.section === 'submittal' ? 'Open submittal' : item.section === 'process' ? 'Process' : 'Open'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ===================== FOLLOW-UP DATE (lead page) ===================== */
// "Call back Tuesday": a date and a note. It shows in To Do on the day and in
// that morning's reminder email; Done clears it.
function FollowUpSection({ lead, currentUser, onUpdate }) {
  const f = lead.followUp || null;
  const today = todayLocalYmd();
  const [editing, setEditing] = useState(false);
  const [date, setDate] = useState(f?.date || addDaysYmd(today, 1));
  const [note, setNote] = useState(f?.note || '');
  useEffect(() => { setEditing(false); setDate(lead.followUp?.date || addDaysYmd(today, 1)); setNote(lead.followUp?.note || ''); }, [lead.id, lead.followUp?.date, lead.followUp?.note]);
  const save = () => {
    if (!date) return;
    onUpdate(lead.id, { followUp: { date, note: note.trim(), setBy: currentUser?.id || null, setAt: new Date().toISOString() } });
    setEditing(false);
  };
  const due = f && f.date && f.date <= today;
  return (
    <Section title={
      <span className="flex items-center justify-between w-full">
        <span>Follow-up</span>
        {!editing && (
          <button onClick={() => setEditing(true)} className="normal-case tracking-normal text-xs font-medium text-brand-700 hover:underline inline-flex items-center gap-1">
            <Calendar size={11}/> {f ? 'Change' : 'Set a follow-up'}
          </button>
        )}
      </span>
    }>
      {editing ? (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-1.5">
            {[['Tomorrow', 1], ['In 3 days', 3], ['Next week', 7], ['In 2 weeks', 14]].map(([lab, n]) => (
              <button key={lab} type="button" onClick={() => setDate(addDaysYmd(today, n))}
                className={`text-xs px-2 py-1 rounded border ${date === addDaysYmd(today, n) ? 'bg-stone-900 border-stone-900 text-white' : 'bg-white border-stone-200 text-stone-700 hover:border-stone-400'}`}>{lab}</button>
            ))}
          </div>
          <input type="date" value={date} min={today} onChange={e => setDate(e.target.value)} aria-label="Follow-up date"
            className="w-full px-3 py-2 border border-stone-200 rounded-md text-sm"/>
          <input value={note} onChange={e => setNote(e.target.value)} placeholder="What to follow up on (optional)" aria-label="Follow-up note"
            className="w-full px-3 py-2 border border-stone-200 rounded-md text-sm"/>
          <div className="flex gap-2">
            <button onClick={save} className="px-3 py-1.5 bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold rounded-md">Save</button>
            <button onClick={() => setEditing(false)} className="px-3 py-1.5 text-stone-600 hover:text-stone-900 text-xs">Cancel</button>
          </div>
        </div>
      ) : f && f.date ? (
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className={`text-sm font-semibold ${due ? 'text-rose-700' : 'text-stone-900'}`}>
              {new Date(f.date + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
              <span className="font-normal text-xs ml-1.5">{dueLabel(f.date, today)}</span>
            </div>
            {f.note && <div className="text-sm text-stone-700 mt-0.5">{f.note}</div>}
          </div>
          <button onClick={() => onUpdate(lead.id, { followUp: null, followUpDoneAt: new Date().toISOString() })}
            className="text-xs px-2.5 py-1.5 rounded border border-stone-200 hover:border-stone-400 text-stone-700 font-medium shrink-0">
            <Check size={12} className="inline -mt-0.5"/> Done
          </button>
        </div>
      ) : (
        <div className="text-xs text-stone-500">No follow-up date set. It shows in Follow Ups on the day you pick (the Hot / Warm / Cold schedule pauses until then).</div>
      )}
    </Section>
  );
}

/* ===================== SALES DEAL PAPERWORK ===================== */
// The submittal's document checklist (src/lib/todo.js SUBMITTAL_DOCS). Upload
// the file as that document, or tick it off when a paper copy is on file.
function PaperworkChecklist({ lead, currentUser, onUpdate, onUploadDoc }) {
  const docs = submittalDocStatus(lead);
  const sr = lead.salesRequest;
  const [busy, setBusy] = useState(null);
  const inputs = useRef({});
  if (!sr || !docs.length) return null;
  const missing = docs.filter(d => !d.received).length;
  const tick = (key, on) => onUpdate(lead.id, {
    salesRequest: { ...sr, docs: { ...(sr.docs || {}), [key]: on ? { receivedAt: new Date().toISOString(), by: currentUser?.id || null } : null } },
    _salesRequestEdit: true
  });
  return (
    <div className="mt-3 pt-3 border-t border-stone-100">
      <div className="flex items-center justify-between mb-2">
        <div className="text-[10px] uppercase tracking-widest text-stone-500 font-semibold">Paperwork</div>
        <span className={`text-xs font-medium px-2 py-0.5 rounded ${missing ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700'}`}>
          {missing ? `${missing} missing` : 'All on file'}
        </span>
      </div>
      <div className="divide-y divide-stone-100">
        {docs.map(d => (
          <div key={d.key} className="py-2 flex items-center gap-3">
            {d.received
              ? <CheckCircle2 size={16} className="text-emerald-600 shrink-0"/>
              : <AlertTriangle size={16} className="text-amber-600 shrink-0"/>}
            <div className="min-w-0 flex-1">
              <div className="text-sm text-stone-900">{d.label}</div>
              <div className="text-[11px] text-stone-500 truncate">
                {d.file ? `File: ${d.file.name}` : d.tick ? `Paper copy on file · ${fmtDateTime(d.tick.receivedAt)}` : 'Missing'}
              </div>
            </div>
            {!d.file && (
              <label className="text-[11px] text-stone-600 flex items-center gap-1 cursor-pointer select-none shrink-0">
                <input type="checkbox" className="accent-brand-500" checked={!!d.tick} onChange={e => tick(d.key, e.target.checked)}/>
                Paper copy
              </label>
            )}
            {!d.received && onUploadDoc && (
              <>
                <button type="button" disabled={busy === d.key} onClick={() => inputs.current[d.key] && inputs.current[d.key].click()}
                  className="text-xs px-2.5 py-1.5 rounded border border-stone-200 hover:border-stone-400 text-stone-700 font-medium inline-flex items-center gap-1 shrink-0">
                  <Upload size={11}/> {busy === d.key ? 'Uploading…' : 'Upload'}
                </button>
                <input ref={el => { inputs.current[d.key] = el; }} type="file" accept={ATTACHMENT_ACCEPT} className="hidden" aria-label={`Upload ${d.label}`}
                  onChange={async e => {
                    const files = [...(e.target.files || [])].filter(f => !checkAttachment(f));
                    e.target.value = '';
                    if (!files.length) return;
                    setBusy(d.key);
                    try { await onUploadDoc(files, d.key); } finally { setBusy(null); }
                  }}/>
              </>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

/* ===================== SALES SUBMITTALS QUEUE ===================== */
// The back office's queue. A submittal is its own process: it stays Open here
// until an admin completes it, whatever happens to the lead.
function SubmittalsView({ leads, config, currentUser, onOpen, onNew }) {
  const [show, setShow] = useState(SUBMITTAL_OPEN);
  const users = config.users || [];
  const userMap = useMemo(() => Object.fromEntries(users.map(u => [u.id, u])), [users]);
  const count = (s) => leads.filter(l => submittalStatus(l) === s).length;
  const rows = useMemo(() => leads
    .filter(l => show === 'all' || submittalStatus(l) === show)
    .sort((a, b) => (b.salesRequest.submittedAt || '').localeCompare(a.salesRequest.submittedAt || '')), [leads, show]);
  const paged = usePaged(rows, { resetKey: show });
  return (
    <div>
      <RecordListTabs value={show} onChange={setShow} onNew={onNew} newLabel="New Sales Submittal"
        tabs={[[SUBMITTAL_OPEN, 'Open', count(SUBMITTAL_OPEN)], [SUBMITTAL_COMPLETE, 'Complete', count(SUBMITTAL_COMPLETE)], ['all', 'All', leads.length]]}/>
      {rows.length === 0 ? (
        <EmptyState icon={ClipboardList} title={show === SUBMITTAL_OPEN ? 'No open submittals' : 'Nothing here'}
          subtitle="Marking a lead Completed opens its Sales Submittal, which lands here for the back office. Walk-in sales: New Sales Submittal."/>
      ) : (
        <div className="bg-white border border-stone-200 rounded-lg overflow-x-auto">
          <table className="w-full text-sm min-w-[860px]">
            <thead>
              <tr className="border-b border-stone-200 text-left text-[10px] uppercase tracking-widest text-stone-500">
                <th className="px-3 py-2.5 font-semibold">Submitted</th>
                <th className="px-3 py-2.5 font-semibold">Customer</th>
                <th className="px-3 py-2.5 font-semibold">Unit</th>
                <th className="px-3 py-2.5 font-semibold">Value</th>
                <th className="px-3 py-2.5 font-semibold">Payment</th>
                <th className="px-3 py-2.5 font-semibold">Store</th>
                <th className="px-3 py-2.5 font-semibold">Sales Person</th>
                <th className="px-3 py-2.5 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody>
              {paged.rows.map(l => {
                const sr = l.salesRequest;
                const rep = userMap[l.assignedTo] && !userMap[l.assignedTo].isSystem ? userMap[l.assignedTo] : userMap[sr.submittedBy];
                return (
                  <tr key={l.id} onClick={() => onOpen(l)} className="border-b border-stone-100 align-top cursor-pointer hover:bg-stone-50">
                    <td className="px-3 py-3 text-xs font-mono text-stone-700 whitespace-nowrap">{fmtYmd(sr.submittedAt)}</td>
                    <td className="px-3 py-3">
                      <div className="font-medium text-stone-900">{sr.customerName || l.customerName || l.companyName || 'No name'}</div>
                      {l.companyName && sr.customerName !== l.companyName && <div className="text-xs text-stone-500">{l.companyName}</div>}
                    </td>
                    <td className="px-3 py-3 text-stone-700">{sr.model || '—'}</td>
                    <td className="px-3 py-3 text-stone-900 font-medium">{sr.estimatedValue || '—'}</td>
                    <td className="px-3 py-3 text-xs text-stone-700">{sr.payment || '—'}</td>
                    <td className="px-3 py-3 text-xs text-stone-700">{l.branch || '—'}</td>
                    <td className="px-3 py-3 text-xs text-stone-700">{rep ? rep.name : '—'}</td>
                    <td className="px-3 py-3"><SubmittalStatusChip status={submittalStatus(l)}/></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {paged.controls}
    </div>
  );
}

/* ===================== TEMPERATURE ===================== */
// Hot / Warm / Cold, set by the rep. Replaced the computed heat score.
const TEMP_STYLES = {
  Hot:  { on: 'bg-rose-50 text-rose-700 border-rose-300',   dot: 'bg-rose-500'  },
  Warm: { on: 'bg-amber-50 text-amber-700 border-amber-300', dot: 'bg-amber-500' },
  Cold: { on: 'bg-sky-50 text-sky-700 border-sky-300',       dot: 'bg-sky-500'   }
};
function TemperatureBadge({ value }) {
  if (!value || !TEMP_STYLES[value]) return <span className="text-xs text-stone-400">—</span>;
  return (
    <span className={`text-xs font-medium px-2 py-0.5 rounded border inline-flex items-center gap-1 ${TEMP_STYLES[value].on}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${TEMP_STYLES[value].dot}`}/>{value}
    </span>
  );
}
// Compact version for table rows and cards.
function InlineTemperatureSelect({ value, onChange }) {
  const st = TEMP_STYLES[value];
  return (
    <select value={value || ''} onChange={e => onChange(e.target.value)} onClick={e => e.stopPropagation()} aria-label="Temperature"
      className={`text-xs font-medium pl-2 pr-6 py-1 rounded border focus:outline-none focus:ring-1 focus:ring-brand-500 ${st ? st.on : 'bg-white text-stone-500 border-stone-200'}`}>
      <option value="">—</option>
      {TEMPERATURES.map(t => <option key={t} value={t}>{t}</option>)}
    </select>
  );
}

// A row of three buttons; picking the selected one clears it.
function TemperaturePicker({ value, onChange, size = 'md', disabled = false }) {
  const pad = size === 'sm' ? 'px-2 py-0.5 text-[11px]' : 'px-3 py-1.5 text-xs';
  return (
    <div className="inline-flex gap-1" role="radiogroup" aria-label="Temperature">
      {TEMPERATURES.map(t => {
        const on = value === t;
        return (
          <button key={t} type="button" role="radio" aria-checked={on} disabled={disabled}
            onClick={(e) => { e.stopPropagation(); onChange(on ? '' : t); }}
            className={`${pad} rounded border font-medium inline-flex items-center gap-1 disabled:opacity-60 ${on ? TEMP_STYLES[t].on : 'bg-white text-stone-600 border-stone-200 hover:border-stone-400'}`}>
            <span className={`w-1.5 h-1.5 rounded-full ${TEMP_STYLES[t].dot}`}/>{t}
          </button>
        );
      })}
    </div>
  );
}

// Underline tabs above a view (New | Junk, Completed | Archived, Settings).
/* ===================== GLOBAL SEARCH ===================== */
// Top-bar search across leads and the three record types. `scope` is already
// limited to what the user can open. Ctrl/Cmd+K or "/" focuses it.
function GlobalSearch({ scope, users = [], stepLabelOf, onOpenLead, onOpenRecord, onActivate }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef(null);
  const boxRef = useRef(null);
  const userMap = useMemo(() => Object.fromEntries(users.map(u => [u.id, u])), [users]);

  const results = useMemo(() => searchAll(scope, q), [scope, q]);
  // One flat list for arrow-key navigation, in display order.
  const flat = useMemo(() => [
    ...results.leads.map(item => ({ kind: 'lead', item })),
    ...results.requests.map(item => ({ kind: 'requests', item })),
    ...results.tradeIns.map(item => ({ kind: 'tradeIns', item })),
    ...results.finance.map(item => ({ kind: 'finance', item })),
  ], [results]);
  useEffect(() => { setActive(0); }, [q]);

  useEffect(() => {
    const onKey = (e) => {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable;
      if ((e.key === 'k' && (e.ctrlKey || e.metaKey)) || (e.key === '/' && !typing)) {
        e.preventDefault();
        // An open lead panel covers the search box; searching means going
        // somewhere else, so close it first.
        if (onActivate) onActivate();
        if (window.matchMedia && !window.matchMedia('(min-width: 768px)').matches) setMobileOpen(true);
        setOpen(true);
        setTimeout(() => inputRef.current && inputRef.current.focus(), 0);
      }
    };
    const onClick = (e) => { if (boxRef.current && !boxRef.current.contains(e.target)) { setOpen(false); setMobileOpen(false); } };
    window.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClick);
    return () => { window.removeEventListener('keydown', onKey); document.removeEventListener('mousedown', onClick); };
  }, []);

  const choose = (r) => {
    if (!r) return;
    if (r.kind === 'lead') onOpenLead(r.item); else onOpenRecord(r.kind, r.item);
    setOpen(false); setMobileOpen(false); setQ('');
    inputRef.current && inputRef.current.blur();
  };
  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive(a => Math.min(a + 1, flat.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(a => Math.max(a - 1, 0)); }
    else if (e.key === 'Enter') { e.preventDefault(); choose(flat[active]); }
    else if (e.key === 'Escape') { setOpen(false); setMobileOpen(false); inputRef.current && inputRef.current.blur(); }
  };

  const hasQuery = q.trim().length > 0;
  const off = { lead: 0, requests: results.leads.length, tradeIns: results.leads.length + results.requests.length,
    finance: results.leads.length + results.requests.length + results.tradeIns.length };
  const row = (r, i, title, sub, tag) => {
    const k = off[r.kind] + i;
    return (
      <button key={r.item.id} type="button" role="option" aria-selected={k === active}
        onMouseEnter={() => setActive(k)} onMouseDown={e => e.preventDefault()} onClick={() => choose(r)}
        className={`w-full text-left px-3 py-2 flex items-start justify-between gap-3 ${k === active ? 'bg-brand-50' : 'hover:bg-stone-50'}`}>
        <span className="min-w-0">
          <span className="block text-sm font-medium text-stone-900 truncate">{title}</span>
          {sub && <span className="block text-xs text-stone-500 truncate">{sub}</span>}
        </span>
        {tag && <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded bg-stone-100 text-stone-600">{tag}</span>}
      </button>
    );
  };
  const Group = ({ label, children }) => (
    <div className="py-1">
      <div className="px-3 pt-1.5 pb-1 text-[10px] uppercase tracking-widest text-stone-400 font-semibold">{label}</div>
      {children}
    </div>
  );

  const panel = open && hasQuery && (
    <div role="listbox" className="absolute right-0 left-0 md:left-auto top-full mt-1 md:w-[26rem] max-h-[70vh] overflow-y-auto bg-white border border-stone-200 rounded-lg shadow-lg z-50">
      {flat.length === 0 && <div className="px-3 py-4 text-sm text-stone-500">No matches for &ldquo;{q.trim()}&rdquo;.</div>}
      {results.leads.length > 0 && (
        <Group label="Leads">
          {results.leads.map((l, i) => row({ kind: 'lead', item: l }, i,
            <>{l.customerName || 'No name'}{l.companyName ? <span className="font-normal text-stone-500"> · {l.companyName}</span> : null}</>,
            [l.phone, l.contactEmail, userMap[l.assignedTo] && !userMap[l.assignedTo].isSystem ? userMap[l.assignedTo].name : 'Unassigned'].filter(Boolean).join(' · '),
            `${stepLabelOf(l)}${l.status && stepLabelOf(l) !== l.status ? ` · ${l.status}` : ''}`))}
        </Group>
      )}
      {results.requests.length > 0 && (
        <Group label="Sales Requests">
          {results.requests.map((r, i) => row({ kind: 'requests', item: r }, i, (r.requestTypes || []).join(', ') || 'Request',
            [r.customerName, r.dateNeeded && `needed ${fmtYmd(r.dateNeeded)}`].filter(Boolean).join(' · '), r.status))}
        </Group>
      )}
      {results.tradeIns.length > 0 && (
        <Group label="Trade-Ins">
          {results.tradeIns.map((t, i) => row({ kind: 'tradeIns', item: t }, i, [t.year, t.make, t.model].filter(Boolean).join(' ') || 'Trade-in',
            [t.customerName, t.serial && `S/N ${t.serial}`].filter(Boolean).join(' · '), tradeInStatus(t)))}
        </Group>
      )}
      {results.finance.length > 0 && (
        <Group label="Finance">
          {results.finance.map((d, i) => row({ kind: 'finance', item: d }, i, d.customerName || d.assetToFinance || 'Finance deal',
            [d.assetToFinance, d.amount].filter(Boolean).join(' · '), d.admin?.dealStatus || 'Submitted'))}
        </Group>
      )}
    </div>
  );

  return (
    <div ref={boxRef} className={mobileOpen ? 'fixed inset-x-0 top-0 z-50 bg-white border-b border-stone-200 p-3 md:static md:p-0 md:border-0 md:bg-transparent' : 'relative'}>
      {!mobileOpen && (
        <button type="button" aria-label="Search" onClick={() => { setMobileOpen(true); setOpen(true); setTimeout(() => inputRef.current && inputRef.current.focus(), 0); }}
          className="md:hidden p-2 text-stone-700 hover:bg-stone-100 rounded">
          <Search size={20}/>
        </button>
      )}
      <div className={`${mobileOpen ? 'flex' : 'hidden md:flex'} relative items-center`}>
        <Search size={15} className="absolute left-3 text-stone-400 pointer-events-none"/>
        <input ref={inputRef} type="search" value={q} role="combobox" aria-expanded={!!panel} aria-label="Search leads, requests, trade-ins and finance"
          onChange={e => { setQ(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)} onKeyDown={onKeyDown}
          placeholder="Search customers, phone, serial…"
          className="w-full md:w-64 xl:w-80 pl-9 pr-12 py-2 border border-stone-200 rounded-md text-sm bg-white focus:outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500"/>
        {!q && <kbd className="hidden md:block absolute right-2 text-[10px] font-mono text-stone-400 border border-stone-200 rounded px-1 pointer-events-none">Ctrl K</kbd>}
        {mobileOpen && (
          <button type="button" onClick={() => { setMobileOpen(false); setOpen(false); setQ(''); }} className="md:hidden ml-2 text-sm text-stone-600 shrink-0">Cancel</button>
        )}
        {panel}
      </div>
    </div>
  );
}

/* ===================== SYSTEM HEALTH (self-repair loop) ===================== */
// Settings → System Health. What the hourly systemHealthCheck found, the
// incidents it is tracking and the GitHub issues it filed. See CLAUDE.md →
// "Self-repair loop".
const HEALTH_TONE = {
  ok:      { label: 'All checks pass',     cls: 'bg-emerald-50 border-emerald-200 text-emerald-800', Icon: CheckCircle2 },
  warning: { label: 'Needs attention',     cls: 'bg-amber-50 border-amber-200 text-amber-800',       Icon: AlertTriangle },
  error:   { label: 'Something is broken', cls: 'bg-rose-50 border-rose-200 text-rose-800',          Icon: AlertCircle }
};
const INCIDENT_WHERE = { client: 'App', server: 'Server', health: 'Health check' };

function HealthFix({ text }) {
  // FIX_FOR text is markdown-ish: prose plus ``` fenced commands.
  const parts = String(text || '').split(/```(?:\w+)?\n?/);
  return (
    <div className="mt-1.5 space-y-1.5">
      {parts.map((p, i) => p.trim() && (i % 2
        ? <pre key={i} className="text-[11px] bg-stone-900 text-stone-100 rounded p-2 overflow-x-auto whitespace-pre-wrap break-all">{p.trim()}</pre>
        : <div key={i} className="text-xs text-stone-600 whitespace-pre-wrap">{p.trim().replace(/`/g, '')}</div>))}
    </div>
  );
}

function SystemHealthView({ config, currentUserId, onOpenNotifications, showToast }) {
  const [health, setHealth] = useState(undefined);
  const [incidents, setIncidents] = useState([]);
  const [running, setRunning] = useState(false);
  const [showAll, setShowAll] = useState(false);
  useEffect(() => subscribeToHealth(setHealth), []);
  useEffect(() => subscribeToIncidents(setIncidents), []);

  const runNow = async () => {
    setRunning(true);
    try {
      const r = await runHealthCheckNowViaFunction();
      showToast(r.failing ? `Health check done — ${r.failing} problem${r.failing === 1 ? '' : 's'}` : 'Health check done — all clear', r.failing ? 'error' : 'success');
    } catch (e) {
      showToast(`Couldn't run the health check: ${e && e.message ? e.message : 'unknown error'}`, 'error');
    } finally { setRunning(false); }
  };
  const mute = async (inc, muted) => {
    try { await setIncidentMuted(inc.id, muted, currentUserId); }
    catch { showToast('Could not update that incident', 'error'); }
  };

  const recipients = (config.notifications?.systemAlertEmails || []).filter(e => String(e).includes('@'));
  const checks = (health && health.checks) || [];
  const failing = checks.filter(c => !c.ok);
  const groups = [...new Set(checks.map(c => c.group))];
  const tone = HEALTH_TONE[(health && health.status) || 'ok'];
  const visibleIncidents = incidents.filter(i => showAll || i.status === 'open');

  return (
    <div className="max-w-4xl space-y-4">
      <div className="bg-white border border-stone-200 rounded-lg p-5">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <div className="text-sm font-semibold text-stone-900">System Health</div>
            <div className="text-xs text-stone-500 mt-0.5 max-w-xl">
              Every hour the LMT checks its own functions, email setup and settings, and collects errors from the app and server.
              Code errors are sent to the repair agent as GitHub issues (at most 3 a day); setup problems are filed for a person to fix.
            </div>
          </div>
          <button type="button" onClick={runNow} disabled={running}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md bg-brand-600 text-white text-sm font-semibold hover:bg-brand-700 disabled:opacity-60">
            <RefreshCw size={14} className={running ? 'animate-spin' : ''}/> {running ? 'Checking…' : 'Run health check now'}
          </button>
        </div>
        {health === undefined ? (
          <div className="text-sm text-stone-500 mt-4">Loading…</div>
        ) : !health ? (
          <div className="mt-4 text-sm text-stone-600 bg-stone-50 border border-stone-200 rounded-md p-3">
            No health check has run yet. It runs every hour once the functions are deployed — or press <span className="font-semibold">Run health check now</span>.
          </div>
        ) : (
          <div className={`mt-4 border rounded-md px-3 py-2.5 flex items-center gap-2 text-sm ${tone.cls}`}>
            <tone.Icon size={16}/>
            <span className="font-semibold">{tone.label}</span>
            <span className="opacity-80">· {failing.length ? `${failing.length} failing` : `${checks.length} checks`} · last checked {fmtDateTime(health.checkedAt)}{String(health.trigger || '').startsWith('manual') ? ' (run by hand)' : ''}</span>
          </div>
        )}
        {!recipients.length && (
          <div className="mt-3 text-xs text-amber-700">
            No one gets health alert emails yet. <button type="button" onClick={onOpenNotifications} className="underline font-semibold">Add recipients in Notifications</button>.
          </div>
        )}
      </div>

      {health && groups.map(g => (
        <div key={g} className="bg-white border border-stone-200 rounded-lg">
          <div className="px-5 py-2.5 border-b border-stone-100 text-xs uppercase tracking-widest font-semibold text-stone-500">{g}</div>
          <ul className="divide-y divide-stone-100">
            {checks.filter(c => c.group === g).map(c => (
              <li key={c.id} className="px-5 py-2.5 flex items-start gap-2.5">
                {c.ok
                  ? <CheckCircle2 size={16} className="text-emerald-600 mt-0.5 shrink-0" aria-label="Passing"/>
                  : c.severity === 'error'
                    ? <AlertCircle size={16} className="text-rose-600 mt-0.5 shrink-0" aria-label="Failing"/>
                    : <AlertTriangle size={16} className="text-amber-600 mt-0.5 shrink-0" aria-label="Warning"/>}
                <div className="min-w-0 flex-1">
                  <div className={`text-sm ${c.ok ? 'text-stone-700' : 'text-stone-900 font-medium'}`}>{c.label}</div>
                  {(c.detail && (!c.ok || c.skipped)) && <div className="text-xs text-stone-500 mt-0.5">{c.detail}</div>}
                  {!c.ok && c.fix && <HealthFix text={c.fix}/>}
                </div>
              </li>
            ))}
          </ul>
        </div>
      ))}

      <div className="bg-white border border-stone-200 rounded-lg">
        <div className="px-5 py-2.5 border-b border-stone-100 flex items-center justify-between gap-3">
          <div className="text-xs uppercase tracking-widest font-semibold text-stone-500">Errors &amp; incidents</div>
          <label className="flex items-center gap-1.5 text-xs text-stone-600 cursor-pointer select-none">
            <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} className="accent-brand-500"/> Show resolved and muted
          </label>
        </div>
        {visibleIncidents.length === 0 ? (
          <div className="px-5 py-6 text-sm text-stone-500">{incidents.length ? 'Nothing open.' : 'No errors recorded.'}</div>
        ) : (
          <ul className="divide-y divide-stone-100">
            {visibleIncidents.map(inc => (
              <li key={inc.id} className="px-5 py-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs text-stone-500">
                      <span className="font-semibold text-stone-700">{INCIDENT_WHERE[inc.source] || inc.source}</span>
                      {inc.tag ? ` · ${inc.tag}` : ''} · {inc.count || 1}× · last {fmtDateTime(inc.lastSeen)}
                      {inc.status !== 'open' && <span className="ml-1.5 px-1.5 py-0.5 rounded bg-stone-100 text-stone-600 font-semibold">{inc.status === 'muted' ? 'Muted' : 'Resolved'}</span>}
                    </div>
                    <div className="text-sm text-stone-900 mt-0.5 break-words">{String(inc.message || inc.title || '').slice(0, 240)}</div>
                    <div className="text-xs mt-1">
                      {inc.issueUrl
                        ? <a href={inc.issueUrl} target="_blank" rel="noreferrer" className="text-brand-700 hover:underline font-semibold">
                            Issue #{inc.issueNumber}{inc.sentToAgent ? ' · sent to the repair agent' : inc.kind === 'config' ? ' · for a person to fix' : ''}
                          </a>
                        : <span className="text-stone-500">{inc.kind === 'config' ? 'Issue filed on the next hourly run' : (inc.count || 1) < 2 ? 'Waiting to see if it happens again' : 'Issue filed on the next hourly run'}</span>}
                    </div>
                  </div>
                  {inc.status !== 'resolved' && (
                    <button type="button" onClick={() => mute(inc, inc.status !== 'muted')}
                      className="text-xs text-stone-600 hover:text-stone-900 border border-stone-200 rounded px-2 py-1 shrink-0">
                      {inc.status === 'muted' ? 'Unmute' : 'Mute'}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function SubTabs({ value, onChange, tabs }) {
  return (
    <div className="flex gap-1 border-b border-stone-200 mb-4 overflow-x-auto" role="tablist">
      {tabs.map(([k, label, n]) => (
        <button key={k} role="tab" aria-selected={value === k} onClick={() => onChange(k)}
          className={`px-3 py-2 text-sm font-semibold whitespace-nowrap border-b-2 -mb-px transition-colors ${
            value === k ? 'border-brand-600 text-stone-900' : 'border-transparent text-stone-500 hover:text-stone-800'
          }`}>
          {label}{n !== undefined && <span className="ml-1.5 font-mono text-xs text-stone-400">{n}</span>}
        </button>
      ))}
    </div>
  );
}

/* ===================== ATTACHMENTS ===================== */
// AttachmentStager: pick files inside a form before it's submitted (they
// upload once the record exists). AttachmentList: the files already on a lead
// or record — open, add more, remove. Limits: checkAttachment in pipeline.js.

function AttachmentStager({ files, onChange, label = 'Attachments', hint }) {
  const [errors, setErrors] = useState([]);
  const [drag, setDrag] = useState(false);
  const inputRef = useRef(null);
  const add = (list) => {
    const incoming = Array.from(list || []);
    const bad = [];
    const good = [];
    for (const f of incoming) {
      const why = checkAttachment(f);
      if (why) bad.push(`${f.name}: ${why}`); else good.push(f);
    }
    const next = [...files, ...good].slice(0, ATTACHMENT_MAX_FILES);
    if (files.length + good.length > ATTACHMENT_MAX_FILES) bad.push(`Up to ${ATTACHMENT_MAX_FILES} files at a time`);
    setErrors(bad);
    onChange(next);
  };
  return (
    <Field label={label}>
      {hint && <div className="text-xs text-stone-500 mb-2 -mt-0.5">{hint}</div>}
      <div
        onDragOver={e => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={e => { e.preventDefault(); setDrag(false); add(e.dataTransfer.files); }}
        onClick={() => inputRef.current && inputRef.current.click()}
        role="button" tabIndex={0}
        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); inputRef.current && inputRef.current.click(); } }}
        className={`border-2 border-dashed rounded-md px-4 py-4 text-center cursor-pointer transition-colors ${
          drag ? 'border-brand-500 bg-brand-50' : 'border-stone-300 hover:border-stone-400 bg-white'
        }`}>
        <Upload size={18} className="mx-auto text-stone-400"/>
        <div className="text-sm font-medium text-stone-700 mt-1">Drop files here or <span className="text-brand-700 underline">browse</span></div>
        <div className="text-[11px] text-stone-400 mt-0.5">Photos, PDFs, Office documents · up to {ATTACHMENT_MAX_BYTES / 1024 / 1024} MB each</div>
        <input ref={inputRef} type="file" multiple accept={ATTACHMENT_ACCEPT} className="hidden"
          onChange={e => { add(e.target.files); e.target.value = ''; }}/>
      </div>
      {errors.map(er => <div key={er} className="text-xs text-rose-700 mt-1">{er}</div>)}
      {files.length > 0 && (
        <ul className="mt-2 space-y-1">
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`} className="flex items-center justify-between gap-2 text-sm bg-stone-50 border border-stone-200 rounded px-2.5 py-1.5">
              <span className="truncate flex items-center gap-1.5"><FileText size={13} className="text-stone-400 shrink-0"/>{f.name}</span>
              <span className="flex items-center gap-2 shrink-0">
                <span className="text-[11px] text-stone-400">{formatBytes(f.size)}</span>
                <button type="button" onClick={() => onChange(files.filter((_, j) => j !== i))}
                  className="text-stone-400 hover:text-rose-600" aria-label={`Remove ${f.name}`}><X size={13}/></button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </Field>
  );
}

// Files already saved. `onAdd(files)` uploads more; `onRemove(att)` deletes one
// (offered to its uploader and to admins).
function AttachmentList({ attachments = [], currentUser, onAdd, onRemove, emptyText = 'No files yet.', compact = false }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const inputRef = useRef(null);
  const isAdmin = currentUser?.role === 'admin';
  const open = async (att) => {
    // Open the tab synchronously (popup blockers), then point it at the file.
    const w = window.open('', '_blank');
    try {
      const url = await attachmentUrl(att.path);
      if (w) w.location = url; else window.location.href = url;
    } catch (e) {
      if (w) w.close();
      setErr('Could not open that file.');
    }
  };
  const pick = async (list) => {
    const files = Array.from(list || []);
    const bad = files.map(f => [f, checkAttachment(f)]).filter(([, why]) => why);
    const good = files.filter(f => !checkAttachment(f)).slice(0, ATTACHMENT_MAX_FILES);
    setErr(bad.map(([f, why]) => `${f.name}: ${why}`).join(' · '));
    if (!good.length || !onAdd) return;
    setBusy(true);
    try { await onAdd(good); } finally { setBusy(false); }
  };
  const sorted = [...attachments].sort((a, b) => (b.uploadedAt || '').localeCompare(a.uploadedAt || ''));
  return (
    <div>
      {sorted.length === 0 && <div className="text-xs text-stone-400">{emptyText}</div>}
      <ul className="space-y-1">
        {sorted.map(att => (
          <li key={att.id} className="flex items-center justify-between gap-2 text-sm">
            <button type="button" onClick={() => open(att)} className="truncate text-left text-brand-700 hover:underline flex items-center gap-1.5 min-w-0">
              <FileText size={13} className="text-stone-400 shrink-0"/><span className="truncate">{att.name}</span>
            </button>
            <span className="flex items-center gap-2 shrink-0">
              {att.category === 'submittal' && !compact && (
                <span className="text-[10px] uppercase tracking-wider font-semibold text-orange-700 bg-orange-50 px-1.5 py-0.5 rounded">
                  {(att.docType && (SUBMITTAL_DOCS.find(d => d.key === att.docType) || {}).label) || 'Submittal'}
                </span>
              )}
              <span className="text-[11px] text-stone-400">{formatBytes(att.size)}</span>
              {onRemove && (isAdmin || att.uploadedBy === currentUser?.id) && (
                <button type="button" aria-label={`Remove ${att.name}`} className="text-stone-400 hover:text-rose-600"
                  onClick={() => { if (window.confirm(`Remove ${att.name}?`)) onRemove(att); }}>
                  <X size={13}/>
                </button>
              )}
            </span>
          </li>
        ))}
      </ul>
      {onAdd && (
        <>
          <button type="button" disabled={busy} onClick={() => inputRef.current && inputRef.current.click()}
            className="mt-2 text-xs font-medium text-brand-700 hover:underline inline-flex items-center gap-1 disabled:opacity-50">
            <Upload size={11}/> {busy ? 'Uploading…' : 'Add files'}
          </button>
          <input ref={inputRef} type="file" multiple accept={ATTACHMENT_ACCEPT} className="hidden"
            onChange={e => { pick(e.target.files); e.target.value = ''; }}/>
        </>
      )}
      {err && <div className="text-xs text-rose-700 mt-1">{err}</div>}
    </div>
  );
}

/* ===================== INDY RECORDS: shared pieces ===================== */
// Requests, trade-in evaluations and finance deals share one pattern: a form
// the rep submits (a modal), a list the back office / manager / finance team
// works (rows expand to show everything plus the fields only they edit), and a
// short section on the lead. The field lists live in src/lib/pipeline.js.

const todayYmd = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const fmtYmd = (v) => (v ? fmtDate(`${String(v).slice(0, 10)}T12:00:00`) : '—');

// Renders a field list in a two-column grid. `shown` decides visibility (the
// submittal-style showIf by default); ratings and long fields span both columns.
function FieldGrid({ fields, values, onChange, errors = {}, idPrefix, shown = (f, v) => isFieldShown(f, v), users = [] }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-3">
      {fields.filter(f => shown(f, values)).map(f => (
        <div key={f.key} className={['textarea', 'multi', 'radio'].includes(f.type) ? 'md:col-span-2' : ''}>
          <Field label={f.label} required={f.required} error={errors[f.key]}>
            <RecordFieldInput field={f} value={values[f.key]} error={errors[f.key]} idPrefix={idPrefix} users={users}
              onChange={v => onChange(f.key, v)}/>
          </Field>
        </div>
      ))}
    </div>
  );
}

// PipelineFieldInput plus the extra types the Smartsheet forms use: radio
// (one of a short list, shown as buttons), rating (1–5 or N/A) and user.
function RecordFieldInput({ field, value, onChange, error, idPrefix, users = [] }) {
  if (field.type === 'radio' || field.type === 'rating') {
    const rating = field.type === 'rating';
    return (
      <div className={`flex flex-wrap gap-1.5 ${error ? 'ring-1 ring-rose-300 rounded-md p-1' : ''}`} role="radiogroup">
        {field.options.map(o => {
          const on = String(value ?? '') === o;
          return (
            <button key={o} type="button" role="radio" aria-checked={on} onClick={() => onChange(on && !field.required ? '' : o)}
              className={`text-sm rounded-md border transition-colors ${rating ? 'w-11 py-1.5 font-semibold' : 'px-3 py-1.5'} ${
                on ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-stone-200 text-stone-700 hover:border-stone-400'
              }`}>
              {o}
            </button>
          );
        })}
      </div>
    );
  }
  if (field.type === 'user') {
    return (
      <select value={value || ''} onChange={e => onChange(e.target.value)}
        className={`w-full px-3 py-2 border rounded-md text-sm focus:outline-none focus:border-brand-500 bg-white ${error ? 'border-rose-400' : 'border-stone-200'}`}>
        <option value="">Choose…</option>
        {users.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
      </select>
    );
  }
  return <PipelineFieldInput field={field} value={value} onChange={onChange} error={error} idPrefix={idPrefix}/>;
}

// Read-only rows for a field list, skipping blanks.
function FieldRows({ fields, values, users = [] }) {
  const rows = fields.map(f => {
    let v = values ? values[f.key] : undefined;
    if (f.type === 'user') v = users.find(u => u.id === v)?.name;
    const shownV = f.type === 'date' ? (v ? fmtYmd(v) : null) : pipelineFieldDisplay(f, v);
    return shownV ? [f, shownV] : null;
  }).filter(Boolean);
  if (!rows.length) return <div className="text-xs text-stone-400">Nothing recorded.</div>;
  return (
    <dl className="grid grid-cols-1 sm:grid-cols-[minmax(0,11rem)_1fr] gap-x-4 gap-y-1 text-sm">
      {rows.map(([f, v]) => (
        <Fragment key={f.key}>
          <dt className="text-stone-500">{f.label}</dt>
          <dd className="text-stone-900 whitespace-pre-wrap break-words">{v}</dd>
        </Fragment>
      ))}
    </dl>
  );
}

// The part of an expanded row only the handling team edits (admins).
function AdminFieldsEditor({ title, fields, values, onSave, canEdit, idPrefix }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(values || {});
  useEffect(() => { if (!editing) setDraft(values || {}); }, [values, editing]);
  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <div className="text-[10px] uppercase tracking-widest text-stone-500 font-semibold">{title}</div>
        {canEdit && !editing && (
          <button onClick={() => setEditing(true)} className="text-xs font-medium text-brand-700 hover:underline inline-flex items-center gap-1">
            <Edit3 size={11}/> Edit
          </button>
        )}
      </div>
      {editing ? (
        <>
          <FieldGrid fields={fields} values={draft} idPrefix={idPrefix}
            onChange={(k, v) => setDraft(d => ({ ...d, [k]: v }))}/>
          <div className="flex gap-2 pt-3">
            <button onClick={async () => { const ok = await onSave(pruneHiddenAnswers(fields, draft)); if (ok !== false) setEditing(false); }}
              className="px-3 py-1.5 bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold rounded-md">Save</button>
            <button onClick={() => { setDraft(values || {}); setEditing(false); }}
              className="px-3 py-1.5 text-stone-600 hover:text-stone-900 text-xs">Cancel</button>
          </div>
        </>
      ) : (
        <FieldRows fields={fields} values={values || {}}/>
      )}
    </div>
  );
}

function RecordListTabs({ tabs, value, onChange, onNew, newLabel }) {
  return (
    <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
      <div className="inline-flex rounded-md border border-stone-200 bg-white p-0.5">
        {tabs.map(([k, label, n]) => (
          <button key={k} onClick={() => onChange(k)}
            className={`text-xs font-medium px-3 py-1.5 rounded ${value === k ? 'bg-stone-900 text-white' : 'text-stone-600 hover:text-stone-900'}`}>
            {label} <span className="font-mono opacity-70">{n}</span>
          </button>
        ))}
      </div>
      <button onClick={onNew}
        className="text-xs px-3 py-2 bg-brand-600 hover:bg-brand-700 text-white font-semibold rounded-md inline-flex items-center gap-1.5">
        <Plus size={13}/> {newLabel}
      </button>
    </div>
  );
}

function LeadSummaryBox({ lead }) {
  if (!lead) return null;
  return (
    <div className="bg-stone-50 border border-stone-200 rounded-md px-4 py-3 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-sm">
      <div><span className="text-stone-500">Customer:</span> <span className="font-medium text-stone-900">{lead.companyName || lead.customerName || '—'}</span></div>
      <div><span className="text-stone-500">Phone:</span> <span className="font-mono text-stone-900">{lead.phone || '—'}</span></div>
      {(lead.salesRequest?.model || lead.deal?.model) && (
        <div><span className="text-stone-500">Unit:</span> <span className="text-stone-900">{lead.salesRequest?.model || lead.deal?.model}</span></div>
      )}
      {lead.branch && <div><span className="text-stone-500">Branch:</span> <span className="text-stone-900">{lead.branch}</span></div>}
    </div>
  );
}

const leadName = (lead) => (lead ? (lead.companyName || lead.customerName || 'Lead') : null);

function RecordCustomerCell({ rec, lead, onOpenLead }) {
  if (lead) {
    return (
      <button onClick={e => { e.stopPropagation(); onOpenLead(lead); }} className="text-left font-medium text-stone-900 hover:text-brand-700 hover:underline"
        title="Open the lead">
        {rec.customerName || leadName(lead)}
      </button>
    );
  }
  return (
    <>
      <span className="text-stone-900">{rec.customerName || '—'}</span>
      <div className="text-[10px] uppercase tracking-wider text-stone-400 mt-0.5">No lead</div>
    </>
  );
}

/* ===================== SALES REQUESTS (operations) ===================== */
// Indy's "Sales Request" form: delivery, demo, get-ready, parts, pick-up and
// service requests to the back office. The back office checks each involved
// department off (Rental / Service / Parts); the request completes when all
// have. Separate from the Sales Submittal (the deal paperwork).

const REQUEST_STATUS_STYLES = {
  'Open':        'bg-blue-50 text-blue-700',
  'In Progress': 'bg-amber-50 text-amber-700',
  'Completed':   'bg-emerald-50 text-emerald-700',
  'Cancelled':   'bg-stone-100 text-stone-600'
};

function RequestModal({ lead, config, currentUser, busy, onSubmit, onCancel }) {
  const users = (config.users || []).filter(u => !u.isSystem);
  const [form, setForm] = useState(() => ({
    requestDate: todayYmd(),
    salesPerson: lead && !isUnassigned(lead) ? lead.assignedTo : (currentUser?.id || ''),
    requestTypes: [],
    fromLocation: lead ? fromLocationForBranch(lead.branch) : '',
    toLocation: lead ? EXTERNAL_LOCATION : '',
    customerName: lead ? (lead.companyName || lead.customerName || '') : '',
    customerAddress: '',
    dateNeeded: '',
    equipmentRequest: lead ? (lead.salesRequest?.model || lead.deal?.model || '') : '',
    serviceRequest: '', partsRequest: '', comments: ''
  }));
  const [errors, setErrors] = useState({});
  const [files, setFiles] = useState([]);
  const set = (k, v) => {
    setForm(f => ({ ...f, [k]: v }));
    if (errors[k]) setErrors(e => ({ ...e, [k]: undefined }));
  };
  const submit = () => {
    const errs = validateRequest(form);
    if (Object.keys(errs).length) { setErrors(errs); return; }
    const pruned = pruneRequest(form);
    const clean = {};
    for (const f of REQUEST_FIELDS) clean[f.key] = Array.isArray(pruned[f.key]) ? pruned[f.key] : String(pruned[f.key] ?? '').trim();
    onSubmit(clean, files);
  };
  return (
    <ModalShell label="Sales request" icon={Send} accent={STAGE_ACCENTS[STAGE_SALES_REQUEST]} onCancel={() => { if (!busy) onCancel(); }}
      title="Sales Request"
      subtitle={lead
        ? <>For <span className="font-medium text-stone-700">{leadName(lead)}</span> — emailed to the back office.</>
        : 'Delivery, demo, get ready, parts, pick up or service — emailed to the back office.'}
      footer={<>
        <button onClick={onCancel} disabled={busy} className="px-3 py-2 text-sm text-stone-600 hover:text-stone-900 font-medium disabled:opacity-50">Cancel</button>
        <button onClick={submit} disabled={busy}
          className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold rounded-md flex items-center gap-2 disabled:opacity-60">
          <Send size={14}/> {busy ? 'Sending…' : 'Submit Request'}
        </button>
      </>}>
      <LeadSummaryBox lead={lead}/>
      <FieldGrid fields={REQUEST_FIELDS} values={form} errors={errors} onChange={set} idPrefix="rq" users={users}
        shown={(f, v) => isRequestFieldShown(f, v)}/>
      <AttachmentStager files={files} onChange={setFiles} label="File Upload"
        hint="Please include any documents related to this request."/>
    </ModalShell>
  );
}

function RequestStatusControl({ req, isAdmin, onUpdate }) {
  const options = requestStatusOptionsFor(req.status, isAdmin);
  const cls = REQUEST_STATUS_STYLES[req.status] || REQUEST_STATUS_STYLES.Open;
  if (options.length <= 1) {
    return <span className={`inline-block text-xs font-medium px-2 py-1 rounded ${cls}`}>{req.status}</span>;
  }
  return (
    <select value={req.status} onClick={e => e.stopPropagation()}
      onChange={e => {
        const next = e.target.value;
        if (next === 'Cancelled' && !window.confirm('Cancel this request?')) return;
        onUpdate(req.id, { status: next });
      }}
      className={`text-xs font-medium px-2 py-1 rounded border border-transparent hover:border-stone-300 cursor-pointer ${cls}`}>
      {options.map(s => <option key={s} value={s}>{s}</option>)}
    </select>
  );
}

// Rental / Service / Parts check-offs. Departments the request's types don't
// need are shown faded but can still be ticked (the sheet often has all three).
function DepartmentCheckoffs({ req, canEdit, onUpdate }) {
  const needed = departmentsFor(req.requestTypes);
  const done = req.done || {};
  return (
    <div className="flex flex-wrap gap-1.5" onClick={e => e.stopPropagation()}>
      {REQUEST_DEPARTMENTS.map(d => {
        const on = !!done[d.key];
        const need = needed.includes(d.key);
        return (
          <label key={d.key} title={need ? `${d.label} is needed for this request` : `${d.label} not needed for these request types`}
            className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-1 rounded border ${
              on ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : need ? 'bg-white border-stone-300 text-stone-700' : 'bg-white border-stone-200 text-stone-400'
            } ${canEdit ? 'cursor-pointer' : ''}`}>
            <input type="checkbox" checked={on} disabled={!canEdit} className="accent-emerald-600"
              onChange={() => onUpdate(req.id, { done: { ...done, [d.key]: !on } })}/>
            {d.label}
          </label>
        );
      })}
    </div>
  );
}

function RequestsView({ requests, leads, config, currentUser, onUpdate, onOpenLead, onNew, onAddFiles, onRemoveFile, focusId = null }) {
  const isAdmin = currentUser?.role === 'admin';
  const [show, setShow] = useState('open');
  const [openId, setOpenId] = useState(null);
  // Opened from the top-bar search: show every row and open that one.
  useEffect(() => {
    if (!focusId) return;
    setShow('all'); setOpenId(focusId);
    const t = setTimeout(() => document.getElementById(`rec-${focusId}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 50);
    return () => clearTimeout(t);
  }, [focusId]);
  const users = config.users || [];
  const userMap = useMemo(() => Object.fromEntries(users.map(u => [u.id, u])), [users]);
  const leadMap = useMemo(() => Object.fromEntries(leads.map(l => [l.id, l])), [leads]);
  const today = todayYmd();
  const isOpen = (r) => OPEN_REQUEST_STATUSES.includes(r.status);

  const rows = useMemo(() => {
    const list = requests.filter(r => show === 'all' || (show === 'open' ? isOpen(r) : !isOpen(r)));
    return [...list].sort((a, b) => show === 'open'
      ? (a.dateNeeded || '9999').localeCompare(b.dateNeeded || '9999')
      : (b.dateNeeded || '').localeCompare(a.dateNeeded || ''));
  }, [requests, show]);
  const paged = usePaged(rows, { resetKey: show, focusId });

  return (
    <div>
      <RecordListTabs value={show} onChange={setShow} onNew={onNew} newLabel="New Sales Request"
        tabs={[['open', 'Open', requests.filter(isOpen).length],
               ['closed', 'Completed / Cancelled', requests.filter(r => !isOpen(r)).length],
               ['all', 'All', requests.length]]}/>
      {rows.length === 0 ? (
        <EmptyState icon={Send} title={show === 'open' ? 'No open sales requests' : 'Nothing here'}
          subtitle="Deliveries, demos, get-readies, parts, pick-ups and service requests. Add one from a lead, or with New Sales Request."/>
      ) : (
        <div className="bg-white border border-stone-200 rounded-lg overflow-x-auto">
          <table className="w-full text-sm min-w-[900px]">
            <thead>
              <tr className="border-b border-stone-200 text-left text-[10px] uppercase tracking-widest text-stone-500">
                <th className="px-3 py-2.5 font-semibold">Needed By</th>
                <th className="px-3 py-2.5 font-semibold">Request</th>
                <th className="px-3 py-2.5 font-semibold">Customer</th>
                <th className="px-3 py-2.5 font-semibold">From → To</th>
                <th className="px-3 py-2.5 font-semibold">Sales Person</th>
                <th className="px-3 py-2.5 font-semibold">Departments</th>
                <th className="px-3 py-2.5 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody>
              {paged.rows.map(r => {
                const lead = r.leadId ? leadMap[r.leadId] : null;
                const overdue = isOpen(r) && r.dateNeeded && r.dateNeeded < today;
                const expanded = openId === r.id;
                return (
                  <Fragment key={r.id}>
                    <tr id={`rec-${r.id}`} onClick={() => setOpenId(expanded ? null : r.id)}
                      className={`border-b border-stone-100 align-top cursor-pointer hover:bg-stone-50 ${expanded ? 'bg-stone-50' : ''}`}>
                      <td className={`px-3 py-3 whitespace-nowrap font-mono text-xs ${overdue ? 'text-rose-700 font-semibold' : 'text-stone-700'}`}>
                        {fmtYmd(r.dateNeeded)}
                        {overdue && <div className="text-[10px] font-sans uppercase tracking-wider">Overdue</div>}
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex flex-wrap gap-1">
                          {(r.requestTypes || []).map(t => (
                            <span key={t} className="text-[11px] font-semibold px-1.5 py-0.5 rounded bg-orange-50 text-orange-700">{t}</span>
                          ))}
                        </div>
                        {r.equipmentRequest && <div className="text-xs text-stone-500 mt-1 line-clamp-2 max-w-xs whitespace-pre-line">{r.equipmentRequest}</div>}
                      </td>
                      <td className="px-3 py-3"><RecordCustomerCell rec={r} lead={lead} onOpenLead={onOpenLead}/></td>
                      <td className="px-3 py-3 text-xs text-stone-700">
                        <div className="whitespace-nowrap">{r.fromLocation || '—'}</div>
                        {r.toLocation && <div className="whitespace-nowrap text-stone-500">→ {r.toLocation}</div>}
                      </td>
                      <td className="px-3 py-3 text-xs text-stone-700 whitespace-nowrap">
                        {userMap[r.salesPerson]?.name || '—'}
                        <div className="text-[10px] text-stone-400">requested {fmtYmd(r.requestDate)}</div>
                      </td>
                      <td className="px-3 py-3"><DepartmentCheckoffs req={r} canEdit={isAdmin && r.status !== 'Cancelled'} onUpdate={onUpdate}/></td>
                      <td className="px-3 py-3" onClick={e => e.stopPropagation()}><RequestStatusControl req={r} isAdmin={isAdmin} onUpdate={onUpdate}/></td>
                    </tr>
                    {expanded && (
                      <tr className="border-b border-stone-200 bg-stone-50">
                        <td colSpan={7} className="px-5 py-4">
                          <RequestDetails r={r} isAdmin={isAdmin} users={users} currentUser={currentUser}
                            onUpdate={onUpdate} onAddFiles={onAddFiles} onRemoveFile={onRemoveFile}/>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {paged.controls}
    </div>
  );
}

const SUBHEAD = 'text-[10px] uppercase tracking-widest text-stone-500 font-semibold mb-2';

// One record's full details. Shared by the Back Office lists (two columns) and
// the lead panel (`stacked`, one column), so both always show the same thing.
function RequestDetails({ r, isAdmin, users, currentUser, onUpdate, onAddFiles, onRemoveFile, stacked = false, showCheckoffs = false }) {
  return (
    <div className={stacked ? 'space-y-4' : 'grid grid-cols-1 lg:grid-cols-2 gap-6'}>
      <FieldRows fields={REQUEST_FIELDS} values={r} users={users}/>
      <div className="space-y-5">
        {showCheckoffs && (
          <div>
            <div className={SUBHEAD}>Departments</div>
            <DepartmentCheckoffs req={r} canEdit={isAdmin && r.status !== 'Cancelled'} onUpdate={onUpdate}/>
          </div>
        )}
        <AdminFieldsEditor title="Back Office" canEdit={isAdmin} idPrefix={`rqbo-${r.id}`}
          fields={[{ key: 'serviceOrderNumber', label: 'Service Order Number', type: 'text' }]}
          values={{ serviceOrderNumber: r.serviceOrderNumber || '' }}
          onSave={(v) => onUpdate(r.id, { serviceOrderNumber: v.serviceOrderNumber || '' })}/>
        <div>
          <div className={SUBHEAD}>Files</div>
          <AttachmentList attachments={Array.isArray(r.attachments) ? r.attachments : []} currentUser={currentUser}
            onAdd={(files) => onAddFiles(r.id, files)} onRemove={(att) => onRemoveFile(r.id, att)}/>
        </div>
      </div>
    </div>
  );
}

function TradeInDetails({ t, isAdmin, userMap, currentUser, onUpdate, onAddFiles, onRemoveFile, stacked = false }) {
  return (
    <div className={stacked ? 'flex flex-col gap-5' : 'grid grid-cols-1 lg:grid-cols-2 gap-6'}>
      <div className={stacked ? 'order-2' : 'order-2 lg:order-1'}>
        <FieldRows fields={TRADE_IN_FIELDS} values={tradeInDisplayValues(t)}/>
      </div>
      <div className={`space-y-5 ${stacked ? 'order-1' : 'order-1 lg:order-2'}`}>
        <TradeInDecisionCard tradeIn={t} isAdmin={isAdmin} userMap={userMap}
          onDecide={(manager, note) => onUpdate(t.id, { manager: { ...manager, decidedBy: currentUser?.id || null } }, note)}/>
        <div>
          <div className={SUBHEAD}>Photos &amp; Files</div>
          <AttachmentList attachments={Array.isArray(t.attachments) ? t.attachments : []} currentUser={currentUser} emptyText="No photos yet."
            onAdd={(files) => onAddFiles(t.id, files)} onRemove={(att) => onRemoveFile(t.id, att)}/>
        </div>
      </div>
    </div>
  );
}

function FinanceDetails({ d, isAdmin, onUpdate, stacked = false }) {
  return (
    <div className={stacked ? 'space-y-5' : 'grid grid-cols-1 lg:grid-cols-2 gap-6'}>
      <div>
        <div className={SUBHEAD}>From the rep</div>
        <FieldRows fields={FINANCE_REP_FIELDS} values={d}/>
      </div>
      <AdminFieldsEditor title="Finance" canEdit={isAdmin} idPrefix={`fa-${d.id}`}
        fields={FINANCE_ADMIN_FIELDS} values={d.admin || {}}
        onSave={(v) => onUpdate(d.id, { admin: v }, 'Finance update')}/>
    </div>
  );
}



/* ===================== TRADE-IN EVALUATION ===================== */
// The rep inspects the customer's machine; a sales manager (admin) puts a value
// on it and approves or declines.

const TRADE_STATUS_STYLES = {
  'Awaiting Approval': 'bg-amber-50 text-amber-700',
  'Approved':          'bg-emerald-50 text-emerald-700',
  'Declined':          'bg-rose-50 text-rose-700'
};

function TradeInModal({ lead, busy, onSubmit, onCancel }) {
  const [form, setForm] = useState(() => {
    const init = {};
    for (const f of TRADE_IN_FIELDS) init[f.key] = f.type === 'multi' ? [] : '';
    return init;
  });
  const [errors, setErrors] = useState({});
  const [files, setFiles] = useState([]);
  const set = (k, v) => { setForm(f => ({ ...f, [k]: v })); if (errors[k]) setErrors(e => ({ ...e, [k]: undefined })); };
  const submit = () => {
    const errs = validateFields(TRADE_IN_FIELDS, form);
    if (Object.keys(errs).length) { setErrors(errs); return; }
    const pruned = pruneHiddenAnswers(TRADE_IN_FIELDS, form);
    pruned.customerName = lead ? leadName(lead) : customer.trim();
    onSubmit(pruned, files);
  };
  const [customer, setCustomer] = useState('');
  return (
    <ModalShell label="Trade-in evaluation" icon={RefreshCw} accent={{ soft: 'bg-violet-50', text: 'text-violet-700' }}
      onCancel={() => { if (!busy) onCancel(); }}
      title="Trade-In Evaluation"
      subtitle={lead ? <>Trade for <span className="font-medium text-stone-700">{leadName(lead)}</span> — sent to a sales manager for a value.</> : 'Sent to a sales manager for a value and approval.'}
      footer={<>
        <button onClick={onCancel} disabled={busy} className="px-3 py-2 text-sm text-stone-600 hover:text-stone-900 font-medium disabled:opacity-50">Cancel</button>
        <button onClick={submit} disabled={busy}
          className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold rounded-md flex items-center gap-2 disabled:opacity-60">
          <Send size={14}/> {busy ? 'Sending…' : 'Submit for Approval'}
        </button>
      </>}>
      <LeadSummaryBox lead={lead}/>
      {!lead && (
        <Field label="Customer">
          <input value={customer} onChange={e => setCustomer(e.target.value)} placeholder="Who is trading it in"
            className="w-full px-3 py-2 border border-stone-200 rounded-md text-sm focus:outline-none focus:border-brand-500"/>
        </Field>
      )}
      {TRADE_IN_SECTIONS.map(section => (
        <div key={section}>
          <div className="text-[10px] uppercase tracking-widest font-semibold text-stone-500 mb-2 pb-1 border-b border-stone-100">
            {section}{section === 'Condition' && <span className="normal-case tracking-normal font-normal text-stone-400"> — 1 poor · 5 excellent</span>}
          </div>
          <FieldGrid fields={TRADE_IN_FIELDS.filter(f => f.section === section)} values={form} errors={errors} onChange={set} idPrefix="ti"/>
        </div>
      ))}
      <AttachmentStager files={files} onChange={setFiles} label="Photos"
        hint="All four sides, the hour meter, the cab, tracks or tires, and any damage."/>
    </ModalShell>
  );
}

function TradeInsView({ tradeIns, leads, config, currentUser, onUpdate, onOpenLead, onNew, onAddFiles, onRemoveFile, focusId = null }) {
  const isAdmin = currentUser?.role === 'admin';
  const [show, setShow] = useState('Awaiting Approval');
  const [openId, setOpenId] = useState(null);
  // Opened from the top-bar search: show every row and open that one.
  useEffect(() => {
    if (!focusId) return;
    setShow('all'); setOpenId(focusId);
    const t = setTimeout(() => document.getElementById(`rec-${focusId}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 50);
    return () => clearTimeout(t);
  }, [focusId]);
  const users = config.users || [];
  const userMap = useMemo(() => Object.fromEntries(users.map(u => [u.id, u])), [users]);
  const leadMap = useMemo(() => Object.fromEntries(leads.map(l => [l.id, l])), [leads]);
  const rows = useMemo(() => tradeIns.filter(t => show === 'all' || tradeInStatus(t) === show), [tradeIns, show]);
  const paged = usePaged(rows, { resetKey: show, focusId });
  const count = (s) => tradeIns.filter(t => tradeInStatus(t) === s).length;
  return (
    <div>
      <RecordListTabs value={show} onChange={setShow} onNew={onNew} newLabel="New Trade-In"
        tabs={[['Awaiting Approval', 'Awaiting Approval', count('Awaiting Approval')], ['Approved', 'Approved', count('Approved')],
               ['Declined', 'Declined', count('Declined')], ['all', 'All', tradeIns.length]]}/>
      {rows.length === 0 ? (
        <EmptyState icon={RefreshCw} title="No trade-ins here" subtitle="Reps add a trade-in evaluation from the lead, or with New Trade-In."/>
      ) : (
        <div className="bg-white border border-stone-200 rounded-lg overflow-x-auto">
          <table className="w-full text-sm min-w-[820px]">
            <thead>
              <tr className="border-b border-stone-200 text-left text-[10px] uppercase tracking-widest text-stone-500">
                <th className="px-3 py-2.5 font-semibold">Submitted</th>
                <th className="px-3 py-2.5 font-semibold">Machine</th>
                <th className="px-3 py-2.5 font-semibold">Hours</th>
                <th className="px-3 py-2.5 font-semibold">Customer</th>
                <th className="px-3 py-2.5 font-semibold">Sales Person</th>
                <th className="px-3 py-2.5 font-semibold">Value</th>
                <th className="px-3 py-2.5 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody>
              {paged.rows.map(t => {
                const expanded = openId === t.id;
                const status = tradeInStatus(t);
                return (
                  <Fragment key={t.id}>
                    <tr id={`rec-${t.id}`} onClick={() => setOpenId(expanded ? null : t.id)}
                      className={`border-b border-stone-100 align-top cursor-pointer hover:bg-stone-50 ${expanded ? 'bg-stone-50' : ''}`}>
                      <td className="px-3 py-3 text-xs font-mono text-stone-700 whitespace-nowrap">{fmtYmd(t.createdAt)}</td>
                      <td className="px-3 py-3">
                        <div className="font-medium text-stone-900">{[t.year, t.make, t.model].filter(Boolean).join(' ')}</div>
                        <div className="text-xs text-stone-500 font-mono">S/N {t.serial}</div>
                      </td>
                      <td className="px-3 py-3 text-xs text-stone-700">{t.hours}</td>
                      <td className="px-3 py-3"><RecordCustomerCell rec={t} lead={t.leadId ? leadMap[t.leadId] : null} onOpenLead={onOpenLead}/></td>
                      <td className="px-3 py-3 text-xs text-stone-700">{userMap[t.salesPerson]?.name || '—'}</td>
                      <td className="px-3 py-3 text-sm font-semibold text-stone-900">{t.manager?.tradeInValue || '—'}</td>
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className={`text-xs font-medium px-2 py-1 rounded ${TRADE_STATUS_STYLES[status]}`}>{status}</span>
                          {isAdmin && status === 'Awaiting Approval' && !expanded && (
                            <span className="text-xs font-semibold text-brand-700 inline-flex items-center gap-0.5">Review <ChevronRight size={12}/></span>
                          )}
                        </div>
                      </td>
                    </tr>
                    {expanded && (
                      <tr className="border-b border-stone-200 bg-stone-50">
                        <td colSpan={7} className="px-5 py-4">
                          <TradeInDetails t={t} isAdmin={isAdmin} userMap={userMap} currentUser={currentUser}
                            onUpdate={onUpdate} onAddFiles={onAddFiles} onRemoveFile={onRemoveFile}/>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {paged.controls}
    </div>
  );
}

// Old trade-ins stored the typed "Attachments (Please explain)" answer under
// `attachments`, which now holds uploaded files.
function tradeInDisplayValues(t) {
  if (t.attachmentsDetail !== undefined || typeof t.attachments !== 'string') return t;
  return { ...t, attachmentsDetail: t.attachments };
}

// The sales manager's decision. Replaces a generic "Edit" link: an admin sees
// the value, comments and Approve / Decline right where the row opens.
function TradeInDecisionCard({ tradeIn, isAdmin, userMap, onDecide }) {
  const m = tradeIn.manager || {};
  const status = tradeInStatus(tradeIn);
  const decided = status !== 'Awaiting Approval';
  const [editing, setEditing] = useState(!decided);
  const [value, setValue] = useState(m.tradeInValue || '');
  const [comments, setComments] = useState(m.managerComments || '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setEditing(tradeInStatus(tradeIn) === 'Awaiting Approval');
    setValue((tradeIn.manager || {}).tradeInValue || '');
    setComments((tradeIn.manager || {}).managerComments || '');
    setError('');
  }, [tradeIn.id, tradeIn.manager]);

  const decide = async (approved) => {
    if (approved === 'Yes' && !String(value).trim()) { setError('Enter the trade-in value before approving.'); return; }
    setError(''); setBusy(true);
    const manager = { tradeInValue: String(value).trim(), approved, managerComments: comments.trim(),
      decidedAt: new Date().toISOString(), decidedBy: null };
    try {
      const ok = await onDecide(manager, approved === 'Yes' ? 'Approved by sales manager' : 'Declined by sales manager');
      if (ok !== false) setEditing(false);
    } finally { setBusy(false); }
  };

  const heading = <div className="text-[10px] uppercase tracking-widest text-stone-500 font-semibold mb-2">Sales Manager Decision</div>;

  if (!isAdmin && !decided) {
    return (
      <div>
        {heading}
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Waiting for a sales manager to set a value and approve or decline.
        </div>
      </div>
    );
  }

  if (!editing) {
    const who = m.decidedBy && userMap[m.decidedBy]?.name;
    return (
      <div>
        {heading}
        <div className={`rounded-lg border px-4 py-3 ${status === 'Approved' ? 'border-emerald-200 bg-emerald-50' : 'border-rose-200 bg-rose-50'}`}>
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className={`text-sm font-semibold ${status === 'Approved' ? 'text-emerald-800' : 'text-rose-800'}`}>
                {status}{m.tradeInValue ? ` at ${m.tradeInValue}` : ''}
              </div>
              {(who || m.decidedAt) && (
                <div className="text-xs text-stone-600 mt-0.5">{[who, m.decidedAt && fmtDateTime(m.decidedAt)].filter(Boolean).join(' · ')}</div>
              )}
            </div>
            {isAdmin && (
              <button type="button" onClick={() => setEditing(true)} className="text-xs font-medium text-brand-700 hover:underline shrink-0">
                Change decision
              </button>
            )}
          </div>
          {m.managerComments && <div className="text-sm text-stone-700 mt-2 whitespace-pre-wrap">{m.managerComments}</div>}
        </div>
      </div>
    );
  }

  return (
    <div>
      {heading}
      <div className="rounded-lg border-2 border-brand-500 bg-white p-4 space-y-3">
        <div className="text-sm text-stone-700">Review the evaluation, set a value, then approve or decline.</div>
        <div>
          <label htmlFor={`tiv-${tradeIn.id}`} className="block text-xs font-semibold text-stone-700 mb-1">Trade-In Value</label>
          <input id={`tiv-${tradeIn.id}`} value={value} onChange={e => { setValue(e.target.value); setError(''); }} placeholder="$"
            className="w-full md:w-60 px-3 py-2 border border-stone-300 rounded-md text-sm focus:outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500"/>
        </div>
        <div>
          <label htmlFor={`tic-${tradeIn.id}`} className="block text-xs font-semibold text-stone-700 mb-1">Comments <span className="font-normal text-stone-500">(optional)</span></label>
          <textarea id={`tic-${tradeIn.id}`} rows={2} value={comments} onChange={e => setComments(e.target.value)}
            className="w-full px-3 py-2 border border-stone-300 rounded-md text-sm focus:outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500"/>
        </div>
        {error && <div className="text-xs text-rose-700">{error}</div>}
        <div className="flex items-center gap-2 flex-wrap">
          <button type="button" disabled={busy} onClick={() => decide('Yes')}
            className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-sm font-semibold rounded-md inline-flex items-center gap-1.5">
            <Check size={14}/> Approve
          </button>
          <button type="button" disabled={busy} onClick={() => decide('No')}
            className="px-4 py-2 border border-rose-300 text-rose-700 hover:bg-rose-50 disabled:opacity-60 text-sm font-semibold rounded-md inline-flex items-center gap-1.5">
            <X size={14}/> Decline
          </button>
          {decided && (
            <button type="button" onClick={() => setEditing(false)} className="px-3 py-2 text-sm text-stone-600 hover:text-stone-900">Cancel</button>
          )}
        </div>
      </div>
    </div>
  );
}


/* ===================== FINANCE (Sales Tracker) ===================== */
// The finance team's funding pipeline. The rep's half comes from the Sales
// Submittal automatically for financed deals (or is entered by hand); the
// sales admin works the Deal Status and dates here.

const FINANCE_STATUS_STYLES = {
  'Submitted':                   'bg-blue-50 text-blue-700',
  'Approved':                    'bg-emerald-50 text-emerald-700',
  'Manual Review':               'bg-amber-50 text-amber-700',
  'Additional Info Needed':      'bg-amber-50 text-amber-700',
  'Declined':                    'bg-rose-50 text-rose-700',
  'Declined, Sent to 2nd Source':'bg-rose-50 text-rose-700',
  'Ready to Invoice':            'bg-violet-50 text-violet-700',
  'Invoiced-Pending Funding':    'bg-violet-50 text-violet-700',
  'Invoice-Funded':              'bg-stone-100 text-stone-700'
};

function FinanceModal({ lead, busy, onSubmit, onCancel }) {
  const [form, setForm] = useState(() => {
    const base = lead && lead.salesRequest ? financeFromSubmittal(lead.salesRequest, lead) : {};
    const init = {};
    for (const f of FINANCE_REP_FIELDS) init[f.key] = base[f.key] ?? '';
    if (!init.customerName && lead) init.customerName = leadName(lead);
    return init;
  });
  const [errors, setErrors] = useState({});
  const set = (k, v) => { setForm(f => ({ ...f, [k]: v })); if (errors[k]) setErrors(e => ({ ...e, [k]: undefined })); };
  const submit = () => {
    const errs = validateFields(FINANCE_REP_FIELDS, form);
    if (Object.keys(errs).length) { setErrors(errs); return; }
    onSubmit(pruneHiddenAnswers(FINANCE_REP_FIELDS, form));
  };
  return (
    <ModalShell label="Finance deal" icon={ClipboardList} accent={{ soft: 'bg-violet-50', text: 'text-violet-700' }}
      onCancel={() => { if (!busy) onCancel(); }}
      title="Finance Deal"
      subtitle="Goes to the finance team's tracker."
      footer={<>
        <button onClick={onCancel} disabled={busy} className="px-3 py-2 text-sm text-stone-600 hover:text-stone-900 font-medium disabled:opacity-50">Cancel</button>
        <button onClick={submit} disabled={busy}
          className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold rounded-md flex items-center gap-2 disabled:opacity-60">
          <Send size={14}/> {busy ? 'Sending…' : 'Submit to Finance'}
        </button>
      </>}>
      <LeadSummaryBox lead={lead}/>
      <FieldGrid fields={FINANCE_REP_FIELDS} values={form} errors={errors} onChange={set} idPrefix="fi"/>
    </ModalShell>
  );
}

function FinanceView({ deals, leads, config, currentUser, onUpdate, onOpenLead, onNew, focusId = null }) {
  const isAdmin = currentUser?.role === 'admin';
  const [show, setShow] = useState('open');
  const [openId, setOpenId] = useState(null);
  // Opened from the top-bar search: show every row and open that one.
  useEffect(() => {
    if (!focusId) return;
    setShow('all'); setOpenId(focusId);
    const t = setTimeout(() => document.getElementById(`rec-${focusId}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 50);
    return () => clearTimeout(t);
  }, [focusId]);
  const users = config.users || [];
  const userMap = useMemo(() => Object.fromEntries(users.map(u => [u.id, u])), [users]);
  const leadMap = useMemo(() => Object.fromEntries(leads.map(l => [l.id, l])), [leads]);
  const today = todayYmd();
  const isOpen = (d) => !FINANCE_CLOSED_STATUSES.includes(d.admin?.dealStatus);
  const rows = useMemo(() => deals.filter(d => show === 'all' || (show === 'open' ? isOpen(d) : !isOpen(d))), [deals, show]);   // eslint-disable-line react-hooks/exhaustive-deps
  const paged = usePaged(rows, { resetKey: show, focusId });
  const flagged = deals.filter(d => isOpen(d) && financeAudit(d, today).length).length;
  return (
    <div>
      <RecordListTabs value={show} onChange={setShow} onNew={onNew} newLabel="New Finance Deal"
        tabs={[['open', 'In Progress', deals.filter(isOpen).length], ['closed', 'Funded / Declined', deals.filter(d => !isOpen(d)).length], ['all', 'All', deals.length]]}/>
      {flagged > 0 && show !== 'closed' && (
        <div className="mb-3 text-xs font-medium text-rose-800 bg-rose-50 border border-rose-200 rounded-md px-3 py-2 inline-flex items-center gap-1.5">
          <AlertTriangle size={13}/> {flagged} deal{flagged === 1 ? '' : 's'} failing the 3-day audit
        </div>
      )}
      {rows.length === 0 ? (
        <EmptyState icon={ClipboardList} title="No finance deals here"
          subtitle="Financed Sales Submittals appear here automatically. Add one by hand with New Finance Deal."/>
      ) : (
        <div className="bg-white border border-stone-200 rounded-lg overflow-x-auto">
          <table className="w-full text-sm min-w-[900px]">
            <thead>
              <tr className="border-b border-stone-200 text-left text-[10px] uppercase tracking-widest text-stone-500">
                <th className="px-3 py-2.5 font-semibold">Created</th>
                <th className="px-3 py-2.5 font-semibold">Customer</th>
                <th className="px-3 py-2.5 font-semibold">Asset</th>
                <th className="px-3 py-2.5 font-semibold">Amount</th>
                <th className="px-3 py-2.5 font-semibold">Deal Type</th>
                <th className="px-3 py-2.5 font-semibold">Sales Person</th>
                <th className="px-3 py-2.5 font-semibold">Lender</th>
                <th className="px-3 py-2.5 font-semibold">Deal Status</th>
              </tr>
            </thead>
            <tbody>
              {paged.rows.map(d => {
                const expanded = openId === d.id;
                const st = d.admin?.dealStatus || 'Submitted';
                const audit = isOpen(d) ? financeAudit(d, today) : [];
                return (
                  <Fragment key={d.id}>
                    <tr id={`rec-${d.id}`} onClick={() => setOpenId(expanded ? null : d.id)}
                      className={`border-b border-stone-100 align-top cursor-pointer hover:bg-stone-50 ${expanded ? 'bg-stone-50' : ''}`}>
                      <td className="px-3 py-3 text-xs font-mono text-stone-700 whitespace-nowrap">
                        {fmtYmd(d.createdAt)}
                        <div className="text-[10px] font-sans text-stone-400">{daysSince(d.createdAt)}d old</div>
                      </td>
                      <td className="px-3 py-3"><RecordCustomerCell rec={d} lead={d.leadId ? leadMap[d.leadId] : null} onOpenLead={onOpenLead}/></td>
                      <td className="px-3 py-3 text-xs text-stone-800 max-w-[14rem]">{d.assetToFinance}</td>
                      <td className="px-3 py-3 text-sm font-semibold text-stone-900 whitespace-nowrap">{d.amount}</td>
                      <td className="px-3 py-3 text-xs text-stone-700">{d.dealType}</td>
                      <td className="px-3 py-3 text-xs text-stone-700 whitespace-nowrap">{userMap[d.salesPerson]?.name || '—'}</td>
                      <td className="px-3 py-3 text-xs text-stone-700">{d.admin?.lenderName || '—'}</td>
                      <td className="px-3 py-3">
                        <span className={`text-xs font-medium px-2 py-1 rounded whitespace-nowrap ${FINANCE_STATUS_STYLES[st] || ''}`}>{st}</span>
                        {audit.map(a => <div key={a} className="text-[10px] font-semibold text-rose-700 mt-1">{a}</div>)}
                      </td>
                    </tr>
                    {expanded && (
                      <tr className="border-b border-stone-200 bg-stone-50">
                        <td colSpan={8} className="px-5 py-4">
                          <FinanceDetails d={d} isAdmin={isAdmin} onUpdate={onUpdate}/>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {paged.controls}
    </div>
  );
}

function daysSince(iso) {
  if (!iso) return 0;
  return Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86400000));
}


function EmptyState({ icon: Icon, title, subtitle }) {
  return (
    <div className="bg-white border border-stone-200 rounded-lg py-16 text-center">
      <Icon size={32} className="mx-auto text-stone-300 mb-3"/>
      <div className="font-semibold text-stone-700">{title}</div>
      <div className="text-sm text-stone-500 mt-1">{subtitle}</div>
    </div>
  );
}

function DuplicateCheckModal({ check, config, onLinkSubmission, onOpenExisting, onCreateAnyway, onCancel }) {
  const { payload, matches } = check;
  const userMap = Object.fromEntries(config.users.map(u => [u.id, u]));

  return (
    <>
      <div className="fixed inset-0 bg-black/40 z-[60]" onClick={onCancel}/>
      <div className="fixed inset-0 z-[70] flex items-center justify-center p-2 md:p-6 pointer-events-none">
        <div className="bg-white rounded-lg shadow-2xl w-full max-w-2xl max-h-[92vh] md:max-h-[85vh] overflow-hidden flex flex-col pointer-events-auto fade-up">
          {/* Header */}
          <div className="px-4 md:px-6 py-3 md:py-4 border-b border-stone-200 bg-amber-50 flex items-start gap-3">
            <AlertTriangle size={18} className="text-amber-600 mt-0.5 shrink-0"/>
            <div className="flex-1 min-w-0">
              <div className="font-semibold text-stone-900">
                {matches.length === 1 ? 'Possible duplicate found' : `${matches.length} possible duplicates found`}
              </div>
              <div className="text-xs text-stone-600 mt-0.5">
                An existing lead matches the contact info you entered. Review your options before creating a new record.
              </div>
            </div>
            <button onClick={onCancel} className="text-stone-400 hover:text-stone-900 p-1 -mr-1 shrink-0">
              <X size={18}/>
            </button>
          </div>

          {/* New submission summary */}
          <div className="px-4 md:px-6 py-3 border-b border-stone-200 bg-stone-50">
            <div className="text-[10px] uppercase tracking-widest font-semibold text-stone-500 mb-1.5">New Submission</div>
            <div className="text-sm">
              <span className="font-semibold text-stone-900">{payload.customerName || 'Unnamed'}</span>
              {payload.contactEmail && <span className="text-stone-600 ml-2">{payload.contactEmail}</span>}
              {payload.phone && <span className="text-stone-500 ml-2 font-mono text-xs">{payload.phone}</span>}
            </div>
            {payload.comment && (
              <div className="text-xs text-stone-600 mt-1.5 line-clamp-2">"{payload.comment}"</div>
            )}
          </div>

          {/* Matches list */}
          <div className="flex-1 overflow-y-auto scrollbar-thin">
            <div className="px-4 md:px-6 py-3 md:py-4">
              <div className="text-[10px] uppercase tracking-widest font-semibold text-stone-500 mb-3">
                Existing Match{matches.length === 1 ? '' : 'es'}
              </div>
              <div className="space-y-3">
                {matches.map(({ lead, matchedOn }) => (
                  <DuplicateMatchCard
                    key={lead.id} lead={lead} matchedOn={matchedOn}
                    userMap={userMap}
                    onLink={() => onLinkSubmission(lead.id)}
                    onOpen={() => onOpenExisting(lead.id)}
                  />
                ))}
              </div>
            </div>
          </div>

          {/* Footer actions */}
          <div className="px-4 md:px-6 py-3 border-t border-stone-200 bg-stone-50 flex items-center justify-between gap-3 flex-wrap">
            <button onClick={onCancel} className="text-sm text-stone-600 hover:text-stone-900">
              ← Cancel
            </button>
            <button onClick={onCreateAnyway}
              className="px-4 py-2 border border-stone-300 hover:bg-white text-sm font-semibold text-stone-700 rounded-md">
              Create as separate lead
            </button>
          </div>
        </div>
      </div>
    </>
  );
}

function DuplicateMatchCard({ lead, matchedOn, userMap, onLink, onOpen }) {
  const assigned = userMap[lead.assignedTo];
  const assignedName = assigned && !assigned.isSystem ? assigned.name : '— Unassigned —';

  return (
    <div className="border border-stone-200 rounded-md overflow-hidden">
      <div className="px-4 py-3 bg-white">
        <div className="flex items-start gap-3">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1">
              <span className="font-semibold text-stone-900 truncate">{lead.customerName || 'Unnamed lead'}</span>
              <StatusBadge status={lead.status}/>
              {leadTemperature(lead) && <TemperatureBadge value={leadTemperature(lead)}/>}
            </div>
            <div className="text-xs text-stone-600 space-y-0.5">
              {lead.contactEmail && (
                <div className="flex items-center gap-1.5">
                  <Mail size={11} className="text-stone-400"/>
                  <span className={matchedOn.includes('email') ? 'font-semibold text-amber-700' : ''}>{lead.contactEmail}</span>
                  {matchedOn.includes('email') && <span className="text-[10px] uppercase tracking-widest bg-amber-100 text-amber-700 px-1.5 rounded font-bold">Match</span>}
                </div>
              )}
              {lead.phone && (
                <div className="flex items-center gap-1.5">
                  <Phone size={11} className="text-stone-400"/>
                  <span className={`font-mono ${matchedOn.includes('phone') ? 'font-semibold text-amber-700' : ''}`}>{lead.phone}</span>
                  {matchedOn.includes('phone') && <span className="text-[10px] uppercase tracking-widest bg-amber-100 text-amber-700 px-1.5 rounded font-bold">Match</span>}
                </div>
              )}
              <div className="text-stone-500">
                Assigned to <span className="text-stone-700">{assignedName}</span> · Created {fmtDate(lead.createdDate)} · Source: {formatLeadSource(lead)}
              </div>
            </div>
            {lead.comment && (
              <div className="text-xs text-stone-600 mt-2 italic line-clamp-2 bg-stone-50 px-2 py-1 rounded">"{lead.comment}"</div>
            )}
          </div>
        </div>
      </div>
      <div className="px-4 py-2 bg-stone-50 border-t border-stone-200 flex gap-2 justify-end">
        <button onClick={onOpen}
          className="px-2.5 py-1.5 text-xs font-semibold border border-stone-200 hover:bg-white rounded text-stone-700">
          Open this lead
        </button>
        <button onClick={onLink}
          className="px-2.5 py-1.5 text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white rounded flex items-center gap-1">
          <RefreshCw size={11}/> Link as new submission
        </button>
      </div>
    </div>
  );
}
