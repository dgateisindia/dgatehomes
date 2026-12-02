import { validatePropertyDetail } from '../utils/frontendReadContracts.js';
import { normalizeListingFilters } from '../utils/publicListingPolicy';
import { apiClient } from './apiClient';
import { propertyTypeService } from './propertyTypeService';

/**
 * Service methods for properties.
 */
export const propertyService = {
  /**
   * Fetches all available property types via propertyTypeService.
   * @returns {Promise<Array<{ id: number, name: string, slug?: string }>>}
   */
  async getPropertyTypes() {
    return propertyTypeService.getPropertyTypes();
  },

  /**
   * Fetches featured public properties for the home page.
   * @param {number} [limit=6]
   * @returns {Promise<{ success: boolean, data: any[], pagination: any }>}
   */
  async getFeaturedProperties(limit = 6, { signal } = {}) {
    return apiClient('/properties', {
      method: 'GET',
      signal,
      params: normalizeListingFilters({ featured: true, limit }),
    });
  },

  /**
   * Fetches properties with optional search filters, sorting, and pagination.
   * @param {Record<string, any>} [filters={}]
   * @returns {Promise<{ success: boolean, data: any[], pagination: any }>}
   */
  async getProperties(filters = {}, { signal } = {}) {
    return apiClient('/properties', {
      method: 'GET',
      signal,
      params: normalizeListingFilters(filters),
    });
  },

  /**
   * Fetches single property details by slug.
   * @param {string} slug
   * @returns {Promise<{ success: boolean, data: any }>}
   */
  async getPropertyBySlug(slug, { signal } = {}) {
    const response = await apiClient(`/properties/${encodeURIComponent(slug)}`, {
      method: 'GET',
      signal
    });

    return validatePropertyDetail(response, slug);
  },
};
