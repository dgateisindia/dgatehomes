const adminProfileRepository =
  require('../repositories/adminProfileRepository');

async function authorizeAdminUser(clerkUserId) {
  if (
    typeof clerkUserId !== 'string' ||
    !clerkUserId ||
    clerkUserId !== clerkUserId.trim()
  ) {
    return {
      authorized: false,
      reason: 'INVALID_CLERK_ID',
    };
  }

  const profile =
    await adminProfileRepository.findByClerkUserId(clerkUserId);

  if (!profile) {
    return {
      authorized: false,
      reason: 'PROFILE_NOT_FOUND',
    };
  }

  if (Number(profile.is_active) !== 1) {
    return {
      authorized: false,
      reason: 'ACCOUNT_INACTIVE',
    };
  }

  if (!['admin', 'super_admin'].includes(profile.role)) {
    return {
      authorized: false,
      reason: 'INVALID_ADMIN_ROLE',
    };
  }

  return {
    authorized: true,
    admin: {
      id: profile.id,
      clerkUserId: profile.clerk_user_id,
      displayName: profile.display_name || 'Administrator',
      role: profile.role,
    },
  };
}

module.exports = {
  authorizeAdminUser,
};