
const AppError = require('../utils/appError');

const fields = [
    'bathrooms',
    'min_area',
    'max_area',
    'area_unit',
    'price',
    'max_price',
    'units_available',
    'variant_name',
    'sort_order'
];

const numeric = new Set([
    'bathrooms',
    'min_area',
    'max_area',
    'price',
    'max_price',
    'units_available',
    'sort_order'
]);

function normalize(row, index) {

    return fields.map(key => {

        const value = row[key];

        if (key === 'area_unit') {
            return value || 'sqft';
        }

        if (key === 'sort_order') {
            return value == null
                ? index
                : Number(value);
        }

        if (value == null || value === '') {
            return null;
        }

        return numeric.has(key)
            ? Number(value)
            : value;
    });
}

async function syncBhkConfigurations(
    connection,
    propertyId,
    data
) {

    const detailed =
        Array.isArray(data.configurations) &&
        data.configurations.length > 0;

    const desired = detailed
        ? data.configurations
        : (data.bhk_configurations || []).map(
            bhk_type => ({ bhk_type })
        );

    const keys = new Set(
        desired.map(row => row.bhk_type)
    );

    if (keys.size !== desired.length) {
        throw new AppError(
            'Duplicate BHK configuration.',
            400
        );
    }

    // Lock existing configuration rows.

    const [existing] = await connection.query(
        'SELECT CAST(id AS CHAR) AS id, bhk_type, ' +
        fields.join(', ') +
        ' FROM property_bhk_configurations WHERE property_id = ? FOR UPDATE',
        [propertyId]
    );

    const byType = new Map(
        existing.map(row => [row.bhk_type, row])
    );

    // Remove only configurations absent from the desired list.

    for (const row of existing) {

        if (!keys.has(row.bhk_type)) {

            await connection.query(
                'DELETE FROM property_bhk_configurations WHERE id = ? AND property_id = ?',
                [row.id, propertyId]
            );
        }
    }

    // Insert new configurations or update changed ones.

    for (const [index, row] of desired.entries()) {

        const current = byType.get(row.bhk_type);

        // Preserve known specifications for legacy type-only requests.

        if (current && !detailed) {
            continue;
        }

        const values = normalize(row, index);

        if (!current) {

            await connection.query(
                'INSERT INTO property_bhk_configurations (property_id, bhk_type, ' +
                fields.join(', ') +
                ') VALUES (' +
                Array(fields.length + 2)
                    .fill('?')
                    .join(', ') +
                ')',
                [
                    propertyId,
                    row.bhk_type,
                    ...values
                ]
            );

            continue;
        }

        const before = normalize(current, index);

        const unchanged = values.every(
            (value, i) => value === before[i]
        );

        if (unchanged) {
            continue;
        }

        await connection.query(
            'UPDATE property_bhk_configurations SET ' +
            fields.map(key => key + ' = ?').join(', ') +
            ' WHERE id = ? AND property_id = ?',
            [
                ...values,
                current.id,
                propertyId
            ]
        );
    }
}

module.exports = {
    syncBhkConfigurations
};
