# site-viewer

One full-screen viewer for "tap an item, see it big, step left and right", shared by Alex's small static sites so a fix lands everywhere at once. Plain ES module and CSS, no dependencies, no build.

Used by [car-boards](https://github.com/lexabu/car-boards) and [birdie-index](https://github.com/lexabu/birdie-index).

## What it does

- Full screen on every device, in three fixed regions: the media, a details area that scrolls inside itself, and a row with ← and → buttons. Nothing moves or resizes between items.
- `touch-action: manipulation`, so tapping Next quickly never zooms on iOS.
- ← / → buttons and the arrow keys step through the list (wrapping round).
- The X, Esc and the phone's back gesture close it. Opening adds one history entry; stepping rewrites it.
- Optional deep links: give it a `hash` and each item gets a URL (`#7`); `openFromHash` opens the linked item with the page underneath it in history, so back returns to the page.
- Image states: loading (blank), ready (fades in), none ("No photo for this one yet") and error ("The photo didn't load"). A late image never lands on a newer item.
- Once the current image is in, the neighbours' images start loading (`warm`).

## Use

Pin a tag from jsDelivr. The stylesheet next to `viewer.js` loads with it, so the version appears once per site:

```js
import { createViewer } from "https://cdn.jsdelivr.net/gh/lexabu/site-viewer@v1.0.0/viewer.js";

const viewer = createViewer({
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

button.addEventListener("click", () => viewer.open(cars, 3));
viewer.openFromHash(cars); // at boot, for deep links
```

`render` may be async: write the text first, fetch what you need, then call `view.image(src, alt)`, or `view.error()` if the data didn't load. Writes from a render the user has already stepped past land on detached nodes and are harmless; `image` and `error` ignore them.

Options: `name` (required, a lowercase word), `render` (required), `hash`, `warm`, `noImage`, `imageError`.

Importing waits for `viewer.css`; if it fails to load, the import fails. Sites that must not wait on it at boot import it with `import()`.

## Theme

Set these on `.sv-<name>` (defaults in `viewer.css`): `--sv-bg`, `--sv-ink`, `--sv-muted`, `--sv-media-bg`, `--sv-caption`, `--sv-fit`, `--sv-width`, `--sv-details-height`, `--sv-button-bg`, `--sv-button-ink`, `--sv-button-border`, `--sv-button-hover-bg`, `--sv-button-hover-ink`, `--sv-radius`, `--sv-close-bg`, `--sv-close-ink`. Style anything else with `.sv-<name> .sv-title` and friends.

## Demo

```sh
python3 -m http.server 8800
open http://localhost:8800/demo.html
```

## Releasing a fix

Tags are immutable on jsDelivr. Commit, tag the next version (`git tag -a v1.0.1 -m v1.0.1 && git push --tags`), then bump the version string in each site.

Request the new files only once `https://data.jsdelivr.com/v1/packages/gh/lexabu/site-viewer@<version>` lists them: a request that beats jsDelivr to the new tag caches a 404 for ten minutes. If that happens, clear it with `curl https://purge.jsdelivr.net/gh/lexabu/site-viewer@<tag>/viewer.js`.
