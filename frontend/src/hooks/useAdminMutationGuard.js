
import { useRef } from 'react';
import { createAdminMutationGuard } from '../utils/adminMutationGuard.js';

export function useAdminMutationGuard() {
  const guardRef = useRef(null);

  if (guardRef.current === null) {
    guardRef.current = createAdminMutationGuard();
  }

  return guardRef.current.wrap;
}
