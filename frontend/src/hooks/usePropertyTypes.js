
import { useState, useEffect } from 'react';
import { propertyService } from '../services/propertyService';

export function usePropertyTypes() {
  const [propertyTypes, setPropertyTypes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let active = true;

    setLoading(true);
    setError(null);

    propertyService
      .getPropertyTypes()
      .then(data => {
        if (!active) return;

        if (!Array.isArray(data)) {
          throw new Error('Invalid property category response.');
        }

        setPropertyTypes(data);
      })
      .catch(err => {
        if (!active) return;

        setPropertyTypes([]);
        setError(err.message || 'Unable to load property categories.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  return { propertyTypes, loading, error };
}
