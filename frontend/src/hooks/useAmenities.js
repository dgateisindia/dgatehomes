import {
  useState,
  useEffect,
  useRef,
  useCallback
} from 'react';

import { amenityService } from '../services/amenityService';

export function useAmenities() {
  const [amenities, setAmenities] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const mounted = useRef(false);
  const requestVersion = useRef(0);

  const fetchAmenities = useCallback(() => {
    if (!mounted.current) return;

    const version = ++requestVersion.current;

    const isCurrent = () =>
      mounted.current &&
      requestVersion.current === version;

    setLoading(true);
    setError(null);

    Promise.resolve()
      .then(() => amenityService.getAmenities())
      .then(data => {
        if (!isCurrent()) return;

        if (!Array.isArray(data)) {
          throw new Error('Invalid amenities response.');
        }

        setAmenities(data);
      })
      .catch(err => {
        if (!isCurrent()) return;

        setError(
          err?.message || 'Unable to load amenities'
        );

        setAmenities([]);
      })
      .finally(() => {
        if (isCurrent()) setLoading(false);
      });
  }, []);

  useEffect(() => {
    mounted.current = true;
    fetchAmenities();

    return () => {
      mounted.current = false;
      requestVersion.current += 1;
    };
  }, [fetchAmenities]);

  return {
    amenities,
    loading,
    error,
    refetch: fetchAmenities
  };
}
