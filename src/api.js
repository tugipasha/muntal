// MUNTAL — Normalized application payload builders
// Legacy Google Sheets / Apps Script integration has been removed.

export const ALLOWED_APPLICATION_TYPES = Object.freeze([
  'delegate',
  'delegation',
  'chairboard',
  'administrative',
  'press',
]);

const ALLOWED_TYPE_SET = new Set(ALLOWED_APPLICATION_TYPES);

const MAX_SHORT_TEXT = 200;
const MAX_LONG_TEXT = 4000;

function clampStr(value, maxLength = MAX_SHORT_TEXT) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLength);
}

const DEFAULT_SUPABASE_URL = 'https://bqepkzshsmckmrxkzvxp.supabase.co';
const DEFAULT_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_KetxO9-KVANS3QTOVrJxwQ_JGjWgcd0';

const SUPABASE_URL_RAW =
  (typeof import.meta !== 'undefined' && import.meta.env
    ? String(import.meta.env.VITE_SUPABASE_URL || '').trim()
    : '') || DEFAULT_SUPABASE_URL;
const SUPABASE_ANON_KEY =
  (typeof import.meta !== 'undefined' && import.meta.env
    ? String(import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim()
    : '') || DEFAULT_SUPABASE_PUBLISHABLE_KEY;

function getValidatedSupabaseEndpoint() {
  if (!SUPABASE_URL_RAW || !SUPABASE_ANON_KEY) {
    throw new Error('Applications backend is not configured yet. Please try again shortly.');
  }
  let parsed;
  try {
    parsed = new URL(SUPABASE_URL_RAW);
  } catch {
    throw new Error('Invalid applications endpoint configuration.');
  }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
    throw new Error('Applications endpoint must use HTTPS.');
  }
  const basePath = parsed.pathname.replace(/\/rest\/v1\/?$/i, '').replace(/\/+$/, '');
  return `${parsed.origin}${basePath}/rest/v1/applications`;
}

/**
 * Submits a normalized application payload directly to Supabase (INSERT-only via RLS).
 * Uses `Prefer: return=minimal` so anonymous callers never read back stored PII.
 *
 * @param {Object} data - buildApplicationPayload output
 * @returns {Promise<{success: boolean}>}
 */
export async function submitApplication(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('Invalid payload: data object is required.');
  }
  if (!ALLOWED_TYPE_SET.has(data.application_type)) {
    throw new Error('Invalid or unsupported application type.');
  }

  const endpoint = getValidatedSupabaseEndpoint();
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 12000);

  const headers = {
    'Content-Type': 'application/json',
    apikey: SUPABASE_ANON_KEY,
    Prefer: 'return=minimal',
  };
  if (SUPABASE_ANON_KEY.split('.').length === 3) {
    headers.Authorization = `Bearer ${SUPABASE_ANON_KEY}`;
  }

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      credentials: 'omit',
      cache: 'no-store',
      signal: controller.signal,
      headers,
      body: JSON.stringify({
        application_type: data.application_type,
        payload: data,
      }),
    });

    if (!response.ok) {
      throw new Error('Your application could not be saved. Please check your answers and try again.');
    }

    return { success: true };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('Request timed out. Please check your connection and try again.');
    }
    throw err instanceof Error ? err : new Error('Network error while submitting application.');
  } finally {
    clearTimeout(timeoutId);
  }
}

export function buildDelegatePayload(formData = {}) {
  return {
    application_type: 'delegate',
    name_surname: clampStr(formData.name_surname),
    email: clampStr(formData.email),
    phone: clampStr(formData.phone, 50),
    date_of_birth: clampStr(formData.date_of_birth, 30),
    school: clampStr(formData.school),
    grade: clampStr(formData.grade, 60),
    experiences: clampStr(formData.experiences, MAX_LONG_TEXT),
    first_committee_preference: clampStr(formData.first_committee_preference, 60),
    second_committee_preference: clampStr(formData.second_committee_preference, 60),
    third_committee_preference: clampStr(formData.third_committee_preference, 60),
    motivation_letter: clampStr(formData.motivation_letter, MAX_LONG_TEXT),
    references: clampStr(formData.references, MAX_LONG_TEXT),
  };
}

export function buildDelegationPayload(formData = {}) {
  return {
    application_type: 'delegation',
    head_delegate_full_name: clampStr(formData.head_delegate_full_name),
    head_delegate_email: clampStr(formData.head_delegate_email),
    head_delegate_phone: clampStr(formData.head_delegate_phone, 50),
    head_delegate_date_of_birth: clampStr(formData.head_delegate_date_of_birth, 30),
    first_committee_preference: clampStr(formData.first_committee_preference, 60),
    second_committee_preference: clampStr(formData.second_committee_preference, 60),
    third_committee_preference: clampStr(formData.third_committee_preference, 60),
    experiences: clampStr(formData.experiences, MAX_LONG_TEXT),
    additional_info: clampStr(formData.additional_info, MAX_LONG_TEXT),
    references: clampStr(formData.references, MAX_LONG_TEXT),
  };
}

export function buildAdministrativePayload(formData = {}) {
  return {
    application_type: 'administrative',
    full_name: clampStr(formData.full_name),
    gender: clampStr(formData.gender, 60),
    email: clampStr(formData.email),
    phone: clampStr(formData.phone, 50),
    date_of_birth: clampStr(formData.date_of_birth, 30),
    school_name: clampStr(formData.school_name),
    grade_level: clampStr(formData.grade_level, 60),
    chair_or_delegate_problem_response: clampStr(formData.chair_or_delegate_problem_response, MAX_LONG_TEXT),
    can_stay_until_late_hours: clampStr(formData.can_stay_until_late_hours, 120),
    experiences: clampStr(formData.experiences, MAX_LONG_TEXT),
    motivation_letter: clampStr(formData.motivation_letter, MAX_LONG_TEXT),
    additional_info: clampStr(formData.additional_info, MAX_LONG_TEXT),
  };
}

export function buildPressPayload(formData = {}) {
  return {
    application_type: 'press',
    full_name: clampStr(formData.full_name),
    gender: clampStr(formData.gender, 60),
    email: clampStr(formData.email),
    phone: clampStr(formData.phone, 50),
    id_address: clampStr(formData.id_address, 100),
    birthday: clampStr(formData.birthday, 30),
    school_name: clampStr(formData.school_name),
    grade: clampStr(formData.grade, 60),
    lens_information: clampStr(formData.lens_information, MAX_LONG_TEXT),
    camera_model: clampStr(formData.camera_model),
    past_experiences: clampStr(formData.past_experiences, MAX_LONG_TEXT),
    reference: clampStr(formData.reference, MAX_LONG_TEXT),
    additional_info: clampStr(formData.additional_info, MAX_LONG_TEXT),
  };
}

export function buildChairboardPayload(formData = {}) {
  return {
    application_type: 'chairboard',
    full_name: clampStr(formData.full_name),
    email: clampStr(formData.email),
    phone: clampStr(formData.phone, 50),
    date_of_birth: clampStr(formData.date_of_birth, 30),
    school_name: clampStr(formData.school_name),
    grade_level: clampStr(formData.grade_level, 60),
    preferred_role: clampStr(formData.preferred_role, 80),
    first_committee_preference: clampStr(formData.first_committee_preference, 60),
    second_committee_preference: clampStr(formData.second_committee_preference, 60),
    third_committee_preference: clampStr(formData.third_committee_preference, 60),
    experiences: clampStr(formData.experiences, MAX_LONG_TEXT),
    chairing_style: clampStr(formData.chairing_style, MAX_LONG_TEXT),
    motivation_letter: clampStr(formData.motivation_letter, MAX_LONG_TEXT),
    references: clampStr(formData.references, MAX_LONG_TEXT),
  };
}

export function buildApplicationPayload(trackKey, formData) {
  switch (trackKey) {
    case 'delegate':
      return buildDelegatePayload(formData);
    case 'chairboard':
      return buildChairboardPayload(formData);
    case 'delegation':
      return buildDelegationPayload(formData);
    case 'admin':
    case 'administrative':
      return buildAdministrativePayload(formData);
    case 'press':
      return buildPressPayload(formData);
    default:
      throw new Error(`Unknown application track: "${trackKey}"`);
  }
}
