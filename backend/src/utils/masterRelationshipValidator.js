
const AppError = require('./appError');

async function protectUnitIdentity(
  connection, projectId, name, excludeId = null
) {
  const [projects] = await connection.query(
    'SELECT id, status FROM projects WHERE id = ? FOR UPDATE',
    [projectId]
  );

  if (!projects.length) {
    throw new AppError('Project not found.', 404);
  }

  if (
    excludeId === null &&
    projects[0].status === 'archived'
  ) {
    throw new AppError(
      'Cannot create units in an archived project.',
      409
    );
  }

  let sql =
    'SELECT id FROM project_unit_types ' +
    'WHERE project_id = ? AND TRIM(name) = ?';

  const params = [projectId, name.trim()];

  if (excludeId !== null) {
    sql += ' AND id <> ?';
    params.push(excludeId);
  }

  sql += ' LIMIT 1 FOR UPDATE';

  const [duplicates] =
    await connection.query(sql, params);

  if (duplicates.length) {
    throw new AppError(
      'This unit name already exists in the project.',
      409
    );
  }
}

async function protectLinkedPropertyType(
  connection, id, data
) {
  const [types] = await connection.query(
    'SELECT id, name, segment FROM property_types ' +
    'WHERE id = ? FOR UPDATE',
    [id]
  );

  if (!types.length) {
    throw new AppError('Property type not found.', 404);
  }

  const existing = types[0];

  if (
    data.name === existing.name &&
    data.segment === existing.segment
  ) {
    return;
  }

  const [references] = await connection.query(
    'SELECT id FROM properties ' +
    'WHERE property_type_id = ? LIMIT 1 FOR UPDATE',
    [id]
  );

  if (references.length) {
    throw new AppError(
      'Cannot change the name or segment of a linked property type.',
      409
    );
  }
}

async function verifyCanonicalPropertyType(connection, data, existingTypeId = null) {
  const [rows] = await connection.query(
    'SELECT id, name, is_active FROM property_types ' +
    'WHERE id = ? FOR UPDATE',
    [data.property_type_id]
  );

  if (!rows.length) {
    throw new AppError('Property type not found.', 400);
  }

  const type = rows[0];

  if (
    Number(type.is_active) !== 1 &&
    String(existingTypeId) !== String(type.id)
  ) {
    throw new AppError('Property type is inactive.', 409);
  }

  if (
    data.property_type_name != null &&
    data.property_type_name !== type.name
  ) {
    throw new AppError(
      'Property type changed. Reload before saving.',
      409
    );
  }
  data.property_type_name = type.name;
}

module.exports = {
  protectUnitIdentity,
  protectLinkedPropertyType,
  verifyCanonicalPropertyType
};
