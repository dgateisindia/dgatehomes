
const AppError = require('./appError');

function parsePositive(value, label, maximum) {
  if (
    !['string', 'number'].includes(typeof value) ||
    !/^[1-9][0-9]*$/.test(String(value))
  ) {
    throw new AppError('Invalid ' + label + '.', 400);
  }

  const number = Number(value);

  if (
    !Number.isSafeInteger(number) ||
    number > maximum
  ) {
    throw new AppError(
      label + ' exceeds the allowed limit.',
      400
    );
  }

  return number;
}

function parseMasterPagination(filters = {}) {
  if (
    filters.page === undefined &&
    filters.limit === undefined
  ) {
    return null;
  }

  const page = parsePositive(
    filters.page === undefined ? 1 : filters.page,
    'page',
    100000
  );

  const limit = parsePositive(
    filters.limit === undefined ? 25 : filters.limit,
    'limit',
    100
  );

  return {
    page,
    limit,
    offset: (page - 1) * limit
  };
}

async function queryMasterPage(
  connection, sql, params, filters
) {
  const pagination = parseMasterPagination(filters);

  if (!pagination) {
    const [rows] = await connection.query(sql, params);

    return {
      rows,
      pagination: null
    };
  }

  const [rows] = await connection.query(
    sql + ' LIMIT ? OFFSET ?',
    [
      ...params,
      pagination.limit + 1,
      pagination.offset
    ]
  );

  const hasNext = rows.length > pagination.limit;

  return {
    rows: rows.slice(0, pagination.limit),
    pagination: {
      page: pagination.page,
      limit: pagination.limit,
      hasNext,
      hasPrevious: pagination.page > 1
    }
  };
}

function formatMasterPage(records, pagination) {
  return pagination
    ? { data: records, pagination }
    : records;
}

module.exports = {
  parseMasterPagination,
  queryMasterPage,
  formatMasterPage
};
