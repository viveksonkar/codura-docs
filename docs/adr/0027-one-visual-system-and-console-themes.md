# ADR-0027 — One visual system for consoles and web chat, with per-device console themes

- **Status:** Accepted
- **Date:** 2026-12-27
- **Deciders:** Owner (approved the mockups and asked for the build), agent
- **Relates to:** NFR-01, NFR-13, SEC-07, ADR-0010, ADR-0012

## Context

The Tenant Console, Platform Console, Hosted Chat Page and Widget grew separately and looked
unrelated: the chat defaulted to a blue accent that appeared nowhere else. There was no dark mode
in the consoles. The owner asked for a friendly redesign, dark mode, a theme each person can change
in Settings, and one colour across chat and console.

`widget.js` has a 40 KB gzip budget, the default stack makes no external calls (NFR-01), and a
Tenant's chosen accent must stay readable in light and dark.

## Decision

1. **Teal is the default everywhere.** The chat accent defaults to `#0b6b62` (`#127a6f` in dark
   mode) for the Hosted Chat Page, the Widget, the seeded demo Assistant and the WordPress
   placeholders. An accent already saved on an Assistant is never changed.
2. **The accent only sits behind white text and icons.** Body text, links and borders use neutral
   tokens; soft surfaces are mixed from the accent, so any Tenant colour harmonises.
3. **Console themes are personal and per device.** Mode (light, dark, match my device) and colour
   (teal, blue, plum, graphite) live in `localStorage` (`codura.theme`), not in the API or the
   database. They never affect what Visitors see.
4. **The consoles bundle Figtree** (`@fontsource-variable/figtree`, OFL-1.1, licence served at
   `/licenses/figtree-OFL.txt`). Nothing loads from a font CDN. The Widget keeps system fonts, which
   cover every launch language at no size cost.
5. **Citation chips show the number and the Document title**, rendered as text (SEC-07).

## Alternatives considered

### Theme stored per user or per Tenant — rejected
It needs a schema and API change for a display preference, and a phone and a desktop often want
different modes. It can be added later on top of the same tokens.

### A component library or CSS framework — rejected
The consoles need about a dozen components. Plain CSS tokens keep the bundle small and add no
dependency to maintain.

### Figtree in the Widget — rejected
It does not cover Devanagari, Arabic or Chinese, and does not fit the size budget.

## Consequences

- Colours are tokens in `web/apps/admin/src/styles.css` and `web/apps/widget/src/components/styles.ts`.
  New UI uses the tokens, never literal colours, and is checked in light and dark.
- `widget.js` is at 39.8 of 40 KB. The next Widget feature has to save bytes first.
- A theme does not follow a person to another device or browser.
- The Android SDK's fallback accent is still blue until it is changed in its own Task.

## Escape hatch

Changing the default accent means changing the two token files, the seed and the WordPress
placeholders. Moving themes to the server means adding a user preference and reading it in
`theme.ts`.
