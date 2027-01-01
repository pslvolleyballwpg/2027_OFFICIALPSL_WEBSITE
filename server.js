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

const UPLOAD_DIR = path.join(DATA_DIR, "uploads");
const BACKUP_DIR = path.join(DATA_DIR, "backups");
fs.mkdirSync(UPLOAD_DIR, { recursive: true });
fs.mkdirSync(BACKUP_DIR, { recursive: true });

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

// ---------- private address of the admin page ----------
// Set ADMIN_PATH on Render, e.g. ADMIN_PATH = courtside-7k2m9x  ->  yoursite/courtside-7k2m9x
// Then /admin shows "not found". Without ADMIN_PATH the admin page stays at /admin.
const ADMIN_PATH = (process.env.ADMIN_PATH || "").trim().replace(/^.*\//, "").toLowerCase();
const ADMIN_HIDDEN = /^[a-z0-9-]{8,60}$/.test(ADMIN_PATH) && !fs.existsSync(path.join(ROOT, ADMIN_PATH + ".html"));
if (process.env.ADMIN_PATH && !ADMIN_HIDDEN) console.log("ADMIN_PATH was ignored: use 8 to 60 letters, numbers or dashes. The admin page is still at /admin.");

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

// ---------- Events, past events, news, photos, partners, website settings ----------
// All saved in the same scores.json. Uploaded pictures are files in DATA_DIR/uploads.
//   event    = the current season or tournament (null = the one written in psl-core.js)
//   past     = finished events, each with its own schedule, results, names and rosters
state.event = null; state.past = []; state.news = []; state.photos = []; state.partners = [];
state.settings = { off: [], reg: { title: "Hilaga Series 2027 team registration is open", deadline: "2027-01-30" } };
try {
  const s = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
  if (s.event) state.event = s.event;
  ["past", "news", "photos", "partners"].forEach(k => { if (Array.isArray(s[k])) state[k] = s[k]; });
  if (s.settings) state.settings = Object.assign(state.settings, s.settings);
} catch (e) { /* first run */ }

// Pages an admin can switch off. key -> page names (without .html)
const TABS = {
  teams: ["teams", "team"], schedule: ["schedule", "day2"], standings: ["standings"], news: ["news"], rules: ["rules"],
  event: ["tournamentpage"], past: ["past-events"], programs: ["programs"], gallery: ["gallery"], about: ["about"],
  contact: ["contact"], register: ["teamregistration"], freeagents: ["freeagents"], captain: ["captain"], waiver: ["waiver"]
};
// Team logos: { team code: "/uploads/..." }, added by captains or the admin
state.logos = {};
try { state.logos = JSON.parse(fs.readFileSync(DATA_FILE, "utf8")).logos || {}; } catch (e) { /* first run */ }
function setLogo(code, url) {
  const old = state.logos[code];
  if (url) state.logos[code] = url; else delete state.logos[code];
  save();
  if (old && old !== url) dropUnused([old]);
}
const isOff = key => state.settings.off.indexOf(key) !== -1;
const newId = () => crypto.randomBytes(6).toString("hex");
const text = (v, max) => String(v == null ? "" : v).trim().replace(/\s+/g, " ").slice(0, max);
const isDate = v => /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(new Date(v + "T00:00:00Z"));
const UPLOAD_URL = /^\/uploads\/[a-f0-9]{24}\.(jpg|png|webp)$/;
const webLink = v => { v = text(v, 300); if (v && !/^https?:\/\//i.test(v)) v = "https://" + v; try { return v ? new URL(v).href : ""; } catch (e) { return ""; } };

function snapshot() {
  return { id: Core.eventOf(state).id, event: Object.assign({}, Core.eventOf(state)), results: state.results, names: state.names, rosters: state.rosters, logos: state.logos, waivers: state.waivers, captain: state.captain, archived: Date.now() };
}
function isBlank() { return !Core.isBuiltin(state) && !state.event.games.length && !Object.keys(state.results).length; }
function backup() { // keeps the last 10 copies made before big changes
  try {
    fs.writeFileSync(path.join(BACKUP_DIR, "scores-" + new Date().toISOString().replace(/[:.]/g, "-") + ".json"), JSON.stringify(state));
    fs.readdirSync(BACKUP_DIR).filter(f => /^scores-.*\.json$/.test(f)).sort().slice(0, -10).forEach(f => fs.unlinkSync(path.join(BACKUP_DIR, f)));
  } catch (e) { console.log("Backup failed: " + e.message); }
}
function dropUnused(urls) { // delete picture files nothing on the site uses any more
  const all = JSON.stringify(state);
  urls.forEach(u => { if (UPLOAD_URL.test(u) && all.indexOf(u) === -1) fs.unlink(path.join(UPLOAD_DIR, path.basename(u)), () => {}); });
}
function readEvent(body, base) {
  const sets = (v, old) => Core.BEST_OF.indexOf(Number(v)) !== -1 ? Number(v) : old || 3;
  const e = Object.assign({}, base, {
    name: text(body.name, 80), short: text(body.short, 24) || text(body.name, 24), type: body.type === "league" ? "league" : "tournament",
    start: String(body.start || ""), end: String(body.end || body.start || ""), location: text(body.location, 80),
    bestOf: sets(body.bestOf, base.bestOf), bestOfPlayoffs: sets(body.bestOfPlayoffs, base.bestOfPlayoffs),
    description: String(body.description == null ? "" : body.description).trim().slice(0, 4000)
  });
  if (!e.name) throw new Error("Please enter a name.");
  if (!isDate(e.start) || !isDate(e.end)) throw new Error("Please choose the start and end dates.");
  if (e.end < e.start) throw new Error("The end date is before the start date.");
  return e;
}
function readSchedule(body) {
  if (!Array.isArray(body.teams) || !Array.isArray(body.games)) throw new Error("Schedule missing.");
  if (body.teams.length > 120) throw new Error("At most 120 teams.");
  if (body.games.length > 800) throw new Error("At most 800 games.");
  const teams = [], names = {}, div = {}, seen = {};
  body.teams.forEach(t => {
    const code = String(t.code || ""), name = text(t.name, 40);
    if (!/^[MW]\d{1,3}$/.test(code) || div[code]) throw new Error("Team list has a bad code. Reload the page and try again.");
    if (!name) throw new Error("Every team needs a name.");
    const d = t.div === "W" ? "W" : "M", key = d + name.toLowerCase();
    if (seen[key]) throw new Error(name + " is in the " + Core.DIV_LABEL[d] + " team list twice.");
    seen[key] = true; div[code] = d; names[code] = name;
    teams.push({ code: code, div: d, pool: text(t.pool, 14) });
  });
  const nums = {}, ids = {};
  body.games.forEach(g => { nums[g.num] = (nums[g.num] || 0) + 1; });
  const games = body.games.map(g => {
    const at = "Game " + g.num + ": ";
    if (!Number.isInteger(g.num) || g.num < 1 || g.num > 9999 || nums[g.num] > 1) throw new Error(at + "game numbers must be different whole numbers.");
    if (!/^[\w-]{4,24}$/.test(g.id || "") || ids[g.id]) throw new Error(at + "bad id. Reload the page and try again.");
    ids[g.id] = true;
    const o = { id: g.id, num: g.num, div: g.div === "W" ? "W" : "M", date: String(g.date || ""), time: String(g.time || ""), location: text(g.location, 80), court: text(g.court, 24),
      stage: Core.STAGE_LABEL[g.stage] ? g.stage : "REG", group: text(g.group, 30), home: String(g.home || ""), away: String(g.away || ""), official: text(g.official, 40) };
    if (Core.BEST_OF.indexOf(Number(g.bestOf)) !== -1) o.bestOf = Number(g.bestOf); // left out = same as the event
    if (!isDate(o.date)) throw new Error(at + "please set the date.");
    const min = Core.minutesOf(o.time);
    if (o.time && (min === null || min > 1439)) throw new Error(at + "the time is not valid.");
    [o.home, o.away].forEach(ref => {
      if (ref === "") return;
      const p = ref.match(/^([WLS]):(\d{1,4})$/);
      if (p ? (p[1] !== "S" && (!nums[p[2]] || Number(p[2]) === o.num)) : div[ref] !== o.div) throw new Error(at + "please choose the teams again.");
      if (p && o.stage === "REG") throw new Error(at + "regular games need two actual teams.");
    });
    if (o.home && o.home === o.away) throw new Error(at + "a team cannot play itself.");
    return o;
  });
  return { teams: teams, games: games, names: names };
}
const newsOut = n => ({ id: n.id, title: n.title, body: n.body, date: n.date, images: n.images, published: n.published });
function publicNews() { return state.news.filter(n => n.published).sort((a, b) => b.date.localeCompare(a.date) || b.time - a.time).map(newsOut); }
function pastSummary(p) {
  const list = [];
  ["M", "W"].forEach(d => Core.champions(p, d).forEach(c => { if (c.code) list.push({ div: d, label: c.label, name: p.names[c.code] || c.code }); }));
  const e = p.event;
  return { id: p.id, name: e.name, type: e.type, start: e.start, end: e.end, location: e.location, champions: list };
}
// Small facts every page needs, written into the page itself so menus never flicker
function siteInfo() {
  const e = Core.eventOf(state);
  return {
    event: { id: e.id, builtin: Core.isBuiltin(state), name: e.name, short: e.short, type: e.type, start: e.start, end: e.end, location: e.location, description: e.description,
      playoffs: Core.isBuiltin(state) || e.games.some(g => g.stage !== "REG") },
    off: state.settings.off, captain: !!state.captain.day, reg: state.settings.reg, news: publicNews().length, past: state.past.length,
    partners: state.partners.map(p => ({ name: p.name, url: p.url, logo: p.logo }))
  };
}
function lockupHtml() {
  const e = Core.eventOf(state), h = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const d = iso => { const x = new Date(iso + "T12:00:00Z"); return { d: x.getUTCDate(), m: x.toLocaleDateString("en-CA", { month: "short", timeZone: "UTC" }).replace(".", ""), y: x.getUTCFullYear() }; };
  const a = d(e.start), b = d(e.end);
  const when = e.start === e.end ? a.d + " " + a.m + "<br>" + a.y : a.m === b.m && a.y === b.y ? a.d + "&ndash;" + b.d + " " + a.m + "<br>" + a.y : a.d + " " + a.m + " &ndash;<br>" + b.d + " " + b.m + " " + b.y;
  return '<a class="lockup" href="' + (isOff("event") ? "/" : "/tournamentpage") + '"><strong>' + h(e.short) + "</strong><span>" + when + "</span></a>";
}
// Is DATA_DIR on its own disk? On Render, anything else is erased by the next deploy.
function storageOk() {
  if (!process.env.RENDER) return true;
  try { return fs.statSync(DATA_DIR).dev !== fs.statSync(ROOT).dev; } catch (e) { return false; }
}
function adminSite() {
  return { event: Core.eventOf(state), blank: isBlank(), settings: state.settings, news: state.news.map(newsOut), photos: state.photos, partners: state.partners,
    past: state.past.map(pastSummary), storageOk: storageOk(),
    captain: captainAdmin(),
    regTeams: state.teamregs.filter(t => t.status !== "Withdrawn" && !codeOfReg(t.id)).map(t => ({ reg: t.id, name: t.team.slice(0, 40), div: /^W/.test(t.division) ? "W" : "M" })) };
}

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

// ---------- Captains finalize their own rosters ----------
// state.captain = { day, time, min, max, note, teams: { code: { key, reg, draft, saved, done } } }   PRIVATE, never sent to the public site.
//   key  = secret part of the team's private link      reg  = the team registration it belongs to
//   draft = saved for later, not public yet            done = when the captain submitted the roster (then it is in state.rosters)
function newCaptain(old) {
  return { day: "", time: "23:59", min: old ? old.min : TR_MIN, max: old ? old.max : TR_MAX, note: "", teams: {} };
}
state.captain = newCaptain();
try {
  const c = JSON.parse(fs.readFileSync(DATA_FILE, "utf8")).captain;
  if (c && c.teams) state.captain = Object.assign(state.captain, c);
} catch (e) { /* first run */ }
// Winnipeg time. Manitoba stays on UTC-5 all year since Nov 1, 2026. "Etc/GMT+5" means UTC-5 and works even on
// servers and phones that have not been updated for that change. The other files use the same zone.
const CAPTAIN_TZ = "Etc/GMT+5";
function captainCloses() { // the deadline as a real moment, in Winnipeg time
  if (!state.captain.day) return 0;
  const wall = Date.parse(state.captain.day + "T" + state.captain.time + ":00Z");
  const offset = ms => {
    const p = {};
    new Intl.DateTimeFormat("en-US", { timeZone: CAPTAIN_TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
      .formatToParts(new Date(ms)).forEach(x => { p[x.type] = x.value; });
    return Date.UTC(+p.year, p.month - 1, +p.day, +p.hour, +p.minute) - ms;
  };
  return wall - offset(wall - offset(wall)) + 59999; // to the end of that minute
}
const captainOpen = () => !isOff("captain") && Date.now() <= captainCloses();
function captainTeam(code) {
  const t = state.captain.teams[code] || (state.captain.teams[code] = {});
  if (!t.key) t.key = crypto.randomBytes(16).toString("hex");
  if (!t.tid) t.tid = newId();                                    // stays with this team, so signatures can never move to another one
  if (!t.sign) t.sign = crypto.randomBytes(16).toString("hex");   // secret part of the players' waiver link (cannot edit the roster)
  return t;
}
const codeOfReg = id => Object.keys(state.captain.teams).find(c => state.captain.teams[c].reg === id) || "";
const regOf = code => { const t = state.captain.teams[code]; return (t && t.reg && state.teamregs.find(r => r.id === t.reg)) || null; };
function linkCaptain(code, reg) {
  if (!state.teamregs.some(r => r.id === reg)) return;
  const old = codeOfReg(reg);
  if (old && old !== code) return;
  const t = captainTeam(code);
  if (t.reg !== reg) { t.reg = reg; t.key = crypto.randomBytes(16).toString("hex"); delete t.draft; }
}
// The list a captain starts from: saved for later, else the public roster, else the registration
function workingRoster(code) {
  const t = state.captain.teams[code] || {}, reg = regOf(code);
  if (t.draft) return t.draft;
  if (state.rosters[code]) return state.rosters[code].map(p => {
    const cap = /^Captain\b,?\s*/i.test(p.role || "");
    return { name: p.name, number: p.number || "", position: (p.role || "").replace(/^Captain\b,?\s*/i, ""), captain: cap };
  });
  return reg ? reg.players.map((p, i) => ({ name: p.first + " " + p.last, number: "", position: p.position, captain: i === 0 })) : [];
}
function readPlayers(list, final) {
  if (!Array.isArray(list) || list.length > 60) throw new Error("Players missing.");
  const out = [], names = {}, nums = {};
  let captains = 0;
  list.forEach(p => {
    p = p || {};
    const name = text(p.name, 50), number = text(p.number, 3), position = TR_POSITIONS.indexOf(p.position) !== -1 ? p.position : "";
    if (!name && !number && !position) return; // skip empty rows
    if (!name) throw new Error("One player has no name. Add a name or remove the row.");
    if (number && !/^\d{1,3}$/.test(number)) throw new Error(name + ": the jersey number must be 0 to 999.");
    if (final) {
      if (!position) throw new Error(name + ": please choose a position.");
      if (names[name.toLowerCase()]) throw new Error(name + " is on the list twice.");
      if (number && nums[Number(number)]) throw new Error(name + " and " + nums[Number(number)] + " both have number " + number + ".");
      names[name.toLowerCase()] = true;
      if (number) nums[Number(number)] = name;
    }
    if (p.captain === true) captains++;
    out.push({ name: name, number: number, position: position, captain: p.captain === true && captains === 1 });
  });
  if (out.length > state.captain.max) throw new Error("Rosters can have at most " + state.captain.max + " players.");
  if (final && out.length < state.captain.min) throw new Error("Your roster needs at least " + state.captain.min + " players. You have " + out.length + ".");
  if (final && !captains) throw new Error("Please choose the team captain.");
  return out;
}
function publishRoster(code, players) {
  const t = captainTeam(code);
  state.rosters[code] = players.map(p => ({ name: p.name, number: p.number, role: (p.captain ? "Captain, " : "") + p.position }));
  delete t.draft; t.saved = t.done = Date.now();
}
function captainView(code) {
  if (!state.captain.teams[code].sign || !state.captain.teams[code].tid) { captainTeam(code); save(); }
  const t = state.captain.teams[code], team = Core.teamsOf(state, Core.divOf(state, code)).find(x => x.code === code);
  return {
    team: state.names[code] || code, code: code, division: Core.DIV_LABEL[Core.divOf(state, code)], pool: team.pool || "", event: Core.eventOf(state).name,
    open: captainOpen(), closes: captainCloses(), min: state.captain.min, max: state.captain.max, note: state.captain.note, positions: TR_POSITIONS,
    players: workingRoster(code), logo: state.logos[code] || "", draft: !!t.draft, saved: t.saved || 0, done: t.done || 0,
    sign: isOff("waiver") ? "" : t.sign, signed: signedFor(code).map(w => w.name)
  };
}
function captainAdmin() {
  const c = state.captain, list = [];
  ["M", "W"].forEach(d => Core.teamsOf(state, d).forEach(x => {
    const t = c.teams[x.code] || {}, r = regOf(x.code);
    list.push({ code: x.code, div: d, name: state.names[x.code] || x.code, key: t.key || "", logo: state.logos[x.code] || "", done: t.done || 0, saved: t.saved || 0, draft: !!t.draft, count: workingRoster(x.code).length, players: workingRoster(x.code),
      reg: r ? { ref: r.ref, status: r.status, captain: r.captain.first + " " + r.captain.last, email: r.captain.email, phone: r.captain.phone } : null });
  }));
  return { day: c.day, time: c.time, min: c.min, max: c.max, note: c.note, open: captainOpen(), closes: captainCloses(), teams: list };
}
const teamRegs = () => state.teamregs.map(t => Object.assign({ inEvent: !!codeOfReg(t.id) }, t));
// wrong sign-ins, counted per device and per email address
const captainFails = new Map();
function captainBlocked(keys, fail) {
  return keys.map(k => {
    let f = captainFails.get(k);
    if (!f || Date.now() - f.first > 30 * 60 * 1000) { f = { first: Date.now(), count: 0 }; if (fail) captainFails.set(k, f); }
    if (fail) f.count++;
    return f.count >= 10;
  }).some(Boolean);
}
function captainCode(req) { // which team the private key belongs to
  const m = (req.headers.authorization || "").match(/^Captain ([a-f0-9]{32})$/);
  if (!m) return "";
  const given = Buffer.from(m[1]);
  const code = Object.keys(state.captain.teams).find(c => { const k = Buffer.from(state.captain.teams[c].key || ""); return k.length === given.length && crypto.timingSafeEqual(k, given); });
  const reg = code && regOf(code);
  return code && Core.divOf(state, code) && !(reg && reg.status === "Withdrawn") ? code : "";
}

// ---------- Player waivers ----------
// Every player signs for themselves at /waiver#<team's sign key>.   PRIVATE: only the admin sees the details.
//   state.waivers    = signatures for the current event (past events keep their own)
//   state.waiverText = the text in use; {event} and {dates} are filled in
//   state.waiverDocs = { id: { waiver, terms } }, the exact words behind every signature, kept even if the text changes
state.waivers = []; state.waiverDocs = {};
state.waiverText = {
  waiver: `I acknowledge and agree to the terms and conditions set forth in this waiver form and media permission document for my participation in {event} ({dates}).
Acknowledgment of Risks: I understand that participation in volleyball involves certain inherent risks, including but not limited to physical injury, property damage, and other losses that may arise due to the nature of the sport.
Assumption of Responsibility: I voluntarily assume all risks associated with my participation in {event}, and I agree to hold harmless the organizers, sponsors, and affiliates of {event} from any liability arising from my participation.
Medical Attention: In the event of any injury or medical emergency during {event}, I authorize the officials to seek medical attention and treatment as deemed necessary.
Media Release: I grant permission to the organizers of {event} and their affiliates to use my name, likeness, voice, and any photographs, videos, or other media recordings of me captured during the event for promotional and marketing purposes, without any compensation to me.
Compliance with Rules: I agree to abide by all rules, regulations, and instructions provided by the league officials and organizers throughout the duration of the event.
Participants under 18: The parent or legal guardian's signature confirms their acknowledgment and agreement to this waiver and the terms and conditions on behalf of the minor participant.`,
  terms: `I agree to follow PSL rules, respect officials, opponents and venues, and accept the league's decisions on scheduling and conduct.
A maximum of 2 non-Filipino players are allowed on the court and on the roster.
My name, jersey number and position appear on my team's page on the PSL website.
Participation is at my own risk. The details I submit are used only for PSL league communication and records.
The information I provide is accurate.`
};
try {
  const w = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
  if (Array.isArray(w.waivers)) state.waivers = w.waivers;
  if (w.waiverDocs) state.waiverDocs = w.waiverDocs;
  if (w.waiverText) state.waiverText = w.waiverText;
} catch (e) { /* first run */ }
const sameName = v => String(v || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
function waiverDoc() { // the text as a player of the current event reads it
  const e = Core.eventOf(state), day = d => new Date(d + "T12:00:00Z").toLocaleDateString("en-CA", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
  const fill = t => t.replace(/\{event\}/g, () => e.name).replace(/\{dates\}/g, () => day(e.start) + (e.end !== e.start ? " to " + day(e.end) : ""));
  const d = { waiver: fill(state.waiverText.waiver), terms: fill(state.waiverText.terms) };
  d.id = crypto.createHash("sha256").update(JSON.stringify([d.waiver, d.terms])).digest("hex").slice(0, 16);
  return d;
}
function waiverTeam(req) {
  const m = (req.headers.authorization || "").match(/^Waiver ([a-f0-9]{32})$/);
  if (!m || isOff("waiver")) return "";
  const given = Buffer.from(m[1]);
  const code = Object.keys(state.captain.teams).find(c => { const k = Buffer.from(state.captain.teams[c].sign || ""); return k.length === given.length && crypto.timingSafeEqual(k, given); });
  return code && Core.divOf(state, code) ? code : "";
}
const signedFor = code => { const t = state.captain.teams[code]; return t && t.tid ? state.waivers.filter(w => w.tid === t.tid) : []; };
function waiverView(code) {
  const done = {}; signedFor(code).forEach(w => { done[sameName(w.name)] = true; });
  const d = waiverDoc();
  return { event: Core.eventOf(state).name, team: state.names[code] || code, division: Core.DIV_LABEL[Core.divOf(state, code)], logo: state.logos[code] || "", waiver: d.waiver, terms: d.terms, doc: d.id,
    players: workingRoster(code).filter(p => p.name).map(p => ({ name: p.name, signed: !!done[sameName(p.name)] })) };
}
function waiverAdmin(pastId) { // who signed, who did not; for the current or a past event
  const p = pastId ? state.past.find(x => x.id === pastId) : null, src = p || state;
  if (pastId && !p) return null;
  const teams = [], used = {};
  let made = false;
  ["M", "W"].forEach(d => Core.teamsOf(src, d).forEach(x => {
    let t = ((src.captain || {}).teams || {})[x.code];
    if (!p && (!t || !t.sign || !t.tid)) { t = captainTeam(x.code); made = true; }
    const sigs = (src.waivers || []).filter(w => t && w.tid === t.tid), by = {};
    sigs.forEach(w => { by[sameName(w.name)] = w.id; used[w.id] = true; });
    const names = (p ? src.rosters[x.code] || [] : workingRoster(x.code)).map(r => r.name).filter(Boolean), on = {};
    names.forEach(n => { on[sameName(n)] = true; });
    teams.push({ code: x.code, div: d, name: src.names[x.code] || x.code, sign: p || !t ? "" : t.sign, players: names.map(n => ({ name: n, id: by[sameName(n)] || "" })), extra: sigs.filter(w => !on[sameName(w.name)]).map(w => w.id) });
  }));
  if (made) save();
  return { teams: teams, removed: (src.waivers || []).filter(w => !used[w.id]).map(w => w.id), waivers: src.waivers || [], docs: state.waiverDocs, text: state.waiverText, on: !isOff("waiver"), event: Core.eventOf(src).name, past: state.past.map(x => ({ id: x.id, name: x.event.name })) };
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
function readJson(req, max) {
  return new Promise(function (resolve, reject) {
    let size = 0;
    const chunks = [];
    req.on("data", function (c) {
      size += c.length;
      if (size > (max || 50000)) { reject(new Error("Request too large.")); req.destroy(); return; }
      chunks.push(c);
    });
    req.on("end", function () {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString() || "{}")); }
      catch (e) { reject(new Error("Invalid JSON.")); }
    });
    req.on("error", reject);
  });
}
function readImage(req, max) { // raw picture bytes; the type is checked from the bytes, not the file name
  return new Promise(function (resolve, reject) {
    let size = 0; const chunks = [];
    req.on("data", function (c) {
      size += c.length;
      if (size > (max || 8000000)) { reject(new Error("That picture is too large.")); req.destroy(); return; }
      chunks.push(c);
    });
    req.on("end", function () {
      const b = Buffer.concat(chunks);
      const ext = b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff ? "jpg" : b.slice(0, 8).toString("hex") === "89504e470d0a1a0a" ? "png"
        : b.slice(0, 4).toString() === "RIFF" && b.slice(8, 12).toString() === "WEBP" ? "webp" : "";
      ext ? resolve({ bytes: b, ext: ext }) : reject(new Error("Please choose a JPG, PNG or WebP picture."));
    });
    req.on("error", reject);
  });
}
function publicState() { return { results: state.results, names: state.names, rosters: state.rosters, updated: state.updated, event: state.event, logos: state.logos }; }

// ---------- API ----------
async function api(req, res, url) {
  const route = req.method + " " + url.pathname;

  if (route === "GET /api/state") return send(res, 200, publicState());
  if (route === "GET /api/news") return send(res, 200, { news: isOff("news") ? [] : publicNews() });
  if (route === "GET /api/photos") {
    const albums = [];
    state.photos.forEach(p => {
      let a = albums.find(x => x.name.toLowerCase() === p.album.toLowerCase());
      if (!a) albums.push(a = { name: p.album, photos: [] });
      a.photos.push(p.url);
    });
    return send(res, 200, { albums: albums });
  }
  if (route === "GET /api/past") {
    if (isOff("past")) return send(res, 404, { error: "Not found." });
    const id = url.searchParams.get("id");
    if (!id) return send(res, 200, { events: state.past.map(pastSummary) });
    const p = state.past.find(x => x.id === id);
    return p ? send(res, 200, { results: p.results, names: p.names, rosters: p.rosters, updated: p.archived, event: p.event, logos: p.logos || {} }) : send(res, 404, { error: "Event not found." });
  }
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
    if (!Core.divOf(state, body.code)) return send(res, 400, { error: "Please choose your team." });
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
      division: Core.divOf(state, body.code) === "W" ? "Women's" : "Men's",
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
    if (isOff("freeagents")) return send(res, 403, { error: "Free agent sign-up is closed right now." });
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
    if (isOff("register")) return send(res, 403, { error: "Team registration is closed right now." });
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

  // ---------- captains ----------
  if (route === "POST /api/captain/login") {
    if (isOff("captain")) return send(res, 403, { error: "Roster editing is not available right now." });
    const body = await readJson(req);
    const email = text(body.email, 100).toLowerCase(), ref = text(body.ref, 20).toUpperCase().replace(/\s/g, "");
    const who = ["ip " + clientIp(req), "mail " + email];
    if (captainBlocked(who)) return send(res, 429, { error: "Too many tries. Please wait 30 minutes, or use the private link from PSL." });
    const r = state.teamregs.find(x => x.ref === ref && x.captain.email === email && x.status !== "Withdrawn");
    if (!r) { captainBlocked(who, true); return send(res, 401, { error: "That email and registration number do not match a team. Check both and try again." }); }
    const code = codeOfReg(r.id);
    if (!code || !Core.divOf(state, code)) return send(res, 409, { error: r.team + " is registered but has not been added to " + Core.eventOf(state).name + " yet. PSL will let you know when rosters open." });
    return send(res, 200, { key: captainTeam(code).key });
  }
  if (route === "POST /api/captain/logo" || route === "DELETE /api/captain/logo") {
    const code = isOff("captain") ? "" : captainCode(req);
    if (!code) return send(res, 401, { error: "This link no longer works. Sign in below, or ask PSL for a new link." });
    if (!captainOpen()) return send(res, 403, { error: "The deadline has passed, so the logo can no longer be changed. Contact PSL if you need help.", locked: true });
    if (req.method === "DELETE") { setLogo(code, ""); return send(res, 200, { logo: "" }); }
    const img = await readImage(req, 2000000);
    const name = crypto.randomBytes(12).toString("hex") + "." + img.ext;
    fs.writeFileSync(path.join(UPLOAD_DIR, name), img.bytes);
    setLogo(code, "/uploads/" + name);
    return send(res, 200, { logo: state.logos[code] });
  }
  if (route === "GET /api/captain" || route === "PUT /api/captain") {
    const code = isOff("captain") ? "" : captainCode(req);
    if (!code) return send(res, 401, { error: "This link no longer works. Sign in below, or ask PSL for a new link." });
    if (req.method === "PUT") {
      const body = await readJson(req);
      if (!captainOpen()) return send(res, 403, { error: state.captain.day ? "Rosters are locked. The deadline has passed. Contact PSL if you need a change." : "Rosters are not open for changes yet.", locked: true });
      let players;
      try { players = readPlayers(body.players, body.submit === true); } catch (e) { return send(res, 400, { error: e.message }); }
      const t = captainTeam(code);
      if (body.submit === true) publishRoster(code, players);
      else { t.draft = players; t.saved = Date.now(); }
      save();
    }
    return send(res, 200, captainView(code));
  }

  // ---------- player waivers ----------
  if (route === "GET /api/waiver" || route === "POST /api/waiver") {
    const code = waiverTeam(req);
    if (!code) return send(res, 401, { error: isOff("waiver") ? "Waiver signing is not available right now." : "This waiver link does not work. Ask your captain for the link to your team's waiver." });
    if (req.method === "GET") return send(res, 200, waiverView(code));
    const b = await readJson(req), d = waiverDoc(), mail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const w = { id: newId(), time: Date.now(), tid: state.captain.teams[code].tid, team: state.names[code] || code, division: Core.DIV_LABEL[Core.divOf(state, code)], event: Core.eventOf(state).name,
      reg: (regOf(code) || {}).ref || "", name: text(b.name, 60), email: text(b.email, 100).toLowerCase(), phone: text(b.phone, 30), minor: b.minor === true,
      guardian: b.minor === true ? text(b.guardian, 60) : "", signature: text(b.signature, 60), doc: d.id };
    if (w.name.length < 3 || !/\s/.test(w.name)) return send(res, 400, { error: "Please enter the player's first and last name." });
    if (typeof b.minor !== "boolean") return send(res, 400, { error: "Please choose whether the player is 18 or older." });
    if (!mail.test(w.email)) return send(res, 400, { error: "Please enter a valid email address." });
    if (w.phone.replace(/\D/g, "").length < 7) return send(res, 400, { error: "Please enter a valid phone number." });
    if (w.minor && (w.guardian.length < 3 || !/\s/.test(w.guardian))) return send(res, 400, { error: "Please enter the parent or legal guardian's first and last name." });
    if (w.minor && sameName(w.guardian) === sameName(w.name)) return send(res, 400, { error: "A parent or legal guardian must sign for a player under 18." });
    if (b.agreeWaiver !== true || b.agreeTerms !== true) return send(res, 400, { error: "Please read and check both the waiver and the terms and conditions." });
    if (sameName(w.signature) !== sameName(w.minor ? w.guardian : w.name)) return send(res, 400, { error: "The signature must match " + (w.minor ? "the parent or guardian's" : "the player's") + " full name: " + (w.minor ? w.guardian : w.name) + "." });
    if (b.doc !== d.id) return send(res, 409, { error: "The waiver was updated while you had it open. Please read it again and sign.", changed: true });
    const mine = signedFor(code);
    if (mine.some(x => sameName(x.name) === sameName(w.name))) return send(res, 409, { error: w.name + " has already signed for " + w.team + ". If this was not you, contact PSL." });
    if (mine.length >= 80) return send(res, 400, { error: "This team has too many signatures. Please contact PSL." });
    state.waiverDocs[d.id] = { waiver: d.waiver, terms: d.terms };
    state.waivers.push(w);
    save();
    return send(res, 200, { id: w.id, time: w.time, name: w.name, team: w.team, event: w.event });
  }

  // everything below needs the admin token
  if (!isAdmin(req)) return send(res, 401, { error: "Please log in again." });

  if (route === "PUT /api/result") {
    const body = await readJson(req);
    const game = Core.games(state).find(g => g.id === body.id);
    if (!game) return send(res, 400, { error: "Unknown match." });
    const c = Core.cleanSets(body.sets);
    if (!c.ok) return send(res, 400, { error: c.error });
    if (c.sets.length === 0) return send(res, 400, { error: "Enter at least one set score (or use Clear)." });
    if (!game.ready) return send(res, 400, { error: "This game's teams are not decided yet. Finish the earlier games first." });
    const entry = { sets: c.sets, updated: Date.now() };
    // Remember who played, so a later change to the matchup is flagged instead of silently kept
    if (game.stage !== "REG" || !Core.isBuiltin(state)) entry.teams = [game.home.code, game.away.code];
    const wrong = Core.checkResult(state, c.sets, game.best);
    if (wrong) return send(res, 400, { error: wrong });
    state.results[game.id] = entry;
    save();
    return send(res, 200, publicState());
  }

  if (route === "DELETE /api/result") {
    const id = url.searchParams.get("id");
    if (!state.results[id]) return send(res, 400, { error: "That result is already cleared." });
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
      if (!Core.divOf(state, code)) return send(res, 400, { error: "Unknown team code " + code + "." });
      const n = String(names[code] || "").trim().replace(/\s+/g, " ");
      if (n.length > 40) return send(res, 400, { error: code + ": name is too long (40 characters max)." });
      if (n && n !== code) next[code] = n;
      if (!n && !Core.isBuiltin(state)) return send(res, 400, { error: "Every team needs a name." });
    }
    state.names = next;
    save();
    return send(res, 200, publicState());
  }

  // ---------- events and schedule ----------
  if (route === "GET /api/admin/site") return send(res, 200, adminSite());
  if (route === "GET /api/backup") return send(res, 200, state, { "Content-Disposition": "attachment" });

  // Start a new season or tournament. The current one moves to Past events.
  if (route === "POST /api/event") {
    const body = await readJson(req);
    const next = readEvent(body, { id: "e" + newId(), teams: [], games: [] });
    let names = {}, rosters = {}, logos = {};
    if (body.keepTeams === true) {
      const map = { M: 0, W: 0 };
      ["M", "W"].forEach(d => Core.teamsOf(state, d).forEach(t => {
        const code = d + (++map[d]);
        next.teams.push({ code: code, div: d, pool: t.pool || "" });
        names[code] = state.names[t.code] || t.code;
        if (state.logos[t.code]) logos[code] = state.logos[t.code];
        if (state.rosters[t.code]) rosters[code] = JSON.parse(JSON.stringify(state.rosters[t.code]));
      }));
    }
    backup();
    if (!isBlank()) state.past.unshift(snapshot());
    state.event = next; state.results = {}; state.names = names; state.rosters = rosters; state.logos = logos; state.waivers = []; state.captain = newCaptain(state.captain);
    save();
    return send(res, 200, { site: adminSite(), state: publicState() });
  }
  if (route === "PUT /api/event") {
    state.event = readEvent(await readJson(req), Core.eventOf(state));
    save();
    return send(res, 200, { site: adminSite(), state: publicState() });
  }
  if (route === "PUT /api/schedule") {
    if (Core.isBuiltin(state)) return send(res, 400, { error: "This tournament's schedule is built in. Start a new season or tournament first." });
    const sent = await readJson(req, 1000000);
    const s = readSchedule(sent);
    state.event = Object.assign({}, state.event, { teams: s.teams, games: s.games });
    state.names = s.names;
    const ids = {}; s.games.forEach(g => { ids[g.id] = true; });
    Object.keys(state.results).forEach(id => { if (!ids[id]) delete state.results[id]; });
    Object.keys(state.rosters).forEach(c => { if (!s.names[c]) delete state.rosters[c]; });
    const goneLogos = Object.keys(state.logos).filter(c => !s.names[c]).map(c => { const u = state.logos[c]; delete state.logos[c]; return u; });
    Object.keys(state.captain.teams).forEach(c => { if (!s.names[c]) delete state.captain.teams[c]; });
    // teams added from Team registrations keep the link to their captain
    sent.teams.forEach(t => { if (t.reg && s.names[t.code]) linkCaptain(t.code, String(t.reg)); });
    save();
    dropUnused(goneLogos);
    return send(res, 200, { site: adminSite(), state: publicState() });
  }
  // Swap: bring a past event back as the current one
  if (route === "POST /api/event/restore") {
    const id = (await readJson(req)).id;
    const p = state.past.find(x => x.id === id);
    if (!p) return send(res, 404, { error: "Event not found." });
    backup();
    state.past = state.past.filter(x => x !== p);
    if (!isBlank()) state.past.unshift(snapshot());
    state.event = p.event; state.results = p.results; state.names = p.names; state.rosters = p.rosters; state.logos = p.logos || {}; state.waivers = p.waivers || []; state.captain = p.captain || newCaptain();
    save();
    return send(res, 200, { site: adminSite(), state: publicState() });
  }
  if (route === "DELETE /api/event") {
    const id = url.searchParams.get("id");
    if (!state.past.some(x => x.id === id)) return send(res, 404, { error: "Event not found." });
    backup();
    state.past = state.past.filter(x => x.id !== id);
    save();
    return send(res, 200, { site: adminSite() });
  }

  // Move registered teams into the current event
  if (route === "POST /api/event/add-teams") {
    const ids = (await readJson(req)).ids;
    if (Core.isBuiltin(state)) return send(res, 400, { error: "This tournament's teams are built in. Start a new season or tournament in the Event tab first." });
    const added = [];
    (Array.isArray(ids) ? ids : []).forEach(id => {
      const r = state.teamregs.find(x => x.id === id);
      if (!r || r.status === "Withdrawn" || codeOfReg(id) || state.event.teams.length >= 120) return;
      const div = /^W/.test(r.division) ? "W" : "M", name = r.team.slice(0, 40);
      // a team typed in earlier with the same name is linked instead of added twice
      let t = state.event.teams.find(x => x.div === div && (state.names[x.code] || "").toLowerCase() === name.toLowerCase());
      if (t && regOf(t.code)) return;
      if (!t) {
        let n = 1; while (Core.divOf(state, div + n)) n++;
        t = { code: div + n, div: div, pool: "" };
        state.event.teams.push(t); state.names[t.code] = name;
      }
      linkCaptain(t.code, id); added.push(name);
    });
    if (!added.length) return send(res, 400, { error: "No team was added. It may already be in the event." });
    save();
    return send(res, 200, { added: added, registrations: teamRegs(), site: adminSite(), state: publicState() });
  }
  if (route === "PUT /api/captain-settings") {
    const b = await readJson(req), min = Number(b.min), max = Number(b.max);
    if (b.day && !isDate(b.day)) return send(res, 400, { error: "Please choose a valid date." });
    if (Core.minutesOf(b.time) === null || Core.minutesOf(b.time) > 1439 || !/^\d\d:/.test(b.time)) return send(res, 400, { error: "Please choose a valid time." });
    if (!Number.isInteger(min) || !Number.isInteger(max) || min < 1 || max > 40 || min > max) return send(res, 400, { error: "Check the player limits. The minimum cannot be more than the maximum, and 40 is the most." });
    Object.assign(state.captain, { day: b.day || "", time: b.time, min: min, max: max, note: String(b.note || "").trim().slice(0, 600) });
    save();
    return send(res, 200, { site: adminSite() });
  }
  // The team's private link. fresh: true makes a new one and stops the old one.
  if (route === "POST /api/captain-link") {
    const b = await readJson(req);
    if (!Core.divOf(state, b.code)) return send(res, 400, { error: "Unknown team." });
    const t = captainTeam(b.code);
    if (b.fresh === true) t.key = crypto.randomBytes(16).toString("hex");
    save();
    return send(res, 200, { key: t.key, site: adminSite() });
  }
  if (route === "GET /api/waivers") {
    const out = waiverAdmin(url.searchParams.get("event"));
    return out ? send(res, 200, out) : send(res, 404, { error: "Event not found." });
  }
  if (route === "DELETE /api/waivers") { // so a player can sign again
    const id = url.searchParams.get("id");
    if (!state.waivers.some(w => w.id === id)) return send(res, 404, { error: "Signature not found." });
    backup();
    state.waivers = state.waivers.filter(w => w.id !== id);
    save();
    return send(res, 200, waiverAdmin());
  }
  if (route === "PUT /api/waiver-text") {
    const b = await readJson(req, 100000), long = v => String(v == null ? "" : v).replace(/\r/g, "").trim().slice(0, 20000);
    if (!long(b.waiver) || !long(b.terms)) return send(res, 400, { error: "The waiver and the terms cannot be empty." });
    state.waiverText = { waiver: long(b.waiver), terms: long(b.terms) };
    save();
    return send(res, 200, waiverAdmin());
  }
  if (route === "PUT /api/team-logo") { // admin sets or removes any team's logo
    const b = await readJson(req);
    if (!Core.divOf(state, b.code)) return send(res, 400, { error: "Unknown team." });
    if (b.logo && !UPLOAD_URL.test(b.logo)) return send(res, 400, { error: "Please choose the picture again." });
    setLogo(b.code, b.logo || "");
    return send(res, 200, { site: adminSite(), state: publicState() });
  }
  // Accept the list a team has now, for a captain who did not submit
  if (route === "POST /api/captain-accept") {
    const b = await readJson(req);
    if (!Core.divOf(state, b.code)) return send(res, 400, { error: "Unknown team." });
    const list = workingRoster(b.code).filter(p => p.name);
    if (!list.length) return send(res, 400, { error: "This team has no players yet." });
    publishRoster(b.code, list);
    save();
    return send(res, 200, { site: adminSite(), state: publicState() });
  }

  // ---------- website: tabs, news, photos, partners ----------
  if (route === "PUT /api/settings") {
    const body = await readJson(req);
    if (Array.isArray(body.off)) state.settings.off = Object.keys(TABS).filter(k => body.off.indexOf(k) !== -1);
    if (body.reg) state.settings.reg = { title: text(body.reg.title, 90), deadline: isDate(body.reg.deadline) ? body.reg.deadline : "" };
    save();
    return send(res, 200, { site: adminSite() });
  }
  if (route === "POST /api/upload") {
    const img = await readImage(req);
    const name = crypto.randomBytes(12).toString("hex") + "." + img.ext;
    fs.writeFileSync(path.join(UPLOAD_DIR, name), img.bytes);
    return send(res, 200, { url: "/uploads/" + name });
  }
  if (route === "PUT /api/news") { // new post, or changes when id is given
    const body = await readJson(req);
    const old = body.id ? state.news.find(n => n.id === body.id) : null;
    if (body.id && !old) return send(res, 404, { error: "Post not found." });
    const n = { id: old ? old.id : newId(), time: old ? old.time : Date.now(), title: text(body.title, 140), body: String(body.body == null ? "" : body.body).trim().slice(0, 20000),
      date: String(body.date || ""), images: (Array.isArray(body.images) ? body.images : []).filter(u => UPLOAD_URL.test(u)).slice(0, 20), published: body.published !== false };
    if (!n.title) return send(res, 400, { error: "Please enter a headline." });
    if (!isDate(n.date)) return send(res, 400, { error: "Please choose a date." });
    if (old) state.news[state.news.indexOf(old)] = n; else state.news.unshift(n);
    save();
    if (old) dropUnused(old.images);
    return send(res, 200, { site: adminSite() });
  }
  if (route === "DELETE /api/news") {
    const n = state.news.find(x => x.id === url.searchParams.get("id"));
    if (!n) return send(res, 404, { error: "Post not found." });
    state.news = state.news.filter(x => x !== n);
    save(); dropUnused(n.images);
    return send(res, 200, { site: adminSite() });
  }
  if (route === "POST /api/photos") {
    const body = await readJson(req);
    const album = text(body.album, 80);
    if (!album) return send(res, 400, { error: "Please enter an album name." });
    (Array.isArray(body.photos) ? body.photos : []).filter(u => UPLOAD_URL.test(u)).forEach(u => state.photos.push({ id: newId(), album: album, url: u, time: Date.now() }));
    save();
    return send(res, 200, { site: adminSite() });
  }
  if (route === "DELETE /api/photos") {
    const p = state.photos.find(x => x.id === url.searchParams.get("id"));
    if (!p) return send(res, 404, { error: "Photo not found." });
    state.photos = state.photos.filter(x => x !== p);
    save(); dropUnused([p.url]);
    return send(res, 200, { site: adminSite() });
  }
  if (route === "PUT /api/partners") {
    const body = await readJson(req);
    if (!Array.isArray(body.partners)) return send(res, 400, { error: "Partners missing." });
    const old = state.partners.map(p => p.logo), next = [];
    for (const p of body.partners.slice(0, 40)) {
      const name = text(p.name, 80);
      if (!name) return send(res, 400, { error: "Please enter the partner's name." });
      if (!UPLOAD_URL.test(p.logo)) return send(res, 400, { error: name + ": please add a logo." });
      if (p.url && !webLink(p.url)) return send(res, 400, { error: name + ": that website address is not valid." });
      next.push({ id: /^[a-f0-9]{12}$/.test(p.id) ? p.id : newId(), name: name, url: webLink(p.url), logo: p.logo });
    }
    state.partners = next;
    save(); dropUnused(old);
    return send(res, 200, { site: adminSite() });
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
    if (!Core.divOf(state, body.code)) return send(res, 400, { error: "Unknown team." });
    if (!Array.isArray(body.players)) return send(res, 400, { error: "Players missing." });
    if (body.players.length > 40) return send(res, 400, { error: "A roster can have at most 40 players." });
    const clean = (v, max) => String(v == null ? "" : v).trim().replace(/\s+/g, " ").slice(0, max);
    const players = [];
    for (const p of body.players) {
      const name = clean(p && p.name, 50);
      if (!name) continue; // skip empty rows
      const number = clean(p.number, 3);
      if (number && !/^\d{1,3}$/.test(number)) return send(res, 400, { error: name + ": jersey number must be 0-999." });
      players.push({ name: name, number: number, role: clean(p.role, 40) });
    }
    if (players.length) state.rosters[body.code] = players; else delete state.rosters[body.code];
    if (state.captain.teams[body.code]) delete state.captain.teams[body.code].draft; // the admin's version is now the current one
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
  if (route === "GET /api/team-registrations") return send(res, 200, { registrations: teamRegs(), event: Core.eventOf(state).name, builtin: Core.isBuiltin(state) });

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
    return send(res, 200, { registrations: teamRegs(), event: Core.eventOf(state).name, builtin: Core.isBuiltin(state) });
  }

  return send(res, 404, { error: "Not found." });
}

// ---------- static files ----------
const TYPES = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".json": "application/json", ".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".gif": "image/gif", ".svg": "image/svg+xml", ".ico": "image/x-icon", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8"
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
  if (rel.startsWith("/uploads/")) {
    if (!UPLOAD_URL.test(rel)) { res.writeHead(404); return res.end("Not found"); }
    const up = path.join(UPLOAD_DIR, path.basename(rel));
    return fs.stat(up, function (err, st) {
      if (err) { res.writeHead(404); return res.end("Not found"); }
      res.writeHead(200, { "Content-Type": TYPES[path.extname(up)], "Content-Length": st.size, "Cache-Control": "public, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" });
      if (req.method === "HEAD") return res.end();
      fs.createReadStream(up).pipe(res);
    });
  }
  // A page the admin switched off goes back to the home page
  const offPage = rel.replace(/^\/|\/$/g, "").toLowerCase();
  if (Object.keys(TABS).some(k => isOff(k) && TABS[k].indexOf(offPage) !== -1)) { res.writeHead(302, { Location: "/", "Cache-Control": "no-store" }); return res.end(); }
  const secret = ADMIN_HIDDEN && rel.replace(/^\/|\/$/g, "").toLowerCase() === ADMIN_PATH;
  if (secret) rel = "/admin";
  if (rel === "/") rel = "/index.html";
  else if (!path.extname(rel)) rel = rel.replace(/\/$/, "") + ".html";
  let file = path.normalize(path.join(ROOT, rel));
  const isAdminPage = file.toLowerCase() === path.join(ROOT, "admin.html").toLowerCase();
  if (isAdminPage && ADMIN_HIDDEN && !secret) file = path.join(ROOT, "no-such-page.html"); // answers like any other missing page
  const inside = path.relative(ROOT, file);
  const first = inside.split(path.sep)[0];
  if (file === DATA_DIR || file.startsWith(DATA_DIR + path.sep)) { res.writeHead(404); return res.end("Not found"); } // saved data is never public
  if (inside.startsWith("..") || path.isAbsolute(inside) || first.startsWith(".") ||
      first === "data" || first === "node_modules" || PRIVATE.has(inside.toLowerCase())) {
    res.writeHead(404); return res.end("Not found");
  }
  fs.stat(file, function (err, st) {
    if (err || !st.isFile()) { res.writeHead(404, { "Content-Type": "text/plain" }); return res.end("Page not found"); }
    const type = TYPES[path.extname(file).toLowerCase()] || "application/octet-stream";
    const html = type.startsWith("text/html");
    if (html) {
      const info = JSON.stringify(siteInfo()).replace(/</g, "\\u003c").replace(/\u2028|\u2029/g, " ");
      const page = Buffer.from(fs.readFileSync(file, "utf8")
        .replace('<script src="theme.js"></script>', () => "<script>window.PSL_SITE=" + info + '</script><script src="theme.js"></script>')
        .replace(/<a class="lockup"[\s\S]*?<\/a>/, () => lockupHtml()));
      res.writeHead(200, { "Content-Type": type, "Content-Length": page.length, "Cache-Control": "no-cache", "X-Content-Type-Options": "nosniff",
        ...(isAdminPage ? { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "no-referrer" } : {}) });
      return res.end(req.method === "HEAD" ? undefined : page);
    }
    res.writeHead(200, {
      "Content-Type": type,
      "Content-Length": st.size,
      "Cache-Control": file.endsWith(".js") || file.endsWith(".css") ? "no-cache" : "public, max-age=86400",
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
