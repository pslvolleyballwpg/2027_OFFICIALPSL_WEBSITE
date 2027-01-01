/* PSL PLAYER WAIVER
   Opened from the team's link (/waiver#key), which captains find on their roster page. Each player signs once. */
(function () {
  "use strict";
  var KEY = "pslWaiver", box = document.getElementById("waiver"), key = "", data = null;
  var $ = function (s) { return box.querySelector(s); };
  function esc(v) { return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function call(method, body) {
    return fetch("api/waiver", { method: method, cache: "no-store", headers: { "Content-Type": "application/json", Authorization: "Waiver " + key }, body: body ? JSON.stringify(body) : undefined }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok) { var e = new Error(d.error || "Something went wrong. Please try again."); e.changed = d.changed; throw e; } return d; });
    }, function () { throw new Error("We could not reach PSL. Check your connection and try again."); });
  }
  // one paragraph per line; "Heading: text" gets a bold heading
  function words(t) { return t.split(/\n+/).filter(Boolean).map(function (p) { var m = p.match(/^([^:.]{3,45}):\s+(.+)$/); return "<p>" + (m ? "<strong>" + esc(m[1]) + ".</strong> " + esc(m[2]) : esc(p)) + "</p>"; }).join(""); }
  function stop(t) { box.innerHTML = '<div class="empty">' + esc(t) + "</div>"; }

  function form() {
    var d = data, left = d.players.filter(function (p) { return !p.signed; });
    document.getElementById("wSub").textContent = d.team + ", " + d.division + " division, " + d.event;
    box.innerHTML = '<form class="form-card w-form" novalidate><h2>1. Who is playing?</h2><div class="form-group"><label for="wWho">Find your name on the ' + esc(d.team) + ' roster</label><select id="wWho"><option value="">Choose your name</option>' +
      d.players.map(function (p) { return '<option value="' + esc(p.name) + '"' + (p.signed ? " disabled" : "") + ">" + esc(p.name) + (p.signed ? " (signed)" : "") + "</option>"; }).join("") + '<option value="+">My name is not on the list</option></select>' + (d.players.length && !left.length ? "<small>Everyone on this roster has signed.</small>" : "") + "</div>" +
      '<div class="form-group" id="wNameBox" hidden><label for="wName">Player\'s full name</label><input id="wName" type="text" maxlength="60" autocomplete="name"><small>Tell your captain too, so you are added to the roster.</small></div>' +
      '<fieldset class="form-group"><legend>How old is the player?</legend><div class="choice-row"><label><input type="radio" name="age" value="adult"> 18 or older</label><label><input type="radio" name="age" value="minor"> Under 18</label></div></fieldset>' +
      '<div class="form-group w-guard" id="wGuardBox" hidden><label for="wGuard">Parent or legal guardian\'s full name</label><input id="wGuard" type="text" maxlength="60" autocomplete="name"><small>The parent or guardian must read and sign this themselves.</small></div>' +
      '<div class="form-row"><div class="form-group"><label for="wEmail">Email <span class="w-whose"></span></label><input id="wEmail" type="email" maxlength="100" autocomplete="email"></div><div class="form-group"><label for="wPhone">Phone <span class="w-whose"></span></label><input id="wPhone" type="tel" maxlength="30" autocomplete="tel"></div></div>' +
      '<h2>2. Read and agree</h2><h3>Waiver and media permission</h3><div class="w-text" tabindex="0" role="region" aria-label="Waiver and media permission">' + words(d.waiver) + '</div><label class="terms"><input type="checkbox" id="wOk1"><span>I have read and agree to the waiver and media permission.</span></label>' +
      '<h3>Terms and conditions</h3><div class="w-text" tabindex="0" role="region" aria-label="Terms and conditions">' + words(d.terms) + '</div><label class="terms"><input type="checkbox" id="wOk2"><span>I have read and agree to the terms and conditions.</span></label>' +
      '<h2>3. Sign</h2><div class="form-group"><label for="wSign" id="wSignL">Type your full name as your signature</label><input id="wSign" class="w-sign" type="text" maxlength="60" autocomplete="off"><small>Today, ' + new Date().toLocaleDateString("en-CA", { month: "long", day: "numeric", year: "numeric" }) + ". Typing your name here counts as your signature.</small></div>" +
      '<p class="cap-msg err" id="wMsg" role="alert"></p><button class="btn btn-block" type="submit">Sign waiver</button><p class="form-note">Only PSL sees your contact details. Your captain and teammates with this link see only your name and whether you have signed.</p></form>';
    var f = $("form"), minor = function () { var a = f.querySelector("[name=age]:checked"); return a ? a.value === "minor" : null; };
    f.addEventListener("change", function () {
      $("#wNameBox").hidden = $("#wWho").value !== "+"; $("#wGuardBox").hidden = !minor();
      box.querySelectorAll(".w-whose").forEach(function (s) { s.textContent = minor() ? "(parent or guardian)" : ""; });
      $("#wSignL").textContent = minor() ? "Parent or guardian: type your full name as your signature" : "Type your full name as your signature";
    });
    f.addEventListener("submit", function (e) {
      e.preventDefault();
      var who = $("#wWho").value, name = who === "+" ? $("#wName").value : who, btn = $("button[type=submit]");
      var fail = function (t, el) { $("#wMsg").textContent = t; if (el) $(el).focus(); };
      if (!name.trim()) return fail("Please choose your name.", who === "+" ? "#wName" : "#wWho");
      if (minor() === null) return fail("Please choose whether the player is 18 or older.");
      fail(""); btn.disabled = true;
      call("POST", { name: name, minor: minor(), guardian: $("#wGuard").value, email: $("#wEmail").value, phone: $("#wPhone").value, agreeWaiver: $("#wOk1").checked, agreeTerms: $("#wOk2").checked, signature: $("#wSign").value, doc: data.doc }).then(done).catch(function (err) {
        btn.disabled = false; fail(err.message);
        if (err.changed) load(err.message);
      });
    });
  }
  function done(r) {
    box.innerHTML = '<div class="form-card w-done"><h2>Signed. Thank you, ' + esc(r.name) + '!</h2><p>Your waiver for <strong>' + esc(r.team) + "</strong> in <strong>" + esc(r.event) + "</strong> is saved.</p><p class=\"form-note\">" + new Date(r.time).toLocaleString("en-CA", { dateStyle: "long", timeStyle: "short" }) + "<br>Confirmation number: " + esc(r.id.toUpperCase()) + '<br>Take a screenshot if you want a copy.</p><button class="btn btn-outline" type="button">Sign for another player</button></div>';
    $("button").addEventListener("click", function () { load(); });
    window.scrollTo({ top: 0 });
  }
  function load(note) { return call("GET").then(function (d) { data = d; form(); if (note) { $("#wMsg").textContent = note; } }).catch(function (e) { stop(e.message); }); }
  function start() {
    var m = location.hash.match(/^#([a-f0-9]{32})$/);
    if (m) { key = m[1]; try { sessionStorage.setItem(KEY, key); } catch (e) { /* storage blocked */ } }
    else try { key = sessionStorage.getItem(KEY) || ""; } catch (e) { key = ""; }
    key ? load() : stop("Please open the waiver link that your captain sent you.");
  }
  window.addEventListener("hashchange", start);
  start();
})();
