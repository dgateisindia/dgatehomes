
import { apiClient } from './apiClient.js';
import {
  sharedPublicRead,
  validateAmenities
} from '../utils/frontendReadContracts.js';

export const amenityService = {
  async getAmenities() {
    return sharedPublicRead('public:amenities', async () => {
      const response = await apiClient('/amenities', {
        method: 'GET'
      });

      return validateAmenities(response);
    });
  }
};
