/* =====================================================
   PSL SERVER  -  serves the website and the scoreboard API.
   No npm packages needed. Requires Node 18 or newer.

   Run:   ADMIN_PASSWORD="your-secret" node server.js
   Open:  http://localhost:3000
   ===================================================== */
"use strict";
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const Core = require("./psl-core.js");

const PORT = Number(process.env.PORT) || 3000;
const ROOT = __dirname;
const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(ROOT, "data");
const DATA_FILE = path.join(DATA_DIR, "scores.json");
const SECRET_FILE = path.join(DATA_DIR, ".secret");
const TOKEN_HOURS = 12;

fs.mkdirSync(DATA_DIR, { recursive: true });

// ---------- password + signing secret ----------
let ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
if (!ADMIN_PASSWORD) {
  ADMIN_PASSWORD = crypto.randomBytes(9).toString("base64url");
  console.log("\n  WARNING: ADMIN_PASSWORD is not set.");
  console.log("  A temporary password for this run only is:  " + ADMIN_PASSWORD);
  console.log("  Set the ADMIN_PASSWORD environment variable to choose your own.\n");
}
let SECRET;
try { SECRET = fs.readFileSync(SECRET_FILE, "utf8").trim(); } catch (e) { /* create below */ }
if (!SECRET) {
  SECRET = crypto.randomBytes(32).toString("hex");
  fs.writeFileSync(SECRET_FILE, SECRET, { mode: 0o600 });
}

function sha(s) { return crypto.createHash("sha256").update(String(s)).digest(); }
function passwordOk(input) { return crypto.timingSafeEqual(sha(input), sha(ADMIN_PASSWORD)); }

function makeToken() {
  const exp = Date.now() + TOKEN_HOURS * 3600 * 1000;
  const body = Buffer.from(JSON.stringify({ exp: exp })).toString("base64url");
  const sig = crypto.createHmac("sha256", SECRET + ADMIN_PASSWORD).update(body).digest("base64url");
  return body + "." + sig;
}
function tokenOk(token) {
  if (typeof token !== "string") return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const sig = crypto.createHmac("sha256", SECRET + ADMIN_PASSWORD).update(parts[0]).digest("base64url");
  const a = Buffer.from(sig), b = Buffer.from(parts[1]);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
  try { return JSON.parse(Buffer.from(parts[0], "base64url").toString()).exp > Date.now(); } catch (e) { return false; }
}
function isAdmin(req) {
  const h = req.headers.authorization || "";
  return h.startsWith("Bearer ") && tokenOk(h.slice(7));
}

// ---------- login throttling (per IP) ----------
const fails = new Map();
const MAX_FAILS = 6, WINDOW_MS = 10 * 60 * 1000;
function clientIp(req) { return (req.headers["x-forwarded-for"] || "").split(",")[0].trim() || req.socket.remoteAddress || "?"; }
function throttled(ip) {
  const f = fails.get(ip);
  if (!f) return false;
  if (Date.now() - f.first > WINDOW_MS) { fails.delete(ip); return false; }
  return f.count >= MAX_FAILS;
}
function noteFail(ip) {
  const f = fails.get(ip);
  if (!f || Date.now() - f.first > WINDOW_MS) fails.set(ip, { first: Date.now(), count: 1 });
  else f.count++;
}

// ---------- player registration throttling (per IP) ----------
const regs = new Map();
const MAX_REGS = 15, REG_WINDOW_MS = 60 * 60 * 1000;
function regLimited(ip) {
  const r = regs.get(ip);
  if (!r || Date.now() - r.first > REG_WINDOW_MS) { regs.set(ip, { first: Date.now(), count: 1 }); return false; }
  r.count++;
  return r.count > MAX_REGS;
}

// ---------- Google Sheet copy of each registration ----------
// Set these two environment variables on Render (see the PSL Apps Script, savePlayer):
//   GOOGLE_SHEET_URL    = the Apps Script "Web app" URL
//   GOOGLE_SHEET_SECRET = the same secret word you put in the script
const SHEET_URL = process.env.GOOGLE_SHEET_URL || "";
const SHEET_SECRET = process.env.GOOGLE_SHEET_SECRET || "";
function sendToSheet(record) {
  if (!SHEET_URL) return;
  fetch(SHEET_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(Object.assign({ form: "player", secret: SHEET_SECRET }, record))
  }).then(function (r) { return r.text(); }).then(function (t) {
    let ok = t.trim() === "ok";
    try { ok = ok || JSON.parse(t).ok === true; } catch (e) { /* not JSON */ }
    if (!ok) console.log("Google Sheet did not accept registration " + record.id + ": " + t.slice(0, 200));
  }).catch(function (e) {
    console.log("Could not reach Google Sheet for registration " + record.id + ": " + e.message);
  });
}

// ---------- storage ----------
let state = { results: {}, names: {}, rosters: {}, registrations: [], updated: Date.now() };
try {
  const saved = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
  state.results = saved.results || {};
  state.names = saved.names || {};
  state.rosters = saved.rosters || {};
  state.registrations = Array.isArray(saved.registrations) ? saved.registrations : []; // PRIVATE: admin only
  state.updated = saved.updated || Date.now();
} catch (e) { /* first run */ }

// ---------- Free agents storage (added) ----------
// Saved in the same scores.json as everything else. PRIVATE details (phone etc.) are admin only.
state.freeagents = [];
try {
  const savedFA = JSON.parse(fs.readFileSync(DATA_FILE, "utf8")).freeagents;
  if (Array.isArray(savedFA)) state.freeagents = savedFA;
} catch (e) { /* first run */ }
const FA_STATUSES = ["Available", "Placed", "Hidden"];

// ---------- Hilaga Series team registrations (added) ----------
// Saved in the same scores.json. PRIVATE: only admins can see them (Admin > Team Registrations).
state.teamregs = [];
try {
  const savedTR = JSON.parse(fs.readFileSync(DATA_FILE, "utf8")).teamregs;
  if (Array.isArray(savedTR)) state.teamregs = savedTR;
} catch (e) { /* first run */ }
const TR_STATUSES = ["New", "Deposit paid", "Paid in full", "Withdrawn"];
const TR_DIVISIONS = ["Men's Open", "Women's Open"];
const TR_POSITIONS = ["Setter", "Outside Hitter", "Opposite Hitter", "Middle Blocker", "Libero", "Defensive Specialist", "Utility"];
const TR_MIN = 6, TR_MAX = 12;
function newTeamRef() {
  let ref;
  do { ref = "PSL27-" + crypto.randomBytes(4).toString("hex").slice(0, 5).toUpperCase(); }
  while (state.teamregs.some(t => t.ref === ref));
  return ref;
}
// What the public board may show: first name, last initial, profile, email and Instagram. Never phone.
function publicFreeAgents() {
  return state.freeagents
    .filter(f => f.status === "Available" && f.public && !/under/i.test(f.division))
    .slice(0, 300)
    .map(f => ({
      first: f.firstName, last: f.lastName.charAt(0), email: f.email, instagram: f.instagram,
      division: f.division, skill: f.skill, positions: f.positions, experience: f.experience,
      height: f.height, notes: f.notes.slice(0, 300), joined: new Date(f.time).toISOString()
    }));
}
function adminFreeAgents() {
  return state.freeagents.map(f => ({
    id: f.id, joined: new Date(f.time).toISOString(), first: f.firstName, last: f.lastName,
    email: f.email, phone: f.phone, instagram: f.instagram, division: f.division, skill: f.skill,
    positions: f.positions, experience: f.experience, height: f.height, notes: f.notes,
    status: f.status, public: f.public ? "Yes" : "No"
  }));
}

function save() {
  state.updated = Date.now();
  const tmp = DATA_FILE + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2));
  fs.renameSync(tmp, DATA_FILE); // atomic swap so a crash never leaves a half-written file
}

// ---------- helpers ----------
function send(res, status, obj, extra) {
  const body = JSON.stringify(obj);
  res.writeHead(status, Object.assign({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff"
  }, extra || {}));
  res.end(body);
}
function readJson(req) {
  return new Promise(function (resolve, reject) {
    let size = 0;
    const chunks = [];
    req.on("data", function (c) {
      size += c.length;
      if (size > 50000) { reject(new Error("Request too large.")); req.destroy(); return; }
      chunks.push(c);
    });
    req.on("end", function () {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString() || "{}")); }
      catch (e) { reject(new Error("Invalid JSON.")); }
    });
    req.on("error", reject);
  });
}
function publicState() { return { results: state.results, names: state.names, rosters: state.rosters, updated: state.updated }; }

// A Day 2 match can only be scored once both teams are known; store them so later edits upstream flag it as stale.
function day2Teams(id) {
  const def = Core.ALL_IDS[id];
  const b = Core.day2Bracket(state, def.div, def.level);
  const m = b.matches.filter(function (x) { return x.id === id; })[0];
  if (!m.homeSide.code || !m.awaySide.code) return null;
  return [m.homeSide.code, m.awaySide.code];
}

// ---------- API ----------
async function api(req, res, url) {
  const route = req.method + " " + url.pathname;

  if (route === "GET /api/state") return send(res, 200, publicState());
  if (route === "GET /api/me") return send(res, 200, { admin: isAdmin(req) });

  if (route === "POST /api/login") {
    const ip = clientIp(req);
    if (throttled(ip)) return send(res, 429, { error: "Too many attempts. Try again in a few minutes." });
    const body = await readJson(req);
    if (typeof body.password !== "string" || !passwordOk(body.password)) {
      noteFail(ip);
      return send(res, 401, { error: "Wrong password." });
    }
    fails.delete(ip);
    return send(res, 200, { token: makeToken(), hours: TOKEN_HOURS });
  }

  // PUBLIC: a player registers themselves onto a team's roster.
  // Name, number and position go on the public roster.
  // Email, phone and notes are saved privately (only admins can see them in Admin > Registrations).
  if (route === "POST /api/register") {
    const body = await readJson(req);
    if (body.website) return send(res, 200, { ok: true }); // bot filled the hidden spam trap: pretend success, save nothing
    if (regLimited(clientIp(req))) return send(res, 429, { error: "Too many registrations from this device. Please try again later." });
    if (!Core.ALL_TEAM_CODES[body.code]) return send(res, 400, { error: "Please choose your team." });
    const clean = (v, max) => String(v == null ? "" : v).trim().replace(/\s+/g, " ").slice(0, max);
    const firstName = clean(body.firstName, 30);
    const lastName = clean(body.lastName, 30);
    const name = (firstName + " " + lastName).trim();
    const number = clean(body.number, 3);
    const role = clean(body.position, 24);
    const email = clean(body.email, 100);
    const phone = clean(body.phone, 30);
    const notes = String(body.notes == null ? "" : body.notes).trim().slice(0, 1000);
    if (!firstName || !lastName) return send(res, 400, { error: "Please enter your first and last name." });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return send(res, 400, { error: "Please enter a valid email address." });
    if (phone.replace(/\D/g, "").length < 7) return send(res, 400, { error: "Please enter a valid phone number." });
    if (number && !/^\d{1,3}$/.test(number)) return send(res, 400, { error: "Jersey number must be 0-999." });
    if (body.waiver !== true) return send(res, 400, { error: "Please read and agree to the Waiver and Media Permission Form." });
    const minor = body.minor === true;
    const guardian = minor ? clean(body.guardian, 60) : "";
    if (minor && guardian.length < 2) return send(res, 400, { error: "Players under 18 need a parent or legal guardian's full name." });
    const roster = state.rosters[body.code] || [];
    if (roster.length >= 40) return send(res, 400, { error: "This team's roster is full (40 players). Contact PSL for help." });
    if (roster.some(p => p.name.toLowerCase() === name.toLowerCase())) {
      return send(res, 409, { error: name + " is already on this team's roster." });
    }
    if (number && roster.some(p => p.number === number)) {
      return send(res, 409, { error: "Jersey #" + number + " is already taken on this team. Choose another number." });
    }
    roster.push({ name: name, number: number, role: role });
    state.rosters[body.code] = roster;
    const record = {
      id: crypto.randomBytes(6).toString("hex"),
      time: Date.now(),
      tournament: clean(body.tournament, 100),
      division: ((Core.TEAMS && Core.TEAMS.W) || []).some(t => t.code === body.code) ? "Women's" : "Men's",
      code: body.code,
      team: state.names[body.code] || body.code,
      firstName: firstName, lastName: lastName,
      email: email, phone: phone,
      number: number, position: role, notes: notes,
      waiver: "Agreed " + new Date().toISOString().replace("T", " ").slice(0, 16) + " UTC",
      minor: minor ? "Yes" : "No",
      guardian: guardian
    };
    state.registrations.unshift(record);
    if (state.registrations.length > 5000) state.registrations.length = 5000;
    save();
    sendToSheet(record);
    return send(res, 200, { ok: true, team: state.names[body.code] || body.code });
  }

  // ---------- Free agents (added): public ----------
  // The public Free Agent Board
  if (route === "GET /api/freeagents/board") return send(res, 200, { players: publicFreeAgents() });

  // A player signs up as a free agent
  if (route === "POST /api/freeagent") {
    const body = await readJson(req);
    if (body.website) return send(res, 200, { ok: true }); // bot filled the hidden spam trap
    if (regLimited(clientIp(req))) return send(res, 429, { error: "Too many sign-ups from this device. Please try again later." });
    const clean = (v, max) => String(v == null ? "" : v).trim().replace(/\s+/g, " ").slice(0, max);
    const f = {
      id: crypto.randomBytes(6).toString("hex"),
      time: Date.now(),
      firstName: clean(body.firstName, 30),
      lastName: clean(body.lastName, 30),
      email: clean(body.email, 100).toLowerCase(),
      phone: clean(body.phone, 30),
      instagram: clean(body.instagram, 40).replace(/^@/, ""),
      division: clean(body.division, 40),
      skill: clean(body.skill, 40),
      positions: clean(body.positions, 120),
      experience: clean(body.experience, 30),
      height: clean(body.height, 15),
      notes: String(body.notes == null ? "" : body.notes).trim().slice(0, 600),
      status: "Available",
      public: body.share === "yes"
    };
    if (!f.firstName || !f.lastName) return send(res, 400, { error: "Please enter your first and last name." });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email)) return send(res, 400, { error: "Please enter a valid email address." });
    if (f.phone && f.phone.replace(/\D/g, "").length < 7) return send(res, 400, { error: "Please enter a valid phone number, or leave it blank." });
    if (!f.division || !f.skill || !f.positions) return send(res, 400, { error: "Please choose your division, skill level and at least one position." });
    if (f.instagram && !/^[A-Za-z0-9._]{1,30}$/.test(f.instagram)) f.instagram = "";
    if (!f.public) return send(res, 400, { error: "Please agree to be listed on the Free Agent Board." });
    if (state.freeagents.some(x => x.email === f.email && x.division === f.division)) {
      return send(res, 409, { error: "duplicate" });
    }
    state.freeagents.unshift(f);
    if (state.freeagents.length > 3000) state.freeagents.length = 3000;
    save();
    return send(res, 200, { ok: true });
  }

  // ---------- Hilaga Series team registration (added): public ----------
  // A captain registers a whole team (team, division, captain, 6-12 players, terms).
  if (route === "POST /api/team-registration") {
    const body = await readJson(req);
    if (body.website) return send(res, 200, { ok: true }); // bot filled the hidden spam trap: pretend success, save nothing
    if (regLimited(clientIp(req))) return send(res, 429, { error: "Too many registrations from this device. Please try again later." });
    const clean = (v, max) => String(v == null ? "" : v).trim().replace(/\s+/g, " ").slice(0, max);
    const c = body.captain || {};
    const t = {
      team: clean(body.team, 50),
      division: clean(body.division, 30),
      captain: {
        first: clean(c.first, 30), last: clean(c.last, 30),
        email: clean(c.email, 100).toLowerCase(), phone: clean(c.phone, 30),
        position: TR_POSITIONS.indexOf(c.position) !== -1 ? c.position : ""
      }
    };
    if (!t.team) return send(res, 400, { error: "Please enter your team name." });
    if (TR_DIVISIONS.indexOf(t.division) === -1) return send(res, 400, { error: "Please choose a division." });
    if (!t.captain.first || !t.captain.last) return send(res, 400, { error: "Please enter the captain's first and last name." });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t.captain.email)) return send(res, 400, { error: "Please enter a valid captain email address." });
    if (t.captain.phone.replace(/\D/g, "").length < 10) return send(res, 400, { error: "Please enter a valid captain phone number." });
    if (!Array.isArray(body.players)) return send(res, 400, { error: "Please add your roster." });
    const players = [];
    for (const p of body.players.slice(0, TR_MAX + 5)) {
      const first = clean(p && p.first, 30), last = clean(p && p.last, 30);
      if (!first && !last) continue; // skip empty rows
      if (!first || !last) return send(res, 400, { error: "Every player needs a first and last name." });
      if (TR_POSITIONS.indexOf(p.position) === -1) return send(res, 400, { error: first + " " + last + ": please choose a position." });
      players.push({ first: first, last: last, position: p.position });
    }
    if (players.length < TR_MIN) return send(res, 400, { error: "Your roster needs at least " + TR_MIN + " players." });
    if (players.length > TR_MAX) return send(res, 400, { error: "Final rosters are limited to " + TR_MAX + " players." });
    if (body.agreedToTerms !== true) return send(res, 400, { error: "Please agree to the PSL terms and conditions." });
    if (state.teamregs.some(x => x.status !== "Withdrawn" && x.division === t.division && x.team.toLowerCase() === t.team.toLowerCase())) {
      return send(res, 409, { error: "A team named " + t.team + " is already registered in " + t.division + ". Contact PSL if this is your team." });
    }
    const record = Object.assign({
      id: crypto.randomBytes(6).toString("hex"),
      ref: newTeamRef(),
      time: Date.now(),
      players: players,
      agreedToTerms: true,
      agreedAt: new Date().toISOString().replace("T", " ").slice(0, 16) + " UTC",
      status: "New"
    }, t);
    state.teamregs.unshift(record);
    if (state.teamregs.length > 2000) state.teamregs.length = 2000;
    save();
    return send(res, 200, { ok: true, ref: record.ref });
  }

  // everything below needs the admin token
  if (!isAdmin(req)) return send(res, 401, { error: "Please log in again." });

  if (route === "PUT /api/result") {
    const body = await readJson(req);
    const def = Core.ALL_IDS[body.id];
    if (!def) return send(res, 400, { error: "Unknown match." });
    const c = Core.cleanSets(body.sets);
    if (!c.ok) return send(res, 400, { error: c.error });
    if (c.sets.length === 0) return send(res, 400, { error: "Enter at least one set score (or use Clear)." });
    const entry = { sets: c.sets, updated: Date.now() };
    if (def.day === 2) {
      const teams = day2Teams(def.id);
      if (!teams) return send(res, 400, { error: "This game's teams are not decided yet. Finish the earlier games (and all Day 1 matches) first." });
      entry.teams = teams;
    }
    if (Core.summarize(c.sets).winner === null) return send(res, 400, { error: "The match is tied on sets. One team must win more sets." });
    state.results[def.id] = entry;
    save();
    return send(res, 200, publicState());
  }

  if (route === "DELETE /api/result") {
    const id = url.searchParams.get("id");
    if (!Core.ALL_IDS[id]) return send(res, 400, { error: "Unknown match." });
    delete state.results[id];
    save();
    return send(res, 200, publicState());
  }

  if (route === "PUT /api/names") {
    const body = await readJson(req);
    const names = body.names;
    if (!names || typeof names !== "object") return send(res, 400, { error: "Names missing." });
    const next = {};
    for (const code of Object.keys(names)) {
      if (!Core.ALL_TEAM_CODES[code]) return send(res, 400, { error: "Unknown team code " + code + "." });
      const n = String(names[code] || "").trim().replace(/\s+/g, " ");
      if (n.length > 40) return send(res, 400, { error: code + ": name is too long (40 characters max)." });
      if (n && n !== code) next[code] = n;
    }
    state.names = next;
    save();
    return send(res, 200, publicState());
  }

  // PRIVATE: full registration details for the Admin > Registrations tab
  if (route === "GET /api/registrations") return send(res, 200, { registrations: state.registrations });

  if (route === "DELETE /api/registration") {
    const id = url.searchParams.get("id");
    const before = state.registrations.length;
    state.registrations = state.registrations.filter(r => r.id !== id);
    if (state.registrations.length === before) return send(res, 404, { error: "Registration not found." });
    save();
    return send(res, 200, { registrations: state.registrations });
  }

  // Roster for one team: players = [{name, number, role}]
  if (route === "PUT /api/roster") {
    const body = await readJson(req);
    if (!Core.ALL_TEAM_CODES[body.code]) return send(res, 400, { error: "Unknown team." });
    if (!Array.isArray(body.players)) return send(res, 400, { error: "Players missing." });
    if (body.players.length > 40) return send(res, 400, { error: "A roster can have at most 40 players." });
    const clean = (v, max) => String(v == null ? "" : v).trim().replace(/\s+/g, " ").slice(0, max);
    const players = [];
    for (const p of body.players) {
      const name = clean(p && p.name, 50);
      if (!name) continue; // skip empty rows
      const number = clean(p.number, 3);
      if (number && !/^\d{1,3}$/.test(number)) return send(res, 400, { error: name + ": jersey number must be 0-999." });
      players.push({ name: name, number: number, role: clean(p.role, 24) });
    }
    if (players.length) state.rosters[body.code] = players; else delete state.rosters[body.code];
    save();
    return send(res, 200, publicState());
  }

  // ---------- Free agents (added): admin only ----------
  if (route === "GET /api/freeagents") return send(res, 200, { players: adminFreeAgents() });

  // Available = on the public board; Placed or Hidden = off the board (kept in the list)
  if (route === "PUT /api/freeagent-status") {
    const body = await readJson(req);
    if (FA_STATUSES.indexOf(body.status) === -1) return send(res, 400, { error: "Unknown status." });
    const f = state.freeagents.find(x => x.id === body.id);
    if (!f) return send(res, 404, { error: "Player not found. Press Refresh." });
    f.status = body.status;
    save();
    return send(res, 200, { ok: true, status: f.status });
  }

  // Delete a free agent completely
  if (route === "DELETE /api/freeagent") {
    const id = url.searchParams.get("id");
    const before = state.freeagents.length;
    state.freeagents = state.freeagents.filter(x => x.id !== id);
    if (state.freeagents.length === before) return send(res, 404, { error: "Player not found. Press Refresh." });
    save();
    return send(res, 200, { players: adminFreeAgents() });
  }

  // ---------- Hilaga Series team registrations (added): admin only ----------
  if (route === "GET /api/team-registrations") return send(res, 200, { registrations: state.teamregs });

  if (route === "PUT /api/team-registration-status") {
    const body = await readJson(req);
    if (TR_STATUSES.indexOf(body.status) === -1) return send(res, 400, { error: "Unknown status." });
    const t = state.teamregs.find(x => x.id === body.id);
    if (!t) return send(res, 404, { error: "Team not found. Press Refresh." });
    t.status = body.status;
    save();
    return send(res, 200, { ok: true, status: t.status });
  }

  if (route === "DELETE /api/team-registration") {
    const id = url.searchParams.get("id");
    const before = state.teamregs.length;
    state.teamregs = state.teamregs.filter(x => x.id !== id);
    if (state.teamregs.length === before) return send(res, 404, { error: "Team not found. Press Refresh." });
    save();
    return send(res, 200, { registrations: state.teamregs });
  }

  return send(res, 404, { error: "Not found." });
}

// ---------- static files ----------
const TYPES = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".json": "application/json", ".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".gif": "image/gif", ".svg": "image/svg+xml", ".ico": "image/x-icon", ".txt": "text/plain; charset=utf-8"
};
const PRIVATE = new Set(["server.js", "package.json", "package-lock.json", "readme.txt"]);

function serveStatic(req, res, url) {
  if (req.method !== "GET" && req.method !== "HEAD") { res.writeHead(405); return res.end(); }
  let rel;
  try { rel = decodeURIComponent(url.pathname); } catch (e) { res.writeHead(400); return res.end("Bad request"); }
  // Clean URLs: /schedule serves schedule.html; /schedule.html and /index redirect to the clean address
  if (/\.html$/i.test(rel) || rel === "/index") {
    const clean = rel === "/index" || rel.toLowerCase() === "/index.html" ? "/" : rel.replace(/\.html$/i, "");
    res.writeHead(301, { Location: clean + url.search });
    return res.end();
  }
  if (rel === "/") rel = "/index.html";
  else if (!path.extname(rel)) rel = rel.replace(/\/$/, "") + ".html";
  const file = path.normalize(path.join(ROOT, rel));
  const inside = path.relative(ROOT, file);
  const first = inside.split(path.sep)[0];
  if (inside.startsWith("..") || path.isAbsolute(inside) || first.startsWith(".") ||
      first === "data" || first === "node_modules" || PRIVATE.has(inside.toLowerCase())) {
    res.writeHead(404); return res.end("Not found");
  }
  fs.stat(file, function (err, st) {
    if (err || !st.isFile()) { res.writeHead(404, { "Content-Type": "text/plain" }); return res.end("Page not found"); }
    const type = TYPES[path.extname(file).toLowerCase()] || "application/octet-stream";
    const html = type.startsWith("text/html");
    res.writeHead(200, {
      "Content-Type": type,
      "Content-Length": st.size,
      "Cache-Control": html || file.endsWith(".js") || file.endsWith(".css") ? "no-cache" : "public, max-age=86400",
      "X-Content-Type-Options": "nosniff"
    });
    if (req.method === "HEAD") return res.end();
    fs.createReadStream(file).pipe(res);
  });
}

const server = http.createServer(function (req, res) {
  const url = new URL(req.url, "http://localhost");
  if (url.pathname.startsWith("/api/")) {
    api(req, res, url).catch(function (e) {
      send(res, 400, { error: e && e.message ? e.message : "Bad request." });
    });
  } else {
    serveStatic(req, res, url);
  }
});

server.listen(PORT, function () {
  console.log("PSL site running at http://localhost:" + PORT);
  console.log("Scores are saved in " + DATA_FILE);
});
