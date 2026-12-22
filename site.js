/* PSL shared behaviour: tabs, FAQ, footer year (menu and division switch are in theme.js) */
document.addEventListener("DOMContentLoaded", function () {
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
