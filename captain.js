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
  function moment(ms) { return new Date(ms).toLocaleString("en-CA", { timeZone: "Etc/GMT+5", weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" }); }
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

  // ---------- logo ----------
  // Made smaller here first. A white logo with a clear background gets a dark one so it can be seen.
  function shrink(file) {
    return new Promise(function (ok, no) {
      var img = new Image(), url = URL.createObjectURL(file);
      img.onerror = function () { URL.revokeObjectURL(url); no(new Error("That picture could not be opened. Please use a JPG or PNG.")); };
      img.onload = function () {
        var w = img.naturalWidth || 400, h = img.naturalHeight || 400, s = Math.min(1, 480 / Math.max(w, h)), c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(w * s)); c.height = Math.max(1, Math.round(h * s));
        var x = c.getContext("2d"); x.drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
        var p = x.getImageData(0, 0, c.width, c.height).data, clear = 0, seen = 0, light = 0;
        for (var i = 0; i < p.length; i += 4) { if (p[i + 3] < 128) clear++; else { seen++; if (Math.min(p[i], p[i + 1], p[i + 2]) > 215) light++; } }
        if (!seen) { no(new Error("That picture looks empty. Please choose another one.")); return; }
        if (clear > p.length / 40 && light > seen * 0.9) { x.globalCompositeOperation = "destination-over"; x.fillStyle = "#131316"; x.fillRect(0, 0, c.width, c.height); }
        c.toBlob(function (b) { b ? ok(b) : no(new Error("That picture could not be prepared. Please try another one.")); }, "image/png");
      };
      img.src = url;
    });
  }
  function drawLogo(text, bad) { // only this box is redrawn, so roster changes that are not saved stay
    var el = $("#capLogo"); if (!el) return;
    el.innerHTML = '<div class="cap-logo-pic">' + (data.logo ? '<img src="' + esc(data.logo) + '" alt="Your team logo">' : "<span>No logo</span>") + "</div><div><h2>Team logo</h2>" +
      (data.open ? '<div class="cap-actions"><label class="btn btn-outline small">' + (data.logo ? "Change logo" : "Add logo") + '<input type="file" accept="image/*" class="cap-file"></label>' + (data.logo ? '<button type="button" class="text-btn" id="logoOut">Remove</button>' : "") + "</div>" : "") +
      '<p class="form-note">' + (data.open ? "Optional. It shows on the website as soon as you add it. A square picture looks best, and it should be your team's own logo." : data.logo ? "Shown with your team on the website." : "No logo was added.") + '</p><p class="cap-msg' + (bad ? " err" : " ok") + '" role="status">' + esc(text || "") + "</p></div>";
    var file = el.querySelector(".cap-file"), msg = el.querySelector(".cap-msg");
    var failed = function (e) { if (e.status === 401) { remember(""); signIn(e.message); } else drawLogo(e.message, true); };
    if (file) file.addEventListener("change", function () {
      if (!file.files[0]) return;
      file.disabled = true; msg.className = "cap-msg"; msg.textContent = "Adding logo...";
      shrink(file.files[0]).then(function (b) {
        return fetch("api/captain/logo", { method: "POST", headers: { "Content-Type": "image/png", Authorization: "Captain " + key }, body: b }).then(function (r) {
          return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok) { var e = new Error(d.error || "The logo could not be added. Please try again."); e.status = r.status; throw e; } return d; });
        }, function () { throw new Error("We could not reach PSL. Check your connection and try again."); });
      }).then(function (d) { data.logo = d.logo; drawLogo("Logo added."); }).catch(failed);
    });
    if ($("#logoOut")) $("#logoOut").addEventListener("click", function () {
      if (confirm("Remove your team logo?")) call("DELETE", "api/captain/logo").then(function () { data.logo = ""; drawLogo("Logo removed."); }).catch(failed);
    });
  }

  // ---------- waivers ----------
  function plain(v) { return String(v || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim(); }
  function drawWaivers() {
    var el = $("#capWaiver"); if (!el) return;
    var link = location.origin + "/waiver#" + data.sign, on = {}, has = {}, list = data.players.filter(function (p) { return p.name; });
    data.signed.forEach(function (n) { has[plain(n)] = true; }); list.forEach(function (p) { on[plain(p.name)] = true; });
    var extra = data.signed.filter(function (n) { return !on[plain(n)]; }), n = list.filter(function (p) { return has[plain(p.name)]; }).length;
    el.innerHTML = '<div class="cap-head"><h2>Player waivers</h2><span>' + n + " of " + list.length + ' signed</span></div><p>Every player signs for themselves, including you. Send this link to your team.</p><div class="cap-actions"><button type="button" class="btn" id="wShare">' + (navigator.share ? "Share waiver link" : "Copy waiver link") + '</button><a class="btn btn-outline" href="/waiver#' + esc(data.sign) + '" target="_blank">Open it</a></div><p class="cap-msg ok" role="status"></p>' +
      (list.length ? '<ul class="w-list">' + list.map(function (p) { var s = has[plain(p.name)]; return "<li><span>" + esc(p.name) + '</span><span class="badge' + (s ? " done" : "") + '">' + (s ? "Signed" : "Not signed") + "</span></li>"; }).join("") + "</ul>" : "") +
      (extra.length ? '<p class="form-note">Signed, but not on your saved roster: ' + extra.map(esc).join(", ") + ". Add them, or match the spelling of their name.</p>" : "");
    $("#wShare").addEventListener("click", function () {
      var msg = el.querySelector(".cap-msg"), text = data.team + ": please sign your waiver for " + data.event + ".";
      if (navigator.share) { navigator.share({ title: "Player waiver", text: text, url: link }).catch(function () { /* closed */ }); return; }
      (navigator.clipboard ? navigator.clipboard.writeText(link) : Promise.reject()).then(function () { msg.textContent = "Link copied. Paste it in your team chat."; }, function () { window.prompt("Copy this link:", link); });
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
    head += '<section class="form-card cap-logo" id="capLogo"></section>';
    var foot = (d.sign ? '<section class="form-card cap-waiver" id="capWaiver"></section>' : "") + '<p class="form-note"><button type="button" class="text-btn" id="capOut">Sign out</button></p>';
    if (!d.open) {
      box.innerHTML = head + (d.players.length ? '<div class="sheet table-scroll"><table class="cap-final"><thead><tr><th>No.</th><th>Player</th><th>Position</th></tr></thead><tbody>' + d.players.map(function (p) { return "<tr><td>" + esc(p.number || "\u2013") + "</td><td><strong>" + esc(p.name) + "</strong>" + (p.captain ? ' <span class="tag">Captain</span>' : "") + "</td><td>" + esc(p.position) + "</td></tr>"; }).join("") + "</tbody></table></div>" : "") +
        '<p class="rule-note">Need a change? <a class="yellow" href="/contact">Contact PSL</a>.</p>' + foot;
      drawLogo(); drawWaivers(); $("#capOut").addEventListener("click", out); return;
    }
    box.innerHTML = head + '<form class="form-card cap-form" novalidate><div class="cap-head"><h2>Players</h2><span id="capCount"></span></div><div class="cap-rows">' + rows.map(function (r, i) {
      var pos = r.position && d.positions.indexOf(r.position) < 0 ? "" : r.position; r.position = pos;
      return '<div class="cap-row" data-i="' + i + '"><label class="cap-no">No.<input type="text" inputmode="numeric" maxlength="3" data-k="number" value="' + esc(r.number) + '"></label><label class="cap-name">Player ' + (i + 1) + '<input type="text" maxlength="50" autocomplete="off" data-k="name" value="' + esc(r.name) + '"></label><label class="cap-pos">Position<select data-k="position"><option value="">Choose</option>' +
        d.positions.map(function (p) { return "<option" + (p === pos ? " selected" : "") + ">" + p + "</option>"; }).join("") + '</select></label><label class="cap-c"><input type="radio" name="captain" data-k="captain"' + (r.captain ? " checked" : "") + '> Captain</label><button type="button" class="x-btn" data-x aria-label="Remove player ' + (i + 1) + '">&times;</button></div>';
    }).join("") + '</div><button type="button" class="btn btn-outline small" id="capAdd">Add player</button><p class="cap-msg" id="capMsg" role="status"></p>' +
      '<div class="cap-actions"><button type="submit" class="btn" id="capSubmit">' + (d.done ? "Submit changes" : "Submit roster") + '</button><button type="button" class="btn btn-outline" id="capSave">Save for later</button></div><p class="form-note">After you submit, player names, numbers and positions show on your team\'s public page. You can still change them until the deadline.</p></form>' + foot;
    drawLogo(); drawWaivers(); count();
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
