
export function createAdminMutationGuard() {
  let active = false;

  return {
    isActive() {
      return active;
    },

    wrap(handler) {
      if (typeof handler !== 'function') {
        throw new Error('Invalid administrator mutation handler.');
      }

      return async function guardedMutation(...args) {
        if (active) {
          // Prevent native form submission even when a
          // duplicate submit event is rejected.
          const event = args[0];

          if (
            event &&
            typeof event.preventDefault === 'function'
          ) {
            event.preventDefault();
          }

          return undefined;
        }

        // Acquire synchronously, before any asynchronous work.
        active = true;

        try {
          return await handler.apply(this, args);
        } finally {
          active = false;
        }
      };
    }
  };
}
