export function toDateInputValue(val) {
  if (!val) return '';
  try {
    const d = new Date(val);
    if (Number.isNaN(d.getTime())) return '';
    return d.toISOString().slice(0, 10);
  } catch {
    return '';
  }
}

export const BHK_OPTIONS = ['1 RK', '1 BHK', '2 BHK', '2.5 BHK', '3 BHK', '3.5 BHK', '4 BHK', '5+ BHK'];

export function createPropertyFormDefaults() {

  return {
    title: '',
    description: '',
    price: '',
    price_per_sqft: '',
    show_price_per_sqft: false,
    location: '',
    address: '',
    property_type_id: '',
    listing_type: 'sale',
    bedrooms: '',
    bhk_configurations: [],
    configurations: [],
    bathrooms: '',
    area: '',
    area_unit: 'sqft',
    units_available: '',
    listing_date: '',
    possession_date: '',
    expires_at: '',
    is_featured: false,
    project_id: '',
    project_unit_type_id: '',
    amenity_ids: [],
    tag_ids: [],
  };

}

export function createPropertyMetaDefaults() {

  return {
    row_version: null,
    status: 'draft',
    slug: '',
    published_at: null,
    archived_at: null,
    images: [],
    property_type_segment: '',
    property_type_name: '',
    property_type_slug: '',
  };

}

