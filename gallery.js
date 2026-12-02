
/* PSL Event Gallery */

document.addEventListener("DOMContentLoaded", function () {
  const grid = document.getElementById("galleryGrid");
  const picker = document.getElementById("photoUpload");
  const count = document.getElementById("photoCount");
  const empty = document.getElementById("emptyGallery");
  const filterButtons = document.querySelectorAll(".filter-button");
  const lightbox = document.getElementById("lightbox");
  const lightboxImage = document.getElementById("lightboxImage");
  const lightboxCaption = document.getElementById("lightboxCaption");
  const closeButton = document.getElementById("lightboxClose");
  const previousButton = document.getElementById("lightboxPrev");
  const nextButton = document.getElementById("lightboxNext");

  // PERMANENT PSL EVENT PHOTOS
  const permanentPhotos = [
    {
      src: "images/past-events/PHOTO2.jpg",
      title: "PSL Open Tournament",
      date: "OPEN TOURNAMENT 2025",
      category: "tournaments"
    },
    {
      src: "images/past-events/PHOTO 1.jpg",
      title: "PSL Open Tournament",
      date: "OPEN TOURNAMENT 2025",
      category: "tournaments"
    },
      {
      src: "images/past-events/GRASS P1.jpg",
      title: "PSL GRASS TOURNAMENT",
      date: "GRASS TOURNAMENT 2025",
      category: "community"
    },
     {
      src: "images/past-events/PHOTO 3.jpg",
      title: "PSL Open Tournament",
      date: "OPEN TOURNAMENT 2025",
      category: "tournaments",
      album: "PSL Open Tournament 2025"
    },
     {
      src: "images/past-events/PHOTO 4.jpg",
      title: "PSL Open Tournament",
      date: "OPEN TOURNAMENT 2025",
      category: "tournaments",
      album: "PSL Open Tournament 2025"
    },
     {
      src: "images/past-events/PHOTO5.jpg",
      title: "PSL Open Tournament",
      date: "OPEN TOURNAMENT 2025",
      category: "tournaments",
      album: "PSL Open Tournament 2025"
    },
  ];

  let photos = permanentPhotos.map(photo => ({
    ...photo,
    temporary: false
  }));

  let visiblePhotos = [];
  let activeFilter = "all";
  let activeIndex = 0;
  const objectUrls = [];

  // Treat "tournament" and "tournaments" as the same category.
  function normalizeCategory(category) {
    const value = (category || "community").toLowerCase().trim();

    if (value === "tournament" || value === "tournaments") {
      return "tournament";
    }

    return value;
  }

  function makeCard(photo, index) {
    const card = document.createElement("article");
    card.className = "gallery-card";
    card.dataset.category = normalizeCategory(photo.category);

    const imageButton = document.createElement("button");
    imageButton.className = "gallery-image-button";
    imageButton.type = "button";
    imageButton.setAttribute(
      "aria-label",
      "View " + (photo.title || "event photo")
    );

    const image = document.createElement("img");
    image.src = photo.src;
    image.alt = photo.title || "Pinoy Super Liga event photo";
    image.loading = "lazy";

    imageButton.appendChild(image);

    const info = document.createElement("div");
    info.className = "gallery-card-info";

    const category = document.createElement("span");
    category.className = "gallery-category";
    category.textContent = photo.category || "community";

    const title = document.createElement("h3");
    title.textContent = photo.title || "PSL Event";

    const date = document.createElement("p");
    date.textContent = photo.date || "Pinoy Super Liga";

    info.append(category, title, date);
    card.append(imageButton, info);

    imageButton.addEventListener("click", () => openLightbox(index));

    return card;
  }

  // DISPLAY PHOTOS
  function render() {
    grid.querySelectorAll(".gallery-card").forEach(card => card.remove());

    visiblePhotos = photos
      .map((photo, originalIndex) => ({ photo, originalIndex }))
      .filter(item => {
        return (
          activeFilter === "all" ||
          normalizeCategory(item.photo.category) === activeFilter
        );
      });

    visiblePhotos.forEach((item, visibleIndex) => {
      const card = makeCard(item.photo, visibleIndex);
      grid.appendChild(card);
    });

    count.textContent = String(visiblePhotos.length);
    empty.hidden = visiblePhotos.length > 0;

    if (visiblePhotos.length === 0) {
      const message = empty.querySelector("p");

      message.textContent = photos.length
        ? "No photos in this category yet. Try another filter or add more event photos."
        : "Start building your gallery by adding photos from past tournaments, events and team activities.";
    }
  }

  // CATEGORY FILTER BUTTONS
  filterButtons.forEach(button => {
    button.addEventListener("click", function () {
      filterButtons.forEach(item => item.classList.remove("active"));
      button.classList.add("active");

      activeFilter = button.dataset.filter === "all"
        ? "all"
        : normalizeCategory(button.dataset.filter);

      render();
    });
  });

  // UPLOAD TEMPORARY PHOTO PREVIEWS
  picker.addEventListener("change", function () {
    const files = Array.from(picker.files || [])
      .filter(file => file.type.startsWith("image/"));

    files.forEach(file => {
      const url = URL.createObjectURL(file);
      objectUrls.push(url);

      photos.push({
        src: url,
        title: file.name
          .replace(/\.[^.]+$/, "")
          .replace(/[-_]/g, " "),
        date: "New photo preview",
        category: "community",
        temporary: true
      });
    });

    activeFilter = "all";

    filterButtons.forEach(item => {
      item.classList.toggle("active", item.dataset.filter === "all");
    });

    render();
    picker.value = "";
  });

  // OPEN PHOTO LIGHTBOX
  function openLightbox(index) {
    if (!visiblePhotos.length) return;

    activeIndex = index;

    const photo = visiblePhotos[activeIndex].photo;

    lightboxImage.src = photo.src;
    lightboxImage.alt = photo.title || "PSL event photo";

    lightboxCaption.textContent =
      (photo.title || "PSL Event") +
      (photo.date ? " — " + photo.date : "");

    lightbox.classList.add("open");
    lightbox.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
  }

  // CLOSE LIGHTBOX
  function closeLightbox() {
    lightbox.classList.remove("open");
    lightbox.setAttribute("aria-hidden", "true");
    document.body.style.overflow = "";
  }

  // NEXT AND PREVIOUS PHOTOS
  function moveLightbox(direction) {
    if (!visiblePhotos.length) return;

    activeIndex =
      (activeIndex + direction + visiblePhotos.length) %
      visiblePhotos.length;

    openLightbox(activeIndex);
  }

  closeButton.addEventListener("click", closeLightbox);
  previousButton.addEventListener("click", () => moveLightbox(-1));
  nextButton.addEventListener("click", () => moveLightbox(1));

  lightbox.addEventListener("click", event => {
    if (event.target === lightbox) {
      closeLightbox();
    }
  });

  document.addEventListener("keydown", event => {
    if (!lightbox.classList.contains("open")) return;

    if (event.key === "Escape") closeLightbox();
    if (event.key === "ArrowLeft") moveLightbox(-1);
    if (event.key === "ArrowRight") moveLightbox(1);
  });

  // CLEAN UP TEMPORARY IMAGE URLS
  window.addEventListener("beforeunload", () => {
    objectUrls.forEach(url => URL.revokeObjectURL(url));
  });

  render();
});
