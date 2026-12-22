/* PSL NEWS - posts are written in the admin page (News tab) and loaded from the server. */
(function () {
  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; });
  }
  function day(iso) { return new Date(iso + "T12:00:00Z").toLocaleDateString("en-CA", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }); }
  function load() { return fetch("api/news", { cache: "no-store" }).then(function (r) { if (!r.ok) throw new Error(); return r.json(); }).then(function (d) { return d.news; }); }
  function row(n) {
    var short = n.body.replace(/\s+/g, " ");
    if (short.length > 170) short = short.slice(0, 170).replace(/\s\S*$/, "") + "\u2026";
    return '<a class="story' + (n.images.length ? "" : " no-image") + '" href="/news?id=' + n.id + '">' + (n.images.length ? '<img src="' + esc(n.images[0]) + '" alt="" loading="lazy">' : "") +
      "<div><h3>" + esc(n.title) + "</h3><p>" + esc(short) + "</p><time>" + day(n.date) + "</time></div></a>";
  }
  // blank lines make paragraphs, web addresses become links
  function body(t) {
    return t.split(/\n\s*\n/).map(function (p) {
      return "<p>" + esc(p.trim()).replace(/\n/g, "<br>").replace(/https?:\/\/[^\s<]+[^\s<.,;:!?)]/g, function (u) { return '<a class="yellow" href="' + u + '" target="_blank" rel="noopener">' + u + "</a>"; }) + "</p>";
    }).join("");
  }
  window.PSLNews = {
    load: load, row: row,
    page: function (el) {
      var id = new URLSearchParams(location.search).get("id");
      load().then(function (list) {
        var n = id && list.filter(function (x) { return x.id === id; })[0];
        if (id && !n) { el.innerHTML = '<h1>News</h1><div class="empty">This post is no longer here. <a class="yellow" href="/news">See all news</a></div>'; return; }
        if (!n) { el.innerHTML = '<h1>News</h1><div class="stories">' + (list.map(row).join("") || '<div class="empty">No news yet.</div>') + "</div>"; return; }
        document.title = n.title + " | PSL";
        el.innerHTML = '<article class="post"><h1>' + esc(n.title) + "</h1><time>" + day(n.date) + "</time>" + (n.images[0] ? '<img class="cover" src="' + esc(n.images[0]) + '" alt="">' : "") +
          '<div class="post-body">' + body(n.body) + "</div>" + (n.images.length > 1 ? '<div class="post-images">' + n.images.slice(1).map(function (u) { return '<a href="' + esc(u) + '" target="_blank"><img src="' + esc(u) + '" alt="" loading="lazy"></a>'; }).join("") + "</div>" : "") +
          '</article><div class="block-more"><a class="btn btn-outline" href="/news">All news</a></div>';
      }).catch(function () { el.innerHTML = '<h1>News</h1><div class="empty">News could not be loaded. Reload the page to try again.</div>'; });
    }
  };
})();
