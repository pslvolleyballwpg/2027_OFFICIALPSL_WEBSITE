/* =====================================================
   PSL 2027 Hilaga Series - Pre-Registration form
   ===================================================== */

// Paste your Google Apps Script Web App URL here (see google-apps-script.gs).
// Leave it empty to test the page: the form works but nothing gets saved.
const SUBMIT_URL = "https://script.google.com/macros/s/AKfycbyRrEHXg-X1zAGmIIgAZoLveWwschBuxIoGb_YQYvKD0-jQpgx-WUfbgSvWJd9DM38zEw/exec";

// Shows the exact reason in the error message while you set things up.
// Change to false once the form is working.
const SHOW_SETUP_ERRORS = false;

// Sends the registration to the Google Script by loading it as a <script>.
// This avoids the browser's cross-site (CORS) blocking that breaks fetch() with Apps Script.
function sendToSheet(url, data) {
  return new Promise((resolve, reject) => {
    const cbName = "pslCb_" + Date.now() + "_" + Math.floor(Math.random() * 1e6);
    const params = new URLSearchParams(Object.assign({}, data, { callback: cbName }));
    const tag = document.createElement("script");
    const timer = setTimeout(() => done(new Error(
      "No reply from the Google Script after 20 seconds. Open your /exec link in a private tab to test it.")), 20000);

    function done(err, result) {
      clearTimeout(timer);
      delete window[cbName];
      tag.remove();
      err ? reject(err) : resolve(result);
    }
    window[cbName] = result => done(null, result);
    tag.onerror = () => done(new Error(
      "Could not load the Google Script. Usually: 'Who has access' is not set to 'Anyone', " +
      "the script wasn't redeployed as a New version, or the URL is wrong."));
    tag.src = url + "?" + params.toString();
    document.body.appendChild(tag);
  });
}

(function () {
  const form = document.getElementById("prereg-form");
  if (!form) return;

  const card = document.getElementById("prereg-card");
  const btn = document.getElementById("submit-btn");
  const formError = document.getElementById("form-error");
  const emailRx = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  const DRAFT_KEY = "psl-hilaga-2027-draft";

  const rules = {
    teamName: v => v.trim().length < 2 ? "Enter your team name." : "",
    division: v => !v ? "Choose your team's division." : "",
    firstName: v => !v.trim() ? "Enter the captain's first name." : "",
    lastName: v => !v.trim() ? "Enter the captain's last name." : "",
    email: v => !v.trim() ? "Enter an email address." :
                !emailRx.test(v.trim()) ? "That email doesn't look right. Check for typos." : "",
    email2: v => !v.trim() ? "Re-enter the email to confirm." :
                 v.trim().toLowerCase() !== form.email.value.trim().toLowerCase() ? "Emails don't match." : ""
  };
  const touched = new Set();

  function check(name, force) {
    const el = form.elements[name];
    const group = el.closest(".form-group");
    const msg = group.querySelector(".field-msg");
    const err = rules[name](el.value);
    if (force || touched.has(name)) {
      group.classList.toggle("invalid", !!err);
      group.classList.toggle("valid", !err);
      msg.textContent = err;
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
      if (name === "email" && touched.has("email2")) check("email2");
      saveDraft();
    });
  });

  // Keep an unfinished form if the page is closed
  function saveDraft() {
    try {
      const d = {};
      ["teamName", "division", "firstName", "lastName", "email"].forEach(k => d[k] = form.elements[k].value);
      localStorage.setItem(DRAFT_KEY, JSON.stringify(d));
    } catch (e) {}
  }
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null");
    if (d) Object.keys(d).forEach(k => { if (form.elements[k]) form.elements[k].value = d[k]; });
  } catch (e) {}

  function makeRef() {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const r = new Uint32Array(5);
    crypto.getRandomValues(r);
    return "HLG27-" + Array.from(r, n => chars[n % chars.length]).join("");
  }

  const esc = s => String(s).replace(/[&<>"']/g, c =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  form.addEventListener("submit", async e => {
    e.preventDefault();
    formError.textContent = "";

    const allOk = Object.keys(rules).map(n => { touched.add(n); return check(n, true); }).every(Boolean);
    if (!form.agree.checked) {
      formError.textContent = "Please tick the confirmation box to continue.";
    }
    if (!allOk || !form.agree.checked) {
      const first = form.querySelector(".invalid input, .invalid select");
      if (first) first.focus();
      return;
    }
    if (form.website.value) return; // bot filled the spam trap

    const data = {
      reference: makeRef(),
      teamName: form.teamName.value.trim(),
      division: form.division.value,
      captainFirstName: form.firstName.value.trim(),
      captainLastName: form.lastName.value.trim(),
      email: form.email.value.trim().toLowerCase()
    };

    btn.disabled = true;
    btn.textContent = "Submitting…";

    try {
      if (SUBMIT_URL) {
        if (!/^https:\/\/script\.google\.com\/macros\/s\/.+\/exec$/.test(SUBMIT_URL.trim())) {
          throw new Error("SUBMIT_URL doesn't look like a Web app link. It must start with https://script.google.com/macros/s/ and end with /exec");
        }
        const out = await sendToSheet(SUBMIT_URL.trim(), data);
        if (!out.ok) {
          formError.textContent = out.error === "duplicate"
            ? "A team with this name is already pre-registered in this division. Contact us if this is a mistake."
            : "We couldn't save your registration. Please try again." +
              (SHOW_SETUP_ERRORS && out.detail ? " [Setup info: " + out.detail + "]" : "");
          return;
        }
      } else {
        await new Promise(r => setTimeout(r, 600)); // test mode
      }
      try { localStorage.removeItem(DRAFT_KEY); } catch (e) {}
      showSuccess(data);
    } catch (err) {
      console.error("PSL form submit failed:", err, "SUBMIT_URL =", SUBMIT_URL);
      formError.textContent = "We couldn't submit your registration right now. Please try again in a moment." +
        (SHOW_SETUP_ERRORS ? " [Setup info: " + err.message + "]" : "");
    } finally {
      btn.disabled = false;
      btn.textContent = "Pre-Register My Team";
    }
  });

  function showSuccess(d) {
    card.innerHTML = `
      <div class="prereg-success">
        <div class="prereg-check">✓</div>
        <p class="eyebrow">You're on the list</p>
        <h2>Team pre-registered!</h2>
        <p class="form-intro"><strong>${esc(d.teamName)}</strong> is pre-registered for the 2027 Hilaga Series.
          We'll email <strong>${esc(d.email)}</strong> when official registration opens.</p>
        <div class="ref-code">${esc(d.reference)}</div>
        <div class="prereg-summary">
          <div class="detail-box"><small>TEAM</small><strong>${esc(d.teamName)}</strong></div>
          <div class="detail-box"><small>DIVISION</small><strong>${esc(d.division)}</strong></div>
          <div class="detail-box"><small>CAPTAIN</small><strong>${esc(d.captainFirstName)} ${esc(d.captainLastName)}</strong></div>
          <div class="detail-box"><small>EMAIL</small><strong>${esc(d.email)}</strong></div>
        </div>
        <div class="button-row">
          <button type="button" class="btn" id="copy-btn">Copy Confirmation</button>
          <a href="preregister.html" class="btn btn-outline">Register Another Team</a>
        </div>
      </div>`;
    card.scrollIntoView({ behavior: "smooth", block: "start" });

    const text = `PSL 2027 Hilaga Series - Pre-Registration\nReference: ${d.reference}\nTeam: ${d.teamName}\n` +
                 `Division: ${d.division}\nCaptain: ${d.captainFirstName} ${d.captainLastName}\nEmail: ${d.email}`;
    document.getElementById("copy-btn").addEventListener("click", async ev => {
      try { await navigator.clipboard.writeText(text); ev.target.textContent = "Copied ✓"; }
      catch (x) { ev.target.textContent = "Screenshot this page instead"; }
    });
  }
})();
