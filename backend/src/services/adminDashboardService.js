const adminDashboardRepository = require('../repositories/adminDashboardRepository');

/**
 * Gathers aggregate metrics, recent records, and upcoming follow-ups for the Admin Dashboard.
 * Leverages Promise.all for concurrent execution of independent SQL queries.
 *
 * @returns {Promise<{ summary: Object, recentEnquiries: Array, recentProperties: Array, upcomingFollowUps: Array }>}
 */
async function getDashboardSummary() {

  return adminDashboardRepository.withDashboardSnapshot(async connection => {

    const propertyMetrics =
      await adminDashboardRepository.getPropertySummaryMetrics(connection);

    const asOf = propertyMetrics.asOf;

    const enquiryMetrics =
      await adminDashboardRepository.getEnquirySummaryMetrics(connection, asOf);

    const recentProperties =
      await adminDashboardRepository.getRecentProperties(5, connection, asOf);

    const recentEnquiries =
      await adminDashboardRepository.getRecentEnquiries(5, connection);

    const upcomingFollowUps =
      await adminDashboardRepository.getUpcomingFollowUps(5, connection, asOf);

  const summary = {
    // Property metrics
    totalProperties: propertyMetrics.totalProperties,
    publishedProperties: propertyMetrics.publishedProperties,
    publishedStatusProperties: propertyMetrics.publishedStatusProperties,
    expiredPublishedProperties: propertyMetrics.expiredPublishedProperties,
    draftProperties: propertyMetrics.draftProperties,
    archivedProperties: propertyMetrics.archivedProperties,
    featuredProperties: propertyMetrics.featuredProperties,
    propertiesPublishedThisMonth: propertyMetrics.propertiesPublishedThisMonth,

    // Enquiry metrics
    totalEnquiries: enquiryMetrics.totalEnquiries,
    newEnquiries: enquiryMetrics.newEnquiries,
    contactedEnquiries: enquiryMetrics.contactedEnquiries,
    inProgressEnquiries: enquiryMetrics.inProgressEnquiries,
    closedEnquiries: enquiryMetrics.closedEnquiries,
    overdueFollowUps: enquiryMetrics.overdueFollowUps,
    enquiriesToday: enquiryMetrics.enquiriesToday,
    enquiriesThisWeek: enquiryMetrics.enquiriesThisWeek,
  };

  return {
    summary,
    recentEnquiries,
    recentProperties,
    upcomingFollowUps,
    asOf
  };

  });
}

module.exports = {
  getDashboardSummary,
};
