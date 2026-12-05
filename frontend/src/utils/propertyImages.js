/**
 * Centralized Property Image Resolution and Fallback Utility
 * Dgate Homes Luxury Real Estate Platform
 *
 * Enforces strict image priority:
 * 1. Uploaded cover image (is_cover = true or cover_image_url)
 * 2. First available uploaded property image
 * 3. Neutral branded placeholder only if no valid uploaded images exist
 *
 * Never produces random architectural photos or unsplash URLs for property listings.
 */

// Luxury dark neutral SVG placeholder with Dgate Homes gold brand emblem
export const NEUTRAL_PROPERTY_PLACEHOLDER =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='800' height='600' viewBox='0 0 800 600'%3E%3Crect width='800' height='600' fill='%23171412'/%3E%3Cg transform='translate(350, 230)' stroke='%23C9A24D' stroke-width='2.5' fill='none' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M3 90V40L50 5l47 35v50'/%3E%3Cpath d='M28 90V50h44v40'/%3E%3Cpath d='M50 5v85' stroke-dasharray='4 4' stroke='%23785E23'/%3E%3Ccircle cx='50' cy='28' r='7' fill='%23C9A24D'/%3E%3C/g%3E%3Ctext x='400' y='365' font-family='system-ui, -apple-system, BlinkMacSystemFont, sans-serif' font-size='16' font-weight='700' fill='%23E5DED6' text-anchor='middle' letter-spacing='3'%3EDGATE HOMES%3C/text%3E%3Ctext x='400' y='392' font-family='system-ui, -apple-system, BlinkMacSystemFont, sans-serif' font-size='11' font-weight='600' fill='%23A8A29E' text-anchor='middle' letter-spacing='2'%3EPREMIUM PROPERTY%3C/text%3E%3C/svg%3E";

/**
 * Resolves the primary display cover image for a property adhering strictly to priority:
 * 1. Uploaded cover image
 * 2. First available uploaded property image
 * 3. Neutral placeholder
 *
 * @param {Object} property - Property object from API
 * @returns {string} - Verified HTTPS image URL or neutral placeholder
 */
// Only transform unsigned, versioned URLs from our Cloudinary account.
export function optimizedPropertyImage(url, width = 1280) {
  if (typeof url !== 'string') return url;
  return url.replace(
    /^(https:\/\/res\.cloudinary\.com\/dgatehomes\/image\/upload\/)(v[0-9]+\/[^?#]+)$/,
    '$1f_auto,q_auto,c_limit,w_' + width + '/$2'
  );
}

export function getPropertyCoverImage(property) {
  if (!property) return NEUTRAL_PROPERTY_PLACEHOLDER;

  // 1. Explicit cover image URL attached by repository
  if (property.cover_image_url && typeof property.cover_image_url === 'string' && property.cover_image_url.trim() !== '') {
    return optimizedPropertyImage(property.cover_image_url.trim());
  }

  // 2. Scan child images array for cover image
  if (Array.isArray(property.images) && property.images.length > 0) {
    const coverItem = property.images.find(
      (img) => Boolean(img.is_cover) && img.image_url && typeof img.image_url === 'string'
    );
    if (coverItem && coverItem.image_url.trim() !== '') {
      return optimizedPropertyImage(coverItem.image_url.trim());
    }

    // 3. First available uploaded property image
    const firstValid = property.images.find(
      (img) => img.image_url && typeof img.image_url === 'string' && img.image_url.trim() !== ''
    );
    if (firstValid && firstValid.image_url.trim() !== '') {
      return optimizedPropertyImage(firstValid.image_url.trim());
    }
  }

  // 4. Fallback to property.image_url if set directly
  if (property.image_url && typeof property.image_url === 'string' && property.image_url.trim() !== '') {
    return optimizedPropertyImage(property.image_url.trim());
  }

  // 5. Neutral branded placeholder
  return NEUTRAL_PROPERTY_PLACEHOLDER;
}

/**
 * Error handler for HTML <img> tags to safely fallback to neutral placeholder
 * on Cloudinary 404 or network fetch failure without loop.
 *
 * @param {React.SyntheticEvent<HTMLImageElement>} e
 */
export function handlePropertyImageError(e) {
  if (e && e.currentTarget && e.currentTarget.src !== NEUTRAL_PROPERTY_PLACEHOLDER) {
    e.currentTarget.onerror = null; // Prevent infinite error handler loop
    e.currentTarget.src = NEUTRAL_PROPERTY_PLACEHOLDER;
  }
}
