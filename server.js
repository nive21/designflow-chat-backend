const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");
const axios = require("axios");
const { getSalesforceData } = require("./salesforce");

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());

// --- Call Perplexity ---
async function askPerplexity(question, context) {
  try {
    const prompt = `
      You are an interior design assistant. 
      The customer asked: "${question}"

      Here are the available products and their prices:
      ${context.map((p) => `${p.Product2.Name}: $${p.UnitPrice}`).join("\n")}

      Generate a friendly quote for the customer including:
      - Product recommendations
      - Unit prices
      - Total price
      - Short descriptions

      Limit to 950 characters.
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
      { headers: { Authorization: `Bearer ${process.env.PERPLEXITY_API_KEY}` } }
    );

    return res.data.choices[0].message.content;
  } catch (err) {
    console.error(
      "❌ Error calling Perplexity:",
      err.response?.data || err.message
    );
    return "Error reaching Perplexity";
  }
}

// --- Call OpenAI DALL·E ---
async function visualizeProducts(description) {
  try {
    const res = await axios.post(
      "https://api.openai.com/v1/images/generations",
      {
        model: "dall-e-2",
        prompt: description,
        size: "512x512",
      },
      { headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}` } }
    );

    return res.data.data[0].url;
  } catch (err) {
    console.error(
      "❌ Error calling OpenAI:",
      err.response?.data || err.message
    );
    return null;
  }
}

// --- API endpoint: Analyze & generate quote ---
app.post("/analyze", async (req, res) => {
  const { question } = req.body;

  const inventory = await getSalesforceData(
    `SELECT Product2.Name, Product2.Description, UnitPrice, Id
     FROM PricebookEntry
     WHERE Pricebook2.IsStandard = true AND IsActive = true
     LIMIT 10`
  );

  // Get Perplexity answer
  let answer = await askPerplexity(question, inventory);

  // Clean formatting
  answer = answer
    .replace(/<[^>]*>/g, "") // remove HTML tags
    .replace(/\[([^\]]+)\]\([^\)]+\)/g, "$1") // remove markdown links
    .replace(/<b>(.*?)<\/b>/g, "**$1**") // convert HTML bold to **
    .trim();

  // Build table data
  const tableData = inventory.map((item) => ({
    name: item.Product2.Name,
    description: item.Product2.Description,
    price: item.UnitPrice,
  }));

  // Compute total
  const total = tableData.reduce((acc, item) => acc + item.price, 0);

  res.json({ answer, tableData, total });
});

// --- API endpoint: Visualize products ---
app.post("/visualize-products", async (req, res) => {
  const { description } = req.body;
  const maxLen = 950;
  const imageUrl = await visualizeProducts(
    description.length > maxLen ? description.slice(0, maxLen) : description
  );
  if (!imageUrl) {
    return res.status(500).json({ error: "Image generation failed" });
  }

  res.json({ imageUrl });
});

const PORT = 5000;
app.listen(PORT, () => console.log(`🚀 Server running on port ${PORT}`));
