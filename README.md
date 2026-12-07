# site-viewer

One full-screen viewer for "tap an item, see it big, step left and right", shared by Alex's small static sites so a fix lands everywhere at once. Plain ES module and CSS, no dependencies, no build.

Used by [car-boards](https://github.com/lexabu/car-boards) and [birdie-index](https://github.com/lexabu/birdie-index).

## What it does

- Full screen on every device, in three fixed regions: the media, a details area that scrolls inside itself, and a row with ← and → buttons. Nothing moves or resizes between items.
- `touch-action: manipulation`, so tapping Next quickly never zooms on iOS.
- ← / → buttons and the arrow keys step through the list (wrapping round).
- The X, Esc and the phone's back gesture close it. Opening adds one history entry; stepping rewrites it once stepping pauses (never on every step, so fast stepping stays inside Safari's history limit). Forward onto a closed viewer's entry steps back off it, and a reload while open reuses the entry instead of adding one.
- With two viewers stacked, only the top one answers the arrow keys and the back gesture.
- Stepping keeps focus inside the viewer: a focused link in the details moves to the matching link of the next item.
- Optional deep links: give it a `hash` and each item gets a URL (`#7`); `openFromHash` opens the linked item with the page underneath it in history, so back returns to the page.
- Image states: loading (blank), ready (fades in), none ("No photo for this one yet") and error ("The photo didn't load", also shown if `render` throws or its promise rejects). A late image never lands on a newer item.
- Once the current image is in, the neighbours' images start loading (`warm`).

## Use

Pin a tag from jsDelivr. The stylesheet next to `viewer.js` loads with it, so the version appears once per site. Load it with `import()` so the page never waits on the CDN, and forget a failed load so the next tap retries:

```js
const VIEWER = "https://cdn.jsdelivr.net/gh/lexabu/site-viewer@v1.0.1/viewer.js";
let viewerLoad = null;

function loadViewer() {
  viewerLoad ??= import(VIEWER)
    .then(async ({ createViewer, ready }) => {
      await ready(); // viewer.css is in
      return createViewer({
        name: "car", // button labels ("Previous car") and the class hook .sv-car
        hash: (car, i) => `#${i + 1}`, // optional: link to items
        warm: (car) => car.image && (new Image().src = car.image), // optional
        render(car, view) {
          view.kicker.textContent = `#${view.index + 1} on the board`;
          view.title.textContent = car.name;
          view.body.append(/* item-specific details */);
          view.image(car.image, car.name); // src null or "" shows the "none" state
        },
      });
    })
    .catch((err) => {
      viewerLoad = null; // the next call tries again
      throw err;
    });
  return viewerLoad;
}

button.addEventListener("click", async () => (await loadViewer()).open(cars, 3)); // show a retry if it rejects
```

`open(list, at)` returns a promise: the first open waits for `viewer.css` and rejects if it didn't load (call again to retry). An empty list opens nothing. `openFromHash(list)` opens the item the URL's hash names (call it at boot for deep links) and returns whether one matched. `ready()` resolves once the stylesheet is in; a site that opens the viewer after waiting on something else (a dynamic import) should await it, then check that what the tap was for is still on screen, and only then call `open`.

A static `import` also works: importing never waits for the stylesheet, only the first `open` does. But a static import that fails takes the importing module down with it, so prefer `import()`.

`render` may be async: write the text first, fetch what you need, then call `view.image(src, alt)`, or `view.error()` if the data didn't load. Each render gets fresh `kicker`, `title` and `body` elements, so writes from a render the user has already stepped past land on detached nodes; `image` and `error` ignore them. A render that throws or rejects shows the error state.

Options: `name` (required, a lowercase word, unique per page), `render` (required), `hash`, `warm`, `noImage`, `imageError`.

## Theme

Set these on `.sv-<name>` (defaults in `viewer.css`): `--sv-bg`, `--sv-ink`, `--sv-muted`, `--sv-media-bg`, `--sv-caption`, `--sv-fit`, `--sv-width`, `--sv-details-height`, `--sv-button-bg`, `--sv-button-ink`, `--sv-button-border`, `--sv-button-hover-bg`, `--sv-button-hover-ink`, `--sv-radius`, `--sv-close-bg`, `--sv-close-ink`. Style anything else with `.sv-<name> .sv-title` and friends. The viewer's own boxes use `box-sizing: border-box` whatever the page's reset, and the button hover colours apply only on devices that can hover.

## Demo

```sh
python3 -m http.server 8800
open http://localhost:8800/demo.html
```

## Releasing a fix

Tags are immutable on jsDelivr. Commit, tag the next version (`git tag -a v1.0.1 -m v1.0.1 && git push --tags`), then bump the version string in each site.

Request the new files only once `https://data.jsdelivr.com/v1/packages/gh/lexabu/site-viewer@<version>` lists them: a request that beats jsDelivr to the new tag caches a 404 for ten minutes. If that happens, clear it with `curl https://purge.jsdelivr.net/gh/lexabu/site-viewer@<tag>/viewer.js`.
