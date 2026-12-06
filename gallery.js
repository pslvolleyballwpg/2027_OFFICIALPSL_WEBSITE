
/* PSL Event Gallery
 *
 * HOW TO ADD PHOTOS (no code needed):
 *   1. On GitHub, go to the folder  images/gallery/
 *   2. Make a new folder for each event, e.g.  "PSL Open Tournament 2026"
 *   3. Upload your photos into that folder.
 *   The folder name becomes the album name on this page. A GitHub Action
 *   updates gallery.json for you, and the site picks it up automatically.
 *   Tip: name a photo "cover.jpg" to make it show first in its album.
 */

document.addEventListener("DOMContentLoaded", function () {
  const grid = document.getElementById("galleryGrid");
  const picker = document.getElementById("photoUpload");
  const count = document.getElementById("photoCount");
  const empty = document.getElementById("emptyGallery");
  const filterList = document.getElementById("albumFilters");
  const lightbox = document.getElementById("lightbox");
  const lightboxImage = document.getElementById("lightboxImage");
  const lightboxCaption = document.getElementById("lightboxCaption");
  const closeButton = document.getElementById("lightboxClose");
  const previousButton = document.getElementById("lightboxPrev");
  const nextButton = document.getElementById("lightboxNext");

  // OLDER PHOTOS (kept so nothing disappears).
  // You can move these into folders in images/gallery/ later and delete them from here.
  const permanentPhotos = [
    { src: "images/past-events/PHOTO2.jpg",   album: "PSL Open Tournament 2025" },
    { src: "images/past-events/PHOTO 1.jpg",  album: "PSL Open Tournament 2025" },
    { src: "images/past-events/PHOTO 3.jpg",  album: "PSL Open Tournament 2025" },
    { src: "images/past-events/PHOTO 4.jpg",  album: "PSL Open Tournament 2025" },
    { src: "images/past-events/PHOTO5.jpg",   album: "PSL Open Tournament 2025" },
    { src: "images/past-events/GRASS P1.jpg", album: "PSL Grass Tournament 2025" }
  ];

  let albums = [];        // [{ name, photos: [src, ...] }]
  let photos = [];        // flat list: { src, album, number, total }
  let visiblePhotos = [];
  let activeAlbum = "all";
  let activeIndex = 0;
  const objectUrls = [];

  // Make file paths with spaces or symbols safe to use as image links.
  function safePath(path) {
    if (/^(blob:|data:|https?:)/.test(path)) return path;
    return path.split("/").map(part => {
      try { part = decodeURIComponent(part); } catch (e) {}
      return encodeURIComponent(part);
    }).join("/");
  }

  function addAlbum(name, srcList) {
    let album = albums.find(a => a.name.toLowerCase() === name.toLowerCase());
    if (!album) {
      album = { name: name, photos: [] };
      albums.push(album);
    }
    srcList.forEach(src => {
      if (!album.photos.includes(src)) album.photos.push(src);
    });
  }

  function rebuildPhotoList() {
    photos = [];
    albums.forEach(album => {
      album.photos.forEach((src, i) => {
        photos.push({ src: src, album: album.name, number: i + 1, total: album.photos.length });
      });
    });
  }

  // ALBUM BUTTONS (one per folder)
  function renderFilters() {
    filterList.innerHTML = "";

    const options = [{ key: "all", label: "All Photos" }].concat(
      albums.map(a => ({ key: a.name, label: a.name + " (" + a.photos.length + ")" }))
    );

    options.forEach(option => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "filter-button" + (option.key === activeAlbum ? " active" : "");
      button.textContent = option.label;
      button.dataset.album = option.key;

      button.addEventListener("click", function () {
        activeAlbum = option.key;
        filterList.querySelectorAll(".filter-button").forEach(b => {
          b.classList.toggle("active", b === button);
        });
        try {
          history.replaceState(null, "", option.key === "all"
            ? location.pathname
            : "#album=" + encodeURIComponent(option.key));
        } catch (e) {}
        render();
      });

      filterList.appendChild(button);
    });
  }

  function makeCard(photo, index) {
    const card = document.createElement("article");
    card.className = "gallery-card";
    card.dataset.album = photo.album;

    const imageButton = document.createElement("button");
    imageButton.className = "gallery-image-button";
    imageButton.type = "button";
    imageButton.setAttribute("aria-label", "View " + photo.album + " photo " + photo.number);

    const image = document.createElement("img");
    image.src = safePath(photo.src);
    image.alt = photo.album + " – Pinoy Super Liga photo " + photo.number;
    image.loading = "lazy";
    imageButton.appendChild(image);

    const info = document.createElement("div");
    info.className = "gallery-card-info";

    const tag = document.createElement("span");
    tag.className = "gallery-category";
    tag.textContent = "Album";

    const title = document.createElement("h3");
    title.textContent = photo.album;

    const detail = document.createElement("p");
    detail.textContent = photo.temporary
      ? "New photo preview"
      : "Photo " + photo.number + " of " + photo.total;

    info.append(tag, title, detail);
    card.append(imageButton, info);

    imageButton.addEventListener("click", () => openLightbox(index));
    return card;
  }

  // DISPLAY PHOTOS
  function render() {
    grid.querySelectorAll(".gallery-card").forEach(card => card.remove());

    visiblePhotos = photos.filter(p => activeAlbum === "all" || p.album === activeAlbum);

    visiblePhotos.forEach((photo, i) => grid.appendChild(makeCard(photo, i)));

    count.textContent = String(visiblePhotos.length);
    empty.hidden = visiblePhotos.length > 0;

    if (visiblePhotos.length === 0) {
      empty.querySelector("p").textContent = photos.length
        ? "No photos in this album yet."
        : "Photos will appear here once they are added to the gallery.";
    }
  }

  // LIGHTBOX
  function openLightbox(index) {
    if (!visiblePhotos.length) return;
    activeIndex = index;
    const photo = visiblePhotos[activeIndex];

    lightboxImage.src = safePath(photo.src);
    lightboxImage.alt = photo.album + " photo " + photo.number;
    lightboxCaption.textContent = photo.temporary
      ? photo.album
      : photo.album + " — Photo " + photo.number + " of " + photo.total;

    lightbox.classList.add("open");
    lightbox.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
  }

  function closeLightbox() {
    lightbox.classList.remove("open");
    lightbox.setAttribute("aria-hidden", "true");
    document.body.style.overflow = "";
  }

  function moveLightbox(direction) {
    if (!visiblePhotos.length) return;
    activeIndex = (activeIndex + direction + visiblePhotos.length) % visiblePhotos.length;
    openLightbox(activeIndex);
  }

  closeButton.addEventListener("click", closeLightbox);
  previousButton.addEventListener("click", () => moveLightbox(-1));
  nextButton.addEventListener("click", () => moveLightbox(1));
  lightbox.addEventListener("click", event => {
    if (event.target === lightbox) closeLightbox();
  });
  document.addEventListener("keydown", event => {
    if (!lightbox.classList.contains("open")) return;
    if (event.key === "Escape") closeLightbox();
    if (event.key === "ArrowLeft") moveLightbox(-1);
    if (event.key === "ArrowRight") moveLightbox(1);
  });

  // TEMPORARY PHOTO PREVIEWS (only if the hidden upload input is used)
  if (picker) {
    picker.addEventListener("change", function () {
      Array.from(picker.files || [])
        .filter(file => file.type.startsWith("image/"))
        .forEach(file => {
          const url = URL.createObjectURL(file);
          objectUrls.push(url);
          photos.push({ src: url, album: file.name.replace(/\.[^.]+$/, ""), number: 1, total: 1, temporary: true });
        });
      activeAlbum = "all";
      renderFilters();
      render();
      picker.value = "";
    });
    window.addEventListener("beforeunload", () => {
      objectUrls.forEach(url => URL.revokeObjectURL(url));
    });
  }

  // LOAD ALBUMS: folders from gallery.json first (newest first), then older photos
  function start(data) {
    (data && Array.isArray(data.albums) ? data.albums : []).forEach(a => {
      if (a && a.name && Array.isArray(a.photos) && a.photos.length) addAlbum(a.name, a.photos);
    });

    const older = {};
    permanentPhotos.forEach(p => {
      (older[p.album] = older[p.album] || []).push(p.src);
    });
    Object.keys(older).forEach(name => addAlbum(name, older[name]));

    rebuildPhotoList();

    // Open a specific album if the link has #album=Name
    const match = location.hash.match(/^#album=(.+)$/);
    if (match) {
      const wanted = decodeURIComponent(match[1]);
      if (albums.some(a => a.name === wanted)) activeAlbum = wanted;
    }

    renderFilters();
    render();
  }

  fetch("gallery.json", { cache: "no-cache" })
    .then(response => (response.ok ? response.json() : null))
    .catch(() => null)
    .then(start);
});
