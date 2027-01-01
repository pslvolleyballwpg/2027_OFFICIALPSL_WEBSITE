/* =====================================================
   PSL LIVE  -  loads scores from the server and draws the public
   schedule, bracket and standings tables. Needs psl-core.js first.
   ===================================================== */
(function () {
  const Core = window.PSLCore;
  const POLL_MS = 30000;
  const listeners = [];
  const Live = { state: { results: {}, names: {}, rosters: {}, updated: 0, event: null }, online: false, Core: Core };

  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  Live.esc = esc;

  // official name if one was entered, otherwise the original label (AM1, AW3 ...)
  Live.nameOf = function (code) {
    if (!code) return "";
    return Live.state.names[code] || code;
  };
  // name + small original code underneath when renamed
  Live.teamHtml = function (code) {
    if (!code) return "";
    const n = Live.state.names[code];
    return n && Core.isBuiltin(Live.state) ? esc(n) + "<small>" + esc(code) + "</small>" : esc(n || code);
  };

  function setStatus(ok) {
    Live.online = ok;
    document.querySelectorAll("[data-live-status]").forEach(function (el) {
      el.classList.toggle("offline", !ok);
      el.textContent = ok
        ? "Live · updates automatically · last change " + (Live.state.updated ? new Date(Live.state.updated).toLocaleString() : "none yet")
        : "Scores are unavailable right now. Showing the schedule only; this page will retry automatically.";
    });
  }

  Live.apply = function (data) {
    Live.state = { results: data.results || {}, names: data.names || {}, rosters: data.rosters || {}, updated: data.updated || 0, event: data.event || null, logos: data.logos || {} };
    setStatus(true);
    listeners.forEach(function (fn) { fn(Live.state); });
  };

  Live.refresh = function () {
    return fetch("api/state", { cache: "no-store" })
      .then(function (r) { if (!r.ok) throw new Error("bad status"); return r.json(); })
      .then(Live.apply)
      .catch(function () { setStatus(false); listeners.forEach(function (fn) { fn(Live.state); }); });
  };

  // register a redraw function; it runs now and after every refresh
  Live.onUpdate = function (fn) { listeners.push(fn); };
  Live.start = function () {
    Live.refresh();
    setInterval(function () { if (!document.hidden) Live.refresh(); }, POLL_MS);
    document.addEventListener("visibilitychange", function () { if (!document.hidden) Live.refresh(); });
  };

  // ---------- small renderers ----------
  const MARK_COLORS = ["#131316", "#d6a936", "#131316", "#7a5810", "#131316", "#d6a936", "#d6a936", "#45454b"];
  // these match .mark.m0 to .m7 in styles.css
  function markIndex(code) {
    const n = Number(String(code).replace(/\D/g, "")) || 0;
    return (n + String(code).charCodeAt(0) * 3) % MARK_COLORS.length;
  }
  // link to a team's page (inside a past event, to that event's version of it)
  Live.teamUrl = function (code) { return "/team?t=" + encodeURIComponent(code) + (Live.pastId ? "&event=" + encodeURIComponent(Live.pastId) : ""); };
  // round badge with the team's initials, or the team's logo when it has one
  Live.mark = function (code) {
    const logo = (Live.state.logos || {})[code];
    if (logo) return '<span class="mark logo" aria-hidden="true"><img src="' + esc(logo) + '" alt="" loading="lazy"></span>';
    const name = Live.state.names[code];
    const text = name ? name.split(/\s+/).filter(Boolean).slice(0, 2).map(function (w) { return Array.from(w)[0]; }).join("").toUpperCase() : String(code).slice(0, 1) + String(code).slice(2);
    return '<span class="mark m' + markIndex(code) + '" aria-hidden="true">' + esc(text) + "</span>";
  };
  function teamInCell(code) {
    return '<a class="team-cell-in" href="' + esc(Live.teamUrl(code)) + '">' + Live.mark(code) + "<span>" + esc(Live.nameOf(code)) + "</span></a>";
  }
  function table(head, rows, cls) {
    return '<div class="table-scroll"><table class="' + (cls || "") + '"><thead><tr>' +
      head.map(function (h) { return "<th>" + h + "</th>"; }).join("") +
      "</tr></thead><tbody>" + rows.join("") + "</tbody></table></div>";
  }

  // One match. m = {left, right, home, away, outcome, live, foot, warn}; home/away = {code, label}
  Live.matchCard = function (m) {
    const o = m.outcome && m.outcome.played ? m.outcome : null;
    function side(s, key) {
      const other = key === "h" ? "a" : "h";
      const team = s.code
        ? '<a class="match-team" href="' + esc(Live.teamUrl(s.code)) + '">' + Live.mark(s.code) + "<span>" + esc(Live.nameOf(s.code)) + "</span></a>"
        : '<span class="match-team tbd"><span>' + esc(s.label || "To be decided") + "</span></span>";
      const score = !o ? "" : o.sets.map(function (x) {
        return '<span class="match-set' + (x[key] > x[other] ? " won" : "") + '">' + x[key] + "</span>";
      }).join("") + '<span class="match-total">' + (key === "h" ? o.hs : o.as) + "</span>";
      return '<div class="match-side' + (o && o.winner === key.toUpperCase() ? " win" : "") + '">' + team + score + "</div>";
    }
    return '<article class="match' + (o && o.sets.length > 3 ? " five" : "") + (m.live ? " is-live" : "") + '"><header class="match-top"><span>' + (m.live ? '<span class="live">Live</span> ' : "") + esc(m.left) + "</span><span>" + esc(m.right) + "</span></header>" +
      side(m.home, "h") + side(m.away, "a") +
      (m.foot ? '<p class="match-foot' + (m.warn ? " warn" : "") + '">' + esc(m.foot) + "</p>" : "") + "</article>";
  };

  // a game from Core.games() as a card
  Live.gameCard = function (g, opt) {
    opt = opt || {};
    const time = Core.clock(g.min), builtin = Core.isBuiltin(Live.state);
    const where = [g.court, builtin ? "" : g.location].filter(Boolean).join(", ");
    const by = g.official ? "Officials: " + Live.nameOf(g.official) : "";
    return Live.matchCard({
      left: (opt.date ? Core.dateLabel(g.date).replace(/^\w+,? /, "").replace(".", "") + ", " : "") + time,
      right: opt.date ? [g.group, g.detail.toLowerCase()].filter(function (x, i, l) { return x && x.toLowerCase() !== (l[0] || "").toLowerCase() || (i === 0 && x); }).join(", ") : g.stage === "REG" ? (builtin ? "" : g.group) || (builtin ? g.court : "") : "Game " + g.num,
      home: g.home, away: g.away, outcome: g.stale ? null : g.outcome, live: opt.live, warn: g.stale,
      foot: g.stale ? "Score is being corrected" : [builtin && g.stage === "REG" && !opt.date ? "" : where, g.stage === "REG" || opt.date ? "" : g.detail, builtin ? "" : g.best === 1 ? "1 set" : "Best of " + g.best, opt.date ? "" : by].filter(Boolean).join(". ")
    });
  };
  function grid(list, opt) { return '<div class="match-grid">' + list.map(function (g) { return Live.gameCard(g, opt); }).join("") + "</div>"; }
  function groupBy(list, key) {
    const out = [], at = {};
    list.forEach(function (g) { const k = key(g); if (!at[k]) out.push(at[k] = { key: k, list: [] }); at[k].list.push(g); });
    return out;
  }

  // ---------- TEAM TILES (one division) ----------
  Live.renderTeams = function (el, div, detail) {
    const teams = Core.teamsOf(Live.state, div);
    el.innerHTML = teams.length ? teams.map(function (t) {
      const n = (Live.state.rosters[t.code] || []).length;
      const info = [t.pool ? (t.pool.length < 3 ? "Pool " : "") + t.pool : "", n ? n + (n === 1 ? " player" : " players") : ""].filter(Boolean).join(", ");
      return '<a class="team-tile" href="' + esc(Live.teamUrl(t.code)) + '">' + Live.mark(t.code) + "<span><strong>" + esc(Live.nameOf(t.code)) + "</strong>" +
        (detail && info ? "<small>" + esc(info) + "</small>" : "") + "</span></a>";
    }).join("") : '<div class="empty">Teams will be announced soon.</div>';
  };

  // ---------- SCHEDULE (one division): pools for the built-in tournament, dates for everything else ----------
  Live.renderDay1 = function (el, div) {
    const list = Core.games(Live.state, div).filter(function (g) { return g.stage === "REG"; });
    const builtin = Core.isBuiltin(Live.state);
    const groups = groupBy(list, function (g) { return builtin ? g.group : g.date; });
    if (builtin) groups.sort(function (a, b) { return a.key.localeCompare(b.key); });
    el.innerHTML = groups.length ? groups.map(function (x) {
      return '<h2 class="pool-title">' + esc(builtin ? x.key : Core.dateLabel(x.key, true)) + "</h2>" + grid(x.list);
    }).join("") : '<div class="empty">The schedule has not been posted yet.</div>';
  };
  // matches for one team (used by the team lookup)
  Live.gamesForTeam = function (code) {
    return Core.games(Live.state, Core.divOf(Live.state, code)).filter(function (g) { return g.home.code === code || g.away.code === code || g.official === code; });
  };

  // ---------- PLAYOFFS (one division) ----------
  function championHtml(label, code) {
    return '<div class="champion">' + Live.mark(code) + "<div><small>" + esc((label ? label + " champions" : "Champions")) + "</small><strong>" + esc(Live.nameOf(code)) + "</strong></div></div>";
  }
  Live.renderDay2 = function (el, div) {
    const list = Core.games(Live.state, div).filter(function (g) { return g.stage !== "REG"; });
    const champs = Core.champions(Live.state, div);
    const groups = groupBy(list, function (g) { return g.group; });
    if (Core.isBuiltin(Live.state)) groups.sort(function (a, b) { return a.key.localeCompare(b.key); });
    const waiting = !Core.day1Standings(Live.state, div).complete && list.some(function (g) { return /seed|standings/i.test((g.home.label || "") + (g.away.label || "")); });
    el.innerHTML = groups.length ? (waiting ? '<p class="rule-note">Places from the standings fill in once every regular match in this division has a score.</p>' : "") + groups.map(function (x) {
      const won = champs.filter(function (c) { return c.code && c.label === x.key; });
      const many = groupBy(x.list, function (g) { return g.date; });
      return '<h2 class="pool-title">' + esc(x.key || "Playoffs") + "</h2>" + won.map(function (c) { return championHtml(c.label, c.code); }).join("") +
        many.map(function (d) { return (Core.isBuiltin(Live.state) ? "" : '<h3 class="date-title">' + esc(Core.dateLabel(d.key, true)) + "</h3>") + grid(d.list); }).join("");
    }).join("") : '<div class="empty">Playoff games have not been posted yet.</div>';
  };

  // ---------- STANDINGS (one division) ----------
  function cells(list) { return list.map(function (c) { return '<td class="num' + (c[1] ? " strong" : "") + '">' + c[0] + "</td>"; }).join(""); } // [value, used for ranking]
  function standingRows(list, withLevel, div, noPool) {
    return list.map(function (r) {
      const lvl = withLevel && Core.isBuiltin(Live.state) ? Core.LEVEL_LABEL[r.rank <= Core.LEVEL_OFFSET[div].INTER ? "COMP" : "INTER"] : null;
      return '<tr><td class="rank">' + (withLevel ? r.rank : r.poolRank) + '</td><td class="name">' + teamInCell(r.code) + "</td>" +
        (withLevel ? (noPool ? "" : "<td>" + esc(r.pool) + "</td>") + (lvl ? "<td>" + lvl + "</td>" : "") : "") +
        (Core.isLeague(Live.state)
          ? cells([[r.GP], [r.W, 1], [r.L], [r.SW], [r.SL], [Core.formatRatio(r.SR), 1], [r.PW], [r.PL], [Core.formatRatio(r.PR), 1]])
          : cells([[r.GP], [r.W], [r.L], [r.SW, 1], [r.SL], [r.PW], [r.PL], [Core.formatRatio(r.PR), 1]])) + "</tr>";
    }).join("");
  }
  Live.podium = function (st) {
    if (!st.played) return "";
    return '<div class="podium">' + st.combined.slice(0, 3).map(function (r) {
      return '<a href="' + esc(Live.teamUrl(r.code)) + '" style="--c:' + MARK_COLORS[markIndex(r.code)] + '">' + Live.mark(r.code) + "<strong>" + esc(Live.nameOf(r.code)) + "</strong><b>" + r.rank + "</b></a>";
    }).join("") + "</div>";
  };
  // short table for the home page
  Live.renderTop = function (el, div, count) {
    const st = Core.day1Standings(Live.state, div);
    const noPool = !Object.keys(st.pools).some(Boolean);
    el.innerHTML = Live.podium(st) + '<div class="sheet">' + table(["Rank", "Team"].concat(noPool ? [] : ["Pool"], Core.isLeague(Live.state) ? ["Won", "Lost", "Sets", "Set ratio", "Point ratio"] : ["Won", "Lost", "Sets", "Point ratio"]),
      st.combined.slice(0, count).map(function (r) {
        return '<tr><td class="rank">' + r.rank + '</td><td class="name">' + teamInCell(r.code) + "</td>" + (noPool ? "" : "<td>" + esc(r.pool) + "</td>") + '<td class="num">' + r.W + '</td><td class="num">' + r.L +
          '</td><td class="num">' + r.SW + "&ndash;" + r.SL + "</td>" + (Core.isLeague(Live.state) ? '<td class="num strong">' + Core.formatRatio(r.SR) + "</td>" : "") + '<td class="num strong">' + Core.formatRatio(r.PR) + "</td></tr>";
      }), "standings-table") + "</div>";
  };

  Live.renderStandings = function (el, div) {
    const st = Core.day1Standings(Live.state, div), builtin = Core.isBuiltin(Live.state);
    const noPool = !Object.keys(st.pools).some(Boolean), league = Core.isLeague(Live.state), stats = league ? ["GP", "W", "L", "SW", "SL", "SR", "PW", "PL", "PR"] : ["GP", "W", "L", "SW", "SL", "PW", "PL", "PR"];
    if (!st.combined.length) { el.innerHTML = '<div class="empty">Standings appear once teams are added.</div>'; return; }
    let html = "";
    const champs = Core.champions(Live.state, div).filter(function (c) { return c.code; }).map(function (c) { return championHtml(c.label, c.code); }).join("");
    if (champs) html += '<h2 class="pool-title">Champions</h2><div class="champ-grid">' + champs + "</div>";
    html += '<h2 class="pool-title">Combined rankings</h2><p class="progress">' + st.played + " of " + st.total + (builtin ? " Day 1" : "") + " matches scored" +
      (st.complete && builtin ? ". Day 2 seeding is set." : ".") + "</p>" + Live.podium(st) +
      '<div class="sheet">' + table(["Rank", "Team"].concat(noPool ? [] : ["Pool"], builtin ? ["Day 2 level"] : [], stats), [standingRows(st.combined, true, div, noPool)], "standings-table") + "</div>" +
      '<p class="rule-note">' + esc(league ? Core.LEAGUE_RULES : Core.RANK_RULES) + " SW/SL = sets won/lost, PW/PL = points won/lost, GP = games played.</p>";
    const pools = Object.keys(st.pools).filter(Boolean).sort();
    if (pools.length > 1) html += '<div class="pool-grid fit">' + pools.map(function (p) {
      return '<div><h2 class="pool-title">' + (p.length < 3 ? "Pool " : "") + esc(p) + '</h2><div class="sheet">' + table(["Rank", "Team"].concat(stats), [standingRows(st.pools[p], false, div)], "standings-table") + "</div></div>";
    }).join("") + "</div>";
    el.innerHTML = html;
  };

  window.PSLLive = Live;
})();
