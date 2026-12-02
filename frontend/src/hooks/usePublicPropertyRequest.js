
import {
  useState,
  useEffect,
  useCallback,
  useMemo
} from 'react';

import { propertyService } from '../services/propertyService';

import {
  createPropertyRequest,
  validatePropertyListing
} from '../utils/publicPropertyPagination';

const EMPTY_PAGINATION = {
  page: 1,
  limit: 12,
  total: 0,
  totalPages: 0,
  accessiblePages: 0
};

export function usePublicPropertyRequest(filters) {
  const queryKey = JSON.stringify(filters);

  const [revision, setRevision] = useState(0);

  const identity = useMemo(
    () => ({ queryKey, revision }),
    [queryKey, revision]
  );

  const [state, setState] = useState(null);

  const refetch = useCallback(() => {
    setRevision(value => value + 1);
  }, []);

  useEffect(() => {
    const params = JSON.parse(identity.queryKey);

    const page = params.page || 1;
    const limit = params.limit || 12;

    const request = createPropertyRequest(
      signal => propertyService.getProperties(
        params,
        { signal }
      )
    );

    request.promise
      .then(response => {
        if (request.isCancelled()) return;

        const result = validatePropertyListing(
          response,
          page,
          limit
        );

        if (request.isCancelled()) return;

        setState({
          identity,
          properties: result.data,
          pagination: result.pagination,
          error: null
        });
      })
      .catch(error => {
        if (request.isCancelled()) return;

        setState({
          identity,
          properties: [],
          pagination: EMPTY_PAGINATION,
          error: error.message || 'Unable to load properties.'
        });
      });

    return () => request.cancel();
  }, [identity]);

  const current = state && state.identity === identity
    ? state
    : null;

  return {
    properties: current ? current.properties : [],
    pagination: current ? current.pagination : EMPTY_PAGINATION,
    loading: !current,
    error: current ? current.error : null,
    refetch
  };
}
