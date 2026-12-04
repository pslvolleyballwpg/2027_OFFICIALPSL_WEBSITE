/* =====================================================
   PSL Contact form -> Google Sheet ("Contact Messages" tab)
   ===================================================== */

// Use the SAME /exec URL as preregister.js (one script handles both forms).
const CONTACT_SUBMIT_URL = "https://script.google.com/macros/s/AKfycbyRrEHXg-X1zAGmIIgAZoLveWwschBuxIoGb_YQYvKD0-jQpgx-WUfbgSvWJd9DM38zEw/exec";

// Shows the exact reason in the error message while you set things up.
// Change to false once the form is working.
const CONTACT_SHOW_SETUP_ERRORS = true;

(function () {
  const form = document.getElementById("contact-form");
  if (!form) return;

  const card = document.getElementById("contact-card");
  const btn = document.getElementById("contact-btn");
  const formError = document.getElementById("contact-error");
  const counter = document.getElementById("msg-count");
  const emailRx = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  const DRAFT_KEY = "psl-contact-draft";

  const rules = {
    name: v => v.trim().length < 2 ? "Enter your full name." : "",
    email: v => !v.trim() ? "Enter your email address." :
                !emailRx.test(v.trim()) ? "That email doesn't look right. Check for typos." : "",
    phone: v => v.trim() && !/^[0-9+()\-.\s]{7,25}$/.test(v.trim()) ? "Enter a valid phone number, or leave it blank." : "",
    inquiry: v => !v ? "Choose an inquiry type." : "",
    message: v => v.trim().length < 10 ? "Write a short message (at least 10 characters)." : ""
  };
  const touched = new Set();

  function check(name, force) {
    const el = form.elements[name];
    const group = el.closest(".form-group");
    const err = rules[name](el.value);
    if (force || touched.has(name)) {
      group.classList.toggle("invalid", !!err);
      group.classList.toggle("valid", !err && el.value.trim() !== "");
      group.querySelector(".field-msg").textContent = err;
      el.setAttribute("aria-invalid", err ? "true" : "false");
    }
    return !err;
  }

  Object.keys(rules).forEach(name => {
    const el = form.elements[name];
    el.addEventListener("blur", () => { touched.add(name); check(name); });
    el.addEventListener(el.tagName === "SELECT" ? "change" : "input", () => {
      if (el.tagName === "SELECT") touched.add(name);
      check(name);
      saveDraft();
    });
  });
  form.message.addEventListener("input", () => { counter.textContent = form.message.value.length; });

  // Keep an unfinished message if the page is closed
  function saveDraft() {
    try {
      const d = {};
      Object.keys(rules).forEach(k => d[k] = form.elements[k].value);
      localStorage.setItem(DRAFT_KEY, JSON.stringify(d));
    } catch (e) {}
  }
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null");
    if (d) Object.keys(d).forEach(k => { if (form.elements[k]) form.elements[k].value = d[k]; });
    counter.textContent = form.message.value.length;
  } catch (e) {}

  // Sends to the Google Script by loading it as a <script> (avoids CORS blocking)
  function sendToSheet(url, data) {
    return new Promise((resolve, reject) => {
      const cbName = "pslContact_" + Date.now() + "_" + Math.floor(Math.random() * 1e6);
      const params = new URLSearchParams(Object.assign({}, data, { callback: cbName }));
      const tag = document.createElement("script");
      const timer = setTimeout(() => done(new Error("No reply from the Google Script after 20 seconds.")), 20000);
      function done(err, result) {
        clearTimeout(timer);
        delete window[cbName];
        tag.remove();
        err ? reject(err) : resolve(result);
      }
      window[cbName] = result => done(null, result);
      tag.onerror = () => done(new Error(
        "Could not load the Google Script. Check the URL, that access is 'Anyone', and that it was redeployed as a New version."));
      tag.src = url + "?" + params.toString();
      document.body.appendChild(tag);
    });
  }

  const esc = s => String(s).replace(/[&<>"']/g, c =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  form.addEventListener("submit", async e => {
    e.preventDefault();
    formError.textContent = "";

    const ok = Object.keys(rules).map(n => { touched.add(n); return check(n, true); }).every(Boolean);
    if (!ok) {
      const first = form.querySelector(".invalid input, .invalid select, .invalid textarea");
      if (first) first.focus();
      return;
    }
    if (form.website.value) return; // bot filled the spam trap

    const data = {
      form: "contact",
      name: form.name.value.trim(),
      email: form.email.value.trim().toLowerCase(),
      phone: form.phone.value.trim(),
      inquiry: form.inquiry.value,
      message: form.message.value.trim()
    };

    btn.disabled = true;
    btn.textContent = "Sending…";
    try {
      if (CONTACT_SUBMIT_URL) {
        const out = await sendToSheet(CONTACT_SUBMIT_URL.trim(), data);
        if (!out.ok) {
          formError.textContent = "We couldn't send your message. Please try again." +
            (CONTACT_SHOW_SETUP_ERRORS && out.detail ? " [Setup info: " + out.detail + "]" : "");
          return;
        }
      } else {
        await new Promise(r => setTimeout(r, 600)); // test mode: nothing is sent
      }
      try { localStorage.removeItem(DRAFT_KEY); } catch (e) {}
      showSuccess(data);
    } catch (err) {
      formError.textContent = "We couldn't send your message right now. Please try again, or email us at psl.volleyball.wpg@gmail.com." +
        (CONTACT_SHOW_SETUP_ERRORS ? " [Setup info: " + err.message + "]" : "");
    } finally {
      btn.disabled = false;
      btn.innerHTML = "SUBMIT &rarr;";
    }
  });

  function showSuccess(d) {
    card.innerHTML = `
      <div class="prereg-success">
        <div class="prereg-check">✓</div>
        <p class="eyebrow">Message sent</p>
        <h2>Thank you, ${esc(d.name.split(" ")[0])}!</h2>
        <p class="form-intro">Your message about <strong>${esc(d.inquiry)}</strong> has been sent to the PSL team.
          We'll reply to <strong>${esc(d.email)}</strong> as soon as we can.</p>
        <div class="button-row">
          <a href="/contact" class="btn btn-outline">Send Another Message</a>
          <a href="/" class="btn">Back to Home</a>
        </div>
      </div>`;
    card.scrollIntoView({ behavior: "smooth", block: "start" });
  }
})();
