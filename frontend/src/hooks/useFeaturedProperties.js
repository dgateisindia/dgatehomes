
import { usePublicPropertyRequest } from './usePublicPropertyRequest';

export function useFeaturedProperties(limit = 6) {
  return usePublicPropertyRequest({
    featured: true,
    page: 1,
    limit,
    sort: 'newest'
  });
}
