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

  // ACTIVE NAV LINK (matches the page file name; schedule + day 2 share "Schedule")
  let page = (location.pathname.split("/").pop() || "index.html").toLowerCase();
  if (page === "day2.html") page = "schedule.html";
  document.querySelectorAll(".nav-links a").forEach(function (a) {
    a.classList.toggle("active", a.getAttribute("href").toLowerCase() === page);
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
