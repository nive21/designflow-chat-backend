require("dotenv").config();
const express = require("express");
const cors = require("cors");
const axios = require("axios");

const app = express();
app.use(cors());
app.use(express.json());

// Env vars
const {
  SF_CLIENT_ID,
  SF_CLIENT_SECRET,
  SF_USERNAME,
  SF_PASSWORD,
  PERPLEXITY_API_KEY,
} = process.env;

let SF_ACCESS_TOKEN = null;
let SF_INSTANCE_URL = null;

// 🔑 Step 1: Authenticate with Salesforce
async function authenticateSalesforce() {
  try {
    const res = await axios.post(
      "https://login.salesforce.com/services/oauth2/token",
      new URLSearchParams({
        grant_type: "password",
        client_id: SF_CLIENT_ID,
        client_secret: SF_CLIENT_SECRET,
        username: SF_USERNAME,
        password: SF_PASSWORD, // append security token if enabled
      }),
      { headers: { "Content-Type": "application/x-www-form-urlencoded" } }
    );

    SF_ACCESS_TOKEN = res.data.access_token;
    SF_INSTANCE_URL = res.data.instance_url;
    console.log("✅ Salesforce Authenticated");
  } catch (err) {
    console.error(
      "❌ Salesforce Auth failed:",
      err.response?.data || err.message
    );
  }
}

// 🔎 Step 2: Query Salesforce Data
async function getSalesforceData(query) {
  if (!SF_ACCESS_TOKEN) await authenticateSalesforce();
  try {
    const res = await axios.get(
      `${SF_INSTANCE_URL}/services/data/v61.0/query`,
      {
        params: { q: query },
        headers: { Authorization: `Bearer ${SF_ACCESS_TOKEN}` },
      }
    );
    console.log("✅ Fetched Salesforce Data", res.data.records);
    return res.data.records;
  } catch (err) {
    console.error(
      "Error fetching Salesforce data:",
      err.response?.data || err.message
    );
    return [];
  }
}

// 🤖 Step 3: Call Perplexity API
async function askPerplexity(question, context) {
  try {
    const prompt = `
      You are an interior design assistant. 
      The customer asked: "${question}"

      Here are the available products and their prices:
      ${context.map((p) => `${p.Product2.Name}: ${p.UnitPrice}`).join("\n")}

      Generate a friendly quote for the customer including:
      - Product recommendations that match their preferences
      - Unit prices
      - Total price
      - Optional short description

      Respond as if you are giving a clear quote to the customer.
    `;

    const res = await axios.post(
      "https://api.perplexity.ai/chat/completions",
      {
        model: "sonar",
        messages: [
          {
            role: "system",
            content:
              "You are an assistant that generates interior design quotes.",
          },
          { role: "user", content: prompt },
        ],
      },
      {
        headers: {
          Authorization: `Bearer ${PERPLEXITY_API_KEY}`,
          "Content-Type": "application/json",
        },
      }
    );

    // console.log("✅ Perplexity Response:", res.data);
    return res.data.choices[0].message.content;
  } catch (err) {
    console.error(
      "Error calling Perplexity:",
      err.response?.data || err.message
    );
    return "Error reaching Perplexity";
  }
}

// 📌 Step 4: API Endpoint for frontend
app.post("/analyze", async (req, res) => {
  const { question } = req.body;

  // Example: pull sample inventory data
  const inventory = await getSalesforceData(
    `SELECT 
        Product2.Name, 
        Product2.Description, 
        UnitPrice, 
        Id
    FROM PricebookEntry
    WHERE Pricebook2.IsStandard = true
      AND IsActive = true
    LIMIT 10
    `
  );

  // Send to Perplexity with Salesforce context
  const answer = await askPerplexity(question, inventory);

  res.json({ answer });
});

// Start server
app.listen(5000, async () => {
  console.log("🚀 Backend running on http://localhost:5000");
  await authenticateSalesforce();
});
