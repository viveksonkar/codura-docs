# Channels

**Status:** Draft v0.2 · **Last updated:** 2026-12-27 · **Implements:** FR-39…47 · **ADR:** 0010, 0011, 0012, 0017, 0027

Every Channel is a thin client of one contract: the public Chat API in
[specs/api.md](./specs/api.md) §3, authenticated by a Channel Key. **The Channel Key decides the
Tenant.** No Channel can name or switch a Tenant, talk to Ollama or Postgres, or use the admin
API, and none holds a Secret Key.

| Order | Channel | Milestone |
|---|---|---|
| 1 | **Hosted Chat Page** (`hosted`) | M2 (MVP) |
| 2 | **Widget** (`widget`) for any website | M2 (MVP) |
| 3 | WordPress plugin (`wordpress`) | M4 (Plan Entitlement `channels`) |
| 4 | Android SDK (`android`) | M4 (Plan Entitlement `channels`) |

```
                    ┌──────────── web/packages/chat-client (TS) ────────────┐
Hosted Chat Page ───┤ fetch + SSE parser, Visitor/Conversation persistence   │
Widget (Preact WC) ─┤                                                        │
WordPress plugin ───┘ (M4: embeds the same widget.js)                        │
Android SDK ──────── (M4: Kotlin port of the same client)                    │
                    └──────────────── POST /api/v1/chat/stream ──────────────┘
```

## 1. Shared behaviour (all Channels)

- **Bootstrap:** `GET /api/v1/channel/config` returns the Assistant name, welcome text (for the
  Visitor's locale), theme, supported UI languages and limits.
- **Identity:** Visitor ID is a random UUID generated on first use and stored locally per Channel
  Key, so two Tenants' chats on one device never share identity or history. The Conversation ID
  comes from the first `meta` event.
- **Language:** the UI locale is taken from `navigator.language` / device locale and can be
  overridden with the `lang` attribute. The Visitor can type in any language, and the answer comes
  back in that language (rag-pipeline.md §3). Message bubbles use `dir="auto"`, and the whole UI
  mirrors for RTL locales.
- **Rendering:** answer Markdown → sanitised HTML (`marked` + `DOMPurify` allowlist; Android:
  Markwon without HTML). Links get `target=_blank rel="noopener noreferrer nofollow"`. Fonts fall
  back to system fonts that cover Devanagari, Arabic and CJK.
- **Citations:** chips under the answer with the number and the Document title (as text, never
  HTML). Tapping one shows the title, page and the snippet in its source language.
- **States:** idle, streaming (stop button aborts), error (retry), offline.
- **Feedback:** thumbs up/down → `POST /api/v1/messages/{id}/feedback`.
- **Pre-chat email (ADR-0023):** if the Assistant's `visitor_email` is `optional` or `required`,
  show a short form (email + consent text + privacy link) before the first message. `optional` can
  be skipped. The email goes with the first message and is never used to look up history.
- **Limits:** when the Tenant's quota is exhausted, the answer is the limit-reached text
  (`done.finish_reason: "limit"`). The UI shows it like a normal message.
- **Branding:** "Powered by Codura" footer unless the Plan's `remove_branding` Entitlement is on.
- **Accessibility:** keyboard reachable, `aria-live="polite"` on the streaming answer, WCAG AA
  contrast.

## 2. Hosted Chat Page (`web/apps/widget`, page build) — MVP

- URL: `https://<host>/c/{tenant-slug}/{assistant-slug}`. It works with no website, which makes it
  the fastest way to test as a Visitor, and a link Tenants can share.
- The page calls `GET /api/v1/hosted/{tenant-slug}/{assistant-slug}`, which returns that
  Assistant's `hosted` Channel Key **only if the Admin enabled the hosted page**. Otherwise it
  returns 404, the same as for a non-existent slug, so slugs can't be enumerated.
- It renders the Widget in `inline` mode at full viewport, with the Tenant's theme, title and logo.
  Mobile-first.
- `?lang=hi` overrides the UI locale. `?embed=1` hides the header for use in an iframe.

## 3. Widget (`web/apps/widget`) — MVP

- A Custom Element `<codura-chat>` rendered with Preact inside **Shadow DOM** (NFR-08).
- Modes: `launcher` (floating bubble, default) and `inline`.
- Embed:

  ```html
  <script src="https://chat.example.com/widget/v1/widget.js" defer
          data-key="pk_live_…" data-api="https://chat.example.com"
          data-mode="launcher" data-position="right" data-lang="auto"></script>
  <!-- or inline anywhere: -->
  <codura-chat key="pk_live_…" api="https://chat.example.com" mode="inline"></codura-chat>
  ```

- Theming: attributes for the basics. CSS custom properties pierce the shadow root
  (`--codura-accent`, `--codura-radius`, `--codura-font`). The default accent is teal `#0b6b62`
  (`#127a6f` in dark mode). It sits only behind white text, so pick one that contrasts with white
  (ADR-0027). The launcher stays visible while the chat is open and closes it; on phones the chat
  fills the screen and is closed from its header.
- JS API: `window.CoduraChat.open() / close() / send(text) / setLanguage(code) / on('message', fn)`.
- UI strings: `web/apps/widget/src/i18n/<lang>.json` for the launch language set (Q3). Missing
  keys fall back to `en`.
- Build: Vite library mode produces `widget.js` (IIFE) and `widget.esm.js` (plus `hosted.js` for
  the Hosted Chat Page), served under the versioned path `/widget/v1/`. CI fails if gzipped
  `widget.js` exceeds 40 KB (NFR-08). Because `v1` is a major-version path, not a per-release one,
  it is cached for 1 hour with `stale-while-revalidate` so fixes reach sites quickly. Immutable,
  year-long caching comes with per-release paths (`/widget/1.0.0/`) in M6.
- Events on the element: `codura:ready`, `codura:message`.
- Local test page: `http://localhost:8080/demo/?key=pk_…` (dev only). Without `?key` it uses the
  seeded demo Tenant's dev widget key. In production widget keys are refused from the platform
  origin, so the page does nothing there.

## 4. WordPress plugin (`wordpress/codura-docs-chat`) — M4, local distribution

**Why a plugin rather than "paste the script tag":** both work. The plugin gives WordPress users a
settings screen instead of theme edits, survives theme switches, adds a shortcode and a block for
inline placement, and can check the connection from wp-admin. It reuses the exact Widget, so there
is one chat UI to maintain (ADR-0010).

| Piece | Behaviour |
|---|---|
| Settings → Codura Chat | API URL, Channel Key (a `wordpress` key of one Tenant), mode, position, title, accent colour, language (auto / fixed), "show on all pages", page include/exclude. "Test connection" calls `/api/v1/channel/config` server-side |
| Front end | Enqueues the bundled `widget.js` and prints the element with escaped attributes |
| `[codura_chat]` | Inline chat; attributes override settings |
| Gutenberg block | `codura/chat` wrapping the shortcode |
| Security | `manage_options` + nonces, `sanitize_*` on save, `esc_attr`/`esc_url` on output; uninstall removes options |
| Distribution | **Local zip** built by CI (`codura-docs-chat-<version>.zip`) and installed via Plugins → Upload. Not listed on wordpress.org (ADR-0017), but built to its guidelines |

Local testing: `docker compose --profile wp up -d` gives WordPress at `http://localhost:8081` with
the plugin mounted.
- `wp-init` (`deploy/wordpress/init.sh`) installs the site (`admin` / `wp-admin-local`).
- It points the plugin at the demo Tenant's dev-only key
  `pk_demo_wordpress_local_only_…`, whose Allowed Origins are `:8081`.
- It creates `/inline-help/` (block) and `/shortcode-help/` (`[codura_chat lang="hi"]`).

**Frozen contract (M4-00):**
- Option `codura_chat_options`, with keys `api_url`, `channel_key` (must match `pk_…`; secret keys
  are refused), `mode` (`launcher` | `none`), `position`, `title`, `accent`, `language`
  (`auto` + the 7 UI languages), `show_on` (`all` | `include` | `exclude`), `include_pages`, and
  `exclude_pages` (ids or slugs).
- Shortcode attributes: `title`, `lang`, `accent`, `height` (320–1200).
- Block `codura/chat`: same attributes, rendered server-side through the shortcode.
- An inline chat on a page hides the launcher there.
- The constant `CODURA_CHAT_SERVER_API_URL` sets the API address used by WordPress itself for
  "Test connection", when it differs from the browser address (Docker).
- The zip bundles the Widget build as `assets/widget.js` (`scripts/build_wp_zip.py`). Without it,
  the plugin loads `${api_url}/widget/v1/widget.js`.

## 5. Android SDK (`android/`) — M4

| Module | Contents |
|---|---|
| `:codura-chat` | Kotlin client: `CoduraChat.configure(apiUrl, channelKey)`, `config()`, `stream(question, conversationId): Flow<ChatEvent>` (OkHttp SSE), DataStore persistence keyed by Channel Key |
| `:codura-chat-ui` | Jetpack Compose `CoduraChatScreen(...)` + `CoduraChatActivity`; Material 3; RTL and locale aware |
| `:sample` | Demo app with settings for API URL + Channel Key (Q5: may become the standalone app) |

- `minSdk 24`. The emulator reaches the host stack at `http://10.0.2.2:8080`. Cleartext is allowed
  only in the debug build.
- `android` keys aren't Origin-checked; they rely on the SEC-06 rate limits. Package-name and
  signing-cert headers are deferred to M6 hardening: they are spoofable by anyone holding the APK, so
  they add little over a publishable key plus rate limits.

**Frozen API (M4-00):**
- `CoduraChatClient(apiUrl, channelKey, store)` refuses non-`pk_` keys. Methods:
  - `config()`
  - `stream(question, visitorEmail?, consent?): Flow<ChatEvent>` (cold; cancelling it cancels the HTTP call)
  - `history()` (404 forgets the Conversation)
  - `feedback(messageId, ±1, note?)`
  - `reset()`
  - `conversationId()`
- `ChatEvent` is `Meta` | `Delta` | `Citations` | `Done` | `Error`; unknown events are ignored.
- `DataStoreChatStore` keeps the Visitor and Conversation ids per Channel Key (hashed).
- UI: `ChatController` (platform-independent state), `CoduraChatScreen`, and
  `CoduraChatActivity.start(context, apiUrl, key)`.
- The sample app defaults to the demo Tenant's dev-only key `pk_demo_android_local_only_…`.

## 6. Channel parity checklist (FR-45)

A Channel is done when it passes the same scripted scenario against the seeded demo Tenant:
welcome text in the device locale → cited answer → question in a second language answered in that
language → follow-up using history → fallback on an unrelated question → stop mid-stream → feedback
→ reload/restart keeps the Conversation → **a second Tenant's key on the same device shows none of
the first Tenant's history.**
