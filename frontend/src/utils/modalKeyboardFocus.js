// Returns the focus target when Tab must be contained.
// null means the browser should perform normal navigation.

export function getModalTabTarget(
  elements, activeElement, backwards, dialog
) {
  if (elements.length === 0) return dialog;

  const first = elements[0];
  const last = elements[elements.length - 1];

  if (!elements.includes(activeElement)) {
    return backwards ? last : first;
  }

  if (backwards && activeElement === first) {
    return last;
  }

  if (!backwards && activeElement === last) {
    return first;
  }

  return null;
}
