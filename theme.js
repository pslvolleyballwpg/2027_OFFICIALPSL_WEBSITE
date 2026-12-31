/* PSL theme: top menu, active links and the Men / Women division switch.
   Loaded in the <head> of every page.

   Put <div data-division-switch></div> anywhere to show the switch. All switches on a page
   stay in step, and the choice is remembered on the next page. Link straight to a division
   with ?div=men or ?div=women. */
(function () {
  "use strict";
  // Written into each page by server.js: current event, tabs that are off, partners
  var SITE = window.PSL_SITE || { off: [], partners: [], news: 0, past: 0 };
  var PATHS = { teams: ["/teams"], schedule: ["/schedule", "/day2"], standings: ["/standings"], news: ["/news"], rules: ["/rules"], event: ["/tournamentpage"],
    past: ["/past-events"], programs: ["/programs"], gallery: ["/gallery"], about: ["/about"], contact: ["/contact"], register: ["/teamregistration"], freeagents: ["/freeagents"], captain: ["/captain"] };
  var off = SITE.off.slice();
  if (!SITE.news) off.push("news");   // nothing to show yet
  if (!SITE.past) off.push("past");
  if (!SITE.captain) off.push("captain"); // no roster deadline set
  var hide = [];
  off.forEach(function (k) {
    (PATHS[k] || []).forEach(function (p) {
      var a = ["=\"" + p + "\"", "^=\"" + p + "#\"", "^=\"" + p + "?\""].map(function (m) { return "a[href" + m + "]"; });
      a.forEach(function (sel) {
        [".comp-links ", ".site-nav ", ".site-panel ", ".reg-menu ", ".phase-tabs ", ".button-row ", ".block-more ", ".stories ", ".cta-box "].forEach(function (area) { hide.push(area + sel); });
        hide.push(".foot-grid li:has(> " + sel + ")");
      });
    });
  });
  if (off.indexOf("register") > -1 && off.indexOf("freeagents") > -1 && off.indexOf("captain") > -1) hide.push(".reg-drop");
  if (SITE.event && !SITE.event.playoffs) hide.push('.phase-tabs a[href="/day2"]');
  if (hide.length) { var st = document.createElement("style"); st.textContent = hide.map(function (h) { return h + "{display:none!important}"; }).join(""); document.head.appendChild(st); }
  var KEY = "pslDivision", listeners = [];
  var param = (new URLSearchParams(location.search).get("div") || "").toLowerCase();
  var current = /^w/.test(param) ? "W" : /^m/.test(param) ? "M" : null;
  if (!current) { try { current = localStorage.getItem(KEY); } catch (e) { /* storage blocked */ } }
  if (current !== "W") current = "M";

  function paint() {
    document.querySelectorAll("[data-division-switch] button").forEach(function (b) {
      var on = b.dataset.div === current;
      b.setAttribute("aria-checked", String(on));
      b.tabIndex = on ? 0 : -1;
    });
    if (document.querySelector("[data-division-switch]")) {
      ["mens", "womens"].forEach(function (id) {
        var p = document.getElementById(id);
        if (p) p.classList.toggle("active", (id === "mens") === (current === "M"));
      });
    }
  }
  function set(div) {
    if (div === current) return;
    current = div;
    try { localStorage.setItem(KEY, div); } catch (e) { /* storage blocked */ }
    var url = new URL(location.href);
    if (url.searchParams.has("div")) {
      url.searchParams.set("div", div === "W" ? "women" : "men");
      history.replaceState(null, "", url);
    }
    paint();
    listeners.forEach(function (fn) { fn(div); });
  }
  window.PSLDivision = {
    get: function () { return current; },
    set: set,
    onChange: function (fn) { listeners.push(fn); }
  };

  function pageName(path) {
    var p = (path.split("/").pop() || "index").toLowerCase().replace(/\.html$/, "");
    return p === "day2" ? "schedule" : p === "team" ? "teams" : p;
  }

  document.addEventListener("DOMContentLoaded", function () {
    // division switches
    document.querySelectorAll("[data-division-switch]").forEach(function (el) {
      el.className = "division-switch";
      el.setAttribute("role", "radiogroup");
      el.setAttribute("aria-label", "Division");
      el.innerHTML = '<button type="button" role="radio" data-div="M">Men</button><button type="button" role="radio" data-div="W">Women</button>';
      el.addEventListener("click", function (e) {
        var b = e.target.closest("button");
        if (b) set(b.dataset.div);
      });
      el.addEventListener("keydown", function (e) {
        if (!/^Arrow/.test(e.key)) return;
        e.preventDefault();
        set(current === "M" ? "W" : "M");
        el.querySelector('[aria-checked="true"]').focus();
      });
    });
    paint();

    // active links
    var page = pageName(location.pathname);
    if (document.getElementById("adminTabs")) document.body.classList.add("admin-page");
    document.querySelectorAll(".comp-links a, .site-nav a, .site-panel a").forEach(function (a) {
      if (pageName(a.getAttribute("href")) === page) {
        a.classList.add("active");
        a.setAttribute("aria-current", "page");
        var row = a.closest(".comp-links");
        if (row) row.scrollLeft = a.offsetLeft - row.offsetLeft - 20;
      }
    });

    // menus
    var menu = document.querySelector(".menu-toggle"), panel = document.getElementById("sitePanel");
    if (menu && panel) menu.addEventListener("click", function () {
      panel.hidden = !panel.hidden;
      menu.setAttribute("aria-expanded", String(!panel.hidden));
    });
    var drop = document.querySelector(".reg-drop"), toggle = document.querySelector(".reg-toggle");
    function openDrop(open) { drop.classList.toggle("open", open); toggle.setAttribute("aria-expanded", String(open)); }
    if (drop && toggle) {
      toggle.addEventListener("click", function () { openDrop(!drop.classList.contains("open")); });
      document.addEventListener("click", function (e) { if (!drop.contains(e.target)) openDrop(false); });
      document.addEventListener("keydown", function (e) { if (e.key === "Escape") openDrop(false); });
    }

    // tab names follow the kind of event
    if (SITE.event && !SITE.event.builtin) {
      document.querySelectorAll(".phase-tabs a").forEach(function (a) {
        if (a.getAttribute("href") === "/schedule") a.textContent = "Schedule";
        if (a.getAttribute("href") === "/day2") a.textContent = "Playoffs";
      });
    }
    // partners above the footer links
    var foot = document.querySelector(".site-footer .container");
    if (foot && SITE.partners.length) {
      var box = document.createElement("section");
      box.className = "partners";
      box.innerHTML = "<h2>Official partners</h2><ul></ul>";
      SITE.partners.forEach(function (p) {
        var li = document.createElement("li"), img = document.createElement("img"), wrap = li;
        img.src = p.logo; img.alt = p.name;
        // wide logos get less height so every logo looks about the same size
        img.onload = function () { var r = img.naturalWidth / img.naturalHeight; img.style.height = Math.round(Math.max(22, Math.min(72, Math.sqrt(5200 / r)))) + "px"; };
        if (p.url) { wrap = document.createElement("a"); wrap.href = p.url; wrap.target = "_blank"; wrap.rel = "noopener"; li.appendChild(wrap); }
        wrap.appendChild(img);
        box.querySelector("ul").appendChild(li);
      });
      foot.insertBefore(box, foot.firstChild);
    }
    document.querySelectorAll("[data-year]").forEach(function (el) { el.textContent = new Date().getFullYear(); });
  });
})();
