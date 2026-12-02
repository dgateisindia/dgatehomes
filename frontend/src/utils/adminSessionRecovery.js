
function expiredSessionError() {
  const error = new Error('Invalid or expired administrator session.');
  error.status = 401;
  return error;
}

function cancellationError() {
  const error = new Error('Authorization request cancelled.');
  error.name = 'AbortError';
  return error;
}

export async function verifyWithFreshToken(
  getToken,
  verify,
  isActive
) {
  function ensureActive() {
    if (!isActive()) throw cancellationError();
  }

  async function attempt(fresh) {
    ensureActive();

    const token = fresh
      ? await getToken({ skipCache: true })
      : await getToken();

    ensureActive();

    if (!token) throw expiredSessionError();

    const result = await verify(token);

    ensureActive();

    return result;
  }

  try {
    return await attempt(false);
  } catch (error) {
    ensureActive();

    if (error?.status !== 401) {
      throw error;
    }

    // Only the read-only authorization check may be repeated.
    return attempt(true);
  }
}

// Token claims are used only to correlate requests to the
// current UI session. They never establish authorization.
function readSessionIdentity(headers) {
  try {
    const authorization =
      new Headers(headers).get('authorization');

    if (!authorization) return null;

    const match = authorization.match(/^Bearer\s+(\S+)$/i);

    if (!match) return null;

    const segments = match[1].split('.');

    if (segments.length !== 3) return null;

    const encoded = segments[1];

    if (
      !encoded ||
      encoded.length > 16000 ||
      !/^[A-Za-z0-9_-]+$/.test(encoded)
    ) {
      return null;
    }

    const normalized = encoded
      .replace(/-/g, '+')
      .replace(/_/g, '/');

    const padded = normalized.padEnd(
      Math.ceil(normalized.length / 4) * 4,
      '='
    );

    const claims = JSON.parse(atob(padded));

    if (
      typeof claims.sub !== 'string' ||
      typeof claims.sid !== 'string' ||
      !claims.sub ||
      !claims.sid
    ) {
      return null;
    }

    return {
      userId: claims.sub,
      sessionId: claims.sid
    };

  } catch {
    return null;
  }
}

let currentRegistration = null;

export function registerSessionRecovery(
  identity,
  onExpired
) {
  const registration = {
    userId: identity.userId,
    sessionId: identity.sessionId,
    onExpired,
    notified: false
  };

  currentRegistration = registration;

  return () => {
    if (currentRegistration === registration) {
      currentRegistration = null;
    }
  };
}

export function captureSessionRecovery(url, headers) {
  const registration = currentRegistration;

  if (!registration) return () => {};

  let pathname;

  try {
    pathname = new URL(
      String(url),
      'http://localhost'
    ).pathname;
  } catch {
    return () => {};
  }

  if (
    !/\/api\/admin(?:\/|$)/.test(pathname) ||
    /\/api\/admin\/me\/?$/.test(pathname)
  ) {
    return () => {};
  }

  const identity = readSessionIdentity(headers);

  if (
    !identity ||
    identity.userId !== registration.userId ||
    identity.sessionId !== registration.sessionId
  ) {
    return () => {};
  }

  // Capture the exact registration at request start.
  // Late responses from an old session or revision are ignored.
  return status => {
    if (
      status !== 401 ||
      currentRegistration !== registration ||
      registration.notified
    ) {
      return;
    }

    registration.notified = true;
    registration.onExpired();
  };
}


export function captureMutationSession(headers) {
  const registration = currentRegistration;
  const identity = readSessionIdentity(headers);

  if (
    !registration ||
    !identity ||
    identity.userId !== registration.userId ||
    identity.sessionId !== registration.sessionId
  ) {
    return null;
  }

  return {
    userId: identity.userId,
    sessionId: identity.sessionId,
    isCurrent: () => currentRegistration === registration
  };
}
