import fetch from 'node-fetch'
const checkPincode = async (pincode) => {
  const response = await fetch(
    `https://api.postalpincode.in/pincode/${pincode}`
  );
  const data = await response.json();

  if (
    !data ||
    data[0]?.Status !== "Success" ||
    !data[0]?.PostOffice?.length
  ) {
    return null;
  }

  const postOffice = data[0].PostOffice[0];

  return {
    city: postOffice.Block || postOffice.Name,
    state: postOffice.State,
  };
};

export default checkPincode;
