PREMIER SPORTS LEAGUE WEBSITE

PAGES
- index.html            Home
- tournamentpage.html   Tournaments (details, divisions, fees, format, dates, FAQ)
- teams.html            Men's and women's team cards (click a team to open its roster)
- team.html             One team's roster page, opened as /team?t=AM1
- schedule.html         Day 1 pool schedule, live scores, team lookup
- day2.html             Day 2 winners/losers brackets with live scores (under "Schedule" in the nav)
- standings.html        Combined rankings, pool standings, Day 2 champions (public)
- admin.html            Password-protected score entry + team names (staff only, not in the menu)
- gallery.html          Past-events photo gallery
- programs.html         Programs
- about.html            About PSL
- registration.html     Individual player registration
- contact.html          Contact form
- Roster.html           Old link; redirects to registration.html

SHARED FILES (edit these and every page updates)
- styles.css            ALL colors, fonts, buttons, cards, forms, tables, nav, footer
- theme.js              Top menu, active links, Men / Women switch
- fonts/                Archivo font (open licence included)
- site.js               Tabs, FAQ, footer year
- gallery.js            Gallery filters and photo viewer (gallery page only)
- psl-core.js           Fixtures + all scoring maths (SW/SL/PW/PL/PR, rankings, brackets)
- psl-live.js           Loads scores and draws the public tables
- admin.js              Admin: login, scores, rosters, registrations
- admin-site.js         Admin: event, schedule, news, gallery, partners, website
- news.js, news.html    News posts
- past-events.html      Finished events
- server.js             The web server + scoreboard API + password check (Node 18+, no installs)
- data/scores.json      Created automatically; holds every score and team name (back this up!)
- PSL LOGO.webp         Logo used in every header and footer

CHANGING THE LOOK
Open styles.css and edit the variables at the top (--yellow is the gold, --blue is the black panel colour, --bg, --card ...).
Home page dates (tournament days, registration deadline countdown) are under SETTINGS near the end of index.html.

MEN / WOMEN SWITCH
theme.js draws it wherever a page has <div data-division-switch></div> and remembers the choice.
Link straight to a division with ?div=men or ?div=women, e.g. /standings?div=women

RUNNING THE SITE (needed for the scoreboard)
The scoreboard shares scores between the admin and everyone viewing the site, so the site runs
through the small server in this folder instead of opening files directly.
1. Install Node.js 18 or newer (nodejs.org).
2. In this folder run (pick your own password):
     Mac/Linux:   ADMIN_PASSWORD="my-password" node server.js
     Windows:     set ADMIN_PASSWORD=my-password   then   node server.js
3. Open http://localhost:3000   (admin page: http://localhost:3000/admin.html)
Without ADMIN_PASSWORD, the server prints a temporary one each time it starts.

PUTTING IT ONLINE
Use any host that runs Node apps (Render, Railway, Fly.io, a VPS ...). Start command: node server.js.
Set ADMIN_PASSWORD as an environment variable on the host. PORT is picked up automatically.
IMPORTANT: scores are saved in data/scores.json, so the host needs a persistent disk/volume
(set DATA_DIR to its path). Plain static hosting (GitHub Pages, etc.) shows the site and schedule
but cannot save or share scores. Use HTTPS so the password is encrypted in transit.

ADMIN PAGE
There is no public link to it. On Render, add the environment variable ADMIN_PATH (8 to 60 letters, numbers or
dashes, e.g. courtside-7k2m9x). The admin page is then only at yoursite/courtside-7k2m9x and /admin shows
"not found". Without ADMIN_PATH it stays at yoursite/admin. The password is needed either way.
- Scores: enter set scores for the current event.
- Event: change the event's details, start a new season or tournament (the current one moves to Past events),
  or bring a past event back.
- Ranking: leagues use games won, set ratio, point ratio, head-to-head. Tournaments use sets won, point ratio, head-to-head.
- Sets: choose 1 set, best of 3 or best of 5 for regular games and for playoffs in Event; single games can differ (Schedule).
- Schedule: add teams, then add games one at a time, import a spreadsheet (.xlsx or CSV), or make a round robin
  automatically. Every game has a date, time, location and court. Nothing is public until you press Save schedule.
- Team registrations: "Add to event" moves a registered team into the current season or tournament.
- Captains: set the last day captains can edit their rosters, see who has submitted, copy private links.
  Captains can also add a team logo, which replaces the initials badge across the site. You can change or remove it.
  Captains use yoursite/captain with their email and registration number (captain.html, captain.js).
- Waivers: each player signs for themselves at yoursite/waiver using their team's link (captains share it from
  their roster page). You see who has signed, full records to print, a CSV, and can change the text.
- News, Gallery, Partners: add posts, photos and logos. Logos are turned black in the browser before upload.
- Website: switch tabs on or off, set the registration headline and closing date, download a backup.
The PSL 2nd Open Tournament stays written in psl-core.js; every later event is saved in data/scores.json.
Uploaded pictures are saved in data/uploads, and automatic copies made before big changes in data/backups.
Do not go back to an older version of server.js after using these tools: it would drop news, events and partners.

HOW SCORING WORKS
- Admin > Scores: type each set's points (home : away), then Save. Up to 3 sets per match; the team
  with more sets wins. SW/SL = sets won/lost, PW/PL = points won/lost, PR = PW / PL.
- Combined rankings (all pools): most sets won (SW), then highest point ratio (PR), then head-to-head between the tied teams.
  To change this order edit sortRows() and RANK_RULES in psl-core.js.
- Day 2 seeds come from the combined Day 1 rankings once EVERY Day 1 match in that division has a score
  (enter a forfeit such as 25:0 for any unplayed match). Day 2 games unlock as their teams become known.
- Editing or clearing any result is allowed. If a change alters who advances, later Day 2 games that
  depended on it are flagged "Re-enter".
- Admin > Team Names: replace AM1, AW1 ... with official names. They update on every page.
- Admin > Rosters: pick a team, add players (number, name, role), Save. Teams click their card on /teams to see it.
- Public pages refresh themselves every 30 seconds.

CLEAN LINKS
All links look like /schedule instead of schedule.html. server.js handles this automatically, and
GitHub Pages / Netlify / Render static hosting also serve /schedule from schedule.html. Opening the files
straight from your computer (double-click) will NOT follow these links - preview with "node server.js".

THINGS TO KEEP IN SYNC
- Team names appear in BOTH teams.html and registration.html (search for "Peak Volleyball").
- Schedule data (times, courts, matchups) lives in psl-core.js. Edit it there, nowhere else.
- Navigation is repeated in each HTML page. If you add a page, add one link to the <nav> of every page.

GALLERY PHOTOS
Copy image files into images/past-events/ and add entries to the permanentPhotos list
at the top of gallery.js (fields: src, title, date, category).
Categories: tournaments, community, training.

FORMS
Both forms use FormSubmit and send to psl.volleyball.wpg@gmail.com. The first
submission after going live requires a one-time email confirmation from FormSubmit.
