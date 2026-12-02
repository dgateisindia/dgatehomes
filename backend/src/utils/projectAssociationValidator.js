const AppError = require('./appError');

function normalizeId(value) {
  if (value === null || value === undefined) {
    return null;
  }

  const id = String(value);

  if (
    !/^[1-9][0-9]*$/.test(id) ||
    BigInt(id) > BigInt(Number.MAX_SAFE_INTEGER)
  ) {
    throw new AppError('Invalid project association ID', 400);
  }

  return Number(id);
}

async function validateProjectAssociation(
  data,
  existing,
  lookup
) {
  let projectId = normalizeId(data.project_id);
  const unitId = normalizeId(data.project_unit_type_id);

  if (unitId !== null) {
    const unit = await lookup.findUnit(unitId);

    if (!unit) {
      throw new AppError(
        'Invalid project_unit_type_id: unit does not exist',
        400
      );
    }

    const ownerProjectId = normalizeId(unit.project_id);

    if (ownerProjectId === null) {
      throw new AppError('Unit has no valid project', 400);
    }

    if (
      projectId !== null &&
      projectId !== ownerProjectId
    ) {
      throw new AppError(
        'Selected unit does not belong to the specified project',
        400
      );
    }

    projectId = ownerProjectId;
  }

  if (projectId !== null) {
    const project = await lookup.findProject(projectId);

    if (!project) {
      throw new AppError(
        'Invalid project_id: project does not exist',
        400
      );
    }

    const unchangedAssociation =
      existing !== null &&
      existing !== undefined &&
      normalizeId(existing.project_id) === projectId &&
      normalizeId(existing.project_unit_type_id) === unitId;

    if (
      !['draft', 'published'].includes(project.status) &&
      !unchangedAssociation
    ) {
      throw new AppError(
        'Cannot create a new association with an unavailable project',
        400
      );
    }
  }

  data.project_id = projectId;
  data.project_unit_type_id = unitId;

  return data;
}

module.exports = { validateProjectAssociation };
