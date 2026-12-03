/* PSL shared behaviour: mobile menu, active nav link, tabs, FAQ, footer year */
document.addEventListener("DOMContentLoaded", function () {
  // MOBILE MENU
  const menu = document.getElementById("menuButton");
  const links = document.getElementById("navLinks");
  if (menu && links) {
    menu.addEventListener("click", function () {
      const open = links.classList.toggle("open");
      menu.setAttribute("aria-expanded", String(open));
      menu.textContent = open ? "✕" : "☰";
    });
    links.querySelectorAll("a").forEach(function (a) {
      a.addEventListener("click", function () {
        links.classList.remove("open");
        menu.setAttribute("aria-expanded", "false");
        menu.textContent = "☰";
      });
    });
  }

  // ACTIVE NAV LINK (works with clean URLs like /schedule and with .html files; schedule + day 2 share "Schedule")
  function pageName(path) {
    let p = (path.split("/").pop() || "index").toLowerCase().replace(/\.html$/, "");
    if (p === "day2") p = "schedule";
    if (p === "team") p = "teams";
    return p || "index";
  }
  const page = pageName(location.pathname);
  document.querySelectorAll(".nav-links a").forEach(function (a) {
    a.classList.toggle("active", pageName(a.getAttribute("href")) === page);
  });
  document.querySelectorAll(".nav-dropdown").forEach(function (group) {
    const toggle = group.querySelector(".nav-drop-toggle");
    toggle.classList.toggle("active", !!group.querySelector("a.active"));
    // tap/click opens the menu on touch screens and for keyboard users
    toggle.addEventListener("click", function () {
      const open = group.classList.toggle("open");
      toggle.setAttribute("aria-expanded", String(open));
    });
  });
  document.addEventListener("click", function (e) {
    document.querySelectorAll(".nav-dropdown.open").forEach(function (g) {
      if (!g.contains(e.target)) g.classList.remove("open");
    });
  });

  // DIVISION / PANEL TABS  (<button class="tab" data-target="id">)
  document.querySelectorAll(".tabs").forEach(function (group) {
    const tabs = group.querySelectorAll(".tab");
    tabs.forEach(function (tab) {
      tab.addEventListener("click", function () {
        tabs.forEach(function (t) { t.classList.remove("active"); });
        tab.classList.add("active");
        document.querySelectorAll(".panel").forEach(function (p) {
          p.classList.toggle("active", p.id === tab.dataset.target);
        });
      });
    });
  });

  // FAQ ACCORDION
  document.querySelectorAll(".faq-question").forEach(function (button) {
    button.addEventListener("click", function () {
      const item = button.parentElement;
      const wasOpen = item.classList.contains("open");
      document.querySelectorAll(".faq-item").forEach(function (f) {
        f.classList.remove("open");
        f.querySelector("span").textContent = "+";
      });
      if (!wasOpen) {
        item.classList.add("open");
        button.querySelector("span").textContent = "−";
      }
    });
  });

  // FOOTER YEAR
  document.querySelectorAll("[data-year]").forEach(function (el) {
    el.textContent = new Date().getFullYear();
  });
});
