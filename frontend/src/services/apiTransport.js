import { API_BASE_URL } from '../config/api.js';
import { prepareAdminMutation } from '../utils/adminMutationKeys.js';
import { captureSessionRecovery } from '../utils/adminSessionRecovery.js';
import { inspectApiResponse } from './apiResponseContract.js';

export const API_TIMEOUTS = Object.freeze({
  read: 30000,
  mutation: 60000,
  imageUpload: 180000
});

function createTimeoutError() {
  const error = new Error(
    'The request timed out. Check the current state before retrying.'
  );

  error.name = 'TimeoutError';
  error.code = 'API_TIMEOUT';

  return error;
}

function createCancellationError() {
  const error = new Error(
    'The request was cancelled.'
  );

  error.name = 'AbortError';
  error.code = 'API_CANCELLED';

  return error;
}

export function resolveApiTimeout(method = 'GET') {
  const normalized = String(method).toUpperCase();

  return ['GET', 'HEAD', 'OPTIONS'].includes(normalized)
    ? API_TIMEOUTS.read
    : API_TIMEOUTS.mutation;
}

export async function fetchWithApiTimeout(
  url,
  options = {},
  fetchImplementation = globalThis.fetch
) {
  const {
    signal: parentSignal,
    timeoutMs,
    ...requestOptions
  } = options;

  const defaultTimeout = resolveApiTimeout(
    requestOptions.method || 'GET'
  );

  const deadline =
    Number.isSafeInteger(timeoutMs) &&
    timeoutMs > 0
      ? Math.min(timeoutMs, defaultTimeout)
      : defaultTimeout;

  if (parentSignal?.aborted) {
    throw createCancellationError();
  }

  const notifySessionRecovery = captureSessionRecovery(
    url, requestOptions.headers
  );

  let mutation = null;

  const controller = new AbortController();

  let timer;
  let terminationError = null;
  let rejectTermination;

  const termination = new Promise(
    (_, reject) => {
      rejectTermination = reject;
    }
  );

  function terminate(error) {
    if (terminationError) return;

    terminationError = error;

    rejectTermination(error);
    controller.abort(error);
  }

  const onParentAbort = () => {
    terminate(createCancellationError());
  };

  try {
    parentSignal?.addEventListener(
      'abort',
      onParentAbort,
      { once: true }
    );

    timer = setTimeout(() => {
      terminate(createTimeoutError());
    }, deadline);

    const request = async () => {
      mutation = await prepareAdminMutation(
        url,
        { ...requestOptions, signal: controller.signal },
        API_BASE_URL
      );

      if (terminationError || controller.signal.aborted) {
        mutation?.release();
        throw terminationError || createCancellationError();
      }
      const response = await fetchImplementation(
        url,
        {
          ...requestOptions,
          ...(mutation ? {
            headers: mutation.headers,
            redirect: 'error'
          } : {}),
          signal: controller.signal
        }
      );

      // Complete the response body within the same deadline.
      // Keep the original Response for existing service consumers.
      if (
        response &&
        typeof response.clone === 'function' &&
        response.body !== null
      ) {
        await inspectApiResponse(
          response,
          url,
          requestOptions.method || 'GET'
        );
      }

      if (terminationError) {
        throw terminationError;
      }

      if (mutation && response.ok) {
        if (
          response.body === null ||
          response.status === 204 ||
          response.status === 205
        ) {
          throw new Error('Mutation completion could not be confirmed.');
        }

        mutation.confirm();
      }

      notifySessionRecovery(response.status);
      return response;
    };

    return await Promise.race([
      request(),
      termination
    ]);

  } catch (error) {
    if (terminationError) {
      throw terminationError;
    }

    throw error;

  } finally {
    mutation?.release();
    clearTimeout(timer);

    parentSignal?.removeEventListener(
      'abort',
      onParentAbort
    );
  }
}
