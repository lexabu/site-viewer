// site-viewer: one full-screen viewer for "tap an item, see it big, step left
// and right". No dependencies; see README.md for the API.
//
// The viewer's stylesheet sits next to this file and loads with it, so a site
// pins one version in one place. Importing waits for the stylesheet, so the
// viewer never opens unstyled; a stylesheet that fails to load fails the
// import.

const css = document.createElement("link");
css.rel = "stylesheet";
css.href = new URL("./viewer.css", import.meta.url).href;
await new Promise((resolve, reject) => {
  css.onload = resolve;
  css.onerror = () => reject(new Error(`site-viewer: ${css.href} didn't load`));
  document.head.append(css);
});

// Marks the history entry the viewer adds, so closing it knows to go back.
const STATE = "siteViewer";

/**
 * @param {object} options
 * @param {string} options.name  One word for the items ("car", "bird"): used in
 *   the button labels and as the class hook `sv-<name>`.
 * @param {(item: any, view: View) => void | Promise<void>} options.render
 *   Fills `view.kicker`, `view.title` and `view.body` for an item and calls
 *   `view.image(src, alt)` (or `view.error()` if its data didn't load).
 * @param {(item: any, index: number) => string} [options.hash]  The URL hash
 *   for an item ("#7"), so it can be linked to. Without it the URL stays put.
 * @param {(item: any) => void} [options.warm]  Starts loading an item's
 *   image. Called for both neighbours once the current image is in.
 * @param {string} [options.noImage]  Shown when an item has no image.
 * @param {string} [options.imageError]  Shown when an image fails to load.
 */
export function createViewer({ name, render, hash, warm, noImage = "No photo for this one yet", imageError = "The photo didn't load" }) {
  if (!/^[a-z][a-z0-9-]*$/.test(name)) throw new Error(`site-viewer: name must be a lowercase word, got ${JSON.stringify(name)}`);
  const dialog = document.createElement("dialog");
  dialog.className = `sv sv-${name}`;
  dialog.setAttribute("aria-labelledby", `sv-${name}-title`);
  dialog.innerHTML = `
    <button type="button" class="sv-close" aria-label="Close">×</button>
    <figure class="sv-media" data-state="loading">
      <img alt="" />
      <figcaption class="sv-none"></figcaption>
      <figcaption class="sv-error"></figcaption>
    </figure>
    <div class="sv-details">
      <p class="sv-kicker"></p>
      <h2 class="sv-title" id="sv-${name}-title"></h2>
      <div class="sv-body"></div>
    </div>
    <nav class="sv-nav">
      <button type="button" class="sv-prev" aria-label="Previous ${name}">←</button>
      <button type="button" class="sv-next" aria-label="Next ${name}">→</button>
    </nav>`;
  const part = (cls) => dialog.querySelector(`.sv-${cls}`);
  const media = part("media");
  const img = media.querySelector("img");
  const details = part("details");
  part("none").textContent = noImage;
  part("error").textContent = imageError;
  document.body.append(dialog);

  let items = [];
  let index = 0;
  let shown = 0; // counts renders, so a late image never lands on a newer item

  const wrap = (i) => (i + items.length) % items.length;
  const url = () => (hash ? hash(items[index], index) : location.href);

  function show() {
    const item = items[index];
    const mine = ++shown;
    const live = () => mine === shown;
    const settle = (state) => {
      media.dataset.state = state;
      // Neighbours load only once this image is in, so on a slow connection
      // they never compete with the one being looked at.
      if (warm && state !== "error") {
        warm(items[wrap(index + 1)]);
        warm(items[wrap(index - 1)]);
      }
    };
    media.dataset.state = "loading";
    img.onload = img.onerror = null;
    img.removeAttribute("src");
    img.alt = "";
    part("kicker").textContent = "";
    part("title").textContent = "";
    part("body").replaceChildren();
    details.scrollTop = 0;
    render(item, {
      index,
      items,
      kicker: part("kicker"),
      title: part("title"),
      body: part("body"),
      image(src, alt) {
        if (!live()) return;
        if (!src) return settle("none");
        img.alt = alt;
        img.onload = () => live() && settle("ready");
        img.onerror = () => live() && settle("error");
        img.src = src;
      },
      error() {
        if (live()) settle("error");
      },
    });
  }

  function step(delta) {
    index = wrap(index + delta);
    show();
    history.replaceState({ [STATE]: name }, "", url());
  }

  // The first open adds a history entry, so the phone's back gesture closes
  // the viewer; stepping only rewrites that entry.
  function open(list, at) {
    items = list;
    index = wrap(at);
    show();
    if (dialog.open) return history.replaceState({ [STATE]: name }, "", url());
    history.pushState({ [STATE]: name }, "", url());
    dialog.showModal();
  }

  // Opens the item the URL's hash names, if any. The page's own URL replaces
  // the linked one underneath, so back returns to the page, not off the site.
  function openFromHash(list) {
    const at = hash ? list.findIndex((item, i) => hash(item, i) === location.hash) : -1;
    if (at < 0) return false;
    history.replaceState(null, "", location.pathname + location.search);
    open(list, at);
    return true;
  }

  part("close").addEventListener("click", () => dialog.close());
  part("prev").addEventListener("click", () => step(-1));
  part("next").addEventListener("click", () => step(1));
  // Esc, the X and the back gesture all end here.
  dialog.addEventListener("close", () => {
    if (history.state?.[STATE] === name) history.back();
  });
  window.addEventListener("popstate", () => dialog.open && dialog.close());
  document.addEventListener("keydown", (e) => {
    if (!dialog.open || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === "ArrowLeft") step(-1);
    if (e.key === "ArrowRight") step(1);
  });

  return { open, openFromHash };
}
