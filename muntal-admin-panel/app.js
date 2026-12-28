'use strict';

// ============================================================================
// MUNTAL Standalone Admin Panel (Pure Vanilla JS + Supabase REST/Auth API)
// Security guarantees:
// - Zero innerHTML / outerHTML / document.write (strict DOM creation + textContent)
// - Zero eval / inline scripts / inline styles / external CDN scripts
// - Access & refresh tokens kept strictly in JS memory (never localStorage/sessionStorage)
// - Server-side RLS + explicit admin_users membership verification before UI loads
// - Strict allowlists for tracks, statuses, URLs, and UUIDs
// - Privacy-safe BCC batching for bulk emails (zero passwords or API keys)
// ============================================================================

const PAGE_SIZE = 100;
const REQUEST_TIMEOUT_MS = 12000;
const TOKEN_REFRESH_BUFFER_SEC = 60;
const MAIL_BATCH_SIZE = 40;
const MAIL_URL_WARN_LENGTH = 1750;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SAFE_EMAIL_RE = /^[^\s@,;<>()"\r\n]+@[^\s@,;<>()"\r\n]+\.[^\s@,;<>()"\r\n]{2,}$/;
const URL_IN_TEXT_RE = /https?:\/\/[^\s<>"')]+/gi;

const MAIL_TEMPLATES = Object.freeze({
  accepted: {
    subject: 'MUNTAL27 — Congratulations! Your Application Has Been Accepted',
    body: [
      'Dear Participant,',
      '',
      'We are pleased to inform you that your application to MUNTAL27 has been accepted.',
      '',
      'Further details regarding the conference schedule, allocations, and confirmation steps will be shared with you shortly.',
      '',
      'We look forward to welcoming you to MUNTAL27.',
      '',
      'Warm regards,',
      'MUNTAL27 Secretariat',
    ].join('\n'),
  },
  waitlisted: {
    subject: 'MUNTAL27 — Application Status Update (Waitlist)',
    body: [
      'Dear Applicant,',
      '',
      'Thank you for applying to MUNTAL27. Your application has been placed on our waitlist.',
      '',
      'Should a spot become available, we will reach out to you immediately with next steps.',
      '',
      'Warm regards,',
      'MUNTAL27 Secretariat',
    ].join('\n'),
  },
  rejected: {
    subject: 'MUNTAL27 — Application Status Update',
    body: [
      'Dear Applicant,',
      '',
      'Thank you for your interest in MUNTAL27 and for taking the time to apply.',
      '',
      'Due to the limited capacity and high volume of applications, we regret to inform you that we are unable to offer you a place at this edition.',
      '',
      'We sincerely appreciate your enthusiasm and hope to welcome you to future editions.',
      '',
      'Warm regards,',
      'MUNTAL27 Secretariat',
    ].join('\n'),
  },
  custom: {
    subject: '',
    body: '',
  },
});

const STATUS_OPTIONS = Object.freeze([
  { value: 'pending', label: 'Bekliyor' },
  { value: 'reviewing', label: 'İnceleniyor' },
  { value: 'accepted', label: 'Kabul' },
  { value: 'waitlisted', label: 'Yedek' },
  { value: 'rejected', label: 'Ret' },
]);

const STATUS_LABEL_MAP = Object.freeze(
  STATUS_OPTIONS.reduce((acc, item) => {
    acc[item.value] = item.label;
    return acc;
  }, Object.create(null))
);

const ALLOWED_STATUS_SET = new Set(STATUS_OPTIONS.map((o) => o.value));

const TRACK_DEFINITIONS = Object.freeze([
  {
    key: 'delegate',
    index: '01',
    title: 'Delegate Applications',
    shortTitle: 'Delegate',
    metaHeader: 'Okul / Komiteler',
    fields: [
      { key: 'name_surname', label: 'Name Surname' },
      { key: 'email', label: 'Email Address' },
      { key: 'phone', label: 'Phone Number' },
      { key: 'date_of_birth', label: 'Date of Birth' },
      { key: 'school', label: 'School' },
      { key: 'grade', label: 'Grade' },
      { key: 'first_committee_preference', label: 'First Committee Preference' },
      { key: 'second_committee_preference', label: 'Second Committee Preference' },
      { key: 'third_committee_preference', label: 'Third Committee Preference' },
      { key: 'experiences', label: 'Experiences' },
      { key: 'motivation_letter', label: 'Motivation Letter' },
      { key: 'references', label: 'References' },
    ],
    getMeta(payload) {
      const committees = [
        payload.first_committee_preference,
        payload.second_committee_preference,
        payload.third_committee_preference,
      ]
        .filter(Boolean)
        .join(' · ');
      return {
        primary: payload.school || '—',
        secondary: committees || '—',
      };
    },
  },
  {
    key: 'delegation',
    index: '02',
    title: 'Delegation Applications',
    shortTitle: 'Delegation',
    metaHeader: 'Komite Tercihleri',
    fields: [
      { key: 'head_delegate_full_name', label: 'Head Delegate’s Full Name' },
      { key: 'head_delegate_email', label: 'Head Delegate’s Email Address' },
      { key: 'head_delegate_phone', label: 'Head Delegate’s Phone Number' },
      { key: 'head_delegate_date_of_birth', label: 'Head Delegate’s Date of Birth' },
      { key: 'first_committee_preference', label: 'First Committee Preference' },
      { key: 'second_committee_preference', label: 'Second Committee Preference' },
      { key: 'third_committee_preference', label: 'Third Committee Preference' },
      { key: 'experiences', label: 'Experiences (Head Delegate)' },
      { key: 'additional_info', label: 'Additional Info' },
      { key: 'references', label: 'References' },
    ],
    getMeta(payload) {
      const committees = [
        payload.first_committee_preference,
        payload.second_committee_preference,
        payload.third_committee_preference,
      ]
        .filter(Boolean)
        .join(' · ');
      return {
        primary: committees || '—',
        secondary: 'Head Delegate',
      };
    },
  },
  {
    key: 'chairboard',
    index: '03',
    title: 'Chairboard Applications',
    shortTitle: 'Chairboard',
    metaHeader: 'Rol / Komiteler',
    fields: [
      { key: 'full_name', label: 'Full Name' },
      { key: 'email', label: 'Email Address' },
      { key: 'phone', label: 'Phone Number' },
      { key: 'date_of_birth', label: 'Date of Birth' },
      { key: 'school_name', label: 'School / University' },
      { key: 'grade_level', label: 'Grade / Year' },
      { key: 'preferred_role', label: 'Preferred Chairboard Role' },
      { key: 'first_committee_preference', label: 'First Committee Preference' },
      { key: 'second_committee_preference', label: 'Second Committee Preference' },
      { key: 'third_committee_preference', label: 'Third Committee Preference' },
      { key: 'experiences', label: 'MUN & Chairing Experiences' },
      { key: 'chairing_style', label: 'Chairing Style & Crisis Management' },
      { key: 'motivation_letter', label: 'Motivation Letter' },
      { key: 'references', label: 'References' },
    ],
    getMeta(payload) {
      const committees = [
        payload.first_committee_preference,
        payload.second_committee_preference,
        payload.third_committee_preference,
      ]
        .filter(Boolean)
        .join(' · ');
      return {
        primary: payload.preferred_role || '—',
        secondary: committees || payload.school_name || '—',
      };
    },
  },
  {
    key: 'press',
    index: '04',
    title: 'Press Applications',
    shortTitle: 'Press',
    metaHeader: 'Okul / Kamera',
    fields: [
      { key: 'full_name', label: 'Full Name' },
      { key: 'gender', label: 'Gender' },
      { key: 'email', label: 'Email Address' },
      { key: 'phone', label: 'Phone Number' },
      { key: 'id_address', label: 'ID Address (National / Student ID)' },
      { key: 'birthday', label: 'Birthday' },
      { key: 'school_name', label: 'School Name' },
      { key: 'grade', label: 'Grade' },
      { key: 'camera_model', label: 'Camera Model' },
      { key: 'lens_information', label: 'Lens Information' },
      { key: 'past_experiences', label: 'Past Experiences (Photo, Video, Writing)' },
      { key: 'reference', label: 'Reference' },
      { key: 'additional_info', label: 'Anything You Want to Add' },
    ],
    getMeta(payload) {
      return {
        primary: payload.camera_model || '—',
        secondary: payload.school_name || '—',
      };
    },
  },
  {
    key: 'administrative',
    index: '05',
    title: 'Administrative Applications',
    shortTitle: 'Administrative',
    metaHeader: 'Okul / Geç Saat',
    fields: [
      { key: 'full_name', label: 'Full Name' },
      { key: 'gender', label: 'Gender' },
      { key: 'email', label: 'Email Address' },
      { key: 'phone', label: 'Phone Number' },
      { key: 'date_of_birth', label: 'Date of Birth' },
      { key: 'school_name', label: 'School Name' },
      { key: 'grade_level', label: 'Grade Level' },
      { key: 'can_stay_until_late_hours', label: 'Can Stay Until Late Hours?' },
      {
        key: 'chair_or_delegate_problem_response',
        label: 'Problem With Chair / Delegate Response',
      },
      { key: 'experiences', label: 'Experiences' },
      { key: 'motivation_letter', label: 'Motivation Letter' },
      { key: 'additional_info', label: 'Additional Info (References etc.)' },
    ],
    getMeta(payload) {
      return {
        primary: payload.school_name || '—',
        secondary: payload.can_stay_until_late_hours || '—',
      };
    },
  },
]);

const TRACK_MAP = Object.freeze(
  TRACK_DEFINITIONS.reduce((acc, track) => {
    acc[track.key] = track;
    return acc;
  }, Object.create(null))
);

// ---------- Validated Public Config ----------

function readSupabaseConfig() {
  const raw = window.MUNTAL_ADMIN_CONFIG;
  if (!raw || typeof raw !== 'object') return null;

  const urlStr = typeof raw.supabaseUrl === 'string' ? raw.supabaseUrl.trim().replace(/\/+$/, '') : '';
  const anonKey = typeof raw.supabaseAnonKey === 'string' ? raw.supabaseAnonKey.trim() : '';

  if (!urlStr || !anonKey) return null;

  try {
    const parsed = new URL(urlStr);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
      return null;
    }
    const cleanPath = parsed.pathname.replace(/\/rest\/v1\/?$/i, '').replace(/\/+$/, '');
    return {
      url: `${parsed.origin}${cleanPath}`,
      anonKey,
    };
  } catch {
    return null;
  }
}

const config = readSupabaseConfig();

// ---------- In-Memory Auth State (never persisted to browser storage) ----------

const state = {
  session: null, // { accessToken, refreshToken, expiresAt, userId, email, role }
  applications: [],
  totalCount: 0,
  activeTrack: 'all',
  statusFilter: 'all',
  sortBy: 'newest',
  searchQuery: '',
  expandedIds: new Set(),
  noteDrafts: new Map(),
  pendingDeleteId: null,
  mailExcludedEmails: new Set(),
  mailListOpen: false,
  loading: false,
  loadingMore: false,
  toastTimer: null,
};

// ---------- DOM References ----------

const el = {
  viewSetup: document.getElementById('view-setup'),
  viewLogin: document.getElementById('view-login'),
  viewDashboard: document.getElementById('view-dashboard'),
  loginForm: document.getElementById('login-form'),
  loginEmail: document.getElementById('login-email'),
  loginPassword: document.getElementById('login-password'),
  loginSubmit: document.getElementById('login-submit'),
  loginError: document.getElementById('login-error'),
  adminEmailBadge: document.getElementById('admin-email-badge'),
  btnRefresh: document.getElementById('btn-refresh'),
  btnBulkMail: document.getElementById('btn-bulk-mail'),
  btnLogout: document.getElementById('btn-logout'),
  trackTabs: document.getElementById('track-tabs'),
  searchInput: document.getElementById('search-input'),
  statusFilter: document.getElementById('status-filter'),
  sortSelect: document.getElementById('sort-select'),
  resultsSummary: document.getElementById('results-summary'),
  btnExpandToggle: document.getElementById('btn-expand-toggle'),
  dashboardError: document.getElementById('dashboard-error'),
  loadingState: document.getElementById('loading-state'),
  sectionsContainer: document.getElementById('sections-container'),
  paginationBar: document.getElementById('pagination-bar'),
  btnLoadMore: document.getElementById('btn-load-more'),
  mailModal: document.getElementById('mail-modal'),
  mailModalBackdrop: document.getElementById('mail-modal-backdrop'),
  btnMailClose: document.getElementById('btn-mail-close'),
  mailTrackSelect: document.getElementById('mail-track-select'),
  mailStatusSelect: document.getElementById('mail-status-select'),
  mailTemplateSelect: document.getElementById('mail-template-select'),
  mailRecipientSummary: document.getElementById('mail-recipient-summary'),
  btnMailToggleList: document.getElementById('btn-mail-toggle-list'),
  btnMailCopyAll: document.getElementById('btn-mail-copy-all'),
  mailRecipientListWrap: document.getElementById('mail-recipient-list-wrap'),
  btnMailSelectAll: document.getElementById('btn-mail-select-all'),
  btnMailClearAll: document.getElementById('btn-mail-clear-all'),
  mailRecipientList: document.getElementById('mail-recipient-list'),
  mailSubject: document.getElementById('mail-subject'),
  mailBody: document.getElementById('mail-body'),
  btnMailCopySubject: document.getElementById('btn-mail-copy-subject'),
  btnMailCopyBody: document.getElementById('btn-mail-copy-body'),
  mailLengthWarning: document.getElementById('mail-length-warning'),
  mailBatchesContainer: document.getElementById('mail-batches-container'),
  toast: document.getElementById('toast'),
};

// ---------- Utilities ----------

function clearNode(node) {
  while (node.firstChild) {
    node.removeChild(node.firstChild);
  }
}

function makeEl(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (typeof text === 'string') node.textContent = text;
  return node;
}

function showView(viewName) {
  el.viewSetup.hidden = viewName !== 'setup';
  el.viewLogin.hidden = viewName !== 'login';
  el.viewDashboard.hidden = viewName !== 'dashboard';
}

function showBanner(node, message) {
  if (!message) {
    node.textContent = '';
    node.hidden = true;
    return;
  }
  node.textContent = message;
  node.hidden = false;
}

function showToast(message, isError = false) {
  if (state.toastTimer) {
    window.clearTimeout(state.toastTimer);
    state.toastTimer = null;
  }
  el.toast.textContent = message;
  el.toast.classList.toggle('toast--error', isError);
  el.toast.hidden = false;
  state.toastTimer = window.setTimeout(() => {
    el.toast.hidden = true;
    state.toastTimer = null;
  }, 3200);
}

function formatDate(isoString, includeTime = false) {
  if (!isoString || typeof isoString !== 'string') return '—';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('tr-TR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    ...(includeTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  });
}

function getSafeString(obj, key) {
  if (!obj || typeof obj !== 'object') return '';
  const val = obj[key];
  return typeof val === 'string' ? val.trim() : '';
}

function getApplicantName(app) {
  const payload = app.payload || {};
  return (
    getSafeString(app, 'applicant_name') ||
    getSafeString(payload, 'name_surname') ||
    getSafeString(payload, 'head_delegate_full_name') ||
    getSafeString(payload, 'full_name') ||
    'İsimsiz Başvuru'
  );
}

function getApplicantEmail(app) {
  const payload = app.payload || {};
  return (
    getSafeString(app, 'applicant_email') ||
    getSafeString(payload, 'email') ||
    getSafeString(payload, 'head_delegate_email') ||
    '—'
  );
}

function getApplicantPhone(app) {
  const payload = app.payload || {};
  return (
    getSafeString(payload, 'phone') ||
    getSafeString(payload, 'head_delegate_phone') ||
    '—'
  );
}

function isValidHttpUrl(str) {
  try {
    const parsed = new URL(str);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function appendTextWithSafeLinks(container, rawText) {
  let lastIndex = 0;
  URL_IN_TEXT_RE.lastIndex = 0;
  let match;

  while ((match = URL_IN_TEXT_RE.exec(rawText)) !== null) {
    const urlStr = match[0];
    if (match.index > lastIndex) {
      container.appendChild(document.createTextNode(rawText.slice(lastIndex, match.index)));
    }
    if (isValidHttpUrl(urlStr)) {
      const link = document.createElement('a');
      link.className = 'qa-link';
      link.href = urlStr;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = urlStr;
      container.appendChild(link);
    } else {
      container.appendChild(document.createTextNode(urlStr));
    }
    lastIndex = match.index + urlStr.length;
  }

  if (lastIndex < rawText.length) {
    container.appendChild(document.createTextNode(rawText.slice(lastIndex)));
  }
}

// ---------- Safe Fetch Helper ----------

async function fetchWithTimeout(url, options = {}) {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, {
      ...options,
      credentials: 'omit',
      cache: 'no-store',
      signal: controller.signal,
    });
  } finally {
    window.clearTimeout(timeoutId);
  }
}

// ---------- Supabase Auth & API Layer ----------

function clearSession() {
  state.session = null;
  state.applications = [];
  state.totalCount = 0;
  state.expandedIds.clear();
  state.noteDrafts.clear();
  state.mailExcludedEmails.clear();
  state.pendingDeleteId = null;
  el.mailModal.hidden = true;
  el.loginPassword.value = '';
  clearNode(el.sectionsContainer);
  clearNode(el.trackTabs);
}

async function refreshSessionIfNeeded() {
  if (!state.session) throw new Error('Oturum açık değil.');
  const nowSec = Math.floor(Date.now() / 1000);
  if (state.session.expiresAt - nowSec > TOKEN_REFRESH_BUFFER_SEC) {
    return state.session.accessToken;
  }

  const res = await fetchWithTimeout(`${config.url}/auth/v1/token?grant_type=refresh_token`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: config.anonKey,
    },
    body: JSON.stringify({ refresh_token: state.session.refreshToken }),
  });

  if (!res.ok) {
    clearSession();
    showView('login');
    showBanner(el.loginError, 'Oturumunuzun süresi doldu. Lütfen yeniden giriş yapın.');
    throw new Error('Oturum süresi doldu.');
  }

  const data = await res.json();
  if (!data || typeof data.access_token !== 'string' || typeof data.refresh_token !== 'string') {
    clearSession();
    showView('login');
    throw new Error('Geçersiz oturum yanıtı.');
  }

  state.session.accessToken = data.access_token;
  state.session.refreshToken = data.refresh_token;
  state.session.expiresAt = nowSec + (Number(data.expires_in) || 3600);
  return state.session.accessToken;
}

async function apiRequest(path, options = {}) {
  const token = await refreshSessionIfNeeded();
  const headers = {
    apikey: config.anonKey,
    Authorization: `Bearer ${token}`,
    ...(options.headers || {}),
  };

  const res = await fetchWithTimeout(`${config.url}${path}`, {
    ...options,
    headers,
  });

  if (res.status === 401) {
    clearSession();
    showView('login');
    showBanner(el.loginError, 'Oturum doğrulanamadı. Lütfen yeniden giriş yapın.');
    throw new Error('Oturum doğrulanamadı.');
  }

  return res;
}

async function signIn(email, password) {
  const res = await fetchWithTimeout(`${config.url}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: config.anonKey,
    },
    body: JSON.stringify({ email, password }),
  });

  if (!res.ok) {
    throw new Error('E-posta veya şifre hatalı.');
  }

  const data = await res.json();
  if (
    !data ||
    typeof data.access_token !== 'string' ||
    typeof data.refresh_token !== 'string' ||
    !data.user ||
    typeof data.user.id !== 'string' ||
    !UUID_RE.test(data.user.id)
  ) {
    throw new Error('Giriş yanıtı doğrulanamadı.');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const candidateSession = {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresAt: nowSec + (Number(data.expires_in) || 3600),
    userId: data.user.id,
    email: typeof data.user.email === 'string' ? data.user.email : email,
    role: 'admin',
  };

  // Verify explicit membership in public.admin_users BEFORE entering dashboard
  const verifyParams = new URLSearchParams({
    select: 'user_id,email,role',
    user_id: `eq.${candidateSession.userId}`,
    limit: '1',
  });

  const adminRes = await fetchWithTimeout(`${config.url}/rest/v1/admin_users?${verifyParams.toString()}`, {
    method: 'GET',
    headers: {
      apikey: config.anonKey,
      Authorization: `Bearer ${candidateSession.accessToken}`,
    },
  });

  if (!adminRes.ok) {
    await revokeRemoteSession(candidateSession.accessToken);
    throw new Error('Yönetici yetkisi doğrulanamadı. Veritabanı kurulumunu kontrol edin.');
  }

  const adminRows = await adminRes.json();
  if (!Array.isArray(adminRows) || adminRows.length === 0) {
    await revokeRemoteSession(candidateSession.accessToken);
    throw new Error('Bu hesabın admin paneline erişim yetkisi bulunmuyor.');
  }

  const adminRow = adminRows[0];
  candidateSession.role = adminRow.role === 'super_admin' ? 'super_admin' : 'admin';
  state.session = candidateSession;
}

async function revokeRemoteSession(accessToken) {
  if (!accessToken || !config) return;
  try {
    await fetchWithTimeout(`${config.url}/auth/v1/logout`, {
      method: 'POST',
      headers: {
        apikey: config.anonKey,
        Authorization: `Bearer ${accessToken}`,
      },
    });
  } catch {
    // Ignore network error during logout cleanup
  }
}

async function signOut() {
  const token = state.session ? state.session.accessToken : '';
  clearSession();
  if (token) {
    await revokeRemoteSession(token);
  }
  showBanner(el.loginError, '');
  showBanner(el.dashboardError, '');
  showView('login');
  el.loginEmail.focus();
}

function parseContentRangeTotal(headerValue, fallbackLength) {
  if (typeof headerValue !== 'string') return fallbackLength;
  const slashIdx = headerValue.lastIndexOf('/');
  if (slashIdx === -1) return fallbackLength;
  const totalPart = headerValue.slice(slashIdx + 1).trim();
  const parsed = Number.parseInt(totalPart, 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallbackLength;
}

async function loadApplications({ append = false } = {}) {
  if (append) {
    if (state.loadingMore || state.loading) return;
    state.loadingMore = true;
    el.btnLoadMore.disabled = true;
  } else {
    state.loading = true;
    el.btnRefresh.disabled = true;
    showBanner(el.dashboardError, '');
    el.loadingState.hidden = false;
    el.sectionsContainer.hidden = true;
  }

  try {
    const offset = append ? state.applications.length : 0;
    const end = offset + PAGE_SIZE - 1;

    const params = new URLSearchParams({
      select: 'id,application_type,applicant_name,applicant_email,applicant_school,payload,status,admin_notes,created_at,updated_at',
      order: 'created_at.desc,id.desc',
    });

    const res = await apiRequest(`/rest/v1/applications?${params.toString()}`, {
      method: 'GET',
      headers: {
        Range: `${offset}-${end}`,
        Prefer: 'count=exact',
      },
    });

    if (!res.ok) {
      throw new Error('Başvurular alınırken bir hata oluştu.');
    }

    const rows = await res.json();
    if (!Array.isArray(rows)) {
      throw new Error('Beklenmeyen veri formatı alındı.');
    }

    const sanitizedRows = rows.filter(
      (row) =>
        row &&
        typeof row === 'object' &&
        typeof row.id === 'string' &&
        UUID_RE.test(row.id) &&
        Boolean(TRACK_MAP[row.application_type])
    );

    if (append) {
      const seen = new Set(state.applications.map((r) => r.id));
      for (const row of sanitizedRows) {
        if (!seen.has(row.id)) state.applications.push(row);
      }
    } else {
      state.applications = sanitizedRows;
    }

    state.totalCount = parseContentRangeTotal(
      res.headers.get('content-range'),
      state.applications.length
    );

    renderDashboard();
  } catch (err) {
    const msg = err instanceof Error && err.message ? err.message : 'Başvurular yüklenemedi.';
    showBanner(el.dashboardError, msg);
  } finally {
    state.loading = false;
    state.loadingMore = false;
    el.loadingState.hidden = true;
    el.sectionsContainer.hidden = false;
    el.btnRefresh.disabled = false;
    el.btnLoadMore.disabled = false;
  }
}

async function updateApplication(id, patch) {
  if (!UUID_RE.test(id)) {
    throw new Error('Geçersiz başvuru kimliği.');
  }

  const body = {};
  if ('status' in patch) {
    if (!ALLOWED_STATUS_SET.has(patch.status)) {
      throw new Error('Geçersiz durum değeri.');
    }
    body.status = patch.status;
  }
  if ('admin_notes' in patch) {
    if (typeof patch.admin_notes !== 'string') {
      throw new Error('Geçersiz not değeri.');
    }
    body.admin_notes = patch.admin_notes.trim().slice(0, 4000);
  }

  const params = new URLSearchParams({ id: `eq.${id}` });
  const res = await apiRequest(`/rest/v1/applications?${params.toString()}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    throw new Error('Güncelleme kaydedilemedi.');
  }

  const updatedRows = await res.json();
  const updated = Array.isArray(updatedRows) ? updatedRows[0] : null;
  const idx = state.applications.findIndex((item) => item.id === id);
  if (idx !== -1) {
    state.applications[idx] = {
      ...state.applications[idx],
      ...(updated && typeof updated === 'object' ? updated : body),
    };
  }
}

async function deleteApplication(id) {
  if (!UUID_RE.test(id)) {
    throw new Error('Geçersiz başvuru kimliği.');
  }

  const params = new URLSearchParams({ id: `eq.${id}` });
  const res = await apiRequest(`/rest/v1/applications?${params.toString()}`, {
    method: 'DELETE',
  });

  if (!res.ok) {
    throw new Error('Başvuru silinemedi.');
  }

  state.applications = state.applications.filter((item) => item.id !== id);
  state.totalCount = Math.max(0, state.totalCount - 1);
  state.expandedIds.delete(id);
  state.noteDrafts.delete(id);
  state.pendingDeleteId = null;
}

// ---------- Filtering & Sorting ----------

function matchesSearch(app, queryLower) {
  if (!queryLower) return true;
  const haystack = [
    getApplicantName(app),
    getApplicantEmail(app),
    getApplicantPhone(app),
    getSafeString(app, 'applicant_school'),
    getSafeString(app, 'admin_notes'),
    STATUS_LABEL_MAP[app.status] || '',
  ];

  const payload = app.payload;
  if (payload && typeof payload === 'object') {
    for (const val of Object.values(payload)) {
      if (typeof val === 'string') haystack.push(val);
    }
  }

  return haystack.some((text) => text.toLocaleLowerCase('tr-TR').includes(queryLower));
}

function getFilteredApplications() {
  const queryLower = state.searchQuery.trim().toLocaleLowerCase('tr-TR');

  const filtered = state.applications.filter((app) => {
    if (state.statusFilter !== 'all' && app.status !== state.statusFilter) return false;
    return matchesSearch(app, queryLower);
  });

  const sorted = [...filtered];
  if (state.sortBy === 'oldest') {
    sorted.sort((a, b) => Date.parse(a.created_at || '') - Date.parse(b.created_at || ''));
  } else if (state.sortBy === 'name') {
    sorted.sort((a, b) =>
      getApplicantName(a).localeCompare(getApplicantName(b), 'tr-TR', { sensitivity: 'base' })
    );
  } else {
    sorted.sort((a, b) => Date.parse(b.created_at || '') - Date.parse(a.created_at || ''));
  }

  return sorted;
}

// ---------- Rendering ----------

function renderTrackTabs(filteredByStatusAndSearch) {
  clearNode(el.trackTabs);

  const counts = Object.create(null);
  for (const track of TRACK_DEFINITIONS) {
    counts[track.key] = 0;
  }
  for (const app of filteredByStatusAndSearch) {
    if (app.application_type in counts) {
      counts[app.application_type] += 1;
    }
  }

  const tabItems = [
    { key: 'all', label: 'Tümü', count: filteredByStatusAndSearch.length },
    ...TRACK_DEFINITIONS.map((t) => ({
      key: t.key,
      label: t.shortTitle,
      count: counts[t.key],
    })),
  ];

  for (const item of tabItems) {
    const btn = makeEl('button', `track-tab${state.activeTrack === item.key ? ' is-active' : ''}`);
    btn.type = 'button';
    btn.setAttribute('role', 'tab');
    btn.setAttribute('aria-selected', String(state.activeTrack === item.key));
    btn.appendChild(document.createTextNode(item.label));
    btn.appendChild(makeEl('span', 'track-tab__count', String(item.count)));
    btn.addEventListener('click', () => {
      state.activeTrack = item.key;
      renderDashboard();
    });
    el.trackTabs.appendChild(btn);
  }
}

function createStatusBadge(status) {
  const safeStatus = ALLOWED_STATUS_SET.has(status) ? status : 'pending';
  return makeEl(
    'span',
    `status-badge status-badge--${safeStatus}`,
    STATUS_LABEL_MAP[safeStatus]
  );
}

function renderApplicantItem(app, track) {
  const isExpanded = state.expandedIds.has(app.id);
  const item = makeEl('article', `app-item${isExpanded ? ' is-expanded' : ''}`);
  const payload = app.payload && typeof app.payload === 'object' ? app.payload : {};
  const meta = track.getMeta(payload);

  // Summary row button
  const rowBtn = makeEl('button', 'app-row');
  rowBtn.type = 'button';
  rowBtn.setAttribute('aria-expanded', String(isExpanded));

  const primaryCell = makeEl('div', 'app-cell app-cell--primary');
  primaryCell.appendChild(makeEl('div', 'app-cell__label', 'Başvuran'));
  primaryCell.appendChild(makeEl('div', 'app-primary', getApplicantName(app)));

  const contactCell = makeEl('div', 'app-cell app-cell--contact');
  contactCell.appendChild(makeEl('div', 'app-cell__label', 'İletişim'));
  contactCell.appendChild(makeEl('div', 'app-primary', getApplicantEmail(app)));
  contactCell.appendChild(makeEl('div', 'app-secondary', getApplicantPhone(app)));

  const metaCell = makeEl('div', 'app-cell app-cell--meta');
  metaCell.appendChild(makeEl('div', 'app-cell__label', track.metaHeader));
  metaCell.appendChild(makeEl('div', 'app-primary', meta.primary));
  metaCell.appendChild(makeEl('div', 'app-secondary', meta.secondary));

  const statusCell = makeEl('div', 'app-cell app-cell--status');
  statusCell.appendChild(createStatusBadge(app.status));

  const dateCell = makeEl('div', 'app-cell app-cell--date');
  dateCell.appendChild(makeEl('div', 'app-date', formatDate(app.created_at)));

  const toggleText = makeEl('span', 'app-toggle', isExpanded ? 'Gizle ▲' : 'Cevaplar ▼');

  rowBtn.append(primaryCell, contactCell, metaCell, statusCell, dateCell, toggleText);
  rowBtn.addEventListener('click', () => {
    if (state.expandedIds.has(app.id)) {
      state.expandedIds.delete(app.id);
      if (state.pendingDeleteId === app.id) state.pendingDeleteId = null;
    } else {
      state.expandedIds.add(app.id);
    }
    renderDashboard();
  });

  item.appendChild(rowBtn);

  // Expanded line-by-line Q&A answers + admin review controls
  if (isExpanded) {
    const detail = makeEl('div', 'app-detail');
    const qaList = makeEl('dl', 'qa-list');

    for (const field of track.fields) {
      const value = getSafeString(payload, field.key);
      const qaRow = makeEl('div', 'qa-row');
      qaRow.appendChild(makeEl('dt', 'qa-question', field.label));

      const dd = makeEl('dd', `qa-answer${value ? '' : ' qa-answer--empty'}`);
      if (value) {
        appendTextWithSafeLinks(dd, value);
      } else {
        dd.textContent = 'Boş bırakıldı';
      }
      qaRow.appendChild(dd);
      qaList.appendChild(qaRow);
    }

    detail.appendChild(qaList);

    // Admin review controls
    const reviewPanel = makeEl('div', 'review-panel');

    const topReviewRow = makeEl('div', 'review-panel__row');
    const statusGroup = makeEl('div', 'review-status-group');
    const statusId = `status-${app.id}`;
    const statusLabel = makeEl('label', 'field__label', 'Başvuru Durumu');
    statusLabel.setAttribute('for', statusId);
    const statusSelect = makeEl('select', 'select');
    statusSelect.id = statusId;
    for (const opt of STATUS_OPTIONS) {
      const optionEl = document.createElement('option');
      optionEl.value = opt.value;
      optionEl.textContent = opt.label;
      if (opt.value === app.status) optionEl.selected = true;
      statusSelect.appendChild(optionEl);
    }
    statusSelect.addEventListener('change', async () => {
      const nextStatus = statusSelect.value;
      statusSelect.disabled = true;
      try {
        await updateApplication(app.id, { status: nextStatus });
        showToast('Başvuru durumu güncellendi.');
        renderDashboard();
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Durum güncellenemedi.', true);
        statusSelect.value = app.status;
        statusSelect.disabled = false;
      }
    });
    statusGroup.append(statusLabel, statusSelect);

    const metaInfo = makeEl(
      'div',
      'review-meta',
      `Gönderim: ${formatDate(app.created_at, true)} · Güncelleme: ${formatDate(app.updated_at, true)}`
    );
    topReviewRow.append(statusGroup, metaInfo);
    reviewPanel.appendChild(topReviewRow);

    // Internal notes
    const notesGroup = makeEl('div', 'review-notes-group');
    const notesId = `notes-${app.id}`;
    const notesLabel = makeEl('label', 'field__label', 'İç Not (Yalnızca adminler görür)');
    notesLabel.setAttribute('for', notesId);
    const notesTextarea = makeEl('textarea', 'textarea');
    notesTextarea.id = notesId;
    notesTextarea.maxLength = 4000;
    notesTextarea.placeholder = 'Değerlendirme notunuzu yazın...';
    notesTextarea.value = state.noteDrafts.has(app.id)
      ? state.noteDrafts.get(app.id)
      : getSafeString(app, 'admin_notes');
    notesTextarea.addEventListener('input', () => {
      state.noteDrafts.set(app.id, notesTextarea.value);
    });
    notesGroup.append(notesLabel, notesTextarea);
    reviewPanel.appendChild(notesGroup);

    // Actions row
    const actionsRow = makeEl('div', 'review-actions');
    const leftActions = makeEl('div', 'review-actions__left');

    const saveNoteBtn = makeEl('button', 'btn btn--primary btn--sm', 'Notu Kaydet');
    saveNoteBtn.type = 'button';
    saveNoteBtn.addEventListener('click', async () => {
      saveNoteBtn.disabled = true;
      try {
        await updateApplication(app.id, { admin_notes: notesTextarea.value });
        state.noteDrafts.delete(app.id);
        showToast('İç not kaydedildi.');
        renderDashboard();
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Not kaydedilemedi.', true);
      } finally {
        saveNoteBtn.disabled = false;
      }
    });
    leftActions.appendChild(saveNoteBtn);
    actionsRow.appendChild(leftActions);

    // Two-step inline delete confirmation (no window.confirm)
    if (state.pendingDeleteId === app.id) {
      const confirmBar = makeEl('div', 'confirm-bar');
      confirmBar.appendChild(document.createTextNode('Bu başvuru kalıcı olarak silinsin mi?'));

      const confirmYes = makeEl('button', 'btn btn--danger-solid btn--sm', 'Evet, Sil');
      confirmYes.type = 'button';
      confirmYes.addEventListener('click', async () => {
        confirmYes.disabled = true;
        try {
          await deleteApplication(app.id);
          showToast('Başvuru silindi.');
          renderDashboard();
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Silme işlemi başarısız.', true);
          confirmYes.disabled = false;
        }
      });

      const confirmNo = makeEl('button', 'btn btn--secondary btn--sm', 'Vazgeç');
      confirmNo.type = 'button';
      confirmNo.addEventListener('click', () => {
        state.pendingDeleteId = null;
        renderDashboard();
      });

      confirmBar.append(confirmYes, confirmNo);
      actionsRow.appendChild(confirmBar);
    } else {
      const deleteBtn = makeEl('button', 'btn btn--danger btn--sm', 'Başvuruyu Sil');
      deleteBtn.type = 'button';
      deleteBtn.addEventListener('click', () => {
        state.pendingDeleteId = app.id;
        renderDashboard();
      });
      actionsRow.appendChild(deleteBtn);
    }

    reviewPanel.appendChild(actionsRow);
    detail.appendChild(reviewPanel);
    item.appendChild(detail);
  }

  return item;
}

function renderDashboard() {
  const filtered = getFilteredApplications();
  renderTrackTabs(filtered);

  const visibleTracks =
    state.activeTrack === 'all'
      ? TRACK_DEFINITIONS
      : TRACK_DEFINITIONS.filter((t) => t.key === state.activeTrack);

  const visibleApps =
    state.activeTrack === 'all'
      ? filtered
      : filtered.filter((a) => a.application_type === state.activeTrack);

  // Summary bar
  const loadedNote =
    state.totalCount > state.applications.length
      ? ` (sunucuda toplam ${state.totalCount} kayıt var, ${state.applications.length} yüklü)`
      : '';
  el.resultsSummary.textContent = `${visibleApps.length} başvuru gösteriliyor${loadedNote}.`;

  // Expand / collapse all button
  if (visibleApps.length > 0) {
    el.btnExpandToggle.hidden = false;
    const allOpen = visibleApps.every((a) => state.expandedIds.has(a.id));
    el.btnExpandToggle.textContent = allOpen ? 'Tümünü Kapat' : 'Tümünü Aç';
  } else {
    el.btnExpandToggle.hidden = true;
  }

  clearNode(el.sectionsContainer);

  for (const track of visibleTracks) {
    const items = filtered.filter((app) => app.application_type === track.key);

    const section = makeEl('section', 'track-section');
    section.setAttribute('aria-labelledby', `heading-${track.key}`);

    const header = makeEl('div', 'track-section__header');
    const headingGroup = makeEl('div', 'track-section__heading-group');
    headingGroup.appendChild(makeEl('span', 'track-section__index', track.index));
    const title = makeEl('h2', 'track-section__title', track.title);
    title.id = `heading-${track.key}`;
    headingGroup.appendChild(title);
    headingGroup.appendChild(makeEl('span', 'track-section__count', `(${items.length})`));

    const sectionActions = makeEl('div', 'track-section__actions');

    const mailTrackBtn = makeEl('button', 'btn btn--secondary btn--sm', 'Mail Hazırla');
    mailTrackBtn.type = 'button';
    mailTrackBtn.disabled = items.length === 0;
    mailTrackBtn.addEventListener('click', () =>
      openMailModal(track.key, state.statusFilter === 'all' ? 'accepted' : state.statusFilter)
    );

    sectionActions.append(mailTrackBtn);
    header.append(headingGroup, sectionActions);
    section.appendChild(header);

    if (items.length === 0) {
      section.appendChild(
        makeEl('p', 'track-empty', 'Bu kategori için eşleşen başvuru bulunmuyor.')
      );
    } else {
      const list = makeEl('div', 'app-list');

      const head = makeEl('div', 'app-list__head');
      head.setAttribute('aria-hidden', 'true');
      head.append(
        makeEl('div', '', 'Başvuran'),
        makeEl('div', '', 'İletişim'),
        makeEl('div', '', track.metaHeader),
        makeEl('div', '', 'Durum'),
        makeEl('div', '', 'Tarih'),
        makeEl('div', '', '')
      );
      list.appendChild(head);

      for (const app of items) {
        list.appendChild(renderApplicantItem(app, track));
      }

      section.appendChild(list);
    }

    el.sectionsContainer.appendChild(section);
  }

  // Pagination control
  const remaining = Math.max(0, state.totalCount - state.applications.length);
  if (remaining > 0) {
    el.paginationBar.hidden = false;
    el.btnLoadMore.textContent = `Daha Fazla Yükle (${remaining} kayıt daha)`;
  } else {
    el.paginationBar.hidden = true;
  }
}

// ---------- Bulk Mail (Privacy-Safe BCC Batching) ----------

async function copyTextToClipboard(text, successMsg) {
  if (!text) {
    showToast('Kopyalanacak içerik yok.');
    return;
  }
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      showToast(successMsg);
      return;
    }
  } catch {
    // Fall back to temporary textarea selection below
  }
  const temp = document.createElement('textarea');
  temp.value = text;
  temp.setAttribute('readonly', '');
  temp.className = 'sr-only';
  document.body.appendChild(temp);
  temp.select();
  try {
    const ok = document.execCommand('copy');
    showToast(ok ? successMsg : 'Kopyalama başarısız oldu.', !ok);
  } catch {
    showToast('Kopyalama başarısız oldu.', true);
  } finally {
    document.body.removeChild(temp);
  }
}

function getMailCandidates() {
  const trackVal = el.mailTrackSelect.value;
  const statusVal = el.mailStatusSelect.value;
  const seen = new Set();
  const candidates = [];
  let invalidCount = 0;

  for (const app of state.applications) {
    if (trackVal !== 'all' && app.application_type !== trackVal) continue;
    if (statusVal !== 'all' && app.status !== statusVal) continue;

    const rawEmail = getApplicantEmail(app);
    const normalized = rawEmail.toLowerCase();
    if (!SAFE_EMAIL_RE.test(rawEmail)) {
      invalidCount += 1;
      continue;
    }
    if (seen.has(normalized)) continue;
    seen.add(normalized);

    candidates.push({
      email: rawEmail,
      normalized,
      name: getApplicantName(app),
      track: TRACK_MAP[app.application_type]?.shortTitle || app.application_type,
      status: STATUS_LABEL_MAP[app.status] || app.status,
    });
  }

  candidates.sort((a, b) => a.name.localeCompare(b.name, 'tr-TR', { sensitivity: 'base' }));
  return { candidates, invalidCount };
}

function applyMailTemplate(templateKey) {
  const tpl = MAIL_TEMPLATES[templateKey];
  if (!tpl) return;
  el.mailSubject.value = tpl.subject;
  el.mailBody.value = tpl.body;
}

function getDevicePlatform() {
  const ua = navigator.userAgent || '';
  if (/android/i.test(ua)) return 'android';
  if (
    /iPad|iPhone|iPod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  ) {
    return 'ios';
  }
  return 'desktop';
}

function buildGmailComposeUrl(bccList, subject, body) {
  const params = new URLSearchParams({
    view: 'cm',
    fs: '1',
    bcc: bccList.join(','),
    su: subject,
    body,
  });
  return `https://mail.google.com/mail/?${params.toString()}`;
}

function buildGmailAppQuery(bccList, subject, body) {
  const bccStr = bccList.map((e) => encodeURIComponent(e)).join(',');
  const parts = [`bcc=${bccStr}`, `subject=${encodeURIComponent(subject)}`];
  if (body) parts.push(`body=${encodeURIComponent(body)}`);
  return parts.join('&');
}

function buildGmailIosAppUrl(bccList, subject, body) {
  return `googlegmail:///co?${buildGmailAppQuery(bccList, subject, body)}`;
}

function buildGmailAndroidIntentUrl(bccList, subject, body, fallbackWebUrl) {
  const query = buildGmailAppQuery(bccList, subject, body);
  return `intent://co?${query}#Intent;scheme=googlegmail;package=com.google.android.gm;S.browser_fallback_url=${encodeURIComponent(fallbackWebUrl)};end`;
}

function openGmailIosWithFallback(appUrl, fallbackWebUrl) {
  let didLeave = false;
  let timerId = null;

  const cleanup = () => {
    if (timerId !== null) {
      window.clearTimeout(timerId);
      timerId = null;
    }
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('pagehide', onLeave);
    window.removeEventListener('blur', onLeave);
  };

  const onLeave = () => {
    didLeave = true;
    cleanup();
  };

  const onVisibility = () => {
    if (document.hidden) onLeave();
  };

  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pagehide', onLeave, { once: true });
  window.addEventListener('blur', onLeave, { once: true });

  timerId = window.setTimeout(() => {
    cleanup();
    if (!didLeave && !document.hidden) {
      window.location.href = fallbackWebUrl;
    }
  }, 1200);

  window.location.href = appUrl;
}

function buildMailtoUrl(bccList, subject, body) {
  const bccStr = bccList.map((e) => encodeURIComponent(e)).join(',');
  return `mailto:?bcc=${bccStr}&subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

function renderMailModal() {
  const { candidates, invalidCount } = getMailCandidates();
  const selected = candidates.filter((c) => !state.mailExcludedEmails.has(c.normalized));
  const selectedEmails = selected.map((c) => c.email);
  const platform = getDevicePlatform();

  const invalidNote = invalidCount > 0 ? ` · ${invalidCount} geçersiz adres atlandı` : '';
  el.mailRecipientSummary.textContent =
    `${selected.length} / ${candidates.length} geçerli alıcı seçili${invalidNote}`;

  el.btnMailCopyAll.disabled = selectedEmails.length === 0;
  el.btnMailToggleList.textContent = state.mailListOpen
    ? 'Alıcı Listesini Gizle'
    : `Alıcıları Gör / Düzenle (${candidates.length})`;
  el.mailRecipientListWrap.hidden = !state.mailListOpen;

  // Render editable checklist
  clearNode(el.mailRecipientList);
  if (candidates.length === 0) {
    el.mailRecipientList.appendChild(
      makeEl('p', 'track-empty', 'Seçili kategori ve durumda geçerli e-posta bulunamadı.')
    );
  } else {
    for (const person of candidates) {
      const label = makeEl('label', 'mail-recipient-item');
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = !state.mailExcludedEmails.has(person.normalized);
      checkbox.addEventListener('change', () => {
        if (checkbox.checked) {
          state.mailExcludedEmails.delete(person.normalized);
        } else {
          state.mailExcludedEmails.add(person.normalized);
        }
        renderMailModal();
      });

      const meta = makeEl('div', 'mail-recipient-item__meta');
      meta.append(
        makeEl('strong', '', `${person.name} (${person.track})`),
        makeEl('span', 'mail-recipient-item__email', person.email)
      );
      label.append(checkbox, meta);
      el.mailRecipientList.appendChild(label);
    }
  }

  // Render 40-recipient BCC batch cards
  const subject = el.mailSubject.value;
  const body = el.mailBody.value;
  clearNode(el.mailBatchesContainer);

  let anyUrlTooLong = false;

  if (selectedEmails.length === 0) {
    el.mailBatchesContainer.appendChild(
      makeEl('p', 'mail-note', 'Gönderim grubu oluşturmak için en az bir geçerli alıcı seçin.')
    );
    el.mailLengthWarning.hidden = true;
    return;
  }

  for (let i = 0; i < selectedEmails.length; i += MAIL_BATCH_SIZE) {
    const batch = selectedEmails.slice(i, i + MAIL_BATCH_SIZE);
    const groupNum = Math.floor(i / MAIL_BATCH_SIZE) + 1;
    const startIdx = i + 1;
    const endIdx = i + batch.length;

    const gmailWebFullUrl = buildGmailComposeUrl(batch, subject, body);
    const mailtoFullUrl = buildMailtoUrl(batch, subject, body);
    const batchUrlTooLong =
      gmailWebFullUrl.length > MAIL_URL_WARN_LENGTH || mailtoFullUrl.length > MAIL_URL_WARN_LENGTH;
    if (batchUrlTooLong) {
      anyUrlTooLong = true;
    }

    const safeBody = batchUrlTooLong ? '' : body;
    const gmailWebUrl = batchUrlTooLong
      ? buildGmailComposeUrl(batch, subject, '')
      : gmailWebFullUrl;
    const mailtoUrl = batchUrlTooLong ? buildMailtoUrl(batch, subject, '') : mailtoFullUrl;

    const card = makeEl('div', 'mail-batch-card');
    card.appendChild(
      makeEl('div', 'mail-batch-card__info', `Grup ${groupNum}: ${startIdx}–${endIdx} (${batch.length} kişi)`)
    );

    const actions = makeEl('div', 'mail-batch-card__actions');

    if (platform === 'android') {
      const appLink = makeEl('a', 'btn btn--primary btn--sm btn-link', 'Gmail Uygulaması (BCC)');
      appLink.href = buildGmailAndroidIntentUrl(batch, subject, safeBody, gmailWebUrl);
      appLink.rel = 'noopener noreferrer';

      const webLink = makeEl('a', 'btn btn--secondary btn--sm btn-link', "Web'de Aç");
      webLink.href = gmailWebUrl;
      webLink.target = '_blank';
      webLink.rel = 'noopener noreferrer';

      actions.append(appLink, webLink);
    } else if (platform === 'ios') {
      const appBtn = makeEl('button', 'btn btn--primary btn--sm', 'Gmail Uygulaması (BCC)');
      appBtn.type = 'button';
      appBtn.addEventListener('click', () => {
        const iosAppUrl = buildGmailIosAppUrl(batch, subject, safeBody);
        openGmailIosWithFallback(iosAppUrl, gmailWebUrl);
      });

      const webLink = makeEl('a', 'btn btn--secondary btn--sm btn-link', "Web'de Aç");
      webLink.href = gmailWebUrl;
      webLink.target = '_blank';
      webLink.rel = 'noopener noreferrer';

      actions.append(appBtn, webLink);
    } else {
      const gmailLink = makeEl('a', 'btn btn--primary btn--sm btn-link', "Gmail'de Aç (BCC)");
      gmailLink.href = gmailWebUrl;
      gmailLink.target = '_blank';
      gmailLink.rel = 'noopener noreferrer';
      actions.appendChild(gmailLink);
    }

    const mailtoLink = makeEl('a', 'btn btn--secondary btn--sm btn-link', 'Mail Uygulaması (BCC)');
    mailtoLink.href = mailtoUrl;

    const copyBtn = makeEl('button', 'btn btn--secondary btn--sm', 'Bu Grubu Kopyala');
    copyBtn.type = 'button';
    copyBtn.addEventListener('click', () =>
      copyTextToClipboard(batch.join(', '), `Grup ${groupNum} e-postaları kopyalandı (${batch.length} kişi).`)
    );

    actions.append(mailtoLink, copyBtn);
    card.appendChild(actions);
    el.mailBatchesContainer.appendChild(card);
  }

  el.mailLengthWarning.hidden = !anyUrlTooLong;
}

function openMailModal(presetTrack = 'all', presetStatus = 'accepted') {
  el.mailTrackSelect.value =
    presetTrack === 'all' || TRACK_MAP[presetTrack] ? presetTrack : 'all';
  el.mailStatusSelect.value =
    presetStatus === 'all' || ALLOWED_STATUS_SET.has(presetStatus) ? presetStatus : 'accepted';

  if (presetStatus === 'waitlisted' || presetStatus === 'rejected' || presetStatus === 'accepted') {
    el.mailTemplateSelect.value = presetStatus;
  } else {
    el.mailTemplateSelect.value = 'custom';
  }
  applyMailTemplate(el.mailTemplateSelect.value);
  state.mailExcludedEmails.clear();
  state.mailListOpen = false;
  el.mailModal.hidden = false;
  renderMailModal();
  el.btnMailClose.focus();
}

function closeMailModal() {
  el.mailModal.hidden = true;
}

// ---------- Event Wiring ----------

el.loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!config) return;

  const email = el.loginEmail.value.trim();
  const password = el.loginPassword.value;

  if (!email || !password) {
    showBanner(el.loginError, 'Lütfen e-posta ve şifre alanlarını doldurun.');
    return;
  }

  showBanner(el.loginError, '');
  el.loginSubmit.disabled = true;
  el.loginSubmit.textContent = 'Doğrulanıyor...';

  try {
    await signIn(email, password);
    el.loginPassword.value = '';
    el.adminEmailBadge.textContent = state.session.email;
    showView('dashboard');
    await loadApplications({ append: false });
  } catch (err) {
    showBanner(
      el.loginError,
      err instanceof Error && err.message ? err.message : 'Giriş yapılamadı.'
    );
  } finally {
    el.loginSubmit.disabled = false;
    el.loginSubmit.textContent = 'Giriş Yap';
  }
});

el.btnRefresh.addEventListener('click', () => loadApplications({ append: false }));
el.btnBulkMail.addEventListener('click', () =>
  openMailModal(state.activeTrack, state.statusFilter === 'all' ? 'accepted' : state.statusFilter)
);
el.btnLogout.addEventListener('click', signOut);
el.btnLoadMore.addEventListener('click', () => loadApplications({ append: true }));

el.btnMailClose.addEventListener('click', closeMailModal);
el.mailModalBackdrop.addEventListener('click', closeMailModal);
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !el.mailModal.hidden) {
    closeMailModal();
  }
});

el.mailTrackSelect.addEventListener('change', () => {
  state.mailExcludedEmails.clear();
  renderMailModal();
});
el.mailStatusSelect.addEventListener('change', () => {
  state.mailExcludedEmails.clear();
  if (
    el.mailStatusSelect.value === 'accepted' ||
    el.mailStatusSelect.value === 'waitlisted' ||
    el.mailStatusSelect.value === 'rejected'
  ) {
    el.mailTemplateSelect.value = el.mailStatusSelect.value;
    applyMailTemplate(el.mailTemplateSelect.value);
  }
  renderMailModal();
});
el.mailTemplateSelect.addEventListener('change', () => {
  applyMailTemplate(el.mailTemplateSelect.value);
  renderMailModal();
});
el.mailSubject.addEventListener('input', renderMailModal);
el.mailBody.addEventListener('input', renderMailModal);

el.btnMailToggleList.addEventListener('click', () => {
  state.mailListOpen = !state.mailListOpen;
  renderMailModal();
});
el.btnMailSelectAll.addEventListener('click', () => {
  state.mailExcludedEmails.clear();
  renderMailModal();
});
el.btnMailClearAll.addEventListener('click', () => {
  const { candidates } = getMailCandidates();
  for (const c of candidates) state.mailExcludedEmails.add(c.normalized);
  renderMailModal();
});
el.btnMailCopyAll.addEventListener('click', () => {
  const { candidates } = getMailCandidates();
  const emails = candidates
    .filter((c) => !state.mailExcludedEmails.has(c.normalized))
    .map((c) => c.email);
  copyTextToClipboard(emails.join(', '), `${emails.length} e-posta adresi kopyalandı.`);
});
el.btnMailCopySubject.addEventListener('click', () =>
  copyTextToClipboard(el.mailSubject.value, 'Mail konusu kopyalandı.')
);
el.btnMailCopyBody.addEventListener('click', () =>
  copyTextToClipboard(el.mailBody.value, 'Mail metni kopyalandı.')
);

el.searchInput.addEventListener('input', () => {
  state.searchQuery = el.searchInput.value;
  renderDashboard();
});

el.statusFilter.addEventListener('change', () => {
  state.statusFilter = ALLOWED_STATUS_SET.has(el.statusFilter.value)
    ? el.statusFilter.value
    : 'all';
  renderDashboard();
});

el.sortSelect.addEventListener('change', () => {
  const allowedSorts = new Set(['newest', 'oldest', 'name']);
  state.sortBy = allowedSorts.has(el.sortSelect.value) ? el.sortSelect.value : 'newest';
  renderDashboard();
});

el.btnExpandToggle.addEventListener('click', () => {
  const filtered = getFilteredApplications();
  const visibleApps =
    state.activeTrack === 'all'
      ? filtered
      : filtered.filter((a) => a.application_type === state.activeTrack);

  const allOpen = visibleApps.every((a) => state.expandedIds.has(a.id));
  if (allOpen) {
    for (const a of visibleApps) state.expandedIds.delete(a.id);
    state.pendingDeleteId = null;
  } else {
    for (const a of visibleApps) state.expandedIds.add(a.id);
  }
  renderDashboard();
});

// Clear sensitive memory when leaving the page
window.addEventListener('beforeunload', () => {
  state.session = null;
});

// ---------- Boot ----------

if (!config) {
  showView('setup');
} else {
  showView('login');
}
