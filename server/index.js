// server/index.js
// npm install express cors dotenv node-fetch
// node-fetch v2 for CommonJS: npm install node-fetch@2

require("dotenv").config();
const express = require("express");
const cors = require("cors");
const fetch = require("node-fetch");
const crypto = require("crypto");

const app = express();
app.use(cors({ origin: "http://localhost:5173" })); // React dev server
app.use(express.json());

const PAYSTACK_SECRET_KEY = process.env.PAYSTACK_SECRET_KEY;
const PAYSTACK_BASE_URL = "https://api.paystack.co";

// ─── Helper: generate a unique transaction reference ──────────────────────────
// Paystack allows only: letters, digits, -, ., =
// We use a timestamp + random hex to guarantee uniqueness per request.
function generateReference() {
  const timestamp = Date.now().toString(36).toUpperCase();
  const random = crypto.randomBytes(4).toString("hex").toUpperCase();
  return `TXN-${timestamp}-${random}`;
}
 
// ─── STEP 1: Initialize Transaction ──────────────────────────────────────────
// Docs: POST https://api.paystack.co/transaction/initialize
// Required body: { email, amount (in kobo) }
// Returns: { access_code, reference, authorization_url }
//
// We generate the reference HERE on the backend so we fully control it.
// The frontend never touches the secret key.
app.post("/api/payment/initialize", async (req, res) => {
  const { email, amount, name } = req.body;

  // Basic validation
  if (!email || !amount) {
    return res.status(400).json({ error: "email and amount are required" });
  }

  // Generate reference server-side before calling Paystack
  const reference = generateReference();

  try {
    const paystackRes = await fetch(`${PAYSTACK_BASE_URL}/transaction/initialize`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${PAYSTACK_SECRET_KEY}`, // Secret key — server only!
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        email,
        amount: amount * 100, // Paystack expects kobo (NGN × 100)
        reference,            // Our backend-generated reference
        currency: "NGN",
        metadata: {
          custom_fields: [
            { display_name: "Customer Name", variable_name: "name", value: name || "" },
          ],
        },
      }),
    });

    const data = await paystackRes.json();

    if (!data.status) {
      // data.status is the API call status (true/false), NOT the transaction status
      return res.status(400).json({ error: data.message });
    }

    // Return access_code and reference to the frontend.
    // The frontend uses access_code to open the Popup.
    // The frontend holds reference to call /verify after payment.
    res.json({
      access_code: data.data.access_code,
      reference: data.data.reference,
    });
  } catch (err) {
    console.error("Paystack initialize error:", err);
    res.status(500).json({ error: "Failed to initialize transaction" });
  }
});

// ─── STEP 3: Verify Transaction ───────────────────────────────────────────────
// Docs: GET https://api.paystack.co/transaction/verify/:reference
//
// IMPORTANT: response.status = API call status (true/false)
//            response.data.status = transaction status ("success" | "failed" | "abandoned")
// Always check BOTH. Also verify the amount matches what you expect.
app.get("/api/payment/verify/:reference", async (req, res) => {
  const { reference } = req.params;

  try {
    const paystackRes = await fetch(
      `${PAYSTACK_BASE_URL}/transaction/verify/${encodeURIComponent(reference)}`,
      {
        headers: {
          Authorization: `Bearer ${PAYSTACK_SECRET_KEY}`,
        },
      }
    );

    const data = await paystackRes.json();

    if (!data.status) {
      return res.status(400).json({ error: data.message });
    }

    const transaction = data.data;
    
    console.log("Paystack verify response:", transaction);
    // ⚠ Always verify the amount matches your expected charge.
    // Prevents a customer from tampering with the amount on the frontend.
    const EXPECTED_AMOUNT_KOBO = req.query.expected_amount
      ? parseInt(req.query.expected_amount) * 100
      : null;

    if (EXPECTED_AMOUNT_KOBO && transaction.amount !== EXPECTED_AMOUNT_KOBO) {
      return res.status(400).json({ error: "Amount mismatch — possible tampering" });
    }

    // transaction.status: "success" | "failed" | "abandoned"
    if (transaction.status !== "success") {
      return res.status(400).json({
        error: `Transaction not successful. Status: ${transaction.status}`,
      });
    }

    // ✅ Transaction is verified. Deliver value to the customer here.
    // e.g. update your database, send a confirmation email, etc.
    res.json({
      status: "success",
      reference: transaction.reference,
      amount: transaction.amount / 100, // Convert back from kobo to NGN
      email: transaction.customer.email,
      paid_at: transaction.paid_at,
      channel: transaction.channel, // "card", "bank", "mobile_money", etc.
    });
  } catch (err) {
    console.error("Paystack verify error:", err);
    res.status(500).json({ error: "Failed to verify transaction" });
  }
});

const PORT = process.env.PORT || 3003;
app.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));