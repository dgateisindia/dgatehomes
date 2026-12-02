
export function authorizationKey(userId, sessionId, revision = 0) {
  if (
    typeof userId !== 'string' ||
    !userId ||
    typeof sessionId !== 'string' ||
    !sessionId
  ) {
    return null;
  }

  return JSON.stringify([userId, sessionId, revision]);
}

export function validateAdminProfile(response, expectedUserId) {
  const profile = response?.data;

  if (
    response?.success !== true ||
    !profile ||
    typeof profile.clerkUserId !== 'string' ||
    !/^user_[A-Za-z0-9]+$/.test(profile.clerkUserId) ||
    typeof profile.displayName !== 'string' ||
    !['admin', 'super_admin'].includes(profile.role)
  ) {
    throw new Error('Invalid administrator profile.');
  }

  if (
    expectedUserId &&
    profile.clerkUserId !== expectedUserId
  ) {
    throw new Error('Administrator identity changed.');
  }

  return {
    clerkUserId: profile.clerkUserId,
    displayName: profile.displayName,
    role: profile.role
  };
}

export function classifyAuthorizationError(error) {
  if (error?.status === 403) {
    return {
      status: 'forbidden',
      error: 'Active administrator privileges required.'
    };
  }

  if (error?.status === 401) {
    return {
      status: 'expired',
      error: 'Session expired or invalid. Sign in again.'
    };
  }

  if (error?.status === 429) {
    return {
      status: 'unavailable',
      error: 'Too many requests. Please retry shortly.'
    };
  }

  return {
    status: 'unavailable',
    error: 'Authorization service unavailable. Please retry.'
  };
}

export function resolveAuthorizationState({
  ready,
  signedIn,
  key,
  result
}) {
  if (!ready) {
    return {
      status: 'loading',
      profile: null,
      error: null
    };
  }

  if (!signedIn) {
    return {
      status: 'signed_out',
      profile: null,
      error: null
    };
  }

  if (!key) {
    return {
      status: 'expired',
      profile: null,
      error: 'No valid administrator session.'
    };
  }

  if (!result || result.key !== key) {
    return {
      status: 'loading',
      profile: null,
      error: null
    };
  }

  return {
    status: result.status,
    profile:
      result.status === 'authorized'
        ? result.profile
        : null,
    error: result.error || null
  };
}
