
const AppError = require('./appError');

const RULES = {
  amenities: {
    master: 'amenities',
    mapping: 'property_amenities',
    column: 'amenity_id'
  },
  tags: {
    master: 'property_tags',
    mapping: 'property_tag_mappings',
    column: 'tag_id'
  }
};

function normalizeId(value) {
  const id = String(value);

  if (
    !/^[1-9][0-9]*$/.test(id) ||
    !Number.isSafeInteger(Number(id))
  ) {
    throw new AppError('Invalid master record identifier.', 400);
  }

  return id;
}

async function prepareAssociation(
  connection, kind, propertyId, desiredIds
) {
  const rule = RULES[kind];

  if (!rule || !Array.isArray(desiredIds)) {
    throw new AppError('Invalid association payload.', 400);
  }

  const desired = desiredIds.map(normalizeId);
  const desiredSet = new Set(desired);

  if (desired.length !== desiredSet.size) {
    throw new AppError('Duplicate association identifiers.', 400);
  }

  let existing = [];

  if (propertyId !== null) {
    const [rows] = await connection.query(
      'SELECT ' + rule.column + ' AS id FROM ' +
      rule.mapping +
      ' WHERE property_id = ? FOR UPDATE',
      [propertyId]
    );

    existing = rows.map(row => normalizeId(row.id));
  }

  const existingSet = new Set(existing);

  if (desired.length > 0) {
    const placeholders = desired.map(() => '?').join(',');

    const [rows] = await connection.query(
      'SELECT id, is_active FROM ' + rule.master +
      ' WHERE id IN (' + placeholders + ')' +
      ' ORDER BY id FOR UPDATE',
      desired
    );

    const records = new Map(
      rows.map(row => [normalizeId(row.id), row])
    );

    for (const id of desired) {
      const record = records.get(id);

      if (!record) {
        throw new AppError(
          'Unknown ' + kind + ' identifier: ' + id,
          400
        );
      }

      if (
        Number(record.is_active) !== 1 &&
        !existingSet.has(id)
      ) {
        throw new AppError(
          'Cannot add inactive ' + kind + ': ' + id,
          409
        );
      }
    }
  }

  return {
    kind,
    add: desired.filter(id => !existingSet.has(id)),
    remove: existing.filter(id => !desiredSet.has(id))
  };
}

async function applyAssociation(
  connection, propertyId, changes
) {
  const rule = RULES[changes.kind];

  if (!rule) {
    throw new AppError('Invalid association type.', 400);
  }

  if (changes.remove.length) {
    const placeholders =
      changes.remove.map(() => '?').join(',');

    await connection.query(
      'DELETE FROM ' + rule.mapping +
      ' WHERE property_id = ? AND ' +
      rule.column + ' IN (' + placeholders + ')',
      [propertyId, ...changes.remove]
    );
  }

  if (changes.add.length) {
    const placeholders =
      changes.add.map(() => '(?, ?)').join(',');

    const params = changes.add.flatMap(
      id => [propertyId, id]
    );

    await connection.query(
      'INSERT INTO ' + rule.mapping +
      ' (property_id, ' + rule.column + ')' +
      ' VALUES ' + placeholders,
      params
    );
  }
}

module.exports = {
  prepareAssociation,
  applyAssociation
};
