// Builds gallery.json from the folders inside images/gallery/
// Each folder = one album. Runs automatically on GitHub (see .github/workflows/update-gallery.yml).
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const ROOT = "images/gallery";
const IMAGE = /\.(jpe?g|png|webp|gif|avif)$/i;
const sorter = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

function lastChanged(dir) {
  try {
    return parseInt(execFileSync("git", ["log", "-1", "--format=%ct", "--", dir]).toString().trim(), 10) || 0;
  } catch (e) {
    return 0;
  }
}

const albums = [];

if (fs.existsSync(ROOT)) {
  for (const entry of fs.readdirSync(ROOT, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith(".")) continue;

    const dir = ROOT + "/" + entry.name;
    const files = fs.readdirSync(dir)
      .filter(f => IMAGE.test(f) && !f.startsWith("."))
      .sort((a, b) => {
        // a photo named "cover.*" always goes first
        const ac = /^cover\./i.test(a), bc = /^cover\./i.test(b);
        if (ac !== bc) return ac ? -1 : 1;
        return sorter.compare(a, b);
      });

    if (!files.length) continue;

    albums.push({
      name: entry.name.trim(),
      updated: lastChanged(dir),
      photos: files.map(f => dir + "/" + f)
    });
  }
}

// Newest albums first; if same date, by name
albums.sort((a, b) => (b.updated - a.updated) || sorter.compare(a.name, b.name));

const output = { albums: albums.map(({ name, photos }) => ({ name, photos })) };
fs.writeFileSync("gallery.json", JSON.stringify(output, null, 2) + "\n");
console.log("gallery.json: " + albums.length + " album(s), " +
  albums.reduce((n, a) => n + a.photos.length, 0) + " photo(s)");
