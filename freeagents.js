/* =====================================================
   PSL Free Agents form -> Google Sheet ("Free Agents" tab)
   ===================================================== */

// Use the SAME /exec URL as preregister.js and contact.js
const FA_SUBMIT_URL = "";

// Shows the exact reason in the error message while you set things up.
// Change to false once the form is working.
const FA_SHOW_SETUP_ERRORS = true;

(function () {
  const form = document.getElementById("fa-form");
  if (!form) return;

  const card = document.getElementById("fa-card");
  const btn = document.getElementById("fa-btn");
  const formError = document.getElementById("fa-error");
  const counter = document.getElementById("notes-count");
  const posBoxes = Array.from(form.querySelectorAll('input[name="positions"]'));
  const posGroup = form.querySelector('[data-group="positions"]');
  const emailRx = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  const DRAFT_KEY = "psl-freeagent-draft";

  const rules = {
    firstName: v => !v.trim() ? "Enter your first name." : "",
    lastName: v => !v.trim() ? "Enter your last name." : "",
    email: v => !v.trim() ? "Enter your email address." :
                !emailRx.test(v.trim()) ? "That email doesn't look right. Check for typos." : "",
    phone: v => v.trim() && !/^[0-9+()\-.\s]{7,25}$/.test(v.trim()) ? "Enter a valid phone number, or leave it blank." : "",
    division: v => !v ? "Choose a division." : "",
    skill: v => !v ? "Choose your skill level." : ""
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

  function selectedPositions() {
    return posBoxes.filter(b => b.checked).map(b => b.value);
  }
  function checkPositions(force) {
    const err = selectedPositions().length ? "" : "Pick at least one position.";
    if (force || touched.has("positions")) {
      posGroup.classList.toggle("invalid", !!err);
      posGroup.querySelector(".field-msg").textContent = err;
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

  // "Any position" clears the others, and picking a specific one clears "Any position"
  posBoxes.forEach(b => b.addEventListener("change", () => {
    if (b.checked && b.value === "Any position") posBoxes.forEach(o => { if (o !== b) o.checked = false; });
    if (b.checked && b.value !== "Any position") posBoxes.forEach(o => { if (o.value === "Any position") o.checked = false; });
    touched.add("positions");
    checkPositions();
    saveDraft();
  }));

  ["instagram", "experience", "height", "notes"].forEach(n =>
    form.elements[n].addEventListener(form.elements[n].tagName === "SELECT" ? "change" : "input", saveDraft));
  form.notes.addEventListener("input", () => { counter.textContent = form.notes.value.length; });

  // Keep an unfinished form if the page is closed
  const DRAFT_FIELDS = ["firstName", "lastName", "email", "phone", "instagram", "division", "skill", "experience", "height", "notes"];
  function saveDraft() {
    try {
      const d = { positions: selectedPositions() };
      DRAFT_FIELDS.forEach(k => d[k] = form.elements[k].value);
      localStorage.setItem(DRAFT_KEY, JSON.stringify(d));
    } catch (e) {}
  }
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null");
    if (d) {
      DRAFT_FIELDS.forEach(k => { if (d[k] != null) form.elements[k].value = d[k]; });
      posBoxes.forEach(b => b.checked = (d.positions || []).includes(b.value));
      counter.textContent = form.notes.value.length;
    }
  } catch (e) {}

  // Sends to the Google Script by loading it as a <script> (avoids CORS blocking)
  function sendToSheet(url, data) {
    return new Promise((resolve, reject) => {
      const cbName = "pslFA_" + Date.now() + "_" + Math.floor(Math.random() * 1e6);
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

    const fieldsOk = Object.keys(rules).map(n => { touched.add(n); return check(n, true); }).every(Boolean);
    touched.add("positions");
    const posOk = checkPositions(true);
    if (!fieldsOk || !posOk) {
      const first = form.querySelector(".invalid input, .invalid select");
      if (first) first.focus();
      return;
    }
    if (!form.share.checked) {
      formError.textContent = "Please tick the box so we can share your profile with team captains.";
      return;
    }
    if (form.website.value) return; // bot filled the spam trap

    const data = {
      form: "freeagent",
      firstName: form.firstName.value.trim(),
      lastName: form.lastName.value.trim(),
      email: form.email.value.trim().toLowerCase(),
      phone: form.phone.value.trim(),
      instagram: form.instagram.value.trim(),
      division: form.division.value,
      skill: form.skill.value,
      positions: selectedPositions().join(", "),
      experience: form.experience.value,
      height: form.height.value.trim(),
      notes: form.notes.value.trim()
    };

    btn.disabled = true;
    btn.textContent = "Submitting…";
    try {
      if (FA_SUBMIT_URL) {
        const out = await sendToSheet(FA_SUBMIT_URL.trim(), data);
        if (!out.ok) {
          formError.textContent = out.error === "duplicate"
            ? "This email is already registered as a free agent for this division. Contact us if you need to update your profile."
            : "We couldn't save your registration. Please try again." +
              (FA_SHOW_SETUP_ERRORS && out.detail ? " [Setup info: " + out.detail + "]" : "");
          return;
        }
      } else {
        await new Promise(r => setTimeout(r, 600)); // test mode: nothing is sent
      }
      try { localStorage.removeItem(DRAFT_KEY); } catch (e) {}
      showSuccess(data);
    } catch (err) {
      formError.textContent = "We couldn't submit your registration right now. Please try again in a moment." +
        (FA_SHOW_SETUP_ERRORS ? " [Setup info: " + err.message + "]" : "");
    } finally {
      btn.disabled = false;
      btn.textContent = "Register as a Free Agent";
    }
  });

  function showSuccess(d) {
    card.innerHTML = `
      <div class="prereg-success">
        <div class="prereg-check">✓</div>
        <p class="eyebrow">You're on the list</p>
        <h2>Welcome, ${esc(d.firstName)}!</h2>
        <p class="form-intro">You're registered as a free agent. When a captain needs a player like you,
          they'll reach out at <strong>${esc(d.email)}</strong>.</p>
        <div class="prereg-summary">
          <div class="detail-box"><small>NAME</small><strong>${esc(d.firstName)} ${esc(d.lastName)}</strong></div>
          <div class="detail-box"><small>DIVISION</small><strong>${esc(d.division)}</strong></div>
          <div class="detail-box"><small>POSITIONS</small><strong>${esc(d.positions)}</strong></div>
          <div class="detail-box"><small>SKILL LEVEL</small><strong>${esc(d.skill)}</strong></div>
        </div>
        <div class="button-row">
          <a href="/" class="btn">Back to Home</a>
          <a href="/schedule" class="btn btn-outline">View Schedule</a>
        </div>
      </div>`;
    card.scrollIntoView({ behavior: "smooth", block: "start" });
  }
})();
