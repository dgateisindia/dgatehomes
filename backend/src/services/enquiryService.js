
const enquiryRepository = require('../repositories/enquiryRepository');

async function submitEnquiry(enquiryData) {
  // Eligibility is checked inside the insert transaction.
  // Previously completed submissions can be replayed without another insert.

  const enquiryId =
    await enquiryRepository.createEnquiryWithActivity(enquiryData);

  return {
    propertyFound: true,
    enquiryId
  };
}

module.exports = { submitEnquiry };
