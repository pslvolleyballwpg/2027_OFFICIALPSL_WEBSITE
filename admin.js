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
  let tab = "scores";
  let scoreDiv = "M", scoreShow = "all";
  const loginJobs = [];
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
  function showAdmin() { loginBox.hidden = true; adminBox.hidden = false; draw(); loginJobs.forEach(function (fn) { fn(); }); }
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
      if (tab === "scores") Live.refresh().then(function () { draw(); });
      draw();
    });
  });

  // ---------- entry rows ----------
  function setInputs(id, sets, disabled, best) {
    const d = drafts[id] || [];
    let html = "";
    for (let i = 0; i < Math.max(best, sets.length); i++) {
      const s = sets[i] || [];
      const h = d[i * 2] !== undefined ? d[i * 2] : (s[0] !== undefined ? s[0] : "");
      const a = d[i * 2 + 1] !== undefined ? d[i * 2 + 1] : (s[1] !== undefined ? s[1] : "");
      html += '<span class="set-group"><input class="score-input" type="number" min="0" max="99" inputmode="numeric" aria-label="Set ' + (i + 1) + ' home points" data-i="' + (i * 2) + '" value="' + esc(h) + '"' + (disabled ? " disabled" : "") + '>' +
        '<span class="set-sep">:</span><input class="score-input" type="number" min="0" max="99" inputmode="numeric" aria-label="Set ' + (i + 1) + ' away points" data-i="' + (i * 2 + 1) + '" value="' + esc(a) + '"' + (disabled ? " disabled" : "") + "></span>";
    }
    return html;
  }

  function entryRow(g) {
    const stored = Live.state.results[g.id];
    const sets = stored ? stored.sets : [];
    const o = Core.summarize(sets);
    const status = g.stale ? '<span class="badge stale">Re-enter</span>' : stored ? '<span class="badge done">Saved</span>' : "";
    const cell = function (x) { return x.code ? Live.teamHtml(x.code) : '<span class="tbd" style="color:var(--muted)">' + esc(x.label || "To be decided") + "</span>"; };
    return '<tr data-id="' + g.id + '" data-best="' + g.best + '" class="' + (g.stale ? "stale" : "") + '">' +
      '<td class="time">' + (g.num ? "#" + g.num + "<br>" : "") + Core.clock(g.min) + '</td><td class="court">' + esc(g.court || "") + "</td>" +
      '<td class="team">' + cell(g.home) + '</td><td class="team">' + cell(g.away) + "</td>" +
      "<td>" + (Core.isBuiltin(Live.state) ? "" : '<small class="best">' + (g.best === 1 ? "1 set" : "Best of " + g.best) + "</small>") + setInputs(g.id, sets, !g.ready, g.best) + "</td>" +
      '<td class="score" data-result>' + (o.played ? o.hs + " &ndash; " + o.as : "&ndash;") + "</td>" +
      "<td>" + status + '<div class="row-actions" style="margin-top:' + (status ? 6 : 0) + 'px">' +
      '<button class="btn small" type="button" data-save' + (g.ready ? "" : " disabled") + '>Save</button>' +
      '<button class="btn btn-outline small" type="button" data-clear' + (stored ? "" : " disabled") + '>Clear</button></div>' +
      '<span class="row-msg" data-msg></span></td></tr>';
  }

  function rowSets(tr) {
    const v = Array.prototype.map.call(tr.querySelectorAll(".score-input"), function (i) { return i.value; });
    const sets = [];
    for (let i = 0; i < v.length / 2; i++) sets.push([v[i * 2], v[i * 2 + 1]]);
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
        const wrong = o.played ? Core.checkResult(Live.state, c.sets, Number(tr.dataset.best)) : "";
        msg.textContent = wrong;
        if (wrong && !/not finished yet/.test(wrong)) msg.classList.add("err");
      }
      tr.querySelectorAll(".score-input").forEach(function (inp) { inp.addEventListener("input", preview); });
      tr.querySelector("[data-save]").addEventListener("click", function () {
        const c = Core.cleanSets(rowSets(tr).sets);
        const wrong = !c.ok ? c.error : c.sets.length ? Core.checkResult(Live.state, c.sets, Number(tr.dataset.best)) : "";
        if (wrong) { msg.textContent = wrong; msg.className = "row-msg err"; return; }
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
  // Both divisions, one row per game. The first columns match Schedule > Import a file.
  function downloadScores() {
    const cell = function (v) { v = String(v == null ? "" : v); if (/^[=+\-@]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };
    const side = function (x) { return x.code ? Live.nameOf(x.code) : x.label || "To be decided"; };
    const head = ["Date", "Time", "Location", "Court", "Division", "Type", "Pool", "Home", "Away", "Officials", "Best of", "Game number", "Home sets", "Away sets", "Winner"];
    const most = Core.games(Live.state).reduce(function (m, g) { return Math.max(m, g.best, g.outcome ? g.outcome.sets.length : 0); }, 1);
    for (let i = 1; i <= most; i++) head.push("Set " + i + " home", "Set " + i + " away");
    const rows = Core.games(Live.state).map(function (g) {
      const o = !g.stale && g.outcome && g.outcome.played ? g.outcome : null;
      const row = [g.date, g.min === null ? "" : Core.clock(g.min), g.location, g.court.replace(/^Court /, ""), Core.DIV_LABEL[g.div], g.stage === "REG" ? "Regular" : g.stage === "FINAL" ? "Final" : "Playoffs", g.group,
        side(g.home), side(g.away), g.official ? Live.nameOf(g.official) : "", g.best, g.num || "", o ? o.hs : "", o ? o.as : "", o && o.winner ? side(o.winner === "H" ? g.home : g.away) : ""];
      for (let i = 0; i < most; i++) row.push(o && o.sets[i] ? o.sets[i].h : "", o && o.sets[i] ? o.sets[i].a : "");
      return row;
    });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\ufeff" + [head].concat(rows).map(function (r) { return r.map(cell).join(","); }).join("\r\n")], { type: "text/csv;charset=utf-8" }));
    a.download = "PSL-schedule-scores-" + new Date().toISOString().slice(0, 10) + ".csv";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }

  function scoresView() {
    const all = Core.games(Live.state, scoreDiv), builtin = Core.isBuiltin(Live.state);
    const need = all.filter(function (g) { return !(g.outcome && g.outcome.played); });
    const groups = [], at = {};
    (scoreShow === "need" ? need : all).forEach(function (g) {
      const k = (builtin ? (g.stage === "REG" ? "Day 1, " : "Day 2, ") + g.group : Core.dateLabel(g.date, true) + (g.location ? ", " + g.location : "") + (g.stage === "REG" ? "" : ", " + g.detail.toLowerCase()));
      if (!at[k]) groups.push(at[k] = { key: k, list: [] });
      at[k].list.push(g);
    });
    if (builtin) groups.sort(function (a, b) { return a.key.localeCompare(b.key); });
    return '<div class="score-bar"><div class="division-switch" role="group" aria-label="Division">' + ["M", "W"].map(function (d) { return '<button type="button" data-score-div="' + d + '" aria-checked="' + (d === scoreDiv) + '" aria-pressed="' + (d === scoreDiv) + '">' + (d === "M" ? "Men" : "Women") + "</button>"; }).join("") + "</div>" +
      '<select id="scoreShow" class="search-select" aria-label="Games to show"><option value="all">All games</option><option value="need"' + (scoreShow === "need" ? " selected" : "") + ">Games without a score</option></select>" +
      '<p class="progress">' + (all.length - need.length) + " of " + all.length + " games scored</p>" + '<button class="btn btn-outline small" id="scoreCsv" type="button"' + (Core.games(Live.state).length ? "" : " disabled") + ">Download schedule and scores (CSV)</button></div>" +
      (groups.length ? groups.map(function (x) {
        return '<article class="standings-block"><div class="table-heading"><h3>' + esc(x.key) + '</h3><p>Points for each set, home : away</p></div><div class="table-scroll"><table><thead><tr><th>Time</th><th>Court</th><th>Home</th><th>Away</th><th>Set scores</th><th>Sets</th><th></th></tr></thead><tbody>' + x.list.map(entryRow).join("") + "</tbody></table></div></article>";
      }).join("") : '<div class="empty">' + (all.length ? "Every game has a score." : "No games in this division yet. Add them in the Schedule tab.") + "</div>") +
      '<p class="rule-note">Playoff games unlock when both teams are known. For a forfeit, enter a score such as 25 : 0 for each set the winner needs. If you change an earlier game so that different teams advance, later games are marked <strong>Re-enter</strong>.</p>';
  }

  function namesView() {
    if (!Core.isBuiltin(Live.state)) return '<div class="empty">Team names for ' + esc(Core.eventOf(Live.state).name) + " are in the Schedule tab.</div>";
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
  let rosterTeam = "";
  let rosterRows = null; // unsaved rows for rosterTeam
  function loadRows(code) {
    rosterRows = (Live.state.rosters[code] || []).map(function (p) { return { name: p.name, number: p.number, role: p.role }; });
    if (!rosterRows.length) for (let i = 0; i < 8; i++) rosterRows.push({ name: "", number: "", role: "" });
  }
  function rostersView() {
    if (!Core.divOf(Live.state, rosterTeam)) { const t = Core.teamsOf(Live.state, "M").concat(Core.teamsOf(Live.state, "W"))[0]; rosterTeam = t ? t.code : ""; rosterRows = null; }
    if (!rosterTeam) return '<div class="empty">Add teams in the Schedule tab first.</div>';
    if (rosterRows === null) loadRows(rosterTeam);
    const opts = ["M", "W"].map(function (div) {
      return '<optgroup label="' + Core.DIV_LABEL[div] + '">' + Core.teamsOf(Live.state, div).map(function (t) {
        const n = (Live.state.rosters[t.code] || []).length;
        return '<option value="' + t.code + '"' + (t.code === rosterTeam ? " selected" : "") + ">" + esc(Live.nameOf(t.code)) + (Core.isBuiltin(Live.state) && Live.state.names[t.code] ? " (" + t.code + ")" : "") + " \u2013 " + n + " players</option>";
      }).join("") + "</optgroup>";
    }).join("");
    const rows = rosterRows.map(function (p, i) {
      return '<tr data-i="' + i + '"><td><input class="num" data-f="number" inputmode="numeric" maxlength="3" placeholder="#" value="' + esc(p.number) + '"></td>' +
        '<td><input data-f="name" maxlength="50" placeholder="Player name" value="' + esc(p.name) + '"></td>' +
        '<td><input data-f="role" maxlength="40" placeholder="Role (Captain, Setter...)" value="' + esc(p.role) + '"></td>' +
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
    if (!document.getElementById("rosterTeam")) return;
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
    view.innerHTML = tab === "registrations" ? registrationsView() : tab === "rosters" ? rostersView() : tab === "scores" ? scoresView() : namesView();
    if (tab === "registrations") {
      wireRegistrations();
    } else if (tab === "rosters") {
      wireRosters();
    } else if (tab === "names") {
      if (!Core.isBuiltin(Live.state)) return;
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
      view.querySelectorAll("[data-score-div]").forEach(function (b) { b.addEventListener("click", function () { scoreDiv = b.dataset.scoreDiv; draw(); }); });
      document.getElementById("scoreCsv").addEventListener("click", downloadScores);
      document.getElementById("scoreShow").addEventListener("change", function (e) { scoreShow = e.target.value; draw(); });
      if (keepId) { const tr = view.querySelector('tr[data-id="' + keepId + '"]'); if (tr) tr.classList.add("saved"); }
    }
    window.scrollTo(0, y);
  }

  // used by admin-site.js
  window.PSLAdmin = { api: api, say: say, token: function () { return token || ""; }, onLogin: function (fn) { loginJobs.push(fn); } };

  // ---------- start ----------
  Live.refresh().then(function () {
    if (!token) return showLogin();
    api("GET", "api/me").then(function (d) { d.admin ? showAdmin() : logout(true); }).catch(function () { showLogin(); });
  });
})();


/* =====================================================
   FREE AGENTS TAB (added)  -  list free agents and control the public board.
   Uses your normal admin login through the PSL server (same as the Registrations tab). No extra password.
   This block is self-contained and does not change anything above.
   ===================================================== */
(function () {
  const tabBtn = document.querySelector('#adminTabs .tab[data-tab="freeagents"]');
  const view = document.getElementById("adminView");
  const toastEl = document.getElementById("adminToast");
  if (!tabBtn || !view) return;

  // The login token saved by the admin code above when you log in
  function adminToken() {
    try { return sessionStorage.getItem("pslAdminToken") || ""; } catch (e) { return ""; }
  }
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

  // Talks to the PSL server with your admin login, the same way the tabs above do
  function call(method, url, body) {
    const token = adminToken();
    return fetch(url, {
      method: method,
      headers: Object.assign({ "Content-Type": "application/json" }, token ? { Authorization: "Bearer " + token } : {}),
      body: body ? JSON.stringify(body) : undefined
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (data) {
        if (r.status === 401) throw new Error("Your session ended. Log out and log in again.");
        if (!r.ok) throw new Error(data.error || "Something went wrong.");
        return data;
      });
    }, function () {
      throw new Error("Cannot reach the PSL server. Try again.");
    });
  }

  function load() {
    if (loading) return;
    loading = true; loadError = "";
    call("GET", "api/freeagents").then(function (out) {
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

  function listView() {
    const all = players || [];
    const list = shown();
    const divs = all.map(function (p) { return p.division; }).filter(function (d, i, a) { return d && a.indexOf(d) === i; }).sort();
    const rows = list.map(function (p) {
      const live = onBoard(p);
      const reason = live ? "" : p.status !== "Available" ? p.status : /under/i.test(p.division) ? "Under 18" : "No consent";
      return '<tr data-fa-id="' + esc(p.id) + '">' +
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
          '<button class="btn btn-outline small" type="button" data-fa-del>Delete</button>' +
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
        "</div>" +
      '<p class="progress"><strong>' + all.length + "</strong> registered &middot; <strong>" + all.filter(onBoard).length + "</strong> on the public board &middot; <strong>" +
        all.filter(function (p) { return p.status === "Placed"; }).length + "</strong> placed &middot; <strong>" +
        all.filter(function (p) { return p.status === "Hidden"; }).length + "</strong> removed. Showing " + list.length + ", newest first.</p>" +
      (rows ? '<div class="table-scroll"><table><thead><tr><th>Joined</th><th>Player</th><th>Division</th><th>Positions</th><th>Contact</th><th>On board?</th><th>Status</th><th></th></tr></thead><tbody>' + rows + "</tbody></table></div>"
        : '<p class="rule-note">' + (all.length ? "No players match your search." : "No free agents have registered yet.") + "</p>") +
      '<p class="rule-note">Players appear on the public Free Agents page only when their status is Available, they agreed to be listed, and they are not in an under-18 division. Remove takes them off the board; Put back restores them. Delete erases the player completely.</p>';
  }

  function render() {
    if (!isOpen()) return;
    const y = window.scrollY;
    if (!adminToken()) { view.innerHTML = '<p class="progress">Please log in to the admin page first.</p>'; return; }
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

  function wireList() {
    const search = document.getElementById("faSearch");
    search.addEventListener("input", function () {
      q = search.value; render();
      const s2 = document.getElementById("faSearch"); s2.focus(); s2.setSelectionRange(s2.value.length, s2.value.length);
    });
    document.getElementById("faStatus").addEventListener("change", function (e) { fStatus = e.target.value; render(); });
    document.getElementById("faDiv").addEventListener("change", function (e) { fDiv = e.target.value; render(); });
    document.getElementById("faReload").addEventListener("click", function () { players = null; render(); });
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
        const p = (players || []).filter(function (x) { return String(x.id) === tr.dataset.faId; })[0];
        if (!p) return;
        const status = b.dataset.faSet;
        const msg = tr.querySelector("[data-fa-msg]");
        tr.querySelectorAll("button").forEach(function (x) { x.disabled = true; });
        msg.className = "row-msg"; msg.textContent = "Saving...";
        call("PUT", "api/freeagent-status", { id: p.id, status: status }).then(function () {
          p.status = status;
          say(status === "Hidden" ? p.first + " removed from the board." : status === "Placed" ? p.first + " marked as placed." : p.first + " is back on the board.");
          render();
        }).catch(function (err) {
          msg.className = "row-msg err"; msg.textContent = err.message;
          tr.querySelectorAll("button").forEach(function (x) { x.disabled = false; });
        });
      });
    });
    view.querySelectorAll("[data-fa-del]").forEach(function (b) {
      b.addEventListener("click", function () {
        const tr = b.closest("tr");
        const p = (players || []).filter(function (x) { return String(x.id) === tr.dataset.faId; })[0];
        if (!p || !confirm("Delete " + p.first + " " + p.last + " completely? This can't be undone. (To just take them off the board, use Remove.)")) return;
        call("DELETE", "api/freeagent?id=" + encodeURIComponent(p.id)).then(function (d) {
          players = d.players || [];
          say(p.first + " deleted.");
          render();
        }).catch(function (err) { say(err.message); });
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

/* =====================================================
   TEAM REGISTRATIONS TAB (added)  -  Hilaga Series team sign-ups.
   Paste this at the END of admin.js. It works like the Free Agents tab:
   it uses your normal admin login and does not change anything above.
   Needs this button with your other tabs in admin.html:
     <button class="tab" type="button" data-tab="teamregs">Team Registrations</button>
   ===================================================== */
(function () {
  const tabBtn = document.querySelector('#adminTabs .tab[data-tab="teamregs"]');
  const view = document.getElementById("adminView");
  const toastEl = document.getElementById("adminToast");
  if (!tabBtn || !view) return;

  const STATUSES = ["New", "Deposit paid", "Paid in full", "Withdrawn"];
  let teams = null, loading = false, loadError = "", eventName = "", builtin = false;
  let q = "", fStatus = "", fDiv = "";

  function adminToken() {
    try { return sessionStorage.getItem("pslAdminToken") || ""; } catch (e) { return ""; }
  }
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

  function call(method, url, body) {
    const token = adminToken();
    return fetch(url, {
      method: method,
      headers: Object.assign({ "Content-Type": "application/json" }, token ? { Authorization: "Bearer " + token } : {}),
      body: body ? JSON.stringify(body) : undefined
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (data) {
        if (r.status === 401) throw new Error("Your session ended. Log out and log in again.");
        if (!r.ok) throw new Error(data.error || "Something went wrong.");
        return data;
      });
    }, function () {
      throw new Error("Cannot reach the PSL server. Try again.");
    });
  }

  function load() {
    if (loading) return;
    loading = true; loadError = "";
    call("GET", "api/team-registrations").then(function (out) {
      teams = out.registrations || []; eventName = out.event || ""; builtin = !!out.builtin;
    }).catch(function (err) {
      loadError = err.message;
    }).then(function () {
      loading = false;
      if (isOpen()) render();
    });
  }

  function fmtDate(iso) {
    const d = new Date(iso);
    return iso && !isNaN(d) ? d.toLocaleString("en-CA", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "-";
  }
  function capName(t) { return ((t.captain && t.captain.first) || "") + " " + ((t.captain && t.captain.last) || ""); }
  function shown() {
    const s = q.toLowerCase();
    return (teams || []).filter(function (t) {
      const c = t.captain || {};
      const hay = [t.team, t.ref, c.first, c.last, c.email, c.phone].concat((t.players || []).map(function (p) { return p.first + " " + p.last; })).join(" ").toLowerCase();
      return (!fStatus || (t.status || "New") === fStatus) && (!fDiv || t.division === fDiv) && (!s || hay.indexOf(s) !== -1);
    });
  }

  // teams in the current filter that can still be moved into the event
  function addable() { return builtin ? [] : shown().filter(function (t) { return !t.inEvent && t.status !== "Withdrawn"; }); }
  function addTeams(ids) {
    call("POST", "api/event/add-teams", { ids: ids }).then(function (d) {
      teams = d.registrations; say(d.added.length === 1 ? d.added[0] + " is in " + eventName + "." : d.added.length + " teams added to " + eventName + "."); render();
    }).catch(function (err) { say(err.message); });
  }
  function listView() {
    const all = teams || [];
    const list = shown();
    const count = function (st) { return all.filter(function (t) { return (t.status || "New") === st; }).length; };
    const rows = list.map(function (t) {
      const c = t.captain || {};
      const pl = t.players || [];
      const st = t.status || "New";
      return '<tr data-tr-id="' + esc(t.id) + '">' +
        '<td class="time">' + esc(fmtDate(t.time)) + '<small>' + esc(t.ref) + "</small></td>" +
        "<td><strong>" + esc(t.team) + "</strong><small>" + esc(t.division) + "</small></td>" +
        "<td>" + esc(capName(t)) + (c.position ? "<small>" + esc(c.position) + "</small>" : "") + "</td>" +
        '<td><a class="yellow" href="mailto:' + esc(c.email) + '">' + esc(c.email) + "</a><small>" + esc(c.phone) + "</small></td>" +
        "<td><details><summary>" + pl.length + " players</summary><ol>" +
          pl.map(function (p) { return "<li>" + esc(p.first + " " + p.last) + ' <span style="color:var(--muted)">&middot; ' + esc(p.position) + "</span></li>"; }).join("") +
        "</ol></details></td>" +
        "<td>" + (t.agreedToTerms ? '<span class="badge done">Agreed</span>' : '<span class="badge stale">No</span>') + "</td>" +
        '<td><select class="search-select" data-tr-status aria-label="Payment status for ' + esc(t.team) + '">' +
          STATUSES.map(function (s) { return "<option" + (s === st ? " selected" : "") + ">" + s + "</option>"; }).join("") + "</select>" +
          '<span class="row-msg" data-tr-msg></span></td>' +
        '<td><div class="row-actions">' + (t.inEvent ? '<span class="badge done">In the event</span>' : st === "Withdrawn" || builtin ? "" : '<button class="btn small" type="button" data-tr-add>Add to event</button>') +
          '<button class="btn btn-outline small" type="button" data-tr-del>Delete</button></div></td></tr>';
    }).join("");

    return '<div class="fa-filters fa-admin-filters">' +
        '<div class="form-group"><label for="trSearch">Search</label><input id="trSearch" class="search-select" placeholder="Team, captain, player, email..." value="' + esc(q) + '"></div>' +
        '<div class="form-group"><label for="trStatus">Payment status</label><select id="trStatus" class="search-select"><option value="">All statuses</option>' +
          STATUSES.map(function (s) { return "<option" + (s === fStatus ? " selected" : "") + ">" + s + "</option>"; }).join("") + "</select></div>" +
        '<div class="form-group"><label for="trDiv">Division</label><select id="trDiv" class="search-select"><option value="">All divisions</option>' +
          ["Men's Open", "Women's Open"].map(function (d) { return "<option" + (d === fDiv ? " selected" : "") + ">" + esc(d) + "</option>"; }).join("") + "</select></div>" +
      "</div>" +
      '<div class="button-row" style="margin-bottom:16px">' +
        (addable().length ? '<button class="btn small" id="trAddAll" type="button">Add ' + addable().length + (addable().length === 1 ? " team" : " teams") + " to " + esc(eventName) + "</button>" : "") +
        '<button class="btn btn-outline small" id="trCsv" type="button">Download spreadsheet (CSV)</button>' +
        '<button class="btn btn-outline small" id="trReload" type="button">Refresh</button>' +
      "</div>" +
      (builtin && all.length ? '<div class="notice">To move these teams into a league or tournament, first start it in the Event tab.</div>' : "") +
      '<p class="progress"><strong>' + all.length + "</strong> teams registered &middot; <strong>" + count("New") + "</strong> waiting on deposit &middot; <strong>" +
        count("Deposit paid") + "</strong> deposit paid &middot; <strong>" + count("Paid in full") + "</strong> paid in full &middot; <strong>" +
        count("Withdrawn") + "</strong> withdrawn. Showing " + list.length + ", newest first.</p>" +
      (rows ? '<div class="table-scroll"><table class="tr-admin-table"><thead><tr><th>Registered</th><th>Team</th><th>Captain</th><th>Contact</th><th>Roster</th><th>Terms</th><th>Payment</th><th></th></tr></thead><tbody>' + rows + "</tbody></table></div>"
        : '<p class="rule-note">' + (all.length ? "No teams match your search." : "No teams have registered yet.") + "</p>") +
      '<p class="rule-note">Change Payment when a team\'s e-transfer arrives (psl.volleyball@hotmail.com). The spreadsheet has one row per player with their team details, so it sorts and filters easily. Delete erases the team\'s registration completely.</p>';
  }

  function render() {
    if (!isOpen()) return;
    const y = window.scrollY;
    if (!adminToken()) { view.innerHTML = '<p class="progress">Please log in to the admin page first.</p>'; return; }
    if (teams === null) {
      view.innerHTML = loadError
        ? '<p class="progress">' + esc(loadError) + '</p><button class="btn btn-outline small" id="trReload" type="button">Try again</button>'
        : '<p class="progress">Loading team registrations...</p>';
      const r = document.getElementById("trReload");
      if (r) r.addEventListener("click", function () { loadError = ""; render(); load(); });
      if (!loadError) load();
      return;
    }
    view.innerHTML = listView();
    wireList();
    window.scrollTo(0, y);
  }

  function downloadCsv() {
    const cols = ["Registered", "Ref", "Team", "Division", "Payment status", "Captain first", "Captain last", "Captain email", "Captain phone",
      "Player #", "Player first", "Player last", "Position", "Agreed to terms"];
    const cell = function (v) { v = String(v == null ? "" : v); if (/^[=+\-@]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };
    const lines = [cols.map(cell).join(",")];
    shown().forEach(function (t) {
      const c = t.captain || {};
      (t.players || []).forEach(function (p, i) {
        lines.push([new Date(t.time).toLocaleString("en-CA"), t.ref, t.team, t.division, t.status || "New", c.first, c.last, c.email, c.phone,
          i + 1, p.first, p.last, p.position, t.agreedToTerms ? "Yes" : "No"].map(cell).join(","));
      });
    });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" }));
    a.download = "PSL-team-registrations-" + new Date().toISOString().slice(0, 10) + ".csv";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }

  function wireList() {
    const search = document.getElementById("trSearch");
    search.addEventListener("input", function () {
      q = search.value; render();
      const s2 = document.getElementById("trSearch"); s2.focus(); s2.setSelectionRange(s2.value.length, s2.value.length);
    });
    document.getElementById("trStatus").addEventListener("change", function (e) { fStatus = e.target.value; render(); });
    document.getElementById("trDiv").addEventListener("change", function (e) { fDiv = e.target.value; render(); });
    document.getElementById("trReload").addEventListener("click", function () { teams = null; render(); });
    document.getElementById("trCsv").addEventListener("click", downloadCsv);

    view.querySelectorAll("[data-tr-status]").forEach(function (sel) {
      sel.addEventListener("change", function () {
        const tr = sel.closest("tr");
        const t = (teams || []).filter(function (x) { return String(x.id) === tr.dataset.trId; })[0];
        if (!t) return;
        const msg = tr.querySelector("[data-tr-msg]");
        const prev = t.status || "New";
        sel.disabled = true; msg.className = "row-msg"; msg.textContent = "Saving...";
        call("PUT", "api/team-registration-status", { id: t.id, status: sel.value }).then(function () {
          t.status = sel.value; say(t.team + ": " + sel.value + "."); render();
        }).catch(function (err) {
          sel.value = prev; sel.disabled = false; msg.className = "row-msg err"; msg.textContent = err.message;
        });
      });
    });
    view.querySelectorAll("[data-tr-add]").forEach(function (b) { b.addEventListener("click", function () { b.disabled = true; addTeams([b.closest("tr").dataset.trId]); }); });
    const addAll = document.getElementById("trAddAll");
    if (addAll) addAll.addEventListener("click", function () {
      const list = addable(), unpaid = list.filter(function (t) { return (t.status || "New") === "New"; }).length;
      if (confirm("Add " + list.length + " teams to " + eventName + "?" + (unpaid ? "\n\n" + unpaid + " of them have no deposit marked yet." : ""))) addTeams(list.map(function (t) { return t.id; }));
    });
    view.querySelectorAll("[data-tr-del]").forEach(function (b) {
      b.addEventListener("click", function () {
        const tr = b.closest("tr");
        const t = (teams || []).filter(function (x) { return String(x.id) === tr.dataset.trId; })[0];
        if (!t || !confirm("Delete the registration for " + t.team + " completely? This can't be undone.")) return;
        call("DELETE", "api/team-registration?id=" + encodeURIComponent(t.id)).then(function (d) {
          teams = d.registrations || []; say(t.team + " deleted."); render();
        }).catch(function (err) { say(err.message); });
      });
    });
  }

  // Open this tab ourselves so the existing tab code above is left untouched.
  document.addEventListener("click", function (e) {
    const b = e.target.closest && e.target.closest('#adminTabs .tab[data-tab="teamregs"]');
    if (!b) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    document.querySelectorAll("#adminTabs .tab").forEach(function (x) { x.classList.toggle("active", x === b); });
    teams = null;
    render();
  }, true);
})();
