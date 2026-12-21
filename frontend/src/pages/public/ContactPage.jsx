import { useState } from "react";
import { apiFetch } from "../../services/api.js";

export default function ContactPage() {
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  const submitInquiry = async (event) => {
    event.preventDefault();
    setBusy(true);
    setStatus("");
    const form = event.currentTarget;
    try {
      const response = await apiFetch("/contact-inquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(new FormData(form).entries())),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Your inquiry could not be submitted.");
      setStatus(result.message || "Your inquiry was submitted successfully.");
      form.reset();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Your inquiry could not be submitted.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="public-inner">
      <section className="public-page-hero"><span className="public-eyebrow">CONTACT</span><h1>Talk to KOLTE GROUP</h1><p>Send your question using the form, or contact us directly.</p></section>
      <section className="contact-grid">
        <address>
          <h2>Kolte Web Development Agency / Kolte Group</h2>
          <p>478, Vikas Nagar, Airport Road,<br />Indore, Madhya Pradesh, India,<br />PIN 452005</p>
          <p><a href="mailto:kolte.webdevelopment24@gmail.com">kolte.webdevelopment24@gmail.com</a></p>
          <p><a href="tel:+919691889878">9691889878</a></p>
          <p><a href="https://www.koltegroup.in">www.koltegroup.in</a></p>
        </address>
        <form className="contact-form" onSubmit={submitInquiry}>
          <label>Full Name<input name="fullName" autoComplete="name" required minLength={2} maxLength={120} /></label>
          <label>Business Name<input name="businessName" autoComplete="organization" maxLength={160} /></label>
          <label>Email<input name="email" type="email" autoComplete="email" required maxLength={254} /></label>
          <label>Phone Number<input name="phone" type="tel" autoComplete="tel" required pattern="[0-9+() -]{7,20}" title="Enter a valid phone number." /></label>
          <label>Subject<input name="subject" required minLength={2} maxLength={160} /></label>
          <label>Business Type<input name="businessType" maxLength={120} /></label>
          <label>Message<textarea name="message" required minLength={10} maxLength={5000} /></label>
          <button className="public-cta" type="submit" disabled={busy}>{busy ? "Submitting…" : "Submit Inquiry"}</button>
          {status && <p className="contact-status" role="status">{status}</p>}
        </form>
      </section>
    </main>
  );
}
