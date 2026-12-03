PINOY SUPER LIGA WEBSITE

PAGES
- index.html            Home
- tournamentpage.html   Tournaments (details, divisions, fees, format, dates, FAQ)
- teams.html            Men's and women's team lists
- schedule.html         Day 1 pool schedule + team lookup
- day2.html             Day 2 playoff schedule (shown under "Schedule" in the nav)
- gallery.html          Past-events photo gallery
- programs.html         Programs
- about.html            About PSL
- registration.html     Individual player registration
- contact.html          Contact form
- Roster.html           Old link; redirects to registration.html

SHARED FILES (edit these and every page updates)
- styles.css            ALL colors, fonts, buttons, cards, forms, tables, nav, footer
- site.js               Mobile menu, active nav link, tabs, FAQ, footer year
- gallery.js            Gallery filters and photo viewer (gallery page only)
- PSL LOGO.webp         Logo used in every header and footer

CHANGING THE LOOK
Open styles.css and edit the variables at the top (--yellow, --blue, --bg, --card ...).

HOW TO USE
1. Keep all files in this same folder.
2. Open index.html in a browser to preview.
3. Upload the whole folder to your web host.

THINGS TO KEEP IN SYNC
- Team names appear in BOTH teams.html and registration.html (search for "Peak Volleyball").
- Schedule data lives inside schedule.html (Day 1) and day2.html (Day 2).
- Navigation is repeated in each HTML page. If you add a page, add one link to the <nav> of every page.

GALLERY PHOTOS
Copy image files into images/past-events/ and add entries to the permanentPhotos list
at the top of gallery.js (fields: src, title, date, category).
Categories: tournaments, community, training.

FORMS
Both forms use FormSubmit and send to psl.volleyball.wpg@gmail.com. The first
submission after going live requires a one-time email confirmation from FormSubmit.
