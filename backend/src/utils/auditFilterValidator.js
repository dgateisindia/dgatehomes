'use strict';

const AppError = require('./appError');

function invalid(field) {
  throw new AppError('Invalid ' + field + ' filter.', 400);
}

function optionalText(value, field, maxLength) {
  if (value === undefined || value === null) {
    return undefined;
  }

  if (typeof value !== 'string') {
    invalid(field);
  }

  if (/[\x00-\x1f\x7f]/.test(value)) {
    invalid(field);
  }

  const text = value.trim();

  if (!text) return undefined;

  if (text.length > maxLength) {
    invalid(field);
  }

  return text;
}

function alias(query, first, second, maxLength) {
  const a = optionalText(
    query[first], first, maxLength
  );

  const b = optionalText(
    query[second], second, maxLength
  );

  if (a && b && a !== b) {
    invalid(first);
  }

  return a || b;
}

function positiveInteger(value, field, fallback) {
  if (value === undefined || value === '') {
    return fallback;
  }

  if (
    typeof value !== 'number' &&
    typeof value !== 'string'
  ) {
    invalid(field);
  }

  if (!/^[1-9]\d*$/.test(String(value))) {
    invalid(field);
  }

  const number = Number(value);

  if (!Number.isSafeInteger(number)) {
    invalid(field);
  }

  return number;
}

function validateDate(value, field) {
  if (value === undefined) return undefined;

  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    invalid(field);
  }

  const year = Number(value.slice(0, 4));

  if (year < 1970 || year > 9998) {
    invalid(field);
  }

  const date = new Date(value + 'T00:00:00.000Z');

  if (
    !Number.isFinite(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value
  ) {
    invalid(field);
  }

  return value;
}

function normalizeEntityId(value) {
  if (value === undefined) return undefined;

  if (!/^[1-9]\d{0,19}$/.test(value)) {
    invalid('entity_id');
  }

  if (BigInt(value) > 18446744073709551615n) {
    invalid('entity_id');
  }

  return value;
}

function normalizeFilters(query = {}, kind) {
  if (
    !query ||
    typeof query !== 'object' ||
    Array.isArray(query)
  ) {
    invalid('query');
  }

  if (!['audit', 'security'].includes(kind)) {
    invalid('log type');
  }

  const filters = {
    clerkUserId: alias(
      query, 'clerk_user_id', 'clerkUserId', 255
    ),

    requestId: alias(
      query, 'request_id', 'requestId', 100
    ),

    startDate: validateDate(
      alias(query, 'start_date', 'startDate', 10),
      'start_date'
    ),

    endDate: validateDate(
      alias(query, 'end_date', 'endDate', 10),
      'end_date'
    ),

    page: positiveInteger(query.page, 'page', 1),

    limit: Math.min(
      100,
      positiveInteger(query.limit, 'limit', 25)
    )
  };

  if (
    filters.startDate &&
    filters.endDate &&
    filters.startDate > filters.endDate
  ) {
    invalid('date range');
  }

  if (kind === 'audit') {
    filters.action = optionalText(
      query.action, 'action', 100
    );

    filters.entityType = alias(
      query, 'entity_type', 'entityType', 100
    );

    filters.entityId = normalizeEntityId(
      alias(query, 'entity_id', 'entityId', 20)
    );
  } else {
    filters.eventType = alias(
      query, 'event_type', 'eventType', 120
    );

    filters.severity = optionalText(
      query.severity, 'severity', 10
    );

    if (
      filters.severity &&
      !['info', 'warning', 'critical'].includes(
        filters.severity
      )
    ) {
      invalid('severity');
    }
  }

  return filters;
}

module.exports = {
  normalizeFilters,
  validateDate
};
