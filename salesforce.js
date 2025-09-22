const axios = require("axios");
const dotenv = require("dotenv");
dotenv.config();

let accessToken = null;
let instanceUrl = null;

// Authenticate to Salesforce
async function authenticate() {
  try {
    const res = await axios.post(
      `${process.env.SF_LOGIN_URL}/services/oauth2/token`,
      new URLSearchParams({
        grant_type: "password",
        client_id: process.env.SF_CLIENT_ID,
        client_secret: process.env.SF_CLIENT_SECRET,
        username: process.env.SF_USERNAME,
        password: process.env.SF_PASSWORD,
      }),
      { headers: { "Content-Type": "application/x-www-form-urlencoded" } }
    );

    accessToken = res.data.access_token;
    instanceUrl = res.data.instance_url;

    return { accessToken, instanceUrl };
  } catch (err) {
    console.error(
      "❌ Error authenticating to Salesforce:",
      err.response?.data || err.message
    );
    throw new Error("Salesforce authentication failed");
  }
}

// Run SOQL query
async function getSalesforceData(query) {
  if (!accessToken || !instanceUrl) {
    await authenticate();
  }

  const res = await axios.get(
    `${instanceUrl}/services/data/v57.0/query?q=${encodeURIComponent(query)}`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );

  return res.data.records;
}

module.exports = { getSalesforceData };
