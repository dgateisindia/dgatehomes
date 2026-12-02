
import { apiClient } from './apiClient';
import {
  validatePublicPropertyTypes
} from '../utils/publicListingPolicy';

import { sharedPublicRead } from '../utils/frontendReadContracts.js';

export const propertyTypeService = {
  async getPropertyTypes() {
    return sharedPublicRead('public:property-types', async () => {
      const response = await apiClient('/property-types', {
        method: 'GET'
      });

      return validatePublicPropertyTypes(response);
    });
  }
};
