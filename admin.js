/* =====================================================
   PSL ADMIN  -  password login + score entry + team names.
   The password is checked by server.js; nothing secret lives here.
   ===================================================== */
(function () {
  const Core = window.PSLCore, Live = window.PSLLive, esc = Live.esc;
  const loginBox = document.getElementById("loginBox");
  const adminBox = document.getElementById("adminBox");
  const loginForm = document.getElementById("loginForm");
  const loginError = document.getElementById("loginError");
  const toast = document.getElementById("adminToast");
  const view = document.getElementById("adminView");
  const TOKEN_KEY = "pslAdminToken";
  let token = null;
  try { token = sessionStorage.getItem(TOKEN_KEY); } catch (e) { /* private mode */ }
  let tab = "d1M";
  const drafts = {}; // unsaved typing, kept across redraws

  function say(msg) {
    toast.textContent = msg; toast.classList.add("show");
    clearTimeout(say.t); say.t = setTimeout(function () { toast.classList.remove("show"); }, 2600);
  }

  function api(method, url, body) {
    return fetch(url, {
      method: method,
      headers: Object.assign({ "Content-Type": "application/json" }, token ? { Authorization: "Bearer " + token } : {}),
      body: body ? JSON.stringify(body) : undefined
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (data) {
        if (r.status === 401 && token) { logout(true); }
        if (!r.ok) throw new Error(data.error || "Something went wrong.");
        return data;
      });
    });
  }

  function showLogin(msg) {
    adminBox.hidden = true; loginBox.hidden = false;
    loginError.textContent = msg || "";
  }
  function showAdmin() { loginBox.hidden = true; adminBox.hidden = false; draw(); }
  function logout(expired) {
    token = null;
    try { sessionStorage.removeItem(TOKEN_KEY); } catch (e) { /* ignore */ }
    showLogin(expired ? "Your session ended. Please log in again." : "");
  }

  loginForm.addEventListener("submit", function (e) {
    e.preventDefault();
    const btn = loginForm.querySelector("button");
    btn.disabled = true; loginError.textContent = "";
    api("POST", "api/login", { password: loginForm.password.value }).then(function (d) {
      token = d.token;
      try { sessionStorage.setItem(TOKEN_KEY, token); } catch (err) { /* ignore */ }
      loginForm.reset();
      return Live.refresh().then(showAdmin);
    }).catch(function (err) { loginError.textContent = err.message === "Failed to fetch" ? "Cannot reach the PSL server. Is it running?" : err.message; })
      .then(function () { btn.disabled = false; });
  });
  document.getElementById("logoutBtn").addEventListener("click", function () { logout(false); });

  document.querySelectorAll("#adminTabs .tab").forEach(function (b) {
    b.addEventListener("click", function () {
      document.querySelectorAll("#adminTabs .tab").forEach(function (x) { x.classList.toggle("active", x === b); });
      tab = b.dataset.tab;
      if (tab === "rosters") { rosterRows = null; Live.refresh().then(draw, draw); return; }
      if (tab === "registrations") regs = null;
      draw();
    });
  });

  // ---------- entry rows ----------
  function setInputs(id, sets, disabled) {
    const d = drafts[id] || [];
    let html = "";
    for (let i = 0; i < Core.MAX_SETS; i++) {
      const s = sets[i] || [];
      const h = d[i * 2] !== undefined ? d[i * 2] : (s[0] !== undefined ? s[0] : "");
      const a = d[i * 2 + 1] !== undefined ? d[i * 2 + 1] : (s[1] !== undefined ? s[1] : "");
      html += '<span class="set-group"><input class="score-input" type="number" min="0" max="99" inputmode="numeric" aria-label="Set ' + (i + 1) + ' home points" data-i="' + (i * 2) + '" value="' + esc(h) + '"' + (disabled ? " disabled" : "") + '>' +
        '<span class="set-sep">:</span><input class="score-input" type="number" min="0" max="99" inputmode="numeric" aria-label="Set ' + (i + 1) + ' away points" data-i="' + (i * 2 + 1) + '" value="' + esc(a) + '"' + (disabled ? " disabled" : "") + "></span>";
    }
    return html;
  }

  function entryRow(m, home, away, stale, locked) {
    const stored = Live.state.results[m.id];
    const sets = stored ? stored.sets : [];
    const o = Core.summarize(sets);
    const status = stale ? '<span class="badge stale">Re-enter</span>' : stored ? '<span class="badge done">Saved</span>' : "";
    const homeCell = home ? Live.teamHtml(home) : '<span class="tbd" style="color:var(--muted);font-style:italic">' + esc(m.homeLabel || "") + "</span>";
    const awayCell = away ? Live.teamHtml(away) : '<span class="tbd" style="color:var(--muted);font-style:italic">' + esc(m.awayLabel || "") + "</span>";
    return '<tr data-id="' + m.id + '" class="' + (stale ? "stale" : "") + '">' +
      '<td class="' + (m.day === 2 ? "bracket" : "time") + '">' + (m.day === 2 ? "#" + m.num : m.time) + "</td>" +
      '<td class="' + (m.day === 2 ? "time" : "court") + '">' + (m.day === 2 ? m.time : m.court) + "</td>" +
      (m.day === 2 ? '<td class="court">' + m.court + '</td><td class="type">' + m.bracket + "</td>" : "") +
      '<td class="team">' + homeCell + '</td><td class="team">' + awayCell + "</td>" +
      "<td>" + setInputs(m.id, sets, locked) + "</td>" +
      '<td class="score" data-result>' + (o.played ? o.hs + " &ndash; " + o.as : "&ndash;") + "</td>" +
      "<td>" + status + '<div class="row-actions" style="margin-top:' + (status ? 6 : 0) + 'px">' +
      '<button class="btn small" type="button" data-save' + (locked ? " disabled" : "") + '>Save</button>' +
      '<button class="btn btn-outline small" type="button" data-clear' + (stored ? "" : " disabled") + '>Clear</button></div>' +
      '<span class="row-msg" data-msg></span></td></tr>';
  }

  function rowSets(tr) {
    const v = Array.prototype.map.call(tr.querySelectorAll(".score-input"), function (i) { return i.value; });
    const sets = [];
    for (let i = 0; i < Core.MAX_SETS; i++) sets.push([v[i * 2], v[i * 2 + 1]]);
    return { raw: v, sets: sets };
  }

  function wireRows(root) {
    root.querySelectorAll("tr[data-id]").forEach(function (tr) {
      const id = tr.dataset.id;
      const msg = tr.querySelector("[data-msg]");
      const res = tr.querySelector("[data-result]");
      function preview() {
        const r = rowSets(tr);
        drafts[id] = r.raw;
        const c = Core.cleanSets(r.sets);
        msg.className = "row-msg";
        if (!c.ok) { msg.textContent = c.error; msg.classList.add("err"); res.innerHTML = "&ndash;"; return; }
        const o = Core.summarize(c.sets);
        res.innerHTML = o.played ? o.hs + " &ndash; " + o.as : "&ndash;";
        msg.textContent = o.played && !o.winner ? "Tied on sets" : "";
        if (o.played && !o.winner) msg.classList.add("err");
      }
      tr.querySelectorAll(".score-input").forEach(function (inp) { inp.addEventListener("input", preview); });
      tr.querySelector("[data-save]").addEventListener("click", function () {
        const c = Core.cleanSets(rowSets(tr).sets);
        if (!c.ok) { msg.textContent = c.error; msg.className = "row-msg err"; return; }
        api("PUT", "api/result", { id: id, sets: c.sets }).then(function (data) {
          delete drafts[id]; Live.apply(data); say("Saved."); draw(id);
        }).catch(function (err) { msg.textContent = err.message; msg.className = "row-msg err"; });
      });
      tr.querySelector("[data-clear]").addEventListener("click", function () {
        if (!confirm("Remove this result?")) return;
        api("DELETE", "api/result?id=" + encodeURIComponent(id)).then(function (data) {
          delete drafts[id]; Live.apply(data); say("Result cleared."); draw();
        }).catch(function (err) { msg.textContent = err.message; msg.className = "row-msg err"; });
      });
    });
  }

  // ---------- tabs ----------
  function d1View(div) {
    const pools = {};
    Core.DAY1.filter(function (m) { return m.div === div; }).forEach(function (m) { (pools[m.pool] = pools[m.pool] || []).push(m); });
    const st = Core.day1Standings(Live.state, div);
    return '<p class="progress"><strong>' + st.played + "</strong> of <strong>" + st.total + "</strong> Day 1 matches scored.</p>" +
      Object.keys(pools).sort().map(function (p) {
        const rows = pools[p].slice().sort(function (a, b) { return Core.timeValue(a.time) - Core.timeValue(b.time) || a.court.localeCompare(b.court); })
          .map(function (m) { return entryRow(m, m.home, m.away, false, false); }).join("");
        return '<article class="standings-block"><div class="table-heading"><h3>Pool ' + p + "</h3><p>ENTER POINTS FOR EACH SET &middot; HOME : AWAY</p></div>" +
          '<div class="table-scroll"><table><thead><tr><th>Time</th><th>Court</th><th>Home</th><th>Away</th><th>Set scores</th><th>Sets</th><th></th></tr></thead><tbody>' + rows + "</tbody></table></div></article>";
      }).join("");
  }

  function d2View(div) {
    return ["COMP", "INTER"].map(function (level) {
      const b = Core.day2Bracket(Live.state, div, level);
      const rows = b.matches.slice().sort(function (x, y) { return Core.timeValue(x.time) - Core.timeValue(y.time) || x.num - y.num; }).map(function (m) {
        const ready = m.homeSide.code && m.awaySide.code;
        const mm = Object.assign({}, m, { homeLabel: m.homeSide.label, awayLabel: m.awaySide.label });
        return entryRow(mm, m.homeSide.code, m.awaySide.code, m.stale, !ready);
      }).join("");
      const warn = b.day1Complete ? "" : '<p class="rule-note">Games unlock once every Day 1 match in this division is scored (use a forfeit score such as 25:0 if a match is not played).</p>';
      return '<h3 class="sub-heading">' + Core.LEVEL_LABEL[level] + "</h3>" + warn +
        '<article class="standings-block"><div class="table-heading"><h3>' + Core.DIV_LABEL[div] + " " + Core.LEVEL_LABEL[level] + "</h3><p>A GAME UNLOCKS WHEN BOTH TEAMS ARE KNOWN</p></div>" +
        '<div class="table-scroll"><table><thead><tr><th>Game</th><th>Time</th><th>Court</th><th>Bracket</th><th>Home</th><th>Away</th><th>Set scores</th><th>Sets</th><th></th></tr></thead><tbody>' + rows + "</tbody></table></div></article>";
    }).join("") + '<p class="rule-note">If you change an earlier game so that different teams advance, later games that depended on it are marked <strong>Re-enter</strong> and must be scored again.</p>';
  }

  function namesView() {
    return ["M", "W"].map(function (div) {
      const inputs = Core.TEAMS[div].map(function (t) {
        const v = drafts["name-" + t.code] !== undefined ? drafts["name-" + t.code] : (Live.state.names[t.code] || "");
        return '<div><label for="n-' + t.code + '">' + t.code + " &middot; Pool " + t.pool + '</label><input id="n-' + t.code + '" data-code="' + t.code + '" maxlength="40" placeholder="' + t.code + '" value="' + esc(v) + '"></div>';
      }).join("");
      return '<h3 class="sub-heading">' + Core.DIV_LABEL[div] + " Teams</h3><div class=\"name-grid\">" + inputs + "</div>";
    }).join("") + '<button class="btn" id="saveNames" type="button">Save team names</button> <span class="row-msg" id="namesMsg" style="display:inline-block;margin-left:10px"></span>' +
      '<h3 class="sub-heading" style="margin-top:34px">Paste many names at once</h3><p class="rule-note">One name per line, in this order: ' + Core.TEAMS.M.map(function (t) { return t.code; }).join(", ") + ", then " + Core.TEAMS.W.map(function (t) { return t.code; }).join(", ") + '. Press the button to fill the boxes above, then check and press Save.</p>' +
      '<textarea class="bulk-names" id="bulkNames" placeholder="Peak Volleyball&#10;Trinity&#10;..."></textarea><div class="roster-tools"><button class="btn btn-outline small" id="bulkFill" type="button">Fill boxes from list</button></div>' +
      '<p class="rule-note" style="margin-top:14px">Leave a box empty to keep the original label. Names update everywhere on the site: schedule, standings and brackets.</p>';
  }

  // ---------- rosters ----------
  let rosterTeam = Core.TEAMS.M[0].code;
  let rosterRows = null; // unsaved rows for rosterTeam
  function loadRows(code) {
    rosterRows = (Live.state.rosters[code] || []).map(function (p) { return { name: p.name, number: p.number, role: p.role }; });
    if (!rosterRows.length) for (let i = 0; i < 8; i++) rosterRows.push({ name: "", number: "", role: "" });
  }
  function rostersView() {
    if (rosterRows === null) loadRows(rosterTeam);
    const opts = ["M", "W"].map(function (div) {
      return '<optgroup label="' + Core.DIV_LABEL[div] + '">' + Core.TEAMS[div].map(function (t) {
        const n = (Live.state.rosters[t.code] || []).length;
        return '<option value="' + t.code + '"' + (t.code === rosterTeam ? " selected" : "") + ">" + esc(Live.nameOf(t.code)) + (Live.state.names[t.code] ? " (" + t.code + ")" : "") + " \u2013 " + n + " players</option>";
      }).join("") + "</optgroup>";
    }).join("");
    const rows = rosterRows.map(function (p, i) {
      return '<tr data-i="' + i + '"><td><input class="num" data-f="number" inputmode="numeric" maxlength="3" placeholder="#" value="' + esc(p.number) + '"></td>' +
        '<td><input data-f="name" maxlength="50" placeholder="Player name" value="' + esc(p.name) + '"></td>' +
        '<td><input data-f="role" maxlength="24" placeholder="Role (Captain, Setter...)" value="' + esc(p.role) + '"></td>' +
        '<td><button class="btn btn-outline small" type="button" data-remove="' + i + '">Remove</button></td></tr>';
    }).join("");
    return '<div class="roster-pick"><div><label class="sub-heading" for="rosterTeam" style="display:block;margin-bottom:6px">Team</label><select id="rosterTeam">' + opts + "</select></div></div>" +
      '<div class="table-scroll roster-edit"><table><thead><tr><th>#</th><th>Player</th><th>Role</th><th></th></tr></thead><tbody>' + rows + "</tbody></table></div>" +
      '<div class="roster-tools"><button class="btn btn-outline small" id="addPlayer" type="button">+ Add player</button><button class="btn" id="saveRoster" type="button">Save roster</button><span class="row-msg" id="rosterMsg" style="display:inline-block"></span></div>' +
      '<p class="rule-note">Empty rows are ignored. Saving an empty roster removes it. The roster shows publicly when someone clicks the team on the Teams page.</p>';
  }
  function readRosterRows() {
    document.querySelectorAll("#adminView .roster-edit tbody tr").forEach(function (tr) {
      const r = rosterRows[Number(tr.dataset.i)];
      tr.querySelectorAll("input").forEach(function (inp) { r[inp.dataset.f] = inp.value; });
    });
  }
  function wireRosters() {
    document.getElementById("rosterTeam").addEventListener("change", function (e) {
      rosterTeam = e.target.value; loadRows(rosterTeam); draw();
    });
    document.getElementById("addPlayer").addEventListener("click", function () {
      readRosterRows(); rosterRows.push({ name: "", number: "", role: "" }); draw();
      const ins = document.querySelectorAll("#adminView .roster-edit tbody tr:last-child input"); if (ins[1]) ins[1].focus();
    });
    view.querySelectorAll("[data-remove]").forEach(function (b) {
      b.addEventListener("click", function () { readRosterRows(); rosterRows.splice(Number(b.dataset.remove), 1); draw(); });
    });
    document.getElementById("saveRoster").addEventListener("click", function () {
      readRosterRows();
      const m = document.getElementById("rosterMsg");
      api("PUT", "api/roster", { code: rosterTeam, players: rosterRows }).then(function (d) {
        Live.apply(d); loadRows(rosterTeam); say("Roster saved."); draw();
      }).catch(function (err) { m.textContent = err.message; m.className = "row-msg err"; });
    });
  }

  // ---------- registrations (private player details) ----------
  let regs = null, regsLoading = false, regFilter = "";
  function loadRegs() {
    if (regsLoading) return;
    regsLoading = true;
    api("GET", "api/registrations").then(function (d) { regs = d.registrations || []; })
      .catch(function (err) { say(err.message); regs = regs || []; })
      .then(function () { regsLoading = false; if (tab === "registrations") draw(); });
  }
  function regDate(t) {
    return new Date(t).toLocaleString("en-CA", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  }
  function shownRegs() {
    const q = regFilter.toLowerCase();
    return (regs || []).filter(function (r) {
      return !q || [r.firstName, r.lastName, r.team, r.email, r.phone, r.position].join(" ").toLowerCase().indexOf(q) !== -1;
    });
  }
  function registrationsView() {
    if (regs === null) { loadRegs(); return '<p class="progress">Loading registrations...</p>'; }
    const list = shownRegs();
    const rows = list.map(function (r) {
      return '<tr><td class="time">' + esc(regDate(r.time)) + "</td>" +
        "<td><strong>" + esc(r.firstName + " " + r.lastName) + "</strong></td>" +
        "<td>" + esc(r.team) + '<br><small style="color:var(--muted)">' + esc(r.division) + "</small></td>" +
        "<td>" + esc(r.number ? "#" + r.number : "") + "</td><td>" + esc(r.position) + "</td>" +
        '<td><a class="yellow" href="mailto:' + esc(r.email) + '">' + esc(r.email) + "</a><br>" + esc(r.phone) + "</td>" +
        '<td style="white-space:normal">' + (r.waiver ? "&#10003; Agreed" : "&ndash;") +
          (r.minor === "Yes" ? '<br><small style="color:var(--muted)">Under 18 &middot; Guardian: ' + esc(r.guardian) + "</small>" : "") + "</td>" +
        '<td style="max-width:220px;white-space:normal">' + esc(r.notes) + "</td>" +
        '<td><button class="btn btn-outline small" type="button" data-del-reg="' + esc(r.id) + '">Delete</button></td></tr>';
    }).join("");
    return '<div class="roster-tools" style="margin-bottom:16px">' +
      '<input id="regSearch" placeholder="Search name, team, email..." value="' + esc(regFilter) + '" style="max-width:320px">' +
      '<button class="btn small" id="regCsv" type="button">Download spreadsheet (CSV)</button>' +
      '<button class="btn btn-outline small" id="regReload" type="button">Refresh</button></div>' +
      '<p class="progress"><strong>' + list.length + "</strong> of <strong>" + regs.length + "</strong> registrations shown, newest first.</p>" +
      (rows ? '<div class="table-scroll"><table><thead><tr><th>Registered</th><th>Player</th><th>Team</th><th>#</th><th>Position</th><th>Contact</th><th>Waiver</th><th>Notes</th><th></th></tr></thead><tbody>' + rows + "</tbody></table></div>"
        : '<p class="rule-note">No registrations yet.</p>') +
      '<p class="rule-note">Only admins can see this page. Deleting a registration here does <strong>not</strong> remove the player from the team roster; use the Rosters tab for that.</p>';
  }
  function downloadCsv() {
    const cols = [["Registered", function (r) { return new Date(r.time).toLocaleString("en-CA"); }],
      ["First Name", "firstName"], ["Last Name", "lastName"], ["Division", "division"], ["Team", "team"],
      ["Jersey", "number"], ["Position", "position"], ["Email", "email"], ["Phone", "phone"],
      ["Tournament", "tournament"], ["Waiver", "waiver"], ["Under 18", "minor"], ["Parent/Guardian", "guardian"], ["Notes", "notes"]];
    const cell = function (v) { v = String(v == null ? "" : v); if (/^[=+\-@]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };
    const lines = [cols.map(function (c) { return cell(c[0]); }).join(",")].concat(shownRegs().map(function (r) {
      return cols.map(function (c) { return cell(typeof c[1] === "function" ? c[1](r) : r[c[1]]); }).join(",");
    }));
    const blob = new Blob(["\ufeff" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "PSL-registrations-" + new Date().toISOString().slice(0, 10) + ".csv";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }
  function wireRegistrations() {
    const search = document.getElementById("regSearch");
    if (!search) return;
    search.addEventListener("input", function () {
      regFilter = search.value; draw();
      const s2 = document.getElementById("regSearch"); s2.focus(); s2.setSelectionRange(s2.value.length, s2.value.length);
    });
    document.getElementById("regCsv").addEventListener("click", downloadCsv);
    document.getElementById("regReload").addEventListener("click", function () { regs = null; draw(); });
    view.querySelectorAll("[data-del-reg]").forEach(function (b) {
      b.addEventListener("click", function () {
        if (!confirm("Delete this registration record? (The player stays on the roster.)")) return;
        api("DELETE", "api/registration?id=" + encodeURIComponent(b.dataset.delReg)).then(function (d) {
          regs = d.registrations || []; say("Registration deleted."); draw();
        }).catch(function (err) { say(err.message); });
      });
    });
  }

  function draw(keepId) {
    if (adminBox.hidden) return;
    const y = window.scrollY;
    view.innerHTML = tab === "registrations" ? registrationsView() : tab === "rosters" ? rostersView() : tab === "d1M" ? d1View("M") : tab === "d1W" ? d1View("W") : tab === "d2M" ? d2View("M") : tab === "d2W" ? d2View("W") : namesView();
    if (tab === "registrations") {
      wireRegistrations();
    } else if (tab === "rosters") {
      wireRosters();
    } else if (tab === "names") {
      view.querySelectorAll(".name-grid input").forEach(function (i) { i.addEventListener("input", function () { drafts["name-" + i.dataset.code] = i.value; }); });
      document.getElementById("bulkFill").addEventListener("click", function () {
        const lines = document.getElementById("bulkNames").value.split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
        const codes = Core.TEAMS.M.concat(Core.TEAMS.W).map(function (t) { return t.code; });
        lines.slice(0, codes.length).forEach(function (n, i) { drafts["name-" + codes[i]] = n; });
        draw(); say(Math.min(lines.length, codes.length) + " names filled in. Press Save to keep them.");
      });
      document.getElementById("saveNames").addEventListener("click", function () {
        const names = {};
        view.querySelectorAll(".name-grid input").forEach(function (i) { names[i.dataset.code] = i.value; });
        const m = document.getElementById("namesMsg");
        api("PUT", "api/names", { names: names }).then(function (d) {
          Object.keys(drafts).forEach(function (k) { if (k.indexOf("name-") === 0) delete drafts[k]; });
          Live.apply(d); say("Team names saved."); draw();
        }).catch(function (err) { m.textContent = err.message; m.className = "row-msg err"; });
      });
    } else {
      wireRows(view);
      if (keepId) { const tr = view.querySelector('tr[data-id="' + keepId + '"]'); if (tr) tr.classList.add("saved"); }
    }
    window.scrollTo(0, y);
  }

  // ---------- start ----------
  Live.refresh().then(function () {
    if (!token) return showLogin();
    api("GET", "api/me").then(function (d) { d.admin ? showAdmin() : logout(true); }).catch(function () { showLogin(); });
  });
})();


/* =====================================================
   FREE AGENTS TAB (added)  -  list free agents and control the public board.
   Uses the Google Apps Script with its ADMIN_PIN (separate from the scoreboard password).
   This block is self-contained and does not change anything above.
   ===================================================== */
(function () {
  // Paste the same /exec link used by your other forms
  const FA_ADMIN_URL = "";

  const tabBtn = document.querySelector('#adminTabs .tab[data-tab="freeagents"]');
  const view = document.getElementById("adminView");
  const toastEl = document.getElementById("adminToast");
  if (!tabBtn || !view) return;

  const PIN_KEY = "pslFaAdminPin";
  let pin = "";
  try { pin = sessionStorage.getItem(PIN_KEY) || ""; } catch (e) { /* private mode */ }
  let players = null, loading = false, loadError = "";
  let q = "", fStatus = "", fDiv = "";

  const esc = function (s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  };
  function say(msg) {
    toastEl.textContent = msg; toastEl.classList.add("show");
    clearTimeout(say.t); say.t = setTimeout(function () { toastEl.classList.remove("show"); }, 2600);
  }
  function isOpen() { return tabBtn.classList.contains("active"); }

  // Talks to the Google Script by loading it as a <script> (avoids CORS blocking)
  function call(params) {
    return new Promise(function (resolve, reject) {
      if (!FA_ADMIN_URL) return reject(new Error("Add your Google Script link to FA_ADMIN_URL at the bottom of admin.js."));
      const cbName = "pslFaAdmin_" + Date.now() + "_" + Math.floor(Math.random() * 1e6);
      const qs = new URLSearchParams(Object.assign({}, params, { callback: cbName }));
      const tag = document.createElement("script");
      const timer = setTimeout(function () { done(new Error("No reply from the Google Script. Try again.")); }, 20000);
      function done(err, res) {
        clearTimeout(timer); delete window[cbName]; tag.remove();
        if (err) reject(err); else resolve(res);
      }
      window[cbName] = function (res) { done(null, res); };
      tag.onerror = function () { done(new Error("Could not reach the Google Script. Check the link and that it was redeployed as a New version.")); };
      tag.src = FA_ADMIN_URL.trim() + "?" + qs.toString();
      document.body.appendChild(tag);
    });
  }

  function load() {
    if (loading) return;
    loading = true; loadError = "";
    call({ action: "fa_admin_list", pin: pin }).then(function (out) {
      if (!out.ok) {
        if (out.error === "pin") { pin = ""; try { sessionStorage.removeItem(PIN_KEY); } catch (e) {} }
        throw new Error(out.detail || "Could not load free agents.");
      }
      players = out.players || [];
    }).catch(function (err) {
      loadError = err.message;
    }).then(function () {
      loading = false;
      if (isOpen()) render();
    });
  }

  const onBoard = function (p) {
    return p.status === "Available" && String(p.public).toLowerCase() === "yes" && !/under/i.test(p.division);
  };
  function fmtDate(iso) {
    const d = new Date(iso);
    return iso && !isNaN(d) ? d.toLocaleDateString("en-CA", { month: "short", day: "numeric", year: "numeric" }) : "-";
  }
  function shown() {
    const s = q.toLowerCase();
    return (players || []).filter(function (p) {
      return (!fStatus || p.status === fStatus) && (!fDiv || p.division === fDiv) &&
        (!s || [p.first, p.last, p.email, p.phone, p.instagram].join(" ").toLowerCase().indexOf(s) !== -1);
    });
  }

  function pinView() {
    return '<div class="form-card admin-login">' +
      '<h2>FREE AGENTS <span class="yellow">PIN</span></h2>' +
      '<p class="form-intro">Enter the Free Agents admin PIN (the ADMIN_PIN set in your Google Apps Script).</p>' +
      '<form id="faPinForm"><div class="form-group"><label for="faPin">Admin PIN</label>' +
      '<input type="password" id="faPin" autocomplete="off"></div>' +
      '<p class="form-error" role="alert">' + esc(loadError) + '</p>' +
      '<button class="btn btn-block" type="submit">OPEN FREE AGENTS</button></form></div>';
  }

  function listView() {
    const all = players || [];
    const list = shown();
    const divs = all.map(function (p) { return p.division; }).filter(function (d, i, a) { return d && a.indexOf(d) === i; }).sort();
    const rows = list.map(function (p) {
      const live = onBoard(p);
      const reason = live ? "" : p.status !== "Available" ? p.status : /under/i.test(p.division) ? "Under 18" : "No consent";
      return '<tr data-fa-row="' + esc(p.row) + '">' +
        '<td class="time">' + esc(fmtDate(p.joined)) + "</td>" +
        '<td style="text-align:left;white-space:normal"><strong>' + esc(p.first + " " + p.last) + "</strong>" +
          (p.notes ? '<br><small style="color:var(--muted)">' + esc(p.notes.length > 70 ? p.notes.slice(0, 70) + "…" : p.notes) + "</small>" : "") + "</td>" +
        "<td>" + esc(p.division) + '<br><small style="color:var(--muted)">' + esc(p.skill) + "</small></td>" +
        '<td style="white-space:normal;min-width:130px">' + esc(p.positions) + "</td>" +
        '<td style="text-align:left"><a class="yellow" href="mailto:' + esc(p.email) + '">' + esc(p.email) + "</a>" +
          (p.phone ? "<br>" + esc(p.phone) : "") + (p.instagram ? '<br><small style="color:var(--muted)">@' + esc(p.instagram) + "</small>" : "") + "</td>" +
        "<td>" + (live ? '<span class="badge done">On board</span>' : '<span class="badge">' + esc(reason) + "</span>") + "</td>" +
        '<td><span class="badge ' + (p.status === "Available" ? "done" : p.status === "Hidden" ? "stale" : "") + '">' + esc(p.status) + "</span></td>" +
        '<td><div class="row-actions">' +
          (p.status === "Available"
            ? '<button class="btn small" type="button" data-fa-set="Hidden">Remove</button><button class="btn btn-outline small" type="button" data-fa-set="Placed">Placed</button>'
            : '<button class="btn btn-outline small" type="button" data-fa-set="Available">Put back</button>') +
        '</div><span class="row-msg" data-fa-msg></span></td></tr>';
    }).join("");

    return '<div class="fa-filters fa-admin-filters">' +
        '<div class="form-group"><label for="faSearch">Search</label><input id="faSearch" class="search-select" placeholder="Name, email, phone..." value="' + esc(q) + '"></div>' +
        '<div class="form-group"><label for="faStatus">Status</label><select id="faStatus" class="search-select">' +
          ["", "Available", "Placed", "Hidden"].map(function (s) { return '<option value="' + s + '"' + (s === fStatus ? " selected" : "") + ">" + (s || "All statuses") + "</option>"; }).join("") + "</select></div>" +
        '<div class="form-group"><label for="faDiv">Division</label><select id="faDiv" class="search-select"><option value="">All divisions</option>' +
          divs.map(function (d) { return '<option' + (d === fDiv ? " selected" : "") + ">" + esc(d) + "</option>"; }).join("") + "</select></div>" +
      "</div>" +
      '<div class="button-row" style="margin-bottom:16px">' +
        '<button class="btn small" id="faCsv" type="button">Download spreadsheet (CSV)</button>' +
        '<button class="btn btn-outline small" id="faReload" type="button">Refresh</button>' +
        '<a class="btn btn-outline small" href="/freeagents" target="_blank" rel="noopener">View public board</a>' +
        '<button class="btn btn-outline small" id="faLock" type="button">Lock Free Agents</button></div>' +
      '<p class="progress"><strong>' + all.length + "</strong> registered &middot; <strong>" + all.filter(onBoard).length + "</strong> on the public board &middot; <strong>" +
        all.filter(function (p) { return p.status === "Placed"; }).length + "</strong> placed &middot; <strong>" +
        all.filter(function (p) { return p.status === "Hidden"; }).length + "</strong> removed. Showing " + list.length + ", newest first.</p>" +
      (rows ? '<div class="table-scroll"><table><thead><tr><th>Joined</th><th>Player</th><th>Division</th><th>Positions</th><th>Contact</th><th>On board?</th><th>Status</th><th></th></tr></thead><tbody>' + rows + "</tbody></table></div>"
        : '<p class="rule-note">' + (all.length ? "No players match your search." : "No free agents have registered yet.") + "</p>") +
      '<p class="rule-note">Players appear on the public Free Agents page only when their status is Available, they agreed to be listed, and they are not in an under-18 division. Remove takes them off the board; Put back restores them. Nothing is deleted from the Google Sheet.</p>';
  }

  function render() {
    if (!isOpen()) return;
    const y = window.scrollY;
    if (!pin) { view.innerHTML = pinView(); wirePin(); return; }
    if (players === null) {
      view.innerHTML = loadError
        ? '<p class="progress">' + esc(loadError) + '</p><button class="btn btn-outline small" id="faReload" type="button">Try again</button>'
        : '<p class="progress">Loading free agents...</p>';
      const r = document.getElementById("faReload");
      if (r) r.addEventListener("click", function () { loadError = ""; render(); load(); });
      if (!loadError) load();
      return;
    }
    view.innerHTML = listView();
    wireList();
    window.scrollTo(0, y);
  }

  function wirePin() {
    const f = document.getElementById("faPinForm");
    const input = document.getElementById("faPin");
    if (input) input.focus();
    f.addEventListener("submit", function (e) {
      e.preventDefault();
      const v = input.value.trim();
      if (!v) return;
      pin = v; players = null; loadError = "";
      try { sessionStorage.setItem(PIN_KEY, v); } catch (err) {}
      render();
    });
  }

  function wireList() {
    const search = document.getElementById("faSearch");
    search.addEventListener("input", function () {
      q = search.value; render();
      const s2 = document.getElementById("faSearch"); s2.focus(); s2.setSelectionRange(s2.value.length, s2.value.length);
    });
    document.getElementById("faStatus").addEventListener("change", function (e) { fStatus = e.target.value; render(); });
    document.getElementById("faDiv").addEventListener("change", function (e) { fDiv = e.target.value; render(); });
    document.getElementById("faReload").addEventListener("click", function () { players = null; render(); });
    document.getElementById("faLock").addEventListener("click", function () {
      pin = ""; players = null; try { sessionStorage.removeItem(PIN_KEY); } catch (e) {} render();
    });
    document.getElementById("faCsv").addEventListener("click", function () {
      const cols = [["Joined", function (p) { return fmtDate(p.joined); }], ["First Name", "first"], ["Last Name", "last"],
        ["Email", "email"], ["Phone", "phone"], ["Instagram", "instagram"], ["Division", "division"], ["Skill", "skill"],
        ["Positions", "positions"], ["Years Playing", "experience"], ["Height", "height"], ["Status", "status"],
        ["Show Publicly", "public"], ["Notes", "notes"]];
      const cell = function (v) { v = String(v == null ? "" : v); if (/^[=+\-@]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };
      const lines = [cols.map(function (c) { return cell(c[0]); }).join(",")].concat(shown().map(function (p) {
        return cols.map(function (c) { return cell(typeof c[1] === "function" ? c[1](p) : p[c[1]]); }).join(",");
      }));
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" }));
      a.download = "PSL-free-agents-" + new Date().toISOString().slice(0, 10) + ".csv";
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    });
    view.querySelectorAll("[data-fa-set]").forEach(function (b) {
      b.addEventListener("click", function () {
        const tr = b.closest("tr");
        const p = (players || []).filter(function (x) { return String(x.row) === tr.dataset.faRow; })[0];
        if (!p) return;
        const status = b.dataset.faSet;
        const msg = tr.querySelector("[data-fa-msg]");
        tr.querySelectorAll("button").forEach(function (x) { x.disabled = true; });
        msg.className = "row-msg"; msg.textContent = "Saving...";
        call({ action: "fa_set_status", pin: pin, row: p.row, email: p.email, status: status }).then(function (out) {
          if (!out.ok) throw new Error(out.detail || "Couldn't save. Press Refresh and try again.");
          p.status = status;
          say(status === "Hidden" ? p.first + " removed from the board." : status === "Placed" ? p.first + " marked as placed." : p.first + " is back on the board.");
          render();
        }).catch(function (err) {
          msg.className = "row-msg err"; msg.textContent = err.message;
          tr.querySelectorAll("button").forEach(function (x) { x.disabled = false; });
        });
      });
    });
  }

  // Open this tab ourselves so the existing tab code above is left untouched.
  // (Capture phase runs before the original tab listener; we stop it only for this one tab.)
  document.addEventListener("click", function (e) {
    const b = e.target.closest && e.target.closest('#adminTabs .tab[data-tab="freeagents"]');
    if (!b) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    document.querySelectorAll("#adminTabs .tab").forEach(function (x) { x.classList.toggle("active", x === b); });
    render();
  }, true);
})();
