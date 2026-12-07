const { executeIdempotentMutation } = require('../utils/adminMutationIdempotency');
const { getAuditRequestId } = require('../utils/requestAuditContext');
const propertyMasters = require('../utils/propertyMasterAssociation');
const masterRelationship = require('../utils/masterRelationshipValidator');

const { validateProjectAssociation } =
  require('../utils/projectAssociationValidator');

async function validateLockedProjectAssociation(
  connection,
  data,
  existing = null
) {
  return validateProjectAssociation(data, existing, {
    async findProject(id) {
      const [rows] = await connection.query(
        'SELECT id, status FROM projects WHERE id = ? FOR UPDATE',
        [id]
      );
      return rows[0] || null;
    },

    async findUnit(id) {
      const [rows] = await connection.query(
        'SELECT id, project_id FROM project_unit_types WHERE id = ? FOR UPDATE',
        [id]
      );
      return rows[0] || null;
    },
  });
}

const { pool } = require('../config/db');
const AppError = require('../utils/appError');
const { syncBhkConfigurations } = require('./bhkConfigurationSync');

async function claimPropertyVersion(connection, id, version) {
    const [result] = await connection.query(
        'UPDATE properties SET row_version = row_version + 1 WHERE id = ? AND row_version = CAST(? AS UNSIGNED) AND deleted_at IS NULL',
        [id, version]
    );

    if (result.affectedRows !== 1) {
        throw new AppError(
            'Property changed. Reload before saving again.',
            409
        );
    }
}

const SORT_MAPPINGS = {
  newest: 'p.created_at DESC, p.id DESC',
  oldest: 'p.created_at ASC, p.id ASC',
  price_asc: 'p.price ASC, p.id DESC',
  price_desc: 'p.price DESC, p.id DESC',
  updated_desc: 'p.updated_at DESC, p.id DESC',
};

/**
 * Builds parameterized WHERE clause for admin properties list.
 */
function buildAdminWhereClause(filters = {}) {
  const conditions = ['p.deleted_at IS NULL'];
  const params = [];

  if (filters.search) {
    const likePattern = `%${filters.search}%`;
    conditions.push('(p.title LIKE ? OR p.location LIKE ? OR p.address LIKE ?)');
    params.push(likePattern, likePattern, likePattern);
  }

  if (filters.status) {
    conditions.push('p.status = ?');
    params.push(filters.status);
  }

  if (filters.property_type_id !== undefined) {
    conditions.push('p.property_type_id = ?');
    params.push(filters.property_type_id);
  }

  if (filters.listing_type) {
    conditions.push('p.listing_type = ?');
    params.push(filters.listing_type);
  }

  if (filters.featured !== undefined) {
    conditions.push('p.is_featured = ?');
    params.push(filters.featured);
  }

  return {
    whereSql: `WHERE ${conditions.join(' AND ')}`,
    params,
  };
}

/**
 * Retrieves paginated admin properties with filters and sorting.
 */
async function findAdminProperties({ filters, pagination, sort }) {
  const { whereSql, params } = buildAdminWhereClause(filters);
  const orderBy = SORT_MAPPINGS[sort] || SORT_MAPPINGS.newest;

  const countQuery = `
    SELECT COUNT(*) AS total
    FROM properties p
    ${whereSql}
  `;

  const dataQuery = `
    SELECT
      p.id,
      p.title,
      p.slug,
      p.price,
      p.price_per_sqft,
      p.show_price_per_sqft,
      p.location,
      p.address,
      p.property_type,
      p.property_type_id,
      p.project_id,
      p.project_unit_type_id,
      p.listing_type,
      p.bedrooms,
      p.bathrooms,
      p.area,
      p.area_unit,
      p.units_available,
      p.status,
      p.is_featured,
      p.listing_date,
      p.published_at,
      p.possession_date,
      p.archived_at,
      p.expires_at,
      p.created_at,
      p.updated_at,
      CAST(p.row_version AS CHAR) AS row_version,
      pt.name AS property_type_name,
      pt.segment AS property_type_segment,
      pr.name AS project_name,
      (
        SELECT pi.image_url
        FROM property_images pi
        WHERE pi.property_id = p.id
        ORDER BY pi.is_cover DESC, pi.sort_order ASC, pi.id ASC
        LIMIT 1
      ) AS cover_image_url
    FROM properties p
    LEFT JOIN property_types pt ON p.property_type_id = pt.id
    LEFT JOIN projects pr ON p.project_id = pr.id
    ${whereSql}
    ORDER BY ${orderBy}
    LIMIT ? OFFSET ?
  `;

  const [[countRow], [rows]] = await Promise.all([
    pool.query(countQuery, params),
    pool.query(dataQuery, [...params, pagination.limit, pagination.offset]),
  ]);

  if (rows.length > 0) {
    const propertyIds = rows.map((r) => r.id);
    const [bhkRows] = await pool.query(
      `
        SELECT
          id,
          property_id,
          bhk_type,
          bathrooms,
          min_area,
          max_area,
          area_unit,
          price,
          max_price,
          units_available,
          variant_name,
          sort_order
        FROM property_bhk_configurations
        WHERE property_id IN (?)
        ORDER BY sort_order ASC, FIELD(bhk_type, '1 RK', '1 BHK', '2 BHK', '2.5 BHK', '3 BHK', '3.5 BHK', '4 BHK', '5+ BHK')
      `,
      [propertyIds]
    );

    const bhkMap = {};
    const configMap = {};
    for (const b of bhkRows) {
      if (!bhkMap[b.property_id]) bhkMap[b.property_id] = [];
      if (!configMap[b.property_id]) configMap[b.property_id] = [];
      bhkMap[b.property_id].push(b.bhk_type);
      configMap[b.property_id].push(b);
    }

    for (const row of rows) {
      row.bhk_configurations = bhkMap[row.id] || [];
      row.configurations = configMap[row.id] || [];
    }
  }

  return {
    rows,
    total: Number(countRow[0]?.total) || 0,
  };
}

/**
 * Retrieves a single property by ID for admin management, including relations.
 */
async function findAdminPropertyById(id, executor = pool) {
  const coreQuery = `
    SELECT
      p.id,
      p.title,
      p.description,
      p.price,
      p.price_per_sqft,
      p.show_price_per_sqft,
      p.location,
      p.address,
      p.property_type,
      p.property_type_id,
      p.project_id,
      p.project_unit_type_id,
      p.listing_type,
      p.bedrooms,
      p.bathrooms,
      p.area,
      p.area_unit,
      p.units_available,
      p.status,
      p.listing_date,
      p.published_at,
      p.possession_date,
      p.archived_at,
      p.expires_at,
      p.last_verified_at,
      p.slug,
      p.is_featured,
      p.created_at,
      p.updated_at,
      CAST(p.row_version AS CHAR) AS row_version,
      pt.name AS property_type_name,
      pt.slug AS property_type_slug,
      pt.segment AS property_type_segment
    FROM properties p
    LEFT JOIN property_types pt ON p.property_type_id = pt.id
    WHERE p.id = ? AND p.deleted_at IS NULL
    LIMIT 1
  `;

  const [coreRows] = await executor.query(coreQuery, [id]);
  if (coreRows.length === 0) {
    return null;
  }

  const property = coreRows[0];

  // Fetch related collections in parallel
  const amenitiesPromise = executor.query(
    `
      SELECT a.id, a.name, a.slug, a.category, a.icon_key, a.sort_order
      FROM property_amenities pa
      INNER JOIN amenities a ON pa.amenity_id = a.id
      WHERE pa.property_id = ?
      ORDER BY a.category ASC, a.sort_order ASC, a.name ASC
    `,
    [id]
  );

  const tagsPromise = executor.query(
    `
      SELECT t.id, t.name, t.slug, t.sort_order
      FROM property_tag_mappings ptm
      INNER JOIN property_tags t ON ptm.tag_id = t.id
      WHERE ptm.property_id = ?
      ORDER BY t.sort_order ASC, t.name ASC
    `,
    [id]
  );

  const imagesPromise = executor.query(
    `
      SELECT id, image_url, is_cover, sort_order, caption, alt_text, width_px, height_px, created_at
      FROM property_images
      WHERE property_id = ?
      ORDER BY is_cover DESC, sort_order ASC, id ASC
    `,
    [id]
  );

  const videosPromise = executor.query(
    `
      SELECT id, property_id, title, video_url, thumbnail_url, duration_seconds, file_size_bytes, width_px, height_px, format, sort_order, created_at, updated_at
      FROM property_videos
      WHERE property_id = ?
      ORDER BY sort_order ASC, id ASC
    `,
    [id]
  );

  const projectPromise = property.project_id
    ? executor.query(
        `
          SELECT id, name, description, location, address, launch_date, possession_date, status
          FROM projects
          WHERE id = ?
          LIMIT 1
        `,
        [property.project_id]
      )
    : Promise.resolve([[]]);

  const unitTypePromise = property.project_unit_type_id
    ? executor.query(
        `
          SELECT id, project_id, name, bedrooms, bathrooms, area, area_unit, base_price, units_total, units_available, possession_date
          FROM project_unit_types
          WHERE id = ?
          LIMIT 1
        `,
        [property.project_unit_type_id]
      )
    : Promise.resolve([[]]);

  const bhkPromise = executor.query(
    `
      SELECT
        id,
        property_id,
        bhk_type,
        bathrooms,
        min_area,
        max_area,
        area_unit,
        price,
        max_price,
        units_available,
        variant_name,
        sort_order
      FROM property_bhk_configurations
      WHERE property_id = ?
      ORDER BY sort_order ASC, FIELD(bhk_type, '1 RK', '1 BHK', '2 BHK', '2.5 BHK', '3 BHK', '3.5 BHK', '4 BHK', '5+ BHK')
    `,
    [id]
  );

  const [[amenities], [tags], [images], [videos], [projectRows], [unitTypeRows], [bhkRows]] = await Promise.all([
    amenitiesPromise,
    tagsPromise,
    imagesPromise,
    videosPromise,
    projectPromise,
    unitTypePromise,
    bhkPromise,
  ]);

  const [versions] = await executor.query(
        'SELECT CAST(row_version AS CHAR) AS row_version FROM properties WHERE id = ? AND deleted_at IS NULL',
        [id]
    );

    if (!versions.length ||
        versions[0].row_version !== property.row_version) {
        throw new AppError(
            'Property changed. Reload before editing again.',
            409
        );
    }

    property.configurations = bhkRows;
  property.bhk_configurations = bhkRows.map((r) => r.bhk_type);

  const propertyType = property.property_type_id
    ? {
        id: property.property_type_id,
        name: property.property_type_name || property.property_type,
        slug: property.property_type_slug || null,
        segment: property.property_type_segment || null,
      }
    : null;

  return {
    property,
    propertyType,
    project: projectRows[0] || null,
    unitType: unitTypeRows[0] || null,
    tags,
    amenities,
    images,
    videos,
    configurations: bhkRows,
    bhkConfigurations: property.bhk_configurations,
  };
}

/**
 * Validates and fetches an active property type by ID.
 */
async function findActivePropertyTypeById(id) {
  const [rows] = await pool.query(
    'SELECT id, name, slug, segment FROM property_types WHERE id = ? AND is_active = 1 LIMIT 1',
    [id]
  );
  return rows[0] || null;
}

/**
 * Validates and fetches a project by ID.
 */
async function findProjectById(id, executor = pool) {
  const [rows] = await executor.query(
    'SELECT id, name, location, status FROM projects WHERE id = ? LIMIT 1',
    [id]
  );
  return rows[0] || null;
}

/**
 * Validates and fetches a project unit type by ID.
 */
async function findProjectUnitTypeById(id, executor = pool) {
  const [rows] = await executor.query(
    'SELECT id, project_id, name FROM project_unit_types WHERE id = ? LIMIT 1',
    [id]
  );
  return rows[0] || null;
}

/**
 * Validates that all provided amenity IDs exist and are active.
 */
async function findValidActiveAmenityIds(amenityIds = []) {
  if (!amenityIds || amenityIds.length === 0) return [];
  const placeholders = amenityIds.map(() => '?').join(', ');
  const [rows] = await pool.query(
    `SELECT id FROM amenities WHERE is_active = 1 AND id IN (${placeholders})`,
    amenityIds
  );
  return rows.map((r) => Number(r.id));
}

/**
 * Validates that all provided tag IDs exist and are active.
 */
async function findValidActiveTagIds(tagIds = []) {
  if (!tagIds || tagIds.length === 0) return [];
  const placeholders = tagIds.map(() => '?').join(', ');
  const [rows] = await pool.query(
    `SELECT id FROM property_tags WHERE is_active = 1 AND id IN (${placeholders})`,
    tagIds
  );
  return rows.map((r) => Number(r.id));
}

/**
 * Generates a unique slug in the properties table.
 */
async function generateUniqueSlug(baseSlug, excludePropertyId = null, connection = pool) {
  let candidate = baseSlug;
  let counter = 1;

  while (true) {
    let query = 'SELECT id FROM properties WHERE slug = ?';
    const params = [candidate];

    if (excludePropertyId) {
      query += ' AND id != ?';
      params.push(excludePropertyId);
    }
    query += ' LIMIT 1';

    const [rows] = await connection.query(query, params);
    if (rows.length === 0) {
      return candidate;
    }

    counter += 1;
    candidate = `${baseSlug}-${counter}`;
  }
}

/**
 * Executes an atomic MySQL transaction to create a property, map amenities & tags,
 * record status history, and write an admin activity log.
 */
async function createPropertyTransaction(data, adminContext, callerConnection = null) {
  const ownsTransaction = callerConnection == null;
  const connection = callerConnection || await pool.getConnection();

  try {
    if (ownsTransaction) await connection.beginTransaction();
    await validateLockedProjectAssociation(connection, data);

    // Ensure slug is unique within the transaction
    const uniqueSlug = await generateUniqueSlug(data.baseSlug, null, connection);

    // 1. Insert property (default status = 'draft')
    await masterRelationship.verifyCanonicalPropertyType(connection, data);

    await propertyMasters.prepareAssociation(
      connection, 'amenities', null, data.amenity_ids || []
    );

    await propertyMasters.prepareAssociation(
      connection, 'tags', null, data.tag_ids || []
    );
    const insertPropertySql = `
      INSERT INTO properties (
        title,
        description,
        price,
        price_per_sqft,
        show_price_per_sqft,
        location,
        address,
        property_type,
        property_type_id,
        project_id,
        project_unit_type_id,
        listing_type,
        bedrooms,
        bathrooms,
        area,
        area_unit,
        units_available,
        status,
        listing_date,
        possession_date,
        expires_at,
        slug,
        is_featured,
        created_by_clerk_user_id,
        updated_by_clerk_user_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?, ?, ?, ?, ?, ?)
    `;

    const [propResult] = await connection.query(insertPropertySql, [
      data.title,
      data.description,
      data.price,
      data.price_per_sqft ?? null,
      data.show_price_per_sqft ? 1 : 0,
      data.location,
      data.address,
      data.property_type_name,
      data.property_type_id,
      data.project_id,
      data.project_unit_type_id,
      data.listing_type,
      data.bedrooms,
      data.bathrooms,
      data.area,
      data.area_unit,
      data.units_available,
      data.listing_date,
      data.possession_date,
      data.expires_at,
      uniqueSlug,
      data.is_featured,
      adminContext.clerkUserId,
      adminContext.clerkUserId,
    ]);

    const propertyId = propResult.insertId;

    // 2. Insert BHK configurations mappings with specifications
    if (data.configurations && data.configurations.length > 0) {
      const bhkPlaceholders = data.configurations.map(() => '(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').join(', ');
      const bhkParams = [];
      for (let i = 0; i < data.configurations.length; i++) {
        const c = data.configurations[i];
        bhkParams.push(
          propertyId,
          c.bhk_type,
          c.bathrooms !== undefined && c.bathrooms !== null && c.bathrooms !== '' ? Number(c.bathrooms) : null,
          c.min_area !== undefined && c.min_area !== null && c.min_area !== '' ? Number(c.min_area) : null,
          c.max_area !== undefined && c.max_area !== null && c.max_area !== '' ? Number(c.max_area) : null,
          c.area_unit || 'sqft',
          c.price !== undefined && c.price !== null && c.price !== '' ? Number(c.price) : null,
          c.max_price !== undefined && c.max_price !== null && c.max_price !== '' ? Number(c.max_price) : null,
          c.units_available !== undefined && c.units_available !== null && c.units_available !== '' ? Number(c.units_available) : null,
          c.variant_name || null,
          c.sort_order !== undefined ? Number(c.sort_order) : i
        );
      }
      await connection.query(
        `INSERT INTO property_bhk_configurations (
          property_id, bhk_type, bathrooms, min_area, max_area, area_unit, price, max_price, units_available, variant_name, sort_order
        ) VALUES ${bhkPlaceholders}`,
        bhkParams
      );
    } else if (data.bhk_configurations && data.bhk_configurations.length > 0) {
      const bhkPlaceholders = data.bhk_configurations.map(() => '(?, ?)').join(', ');
      const bhkParams = [];
      for (const bhk of data.bhk_configurations) {
        bhkParams.push(propertyId, bhk);
      }
      await connection.query(
        `INSERT INTO property_bhk_configurations (property_id, bhk_type) VALUES ${bhkPlaceholders}`,
        bhkParams
      );
    }

    // 3. Insert amenity mappings
    if (data.amenity_ids && data.amenity_ids.length > 0) {
      const amenityPlaceholders = data.amenity_ids.map(() => '(?, ?)').join(', ');
      const amenityParams = [];
      for (const amenityId of data.amenity_ids) {
        amenityParams.push(propertyId, amenityId);
      }
      await connection.query(
        `INSERT INTO property_amenities (property_id, amenity_id) VALUES ${amenityPlaceholders}`,
        amenityParams
      );
    }

    // 3. Insert tag mappings
    if (data.tag_ids && data.tag_ids.length > 0) {
      const tagPlaceholders = data.tag_ids.map(() => '(?, ?)').join(', ');
      const tagParams = [];
      for (const tagId of data.tag_ids) {
        tagParams.push(propertyId, tagId);
      }
      await connection.query(
        `INSERT INTO property_tag_mappings (property_id, tag_id) VALUES ${tagPlaceholders}`,
        tagParams
      );
    }

    // 4. Write initial status history
    await connection.query(
      `
        INSERT INTO property_status_history (
          property_id,
          old_status,
          new_status,
          changed_by_clerk_user_id,
          reason
        ) VALUES (?, NULL, 'draft', ?, 'Property created as draft')
      `,
      [propertyId, adminContext.clerkUserId]
    );

    // 5. Write admin_activity_logs
    const newValuesSnapshot = {
      title: data.title,
      slug: uniqueSlug,
      price: data.price,
      price_per_sqft: data.price_per_sqft ?? null,
      show_price_per_sqft: Boolean(data.show_price_per_sqft),
      location: data.location,
      property_type_id: data.property_type_id,
      listing_type: data.listing_type,
      bhk_configurations: data.bhk_configurations,
      status: 'draft',
      is_featured: data.is_featured,
      amenity_ids: data.amenity_ids,
      tag_ids: data.tag_ids,
    };

    await connection.query(
      `
        INSERT INTO admin_activity_logs (
          request_id,
          clerk_user_id,
          action,
          entity_type,
          entity_id,
          old_values,
          new_values,
          ip_address,
          user_agent
        ) VALUES (?, ?, 'create_property', 'property', ?, NULL, ?, ?, ?)
      `,
      [
        getAuditRequestId(),
        adminContext.clerkUserId,
        propertyId,
        JSON.stringify(newValuesSnapshot),
        adminContext.ipAddress || null,
        adminContext.userAgent || null,
      ]
    );

    if (ownsTransaction) await connection.commit();
    return propertyId;
  } catch (error) {
    if (ownsTransaction) await connection.rollback();
    throw error;
  } finally {
    if (ownsTransaction) connection.release();
  }
}

/**
 * Executes an atomic MySQL transaction to update a property, sync amenities & tags,
 * record property_price_history if price changed, and log admin_activity_logs.
 */
async function updatePropertyTransaction(id, data, existingBundle, adminContext, callerConnection = null) {
  const ownsTransaction = callerConnection == null;
  const connection = callerConnection || await pool.getConnection();
  const existing = existingBundle.property;

  try {
    if (ownsTransaction) await connection.beginTransaction();

    await claimPropertyVersion(connection, id, existing.row_version);
    await validateLockedProjectAssociation(connection, data, existing);

    // Update slug only if title changed significantly or if slug was missing
    let updatedSlug = existing.slug;
    if (!updatedSlug) {
      updatedSlug = await generateUniqueSlug(data.baseSlug, id, connection);
    }

    // 1. Update properties row
    await masterRelationship.verifyCanonicalPropertyType(
        connection, data, existing.property_type_id
      );

      const amenityChanges =
        await propertyMasters.prepareAssociation(
          connection, 'amenities', id, data.amenity_ids || []
        );

      const tagChanges =
        await propertyMasters.prepareAssociation(
          connection, 'tags', id, data.tag_ids || []
        );
    const updatePropertySql = `
      UPDATE properties
      SET
        title = ?,
        description = ?,
        price = ?,
        price_per_sqft = ?,
        show_price_per_sqft = ?,
        location = ?,
        address = ?,
        property_type = ?,
        property_type_id = ?,
        project_id = ?,
        project_unit_type_id = ?,
        listing_type = ?,
        bedrooms = ?,
        bathrooms = ?,
        area = ?,
        area_unit = ?,
        units_available = ?,
        listing_date = ?,
        possession_date = ?,
        expires_at = ?,
        slug = ?,
        is_featured = ?,
        updated_by_clerk_user_id = ?
      WHERE id = ? AND deleted_at IS NULL
    `;

    await connection.query(updatePropertySql, [
      data.title,
      data.description,
      data.price,
      data.price_per_sqft ?? null,
      data.show_price_per_sqft ? 1 : 0,
      data.location,
      data.address,
      data.property_type_name,
      data.property_type_id,
      data.project_id,
      data.project_unit_type_id,
      data.listing_type,
      data.bedrooms,
      data.bathrooms,
      data.area,
      data.area_unit,
      data.units_available,
      data.listing_date,
      data.possession_date,
      data.expires_at,
      updatedSlug,
      data.is_featured,
      adminContext.clerkUserId,
      id,
    ]);

    // 2. Sync BHK configurations without recreating unchanged rows
    await syncBhkConfigurations(connection, id, data);

    // 3. Sync amenity mappings
    await propertyMasters.applyAssociation(
        connection, id, amenityChanges
      );

    // 3. Sync tag mappings
    await propertyMasters.applyAssociation(
        connection, id, tagChanges
      );

    // 4. If price changed, insert into property_price_history
    const oldPriceNum = Number(existing.price);
    const newPriceNum = Number(data.price);
    if (oldPriceNum !== newPriceNum) {
      await connection.query(
        `
          INSERT INTO property_price_history (
            property_id,
            old_price,
            new_price,
            changed_by_clerk_user_id
          ) VALUES (?, ?, ?, ?)
        `,
        [id, oldPriceNum, newPriceNum, adminContext.clerkUserId]
      );
    }

    // 5. Write admin_activity_logs with old_values and new_values
    const oldValuesSnapshot = {
      title: existing.title,
      price: oldPriceNum,
      price_per_sqft: existing.price_per_sqft,
      show_price_per_sqft: Boolean(existing.show_price_per_sqft),
      location: existing.location,
      address: existing.address,
      property_type_id: existing.property_type_id,
      listing_type: existing.listing_type,
      bedrooms: existing.bedrooms,
      bhk_configurations: existing.bhk_configurations || existingBundle.bhkConfigurations || [],
      bathrooms: existing.bathrooms,
      area: existing.area ? Number(existing.area) : null,
      area_unit: existing.area_unit,
      units_available: existing.units_available,
      is_featured: existing.is_featured,
      project_id: existing.project_id,
      project_unit_type_id: existing.project_unit_type_id,
      amenity_ids: (existingBundle.amenities || []).map((a) => a.id),
      tag_ids: (existingBundle.tags || []).map((t) => t.id),
    };

    const newValuesSnapshot = {
      title: data.title,
      price: newPriceNum,
      price_per_sqft: data.price_per_sqft,
      show_price_per_sqft: Boolean(data.show_price_per_sqft),
      location: data.location,
      address: data.address,
      property_type_id: data.property_type_id,
      listing_type: data.listing_type,
      bedrooms: data.bedrooms,
      bhk_configurations: data.bhk_configurations,
      bathrooms: data.bathrooms,
      area: data.area,
      area_unit: data.area_unit,
      units_available: data.units_available,
      is_featured: data.is_featured,
      project_id: data.project_id,
      project_unit_type_id: data.project_unit_type_id,
      amenity_ids: data.amenity_ids,
      tag_ids: data.tag_ids,
    };

    await connection.query(
      `
        INSERT INTO admin_activity_logs (
          request_id,
          clerk_user_id,
          action,
          entity_type,
          entity_id,
          old_values,
          new_values,
          ip_address,
          user_agent
        ) VALUES (?, ?, 'update_property', 'property', ?, ?, ?, ?, ?)
      `,
      [
        getAuditRequestId(),
        adminContext.clerkUserId,
        id,
        JSON.stringify(oldValuesSnapshot),
        JSON.stringify(newValuesSnapshot),
        adminContext.ipAddress || null,
        adminContext.userAgent || null,
      ]
    );

    const bundle = await findAdminPropertyById(id, connection);
    if (ownsTransaction) await connection.commit();

    return bundle;
  } catch (error) {
    if (ownsTransaction) await connection.rollback();
    throw error;
  } finally {
    if (ownsTransaction) connection.release();
  }
}

/**
 * Executes an atomic MySQL transaction to update property status,
 * set published_at or archived_at, record property_status_history, and log admin_activity_logs.
 */
async function updatePropertyStatusTransaction(id, newStatus, reason, existingProperty, adminContext, callerConnection = null) {
  const ownsTransaction = callerConnection == null;
  const connection = callerConnection || await pool.getConnection();

  try {
    if (ownsTransaction) await connection.beginTransaction();

    const [lockedRows] = await connection.query(
      `SELECT status,
          CAST(row_version AS CHAR) AS row_version,
          (expires_at IS NOT NULL AND expires_at <= NOW()) AS is_expired
        FROM properties
        WHERE id = ? AND deleted_at IS NULL
        FOR UPDATE`,
      [id]
    );

    const locked = lockedRows[0];

    if (!locked ||
        locked.row_version !== String(existingProperty.row_version)) {
      throw new AppError(
        'Property changed. Reload before saving again.',
        409
      );
    }

    const oldStatus = locked.status;

    if (!['draft', 'published', 'archived'].includes(newStatus)) {
      throw new AppError(
        'Invalid property status.',
        400
      );
    }

    if (newStatus === 'published' &&
        Number(locked.is_expired) === 1) {
      throw new AppError(
        'Expired property cannot be published. Update its expiry date first.',
        409
      );
    }

    if (oldStatus === newStatus) {
      const bundle = await findAdminPropertyById(id, connection);

      if (ownsTransaction) await connection.commit();

      return bundle;
    }

    await claimPropertyVersion(connection, id, existingProperty.row_version);

    // 1. Update status and lifecycle timestamps
    if (newStatus === 'published') {
      await connection.query(
        `
          UPDATE properties
          SET
            status = 'published',
            published_at = COALESCE(published_at, NOW()),
            archived_at = NULL,
            updated_by_clerk_user_id = ?
          WHERE id = ? AND deleted_at IS NULL
        `,
        [adminContext.clerkUserId, id]
      );
    } else if (newStatus === 'archived') {
      await connection.query(
        `
          UPDATE properties
          SET
            status = 'archived',
            archived_at = NOW(),
            updated_by_clerk_user_id = ?
          WHERE id = ? AND deleted_at IS NULL
        `,
        [adminContext.clerkUserId, id]
      );
    } else {
      await connection.query(
        `
          UPDATE properties
          SET
            status = 'draft',
            archived_at = NULL,
            updated_by_clerk_user_id = ?
          WHERE id = ? AND deleted_at IS NULL
        `,
        [adminContext.clerkUserId, id]
      );
    }

    // 2. Insert property_status_history
    await connection.query(
      `
        INSERT INTO property_status_history (
          property_id,
          old_status,
          new_status,
          changed_by_clerk_user_id,
          reason
        ) VALUES (?, ?, ?, ?, ?)
      `,
      [id, oldStatus, newStatus, adminContext.clerkUserId, reason || null]
    );

    // 3. Insert admin_activity_logs
    await connection.query(
      `
        INSERT INTO admin_activity_logs (
          request_id,
          clerk_user_id,
          action,
          entity_type,
          entity_id,
          old_values,
          new_values,
          ip_address,
          user_agent
        ) VALUES (?, ?, 'update_property_status', 'property', ?, ?, ?, ?, ?)
      `,
      [
        getAuditRequestId(),
        adminContext.clerkUserId,
        id,
        JSON.stringify({ status: oldStatus }),
        JSON.stringify({ status: newStatus, reason: reason || null }),
        adminContext.ipAddress || null,
        adminContext.userAgent || null,
      ]
    );

    const bundle = await findAdminPropertyById(id, connection);
    if (ownsTransaction) await connection.commit();

    return bundle;
  } catch (error) {
    if (ownsTransaction) await connection.rollback();
    throw error;
  } finally {
    if (ownsTransaction) connection.release();
  }
}

/**
 * Retrieves all active property tags for form selectors.
 */
async function findActiveTags() {
  const [rows] = await pool.query(
    `
      SELECT id, name, slug, sort_order
      FROM property_tags
      WHERE is_active = 1
      ORDER BY sort_order ASC, name ASC
    `
  );
  return rows;
}

/**
 * Retrieves all projects and their unit types for form selectors.
 */
async function findProjectsWithUnitTypes() {
  const [[projects], [unitTypes]] = await Promise.all([
    pool.query(
      `
        SELECT id, name, location, status, launch_date, possession_date
        FROM projects
        ORDER BY name ASC
      `
    ),
    pool.query(
      `
        SELECT id, project_id, name, bedrooms, bathrooms, area, area_unit, base_price, units_available
        FROM project_unit_types
        ORDER BY project_id ASC, name ASC
      `
    ),
  ]);

  const unitsByProject = {};
  for (const unit of unitTypes) {
    if (!unitsByProject[unit.project_id]) {
      unitsByProject[unit.project_id] = [];
    }
    unitsByProject[unit.project_id].push(unit);
  }

  return projects.map((proj) => ({
    ...proj,
    unitTypes: unitsByProject[proj.id] || [],
  }));
}

async function executePropertyMutation(input, perform) {
  return executeIdempotentMutation(pool, input, perform);
}

module.exports = {
  executePropertyMutation,
  findAdminProperties,
  findAdminPropertyById,
  findActivePropertyTypeById,
  findProjectById,
  findProjectUnitTypeById,
  findValidActiveAmenityIds,
  findValidActiveTagIds,
  createPropertyTransaction,
  updatePropertyTransaction,
  updatePropertyStatusTransaction,
  findActiveTags,
  findProjectsWithUnitTypes,
};
