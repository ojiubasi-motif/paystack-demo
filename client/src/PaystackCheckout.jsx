// client/src/PaystackCheckout.jsx
// This file covers STEP 2 (Popup) and kicks off STEP 3 (Verify)
//
// Install: npm install @paystack/inline-js
// Or load via CDN in index.html: <script src="https://js.paystack.co/v2/inline.js"></script>

import { useState } from "react";
import PaystackPop from "@paystack/inline-js"; // npm package (Popup V2)

const BACKEND_URL = "http://localhost:3003";
const PAYSTACK_PUBLIC_KEY = import.meta.env.VITE_PAYSTACK_PUBLIC_KEY; // pk_test_...

export default function PaystackCheckout() {
  const [form, setForm] = useState({ name: "", email: "", amount: "" });
  const [status, setStatus] = useState(null); // null | "loading" | "success" | "error"
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");

  function handleChange(e) {
    setForm((f) => ({ ...f, [e.target.name]: e.target.value }));
  }

  async function handlePay() {
    const { name, email, amount } = form;
    if (!email || !amount || isNaN(amount) || Number(amount) <= 0) {
      setError("Please enter a valid email and amount.");
      return;
    }

    setError("");
    setStatus("loading");

    // ── STEP 1: Call our backend to initialize the transaction ───────────────
    // Backend generates the reference and calls Paystack's /transaction/initialize.
    // We receive back the access_code (and reference) to open the Popup.
    let access_code, reference;
    try {
      const res = await fetch(`${BACKEND_URL}/api/payment/initialize`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, amount: Number(amount) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Initialization failed");
      access_code = data.access_code;
      reference = data.reference;
    } catch (err) {
      setStatus("error");
      setError(err.message);
      return;
    }

    // ── STEP 2: Open the Paystack Popup using the access_code ────────────────
    // resumeTransaction() loads the checkout for the exact transaction we
    // initialized on the backend. This is the Popup V2 API.
    const popup = new PaystackPop();
    popup.resumeTransaction(access_code, {
      onSuccess(transaction) {
        // transaction.reference is the same reference our backend generated.
        // Now verify server-side before delivering value.
        verifyPayment(transaction.reference, Number(amount));
      },
      onCancel() {
        setStatus(null);
        setError("Payment was cancelled.");
      },
    });
  }

  // ── STEP 3: Verify the transaction on our backend ─────────────────────────
  // We pass expected_amount so the server can confirm no tampering occurred.
  async function verifyPayment(reference, amount) {
    setStatus("loading");
    try {
      const res = await fetch(
        `${BACKEND_URL}/api/payment/verify/${reference}?expected_amount=${amount}`
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Verification failed");
      setStatus("success");
      setResult(data);
    } catch (err) {
      setStatus("error");
      setError(err.message);
    }
  }

  // ── Render ─────────────────────────────────────────────────────────────────
  if (status === "success" && result) {
    return (
      <div className="card success">
        <h2>✅ Payment Successful</h2>
        <table>
          <tbody>
            <tr><td>Reference</td><td>{result.reference}</td></tr>
            <tr><td>Amount</td><td>₦{result.amount.toLocaleString()}</td></tr>
            <tr><td>Email</td><td>{result.email}</td></tr>
            <tr><td>Channel</td><td>{result.channel}</td></tr>
            <tr><td>Paid At</td><td>{new Date(result.paid_at).toLocaleString()}</td></tr>
          </tbody>
        </table>
        <button onClick={() => { setStatus(null); setResult(null); setForm({ name: "", email: "", amount: "" }); }}>
          New Payment
        </button>
      </div>
    );
  }

  return (
    <div className="card">
      <h2>Checkout</h2>

      {error && <p className="error">{error}</p>}

      <label>Full Name</label>
      <input
        name="name"
        value={form.name}
        onChange={handleChange}
        placeholder="Adebayo Okafor"
      />

      <label>Email *</label>
      <input
        name="email"
        type="email"
        value={form.email}
        onChange={handleChange}
        placeholder="customer@email.com"
      />

      <label>Amount (NGN) *</label>
      <input
        name="amount"
        type="number"
        min="1"
        value={form.amount}
        onChange={handleChange}
        placeholder="5000"
      />

      <button onClick={handlePay} disabled={status === "loading"}>
        {status === "loading" ? "Processing…" : "Pay with Paystack"}
      </button>
    </div>
  );
}