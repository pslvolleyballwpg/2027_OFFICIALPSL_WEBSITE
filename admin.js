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
      if (tab === "freeagents") { fa = null; faPicked = {}; }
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

  // ---------- free agents (kept in the Google Sheet, via Apps Script) ----------
  // Paste your PSL Apps Script web app URL here (the same /exec URL as free-agents.html).
  const FA_URL = "https://script.google.com/macros/s/AKfycbyRrEHXg-X1zAGmIIgAZoLveWwschBuxIoGb_YQYvKD0-jQpgx-WUfbgSvWJd9DM38zEw/exec";
  const FA_KEY = "pslFreeAgentKey";
  let faKey = null;
  try { faKey = sessionStorage.getItem(FA_KEY); } catch (e) { /* private mode */ }
  let fa = null, faLoading = false, faFilter = "", faShow = "Active", faPicked = {}, faError = "";
  let faAdding = false, faAddMsg = "", faSaving = false;
  const FA_POS = ["Setter", "Outside Hitter", "Opposite Hitter", "Middle Blocker", "Libero", "Defensive Specialist"];
  let faDraft = { firstName: "", lastName: "", positions: [], experience: "", email: "", phone: "" };

  // Same callback method as the public forms, so the browser doesn't block the reply.
  function faCall(body) {
    return new Promise(function (resolve, reject) {
      const cb = "pslFaAdmin" + Date.now() + Math.random().toString(36).slice(2, 8);
      const tag = document.createElement("script");
      const timer = setTimeout(function () { done(); reject(new Error("Failed to fetch")); }, 20000);
      function done() { clearTimeout(timer); delete window[cb]; tag.remove(); }
      window[cb] = function (d) { done(); resolve(d); };
      tag.onerror = function () { done(); reject(new Error("Failed to fetch")); };
      const params = Object.assign({ form: "freeagent-admin", key: faKey }, body, { callback: cb, t: Date.now() });
      if (Array.isArray(params.emails)) params.emails = params.emails.join(",");
      tag.src = FA_URL + "?" + new URLSearchParams(params);
      document.body.appendChild(tag);
    }).then(function (d) {
      if (d && d.status === "ready") throw new Error("The Google script hasn't been updated yet. In Apps Script, deploy a new version.");
      if (d.error === "wrong key") {
        faKey = null; try { sessionStorage.removeItem(FA_KEY); } catch (e) { /* ignore */ }
        throw new Error("wrong key");
      }
      if (!d.ok) throw new Error(d.error || "Something went wrong.");
      return d;
    });
  }
  function loadFa() {
    if (faLoading) return;
    faLoading = true; faError = "";
    faCall({ action: "list" }).then(function (d) { fa = d.players || []; })
      .catch(function (err) {
        fa = null;
        faError = err.message === "wrong key" ? "That key didn't work. Check it and try again."
          : err.message === "Failed to fetch" ? "Cannot reach the Google Sheet script. Check FA_URL in admin.js." : err.message;
      })
      .then(function () { faLoading = false; if (tab === "freeagents") draw(); });
  }
  function shownFa() {
    const q = faFilter.toLowerCase();
    return (fa || []).filter(function (p) {
      if (faShow !== "All" && (faShow === "Active" ? p.status !== "Active" : p.status === "Active")) return false;
      return !q || [p.firstName, p.lastName, p.positions, p.email, p.phone].join(" ").toLowerCase().indexOf(q) !== -1;
    });
  }
  function freeAgentsView() {
    if (FA_URL.indexOf("http") !== 0) return '<p class="rule-note">Add your Apps Script web app URL to <strong>FA_URL</strong> in admin.js to use this tab.</p>';
    if (!faKey) {
      return '<form class="form-card" id="faKeyForm" style="max-width:460px">' +
        '<h2>FREE AGENT <span class="yellow">KEY</span></h2>' +
        '<p class="form-intro">Enter the free agent admin key (FREEAGENT_ADMIN_KEY in the Google Apps Script). It is remembered until you close this tab.</p>' +
        '<div class="form-group"><label for="faKeyInput">Key</label><input type="password" id="faKeyInput" autocomplete="off" required></div>' +
        '<p class="form-error" role="alert">' + esc(faError) + '</p>' +
        '<button class="btn btn-block" type="submit">OPEN FREE AGENTS</button></form>';
    }
    if (fa === null) {
      if (!faError) { loadFa(); return '<p class="progress">Loading free agents...</p>'; }
      return '<p class="form-error">' + esc(faError) + '</p><div class="roster-tools"><button class="btn btn-outline small" id="faReload" type="button">Try again</button></div>';
    }
    const list = shownFa();
    const picked = list.filter(function (p) { return faPicked[p.email]; });
    const active = fa.filter(function (p) { return p.status === "Active"; }).length;
    const rows = list.map(function (p) {
      const isActive = p.status === "Active";
      return '<tr><td><input type="checkbox" data-pick="' + esc(p.email) + '"' + (faPicked[p.email] ? " checked" : "") + ' aria-label="Select ' + esc(p.firstName + " " + p.lastName) + '" style="width:20px;height:20px"></td>' +
        '<td class="time">' + esc(p.timestamp ? regDate(p.timestamp) : "") + "</td>" +
        "<td><strong>" + esc(p.firstName + " " + p.lastName) + "</strong></td>" +
        '<td style="white-space:normal">' + esc(p.positions) + "</td>" +
        '<td><a class="yellow" href="mailto:' + esc(p.email) + '">' + esc(p.email) + "</a><br>" + esc(p.phone) + "</td>" +
        '<td style="max-width:260px;white-space:normal">' + esc(p.experience) + "</td>" +
        "<td>" + (isActive ? '<span class="badge done">On board</span>' : '<span class="badge stale">' + esc(p.status) + "</span>") + "</td>" +
        "<td>" + (isActive
          ? '<button class="btn btn-outline small" type="button" data-fa-remove="' + esc(p.email) + '">Remove</button>'
          : '<button class="btn btn-outline small" type="button" data-fa-restore="' + esc(p.email) + '">Restore</button>') + "</td></tr>";
    }).join("");
    const showOpts = [["Active", "On board"], ["Removed", "Removed / found team"], ["All", "All"]].map(function (o) {
      return '<option value="' + o[0] + '"' + (faShow === o[0] ? " selected" : "") + ">" + o[1] + "</option>";
    }).join("");
    const addForm = !faAdding ? "" :
      '<form class="form-card" id="faAddForm" style="max-width:720px;margin-bottom:24px" novalidate>' +
        '<h2>ADD <span class="yellow">PLAYER</span></h2>' +
        '<p class="form-intro">Adds a player to the public Free Agents page. If the email is already in the list, that listing is updated and put back on the board.</p>' +
        '<div class="form-row">' +
          '<div class="form-group"><label for="faA-first">First Name *</label><input id="faA-first" data-fa="firstName" maxlength="40" value="' + esc(faDraft.firstName) + '"></div>' +
          '<div class="form-group"><label for="faA-last">Last Name *</label><input id="faA-last" data-fa="lastName" maxlength="40" value="' + esc(faDraft.lastName) + '"></div>' +
        '</div>' +
        '<div class="form-group"><label>Position(s) *</label><div class="choice-row">' +
          FA_POS.map(function (p, i) {
            return '<label style="display:flex;align-items:center;gap:8px;text-transform:none;letter-spacing:0;font-weight:600;cursor:pointer">' +
              '<input type="checkbox" data-fa-pos="' + esc(p) + '"' + (faDraft.positions.indexOf(p) > -1 ? " checked" : "") + ' style="width:18px;height:18px;min-height:0;accent-color:var(--yellow)">' + esc(p) + '</label>';
          }).join("") +
        '</div></div>' +
        '<div class="form-group"><label for="faA-exp">Experience *</label><textarea id="faA-exp" data-fa="experience" maxlength="500">' + esc(faDraft.experience) + '</textarea></div>' +
        '<div class="form-row">' +
          '<div class="form-group"><label for="faA-email">Email Address *</label><input id="faA-email" data-fa="email" type="email" maxlength="120" value="' + esc(faDraft.email) + '"></div>' +
          '<div class="form-group"><label for="faA-phone">Phone Number *</label><input id="faA-phone" data-fa="phone" type="tel" maxlength="30" value="' + esc(faDraft.phone) + '"></div>' +
        '</div>' +
        '<p class="form-error" role="alert">' + esc(faAddMsg) + '</p>' +
        '<div class="roster-tools"><button class="btn" type="submit"' + (faSaving ? " disabled" : "") + '>' + (faSaving ? "Saving..." : "Add to list") + '</button>' +
        '<button class="btn btn-outline small" type="button" id="faAddCancel">Cancel</button></div>' +
      '</form>';
    return addForm + '<div class="roster-tools" style="margin-bottom:16px">' +
      (faAdding ? "" : '<button class="btn small" id="faAddOpen" type="button">+ Add player</button>') +
      '<input id="faSearch" placeholder="Search name, position, email..." value="' + esc(faFilter) + '" style="max-width:300px">' +
      '<select id="faShow" style="max-width:220px">' + showOpts + "</select>" +
      '<button class="btn btn-outline small" id="faReload" type="button">Refresh</button></div>' +
      '<p class="progress"><strong>' + active + "</strong> on the public board &middot; <strong>" + fa.length + "</strong> total in the sheet &middot; showing <strong>" + list.length + "</strong>.</p>" +
      (rows ? '<div class="roster-tools" style="margin-bottom:12px">' +
          '<button class="btn small" id="faRemoveSel" type="button"' + (picked.length ? "" : " disabled") + ">Remove selected (" + picked.length + ")</button>" +
          '<button class="btn btn-outline small" id="faRestoreSel" type="button"' + (picked.length ? "" : " disabled") + ">Restore selected</button></div>" +
          '<div class="table-scroll"><table><thead><tr><th><input type="checkbox" id="faAll" aria-label="Select all shown" style="width:20px;height:20px"' + (picked.length && picked.length === list.length ? " checked" : "") + "></th>" +
          "<th>Listed</th><th>Player</th><th>Positions</th><th>Contact</th><th>Experience</th><th>Status</th><th></th></tr></thead><tbody>" + rows + "</tbody></table></div>"
        : '<p class="rule-note">No free agents here.</p>') +
      '<p class="rule-note">Players who sign up on the Free Agents page appear here right away. Removing takes a player off the public page; their row stays in the Google Sheet with Status "Removed", so you can restore them any time.</p>';
  }
  function faSetStatus(emails, status) {
    if (!emails.length) return;
    const n = emails.length;
    if (status === "Removed" && !confirm("Remove " + (n === 1 ? "this player" : n + " players") + " from the public Free Agents page?")) return;
    faCall({ action: "status", status: status, emails: emails }).then(function (d) {
      fa = d.players || []; faPicked = {};
      say((status === "Removed" ? "Removed " : "Restored ") + d.changed + (d.changed === 1 ? " player." : " players."));
      draw();
    }).catch(function (err) { say(err.message === "wrong key" ? "Key no longer valid. Please enter it again." : err.message); draw(); });
  }
  function wireFreeAgents() {
    const keyForm = document.getElementById("faKeyForm");
    if (keyForm) {
      keyForm.addEventListener("submit", function (e) {
        e.preventDefault();
        faKey = document.getElementById("faKeyInput").value.trim();
        if (!faKey) return;
        try { sessionStorage.setItem(FA_KEY, faKey); } catch (err) { /* ignore */ }
        fa = null; faError = ""; draw();
      });
      return;
    }
    const reload = document.getElementById("faReload");
    if (reload) reload.addEventListener("click", function () { fa = null; faError = ""; draw(); });
    const addOpen = document.getElementById("faAddOpen");
    if (addOpen) addOpen.addEventListener("click", function () { faAdding = true; faAddMsg = ""; draw(); const f = document.getElementById("faA-first"); if (f) f.focus(); });
    const addForm = document.getElementById("faAddForm");
    if (addForm) {
      // keep typing when the tab redraws
      addForm.querySelectorAll("[data-fa]").forEach(function (inp) { inp.addEventListener("input", function () { faDraft[inp.dataset.fa] = inp.value; }); });
      addForm.querySelectorAll("[data-fa-pos]").forEach(function (c) {
        c.addEventListener("change", function () {
          faDraft.positions = FA_POS.filter(function (p) { const b = addForm.querySelector('[data-fa-pos="' + p + '"]'); return b && b.checked; });
        });
      });
      document.getElementById("faAddCancel").addEventListener("click", function () { faAdding = false; faAddMsg = ""; draw(); });
      addForm.addEventListener("submit", function (e) {
        e.preventDefault();
        if (faSaving) return;
        const d = faDraft, t = function (v) { return String(v || "").trim(); };
        const err = !t(d.firstName) ? "Enter a first name." : !t(d.lastName) ? "Enter a last name." : !d.positions.length ? "Pick at least one position."
          : !t(d.experience) ? "Enter their experience." : !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t(d.email)) ? "Enter a valid email address."
          : (t(d.phone).match(/\d/g) || []).length < 7 ? "Enter a full phone number." : "";
        if (err) { faAddMsg = err; draw(); return; }
        faSaving = true; faAddMsg = ""; draw();
        faCall({ action: "add", firstName: t(d.firstName), lastName: t(d.lastName), positions: d.positions.join(", "),
                 experience: t(d.experience), email: t(d.email), phone: t(d.phone) })
          .then(function (res) {
            fa = res.players || []; faAdding = false; faShow = "Active";
            faDraft = { firstName: "", lastName: "", positions: [], experience: "", email: "", phone: "" };
            say(res.updated ? "Listing updated and back on the board." : "Player added to the Free Agents page.");
          })
          .catch(function (er) { faAddMsg = er.message === "wrong key" ? "Key no longer valid. Please enter it again." : er.message; })
          .then(function () { faSaving = false; draw(); });
      });
    }
    const search = document.getElementById("faSearch");
    if (!search) return;
    search.addEventListener("input", function () {
      faFilter = search.value; draw();
      const s2 = document.getElementById("faSearch"); s2.focus(); s2.setSelectionRange(s2.value.length, s2.value.length);
    });
    document.getElementById("faShow").addEventListener("change", function (e) { faShow = e.target.value; faPicked = {}; draw(); });
    view.querySelectorAll("[data-pick]").forEach(function (c) {
      c.addEventListener("change", function () { if (c.checked) faPicked[c.dataset.pick] = true; else delete faPicked[c.dataset.pick]; draw(); });
    });
    const all = document.getElementById("faAll");
    if (all) all.addEventListener("change", function () {
      faPicked = {};
      if (all.checked) shownFa().forEach(function (p) { faPicked[p.email] = true; });
      draw();
    });
    const pickedEmails = function () { return shownFa().filter(function (p) { return faPicked[p.email]; }).map(function (p) { return p.email; }); };
    const rs = document.getElementById("faRemoveSel");
    if (rs) rs.addEventListener("click", function () { faSetStatus(pickedEmails(), "Removed"); });
    const rr = document.getElementById("faRestoreSel");
    if (rr) rr.addEventListener("click", function () { faSetStatus(pickedEmails(), "Active"); });
    view.querySelectorAll("[data-fa-remove]").forEach(function (b) {
      b.addEventListener("click", function () { faSetStatus([b.dataset.faRemove], "Removed"); });
    });
    view.querySelectorAll("[data-fa-restore]").forEach(function (b) {
      b.addEventListener("click", function () { faSetStatus([b.dataset.faRestore], "Active"); });
    });
  }

  function draw(keepId) {
    if (adminBox.hidden) return;
    const y = window.scrollY;
    view.innerHTML = tab === "freeagents" ? freeAgentsView() : tab === "registrations" ? registrationsView() : tab === "rosters" ? rostersView() : tab === "d1M" ? d1View("M") : tab === "d1W" ? d1View("W") : tab === "d2M" ? d2View("M") : tab === "d2W" ? d2View("W") : namesView();
    if (tab === "freeagents") {
      wireFreeAgents();
    } else if (tab === "registrations") {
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
