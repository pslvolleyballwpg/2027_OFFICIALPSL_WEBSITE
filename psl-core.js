/* =====================================================
   PSL CORE  -  fixtures + scoring maths.
   Loaded by the browser (all pages) AND by server.js, so the
   schedule, standings and admin scoreboard always agree.
   ===================================================== */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PSLCore = factory();
})(typeof self !== "undefined" ? self : this, function () {

  // ---------- SETTINGS YOU MAY WANT TO CHANGE ----------
  const MAX_SETS = 5; // the longest match the site can store (best of 5)
  const RANK_RULES = "Ranked by sets won (SW), then point ratio (PR = PW ÷ PL), then head-to-head result between the tied teams.";
  const LEAGUE_RULES = "Ranked by games won (W), then set ratio (SR = SW ÷ SL), then point ratio (PR = PW ÷ PL), then head-to-head result between the tied teams.";
  function isLeague(state) { return !isBuiltin(state) && eventOf(state).type === "league"; }

  const DIV_LABEL = { M: "Men's", W: "Women's" };
  const LEVEL_LABEL = { COMP: "Competitive", INTER: "Intermediate" };
  // Day 2: overall Day 1 rank that Intermediate seed #1 starts at (men 9 + 1 = 10th, women 8 + 1 = 9th)
  const LEVEL_OFFSET = { M: { COMP: 0, INTER: 9 }, W: { COMP: 0, INTER: 8 } };

  // ---------- DAY 1 POOL PLAY ----------
  // [home, away, official]  -  team codes (AM1, AW3 ...) can be renamed in the admin page
  const DAY1_CFG = {
    M: {
      prefixes: ["AM", "BM", "CM"],
      courts: ["COURT 1", "COURT 3", "COURT 6"],
      times: ["8:30 AM","9:00 AM","10:00 AM","10:30 AM","11:00 AM","12:00 PM","12:30 PM","1:00 PM","1:30 PM","2:00 PM","2:30 PM","3:00 PM","3:30 PM","4:00 PM","4:30 PM"],
      fixtures: [
        [["AM1","AM6","AM4"],["AM4","AM5","AM2"],["AM2","AM3","AM5"],["AM6","AM4","AM3"],["AM1","AM2","AM6"],["AM5","AM3","AM1"],["AM4","AM2","AM5"],["AM5","AM6","AM3"],["AM1","AM3","AM6"],["AM6","AM2","AM1"],["AM1","AM4","AM2"],["AM1","AM5","AM4"],["AM3","AM6","AM5"],["AM2","AM5","AM3"],["AM3","AM4","AM2"]],
        [["BM1","BM6","BM4"],["BM4","BM5","BM2"],["BM2","BM3","BM5"],["BM6","BM4","BM3"],["BM1","BM2","BM6"],["BM5","BM3","BM1"],["BM4","BM2","BM5"],["BM5","BM6","BM3"],["BM1","BM3","BM6"],["BM6","BM2","BM1"],["BM1","BM4","BM2"],["BM1","BM5","BM4"],["BM3","BM6","BM5"],["BM2","BM5","BM3"],["BM3","BM4","BM2"]],
        [["CM1","CM6","CM4"],["CM4","CM5","CM2"],["CM2","CM3","CM5"],["CM6","CM4","CM3"],["CM1","CM2","CM6"],["CM5","CM3","CM1"],["CM4","CM2","CM5"],["CM5","CM6","CM3"],["CM1","CM3","CM6"],["CM6","CM2","CM1"],["CM1","CM4","CM2"],["CM1","CM5","CM4"],["CM3","CM6","CM5"],["CM2","CM5","CM3"],["CM3","CM4","CM2"]]
      ]
    },
    W: {
      prefixes: ["AW", "BW"],
      courts: ["COURT 2", "COURT 4", "COURT 5"],
      times: ["8:30 AM","9:10 AM","9:50 AM","10:30 AM","11:10 AM","11:50 AM","12:30 PM","1:10 PM","1:50 PM","2:30 PM","3:10 PM","3:50 PM","4:30 PM","5:10 PM"],
      fixtures: [
        [["AW1","AW8","AW2"],["AW2","AW3","AW5"],["AW7","AW5","AW3"],["AW1","AW5","AW6"],["AW3","AW6","AW1"],["AW1","AW4","AW3"],["AW3","AW4","AW1"],["AW7","AW8","AW4"],["AW7","AW1","AW6"],["AW6","AW1","AW7"],["AW7","AW3","AW6"],["AW6","AW4","AW3"],["AW8","AW2","VOLUNTEER"],null],
        [["BW1","BW8","BW7"],["BW7","BW5","BW1"],["AW8","AW6","AW4"],["AW8","AW4","AW7"],["AW2","AW7","AW8"],["BW8","BW7","BW2"],["AW6","AW2","AW5"],["AW3","AW5","AW2"],["AW4","AW5","AW8"],["BW3","BW6","BW1"],["BW8","BW4","BW5"],["AW2","AW5","AW7"],["BW2","BW5","VOLUNTEER"],null],
        [["BW2","BW3","BW6"],["BW6","BW4","BW2"],["BW8","BW6","BW3"],["BW2","BW7","BW8"],["BW1","BW5","BW2"],["BW3","BW4","BW5"],["BW6","BW2","BW3"],["BW1","BW4","BW6"],["BW5","BW3","BW4"],["BW8","BW2","BW7"],["BW1","BW7","BW6"],["BW1","BW6","BW8"],["BW7","BW3","BW4"],["BW5","BW4","VOLUNTEER"]]
      ]
    }
  };

  // ---------- DAY 2 BRACKETS ----------
  // [game #, court, bracket, time, home, away]
  // A plain number = overall Day 1 rank for the division (e.g. men's Intermediate uses 10-18). W# / L# = winner / loser of game # in the same bracket.
  const DAY2_RAW = {
    "M-COMP": [
      [1,"COURT 1","WINNER","8:30 AM","8","9"],
      [5,"COURT 1","WINNER","9:30 AM","4","5"],
      [2,"COURT 1","WINNER","10:30 AM","2","7"],
      [3,"COURT 5","WINNER","10:30 AM","3","6"],
      [4,"COURT 1","WINNER","11:30 AM","1","W1"],
      [6,"COURT 5","LOSER","11:30 AM","L1","L2"],
      [9,"COURT 1","WINNER","12:30 PM","W2","W3"],
      [10,"COURT 1","WINNER","1:30 PM","W5","W4"],
      [8,"COURT 5","LOSER","2:00 PM","W6","L3"],
      [7,"COURT 1","LOSER","2:30 PM","L4","L5"],
      [12,"COURT 5","LOSER","2:45 PM","W8","L10"],
      [13,"COURT 1","SEMI-WINNER","3:15 PM","W9","W10"],
      [11,"COURT 5","LOSER","3:30 PM","W7","L9"],
      [14,"COURT 1","LOSER","4:15 PM","W12","W11"],
      [15,"COURT 1","SEMI-LOSER","5:00 PM","W14","L13"],
      [16,"COURT 1","FINALS","5:30 PM","W13","W15"]
    ],
    "M-INTER": [
      [1,"COURT 3","WINNER","8:30 AM","17","18"],
      [5,"COURT 5","WINNER","8:30 AM","13","14"],
      [2,"COURT 3","WINNER","9:30 AM","11","16"],
      [3,"COURT 5","WINNER","9:30 AM","12","15"],
      [4,"COURT 3","WINNER","10:30 AM","10","W1"],
      [9,"COURT 3","WINNER","11:30 AM","W2","W3"],
      [10,"COURT 5","WINNER","12:15 PM","W5","W4"],
      [6,"COURT 3","LOSER","12:30 PM","L1","L2"],
      [7,"COURT 5","LOSER","1:15 PM","L4","L5"],
      [8,"COURT 3","LOSER","1:30 PM","W6","L3"],
      [13,"COURT 3","SEMI-WINNER","2:15 PM","W9","W10"],
      [12,"COURT 3","LOSER","3:15 PM","W8","L10"],
      [11,"COURT 3","LOSER","4:00 PM","W7","L9"],
      [14,"COURT 3","LOSER","4:30 PM","W12","W11"],
      [15,"COURT 3","SEMI-LOSER","5:00 PM","L13","W14"],
      [16,"COURT 3","FINALS","5:30 PM","W13","W15"]
    ],
    "W-COMP": [
      [2,"COURT 2","WINNER","8:30 AM","4","5"],
      [3,"COURT 2","WINNER","9:30 AM","3","6"],
      [4,"COURT 4","WINNER","9:30 AM","2","7"],
      [1,"COURT 2","WINNER","10:30 AM","1","8"],
      [8,"COURT 2","WINNER","11:30 AM","W3","W4"],
      [6,"COURT 4","LOSER","11:30 AM","L3","L4"],
      [5,"COURT 4","LOSER","12:15 PM","L1","L2"],
      [7,"COURT 2","WINNER","12:30 PM","W1","W2"],
      [10,"COURT 2","LOSER","1:30 PM","W6","L7"],
      [9,"COURT 6","LOSER","2:00 PM","W5","L8"],
      [11,"COURT 2","SEMI-WINNER","2:15 PM","W7","W8"],
      [12,"COURT 2","LOSER","3:15 PM","W9","W10"],
      [13,"COURT 6","SEMI-LOSER","3:45 PM","W12","L11"],
      [14,"COURT 2","FINALS","4:30 PM","W11","W13"]
    ],
    "W-INTER": [
      [3,"COURT 6","WINNER","8:30 AM","11","14"],
      [4,"COURT 4","WINNER","8:30 AM","10","15"],
      [2,"COURT 6","WINNER","9:30 AM","12","13"],
      [1,"COURT 6","WINNER","10:30 AM","9","16"],
      [8,"COURT 4","WINNER","10:30 AM","W3","W4"],
      [6,"COURT 6","LOSER","11:30 AM","L3","L4"],
      [5,"COURT 6","LOSER","12:15 PM","L1","L2"],
      [7,"COURT 6","WINNER","1:00 PM","W1","W2"],
      [9,"COURT 4","LOSER","1:00 PM","W5","L8"],
      [10,"COURT 4","LOSER","1:45 PM","W6","L7"],
      [12,"COURT 4","LOSER","2:30 PM","W10","W9"],
      [11,"COURT 6","SEMI-WINNER","2:45 PM","W7","W8"],
      [13,"COURT 4","SEMI-LOSER","3:15 PM","W12","L11"],
      [14,"COURT 4","FINALS","4:00 PM","W11","W13"]
    ]
  };

  // ---------- BUILD MATCH LISTS ----------
  function timeValue(t) {
    const p = String(t).match(/(\d+):(\d+)\s(AM|PM)/);
    if (!p) return 0;
    let h = Number(p[1]) % 12;
    if (p[3] === "PM") h += 12;
    return h * 60 + Number(p[2]);
  }

  const DAY1 = [];
  const TEAMS = { M: [], W: [] }; // [{code, pool}]
  Object.keys(DAY1_CFG).forEach(function (div) {
    const cfg = DAY1_CFG[div];
    const seen = {};
    cfg.fixtures.forEach(function (courtGames, ci) {
      courtGames.forEach(function (g, gi) {
        if (!g) return;
        const pi = cfg.prefixes.indexOf(g[0].slice(0, 2));
        const pool = String.fromCharCode(65 + (pi < 0 ? 0 : pi));
        DAY1.push({
          id: "D1-" + div + "-" + ci + "-" + gi, day: 1, div: div, pool: pool,
          time: cfg.times[gi], court: cfg.courts[ci],
          home: g[0], away: g[1], official: g[2]
        });
        [g[0], g[1]].forEach(function (code) {
          if (code !== "VOLUNTEER" && !seen[code]) {
            seen[code] = true;
            TEAMS[div].push({ code: code, pool: String.fromCharCode(65 + Math.max(0, cfg.prefixes.indexOf(code.slice(0, 2)))) });
          }
        });
      });
    });
    TEAMS[div].sort(function (a, b) { return a.code.localeCompare(b.code, undefined, { numeric: true }); });
  });

  const DAY2 = [];
  Object.keys(DAY2_RAW).forEach(function (key) {
    const div = key.split("-")[0], level = key.split("-")[1];
    DAY2_RAW[key].forEach(function (r) {
      DAY2.push({
        id: "D2-" + div + "-" + level + "-" + r[0], day: 2, div: div, level: level,
        num: r[0], court: r[1], bracket: r[2], time: r[3], homeRef: r[4], awayRef: r[5]
      });
    });
  });

  const ALL_IDS = {};
  DAY1.concat(DAY2).forEach(function (m) { ALL_IDS[m.id] = m; });
  const ALL_TEAM_CODES = {};
  ["M", "W"].forEach(function (d) { TEAMS[d].forEach(function (t) { ALL_TEAM_CODES[t.code] = d; }); });

  // ---------- SCORE VALIDATION ----------
  // sets: [[homePts, awayPts], ...]  ->  {ok, error, sets}
  function cleanSets(sets) {
    if (!Array.isArray(sets)) return { ok: false, error: "Sets must be a list." };
    const out = [];
    let gap = false;
    for (let i = 0; i < Math.min(sets.length, MAX_SETS + 5); i++) {
      const s = sets[i];
      const h = s && s[0], a = s && s[1];
      const blankH = h === null || h === undefined || h === "";
      const blankA = a === null || a === undefined || a === "";
      if (blankH && blankA) { gap = true; continue; }
      if (blankH || blankA) return { ok: false, error: "Set " + (i + 1) + ": enter both scores." };
      const hn = Number(h), an = Number(a);
      if (!Number.isInteger(hn) || !Number.isInteger(an) || hn < 0 || an < 0 || hn > 99 || an > 99)
        return { ok: false, error: "Set " + (i + 1) + ": scores must be whole numbers from 0 to 99." };
      if (hn === an) return { ok: false, error: "Set " + (i + 1) + ": a set cannot end tied." };
      if (gap) return { ok: false, error: "Set " + (i + 1) + ": fill sets in order (no empty set before it)." };
      out.push([hn, an]);
    }
    if (out.length > MAX_SETS) return { ok: false, error: "At most " + MAX_SETS + " sets per match." };
    return { ok: true, sets: out };
  }

  // sets -> {played, sets:[{h,a}], hs, as, ph, pa, winner:'H'|'A'|null}
  // How many sets a game can have: its own setting, else the event's (regular games and playoffs separately), else 3
  const BEST_OF = [1, 3, 5];
  function bestOf(state, g) {
    if (isBuiltin(state)) return 3;
    const ev = eventOf(state), n = Number(g && g.bestOf) || Number(g && g.stage !== "REG" ? ev.bestOfPlayoffs : ev.bestOf);
    return BEST_OF.indexOf(n) !== -1 ? n : 3;
  }
  // "" when the (already cleaned) sets are a finished match, else what is wrong.
  // The built-in tournament keeps its looser rule: any result that is not tied.
  function checkResult(state, sets, best) {
    if (sets.length > best) return best === 1 ? "This game is one set only." : "This game is best of " + best + ", so it has at most " + best + " sets.";
    let h = 0, a = 0;
    if (isBuiltin(state)) {
      sets.forEach(function (s) { if (s[0] > s[1]) h++; else a++; });
      return h === a ? "The match is tied on sets. One team must win more sets." : "";
    }
    const need = (best + 1) / 2;
    for (let i = 0; i < sets.length; i++) {
      if (Math.max(h, a) === need) return "Best of " + best + ": the match was already won after set " + i + ". Please remove the sets after it.";
      if (sets[i][0] > sets[i][1]) h++; else a++;
    }
    return Math.max(h, a) === need ? "" : "Best of " + best + ": not finished yet. One team needs to win " + need + " sets.";
  }
  function summarize(sets) {
    const c = cleanSets(sets || []);
    const list = c.ok ? c.sets : [];
    let hs = 0, as = 0, ph = 0, pa = 0;
    list.forEach(function (s) { if (s[0] > s[1]) hs++; else as++; ph += s[0]; pa += s[1]; });
    return {
      played: list.length > 0,
      sets: list.map(function (s) { return { h: s[0], a: s[1] }; }),
      hs: hs, as: as, ph: ph, pa: pa,
      winner: hs > as ? "H" : as > hs ? "A" : null
    };
  }

  function ratio(pw, pl) { return pl === 0 ? (pw > 0 ? Infinity : 0) : pw / pl; }
  function formatRatio(r) { return r === Infinity ? "∞" : r === 0 ? "0.000" : r.toFixed(3); }

  function resultText(outcome) {
    if (!outcome || !outcome.played) return "";
    return outcome.sets.map(function (s) { return s.h + "-" + s.a; }).join(", ");
  }

  // ---------- EVENTS ----------
  // state.event is empty (or has builtin: true) for the tournament written in this file.
  // Every other season or tournament is made in the admin page and stored as:
  //   { id, name, short, type, start, end, location, description,
  //     teams: [{ code, div, pool }],
  //     games: [{ id, num, div, date, time, location, court, stage, group, home, away, official }] }
  // stage: REG (counts in the standings), PO (playoffs), FINAL (its winner is a champion)
  // home / away: a team code, or W:5 / L:5 (winner / loser of game 5), S:3 (3rd in the standings), or "" (to be decided)
  const BUILTIN_EVENT = {
    id: "psl-open-2026", builtin: true, name: "PSL 2nd Open Tournament", short: "PSL Open", type: "tournament",
    start: "2026-12-19", end: "2026-12-20", location: "Dakota Fieldhouse", description: ""
  };
  const BRACKET_LABEL = { WINNER: "Winners bracket", LOSER: "Losers bracket", "SEMI-WINNER": "Winners semifinal", "SEMI-LOSER": "Losers semifinal", FINALS: "Final" };
  const STAGE_LABEL = { REG: "Regular / pool play", PO: "Playoffs", FINAL: "Final" };
  function isBuiltin(state) { return !state || !state.event || !!state.event.builtin; }
  function eventOf(state) { return (state && state.event) || BUILTIN_EVENT; }
  function teamsOf(state, div) {
    return isBuiltin(state) ? TEAMS[div] : state.event.teams.filter(function (t) { return t.div === div; });
  }
  function divOf(state, code) {
    return ["M", "W"].filter(function (d) { return teamsOf(state, d).some(function (t) { return t.code === code; }); })[0] || null;
  }
  function minutesOf(t) { // "19:30" -> 1170, "" -> null
    const p = String(t || "").match(/^(\d{1,2}):(\d{2})$/);
    return p ? Number(p[1]) * 60 + Number(p[2]) : null;
  }
  function clock(min) {
    if (min === null) return "Time to be set";
    const h = Math.floor(min / 60);
    return (h % 12 || 12) + ":" + String(min % 60).padStart(2, "0") + (h < 12 ? " AM" : " PM");
  }
  function dateLabel(iso, long) {
    const d = new Date(iso + "T12:00:00Z");
    if (isNaN(d)) return "Date to be set";
    return d.toLocaleDateString("en-CA", long ? { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "UTC" } : { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
  }
  function courtLabel(c) {
    c = String(c || "").trim();
    return /^\d+$/.test(c) ? "Court " + c : c.replace(/^COURT/, "Court");
  }
  function ordinal(n) { const v = n % 100; return n + (v > 10 && v < 14 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th"); }

  // Every game of the event in one shape, whichever way the event was made. div is optional.
  function games(state, div) {
    const results = (state && state.results) || {};
    const out = [];
    if (isBuiltin(state)) {
      const ev = eventOf(state);
      DAY1.forEach(function (m) {
        const o = summarize((results[m.id] || {}).sets);
        out.push({ id: m.id, best: 3, num: null, div: m.div, date: BUILTIN_EVENT.start, min: timeValue(m.time), location: ev.location, court: courtLabel(m.court),
          stage: "REG", group: "Pool " + m.pool, detail: "Pool " + m.pool, home: { code: m.home }, away: { code: m.away },
          official: m.official === "VOLUNTEER" ? "Volunteer" : m.official, outcome: o, stale: false, ready: true });
      });
      ["M", "W"].forEach(function (d) {
        if (div && d !== div) return;
        ["COMP", "INTER"].forEach(function (level) {
          day2Bracket(state, d, level).matches.forEach(function (m) {
            out.push({ id: m.id, best: 3, num: m.num, div: d, date: BUILTIN_EVENT.end, min: timeValue(m.time), location: ev.location, court: courtLabel(m.court),
              stage: m.bracket === "FINALS" ? "FINAL" : "PO", group: LEVEL_LABEL[level], detail: BRACKET_LABEL[m.bracket] || "", home: m.homeSide, away: m.awaySide,
              official: "", outcome: m.outcome, stale: m.stale, ready: !!(m.homeSide.code && m.awaySide.code) });
          });
        });
      });
    } else {
      const byNum = {}, done = {}, tables = {};
      state.event.games.forEach(function (g) { byNum[g.num] = g; });
      const codes = {};
      state.event.teams.forEach(function (t) { codes[t.code] = t.div; });
      const table = function (d) { return tables[d] || (tables[d] = day1Standings(state, d)); };
      const side = function (ref, g) {
        if (codes[ref]) return { code: ref };
        const p = String(ref || "").match(/^([WLS]):(\d+)$/);
        if (!p) return { code: null, label: "To be decided" };
        const n = Number(p[2]);
        if (p[1] === "S") {
          const st = table(g.div);
          const row = st.complete ? st.combined[n - 1] : null;
          return { code: row ? row.code : null, label: ordinal(n) + " in the standings" };
        }
        const src = byNum[n] ? resolve(byNum[n]) : null;
        const w = src && src.outcome && src.outcome.winner;
        const pick = w ? ((w === "H") === (p[1] === "W") ? src.home.code : src.away.code) : null;
        return { code: pick, label: (p[1] === "W" ? "Winner" : "Loser") + " of game " + n };
      };
      const resolve = function (g) {
        if (done[g.id]) return done[g.id];
        const rec = done[g.id] = { id: g.id, best: bestOf(state, g), num: g.num, div: g.div, date: g.date, min: minutesOf(g.time), location: g.location || state.event.location || "", court: courtLabel(g.court),
          stage: g.stage, group: g.group || "", detail: g.stage === "FINAL" ? "Final" : g.stage === "PO" ? "Playoffs" : "", home: { code: null }, away: { code: null },
          official: g.official || "", outcome: null, stale: false, ready: false };
        rec.home = side(g.home, g); rec.away = side(g.away, g);
        rec.ready = !!(rec.home.code && rec.away.code && rec.home.code !== rec.away.code);
        const saved = results[g.id];
        if (saved) {
          if (rec.ready && saved.teams && saved.teams[0] === rec.home.code && saved.teams[1] === rec.away.code) rec.outcome = summarize(saved.sets);
          else rec.stale = true;
        }
        return rec;
      };
      state.event.games.forEach(function (g) { out.push(resolve(g)); });
    }
    return out.filter(function (g) { return !div || g.div === div; }).sort(function (a, b) {
      return a.date.localeCompare(b.date) || (a.min === null ? 9999 : a.min) - (b.min === null ? 9999 : b.min) ||
        a.court.localeCompare(b.court, undefined, { numeric: true }) || (a.num || 0) - (b.num || 0);
    });
  }
  // [{ label, code }] for one division; code is null until that final is played
  function champions(state, div) {
    return games(state, div).filter(function (g) { return g.stage === "FINAL"; }).map(function (g) {
      const w = g.outcome && g.outcome.winner;
      return { label: g.group, code: w ? (w === "H" ? g.home.code : g.away.code) : null };
    });
  }

  // ---------- DAY 1 STANDINGS ----------
  // Tournament order: 1) sets won  2) point ratio  3) head-to-head
  // League order:     1) games won  2) set ratio  3) point ratio  4) head-to-head
  // (head-to-head = match wins against each other among the tied teams).
  // Teams still level after that (e.g. never played each other) are listed by team code.
  function sortRows(rows, h2h, league) {
    const keys = league ? ["W", "SR", "PR"] : ["SW", "PR"];
    const compare = function (x, y) { // ratios can be Infinity, so compare instead of subtracting
      for (let k = 0; k < keys.length; k++) if (x[keys[k]] !== y[keys[k]]) return y[keys[k]] > x[keys[k]] ? 1 : -1;
      return 0;
    };
    const byCode = function (x, y) { return x.code.localeCompare(y.code, undefined, { numeric: true }); };
    rows.sort(function (x, y) { return compare(x, y) || byCode(x, y); });
    const out = [];
    let i = 0;
    while (i < rows.length) {
      let j = i + 1;
      while (j < rows.length && compare(rows[i], rows[j]) === 0) j++;
      const group = rows.slice(i, j);
      if (group.length > 1) {
        const inGroup = {};
        group.forEach(function (r) { inGroup[r.code] = true; });
        group.forEach(function (r) {
          r.H2H = 0;
          Object.keys(h2h[r.code] || {}).forEach(function (opp) { if (inGroup[opp]) r.H2H += h2h[r.code][opp]; });
        });
        group.sort(function (x, y) { return (y.H2H - x.H2H) || byCode(x, y); });
      }
      group.forEach(function (r) { out.push(r); });
      i = j;
    }
    return out;
  }

  function day1Standings(state, div) {
    const results = (state && state.results) || {};
    const rows = {};
    const custom = !isBuiltin(state);
    teamsOf(state, div).forEach(function (t) {
      rows[t.code] = { code: t.code, pool: t.pool || "", GP: 0, W: 0, L: 0, SW: 0, SL: 0, PW: 0, PL: 0, PR: 0 };
    });
    const h2h = {};
    let total = 0, played = 0;
    (custom ? state.event.games.filter(function (g) { return g.stage === "REG"; }) : DAY1).forEach(function (m) {
      if (m.div !== div || !rows[m.home] || !rows[m.away]) return;
      total++;
      const r = results[m.id];
      if (!r) return;
      if (custom && r.teams && (r.teams[0] !== m.home || r.teams[1] !== m.away)) return; // matchup changed after scoring
      const o = summarize(r.sets);
      if (!o.played) return;
      played++;
      const h = rows[m.home], a = rows[m.away];
      h.GP++; a.GP++;
      h.SW += o.hs; h.SL += o.as; a.SW += o.as; a.SL += o.hs;
      h.PW += o.ph; h.PL += o.pa; a.PW += o.pa; a.PL += o.ph;
      if (o.winner === "H") { h.W++; a.L++; (h2h[m.home] = h2h[m.home] || {})[m.away] = ((h2h[m.home] || {})[m.away] || 0) + 1; }
      else if (o.winner === "A") { a.W++; h.L++; (h2h[m.away] = h2h[m.away] || {})[m.home] = ((h2h[m.away] || {})[m.home] || 0) + 1; }
    });
    const all = Object.keys(rows).map(function (k) { const r = rows[k]; r.PR = ratio(r.PW, r.PL); r.SR = ratio(r.SW, r.SL); return r; });
    const combined = sortRows(all.slice(), h2h, isLeague(state));
    combined.forEach(function (r, i) { r.rank = i + 1; });
    const pools = {};
    combined.forEach(function (r) { (pools[r.pool] = pools[r.pool] || []).push(r); });
    Object.keys(pools).forEach(function (p) { pools[p].forEach(function (r, i) { r.poolRank = i + 1; }); });
    return { combined: combined, pools: pools, total: total, played: played, complete: total > 0 && played === total };
  }

  // ---------- DAY 2 BRACKETS ----------
  // Returns matches (in game # order) with resolved teams and outcomes for one division + level.
  function day2Bracket(state, div, level) {
    const results = (state && state.results) || {};
    const st = day1Standings(state, div);
    const ranked = st.combined.map(function (r) { return r.code; });
    const offset = LEVEL_OFFSET[div][level];
    const defs = DAY2.filter(function (m) { return m.div === div && m.level === level; })
      .sort(function (a, b) { return a.num - b.num; });
    const byNum = {};
    const out = [];

    function side(ref) {
      if (/^\d+$/.test(ref)) {
        const seed = Number(ref);
        // DAY2_RAW seeds are already overall Day 1 ranks (Intermediate starts at 10 / 9),
        // so look them up directly. Only add the offset if a seed was written per-level (1, 2, 3...).
        const overall = seed > offset ? seed : offset + seed;
        const code = st.complete ? (ranked[overall - 1] || null) : null;
        return { code: code, label: "Seed " + seed + (st.complete ? "" : " (after Day 1)") };
      }
      const kind = ref.charAt(0), n = Number(ref.slice(1));
      const src = byNum[n];
      const word = kind === "W" ? "Winner" : "Loser";
      const code = src ? (kind === "W" ? src.winnerCode : src.loserCode) : null;
      return { code: code || null, label: word + " of game " + n };
    }

    defs.forEach(function (def) {
      const home = side(def.homeRef), away = side(def.awayRef);
      const stored = results[def.id];
      let outcome = null, stale = false, winnerCode = null, loserCode = null;
      if (stored) {
        const same = home.code && away.code && stored.teams &&
          stored.teams[0] === home.code && stored.teams[1] === away.code;
        if (same) outcome = summarize(stored.sets); else stale = true;
      }
      if (outcome && outcome.winner) {
        winnerCode = outcome.winner === "H" ? home.code : away.code;
        loserCode = outcome.winner === "H" ? away.code : home.code;
      }
      const rec = Object.assign({}, def, { homeSide: home, awaySide: away, outcome: outcome, stale: stale, winnerCode: winnerCode, loserCode: loserCode });
      byNum[def.num] = rec;
      out.push(rec);
    });
    const finals = out.filter(function (m) { return m.bracket === "FINALS"; })[0];
    return { matches: out, day1Complete: st.complete, champion: finals && finals.winnerCode || null };
  }

  return {
    MAX_SETS: MAX_SETS, RANK_RULES: RANK_RULES, LEAGUE_RULES: LEAGUE_RULES, isLeague: isLeague, DIV_LABEL: DIV_LABEL, LEVEL_OFFSET: LEVEL_OFFSET, LEVEL_LABEL: LEVEL_LABEL,
    DAY1: DAY1, DAY2: DAY2, TEAMS: TEAMS, ALL_IDS: ALL_IDS, ALL_TEAM_CODES: ALL_TEAM_CODES,
    timeValue: timeValue, cleanSets: cleanSets, summarize: summarize, BEST_OF: BEST_OF, bestOf: bestOf, checkResult: checkResult, resultText: resultText,
    formatRatio: formatRatio, day1Standings: day1Standings, day2Bracket: day2Bracket,
    BUILTIN_EVENT: BUILTIN_EVENT, STAGE_LABEL: STAGE_LABEL, isBuiltin: isBuiltin, eventOf: eventOf, teamsOf: teamsOf, divOf: divOf,
    games: games, champions: champions, minutesOf: minutesOf, clock: clock, dateLabel: dateLabel, courtLabel: courtLabel
  };
});
