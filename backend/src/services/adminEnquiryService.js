const AppError = require('../utils/appError');
const adminEnquiryRepository = require('../repositories/adminEnquiryRepository');

const VALID_STATUSES = ['new', 'contacted', 'in_progress', 'closed'];

function validatePayload(payload) {
  if (
    !payload ||
    typeof payload !== 'object' ||
    Array.isArray(payload)
  ) {
    throw new AppError('Invalid request payload.', 400);
  }
}

function readNote(payload, max = 2000, required = false) {
  validatePayload(payload);

  if (payload.note == null) {
    if (required) {
      throw new AppError('Note content is required.', 400);
    }

    return null;
  }

  if (typeof payload.note !== 'string') {
    throw new AppError('Note must be a string.', 400);
  }

  const note = payload.note.trim();

  if (!note && required) {
    throw new AppError('Note content is required.', 400);
  }

  if ([...note].length > max) {
    throw new AppError('Note exceeds maximum length.', 400);
  }

  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(note)) {
    throw new AppError('Note contains unsupported characters.', 400);
  }

  return note || null;
}

function validateActor(adminContext) {
  const id = adminContext?.clerkUserId;

  if (
    typeof id !== 'string' ||
    !/^user_[A-Za-z0-9]+$/.test(id) ||
    id.length > 255
  ) {
    throw new AppError('Authenticated administrator required.', 403);
  }
}

function requireUpdated(result) {
  if (!result) {
    throw new AppError('Enquiry not found.', 404);
  }

  return result;
}

/**
 * Validates and converts an enquiry ID parameter into a positive integer.
 */
function parseEnquiryId(rawId) {
  const validType =
    typeof rawId === 'number' ||
    (
      typeof rawId === 'string' &&
      /^[1-9][0-9]*$/.test(rawId)
    );

  const id = Number(rawId);

  if (!validType || !Number.isSafeInteger(id) || id < 1) {
    throw new AppError(
      'Enquiry ID must be a valid positive safe integer.',
      400
    );
  }

  return id;
}

/**
 * Converts a Date object or valid date/time string into a MySQL-compatible 'YYYY-MM-DD HH:mm:ss' string.
 */
function toMysqlDatetimeString(input) {
  if (typeof input !== 'string') {
    throw new AppError('Invalid date/time format.', 400);
  }

  const value = input.trim();

  const match = value.match(
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})?$/
  );

  if (!match) {
    throw new AppError('Invalid date/time format.', 400);
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6] || 0);

  const check = new Date(
    Date.UTC(year, month - 1, day, hour, minute, second)
  );

  if (
    year < 1000 ||
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day ||
    hour > 23 ||
    minute > 59 ||
    second > 59
  ) {
    throw new AppError('Invalid calendar date/time.', 400);
  }

  const parsed = new Date(value);

  if (Number.isNaN(parsed.getTime())) {
    throw new AppError('Invalid date/time format.', 400);
  }

  return parsed.toISOString().slice(0, 19).replace('T', ' ');
}

/**
 * Retrieves paginated enquiries with filters.
 */
async function listEnquiries(queryParams = {}) {
  const page = Math.max(1, parseInt(queryParams.page, 10) || 1);
  const limit = Math.min(50, Math.max(1, parseInt(queryParams.limit, 10) || 15));

  let status = queryParams.status ? String(queryParams.status).trim() : '';
  if (status && !VALID_STATUSES.includes(status)) {
    throw new AppError(`Invalid status filter "${status}". Allowed values: ${VALID_STATUSES.join(', ')}.`, 400);
  }

  const sort = queryParams.sort === 'next_follow_up' ? 'next_follow_up' : 'newest';

  let propertyId = null;
  if (queryParams.property_id) {
    propertyId = Number(queryParams.property_id);
    if (!Number.isInteger(propertyId) || propertyId < 1) {
      throw new AppError('property_id filter must be a positive integer.', 400);
    }
  }

  // Validate date range format YYYY-MM-DD if provided
  let dateFrom = queryParams.date_from ? String(queryParams.date_from).trim() : '';
  let dateTo = queryParams.date_to ? String(queryParams.date_to).trim() : '';

  if (dateFrom && !/^\d{4}-\d{2}-\d{2}$/.test(dateFrom)) {
    throw new AppError('date_from must be in YYYY-MM-DD format.', 400);
  }
  if (dateTo && !/^\d{4}-\d{2}-\d{2}$/.test(dateTo)) {
    throw new AppError('date_to must be in YYYY-MM-DD format.', 400);
  }

  return adminEnquiryRepository.findAdminEnquiries({
    search: queryParams.search ? String(queryParams.search).trim() : '',
    status,
    assigned_to: queryParams.assigned_to ? String(queryParams.assigned_to).trim() : '',
    property_id: propertyId,
    date_from: dateFrom,
    date_to: dateTo,
    sort,
    page,
    limit,
  });
}

/**
 * Retrieves single enquiry details, property summary, assigned admin, and activity timeline.
 */
async function getEnquiryById(rawId) {
  const enquiryId = parseEnquiryId(rawId);
  const result = await adminEnquiryRepository.findAdminEnquiryById(enquiryId);

  if (!result) {
    throw new AppError('Enquiry not found.', 404);
  }

  return result;
}

/**
 * Updates an enquiry's status in an atomic MySQL transaction with activity logging.
 */
async function updateEnquiryStatus(rawId, payload = {}, adminContext) {
  validatePayload(payload);
  validateActor(adminContext);
  const enquiryId = parseEnquiryId(rawId);

  const newStatus = typeof payload.status === 'string' ? payload.status.trim() : '';
  if (!VALID_STATUSES.includes(newStatus)) {
    throw new AppError(`Invalid status "${newStatus}". Allowed values: ${VALID_STATUSES.join(', ')}.`, 400);
  }

  const note = readNote(payload);
  if (note && note.length > 2000) {
    throw new AppError('Status update note must not exceed 2000 characters.', 400);
  }

  // Verify enquiry exists
  const existing = await adminEnquiryRepository.findAdminEnquiryById(enquiryId);
  if (!existing) {
    throw new AppError('Enquiry not found.', 404);
  }

  const updated = await adminEnquiryRepository.updateEnquiryStatusTransaction(
    enquiryId,
    newStatus,
    note,
    adminContext
  );

  return requireUpdated(updated);
}

/**
 * Assigns an enquiry to an active administrator in an atomic MySQL transaction.
 */
async function assignEnquiry(rawId, payload = {}, adminContext) {
  validatePayload(payload);
  validateActor(adminContext);
  const enquiryId = parseEnquiryId(rawId);

  const targetClerkUserId =
    typeof payload.assigned_to_clerk_user_id === 'string'
      ? payload.assigned_to_clerk_user_id
      : '';

  if (
    !/^user_[A-Za-z0-9]+$/.test(targetClerkUserId) ||
    targetClerkUserId.length > 255
  ) {
    throw new AppError('Invalid administrator identity.', 400);
  }

  if (!targetClerkUserId) {
    throw new AppError('assigned_to_clerk_user_id is required.', 400);
  }

  // Verify target admin exists and is active in admin_profiles
  const targetAdmin = adminContext.idempotencyKey != null
    ? { clerk_user_id: targetClerkUserId }
    : await adminEnquiryRepository.findAdminByClerkUserId(targetClerkUserId);

  if (adminContext.idempotencyKey == null &&
      (!targetAdmin || !targetAdmin.is_active)) {
    throw new AppError('The specified administrator does not exist or is inactive.', 400);
  }

  // Verify enquiry exists
  const existing = await adminEnquiryRepository.findAdminEnquiryById(enquiryId);
  if (!existing) {
    throw new AppError('Enquiry not found.', 404);
  }

  const note = readNote(payload);
  if (note && note.length > 1000) {
    throw new AppError('Assignment note must not exceed 1000 characters.', 400);
  }

  const updated = await adminEnquiryRepository.assignEnquiryTransaction(
    enquiryId,
    targetAdmin,
    note,
    adminContext
  );

  return requireUpdated(updated);
}

/**
 * Schedules a follow-up for an enquiry in an atomic MySQL transaction.
 */
async function addEnquiryFollowUp(rawId, payload = {}, adminContext) {
  validatePayload(payload);
  validateActor(adminContext);
  const enquiryId = parseEnquiryId(rawId);

  if (!payload.next_follow_up_at) {
    throw new AppError('next_follow_up_at is required for scheduling a follow-up.', 400);
  }

  const mysqlDatetime = toMysqlDatetimeString(payload.next_follow_up_at);

  const note = readNote(payload);
  if (note && note.length > 2000) {
    throw new AppError('Follow-up note must not exceed 2000 characters.', 400);
  }

  // Verify enquiry exists
  const existing = await adminEnquiryRepository.findAdminEnquiryById(enquiryId);
  if (!existing) {
    throw new AppError('Enquiry not found.', 404);
  }

  const updated = await adminEnquiryRepository.addFollowUpTransaction(
    enquiryId,
    mysqlDatetime,
    note,
    adminContext
  );

  return requireUpdated(updated);
}

/**
 * Adds an internal note to an enquiry in an atomic MySQL transaction.
 */
async function addEnquiryNote(rawId, payload = {}, adminContext) {
  validatePayload(payload);
  validateActor(adminContext);
  const enquiryId = parseEnquiryId(rawId);

  const note = readNote(payload, 2000, true);
  if (!note) {
    throw new AppError('Note content is required.', 400);
  }
  if (note.length > 2000) {
    throw new AppError('Note content must not exceed 2000 characters.', 400);
  }

  // Verify enquiry exists
  const existing = await adminEnquiryRepository.findAdminEnquiryById(enquiryId);
  if (!existing) {
    throw new AppError('Enquiry not found.', 404);
  }

  const updated = await adminEnquiryRepository.addNoteTransaction(
    enquiryId,
    note,
    adminContext
  );

  return requireUpdated(updated);
}

/**
 * Returns active administrators for dropdown assignment selectors.
 */
async function listActiveAdmins() {
  return adminEnquiryRepository.findActiveAdmins();
}

module.exports = {
  listEnquiries,
  getEnquiryById,
  updateEnquiryStatus,
  assignEnquiry,
  addEnquiryFollowUp,
  addEnquiryNote,
  listActiveAdmins,
};
