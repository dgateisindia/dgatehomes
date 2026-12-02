
function contractError(response, code, message) {
  const error = new Error(message);

  error.name = 'ApiContractError';
  error.code = code;
  error.status = response.status;

  const requestId = response.headers?.get(
    'x-request-id'
  );

  if (
    typeof requestId === 'string' &&
    /^[A-Za-z0-9_-]{1,128}$/.test(requestId)
  ) {
    error.requestId = requestId;
  }

  return error;
}

function isHealthEndpoint(url) {
  try {
    const parsed = new URL(
      String(url),
      'http://localhost'
    );

    return /\/api\/health\/?$/.test(
      parsed.pathname
    );
  } catch {
    return false;
  }
}

export function validateApiSuccess(
  response,
  payload,
  url
) {
  if (!response.ok) {
    return payload;
  }

  if (
    response.status === 204 ||
    response.status === 205
  ) {
    return payload;
  }

  if (isHealthEndpoint(url)) {
    if (
      !payload ||
      typeof payload !== 'object' ||
      Array.isArray(payload) ||
      payload.status !== 'ok' ||
      payload.database !== 'connected'
    ) {
      throw contractError(
        response,
        'INVALID_HEALTH_RESPONSE',
        'Invalid server health response.'
      );
    }

    return payload;
  }

  if (
    !payload ||
    typeof payload !== 'object' ||
    Array.isArray(payload)
  ) {
    throw contractError(
      response,
      'INVALID_API_RESPONSE',
      'The server returned an invalid response.'
    );
  }

  if (payload.success !== true) {
    throw contractError(
      response,
      'UNCONFIRMED_API_SUCCESS',
      'The server did not confirm successful completion.'
    );
  }

  const hasData =
    Object.prototype.hasOwnProperty.call(
      payload,
      'data'
    ) &&
    payload.data !== undefined;

  const hasMessage =
    typeof payload.message === 'string' &&
    payload.message.trim().length > 0;

  if (!hasData && !hasMessage) {
    throw contractError(
      response,
      'INCOMPLETE_API_RESPONSE',
      'The server response is incomplete.'
    );
  }

  return payload;
}

export async function inspectApiResponse(
  response,
  url,
  method = 'GET'
) {
  if (!response || typeof response.clone !== 'function') {
    throw new Error(
      'Invalid HTTP response object.'
    );
  }

  if (
    String(method).toUpperCase() === 'HEAD' ||
    response.status === 204 ||
    response.status === 205
  ) {
    return;
  }

  // Retain existing HTTP error status handling.
  // Read the body within the shared transport deadline.
  if (!response.ok) {
    await response.clone().arrayBuffer();
    return;
  }

  let payload;

  try {
    payload = await response.clone().json();
  } catch {
    throw contractError(
      response,
      'INVALID_API_JSON',
      'The server returned an unreadable response.'
    );
  }

  validateApiSuccess(
    response,
    payload,
    url
  );
}
