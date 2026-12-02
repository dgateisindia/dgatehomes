
const METRICS = [
  'totalProperties',
  'publishedProperties',
  'publishedStatusProperties',
  'expiredPublishedProperties',
  'draftProperties',
  'archivedProperties',
  'featuredProperties',
  'propertiesPublishedThisMonth',
  'totalEnquiries',
  'newEnquiries',
  'contactedEnquiries',
  'inProgressEnquiries',
  'closedEnquiries',
  'overdueFollowUps',
  'enquiriesToday',
  'enquiriesThisWeek'
];

const PROPERTY_STATUSES = [
  'draft',
  'published',
  'archived'
];

const ENQUIRY_STATUSES = [
  'new',
  'contacted',
  'in_progress',
  'closed'
];

function validIdentity(value) {
  return (
    (
      typeof value === 'string' ||
      (
        typeof value === 'number' &&
        Number.isSafeInteger(value)
      )
    ) &&
    /^[1-9][0-9]*$/.test(String(value))
  );
}

function validateRows(value, name) {

  if (!Array.isArray(value) || value.length > 5) {
    throw new Error('Invalid dashboard list: ' + name);
  }

  const seen = new Set();

  for (const item of value) {

    if (
      !item ||
      typeof item !== 'object' ||
      !validIdentity(item.id) ||
      seen.has(String(item.id))
    ) {
      throw new Error('Invalid dashboard record: ' + name);
    }

    seen.add(String(item.id));
  }

  return value;
}

export function getDashboardPropertyStatus(property) {

  if (!property) return 'unknown';

  if (property.status === 'published' && property.isExpired === true) {
    return 'expired';
  }

  return PROPERTY_STATUSES.includes(property.status)
    ? property.status
    : 'unknown';
}

export function validateDashboardSummary(response) {

  if (
    !response ||
    response.success !== true ||
    !response.data ||
    typeof response.data !== 'object'
  ) {
    throw new Error('Unable to load valid dashboard data.');
  }

  const data = response.data;
  const summary = data.summary;

  if (!summary || typeof summary !== 'object') {
    throw new Error('Dashboard metrics are unavailable.');
  }

  for (const key of METRICS) {

    if (
      !Number.isSafeInteger(summary[key]) ||
      summary[key] < 0
    ) {
      throw new Error('Invalid dashboard metric: ' + key);
    }
  }

  if (
    summary.totalProperties !==
      summary.publishedStatusProperties +
      summary.draftProperties +
      summary.archivedProperties ||

    summary.publishedStatusProperties !==
      summary.publishedProperties +
      summary.expiredPublishedProperties ||

    summary.featuredProperties >
      summary.publishedProperties ||

    summary.propertiesPublishedThisMonth >
      summary.totalProperties ||

    summary.totalEnquiries !==
      summary.newEnquiries +
      summary.contactedEnquiries +
      summary.inProgressEnquiries +
      summary.closedEnquiries ||

    summary.overdueFollowUps >
      summary.totalEnquiries - summary.closedEnquiries ||

    summary.enquiriesToday >
      summary.enquiriesThisWeek ||

    summary.enquiriesThisWeek >
      summary.totalEnquiries
  ) {
    throw new Error('Dashboard metrics do not reconcile.');
  }

  if (
    typeof data.asOf !== 'string' ||
    !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(data.asOf)
  ) {
    throw new Error('Invalid dashboard reporting timestamp.');
  }

  const properties = validateRows(
    data.recentProperties,
    'recentProperties'
  );

  const enquiries = validateRows(
    data.recentEnquiries,
    'recentEnquiries'
  );

  const followUps = validateRows(
    data.upcomingFollowUps,
    'upcomingFollowUps'
  );

  for (const item of properties) {

    if (
      !PROPERTY_STATUSES.includes(item.status) ||
      typeof item.isExpired !== 'boolean' ||
      typeof item.isPubliclyVisible !== 'boolean' ||

      item.isPubliclyVisible !== (
        item.status === 'published' && !item.isExpired
      ) ||

      (item.status !== 'published' && item.isExpired)
    ) {
      throw new Error('Invalid recent property visibility.');
    }
  }

  for (const item of enquiries) {

    if (!ENQUIRY_STATUSES.includes(item.status)) {
      throw new Error('Invalid recent enquiry status.');
    }
  }

  for (const item of followUps) {

    if (
      !ENQUIRY_STATUSES.includes(item.status) ||
      item.status === 'closed' ||
      typeof item.isOverdue !== 'boolean' ||
      !item.nextFollowUpAt
    ) {
      throw new Error('Invalid pending follow-up record.');
    }
  }

  return data;
}
