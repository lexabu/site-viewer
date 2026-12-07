// site-viewer: one full-screen viewer for "tap an item, see it big, step left
// and right". No dependencies; see README.md for the API.

// ---- Stylesheet ----------------------------------------------------------------
// viewer.css sits next to this file and starts loading on import, so a site
// pins one version in one place. Importing never waits for it; the first
// open() does, so the viewer never shows unstyled. A failed load is
// forgotten, so the next ready() (or open()) asks again.

let sheet = null;

/** Resolves once viewer.css is in; rejects if it fails (call again to retry). */
export function ready() {
  sheet ??= new Promise((resolve, reject) => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.crossOrigin = "anonymous"; // shares the module's connection to the CDN
    link.href = new URL("./viewer.css", import.meta.url).href;
    link.onload = resolve;
    link.onerror = () => {
      link.remove();
      sheet = null;
      reject(new Error(`site-viewer: ${link.href} didn't load`));
    };
    document.head.append(link);
  });
  return sheet;
}
ready().catch(() => {}); // only a head start: open() and ready() report failures

// ---- History and keys, shared by every viewer on the page --------------------------
// Each open viewer owns one history entry, marked { siteViewer: name }, so the
// phone's back gesture closes it. `stack` holds the open viewers, topmost
// last; only the topmost answers keys and the back gesture.

const STATE = "siteViewer";
const stack = [];
let pendingBacks = 0; // our own history.back() calls not yet answered by popstate
const entryName = () => history.state?.[STATE];

function back() {
  pendingBacks++;
  history.back();
}

// The URL write a stepping viewer has put off (see step). Only the topmost
// viewer steps, so one slot is enough. A viewer opening on top writes it
// first, so the entry underneath already names the item it shows.
let deferredWrite = null;
function flushDeferredWrite() {
  deferredWrite?.();
}

// Puts the topmost open viewer on its own entry: rewrites the entry if it is
// already the viewer's (stepping, or a reload while open), adds one if not.
function claimEntry() {
  const top = stack.at(-1);
  if (!top || pendingBacks) return; // after a pending back lands, popstate calls this again
  const state = { [STATE]: top.name };
  if (entryName() !== top.name) return history.pushState(state, "", top.url());
  if (location.href !== new URL(top.url(), location.href).href) history.replaceState(state, "", top.url());
}

window.addEventListener("popstate", () => {
  if (pendingBacks) {
    pendingBacks--;
    return claimEntry(); // a viewer reopened while we were going back gets its entry now
  }
  const at = entryName();
  // Forward onto the entry of a viewer that has since closed: step back off it.
  if (at && !stack.some((v) => v.name === at)) return back();
  // Back: close every viewer above the entry we landed on.
  while (stack.length && stack.at(-1).name !== at) stack.at(-1).shut();
});

document.addEventListener("keydown", (e) => {
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.key === "ArrowLeft") stack.at(-1)?.step(-1);
  if (e.key === "ArrowRight") stack.at(-1)?.step(1);
});

// ---- One viewer ------------------------------------------------------------------

const FOCUSABLE = "a[href], button, input, select, textarea, [tabindex]";

/**
 * @param {object} options
 * @param {string} options.name  One word for the items ("car", "bird"): used in
 *   the button labels and as the class hook `sv-<name>`. Unique per page.
 * @param {(item: any, view: View) => void | Promise<void>} options.render
 *   Fills `view.kicker`, `view.title` and `view.body` for an item and calls
 *   `view.image(src, alt)` (or `view.error()` if its data didn't load).
 * @param {(item: any, index: number) => string} [options.hash]  The URL hash
 *   for an item ("#7"), so it can be linked to. Without it the URL stays put.
 * @param {(item: any) => void} [options.warm]  Starts loading an item's
 *   image. Called for both neighbours once the current image is in.
 * @param {string} [options.noImage]  Shown when an item has no image.
 * @param {string} [options.imageError]  Shown when an image or its data fails to load.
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
    <div class="sv-details" tabindex="-1"></div>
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
  let shown = 0; // counts renders, so a late render or image never lands on a newer item
  let urlTimer = 0;
  // Cancels this viewer's put-off URL write, when it closes.
  const cancelWrite = () => {
    clearTimeout(urlTimer);
    if (deferredWrite?.owner === self) deferredWrite = null;
  };

  const wrap = (i) => ((i % items.length) + items.length) % items.length;
  const url = () => (hash ? hash(items[index], index) : location.href);
  const self = { name, url, step, shut };
  const drop = () => stack.includes(self) && stack.splice(stack.indexOf(self), 1);

  // Closes without touching history: for when history has already moved.
  function shut() {
    drop();
    cancelWrite();
    dialog.close();
  }

  const fresh = (tag, cls) => Object.assign(document.createElement(tag), { className: `sv-${cls}` });

  function show() {
    const item = items[index];
    const mine = ++shown;
    const live = () => mine === shown;
    const settle = (state) => {
      if (!live()) return;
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

    // Each render gets its own elements, so whatever a slow render writes
    // after the user has moved on lands on detached nodes.
    const focused = details.contains(document.activeElement) && document.activeElement !== details ? document.activeElement : null;
    const before = focused ? [...details.querySelectorAll(FOCUSABLE)] : [];
    const view = {
      index,
      items,
      kicker: fresh("p", "kicker"),
      title: Object.assign(fresh("h2", "title"), { id: `sv-${name}-title` }),
      body: fresh("div", "body"),
      image(src, alt) {
        if (!live()) return;
        if (!src) return settle("none");
        img.alt = alt;
        img.onload = () => settle("ready");
        img.onerror = () => settle("error");
        img.src = src;
      },
      error: () => settle("error"),
    };
    details.replaceChildren(view.kicker, view.title, view.body);
    details.scrollTop = 0;
    const failed = (err) => {
      settle("error");
      console.error(err);
    };
    try {
      render(item, view)?.catch?.(failed);
    } catch (err) {
      failed(err);
    }
    if (focused) refocus(focused, before);
  }

  // Stepping replaces the details, so a focused link in them would drop focus
  // to the page. Focus the new link with the same text, else the one in the
  // same place, else the details area.
  function refocus(old, before) {
    const now = [...details.querySelectorAll(FOCUSABLE)];
    const match = now.find((n) => n.textContent === old.textContent) ?? now[before.indexOf(old)] ?? details;
    match.focus({ preventScroll: true });
  }

  function step(delta) {
    index = wrap(index + delta);
    show();
    // One URL write once stepping pauses: WebKit throws after about 100
    // history writes in ten seconds.
    clearTimeout(urlTimer);
    if (!hash) return;
    const write = () => {
      clearTimeout(urlTimer);
      if (deferredWrite === write) deferredWrite = null;
      claimEntry();
    };
    write.owner = self;
    deferredWrite = write;
    urlTimer = setTimeout(write, 300);
  }

  /**
   * Shows `list[at]` (wrapping round). Waits for the stylesheet the first
   * time, so it returns a promise; it rejects if the stylesheet didn't load.
   * An empty list opens nothing.
   */
  async function open(list, at) {
    if (!list.length) return;
    await ready();
    items = list;
    index = wrap(at);
    show();
    clearTimeout(urlTimer);
    if (!dialog.open) {
      flushDeferredWrite(); // the viewer underneath gets its entry right first
      drop(); // still listed if its close event hasn't arrived yet
      stack.push(self);
      dialog.showModal();
    }
    claimEntry();
  }

  // Opens the item the URL's hash names, if any. The page's own URL replaces
  // the linked one underneath, so back returns to the page, not off the site.
  // On a reload while open the entry is already the viewer's, so it's reused.
  function openFromHash(list) {
    const at = hash ? list.findIndex((item, i) => hash(item, i) === location.hash) : -1;
    if (at < 0) return false;
    if (entryName() !== name) history.replaceState(null, "", location.pathname + location.search);
    open(list, at).catch((err) => console.error(err));
    return true;
  }

  part("close").addEventListener("click", () => dialog.close());
  part("prev").addEventListener("click", () => step(-1));
  part("next").addEventListener("click", () => step(1));
  // Esc, the X and the back gesture all end here.
  dialog.addEventListener("close", () => {
    if (dialog.open) return; // reopened before this event arrived
    drop();
    cancelWrite();
    if (entryName() === name) back();
  });

  return { open, openFromHash };
}
