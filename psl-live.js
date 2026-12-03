/* =====================================================
   PSL LIVE  -  loads scores from the server and draws the public
   schedule, bracket and standings tables. Needs psl-core.js first.
   ===================================================== */
(function () {
  const Core = window.PSLCore;
  const POLL_MS = 30000;
  const listeners = [];
  const Live = { state: { results: {}, names: {}, rosters: {}, updated: 0 }, online: false, Core: Core };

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
    return n ? esc(n) + "<small>" + esc(code) + "</small>" : esc(code);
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
    Live.state = { results: data.results || {}, names: data.names || {}, rosters: data.rosters || {}, updated: data.updated || 0 };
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
  function scoreCell(o) {
    if (!o || !o.played) return '<td class="score"><span class="pending">&ndash;</span></td>';
    return '<td class="score">' + o.hs + " &ndash; " + o.as + "<small>" + esc(Core.resultText(o)) + "</small></td>";
  }
  function teamCell(code, winner) {
    return '<td class="team' + (winner ? " win" : "") + '">' + Live.teamHtml(code) + "</td>";
  }
  function table(head, rows, cls) {
    return '<div class="table-scroll"><table class="' + (cls || "") + '"><thead><tr>' +
      head.map(function (h) { return "<th>" + h + "</th>"; }).join("") +
      "</tr></thead><tbody>" + rows.join("") + "</tbody></table></div>";
  }

  // ---------- DAY 1 SCHEDULE (one division) ----------
  Live.renderDay1 = function (el, div) {
    const pools = {};
    Core.DAY1.filter(function (m) { return m.div === div; }).forEach(function (m) {
      (pools[m.pool] = pools[m.pool] || []).push(m);
    });
    el.innerHTML = Object.keys(pools).sort().map(function (p) {
      const games = pools[p].slice().sort(function (a, b) { return Core.timeValue(a.time) - Core.timeValue(b.time) || a.court.localeCompare(b.court); });
      const rows = games.map(function (m) {
        const o = Core.summarize((Live.state.results[m.id] || {}).sets);
        return '<tr data-home="' + m.home + '" data-away="' + m.away + '"><td class="time">' + m.time + '</td><td class="court">' + m.court + "</td>" +
          teamCell(m.home, o.winner === "H") + scoreCell(o) + teamCell(m.away, o.winner === "A") +
          "<td>" + esc(m.official === "VOLUNTEER" ? "Volunteer" : Live.nameOf(m.official)) + "</td></tr>";
      });
      return '<article class="pool-card"><div class="table-heading"><h3>Pool ' + p + "</h3><p>DAY 1 &middot; " + Core.DIV_LABEL[div].toUpperCase() + "</p></div>" +
        table(["Time", "Court", "Home", "Score", "Away", "Officials"], rows) + "</article>";
    }).join("");
  };

  // matches for one team (used by the team lookup)
  Live.day1ForTeam = function (code) {
    return Core.DAY1.filter(function (m) { return m.home === code || m.away === code || m.official === code; })
      .sort(function (a, b) { return Core.timeValue(a.time) - Core.timeValue(b.time); });
  };

  // ---------- DAY 2 BRACKET (one division, both levels) ----------
  Live.renderDay2 = function (el, div) {
    el.innerHTML = ["COMP", "INTER"].map(function (level) {
      const b = Core.day2Bracket(Live.state, div, level);
      const rows = b.matches.slice().sort(function (x, y) { return Core.timeValue(x.time) - Core.timeValue(y.time) || x.num - y.num; }).map(function (m) {
        const o = m.outcome;
        function side(s, win) {
          return s.code ? teamCell(s.code, win) : '<td class="team tbd">' + esc(s.label) + "</td>";
        }
        return '<tr class="' + (m.stale ? "stale" : "") + '"><td class="bracket">#' + m.num + "</td><td class=\"time\">" + m.time + "</td><td class=\"court\">" + m.court + "</td>" +
          '<td class="type">' + m.bracket + "</td>" +
          side(m.homeSide, o && o.winner === "H") + (m.stale ? '<td class="score"><span class="badge stale">Being corrected</span></td>' : scoreCell(o)) + side(m.awaySide, o && o.winner === "A") + "</tr>";
      });
      const champ = b.champion ? '<div class="champion"><span class="trophy">🏆</span><div><small>' + Core.LEVEL_LABEL[level] + " Champion</small><strong>" + esc(Live.nameOf(b.champion)) + "</strong></div></div>" : "";
      const note = b.day1Complete ? "" : '<p class="rule-note">Seeds are set from the combined Day 1 rankings once every Day 1 match in this division has a score.</p>';
      return '<h3 class="sub-heading">' + Core.LEVEL_LABEL[level] + " Bracket</h3>" + champ + note +
        '<article class="standings-block"><div class="table-heading"><h3>' + Core.DIV_LABEL[div] + " " + Core.LEVEL_LABEL[level] + "</h3><p>WINNERS, LOSERS &amp; FINALS</p></div>" +
        table(["Game", "Time", "Court", "Bracket", "Home", "Score", "Away"], rows) + "</article>";
    }).join("");
  };

  // ---------- STANDINGS (one division) ----------
  function standingRows(list, withLevel, div) {
    return list.map(function (r, i) {
      const lvl = withLevel ? (r.rank <= Core.LEVEL_OFFSET[div].INTER ? "COMP" : "INTER") : null;
      return '<tr><td class="rank">' + (withLevel ? r.rank : r.poolRank) + '</td><td class="name">' + Live.teamHtml(r.code) + "</td><td>" + r.pool + "</td>" +
        (withLevel ? "<td>" + Core.LEVEL_LABEL[lvl] + "</td>" : "") +
        '<td class="num">' + r.GP + '</td><td class="num">' + r.W + '</td><td class="num">' + r.L + "</td>" +
        '<td class="num strong">' + r.SW + '</td><td class="num">' + r.SL + '</td><td class="num">' + r.PW + '</td><td class="num">' + r.PL + '</td><td class="num strong">' + Core.formatRatio(r.PR) + "</td></tr>";
    }).join("");
  }

  Live.renderStandings = function (el, div) {
    const st = Core.day1Standings(Live.state, div);
    const head = ["#", "Team", "Pool", "Day 2 level", "GP", "W", "L", "SW", "SL", "PW", "PL", "PR"];
    const poolHead = ["#", "Team", "Pool", "GP", "W", "L", "SW", "SL", "PW", "PL", "PR"];
    let html = '<p class="progress"><strong>' + st.played + "</strong> of <strong>" + st.total + "</strong> Day 1 matches scored" +
      (st.complete ? " &middot; Day 2 seeding is set." : ".") + "</p>";
    html += '<article class="standings-block"><div class="table-heading"><h3>Combined Rankings</h3><p>ALL POOLS &middot; ' + Core.DIV_LABEL[div].toUpperCase() + "</p></div>" +
      table(head, [standingRows(st.combined, true, div)], "standings-table") + "</article>";
    html += '<p class="rule-note">' + esc(Core.RANK_RULES) + " SW/SL = sets won/lost &middot; PW/PL = points won/lost &middot; GP = games played.</p>";
    html += '<h3 class="sub-heading">Pool Standings</h3><div class="pool-grid fit">' + Object.keys(st.pools).sort().map(function (p) {
      return '<article class="pool-card"><div class="table-heading"><h3>Pool ' + p + "</h3><p>WITHIN-POOL RANK</p></div>" +
        table(poolHead, [standingRows(st.pools[p], false, div)], "standings-table") + "</article>";
    }).join("") + "</div>";

    const champs = ["COMP", "INTER"].map(function (level) {
      const b = Core.day2Bracket(Live.state, div, level);
      return b.champion ? '<div class="champion"><span class="trophy">🏆</span><div><small>' + Core.LEVEL_LABEL[level] + " Champion</small><strong>" + esc(Live.nameOf(b.champion)) + "</strong></div></div>" : "";
    }).join("");
    if (champs) html += '<h3 class="sub-heading">Day 2 Champions</h3><div class="champ-grid">' + champs + "</div>";
    el.innerHTML = html;
  };

  window.PSLLive = Live;
})();
