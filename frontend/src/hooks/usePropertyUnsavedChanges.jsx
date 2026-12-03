import { useCallback, useEffect, useRef, useState } from 'react';
import { useBlocker } from 'react-router-dom';

import {
  propertyFormSnapshot,
  hasUnsavedPropertyChanges,
  shouldProtectPropertyNavigation
} from '../utils/propertyUnsavedChanges.js';

export function usePropertyUnsavedChanges({
  formData,
  initialLoading,
  dependencyError,
  submitting
}) {
  const [savedSnapshot, setSavedSnapshot] = useState(null);

  const savedRef = useRef(null);
  const approvedNavigationRef = useRef(false);

  const currentSnapshot = propertyFormSnapshot(formData);

  const isDirty = !initialLoading &&
    !dependencyError &&
    hasUnsavedPropertyChanges(savedSnapshot, currentSnapshot);

  const markSaved = useCallback((savedForm) => {
    const snapshot = propertyFormSnapshot(savedForm);

    savedRef.current = snapshot;
    setSavedSnapshot(snapshot);
  }, []);

  const markLoaded = useCallback((loadedForm) => {
    approvedNavigationRef.current = false;
    markSaved(loadedForm);
  }, [markSaved]);

  const allowSavedNavigation = useCallback(() => {
    approvedNavigationRef.current = true;
  }, []);

  const blocker = useBlocker(
    useCallback(({ currentLocation, nextLocation }) => {
      if (
        currentLocation.pathname === nextLocation.pathname &&
        currentLocation.search === nextLocation.search &&
        currentLocation.hash === nextLocation.hash
      ) {
        return false;
      }

      return shouldProtectPropertyNavigation({
        savedSnapshot: savedRef.current,
        currentSnapshot,
        loading: initialLoading,
        dependencyError: Boolean(dependencyError),
        submitting,
        approvedNavigation: approvedNavigationRef.current
      });
    }, [
      currentSnapshot,
      initialLoading,
      dependencyError,
      submitting
    ])
  );

  useEffect(() => {
    if (!isDirty && !submitting) return;

    const onBeforeUnload = (event) => {
      if (approvedNavigationRef.current) return;

      event.preventDefault();
      event.returnValue = '';
    };

    window.addEventListener('beforeunload', onBeforeUnload);

    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [isDirty, submitting]);

  return {
    isDirty,
    blocker,
    markLoaded,
    markSaved,
    allowSavedNavigation
  };
}

export function UnsavedPropertyDialog({
  blocker,
  submitting
}) {
  const dialogRef = useRef(null);

  useEffect(() => {
    const dialog = dialogRef.current;

    if (!dialog) return;

    if (blocker.state === 'blocked') {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [blocker.state]);

  const stay = () => {
    if (blocker.state === 'blocked') {
      blocker.reset();
    }
  };

  const leave = () => {
    if (
      blocker.state === 'blocked' &&
      !submitting
    ) {
      blocker.proceed();
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="property-unsaved-heading"
      aria-describedby="property-unsaved-message"
      onCancel={(event) => {
        event.preventDefault();
        stay();
      }}
      className="property-unsaved-dialog"
    >
      <h2 id="property-unsaved-heading">
        {submitting ? 'Save in progress' : 'Unsaved changes'}
      </h2>

      <p id="property-unsaved-message">
        {submitting
          ? 'Please wait until the property save completes.'
          : 'You have unsaved property changes. Leaving this page will discard changes that have not been saved.'}
      </p>

      <div className="property-unsaved-actions">
        <button
          type="button"
          autoFocus
          onClick={stay}
          className="property-unsaved-stay"
        >
          Continue Editing
        </button>

        {!submitting && (
          <button
            type="button"
            onClick={leave}
            className="property-unsaved-leave"
          >
            Discard &amp; Leave
          </button>
        )}
      </div>
    </dialog>
  );
}
