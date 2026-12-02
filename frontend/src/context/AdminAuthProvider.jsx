import { verifyWithFreshToken, registerSessionRecovery } from '../utils/adminSessionRecovery.js';

import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback
} from 'react';

import {
  useAuth,
  useUser,
  useClerk
} from '@clerk/clerk-react';

import { useLocation } from 'react-router-dom';

import {
  getAdminMe
} from '../services/adminAuthService';

import {
  authorizationKey,
  classifyAuthorizationError,
  resolveAuthorizationState
} from '../utils/adminAuthorizationState';

const AdminAuthContext = createContext(null);

export function AdminAuthProvider({ children }) {
  const {
    isLoaded: authLoaded,
    isSignedIn,
    userId,
    sessionId,
    getToken
  } = useAuth();

  const {
    user,
    isLoaded: userLoaded
  } = useUser();

  const { signOut } = useClerk();
  const location = useLocation();

  const isAdminPath =
    location.pathname === '/admin' ||
    location.pathname.startsWith('/admin/');

  const ready = Boolean(authLoaded && userLoaded);

  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState(null);

  const key =
    ready && isSignedIn && isAdminPath
      ? authorizationKey(userId, sessionId, revision)
      : null;

  const refetch = useCallback(() => {
    setRevision(value => value + 1);
  }, []);

  useEffect(() => {
    if (!key) {
      setResult(null);
      return;
    }

    const controller = new AbortController();

    let active = true;

    const timeout = setTimeout(() => {
      if (!active) return;

      active = false;
      controller.abort();

      setResult({
        key,
        status: 'unavailable',
        profile: null,
        error: 'Authorization request timed out. Please retry.'
      });
    }, 15000);

    async function verify() {
      try {
        const profile = await verifyWithFreshToken(
          getToken,
          token => getAdminMe(token, {
            signal: controller.signal,
            expectedUserId: userId
          }),
          () => active && !controller.signal.aborted
        );

        if (!active || controller.signal.aborted) return;

        setResult({
          key,
          status: 'authorized',
          profile,
          error: null
        });

      } catch (error) {
        if (!active || controller.signal.aborted) return;

        setResult({
          key,
          profile: null,
          ...classifyAuthorizationError(error)
        });

      } finally {
        clearTimeout(timeout);
      }
    }

    verify();

    return () => {
      active = false;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [key, userId, getToken]);

  const state = resolveAuthorizationState({
    ready,
    signedIn: Boolean(isSignedIn),
    key,
    result
  });

  useEffect(() => {
    if (
      !key ||
      state.status !== 'authorized' ||
      !userId ||
      !sessionId
    ) return;

    return registerSessionRecovery(
      { userId, sessionId },
      refetch
    );
  }, [key, state.status, userId, sessionId, refetch]);

  const value = {
    isLoaded: ready,
    isSignedIn: Boolean(isSignedIn),
    userId,
    sessionId,

    user:
      user?.id === userId
        ? user
        : null,

    adminProfile: state.profile,

    status: state.status,
    loading: state.status === 'loading',
    authorized: state.status === 'authorized',
    forbidden: state.status === 'forbidden',

    error: state.error,

    signOut,
    refetch
  };

  return (
    <AdminAuthContext.Provider value={value}>
      {children}
    </AdminAuthContext.Provider>
  );
}

export function useAdminAuthContext() {
  const context = useContext(AdminAuthContext);

  if (!context) {
    throw new Error('Admin authorization provider missing.');
  }

  return context;
}
