const clean = value => String(value ?? '').trim();

const slugify = value => clean(value)
  .toLowerCase()
  .replace(/[^a-z0-9 -]/g, '')
  .replace(/[ -]+/g, '-')
  .replace(/^-+|-+$/g, '');

function validDate(value) {
  if (!value) return true;

  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(value)) {
    return false;
  }

  const date = new Date(value + 'T00:00:00Z');

  return Number.isFinite(date.getTime()) &&
    Number(value.slice(0, 4)) >= 1000 &&
    date.toISOString().slice(0, 10) === value;
}

export function validateMasterData(kind, values = {}) {
  const errors = {};
  const name = clean(values.name);

  if (kind === 'unitType') {
    const integer = (value, max) =>
      /^[0-9]+$/.test(value) &&
      Number.isSafeInteger(Number(value)) &&
      Number(value) <= max;

    const decimal = (value, min, max) =>
      /^[0-9]+(?:[.][0-9]{1,2})?$/.test(value) &&
      Number.isFinite(Number(value)) &&
      Number(value) >= min &&
      Number(value) <= max;

    if (name.length < 2 || name.length > 120) {
      errors.name = 'Enter a name between 2 and 120 characters.';
    }

    for (const field of ['bedrooms', 'bathrooms']) {
      const value = clean(values[field]);

      if (value && !integer(value, 100)) {
        errors[field] = 'Enter a whole number between 0 and 100.';
      }
    }

    if (!decimal(clean(values.area), 0.01, 9999999999.99)) {
      errors.area = 'Enter a positive area with up to 2 decimal places.';
    }

    if (
      !['sqft', 'sqm', 'acre', 'gunta']
        .includes(clean(values.area_unit))
    ) {
      errors.area_unit = 'Please select a valid area unit.';
    }

    const price = clean(values.base_price);

    if (price && !decimal(price, 0, 9999999999999.99)) {
      errors.base_price =
        'Enter a non-negative price with up to 2 decimal places.';
    }

    const total = clean(values.units_total);
    const available = clean(values.units_available);

    for (const field of ['units_total', 'units_available']) {
      const value = clean(values[field]);

      if (value && !integer(value, 4294967295)) {
        errors[field] = 'Enter a valid non-negative whole number.';
      }
    }

    if (
      total &&
      available &&
      !errors.units_total &&
      !errors.units_available &&
      Number(available) > Number(total)
    ) {
      errors.units_available =
        'Available units cannot exceed total units (' + total + ').';
    }

    if (!validDate(clean(values.possession_date))) {
      errors.possession_date = 'Enter a valid possession date.';
    }

    return errors;
  }

  if (kind === 'enquiryAssign') {
    if (!clean(values.assigned_to_clerk_user_id)) {
      errors.assigned_to_clerk_user_id =
        'Please select an active administrator.';
    }

    if (clean(values.note).length > 1000) {
      errors.note = 'Assignment note must not exceed 1000 characters.';
    }

    return errors;
  }

  if (kind === 'enquiryFollowUp') {
    const value = clean(values.next_follow_up_at);

    const valid =
      /^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}(?::[0-9]{2})?$/
        .test(value) &&
      validDate(value.slice(0, 10)) &&
      Number(value.slice(11, 13)) <= 23 &&
      Number(value.slice(14, 16)) <= 59 &&
      (value.length < 19 || Number(value.slice(17, 19)) <= 59) &&
      Number.isFinite(new Date(value).getTime());

    if (!valid) {
      errors.next_follow_up_at =
        'Please enter a valid follow-up date and time.';
    }

    if (clean(values.note).length > 2000) {
      errors.note = 'Follow-up note must not exceed 2000 characters.';
    }

    return errors;
  }

  if (kind === 'enquiryNote') {
    const content = clean(values.content);

    if (!content) {
      errors.content = 'Enter an internal CRM note.';
    } else if (content.length > 2000) {
      errors.content = 'Note must not exceed 2000 characters.';
    }

    return errors;
  }

  if (kind === 'enquiryStatus') {
    if (clean(values.note).length > 2000) {
      errors.note = 'Transition note must not exceed 2000 characters.';
    }

    return errors;
  }


  const nameMax = kind === 'amenity'
    ? 150
    : kind === 'project'
    ? 200
    : 120;

  if (name.length < 2 || name.length > nameMax) {
    errors.name =
      'Enter a name between 2 and ' + nameMax + ' characters.';
  }

  if (kind !== 'project') {
    const slug = clean(values.slug);
    const generatedSlug = slugify(slug || name);
    const slugMax = kind === 'amenity' ? 160 : 140;

    if (
      (slug || name) &&
      (!generatedSlug || generatedSlug.length > slugMax)
    ) {
      errors.slug =
        'Enter a valid slug using letters, numbers or hyphens.';
    }

    const sortOrder = clean(values.sort_order);

    if (
      sortOrder &&
      (
        !/^[0-9]+$/.test(sortOrder) ||
        !Number.isSafeInteger(Number(sortOrder)) ||
        Number(sortOrder) > 4294967295
      )
    ) {
      errors.sort_order =
        'Enter a non-negative whole number within the supported range.';
    }
  }

  if (kind === 'amenity') {
    if (clean(values.category).length > 100) {
      errors.category = 'Category must not exceed 100 characters.';
    }

    if (clean(values.icon_key).length > 100) {
      errors.icon_key = 'Icon key must not exceed 100 characters.';
    }
  }

  if (kind === 'propertyType') {
    if (
      !['residential', 'commercial', 'land']
        .includes(clean(values.segment))
    ) {
      errors.segment = 'Please select a valid property segment.';
    }
  }

  if (kind === 'project') {
    const location = clean(values.location);
    const launch = clean(values.launch_date);
    const possession = clean(values.possession_date);

    if (location.length < 2 || location.length > 150) {
      errors.location =
        'Enter a location between 2 and 150 characters.';
    }

    if (clean(values.address).length > 500) {
      errors.address = 'Address must not exceed 500 characters.';
    }

    if (
      new TextEncoder().encode(clean(values.description)).length
        > 65535
    ) {
      errors.description = 'Description exceeds the supported size.';
    }

    if (
      !['draft', 'published', 'archived']
        .includes(clean(values.status))
    ) {
      errors.status = 'Please select a valid project status.';
    }

    if (!validDate(launch)) {
      errors.launch_date = 'Enter a valid launch date.';
    }

    if (!validDate(possession)) {
      errors.possession_date = 'Enter a valid possession date.';
    }

    if (
      launch && possession &&
      validDate(launch) && validDate(possession) &&
      possession < launch
    ) {
      errors.possession_date =
        'Possession date cannot be earlier than launch date.';
    }
  }

  return errors;
}
