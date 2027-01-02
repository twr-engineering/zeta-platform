# Zeta Comps: how it should look and feel

The approved prototype decides how every screen looks. This note is for the choices you make while matching it. Exact values are in `src/app/comps.css`.

## Principles

- **Copy the prototype, do not improve it.** If something looks wrong there too, say so in the pull request. The prototype changes first, then the app.
- **Yellow marks the main thing.** Sunbeam (`--brand`) is for the main button, the current tab and the selected item. Text on it is always black.
- **Use the tokens.** Take colours from the variables at the top of `comps.css`, so dark mode keeps working. A colour typed straight into a component usually breaks one of the two themes.
- **Say it in words too.** Colour helps, but someone who cannot see it should still get the message from a word or an arrow.
- **Locked things look locked.** A box that cannot be changed is grey, not white.

## Text

- Lists may shorten long text. Panels, forms and dialogs wrap it. The exception is a dropdown, which stays on one line and ends in "…".
- Prices and dates stay whole, on one line. The line of sizes on a listing card may end in "…" when it runs out of room.
- An empty field is hidden in a panel. An empty section shows one card that says what would be there.
- Plain words, short sentences, no em dashes.

## Sizes

- The main breakpoints are 980, 760 and 560 px. Reuse them before adding another.
- Decide layout in CSS. Script that measures the window can run late, and the page is then wrong until it does.
- On touch screens a tap area is 44 px. Use `@media (pointer: coarse)`, not the width, because tablets are wide.
- No page scrolls sideways at 390 px.
- Side panels and sheets cover the map, its buttons and the top bar. The order is in the `z-index` values in `comps.css`. Check it when you add anything that floats.

## Everyone can use it

- Every control works with the keyboard, shows a focus ring and has a name. `tests/e2e/a11y.spec.ts` checks the screens.
- Never put something only on a map. Some people cannot use one.
- Closing a dialog or panel puts the focus back where it was.
- New movement respects a device set to show less of it (`prefers-reduced-motion`).

## Checking a screen

Compare it with the prototype at 1440 and 390 px, in light and dark, with test data. Look at the empty and error states too. `AGENTS.md` has the full list of checks.
