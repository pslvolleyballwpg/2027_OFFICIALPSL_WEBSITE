/* PSL CAPTAIN ROSTER
   A captain opens this page with the private link from PSL (/captain#key) or signs in with the
   email and registration number from their team registration. The deadline is checked by the server. */
(function () {
  "use strict";
  var KEY = "pslCaptain", box = document.getElementById("cap"), key = "", data = null, rows = [], dirty = false, busy = false, timer;
  var $ = function (s) { return box.querySelector(s); };
  function esc(v) { return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function remember(k) { key = k; try { k ? sessionStorage.setItem(KEY, k) : sessionStorage.removeItem(KEY); } catch (e) { /* storage blocked */ } }
  function call(method, url, body) {
    return fetch(url, { method: method, cache: "no-store", headers: Object.assign({ "Content-Type": "application/json" }, key ? { Authorization: "Captain " + key } : {}), body: body ? JSON.stringify(body) : undefined }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok) { var e = new Error(d.error || "Something went wrong. Please try again."); e.status = r.status; e.locked = d.locked; throw e; } return d; });
    }, function () { throw new Error("We could not reach PSL. Check your connection and try again. Your changes are still here."); });
  }
  function moment(ms) { return new Date(ms).toLocaleString("en-CA", { timeZone: "America/Winnipeg", weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" }); }
  function left(ms) {
    var m = Math.floor(ms / 60000), d = Math.floor(m / 1440), h = Math.floor(m / 60) % 24;
    return d ? d + (d === 1 ? " day" : " days") + (h ? " " + h + (h === 1 ? " hour" : " hours") : "") : h ? h + (h === 1 ? " hour " : " hours ") + m % 60 + " min" : Math.max(1, m) + " min";
  }

  // ---------- sign in ----------
  function signIn(message) {
    clearInterval(timer); data = null; dirty = false;
    document.getElementById("capTitle").textContent = "Captain roster";
    document.getElementById("capSub").textContent = "Check and finalize your team's roster.";
    box.innerHTML = '<form class="form-card cap-login"><h2>Sign in to your team</h2>' + (message ? '<p class="cap-msg err" role="alert">' + esc(message) + "</p>" : "") +
      '<div class="form-group"><label for="cEmail">Captain\'s email</label><input id="cEmail" type="email" autocomplete="email" required></div>' +
      '<div class="form-group"><label for="cRef">Registration number</label><input id="cRef" type="text" autocomplete="off" autocapitalize="characters" placeholder="PSL27-1A2B3" required><small>You got this when you registered your team.</small></div>' +
      '<p class="cap-msg err" id="cErr" role="alert"></p><button class="btn btn-block" type="submit">Open my roster</button><p class="form-note">Lost your number? <a class="yellow" href="/contact">Contact PSL</a> for a private link.</p></form>';
    $("form").addEventListener("submit", function (e) {
      e.preventDefault();
      var b = $("button"); b.disabled = true; $("#cErr").textContent = "";
      key = "";
      call("POST", "api/captain/login", { email: $("#cEmail").value, ref: $("#cRef").value }).then(function (d) { remember(d.key); return open(); }).catch(function (err) { b.disabled = false; if ($("#cErr")) $("#cErr").textContent = err.message; });
    });
  }
  function open() {
    return call("GET", "api/captain").then(function (d) { take(d); }).catch(function (e) {
      if (e.status === 401) { remember(""); signIn(e.message); return; }
      box.innerHTML = '<div class="empty">' + esc(e.message) + '<br><br><button class="btn" type="button">Try again</button></div>'; $("button").addEventListener("click", open);
    });
  }

  // ---------- roster ----------
  function take(d) {
    data = d; dirty = false;
    rows = d.players.map(function (p) { return { name: p.name, number: p.number, position: p.position, captain: p.captain }; });
    if (d.open) while (rows.length < d.min) rows.push({ name: "", number: "", position: "", captain: false });
    draw();
    clearInterval(timer); timer = setInterval(tick, 20000);
  }
  function tick() {
    if (!data || !data.open) return;
    if (Date.now() > data.closes) { data.open = false; if (!dirty) return open(); note("The deadline has passed, so these last changes were not submitted. Contact PSL if you need help.", true); $("#capSubmit").disabled = $("#capSave").disabled = true; return; }
    var el = $("#capLeft"); if (el) el.textContent = left(data.closes - Date.now()) + " left";
  }
  function note(t, bad) { var m = $("#capMsg"); if (m) { m.className = "cap-msg" + (bad ? " err" : " ok"); m.textContent = t; } }
  function filled() { return rows.filter(function (r) { return r.name.trim(); }).length; }
  function draw() {
    var d = data;
    document.getElementById("capTitle").textContent = d.team;
    document.getElementById("capSub").textContent = d.event + ", " + d.division + " division" + (d.pool ? ", " + (d.pool.length < 3 ? "Pool " : "") + d.pool : "");
    var state = d.done ? (d.draft ? "You saved newer changes. Press Submit roster to make them official." : "Submitted " + moment(d.done)) : d.open ? "Not submitted yet." : "No final roster was submitted.";
    var head = '<div class="cap-status ' + (d.open ? "open" : "locked") + '"><div><strong>' + (d.open ? "You can edit until " + moment(d.closes) : d.closes ? "Rosters are locked" : "Rosters are not open yet") + "</strong><span>" + esc(state) + "</span></div>" + (d.open ? '<b id="capLeft">' + left(d.closes - Date.now()) + " left</b>" : "") + "</div>" + (d.note ? '<div class="notice cap-note">' + esc(d.note).replace(/\n/g, "<br>") + "</div>" : "");
    var foot = '<p class="form-note"><button type="button" class="text-btn" id="capOut">Sign out</button></p>';
    if (!d.open) {
      box.innerHTML = head + (d.players.length ? '<div class="sheet table-scroll"><table class="cap-final"><thead><tr><th>No.</th><th>Player</th><th>Position</th></tr></thead><tbody>' + d.players.map(function (p) { return "<tr><td>" + esc(p.number || "\u2013") + "</td><td><strong>" + esc(p.name) + "</strong>" + (p.captain ? ' <span class="tag">Captain</span>' : "") + "</td><td>" + esc(p.position) + "</td></tr>"; }).join("") + "</tbody></table></div>" : "") +
        '<p class="rule-note">Need a change? <a class="yellow" href="/contact">Contact PSL</a>.</p>' + foot;
      $("#capOut").addEventListener("click", out); return;
    }
    box.innerHTML = head + '<form class="form-card cap-form" novalidate><div class="cap-head"><h2>Players</h2><span id="capCount"></span></div><div class="cap-rows">' + rows.map(function (r, i) {
      var pos = r.position && d.positions.indexOf(r.position) < 0 ? "" : r.position; r.position = pos;
      return '<div class="cap-row" data-i="' + i + '"><label class="cap-no">No.<input type="text" inputmode="numeric" maxlength="3" data-k="number" value="' + esc(r.number) + '"></label><label class="cap-name">Player ' + (i + 1) + '<input type="text" maxlength="50" autocomplete="off" data-k="name" value="' + esc(r.name) + '"></label><label class="cap-pos">Position<select data-k="position"><option value="">Choose</option>' +
        d.positions.map(function (p) { return "<option" + (p === pos ? " selected" : "") + ">" + p + "</option>"; }).join("") + '</select></label><label class="cap-c"><input type="radio" name="captain" data-k="captain"' + (r.captain ? " checked" : "") + '> Captain</label><button type="button" class="x-btn" data-x aria-label="Remove player ' + (i + 1) + '">&times;</button></div>';
    }).join("") + '</div><button type="button" class="btn btn-outline small" id="capAdd">Add player</button><p class="cap-msg" id="capMsg" role="status"></p>' +
      '<div class="cap-actions"><button type="submit" class="btn" id="capSubmit">' + (d.done ? "Submit changes" : "Submit roster") + '</button><button type="button" class="btn btn-outline" id="capSave">Save for later</button></div><p class="form-note">After you submit, player names, numbers and positions show on your team\'s public page. You can still change them until the deadline.</p></form>' + foot;
    count();
    var form = $("form");
    var edit = function (e) {
      var row = e.target.closest(".cap-row"), k = e.target.dataset.k; if (!row || !k) return;
      if (k === "captain") rows.forEach(function (r, i) { r.captain = i === +row.dataset.i; }); else rows[+row.dataset.i][k] = e.target.value;
      dirty = true; note(""); count();
    };
    form.addEventListener("input", edit); form.addEventListener("change", edit);
    form.addEventListener("click", function (e) {
      if (!e.target.closest("[data-x]")) return;
      var i = +e.target.closest(".cap-row").dataset.i, r = rows[i];
      if (r.name.trim() && !confirm("Remove " + r.name.trim() + "?")) return;
      rows.splice(i, 1); dirty = true; draw();
    });
    $("#capAdd").addEventListener("click", function () { rows.push({ name: "", number: "", position: "", captain: false }); draw(); $('[data-i="' + (rows.length - 1) + '"] [data-k="name"]').focus(); });
    form.addEventListener("submit", function (e) { e.preventDefault(); send(true); });
    $("#capSave").addEventListener("click", function () { send(false); });
    $("#capOut").addEventListener("click", out);
  }
  function count() {
    var n = filled(), c = $("#capCount");
    c.textContent = n + " of " + data.max + " players, at least " + data.min; c.className = n > data.max ? "err" : "";
    $("#capAdd").disabled = rows.length >= data.max;
  }
  function send(submit) {
    if (busy) return;
    busy = true; note("Saving..."); $("#capSubmit").disabled = $("#capSave").disabled = true;
    call("PUT", "api/captain", { players: rows, submit: submit }).then(function (d) {
      take(d); note(submit ? "Roster submitted. Thank you!" : "Saved. Remember to submit before the deadline.");
      if (submit) window.scrollTo({ top: 0, behavior: "smooth" });
    }).catch(function (e) {
      if (e.status === 401) { remember(""); signIn(e.message); return; }
      note(e.message, true); $("#capSubmit").disabled = $("#capSave").disabled = !!e.locked;
    }).then(function () { busy = false; });
  }
  function out() { if (dirty && !confirm("You have changes that are not saved. Sign out anyway?")) return; remember(""); signIn(); }
  window.addEventListener("beforeunload", function (e) { if (dirty) e.preventDefault(); });

  // ---------- start ----------
  function start() {
    var m = location.hash.match(/^#([a-f0-9]{32})$/);
    if (m) { remember(m[1]); history.replaceState(null, "", location.pathname); } // keep the secret out of the address bar
    else try { key = sessionStorage.getItem(KEY) || ""; } catch (e) { key = ""; }
    key ? open() : signIn();
  }
  window.addEventListener("hashchange", start);
  start();
})();
