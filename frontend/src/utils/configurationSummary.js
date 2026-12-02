
const AREA_FACTORS = {
    sqft: 1,
    sqm: 1 / 0.09290304,
    acre: 43560,
    gunta: 1089
};

function summarizeConfigurations(configs, unit = 'sqft') {

    const number = (v, min) => {
        if (
            v === null ||
            v === undefined ||
            (typeof v === 'string' && v.trim() === '')
        ) return null;

        if (!['number', 'string'].includes(typeof v)) {
            return null;
        }

        const n = Number(v);

        return Number.isFinite(n) && n >= min
            ? n
            : null;
    };

    const area = (v, from) => {
        const n = number(v, 0.01);

        if (
            n === null ||
            !Object.hasOwn(AREA_FACTORS, from) ||
            !Object.hasOwn(AREA_FACTORS, unit)
        ) return null;

        return n * AREA_FACTORS[from] / AREA_FACTORS[unit];
    };

    const values = fn => configs
        .map(fn)
        .filter(v => v !== null);

    const min = a => a.length
        ? Math.min(...a)
        : null;

    const max = a => a.length
        ? Math.max(...a)
        : null;

    const round = n => n === null
        ? null
        : Number(n.toFixed(2));

    const prices = values(
        c => number(c.price, 0.01)
    );

    const maxPrices = values(
        c => number(c.max_price, 0.01)
            ?? number(c.price, 0.01)
    );

    const minAreas = values(
        c => area(c.min_area, c.area_unit || unit)
    );

    const maxAreas = values(
        c => area(c.max_area, c.area_unit || unit)
            ?? area(c.min_area, c.area_unit || unit)
    );

    const baths = values(
        c => number(c.bathrooms, 0)
    );

    const units = values(
        c => number(c.units_available, 0)
    );

    return {
        minPrice: min(prices),
        maxPrice: max(maxPrices),
        minArea: round(min(minAreas)),
        maxArea: round(max(maxAreas)),
        minBath: min(baths),
        unitsKnown: units.length,

        totalUnits:
            configs.length &&
            units.length === configs.length
                ? units.reduce((a, b) => a + b, 0)
                : null
    };
}


export { summarizeConfigurations };
