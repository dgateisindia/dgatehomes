
export function normalizeMasterList(response, label) {
  if (
    !response ||
    response.success !== true ||
    !Array.isArray(response.data)
  ) {
    throw new Error(label + ' response is invalid.');
  }

  const seen = new Set();

  return response.data.map(record => {
    if (
      !record ||
      typeof record !== 'object' ||
      !/^[1-9][0-9]*$/.test(String(record.id)) ||
      !Number.isSafeInteger(Number(record.id)) ||
      typeof record.name !== 'string' ||
      !record.name.trim()
    ) {
      throw new Error(label + ' contains an invalid record.');
    }

    const id = Number(record.id);

    if (seen.has(id)) {
      throw new Error(label + ' contains duplicate identifiers.');
    }

    seen.add(id);

    let active;

    if (
      record.is_active === true ||
      record.is_active === 1 ||
      record.is_active === '1'
    ) {
      active = true;
    } else if (
      record.is_active === false ||
      record.is_active === 0 ||
      record.is_active === '0'
    ) {
      active = false;
    } else {
      throw new Error(label + ' contains an invalid activation state.');
    }

    return {
      ...record,
      id,
      is_active: active
    };
  });
}

export function buildMasterOptions(
  records,
  linkedIds = [],
  label = 'Master data'
) {
  if (
    !Array.isArray(records) ||
    !Array.isArray(linkedIds)
  ) {
    throw new Error(label + ' is invalid.');
  }

  const linked = new Set(linkedIds.map(value => {
    if (
      !/^[1-9][0-9]*$/.test(String(value)) ||
      !Number.isSafeInteger(Number(value))
    ) {
      throw new Error(label + ' has an invalid linked identifier.');
    }

    return Number(value);
  }));

  const available = new Set(records.map(record => record.id));

  for (const id of linked) {
    if (!available.has(id)) {
      throw new Error(
        label + ' is missing an existing association. Reload the form.'
      );
    }
  }

  return records
    .filter(record => record.is_active || linked.has(record.id))
    .map(record => ({
      ...record,
      historicalInactive:
        !record.is_active && linked.has(record.id)
    }));
}

export function selectAllActiveAmenities(
  options,
  selectedIds = []
) {
  const selected = new Set(selectedIds.map(Number));

  return options
    .filter(option =>
      option.is_active ||
      (
        option.historicalInactive &&
        selected.has(option.id)
      )
    )
    .map(option => option.id);
}

export function masterOptionLabel(record) {
  return record.historicalInactive
    ? record.name + ' (Inactive - Existing association)'
    : record.name;
}
