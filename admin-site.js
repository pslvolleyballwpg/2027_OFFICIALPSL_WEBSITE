/* =====================================================
   PSL ADMIN, part 2: events, schedule, news, gallery, partners, website tabs.
   Loaded after admin.js and uses the same login.
   ===================================================== */
(function () {
  "use strict";
  const Core = window.PSLCore, Live = window.PSLLive, Admin = window.PSLAdmin, esc = Live.esc, api = Admin.api, say = Admin.say;
  const view = document.getElementById("adminView");
  const VIEWS = { event: eventView, schedule: scheduleView, news: newsView, gallery: galleryView, partners: partnersView, website: websiteView, captains: captainsView, waivers: waiversView };
  let site = null, open = "";
  const $ = function (s) { return view.querySelector(s); };
  const $$ = function (s) { return Array.prototype.slice.call(view.querySelectorAll(s)); };
  const today = function () { return new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
  const uid = function () { return "g" + Array.from(crypto.getRandomValues(new Uint8Array(6))).map(function (b) { return b.toString(16).padStart(2, "0"); }).join(""); };

  // ---------- opening a tab ----------
  document.addEventListener("click", function (e) {
    const b = e.target.closest && e.target.closest("#adminTabs .tab");
    if (!b) return;
    if (open === "schedule" && dirty && b.dataset.tab !== "schedule" && !confirm("You have schedule changes that are not saved. Leave without saving?")) { e.stopImmediatePropagation(); return; }
    if (open === "schedule" && (!dirty || b.dataset.tab !== "schedule")) { draft = null; dirty = false; }
    open = "";
    if (!VIEWS[b.dataset.tab]) return;
    e.stopImmediatePropagation();
    document.querySelectorAll("#adminTabs .tab").forEach(function (x) { x.classList.toggle("active", x === b); });
    show(b.dataset.tab);
  }, true);
  window.addEventListener("beforeunload", function (e) { if (dirty) e.preventDefault(); });

  function show(name) {
    open = name;
    view.innerHTML = '<p class="progress">Loading...</p>';
    Promise.all([api("GET", "api/admin/site"), Live.refresh()]).then(function (r) { site = r[0]; warnStorage(); if (open === name) VIEWS[name](); })
      .catch(function (err) { if (open === name) view.innerHTML = '<p class="form-error">' + esc(err.message) + "</p>"; });
  }
  function took(d) { if (d.site) site = d.site; if (d.state) Live.apply(d.state); }
  function run(btn, job, done) { // disables the button while saving and reports problems next to it
    const msg = btn.parentElement.querySelector(".row-msg") || btn.parentElement.appendChild(Object.assign(document.createElement("span"), { className: "row-msg" }));
    msg.className = "row-msg"; msg.textContent = "Saving..."; msg.setAttribute("role", "status");
    btn.disabled = true;
    return Promise.resolve().then(job).then(function (d) { btn.disabled = false; msg.textContent = ""; done(d); })
      .catch(function (err) { btn.disabled = false; msg.className = "row-msg err"; msg.textContent = err.message; });
  }
  function warnStorage() {
    const box = document.getElementById("storageWarning");
    if (box) box.hidden = site.storageOk;
  }
  Admin.onLogin(function () { api("GET", "api/admin/site").then(function (s) { site = s; warnStorage(); }).catch(function () { /* shown elsewhere */ }); });

  // ---------- small form helpers ----------
  function field(label, html, hint) { return '<div class="form-group"><label>' + label + html + "</label>" + (hint ? "<small>" + hint + "</small>" : "") + "</div>"; }
  function input(name, value, attrs) { return '<input type="text" name="' + name + '" value="' + esc(value) + '" ' + (attrs || "") + ">"; }
  function options(list, value) { return list.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (String(o[0]) === String(value) ? " selected" : "") + ">" + esc(o[1]) + "</option>"; }).join(""); }
  function values(form) { const o = {}; new FormData(form).forEach(function (v, k) { o[k] = v; }); return o; }
  const DIVS = [["M", "Men's"], ["W", "Women's"]];
  const BEST = [[1, "1 set"], [3, "Best of 3"], [5, "Best of 5"]];
  const bestText = function (n) { return BEST.filter(function (b) { return b[0] === n; })[0][1]; };

  /* =====================================================
     EVENT
     ===================================================== */
  function eventForm(e, id, button, extra) {
    return '<form class="form-card admin-form" id="' + id + '"><div class="form-row">' +
      field("Name", input("name", e.name, 'maxlength="80" required placeholder="PSL Winter League 2027"')) +
      field("Short name for the menu", input("short", e.short, 'maxlength="24" placeholder="Winter League"')) + '</div><div class="form-row">' +
      field("Type", '<select name="type">' + options([["league", "League season"], ["tournament", "Tournament"]], e.type) + "</select>", "League: ranked by games won, set ratio, point ratio, head-to-head. Tournament: sets won, point ratio, head-to-head.") +
      field("Main location", input("location", e.location, 'maxlength="80" placeholder="Dakota Fieldhouse"'), "Used for games that have no location of their own.") + '</div><div class="form-row">' +
      field("First day", '<input type="date" name="start" value="' + esc(e.start) + '" required>') +
      field("Last day", '<input type="date" name="end" value="' + esc(e.end) + '" required>') + "</div>" +
      (e.builtin ? "" : '<div class="form-row">' + field("Regular games are", '<select name="bestOf">' + options(BEST, e.bestOf || 3) + "</select>") +
        field("Playoffs and finals are", '<select name="bestOfPlayoffs">' + options(BEST, e.bestOfPlayoffs || 3) + "</select>", "You can also change single games in the Schedule tab.") + "</div>") +
      field("Details for the Event info page", '<textarea name="description" maxlength="4000" rows="5">' + esc(e.description) + "</textarea>", "Fees, format, deadlines. Leave an empty line between paragraphs." + (Core.isBuiltin(Live.state) && id === "editEvent" ? " The current tournament keeps its own page text, so this box is not shown there." : "")) +
      (extra || "") + '<div class="save-row"><button class="btn" type="submit">' + button + "</button></div></form>";
  }
  function eventView() {
    const e = site.event;
    view.innerHTML = '<h2 class="pool-title">Current event: ' + esc(e.name) + "</h2>" + eventForm(e, "editEvent", "Save details") +
      '<h2 class="pool-title">Start a new season or tournament</h2><p class="rule-note">' + (site.blank ? "The current event is still empty, so the new one simply replaces it." : esc(e.name) + " will move to the Past events tab with its schedule, scores, teams and rosters. You can bring it back later.") + "</p>" +
      eventForm({ name: "", short: "", type: "league", location: e.location, start: "", end: "", description: "" }, "newEvent", "Start new event",
        '<label class="terms"><input type="checkbox" name="keepTeams"><span>Copy the teams and rosters from ' + esc(e.name) + "</span></label>") +
      '<h2 class="pool-title">Past events</h2>' + (site.past.length ? '<div class="admin-list">' + site.past.map(function (p) {
        return '<div class="admin-item"><div><strong>' + esc(p.name) + "</strong><small>" + esc(p.start + (p.end !== p.start ? " to " + p.end : "")) + '</small></div><div class="row-actions"><a class="btn btn-outline small" href="/past-events?id=' + esc(p.id) + '" target="_blank">View</a><button class="btn btn-outline small" type="button" data-back="' + esc(p.id) + '">Make current again</button><button class="btn btn-outline small" type="button" data-del="' + esc(p.id) + '">Delete</button></div></div>';
      }).join("") + "</div>" : '<p class="rule-note">No past events yet.</p>');
    $("#editEvent").addEventListener("submit", function (ev) {
      ev.preventDefault();
      run(ev.submitter || $("#editEvent button"), function () { return api("PUT", "api/event", values(ev.target)); }, function (d) { took(d); say("Event details saved."); eventView(); });
    });
    $("#newEvent").addEventListener("submit", function (ev) {
      ev.preventDefault();
      const v = values(ev.target); v.keepTeams = !!v.keepTeams;
      if (!confirm("Start " + v.name + "?" + (site.blank ? "" : "\n\n" + e.name + " will move to Past events."))) return;
      run(ev.submitter || $("#newEvent button"), function () { return api("POST", "api/event", v); }, function (d) { took(d); say("Started " + site.event.name + "."); document.querySelector('#adminTabs [data-tab="schedule"]').click(); });
    });
    $$("[data-back]").forEach(function (b) { b.addEventListener("click", function () {
      const p = site.past.filter(function (x) { return x.id === b.dataset.back; })[0];
      if (!confirm("Make " + p.name + " the current event again?" + (site.blank ? "" : "\n\n" + e.name + " will move to Past events."))) return;
      run(b, function () { return api("POST", "api/event/restore", { id: p.id }); }, function (d) { took(d); say(p.name + " is current again."); eventView(); });
    }); });
    $$("[data-del]").forEach(function (b) { b.addEventListener("click", function () {
      const p = site.past.filter(function (x) { return x.id === b.dataset.del; })[0];
      if (!confirm("Delete " + p.name + " for good? Its schedule, scores and rosters will be removed from the website.")) return;
      run(b, function () { return api("DELETE", "api/event?id=" + encodeURIComponent(p.id)); }, function (d) { took(d); say("Deleted."); eventView(); });
    }); });
  }

  /* =====================================================
     SCHEDULE
     ===================================================== */
  let draft = null, dirty = false, how = "add", editing = null, listDiv = "", preview = null, last = null;
  function loadDraft() {
    draft = { teams: site.event.teams.map(function (t) { return Object.assign({ name: Live.state.names[t.code] || t.code }, t); }), games: site.event.games.map(function (g) { return Object.assign({}, g); }) };
    dirty = false; editing = null; preview = null; last = null;
  }
  const teamBy = function (code) { return draft.teams.filter(function (t) { return t.code === code; })[0]; };
  const findTeam = function (div, name) { name = name.trim().toLowerCase(); return draft.teams.filter(function (t) { return t.div === div && (t.name.toLowerCase() === name || t.code.toLowerCase() === name); })[0]; };
  function addTeam(div, name, pool) {
    name = name.trim().replace(/\s+/g, " ").slice(0, 40);
    const old = findTeam(div, name);
    if (old) return old;
    let n = 1; while (teamBy(div + n) || site.event.teams.some(function (t) { return t.code === div + n; })) n++; // never reuse a code before saving
    const t = { code: div + n, div: div, name: name, pool: pool || "" };
    draft.teams.push(t); dirty = true;
    return t;
  }
  const nextNum = function () { return draft.games.reduce(function (m, g) { return Math.max(m, g.num); }, 0) + 1; };
  function refText(ref) {
    const t = teamBy(ref); if (t) return t.name;
    const p = String(ref).match(/^([WLS]):(\d+)$/);
    return !p ? "To be decided" : p[1] === "S" ? "Place " + p[2] + " in the standings" : (p[1] === "W" ? "Winner" : "Loser") + " of game " + p[2];
  }
  function sortGames(list) {
    return list.slice().sort(function (a, b) { return a.date.localeCompare(b.date) || (a.time || "99").localeCompare(b.time || "99") || a.court.localeCompare(b.court, undefined, { numeric: true }) || a.num - b.num; });
  }
  function conflicts() {
    const out = [], court = {}, busy = {};
    sortGames(draft.games).forEach(function (g) {
      const r = Live.state.results[g.id], wrong = r && Core.checkResult({ event: site.event }, r.sets, Core.bestOf({ event: site.event }, g));
      if (wrong) out.push("Game " + g.num + " has a saved score that does not fit " + bestText(Core.bestOf({ event: site.event }, g)).replace("Best", "best") + ". Check it in the Scores tab.");
      if (!g.time) return;
      const at = Core.dateLabel(g.date) + " at " + Core.clock(Core.minutesOf(g.time)), slot = g.date + g.time;
      if (g.court) {
        const k = slot + "|" + (g.location || site.event.location).toLowerCase() + "|" + Core.courtLabel(g.court).toLowerCase();
        if (court[k]) out.push("Games " + court[k] + " and " + g.num + " are both on " + Core.courtLabel(g.court) + ", " + at + "."); else court[k] = g.num;
      }
      [g.home, g.away, g.official].forEach(function (c) {
        if (!teamBy(c)) return;
        const k = slot + "|" + c;
        if (busy[k]) out.push(teamBy(c).name + " is needed in games " + busy[k] + " and " + g.num + ", " + at + "."); else busy[k] = g.num;
      });
    });
    return out;
  }

  function scheduleView() {
    if (site.event.builtin || !site.event.games) {
      view.innerHTML = '<div class="form-card"><h2>' + esc(site.event.name) + '</h2><p class="form-intro">This tournament\'s schedule is built into the website and stays as it is. To make your own schedule, start a new season or tournament. This one will move to Past events.</p><button class="btn" type="button" id="goEvent">Start a new event</button></div>';
      $("#goEvent").addEventListener("click", function () { document.querySelector('#adminTabs [data-tab="event"]').click(); });
      return;
    }
    if (!draft) loadDraft();
    const y = window.scrollY;
    view.innerHTML = '<div class="save-bar' + (dirty ? " dirty" : "") + '"><span><strong>' + esc(site.event.name) + "</strong>" + draft.teams.length + " teams, " + draft.games.length + ' games</span><span class="row-msg"></span><button class="btn small" type="button" id="saveSchedule"' + (dirty ? "" : " disabled") + ">" + (dirty ? "Save schedule" : "Saved") + "</button></div>" +
      teamsHtml() +
      '<h2 class="pool-title">Add games</h2><div class="tabs sub-tabs" role="group" aria-label="How to add games">' + [["add", "One at a time"], ["import", "Import a file"], ["auto", "Make automatically"]].map(function (x) {
        return '<button type="button" class="tab' + (how === x[0] ? " active" : "") + '" data-how="' + x[0] + '">' + x[1] + "</button>";
      }).join("") + '</div><div class="form-card admin-form" id="howBox">' + (how === "add" ? gameForm() : how === "import" ? importForm() : autoForm()) + "</div>" + gamesHtml();
    wireSchedule();
    window.scrollTo(0, y);
  }

  function teamsHtml() {
    const waiting = site.regTeams.filter(function (t) { const x = findTeam(t.div, t.name); return !x || !x.reg; });
    return '<h2 class="pool-title">Teams</h2><div class="team-cols">' + DIVS.map(function (d) {
      const list = draft.teams.filter(function (t) { return t.div === d[0]; });
      return '<div class="form-card admin-form"><h3>' + d[1] + "</h3>" + (list.length ? '<div class="team-edit"><span>Team name</span><span>Pool or group</span><span></span>' + list.map(function (t) {
        return '<input type="text" aria-label="Team name" maxlength="40" value="' + esc(t.name) + '" data-team="' + t.code + '" data-k="name"><input type="text" aria-label="Pool" maxlength="14" value="' + esc(t.pool) + '" placeholder="A" data-team="' + t.code + '" data-k="pool"><button type="button" class="x-btn" data-drop="' + t.code + '" aria-label="Remove ' + esc(t.name) + '">&times;</button>';
      }).join("") + "</div>" : '<p class="form-intro">No teams yet.</p>') +
        '<label class="paste">Add teams, one per line<textarea rows="3" data-paste="' + d[0] + '" placeholder="Team one&#10;Team two"></textarea></label><button class="btn btn-outline small" type="button" data-add-teams="' + d[0] + '">Add teams</button></div>';
    }).join("") + "</div>" + (waiting.length ? '<p class="save-row"><button class="btn btn-outline small" type="button" id="useReg">Add the ' + waiting.length + " teams from Team registrations</button></p>" : "");
  }

  // a team, or a place filled in later by a result
  function sideSelect(name, value, div) {
    const p = String(value || "").match(/^([WLS]):(\d+)$/);
    return '<span class="side-pick"><select name="' + name + '"><option value="">To be decided</option><optgroup label="Teams">' + options(draft.teams.filter(function (t) { return t.div === div; }).map(function (t) { return [t.code, t.name]; }), value) + '</optgroup><optgroup label="Playoffs: filled in from results">' +
      options([["W", "Winner of game number"], ["L", "Loser of game number"], ["S", "Place in the standings"]], p ? p[1] : "-") + '</optgroup></select><input type="number" name="' + name + 'N" min="1" max="9999" aria-label="Number" value="' + (p ? p[2] : "") + '"' + (p ? "" : " hidden") + "></span>";
  }
  function gameForm() {
    const old = editing && draft.games.filter(function (g) { return g.id === editing; })[0];
    const g = old || Object.assign({ num: nextNum(), div: "M", date: site.event.start, time: "", location: "", court: "", stage: "REG", group: "" }, last, { num: nextNum(), home: "", away: "", official: "" });
    const places = Array.from(new Set([site.event.location].concat(draft.games.map(function (x) { return x.location; })).filter(Boolean)));
    return "<h3>" + (old ? "Edit game " + g.num : "New game") + '</h3><form id="gameForm"><div class="form-grid">' +
      field("Division", '<select name="div">' + options(DIVS, g.div) + "</select>") +
      field("Date", '<input type="date" name="date" required value="' + esc(g.date) + '">') +
      field("Time", '<input type="time" name="time" value="' + esc(g.time) + '">') +
      field("Location", input("location", g.location, 'maxlength="80" list="places" placeholder="' + esc(site.event.location || "Gym name") + '"')) +
      field("Court number", input("court", g.court, 'maxlength="24" placeholder="1"')) +
      field("Game type", '<select name="stage">' + options(Object.keys(Core.STAGE_LABEL).map(function (k) { return [k, Core.STAGE_LABEL[k]]; }), g.stage) + "</select>") +
      field("Sets", '<select name="bestOf">' + options([["", "Same as the event (" + bestText(Core.bestOf({ event: site.event }, { stage: g.stage })).replace("Best", "best") + ")"]].concat(BEST), g.bestOf || "") + "</select>") +
      field("Home", sideSelect("home", g.home, g.div)) + field("Away", sideSelect("away", g.away, g.div)) +
      field("Pool or group", input("group", g.group, 'maxlength="30" placeholder="Pool A, Competitive..."')) +
      field("Officials", input("official", teamBy(g.official) ? teamBy(g.official).name : g.official, 'maxlength="40" list="officials" placeholder="Team or name"')) +
      field("Game number", '<input type="number" name="num" min="1" max="9999" required value="' + g.num + '">') +
      '</div><datalist id="places">' + places.map(function (p) { return '<option value="' + esc(p) + '">'; }).join("") + '</datalist><datalist id="officials">' + draft.teams.map(function (t) { return '<option value="' + esc(t.name) + '">'; }).join("") + "</datalist>" +
      '<p class="form-error" role="alert"></p><div class="save-row"><button class="btn" type="submit">' + (old ? "Update game" : "Add game") + "</button>" + (old ? '<button class="btn btn-outline" type="button" id="stopEdit">Cancel</button>' : "") + "</div></form>";
  }
  function readGame(form) {
    const v = values(form);
    const side = function (n) { return /^[WLS]$/.test(v[n]) ? v[n] + ":" + (parseInt(v[n + "N"], 10) || 0) : v[n]; };
    const off = findTeam(v.div, v.official || "");
    return { num: parseInt(v.num, 10), div: v.div, date: v.date, time: v.time, location: v.location.trim(), court: v.court.trim(), stage: v.stage, bestOf: Number(v.bestOf) || undefined, group: v.group.trim(), home: side("home"), away: side("away"), official: off ? off.code : (v.official || "").trim() };
  }
  function checkGame(g, id) {
    if (!g.date) return "Please choose a date.";
    if (draft.games.some(function (x) { return x.num === g.num && x.id !== id; })) return "Game number " + g.num + " is already used.";
    if (g.home && g.home === g.away) return "Home and away are the same.";
    for (const ref of [g.home, g.away]) {
      const p = String(ref).match(/^([WLS]):(\d+)$/);
      if (!p) continue;
      if (g.stage === "REG") return "Regular games need two actual teams. Choose Playoffs or Final as the game type.";
      if (p[2] === "0") return "Please enter the number next to the team.";
      if (p[1] !== "S" && (Number(p[2]) === g.num || !draft.games.some(function (x) { return x.num === Number(p[2]) && x.div === g.div; }))) return "There is no game " + p[2] + " in this division yet. Add that game first.";
    }
    return "";
  }

  // ---------- import ----------
  const COLUMNS = [["date", "Date", /^(date|day|game date)$/], ["time", "Time", /^(time|start|start time|game time)$/], ["location", "Location", /^(location|venue|gym|facility|place)$/], ["court", "Court", /^(court|court number|court #|court no\.?)$/],
    ["div", "Division", /^(division|div|gender)$/], ["stage", "Type", /^(type|stage|game type|round)$/], ["group", "Pool", /^(pool|group|bracket|pool or group)$/], ["home", "Home", /^(home|home team|team 1|team a)$/], ["away", "Away", /^(away|away team|visitor|team 2|team b)$/], ["best", "Best of", /^(best of|bestof|sets|match length|format)$/], ["official", "Officials", /^(officials?|ref|refs|referee|refereeing|officiating|work team)$/]];
  function importForm() {
    let html = '<h3>Import from Excel, Google Sheets or CSV</h3><p class="form-intro">The first row needs these headings: ' + COLUMNS.map(function (c) { return c[1]; }).join(", ") + '. Only Date, Home and Away are required. New teams are added for you.</p><div class="save-row"><button class="btn btn-outline small" type="button" id="template">Download a sample file</button></div>' +
      field("Choose a file (.xlsx or .csv)", '<input type="file" id="importFile" accept=".xlsx,.csv,.tsv,.txt">') + field("Or copy the rows from your spreadsheet and paste them here", '<textarea id="importText" rows="5"></textarea>') +
      '<div class="save-row"><button class="btn" type="button" id="checkImport">Check pasted rows</button><span class="row-msg"></span></div>';
    if (preview) {
      const good = preview.filter(function (r) { return !r.error; }), bad = preview.filter(function (r) { return r.error; });
      html += '<h3 class="gap">' + good.length + " games ready" + (bad.length ? ", " + bad.length + " rows need fixing" : "") + "</h3>" +
        (bad.length ? '<ul class="problems">' + bad.slice(0, 15).map(function (r) { return "<li>Row " + r.row + ": " + esc(r.error) + "</li>"; }).join("") + (bad.length > 15 ? "<li>And " + (bad.length - 15) + " more.</li>" : "") + "</ul>" : "") +
        (good.length ? '<div class="table-scroll"><table><thead><tr><th>Date</th><th>Time</th><th>Location</th><th>Court</th><th>Division</th><th>Home</th><th>Away</th><th>Sets</th></tr></thead><tbody>' + good.slice(0, 8).map(function (r) {
          const g = r.game; return "<tr><td>" + Core.dateLabel(g.date) + "</td><td>" + Core.clock(Core.minutesOf(g.time)) + "</td><td>" + esc(g.location || site.event.location) + "</td><td>" + esc(Core.courtLabel(g.court)) + "</td><td>" + Core.DIV_LABEL[g.div] + "</td><td>" + esc(g.homeName) + "</td><td>" + esc(g.awayName) + "</td><td>" + bestText(Core.bestOf({ event: site.event }, g)) + "</td></tr>";
        }).join("") + "</tbody></table></div>" + (good.length > 8 ? '<p class="rule-note">Showing the first 8.</p>' : "") +
          '<div class="save-row"><button class="btn" type="button" id="useImport">Add these ' + good.length + " games</button>" + (draft.games.length ? '<button class="btn btn-outline" type="button" id="replaceImport">Replace the ' + draft.games.length + " games already here</button>" : "") + "</div>" : "");
    }
    return html;
  }
  function parseRows(t) { // comma or tab separated, with quotes
    const sep = (t.split("\n")[0].match(/\t/g) || []).length ? "\t" : ",", rows = [[""]];
    let q = false;
    for (let i = 0; i < t.length; i++) {
      const c = t[i], row = rows[rows.length - 1];
      if (q) { if (c === '"' && t[i + 1] === '"') { row[row.length - 1] += '"'; i++; } else if (c === '"') q = false; else row[row.length - 1] += c; }
      else if (c === '"' && !row[row.length - 1]) q = true;
      else if (c === sep) row.push("");
      else if (c === "\n") rows.push([""]);
      else if (c !== "\r") row[row.length - 1] += c;
    }
    return rows;
  }
  function toDate(v) {
    v = String(v).trim();
    const iso = function (y, m, d) { const x = new Date(Date.UTC(y, m - 1, d)); return x.getUTCMonth() === m - 1 && x.getUTCDate() === Number(d) ? x.toISOString().slice(0, 10) : ""; };
    if (/^\d{5}(\.\d+)?$/.test(v)) return new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(v)) * 86400000).toISOString().slice(0, 10); // Excel day number
    let p = v.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/); if (p) return iso(p[1], +p[2], +p[3]);
    p = v.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2,4})$/);
    if (p) { const y = p[3].length === 2 ? "20" + p[3] : p[3]; return +p[1] > 12 ? iso(y, +p[2], +p[1]) : iso(y, +p[1], +p[2]); }
    const months = "janfebmaraprmayjunjulaugsepoctnovdec", s = v.toLowerCase().replace(/^(sun|mon|tue|wed|thu|fri|sat)[a-z]*\.?,?\s+/, "");
    p = s.match(/^([a-z]{3})[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?(?:\s+(\d{4}))?$/) || (function () { const r = s.match(/^(\d{1,2})[\s-]+([a-z]{3})[a-z]*\.?,?(?:[\s-]+(\d{4}))?$/); return r && [r[0], r[2], r[1], r[3]]; })();
    if (!p || months.indexOf(p[1]) % 3) return "";
    const m = months.indexOf(p[1]) / 3 + 1, base = site.event.start.split("-");
    return iso(p[3] || (m < +base[1] ? +base[0] + 1 : base[0]), m, +p[2]); // no year: the one that fits the season
  }
  function toTime(v) {
    v = String(v).trim();
    if (!v || /^tb[ad]$/i.test(v)) return "";
    if (/^(0?\.\d+|0|\d{5}\.\d+)$/.test(v)) { const m = Math.round((Number(v) % 1) * 1440); return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0"); } // Excel time
    const p = v.match(/^(\d{1,2})(?::(\d{2}))?(?::\d{2})?\s*([ap])?\.?\s*(?:m\.?)?$/i);
    if (!p) return null;
    let h = +p[1]; const m = +(p[2] || 0);
    if (h > 23 || m > 59 || (p[3] && (h > 12 || !h))) return null;
    if (p[3]) h = h % 12 + (p[3].toLowerCase() === "p" ? 12 : 0);
    else if (!p[2]) return null;
    return String(h).padStart(2, "0") + ":" + String(m).padStart(2, "0");
  }
  function readImport(rows) {
    rows = rows.map(function (r, i) { return { n: i + 1, c: r.map(function (x) { return String(x == null ? "" : x).trim(); }) }; }).filter(function (r) { return r.c.some(Boolean); });
    if (!rows.length) throw new Error("There are no rows to read.");
    const head = rows[0].c.map(function (h) { h = h.toLowerCase().replace(/^\ufeff/, ""); const c = COLUMNS.filter(function (x) { return x[2].test(h); })[0]; return c && c[0]; });
    const missing = ["date", "home", "away"].filter(function (k) { return head.indexOf(k) < 0; });
    if (missing.length) throw new Error("The first row needs these headings: " + missing.map(function (k) { return COLUMNS.filter(function (c) { return c[0] === k; })[0][1]; }).join(", ") + ".");
    return rows.slice(1).map(function (r) {
      const v = {}; head.forEach(function (k, i) { if (k) v[k] = r.c[i] || ""; });
      const g = { date: toDate(v.date), time: toTime(v.time || ""), location: (v.location || "").slice(0, 80), court: (v.court || "").replace(/^court\s*#?\s*/i, "").replace(/\.0$/, "").slice(0, 24), group: (v.group || "").slice(0, 30), official: (v.official || "").slice(0, 40), homeName: v.home, awayName: v.away };
      const sets = (v.best || "").match(/[135]/); g.bestOf = sets ? Number(sets[0]) : undefined;
      const d = (v.div || "").toLowerCase();
      g.div = /^(w|f|girl|ladies)/.test(d) ? "W" : /^(m|b)/.test(d) ? "M" : "";
      g.stage = /^final/i.test(v.stage || "") ? "FINAL" : /play|semi|quarter|bracket|elim/i.test(v.stage || "") ? "PO" : "REG";
      if (!g.div) ["M", "W"].forEach(function (x) { if (!g.div && findTeam(x, v.home) && findTeam(x, v.away)) g.div = x; });
      const error = v.best && (!sets || /\d\d|[2467890]/.test(v.best.replace(/\.0$/, ""))) ? "Best of should be 1, 3 or 5." : !g.date ? "the date \"" + v.date + "\" was not understood. Use a date like 2027-01-17." : g.time === null ? "the time \"" + v.time + "\" was not understood. Use a time like 7:30 PM." :
        !g.div ? "the Division should say Men or Women." : !v.home || !v.away ? "a team is missing." : v.home.length > 40 || v.away.length > 40 ? "team names can be 40 characters at most." : v.home.toLowerCase() === v.away.toLowerCase() ? "both teams are the same." : "";
      return { row: r.n, game: g, error: error };
    });
  }
  // "Winner of game 5", "Loser 5", "1st place" or a team name; game numbers in a file count its rows
  function importSide(name, g, map) {
    if (/^tb[ad]$|^to be decided$/i.test(name)) return "";
    if (g.stage !== "REG") {
      let p = name.match(/^(winner|loser|w|l)\s*(?:of)?\s*(?:game|match|gm|#)?\s*#?\s*(\d+)$/i); if (p) return p[1][0].toUpperCase() + ":" + (map[p[2]] || p[2]);
      p = name.match(/^(?:seed|place|rank)\s*#?(\d+)$/i) || name.match(/^(\d+)(?:st|nd|rd|th)(?:\s+(?:place|seed))?$/i); if (p) return "S:" + Number(p[1]);
    }
    return addTeam(g.div, name, "").code;
  }
  function useImport(replace) {
    const good = preview.filter(function (r) { return !r.error; });
    if (replace) draft.games = [];
    let num = nextNum(); const map = {};
    good.forEach(function (r, i) { map[i + 1] = num + i; });
    const added = good.map(function (r) {
      const g = r.game, home = importSide(g.homeName, g, map), away = importSide(g.awayName, g, map);
      if (g.stage === "REG" && /^(pool\s*)?[a-h]$/i.test(g.group)) [home, away].forEach(function (c) { const t = teamBy(c); if (t && !t.pool) t.pool = g.group.replace(/^pool\s*/i, "").toUpperCase(); });
      const off = g.official && findTeam(g.div, g.official);
      return { id: uid(), num: num++, div: g.div, date: g.date, time: g.time, location: g.location, court: g.court, stage: g.stage, bestOf: g.bestOf, group: g.group, home: home, away: away, official: off ? off.code : g.official };
    });
    draft.games = draft.games.concat(added); preview = null; dirty = true;
    say(added.length + " games added. Press Save schedule to publish.");
    scheduleView();
  }
  // Reads the first sheet of an .xlsx file (a zip of XML) without any extra library
  async function readXlsx(file) {
    const buf = new Uint8Array(await file.arrayBuffer()), dv = new DataView(buf.buffer), dec = new TextDecoder();
    let end = buf.length - 22; while (end >= 0 && dv.getUint32(end, true) !== 0x06054b50) end--;
    if (end < 0) throw new Error("This is not an .xlsx file. In Excel, choose Save as, then .xlsx or CSV.");
    const files = {}; let at = dv.getUint32(end + 16, true);
    for (let i = dv.getUint16(end + 10, true); i > 0; i--) {
      const n = dv.getUint16(at + 28, true);
      files[dec.decode(buf.subarray(at + 46, at + 46 + n))] = { method: dv.getUint16(at + 10, true), size: dv.getUint32(at + 20, true), at: dv.getUint32(at + 42, true) };
      at += 46 + n + dv.getUint16(at + 30, true) + dv.getUint16(at + 32, true);
    }
    const xml = async function (name) {
      const f = files[name]; if (!f) return null;
      const from = f.at + 30 + dv.getUint16(f.at + 26, true) + dv.getUint16(f.at + 28, true), raw = buf.subarray(from, from + f.size);
      const text = f.method ? await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text() : dec.decode(raw);
      return new DOMParser().parseFromString(text, "application/xml");
    };
    const all = function (n, tag) { return Array.from(n.getElementsByTagNameNS("*", tag)); }, words = function (n) { return all(n, "t").map(function (t) { return t.textContent; }).join(""); };
    const shared = await xml("xl/sharedStrings.xml"), strings = shared ? all(shared, "si").map(words) : [];
    const first = Object.keys(files).filter(function (n) { return /^xl\/worksheets\/sheet\d+\.xml$/.test(n); }).sort(function (a, b) { return a.localeCompare(b, undefined, { numeric: true }); })[0];
    if (!first) throw new Error("No sheet was found in this file.");
    return all(await xml(first), "row").map(function (r) {
      const out = [];
      all(r, "c").forEach(function (c) {
        let col = 0; (c.getAttribute("r") || "").replace(/\d/g, "").split("").forEach(function (l) { col = col * 26 + l.charCodeAt(0) - 64; });
        const v = all(c, "v")[0], t = c.getAttribute("t");
        out[(col || out.length + 1) - 1] = t === "s" ? strings[+v.textContent] : t === "inlineStr" ? words(c) : v ? v.textContent : "";
      });
      return Array.from(out, function (x) { return x || ""; });
    });
  }

  // ---------- round robin ----------
  let auto = null;
  function autoForm() {
    const a = auto || { divs: "both", start: site.event.start, time: "18:00", until: "22:00", length: 60, courts: "1, 2", location: "", rounds: 1, perDay: 1, every: "7", within: "all" };
    return '<h3>Every team plays every other team</h3><p class="form-intro">Games are spread over your courts and dates so no team is in two places at once. You can edit any game afterward.</p><form id="autoForm"><div class="form-grid">' +
      field("Division", '<select name="divs">' + options([["both", "Men's and women's"], ["M", "Men's only"], ["W", "Women's only"]], a.divs) + "</select>") +
      field("Teams play", '<select name="within">' + options([["all", "Everyone in their division"], ["pool", "Only teams in their pool"]], a.within) + "</select>") +
      field("Times each pair meets", '<select name="rounds">' + options([[1, "Once"], [2, "Twice"], [3, "Three times"]], a.rounds) + "</select>") +
      field("First game day", '<input type="date" name="start" required value="' + esc(a.start) + '">') +
      field("Game days", '<select name="every">' + options([["7", "Same day every week"], ["14", "Every two weeks"], ["1", "Every day in a row"]], a.every) + "</select>") +
      field("Games per team each day", '<input type="number" name="perDay" min="1" max="10" required value="' + a.perDay + '">') +
      field("First game starts", '<input type="time" name="time" required value="' + a.time + '">') +
      field("Gym closes", '<input type="time" name="until" required value="' + a.until + '">') +
      field("Minutes per game", '<input type="number" name="length" min="10" max="240" required value="' + a.length + '">') +
      field("Sets", '<select name="bestOf">' + options([["", "Same as the event (" + bestText(Core.bestOf({ event: site.event }, { stage: "REG" })).replace("Best", "best") + ")"]].concat(BEST), a.bestOf || "") + "</select>") +
      field("Court numbers", input("courts", a.courts, 'required placeholder="1, 2, 3"'), "Separate them with commas.") +
      field("Location", input("location", a.location, 'maxlength="80" placeholder="' + esc(site.event.location || "Gym name") + '"')) +
      '</div><p class="form-error" role="alert"></p><div class="save-row"><button class="btn" type="submit">Make the games</button></div></form>';
  }
  function makeGames(a) {
    const courts = a.courts.split(",").map(function (c) { return c.trim().replace(/^court\s*/i, ""); }).filter(Boolean);
    const from = Core.minutesOf(a.time), until = Core.minutesOf(a.until) || 1440, len = +a.length, per = +a.perDay;
    if (!courts.length) throw new Error("Please enter at least one court.");
    if (from + len > until) throw new Error("The gym closes before the first game can finish.");
    const lists = [];
    (a.divs === "both" ? ["M", "W"] : [a.divs]).forEach(function (d) {
      const teams = draft.teams.filter(function (t) { return t.div === d; }), pools = {};
      teams.forEach(function (t) { const k = a.within === "pool" ? t.pool : ""; (pools[k] = pools[k] || []).push(t.code); });
      const out = [];
      Object.keys(pools).forEach(function (k) {
        const t = pools[k].slice(); if (t.length < 2) return;
        if (t.length % 2) t.push(null);
        const n = t.length, rounds = [];
        for (let i = 0; i < n - 1; i++) { // circle method
          const round = [];
          for (let j = 0; j < n / 2; j++) { const x = t[j], y = t[n - 1 - j]; if (x && y) round.push((i + j) % 2 ? [y, x] : [x, y]); }
          rounds.push(round); t.splice(1, 0, t.pop());
        }
        for (let r = 0; r < +a.rounds; r++) rounds.forEach(function (round, i) { round.forEach(function (p) { out.push({ order: r * n + i, div: d, group: k, home: r % 2 ? p[1] : p[0], away: r % 2 ? p[0] : p[1] }); }); });
      });
      lists.push(out);
    });
    let todo = [].concat.apply([], lists).sort(function (x, y) { return x.order - y.order; });
    if (!todo.length) throw new Error("Please add at least two teams" + (a.within === "pool" ? " in the same pool" : "") + " first.");
    if (todo.length + draft.games.length > 800) throw new Error("That makes " + todo.length + " games. The limit is 800.");
    const place = a.location.trim(), key = function (d, m, c) { return d + "|" + m + "|" + (place || site.event.location).toLowerCase() + "|" + Core.courtLabel(c).toLowerCase(); };
    const taken = {}, made = []; let num = nextNum();
    const spans = draft.games.map(function (g) { return { d: g.date, m: Core.minutesOf(g.time), g: g }; });
    for (let day = 0; todo.length && day < 400; day++) {
      const date = new Date(Date.parse(a.start + "T00:00:00Z") + day * +a.every * 86400000).toISOString().slice(0, 10), count = {};
      const here = spans.filter(function (s) { return s.d === date && s.m !== null; });
      here.forEach(function (s) { [s.g.home, s.g.away].forEach(function (c) { count[c] = (count[c] || 0) + 1; }); });
      for (let m = from; m + len <= until; m += len) {
        const clash = here.filter(function (s) { return Math.abs(s.m - m) < len; }), busy = {};
        clash.forEach(function (s) { busy[s.g.home] = busy[s.g.away] = true; taken[key(date, m, s.g.court)] = (s.g.location || site.event.location).toLowerCase() === (place || site.event.location).toLowerCase(); });
        courts.forEach(function (c) {
          if (taken[key(date, m, c)]) return;
          const free = function (t) { return !busy[t] && (count[t] || 0) < per; };
          // the earliest round first; among those, teams that have waited longest today
          const i = todo.findIndex(function (g) { return free(g.home) && free(g.away); });
          if (i < 0) return;
          const g = todo.splice(i, 1)[0];
          [g.home, g.away].forEach(function (t) { busy[t] = true; count[t] = (count[t] || 0) + 1; });
          made.push({ id: uid(), num: num++, div: g.div, date: date, time: String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0"), location: place, court: c, stage: "REG", bestOf: Number(a.bestOf) || undefined, group: g.group ? (g.group.length < 3 ? "Pool " : "") + g.group : "", home: g.home, away: g.away, official: "" });
        });
      }
    }
    if (todo.length) throw new Error("Not all games fit. Add courts or hours.");
    return made;
  }

  function gamesHtml() {
    const list = sortGames(draft.games).filter(function (g) { return !listDiv || g.div === listDiv; }), warn = conflicts();
    return '<div class="block-head list-head"><h2>Games</h2><select id="listDiv" class="search-select" aria-label="Show division">' + options([["", "Both divisions"]].concat(DIVS), listDiv) + "</select></div>" +
      (warn.length ? '<div class="notice"><strong>Please check</strong><ul class="problems">' + warn.slice(0, 10).map(function (w) { return "<li>" + esc(w) + "</li>"; }).join("") + (warn.length > 10 ? "<li>And " + (warn.length - 10) + " more.</li>" : "") + "</ul></div>" : "") +
      (list.length ? '<div class="sheet table-scroll"><table class="games-table"><thead><tr><th>No.</th><th>Date</th><th>Time</th><th>Location</th><th>Court</th><th>Game</th><th>Type</th><th></th></tr></thead><tbody>' + list.map(function (g) {
        return '<tr' + (editing === g.id ? ' class="saved"' : "") + "><td>" + g.num + "</td><td>" + Core.dateLabel(g.date) + "</td><td>" + Core.clock(Core.minutesOf(g.time)) + "</td><td>" + esc(g.location || site.event.location) + "</td><td>" + esc(Core.courtLabel(g.court) || "–") + '</td><td class="who"><strong>' + esc(refText(g.home)) + "</strong> vs <strong>" + esc(refText(g.away)) + "</strong><small>" + Core.DIV_LABEL[g.div] + (g.group ? ", " + esc(g.group) : "") + (g.official ? ". Officials: " + esc(teamBy(g.official) ? teamBy(g.official).name : g.official) : "") + "</small></td><td>" + (g.stage === "REG" ? "Regular" : Core.STAGE_LABEL[g.stage]) + "<small>" + bestText(Core.bestOf({ event: site.event }, g)) + "</small>" +
          '</td><td><div class="row-actions"><button class="btn btn-outline small" type="button" data-edit="' + g.id + '">Edit</button><button class="btn btn-outline small" type="button" data-del="' + g.id + '">Delete</button></div></td></tr>';
      }).join("") + "</tbody></table></div>" : '<div class="empty">No games yet. Add them above.</div>');
  }

  function wireSchedule() {
    $("#saveSchedule").addEventListener("click", function (e) {
      const keep = {}; draft.games.forEach(function (g) { keep[g.id] = g; });
      const lost = Object.keys(Live.state.results).filter(function (id) { return !keep[id]; }).length;
      if (lost && !confirm(lost + " deleted games already have scores. Save anyway and remove those scores?")) return;
      run(e.target, function () { return api("PUT", "api/schedule", { teams: draft.teams, games: draft.games }); }, function (d) { took(d); loadDraft(); say("Schedule saved. It is live now."); scheduleView(); });
    });
    const touch = function () { if (dirty) return; dirty = true; $(".save-bar").classList.add("dirty"); $("#saveSchedule").disabled = false; $("#saveSchedule").textContent = "Save schedule"; };
    $$("[data-team]").forEach(function (i) { i.addEventListener("input", function () { teamBy(i.dataset.team)[i.dataset.k] = i.value; touch(); }); });
    $$("[data-drop]").forEach(function (b) { b.addEventListener("click", function () {
      const c = b.dataset.drop, used = draft.games.filter(function (g) { return g.home === c || g.away === c; }).length;
      if (!confirm("Remove " + teamBy(c).name + "?" + (used ? "\n\nTheir " + used + " games will also be deleted." : ""))) return;
      draft.games = draft.games.filter(function (g) { return g.home !== c && g.away !== c; });
      draft.games.forEach(function (g) { if (g.official === c) g.official = ""; });
      draft.teams = draft.teams.filter(function (t) { return t.code !== c; }); dirty = true; scheduleView();
    }); });
    $$("[data-add-teams]").forEach(function (b) { b.addEventListener("click", function () {
      const d = b.dataset.addTeams; $('[data-paste="' + d + '"]').value.split(/\n/).map(function (x) { return x.trim(); }).filter(Boolean).forEach(function (n) { addTeam(d, n); }); scheduleView();
    }); });
    if ($("#useReg")) $("#useReg").addEventListener("click", function () { site.regTeams.forEach(function (t) { const x = addTeam(t.div, t.name); if (!x.reg) { x.reg = t.reg; dirty = true; } }); scheduleView(); });
    $$("[data-how]").forEach(function (b) { b.addEventListener("click", function () { how = b.dataset.how; editing = null; scheduleView(); }); });
    $("#listDiv").addEventListener("change", function (e) { listDiv = e.target.value; scheduleView(); });
    $$("[data-edit]").forEach(function (b) { b.addEventListener("click", function () { editing = b.dataset.edit; how = "add"; scheduleView(); $("#howBox").scrollIntoView({ block: "center" }); }); });
    $$("[data-del]").forEach(function (b) { b.addEventListener("click", function () { draft.games = draft.games.filter(function (g) { return g.id !== b.dataset.del; }); if (editing === b.dataset.del) editing = null; dirty = true; scheduleView(); }); });

    const gf = $("#gameForm");
    if (gf) {
      gf.addEventListener("change", function (e) {
        if (e.target.name === "div") { ["home", "away"].forEach(function (n) { gf[n].closest(".side-pick").outerHTML = sideSelect(n, "", gf.div.value); }); }
        if (e.target.name === "stage") gf.bestOf.options[0].textContent = "Same as the event (" + bestText(Core.bestOf({ event: site.event }, { stage: gf.stage.value })).replace("Best", "best") + ")";
        if (e.target.name === "home" || e.target.name === "away") { const n = gf[e.target.name + "N"]; n.hidden = !/^[WLS]$/.test(e.target.value); if (!n.hidden) n.focus(); }
      });
      gf.addEventListener("submit", function (e) {
        e.preventDefault();
        const g = readGame(gf), err = checkGame(g, editing);
        if (err) { gf.querySelector(".form-error").textContent = err; return; }
        if (editing) { draft.games = draft.games.map(function (x) { return x.id === editing ? Object.assign({ id: x.id }, g) : x; }); editing = null; }
        else { draft.games.push(Object.assign({ id: uid() }, g)); last = g; }
        dirty = true; say("Game " + g.num + " added to the list. Press Save schedule to publish."); scheduleView();
      });
      if ($("#stopEdit")) $("#stopEdit").addEventListener("click", function () { editing = null; scheduleView(); });
    }
    if ($("#autoForm")) $("#autoForm").addEventListener("submit", function (e) {
      e.preventDefault(); auto = values(e.target);
      try { const made = makeGames(auto); draft.games = draft.games.concat(made); dirty = true; say(made.length + " games made. Check them, then press Save schedule."); scheduleView(); }
      catch (err) { e.target.querySelector(".form-error").textContent = err.message; }
    });
    if (how === "import") {
      const fail = function (err) { preview = null; scheduleView(); const m = $("#howBox .row-msg"); m.className = "row-msg err"; m.textContent = err.message; };
      const check = function (rows) { preview = readImport(rows); scheduleView(); };
      $("#template").addEventListener("click", function () {
        const d = site.event.start, p = site.event.location || "Dakota Fieldhouse";
        download("PSL-schedule-sample.csv", "text/csv", "\ufeffDate,Time,Location,Court,Division,Type,Pool,Home,Away,Best of,Officials\r\n" + [[d, "7:00 PM", p, 1, "Men", "Regular", "A", "Team One", "Team Two", 3, "Team Three"], [d, "7:00 PM", p, 2, "Women", "Regular", "A", "Team Four", "Team Five", 3, ""], [d, "8:00 PM", p, 1, "Men", "Final", "", "1st place", "2nd place", 5, ""]].map(function (r) { return r.map(function (c) { return '"' + String(c).replace(/"/g, '""') + '"'; }).join(","); }).join("\r\n"));
      });
      $("#importFile").addEventListener("change", function (e) {
        const f = e.target.files[0]; if (!f) return;
        (/\.xlsx$/i.test(f.name) ? readXlsx(f) : /\.xls$/i.test(f.name) ? Promise.reject(new Error("Please save this file as .xlsx or CSV first.")) : f.text().then(parseRows)).then(check).catch(fail);
      });
      $("#checkImport").addEventListener("click", function () { try { check(parseRows($("#importText").value)); } catch (err) { fail(err); } });
      if ($("#useImport")) $("#useImport").addEventListener("click", function () { useImport(false); });
      if ($("#replaceImport")) $("#replaceImport").addEventListener("click", function () { if (confirm("Replace all " + draft.games.length + " games?")) useImport(true); });
    }
  }
  function download(name, type, data) {
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([data], { type: type })); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }

  /* =====================================================
     CAPTAINS: deadline, who has submitted, private links
     ===================================================== */
  const linkOf = function (key) { return location.origin + "/captain#" + key; };
  function when(ms) { return new Date(ms).toLocaleString("en-CA", { timeZone: "Etc/GMT+5", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }); }
  function lastDay(c) { return Core.dateLabel(c.day, true) + " at " + Core.clock(Core.minutesOf(c.time)); }
  function copy(t) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(t);
    const a = document.createElement("textarea"); a.value = t; document.body.appendChild(a); a.select(); const ok = document.execCommand("copy"); a.remove();
    return ok ? Promise.resolve() : Promise.reject(new Error("Copying did not work."));
  }
  function captainsView() {
    const c = site.captain, list = c.teams, done = list.filter(function (t) { return t.done; }), left = list.filter(function (t) { return !t.done; });
    const mails = Array.from(new Set(left.filter(function (t) { return t.reg; }).map(function (t) { return t.reg.email; })));
    const body = "Hi captain,\n\nPlease finalize your roster for " + site.event.name + (c.day ? " by " + lastDay(c) + " (Winnipeg time)" : "") + ".\n\n1. Open " + location.origin + "/captain\n2. Sign in with the email and registration number (PSL27-...) from your team registration.\n3. Check your players, jersey numbers and positions, then press Submit roster.\n\n4. Send your players the waiver link shown on that page. Each player signs for themselves.\n\nYou can keep making changes until the deadline. After that, rosters are locked.\n\nPremier Sports League";
    view.innerHTML = '<form class="form-card admin-form" id="capForm"><h2>Roster deadline</h2><p class="form-intro">Captains can change their own roster until this moment. Then it locks by itself. ' + (c.open ? "<strong>Rosters are open now.</strong>" : c.day ? "<strong>Rosters are locked now.</strong>" : "<strong>Choose a date to open rosters.</strong>") + '</p><div class="form-grid">' +
      field("Last day to edit", '<input type="date" name="day" value="' + esc(c.day) + '">') + field("Closing time (Winnipeg)", '<input type="time" name="time" required value="' + esc(c.time) + '">') +
      field("Fewest players", '<input type="number" name="min" min="1" max="40" required value="' + c.min + '">') + field("Most players", '<input type="number" name="max" min="1" max="40" required value="' + c.max + '">') + "</div>" +
      field("Note to captains (optional)", '<textarea name="note" rows="2" maxlength="600">' + esc(c.note) + "</textarea>", "Shown at the top of their roster page, for example your league's roster rules.") +
      '<div class="save-row"><button class="btn" type="submit">Save</button></div></form>' +
      '<div class="block-head list-head"><h2>' + done.length + " of " + list.length + ' rosters submitted</h2><div class="row-actions">' +
      (mails.length ? '<a class="btn btn-outline small" href="mailto:?bcc=' + encodeURIComponent(mails.join(",")) + "&subject=" + encodeURIComponent("Finalize your roster: " + site.event.name) + "&body=" + encodeURIComponent(body) + '">Email captains who have not submitted</a>' : "") +
      '<button class="btn btn-outline small" type="button" id="capCsv"' + (list.length ? "" : " disabled") + ">Download rosters (CSV)</button></div></div>" +
      (site.regTeams.length && !site.event.builtin ? '<div class="notice">' + site.regTeams.length + (site.regTeams.length === 1 ? " registered team is" : " registered teams are") + ' not in this event yet. Add them in <button type="button" class="text-btn" id="goRegs">Team registrations</button>.</div>' : "") +
      (list.length ? '<div class="sheet table-scroll"><table class="games-table cap-table"><thead><tr><th>Team</th><th>Captain</th><th>Players</th><th>Roster</th><th></th></tr></thead><tbody>' + list.map(function (t) {
        const over = t.count > c.max || t.count < c.min;
        return '<tr data-code="' + t.code + '"><td class="who"><strong>' + esc(t.name) + "</strong><small>" + Core.DIV_LABEL[t.div] + "</small>" + (t.logo ? '<img class="cap-thumb" src="' + esc(t.logo) + '" alt="Logo">' : "") + '<label class="text-btn">' + (t.logo ? "Change logo" : "Add logo") + '<input type="file" accept="image/*" class="cap-file" data-logo></label>' + (t.logo ? ' <button type="button" class="text-btn" data-nologo>Remove</button>' : "") + '</td><td class="who">' + (t.reg ? esc(t.reg.captain) + '<small><a class="yellow" href="mailto:' + esc(t.reg.email) + '">' + esc(t.reg.email) + "</a><br>" + esc(t.reg.phone) + "<br>" + esc(t.reg.ref) + (t.reg.status === "Withdrawn" ? ", withdrawn" : "") + "</small>" : '<small>No registration. Send them the private link.</small>') + "</td><td>" + t.count + (over && t.count ? '<small class="warn">' + (t.count > c.max ? "Too many" : "Too few") + "</small>" : "") + "</td><td>" +
          (t.done ? '<span class="badge done">Submitted</span><small>' + when(t.done) + (t.draft ? "<br>Has newer changes, not submitted" : "") + "</small>" : t.draft ? '<span class="badge">Started</span><small>' + when(t.saved) + "</small>" : '<span class="badge">Not started</span>') +
          '</td><td><div class="row-actions"><button class="btn small" type="button" data-copy>Copy private link</button>' + (!t.done || t.draft ? '<button class="btn btn-outline small" type="button" data-accept' + (t.count ? "" : " disabled") + ">Accept as is</button>" : "") + (t.key ? '<button class="btn btn-outline small" type="button" data-fresh>New link</button>' : "") + "</div></td></tr>";
      }).join("") + '</tbody></table></div><p class="rule-note">Captains sign in at ' + esc(location.host) + "/captain with their email and registration number. The private link opens their roster without signing in, so send it only to that captain. New link stops the old one. Accept as is publishes the list the team has now. You can still change any roster in the Rosters tab after the deadline.</p>" : '<div class="empty">Add teams first, in Team registrations or Schedule.</div>');
    $("#capForm").addEventListener("submit", function (e) { e.preventDefault(); run($("#capForm button"), function () { return api("PUT", "api/captain-settings", values(e.target)); }, function (d) { took(d); say(site.captain.open ? "Saved. Rosters are open." : site.captain.day ? "Saved. That date has passed, so rosters are locked." : "Saved. Rosters are closed."); captainsView(); }); });
    if ($("#goRegs")) $("#goRegs").addEventListener("click", function () { document.querySelector('#adminTabs [data-tab="teamregs"]').click(); });
    $("#capCsv").addEventListener("click", function () {
      const cell = function (v) { v = String(v == null ? "" : v); if (/^[=+\-@]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };
      const rows = [["Team", "Division", "Roster", "Number", "Player", "Position", "Captain"]];
      list.forEach(function (t) { t.players.forEach(function (p) { rows.push([t.name, Core.DIV_LABEL[t.div], t.done && !t.draft ? "Submitted" : "Not submitted", p.number, p.name, p.position, p.captain ? "Yes" : ""]); }); });
      download("PSL-rosters-" + today() + ".csv", "text/csv", "\ufeff" + rows.map(function (r) { return r.map(cell).join(","); }).join("\r\n"));
    });
    const team = function (b) { return list.filter(function (t) { return t.code === b.closest("tr").dataset.code; })[0]; };
    const saveLogo = function (t, url) { return api("PUT", "api/team-logo", { code: t.code, logo: url }).then(function (d) { took(d); say(url ? "Logo saved for " + t.name + "." : "Logo removed."); captainsView(); }); };
    $$("[data-logo]").forEach(function (i) { i.addEventListener("change", function () {
      const t = team(i), f = i.files[0]; if (!f) return;
      say("Adding logo...");
      openImage(f).then(function (img) {
        const s = Math.min(1, 480 / Math.max(img.naturalWidth || 400, img.naturalHeight || 400)), c = document.createElement("canvas");
        c.width = Math.max(1, Math.round((img.naturalWidth || 400) * s)); c.height = Math.max(1, Math.round((img.naturalHeight || 400) * s));
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        return toBlob(c, "image/png");
      }).then(sendBlob).then(function (u) { return saveLogo(t, u); }).catch(function (e) { say(e.message); });
    }); });
    $$("[data-nologo]").forEach(function (b) { b.addEventListener("click", function () { const t = team(b); if (confirm("Remove the logo of " + t.name + "?")) saveLogo(t, "").catch(function (e) { say(e.message); }); }); });
    $$("[data-copy]").forEach(function (b) { b.addEventListener("click", function () {
      const t = team(b); (t.key ? Promise.resolve(t.key) : api("POST", "api/captain-link", { code: t.code }).then(function (d) { took(d); return d.key; })).then(function (k) {
        return copy(linkOf(k)).then(function () { say("Link for " + t.name + " copied."); }, function () { window.prompt("Copy this link for " + t.name + ":", linkOf(k)); });
      }).then(captainsView).catch(function (e) { say(e.message); });
    }); });
    $$("[data-fresh]").forEach(function (b) { b.addEventListener("click", function () { const t = team(b); if (confirm("Make a new link for " + t.name + "? The old link will stop working.")) api("POST", "api/captain-link", { code: t.code, fresh: true }).then(function (d) { took(d); say("New link made. Press Copy private link."); captainsView(); }).catch(function (e) { say(e.message); }); }); });
    $$("[data-accept]").forEach(function (b) { b.addEventListener("click", function () { const t = team(b); if (confirm("Publish " + t.name + "'s current list of " + t.count + " players as their roster?")) api("POST", "api/captain-accept", { code: t.code }).then(function (d) { took(d); say(t.name + "'s roster is published."); captainsView(); }).catch(function (e) { say(e.message); }); }); });
  }

  /* =====================================================
     WAIVERS: who signed, full records, the text
     ===================================================== */
  let waivers = null, wEvent = "", wShow = "all";
  function waiversView() {
    api("GET", "api/waivers" + (wEvent ? "?event=" + encodeURIComponent(wEvent) : "")).then(function (d) { waivers = d; if (open === "waivers") drawWaivers(); }).catch(function (e) { if (open === "waivers") view.innerHTML = '<p class="form-error">' + esc(e.message) + "</p>"; });
  }
  const sig = function (id) { return waivers.waivers.filter(function (w) { return w.id === id; })[0]; };
  const fullTime = function (ms) { return new Date(ms).toLocaleString("en-CA", { timeZone: "Etc/GMT+5", year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }); };
  function drawWaivers() {
    const d = waivers, all = d.teams.reduce(function (l, t) { return l.concat(t.players); }, []), done = all.filter(function (p) { return p.id; }).length;
    const row = function (name, id, note) {
      const w = id && sig(id);
      return "<tr><td class=\"who\"><strong>" + esc(name) + "</strong>" + (note ? '<small class="warn">' + note + "</small>" : "") + "</td><td>" + (w ? '<span class="badge done">Signed</span><small>' + fullTime(w.time) + "</small>" : '<span class="badge">Not signed</span>') + '</td><td class="who">' + (w ? '<small><a class="yellow" href="mailto:' + esc(w.email) + '">' + esc(w.email) + "</a><br>" + esc(w.phone) + (w.minor ? "<br>Under 18, signed by " + esc(w.guardian) : "") + "</small>" : "") + "</td><td>" + (w ? '<div class="row-actions"><button class="btn btn-outline small" type="button" data-see="' + w.id + '">View</button>' + (wEvent ? "" : '<button class="btn btn-outline small" type="button" data-unsign="' + w.id + '">Delete</button>') + "</div>" : "") + "</td></tr>";
    };
    const block = function (title, sub, rows, link) { return '<article class="standings-block"><div class="table-heading w-head"><div><h3>' + title + "</h3><p>" + sub + "</p></div>" + link + '</div><div class="table-scroll"><table class="games-table cap-table"><thead><tr><th>Player</th><th>Waiver</th><th>Contact</th><th></th></tr></thead><tbody>' + rows + "</tbody></table></div></article>"; };
    view.innerHTML = '<div class="score-bar">' + (d.past.length ? '<select id="wEvent" class="search-select" aria-label="Event">' + options([["", "Current event"]].concat(d.past.map(function (p) { return [p.id, p.name]; })), wEvent) + "</select>" : "") +
      '<select id="wShow" class="search-select" aria-label="Players to show">' + options([["all", "All players"], ["need", "Not signed yet"]], wShow) + '</select><p class="progress"><strong>' + done + " of " + all.length + "</strong> players signed</p>" +
      '<button class="btn btn-outline small" type="button" id="wCsv"' + (all.length || d.waivers.length ? "" : " disabled") + ">Download waivers (CSV)</button></div>" + (d.on ? "" : '<div class="notice">Player waivers are off in the Website tab, so nobody can sign right now.</div>') +
      d.teams.map(function (t) {
        const list = t.players.filter(function (p) { return wShow === "all" || !p.id; });
        const extra = wShow === "all" ? t.extra : [];
        if (wShow === "need" && !list.length) return "";
        return block(esc(t.name), Core.DIV_LABEL[t.div] + ", " + t.players.filter(function (p) { return p.id; }).length + " of " + t.players.length + " signed",
          list.map(function (p) { return row(p.name, p.id); }).join("") + extra.map(function (id) { return row(sig(id).name, id, "Not on the roster"); }).join("") || '<tr><td colspan="4">No players on this roster yet.</td></tr>',
          t.sign ? '<button class="btn small" type="button" data-wlink="' + t.sign + '">Copy waiver link</button>' : "");
      }).join("") + (d.removed.length && wShow === "all" ? block("Teams no longer in this event", d.removed.length + " signatures kept", d.removed.map(function (id) { return row(sig(id).name, id, esc(sig(id).team)); }).join(""), "") : "") +
      (!d.teams.length ? '<div class="empty">Add teams first, in Team registrations or Schedule.</div>' : "") +
      (wEvent ? "" : '<form class="form-card admin-form" id="wText"><h2>Waiver and terms text</h2><p class="form-intro">Players who already signed keep the exact words they signed. {event} and {dates} are filled in for you. Start a line with a short title and a colon to make the title bold.</p>' +
        field("Waiver and media permission", '<textarea name="waiver" rows="12" maxlength="20000" required>' + esc(d.text.waiver) + "</textarea>") + field("Terms and conditions", '<textarea name="terms" rows="7" maxlength="20000" required>' + esc(d.text.terms) + "</textarea>") + '<div class="save-row"><button class="btn" type="submit">Save text</button></div></form>');
    if ($("#wEvent")) $("#wEvent").addEventListener("change", function (e) { wEvent = e.target.value; waiversView(); });
    $("#wShow").addEventListener("change", function (e) { wShow = e.target.value; drawWaivers(); });
    $("#wCsv").addEventListener("click", waiverCsv);
    $$("[data-wlink]").forEach(function (b) { b.addEventListener("click", function () { const l = location.origin + "/waiver#" + b.dataset.wlink; copy(l).then(function () { say("Waiver link copied."); }, function () { window.prompt("Copy this link:", l); }); }); });
    $$("[data-see]").forEach(function (b) { b.addEventListener("click", function () { seeWaiver(sig(b.dataset.see)); }); });
    $$("[data-unsign]").forEach(function (b) { b.addEventListener("click", function () { const w = sig(b.dataset.unsign); if (confirm("Delete the signed waiver of " + w.name + "? They will need to sign again.")) api("DELETE", "api/waivers?id=" + w.id).then(function (x) { waivers = x; say("Deleted."); drawWaivers(); }).catch(function (e) { say(e.message); }); }); });
    if ($("#wText")) $("#wText").addEventListener("submit", function (e) { e.preventDefault(); run($("#wText button"), function () { return api("PUT", "api/waiver-text", values(e.target)); }, function (x) { waivers = x; say("Waiver text saved."); drawWaivers(); }); });
  }
  function seeWaiver(w) { // one signed waiver with the exact words, ready to print
    const doc = waivers.docs[w.doc] || { waiver: "", terms: "" }, paras = function (t) { return t.split(/\n+/).map(function (p) { return "<p>" + esc(p) + "</p>"; }).join(""); };
    view.innerHTML = '<div class="save-row no-print"><button class="btn btn-outline small" type="button" id="wBack">Back to waivers</button><button class="btn small" type="button" id="wPrint">Print or save as PDF</button></div><article class="form-card w-record"><h2>Signed waiver</h2><dl>' +
      [["Player", w.name], ["Team", w.team + " (" + w.division + ")"], ["Event", w.event], ["Team registration", w.reg || "None"], ["Age", w.minor ? "Under 18" : "18 or older"], ["Parent or guardian", w.guardian], ["Email", w.email], ["Phone", w.phone]].filter(function (x) { return x[1]; }).map(function (x) { return "<dt>" + x[0] + "</dt><dd>" + esc(x[1]) + "</dd>"; }).join("") +
      "</dl><h3>Waiver and media permission</h3>" + paras(doc.waiver) + "<p><strong>Agreed</strong></p><h3>Terms and conditions</h3>" + paras(doc.terms) + '<p><strong>Agreed</strong></p><div class="w-signed"><span class="w-sign">' + esc(w.signature) + "</span><small>Signed online by typing this name, " + fullTime(w.time) + " (Winnipeg time). Confirmation " + esc(w.id.toUpperCase()) + ".</small></div></article>";
    $("#wBack").addEventListener("click", drawWaivers); $("#wPrint").addEventListener("click", function () { window.print(); });
    window.scrollTo(0, 0);
  }
  function waiverCsv() {
    const cell = function (v) { v = String(v == null ? "" : v); if (/^[=+\-@]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };
    const rows = [["Team", "Division", "Player", "On roster", "Waiver", "Signed (Winnipeg)", "Signature", "Under 18", "Parent or guardian", "Email", "Phone", "Team registration", "Confirmation"]];
    const add = function (team, div, name, on, id) { const w = id ? sig(id) : null; rows.push([team, div, name, on, w ? "Signed" : "Not signed"].concat(w ? [fullTime(w.time), w.signature, w.minor ? "Yes" : "No", w.guardian, w.email, w.phone, w.reg, w.id.toUpperCase()] : ["", "", "", "", "", "", "", ""])); };
    waivers.teams.forEach(function (t) { t.players.forEach(function (p) { add(t.name, Core.DIV_LABEL[t.div], p.name, "Yes", p.id); }); t.extra.forEach(function (id) { add(t.name, Core.DIV_LABEL[t.div], sig(id).name, "No", id); }); });
    waivers.removed.forEach(function (id) { const w = sig(id); add(w.team, w.division, w.name, "No", id); });
    download("PSL-waivers-" + today() + ".csv", "text/csv", "\ufeff" + rows.map(function (r) { return r.map(cell).join(","); }).join("\r\n"));
  }

  /* =====================================================
     PICTURES
     ===================================================== */
  function openImage(file) {
    return new Promise(function (ok, no) {
      const img = new Image(), url = URL.createObjectURL(file);
      img.onload = function () { ok(img); setTimeout(function () { URL.revokeObjectURL(url); }, 5000); };
      img.onerror = function () { no(new Error(file.name + " could not be opened. Please use a JPG or PNG picture.")); };
      img.src = url;
    });
  }
  const toBlob = function (canvas, type) { return new Promise(function (ok, no) { canvas.toBlob(function (b) { b ? ok(b) : no(new Error("This picture could not be prepared.")); }, type, 0.85); }); };
  function sendBlob(blob) {
    return fetch("api/upload", { method: "POST", headers: { "Content-Type": blob.type, Authorization: "Bearer " + Admin.token() }, body: blob }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok) throw new Error(d.error || "The picture could not be uploaded."); return d.url; });
    });
  }
  // Photos are made smaller before upload (1920 px), which also removes hidden data such as GPS position
  function sendPhoto(file) {
    return openImage(file).then(function (img) {
      const s = Math.min(1, 1920 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement("canvas");
      c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
      const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
      return toBlob(c, "image/jpeg");
    }).then(sendBlob);
  }
  function sendAll(files, onStep) { // one after another, so slow connections cope
    const urls = [], bad = [];
    return Array.from(files).reduce(function (p, f, i) {
      return p.then(function () { onStep(i + 1, files.length); return sendPhoto(f).then(function (u) { urls.push(u); }, function (e) { bad.push(e.message); }); });
    }, Promise.resolve()).then(function () { return { urls: urls, bad: bad }; });
  }

  /* =====================================================
     NEWS
     ===================================================== */
  let post = null;
  function newsView() {
    const n = post || (post = { id: "", title: "", body: "", date: today(), images: [], published: true });
    view.innerHTML = '<form class="form-card admin-form" id="newsForm"><h2>' + (n.id ? "Edit post" : "New post") + "</h2>" +
      field("Headline", input("title", n.title, 'maxlength="140" required')) + field("Story", '<textarea name="body" rows="8" maxlength="20000">' + esc(n.body) + "</textarea>", "Leave an empty line between paragraphs. Web addresses become links.") +
      '<div class="form-row">' + field("Date", '<input type="date" name="date" required value="' + esc(n.date) + '">') + field("Pictures", '<input type="file" id="newsPics" accept="image/*" multiple>', "The first picture is the cover.") + "</div>" +
      (n.images.length ? '<div class="thumbs">' + n.images.map(function (u, i) { return '<figure><img src="' + esc(u) + '" alt="Picture ' + (i + 1) + '"><figcaption>' + (i ? '<button type="button" data-cover="' + i + '">Make cover</button>' : "<span>Cover</span>") + '<button type="button" data-out="' + i + '">Remove</button></figcaption></figure>'; }).join("") + "</div>" : "") +
      '<label class="terms"><input type="checkbox" name="published"' + (n.published ? " checked" : "") + '><span>Show on the website</span></label><div class="save-row"><button class="btn" type="submit">' + (n.id ? "Save changes" : "Publish") + "</button>" + (n.id ? '<button class="btn btn-outline" type="button" id="newsNew">Cancel</button>' : "") + '<span class="row-msg"></span></div></form>' +
      '<h2 class="pool-title">Posts</h2>' + (site.news.length ? '<div class="admin-list">' + site.news.map(function (x) {
        return '<div class="admin-item">' + (x.images[0] ? '<img src="' + esc(x.images[0]) + '" alt="">' : "") + "<div><strong>" + esc(x.title) + "</strong><small>" + esc(x.date) + (x.published ? "" : ", hidden") + '</small></div><div class="row-actions"><button class="btn btn-outline small" type="button" data-edit="' + x.id + '">Edit</button><button class="btn btn-outline small" type="button" data-del="' + x.id + '">Delete</button></div></div>';
      }).join("") + "</div>" : '<p class="rule-note">No posts yet. The News tab appears on the website after your first post.</p>');
    const form = $("#newsForm"), keep = function () { const v = values(form); n.title = v.title; n.body = v.body; n.date = v.date; n.published = !!v.published; };
    $("#newsPics").addEventListener("change", function (e) {
      const files = Array.from(e.target.files), msg = form.querySelector(".save-row .row-msg"), btn = form.querySelector('[type="submit"]'); btn.disabled = true;
      sendAll(files, function (i, all) { msg.textContent = "Adding picture " + i + " of " + all + "..."; }).then(function (r) { keep(); n.images = n.images.concat(r.urls); if (open === "news") newsView(); if (r.bad.length) say(r.bad[0]); });
    });
    $$("[data-out]").forEach(function (b) { b.addEventListener("click", function () { keep(); n.images.splice(+b.dataset.out, 1); newsView(); }); });
    $$("[data-cover]").forEach(function (b) { b.addEventListener("click", function () { keep(); n.images.unshift(n.images.splice(+b.dataset.cover, 1)[0]); newsView(); }); });
    form.addEventListener("submit", function (e) { e.preventDefault(); keep(); run(form.querySelector('[type="submit"]'), function () { return api("PUT", "api/news", n); }, function (d) { took(d); post = null; say(n.published ? "Published." : "Saved. It is hidden from the website."); newsView(); }); });
    if ($("#newsNew")) $("#newsNew").addEventListener("click", function () { post = null; newsView(); });
    $$("[data-edit]").forEach(function (b) { b.addEventListener("click", function () { post = JSON.parse(JSON.stringify(site.news.filter(function (x) { return x.id === b.dataset.edit; })[0])); newsView(); window.scrollTo(0, 0); }); });
    $$("[data-del]").forEach(function (b) { b.addEventListener("click", function () { if (confirm("Delete this post and its pictures?")) run(b, function () { return api("DELETE", "api/news?id=" + b.dataset.del); }, function (d) { took(d); if (post && post.id === b.dataset.del) post = null; say("Deleted."); newsView(); }); }); });
  }

  /* =====================================================
     GALLERY
     ===================================================== */
  let albumName = "", repoAlbums = null;
  function galleryView() {
    const albums = Array.from(new Set(site.photos.map(function (p) { return p.album; })));
    view.innerHTML = '<form class="form-card admin-form" id="photoForm"><h2>Add photos</h2><div class="form-row">' + field("Album", input("album", albumName || site.event.name, 'maxlength="80" required list="albums"'), "Type a new name to start a new album.") + field("Photos", '<input type="file" name="photos" accept="image/*" multiple required>', "You can choose many at once.") +
      '</div><datalist id="albums">' + albums.concat(repoAlbums || []).map(function (a) { return '<option value="' + esc(a) + '">'; }).join("") + '</datalist><div class="save-row"><button class="btn" type="submit">Add to gallery</button><span class="row-msg"></span></div></form>' +
      albums.map(function (a) {
        return '<h2 class="pool-title">' + esc(a) + '</h2><div class="thumbs">' + site.photos.filter(function (p) { return p.album === a; }).map(function (p) { return '<figure><img src="' + esc(p.url) + '" alt="" loading="lazy"><figcaption><button type="button" data-del="' + p.id + '">Delete</button></figcaption></figure>'; }).join("") + "</div>";
      }).join("") + '<p class="rule-note">Albums that were added through GitHub stay in the gallery and are managed there.</p>';
    if (!repoAlbums) { repoAlbums = []; fetch("gallery.json").then(function (r) { return r.json(); }).then(function (d) { repoAlbums = d.albums.map(function (a) { return a.name; }); const l = $("#albums"); if (l) l.innerHTML += repoAlbums.map(function (a) { return '<option value="' + esc(a) + '">'; }).join(""); }).catch(function () { /* optional */ }); }
    $("#photoForm").addEventListener("submit", function (e) {
      e.preventDefault();
      const f = e.target, msg = f.querySelector(".row-msg"); albumName = f.album.value; let bad = [];
      run(f.querySelector('[type="submit"]'), function () {
        return sendAll(f.photos.files, function (i, n) { msg.textContent = "Adding photo " + i + " of " + n + "..."; }).then(function (r) { bad = r.bad; if (!r.urls.length) throw new Error(bad[0] || "No photos were added."); return api("POST", "api/photos", { album: albumName, photos: r.urls }); });
      }, function (d) { took(d); say(bad.length ? "Added, but " + bad.length + " could not be opened." : "Photos added to the gallery."); if (open === "gallery") galleryView(); });
    });
    $$("[data-del]").forEach(function (b) { b.addEventListener("click", function () { if (confirm("Delete this photo?")) api("DELETE", "api/photos?id=" + b.dataset.del).then(function (d) { took(d); galleryView(); }).catch(function (err) { say(err.message); }); }); });
  }

  /* =====================================================
     PARTNERS  -  logos are turned black here, in the browser
     ===================================================== */
  // mode "solid": one flat black. mode "detail": keeps lighter and darker parts as greys.
  function blackLogo(img, mode, flip) {
    const s = Math.min(1, 800 / Math.max(img.naturalWidth || 800, img.naturalHeight || 800)) * (img.naturalWidth && Math.max(img.naturalWidth, img.naturalHeight) < 400 ? 1 : 1);
    const w = Math.max(1, Math.round((img.naturalWidth || 600) * s)), h = Math.max(1, Math.round((img.naturalHeight || 300) * s));
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(img, 0, 0, w, h);
    const im = x.getImageData(0, 0, w, h), p = im.data, edge = [];
    for (let i = 0; i < w; i++) edge.push(i * 4, ((h - 1) * w + i) * 4);
    for (let j = 0; j < h; j++) edge.push(j * w * 4, (j * w + w - 1) * 4);
    const clear = edge.filter(function (i) { return p[i + 3] < 128; }).length > edge.length * 0.4;
    const mid = function (k) { const v = edge.map(function (i) { return p[i + k]; }).sort(function (a, b) { return a - b; }); return v[v.length >> 1]; };
    // the background: transparent logos sit on white, others use the colour around the edge
    let bg = clear ? [255, 255, 255] : [mid(0), mid(1), mid(2)];
    const lum = function (r, g, b) { return (r * 0.299 + g * 0.587 + b * 0.114) / 255; };
    let light = 0, seen = 0;
    if (clear) { for (let i = 0; i < p.length; i += 4) if (p[i + 3] > 128) { seen++; if (Math.min(p[i], p[i + 1], p[i + 2]) > 215) light++; } }
    const allLight = clear && light > seen * 0.85; // a white logo made for dark backgrounds: use its shape
    const darkBg = !clear && lum(bg[0], bg[1], bg[2]) < 0.5;
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let i = 0; i < p.length; i += 4) {
      const a = p[i + 3] / 255, far = Math.max(Math.abs(p[i] - bg[0]), Math.abs(p[i + 1] - bg[1]), Math.abs(p[i + 2] - bg[2])) / 255;
      let ink = allLight ? 1 : Math.max(0, Math.min(1, (far - 0.1) / 0.25));
      let grey = 0;
      if (mode === "detail" && !allLight) { const l = lum(p[i], p[i + 1], p[i + 2]); grey = Math.round((darkBg ? 1 - l : l) * 175); }
      if (flip) ink = 1 - ink;
      const o = Math.round(a * ink * 255);
      p[i] = p[i + 1] = p[i + 2] = grey; p[i + 3] = o;
      if (o > 20) { const q = i / 4, qx = q % w, qy = (q / w) | 0; if (qx < x0) x0 = qx; if (qx > x1) x1 = qx; if (qy < y0) y0 = qy; if (qy > y1) y1 = qy; }
    }
    if (x1 < 0) throw new Error("Nothing was left of this logo. Try the other options or another file.");
    x.putImageData(im, 0, 0);
    const out = document.createElement("canvas"); out.width = x1 - x0 + 1; out.height = y1 - y0 + 1; // trimmed
    out.getContext("2d").drawImage(c, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
    return out;
  }
  let logoImg = null;
  function partnersView() {
    logoImg = null;
    view.innerHTML = '<form class="form-card admin-form" id="partnerForm"><h2>Add a partner</h2><div class="form-row">' + field("Name", input("name", "", 'maxlength="80" required')) + field("Website (optional)", input("url", "", 'maxlength="300" placeholder="www.example.com" inputmode="url"')) + "</div>" +
      field("Logo", '<input type="file" name="logo" accept="image/*,.svg" required>', "Any color works. It turns black automatically. PNG or SVG with a clear background looks best.") +
      '<div class="logo-tools" hidden><div class="logo-preview"></div><div class="choice-row"><label><input type="radio" name="mode" value="solid" checked> Solid black</label><label><input type="radio" name="mode" value="detail"> Keep shading</label><label><input type="checkbox" name="flip"> Swap light and dark</label></div></div>' +
      '<div class="save-row"><button class="btn" type="submit">Add partner</button><span class="row-msg"></span></div></form><h2 class="pool-title">Partners in the footer</h2>' +
      (site.partners.length ? '<div class="admin-list">' + site.partners.map(function (p, i) {
        return '<div class="admin-item"><img class="partner-logo" src="' + esc(p.logo) + '" alt=""><div><strong>' + esc(p.name) + "</strong><small>" + esc(p.url || "No website") + '</small></div><div class="row-actions"><button class="btn btn-outline small" type="button" data-up="' + i + '"' + (i ? "" : " disabled") + ">Move up</button>" + '<button class="btn btn-outline small" type="button" data-del="' + i + '">Remove</button></div></div>';
      }).join("") + "</div>" : '<p class="rule-note">No partners yet. The partners row appears on every page after you add one.</p>');
    const form = $("#partnerForm"), msg = form.querySelector(".row-msg");
    const paint = function () {
      const box = $(".logo-preview"); box.innerHTML = ""; msg.textContent = "";
      if (!logoImg) return null;
      try { const c = blackLogo(logoImg, form.mode.value, form.flip.checked); box.appendChild(c); return c; } catch (e) { msg.className = "row-msg err"; msg.textContent = e.message; return null; }
    };
    form.logo.addEventListener("change", function () {
      const f = form.logo.files[0]; if (!f) return;
      openImage(f).then(function (img) { logoImg = img; $(".logo-tools").hidden = false; paint(); }).catch(function (e) { msg.className = "row-msg err"; msg.textContent = e.message; });
    });
    form.addEventListener("change", function (e) { if (e.target.name === "mode" || e.target.name === "flip") paint(); });
    const save = function (list) { return api("PUT", "api/partners", { partners: list }); };
    form.addEventListener("submit", function (e) {
      e.preventDefault(); const c = paint(); if (!c) return;
      run(form.querySelector('[type="submit"]'), function () { return toBlob(c, "image/png").then(sendBlob).then(function (u) { return save(site.partners.concat([{ name: form.elements.name.value, url: form.elements.url.value, logo: u }])); }); }, function (d) { took(d); say("Partner added to every page."); partnersView(); });
    });
    $$("[data-up]").forEach(function (b) { b.addEventListener("click", function () { const l = site.partners.slice(), i = +b.dataset.up; l.splice(i - 1, 0, l.splice(i, 1)[0]); run(b, function () { return save(l); }, function (d) { took(d); partnersView(); }); }); });
    $$("[data-del]").forEach(function (b) { b.addEventListener("click", function () { const i = +b.dataset.del; if (confirm("Remove " + site.partners[i].name + "?")) run(b, function () { return save(site.partners.filter(function (x, j) { return j !== i; })); }, function (d) { took(d); partnersView(); }); }); });
  }

  /* =====================================================
     WEBSITE: tabs on and off, registration headline, backup
     ===================================================== */
  const TABS = [["teams", "Teams"], ["schedule", "Schedule and playoffs"], ["standings", "Standings"], ["news", "News", "Appears after the first post"], ["rules", "Rules"], ["event", "Event info"], ["past", "Past events", "Appears after the first finished event"], ["programs", "Programs"], ["gallery", "Gallery"], ["about", "About"], ["contact", "Contact"], ["register", "Team registration", "Off also stops new team sign-ups"], ["captain", "Captain rosters", "Appears after you set a roster deadline"], ["waiver", "Player waivers", "Off stops players from signing"], ["freeagents", "Free agents", "Off also stops new free agent sign-ups"]];
  function websiteView() {
    const off = site.settings.off, r = site.settings.reg;
    view.innerHTML = '<div class="form-card admin-form"><h2>Tabs</h2><p class="form-intro">Turn a tab off to hide it from the menus. Nothing is deleted. Changes save right away.</p><div class="switches">' + TABS.map(function (t) {
      return '<label class="switch"><input type="checkbox" role="switch" data-tabkey="' + t[0] + '"' + (off.indexOf(t[0]) < 0 ? " checked" : "") + "><i></i><span>" + t[1] + (t[2] ? "<small>" + t[2] + "</small>" : "") + "</span></label>";
    }).join("") + '</div></div><form class="form-card admin-form" id="regForm"><h2>Registration on the home page</h2>' + field("Headline", input("title", r.title, 'maxlength="90"')) + field("Last day to register", '<input type="date" name="deadline" value="' + esc(r.deadline) + '">', "The home page counts down to the end of this day. After it, or when Team registration is off, the latest news takes its place.") +
      '<div class="save-row"><button class="btn" type="submit">Save</button></div></form><div class="form-card admin-form"><h2>Backup</h2><p class="form-intro">Saves all scores, schedules, teams, registrations and posts in one file. It has private contact details, so keep it safe. Pictures are not included.</p><div class="save-row"><button class="btn btn-outline" type="button" id="backup">Download backup</button></div></div>';
    $$("[data-tabkey]").forEach(function (c) { c.addEventListener("change", function () {
      const list = $$("[data-tabkey]").filter(function (x) { return !x.checked; }).map(function (x) { return x.dataset.tabkey; });
      const label = TABS.filter(function (t) { return t[0] === c.dataset.tabkey; })[0][1];
      api("PUT", "api/settings", { off: list }).then(function (d) { took(d); say(label + (c.checked ? " is on." : " is off.")); }).catch(function (e) { c.checked = !c.checked; say(e.message); });
    }); });
    $("#regForm").addEventListener("submit", function (e) { e.preventDefault(); run($("#regForm button"), function () { return api("PUT", "api/settings", { reg: values(e.target) }); }, function (d) { took(d); say("Saved."); }); });
    $("#backup").addEventListener("click", function (e) { run(e.target, function () { return api("GET", "api/backup"); }, function (d) { download("PSL-backup-" + today() + ".json", "application/json", JSON.stringify(d, null, 2)); }); });
  }
})();
