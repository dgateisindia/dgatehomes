
export const PUBLIC_PAGE_SIZE = 12;
export const MAX_PUBLIC_OFFSET = 100000;

export function maximumAccessiblePage(limit = PUBLIC_PAGE_SIZE) {
  return Math.floor(MAX_PUBLIC_OFFSET / limit) + 1;
}

export function normalizePublicPage(value, limit = PUBLIC_PAGE_SIZE) {
  if (typeof value !== 'number' && typeof value !== 'string') {
    return 1;
  }

  const text = String(value);

  if (!/^[0-9]+$/.test(text)) return 1;

  const number = Number(text);

  if (
    !Number.isSafeInteger(number) ||
    number < 1 ||
    number > maximumAccessiblePage(limit)
  ) {
    return 1;
  }

  return number;
}

export function validatePropertyListing(response, requestedPage, requestedLimit) {
  if (
    !response ||
    response.success !== true ||
    !Array.isArray(response.data) ||
    !response.pagination ||
    typeof response.pagination !== 'object'
  ) {
    throw new Error('Unable to load a valid property listing.');
  }

  const { page, limit, total, totalPages } = response.pagination;

  if (
    ![page, limit, total, totalPages].every(Number.isSafeInteger) ||
    page < 1 ||
    limit < 1 ||
    limit > 50 ||
    total < 0 ||
    totalPages < 0 ||
    page !== requestedPage ||
    limit !== requestedLimit ||
    totalPages !== Math.ceil(total / limit) ||
    response.data.length > limit
  ) {
    throw new Error('Invalid property pagination response.');
  }

  const identities = new Set();

  for (const item of response.data) {
    if (!item || typeof item !== 'object') {
      throw new Error('Invalid property listing record.');
    }

    const id = typeof item.id === 'number' || typeof item.id === 'string'
      ? String(item.id)
      : '';

    if (
      !/^[1-9][0-9]*$/.test(id) ||
      identities.has(id)
    ) {
      throw new Error('Invalid or duplicate property identifier.');
    }

    identities.add(id);
  }

  return {
    data: response.data,
    pagination: {
      page,
      limit,
      total,
      totalPages,
      accessiblePages: Math.min(
        totalPages,
        maximumAccessiblePage(limit)
      )
    }
  };
}

export function getCorrectedPage(pagination) {
  if (!pagination) return 1;

  const last = Math.max(
    1,
    Math.min(
      pagination.totalPages,
      maximumAccessiblePage(pagination.limit)
    )
  );

  return Math.min(pagination.page, last);
}

export function getVisiblePages(page, totalPages) {
  if (
    !Number.isSafeInteger(totalPages) ||
    totalPages <= 0
  ) {
    return [];
  }

  const current = Math.max(1, Math.min(page, totalPages));
  const pages = new Set([1, totalPages, current]);

  for (let number = current - 2; number <= current + 2; number++) {
    if (number >= 1 && number <= totalPages) {
      pages.add(number);
    }
  }

  return [...pages].sort((left, right) => left - right);
}

export function createPropertyRequest(loader, timeoutMs = 20000) {
  const controller = new AbortController();

  let cancelled = false;
  let timer;
  let rejectCancellation;

  const interruption = new Promise((resolve, reject) => {
    rejectCancellation = reject;
  });

  const task = Promise.resolve().then(() => {
    if (controller.signal.aborted) {
      throw new Error('Property request cancelled.');
    }

    return loader(controller.signal);
  });

  timer = setTimeout(() => {
    rejectCancellation(new Error(
      'Property request timed out. Please try again.'
    ));

    controller.abort();
  }, timeoutMs);

  const promise = Promise.race([
    task,
    interruption
  ]).finally(() => {
    clearTimeout(timer);
  });

  return {
    signal: controller.signal,
    promise,

    isCancelled() {
      return cancelled;
    },

    cancel() {
      if (cancelled) return;

      cancelled = true;
      clearTimeout(timer);

      rejectCancellation(new Error('Property request cancelled.'));
      controller.abort();
    }
  };
}
