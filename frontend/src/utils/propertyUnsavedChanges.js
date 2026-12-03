export function propertyFormSnapshot(form = {}) {
  const normalized = { ...form };

  // Association selections are sets, not ordered lists.
  for (const field of ['amenity_ids', 'tag_ids']) {
    if (Array.isArray(normalized[field])) {
      normalized[field] = [...normalized[field]]
        .map(String)
        .sort();
    }
  }

  return JSON.stringify(normalized);
}

export function hasUnsavedPropertyChanges(
  savedSnapshot,
  currentSnapshot
) {
  return savedSnapshot !== null &&
    savedSnapshot !== currentSnapshot;
}

export function shouldProtectPropertyNavigation({
  savedSnapshot,
  currentSnapshot,
  loading = false,
  dependencyError = false,
  submitting = false,
  approvedNavigation = false
}) {
  if (approvedNavigation || loading || dependencyError) {
    return false;
  }

  return submitting ||
    hasUnsavedPropertyChanges(savedSnapshot, currentSnapshot);
}
