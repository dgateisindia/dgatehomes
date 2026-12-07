const { validateProjectAssociation } = require('../utils/projectAssociationValidator');
const AppError = require('../utils/appError');
const { slugifyTitle } = require('../utils/slugHelper');
const {
  validateAdminPropertyListQuery,
  validateAdminPropertyPayload,
  validateStatusUpdatePayload,
} = require('../utils/adminPropertyValidator');
const adminPropertyRepository = require('../repositories/adminPropertyRepository');

function assertPropertyVersion(rawBody, property) {
    const supplied = rawBody?.row_version;

    if (!(typeof supplied === 'string' ||
          Number.isSafeInteger(supplied)) ||
        !/^[1-9][0-9]{0,19}$/.test(String(supplied)) ||
        BigInt(supplied) > 18446744073709551615n) {

        throw new AppError(
            'Valid row_version is required. Reload the property.',
            400
        );
    }

    if (String(supplied) !== String(property.row_version)) {
        throw new AppError(
            'Property changed. Reload before saving again.',
            409
        );
    }
}

/**
 * Validates all foreign-key references in a property payload before transaction execution.
 */
async function validateAndResolveForeignKeys(data, existing = null, connection = undefined) {
  // 1. Validate property_type_id
  // Property type is resolved under the transaction lock.

  await validateProjectAssociation(data, existing, {
    findProject: (id) =>
      adminPropertyRepository.findProjectById(id, connection),
    findUnit: (id) =>
      adminPropertyRepository.findProjectUnitTypeById(id, connection),
  });

  // 4. Validate amenity_ids
  // Amenity associations are validated in the transaction.

  // 5. Validate tag_ids
  // Tag associations are validated in the transaction.
}

/**
 * Lists properties for admin management with filters, pagination, and sorting.
 */
async function getAdminProperties(rawQuery) {
  const validation = validateAdminPropertyListQuery(rawQuery);
  if (!validation.isValid) {
    throw new AppError(validation.errors.join('; '), 400);
  }

  const { filters, pagination, sort } = validation.data;
  const { rows, total } = await adminPropertyRepository.findAdminProperties({
    filters,
    pagination,
    sort,
  });

  const totalPages = total > 0 ? Math.ceil(total / pagination.limit) : 0;

  return {
    data: rows,
    pagination: {
      page: pagination.page,
      limit: pagination.limit,
      total,
      totalPages,
    },
  };
}

/**
 * Gets full property details by ID for admin view/edit.
 */
async function getAdminPropertyById(rawId) {
  const id = Number(rawId);
  if (!Number.isInteger(id) || id < 1) {
    throw new AppError('Property ID must be a valid positive integer', 400);
  }

  const bundle = await adminPropertyRepository.findAdminPropertyById(id);
  if (!bundle) {
    throw new AppError('Property not found', 404);
  }

  return bundle;
}

/**
 * Creates a new property in draft status within a MySQL transaction.
 */
async function createAdminPropertyInternal(rawBody, adminContext, connection = undefined) {
  const validation = validateAdminPropertyPayload(rawBody);
  if (!validation.isValid) {
    throw new AppError(validation.errors.join('; '), 400);
  }

  const data = validation.data;
  await validateAndResolveForeignKeys(data, null, connection);
  data.baseSlug = slugifyTitle(data.title);

  const propertyId = await adminPropertyRepository.createPropertyTransaction(data, adminContext, connection);
  return adminPropertyRepository.findAdminPropertyById(propertyId, connection);
}

/**
 * Updates an existing property, mappings, price history, and activity log within a MySQL transaction.
 */
async function updateAdminPropertyInternal(rawId, rawBody, adminContext, connection = undefined) {
  const id = Number(rawId);
  if (!Number.isInteger(id) || id < 1) {
    throw new AppError('Property ID must be a valid positive integer', 400);
  }

  const existingBundle = await adminPropertyRepository.findAdminPropertyById(id, connection);
  if (!existingBundle) {
    throw new AppError('Property not found', 404);
  }
  assertPropertyVersion(rawBody, existingBundle.property);

  const validation = validateAdminPropertyPayload(rawBody);
  if (!validation.isValid) {
    throw new AppError(validation.errors.join('; '), 400);
  }

  const data = validation.data;
  if (data.price_per_sqft === undefined) data.price_per_sqft = existingBundle.property.price_per_sqft ?? null;
  if (data.show_price_per_sqft === undefined) data.show_price_per_sqft = Number(existingBundle.property.show_price_per_sqft) === 1;
  if (data.price_per_sqft === null) data.show_price_per_sqft = false;
  await validateAndResolveForeignKeys(data, existingBundle.property, connection);
  data.baseSlug = slugifyTitle(data.title);

  return adminPropertyRepository.updatePropertyTransaction(
    id,
    data,
    existingBundle,
    adminContext,
    connection
  );

}

/**
 * Updates a property's status (draft | published | archived) within a MySQL transaction.
 */
async function updateAdminPropertyStatusInternal(rawId, rawBody, adminContext, connection = undefined) {
  const id = Number(rawId);
  if (!Number.isInteger(id) || id < 1) {
    throw new AppError('Property ID must be a valid positive integer', 400);
  }

  const existingBundle = await adminPropertyRepository.findAdminPropertyById(id, connection);
  if (!existingBundle) {
    throw new AppError('Property not found', 404);
  }
  assertPropertyVersion(rawBody, existingBundle.property);

  const validation = validateStatusUpdatePayload(rawBody);
  if (!validation.isValid) {
    throw new AppError(validation.errors.join('; '), 400);
  }

  const { status, reason } = validation.data;

  return adminPropertyRepository.updatePropertyStatusTransaction(
    id,
    status,
    reason,
    existingBundle.property,
    adminContext,
    connection
  );

}

/**
 * Retrieves active tags for admin property form selectors.
 */
async function getAdminTags() {
  return adminPropertyRepository.findActiveTags();
}

/**
 * Retrieves projects and their unit types for admin property form selectors.
 */
async function getAdminProjects() {
  return adminPropertyRepository.findProjectsWithUnitTypes();
}

function parseMutationPropertyId(rawId) {
  if (!(typeof rawId === "string" || Number.isSafeInteger(rawId)) ||
      !/^[1-9][0-9]*$/.test(String(rawId)) ||
      !Number.isSafeInteger(Number(rawId))) {
    throw new AppError("Invalid property identity.", 400);
  }

  return String(rawId);
}

async function runPropertyMutation(operation, targetId, rawBody, adminContext, work) {
  if (adminContext?.idempotencyKey == null) {
    return work(undefined);
  }

  if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
    throw new AppError("Invalid property mutation payload.", 400);
  }

  const result = await adminPropertyRepository.executePropertyMutation({
    actorClerkId: adminContext.clerkUserId,
    operation,
    idempotencyKey: adminContext.idempotencyKey,
    payload: {
      targetId,
      body: rawBody
    }
  }, async connection => {
    const bundle = await work(connection);

    if (!bundle || !bundle.property || bundle.property.id == null ||
        bundle.property.row_version == null) {
      throw new Error("Property mutation receipt could not be verified.");
    }

    const entityId = String(bundle.property.id);

    if (targetId !== null && entityId !== targetId) {
      throw new Error("Property mutation target mismatch.");
    }

    return {
      entityId,
      entityType: "property",
      version: String(bundle.property.row_version)
    };
  });

  const receipt = result.receipt;

  if (!receipt || receipt.entityType !== "property" ||
      (targetId !== null && receipt.entityId !== targetId)) {
    throw new Error("Invalid property mutation receipt.");
  }

  const bundle = await adminPropertyRepository.findAdminPropertyById(
    receipt.entityId
  );

  if (!bundle || String(bundle.property?.id) !== receipt.entityId) {
    throw new AppError("Previously saved property is unavailable.", 404);
  }

  return bundle;
}

async function createAdminProperty(rawBody, adminContext) {
  return runPropertyMutation(
    "property.create", null, rawBody, adminContext,
    connection => createAdminPropertyInternal(rawBody, adminContext, connection)
  );
}

async function updateAdminProperty(rawId, rawBody, adminContext) {
  const targetId = adminContext?.idempotencyKey != null
    ? parseMutationPropertyId(rawId)
    : null;

  return runPropertyMutation(
    "property.update", targetId, rawBody, adminContext,
    connection => updateAdminPropertyInternal(rawId, rawBody, adminContext, connection)
  );
}

async function updateAdminPropertyStatus(rawId, rawBody, adminContext) {
  const targetId = adminContext?.idempotencyKey != null
    ? parseMutationPropertyId(rawId)
    : null;

  return runPropertyMutation(
    "property.status", targetId, rawBody, adminContext,
    connection => updateAdminPropertyStatusInternal(rawId, rawBody, adminContext, connection)
  );
}

module.exports = {
  getAdminProperties,
  getAdminPropertyById,
  createAdminProperty,
  updateAdminProperty,
  updateAdminPropertyStatus,
  getAdminTags,
  getAdminProjects,
};
