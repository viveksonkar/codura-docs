/**
 * Shadow-DOM styles. Host pages theme through CSS custom properties that pierce the shadow root:
 * --codura-accent, --codura-radius, --codura-font (channels.md §3). Fonts fall back to system
 * fonts that cover Devanagari, Arabic and CJK (FR-47). The accent only ever sits behind white
 * text; everything else uses neutral tokens, so any Tenant colour stays readable in both modes.
 */
const DARK = `--_bg: #101c1a; --_fg: #e7f1ee; --_muted: #a5bbb5; --_line: #2b423d; --_soft: #182a27; --_field: #6f8a83; --_tint: 14%;
  --_accent: var(--codura-accent, #127a6f); color-scheme: dark;`;

export const STYLES = `
:host { all: initial; --_accent: var(--codura-accent, #0b6b62); --_radius: var(--codura-radius, 22px);
  --_font: var(--codura-font, system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", "Noto Sans Devanagari",
    "Nirmala UI", "Mangal", "Noto Sans Arabic", "Segoe UI Arabic", "Geeza Pro", "Noto Sans SC", "PingFang SC",
    "Microsoft YaHei", "Hiragino Sans", sans-serif);
  --_bg: #fff; --_fg: #17302d; --_muted: #526763; --_line: #d8e4e0; --_soft: #edf6f3; --_field: #8ea8a1; --_on-accent: #fff; --_tint: 8%;
  font-family: var(--_font); color: var(--_fg); font-size: 16px; line-height: 1.5; }
@media (prefers-color-scheme: dark) { :host(:not([theme="light"])) { ${DARK} } }
:host([theme="dark"]) { ${DARK} }
.root { height: 100%; }
@supports (color: color-mix(in srgb, red, red)) { .root { --_soft: color-mix(in srgb, var(--_accent) var(--_tint), var(--_bg)); } }
*, *::before, *::after { box-sizing: border-box; }
button, input, textarea { font: inherit; color: inherit; }
button { cursor: pointer; }
:focus-visible { outline: 2px solid var(--_fg); outline-offset: 2px; }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
svg { width: 20px; height: 20px; flex: none; }

.launcher { position: fixed; bottom: 20px; z-index: 2147483000; width: 60px; height: 60px; border-radius: 50%;
  border: 0; background: var(--_accent); color: var(--_on-accent); box-shadow: 0 6px 20px rgba(0,0,0,.25);
  display: grid; place-items: center; }
.launcher svg { width: 26px; height: 26px; }
.pos-right { right: 20px; } .pos-left { left: 20px; }

.panel { display: flex; flex-direction: column; background: var(--_bg); color: var(--_fg); overflow: hidden; }
.mode-launcher .panel { position: fixed; bottom: 96px; z-index: 2147483000; width: min(400px, calc(100vw - 24px));
  height: min(660px, calc(100vh - 116px)); border-radius: var(--_radius); box-shadow: 0 12px 40px rgba(0,0,0,.22);
  border: 1px solid var(--_line); }
.mode-inline .panel { width: 100%; height: 100%; min-height: 420px; border: 1px solid var(--_line); border-radius: var(--_radius); }
.fullpage { background: var(--_soft); }
.fullpage .panel { height: 100vh; height: 100dvh; border: 0; border-radius: 0; }
@media (min-width: 640px) { .fullpage:not(.embed) { padding: 32px 24px; min-height: 100vh; }
  .fullpage:not(.embed) .panel { max-width: 760px; margin: 0 auto; height: calc(100vh - 64px); height: calc(100dvh - 64px);
    border: 1px solid var(--_line); border-radius: 24px; } }
@media (max-width: 480px) { .mode-launcher .panel { inset: 0; width: 100vw; height: 100dvh; border: 0; border-radius: 0; }
  .launcher[aria-expanded="true"] { display: none; } }

.head { display: flex; align-items: center; gap: 12px; padding: 12px 12px 12px 20px; border-bottom: 1px solid var(--_line); }
[dir="rtl"] .head { padding: 12px 20px 12px 12px; }
.head img, .tile { width: 36px; height: 36px; border-radius: 12px; }
.head img { object-fit: cover; background: #fff; }
.tile { display: grid; place-items: center; background: var(--_accent); color: var(--_on-accent); }
.head h2 { flex: 1; margin: 0; font-size: 18px; line-height: 1.3; font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.icon-btn { border: 0; background: transparent; width: 44px; height: 44px; border-radius: 12px; display: grid; place-items: center; }
.icon-btn:hover, .fb button:hover { background: var(--_soft); }

.body { flex: 1; min-height: 0; overflow-y: auto; padding: 20px; display: flex; flex-direction: column; gap: 16px; }
.row { display: flex; } .row.user { justify-content: flex-end; }
.bubble { max-width: 88%; overflow-wrap: anywhere; min-width: 0; }
.user .bubble, .welcome .bubble, .md, .typing { padding: 12px 16px; border-radius: 18px; }
.user .bubble { background: var(--_accent); color: var(--_on-accent); border-end-end-radius: 4px; white-space: pre-wrap; }
.welcome .bubble, .md, .typing { background: var(--_soft); border-end-start-radius: 4px; width: fit-content; max-width: 100%; }
.welcome .bubble { max-width: 88%; }
.md p { margin: 0 0 .5em; } .md > :last-child { margin-bottom: 0; }
.md ul, .md ol { margin: .25em 0 .5em; padding-inline-start: 1.3em; }
.md pre { overflow-x: auto; background: var(--_bg); padding: 8px 10px; border-radius: 8px; }
.md code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: .9em; }
.md a { color: inherit; }
.md table { border-collapse: collapse; } .md td, .md th { border: 1px solid var(--_line); padding: 2px 6px; }
.md h3, .md h4, .md h5 { margin: .4em 0 .2em; font-size: 1em; }
.typing { color: var(--_muted); display: block; }
.cursor::after { content: "▍"; animation: blink 1s steps(1) infinite; margin-inline-start: 1px; }
@keyframes blink { 50% { opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .cursor::after { animation: none; } }

.meta { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 8px; }
.chip { display: inline-flex; align-items: center; gap: 8px; max-width: 100%; min-height: 36px; border: 1px solid var(--_field);
  background: var(--_bg); border-radius: 999px; padding: 0 12px 0 6px; font-size: 14px; }
[dir="rtl"] .chip { padding: 0 6px 0 12px; }
.chip b { flex: none; min-width: 24px; height: 24px; line-height: 24px; border-radius: 12px; background: var(--_soft); text-align: center; }
.chip span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.chip[aria-expanded="true"] { border-color: var(--_fg); box-shadow: inset 0 0 0 1px var(--_fg); }
.pop { order: 1; width: 100%; padding: 14px 16px; border: 1px solid var(--_line); border-radius: 14px; }
.pop strong { display: block; } .pop .where { color: var(--_muted); font-size: 14px; }
.pop blockquote { margin: 8px 0 0; color: var(--_muted); }
.fb { margin-inline-start: auto; display: flex; }
.fb button { border: 0; background: transparent; border-radius: 12px; width: 44px; height: 44px; display: grid; place-items: center; color: var(--_muted); }
.fb button[aria-pressed="true"] { color: var(--_fg); } .fb button[aria-pressed="true"] svg { fill: var(--_line); }
.err { margin-top: 8px; padding: 10px 14px; border-radius: 12px; background: #fbe3df; color: #7d241b; display: flex; flex-wrap: wrap; gap: 4px 12px; align-items: center; }
.err button { border: 0; background: none; text-decoration: underline; padding: 0; min-height: 32px; font-weight: 600; }
.notice { margin: 0 20px; padding: 10px 14px; border-radius: 12px; background: #ffefc4; color: #5f4300; }

.composer { display: flex; align-items: flex-end; gap: 8px; margin: 12px 16px 6px; padding: 4px; border: 1px solid var(--_field); border-radius: 27px; }
.composer:last-child { margin-bottom: 16px; }
.composer:focus-within { outline: 2px solid var(--_fg); outline-offset: 1px; }
.composer textarea { flex: 1; min-width: 0; resize: none; border: 0; outline: 0; padding: 10px 0; padding-inline-start: 14px; height: 44px; max-height: 120px;
  background: transparent; field-sizing: content; height: auto; min-height: 44px; }
::placeholder { color: var(--_muted); opacity: 1; }
.send { border: 0; background: var(--_accent); color: var(--_on-accent); font-weight: 600; }
.composer .send { flex: none; width: 44px; height: 44px; border-radius: 50%; display: grid; place-items: center; }
.send:disabled { opacity: .5; cursor: default; }
.foot { text-align: center; font-size: 13px; color: var(--_muted); padding: 4px 0 12px; }

.prechat { flex: 1; overflow-y: auto; padding: 28px 20px; display: flex; flex-direction: column; gap: 20px; width: 100%; max-width: 480px; margin: 0 auto; }
.prechat h3 { margin: 0; font-size: 26px; line-height: 1.2; } .prechat p { margin: 8px 0 0; color: var(--_muted); }
.prechat label { display: flex; flex-direction: column; gap: 6px; font-weight: 600; }
.prechat input[type=email] { border: 1px solid var(--_field); border-radius: 14px; height: 50px; padding: 0 14px; background: var(--_bg); width: 100%; font-weight: 400; }
.prechat label.consent { flex-direction: row; gap: 12px; font-weight: 400; }
.prechat input[type=checkbox] { flex: none; width: 22px; height: 22px; margin: 1px 0 0; accent-color: var(--_accent); }
.prechat a { color: inherit; }
.prechat .err { margin: 0; }
.actions { display: flex; flex-direction: column; gap: 8px; }
.actions button { min-height: 50px; border-radius: 14px; font-weight: 600; }
.link { border: 0; background: none; }
.center { flex: 1; display: grid; place-items: center; color: var(--_muted); padding: 24px; text-align: center; }
[dir="rtl"] .launcher svg, [dir="rtl"] .tile svg { transform: scaleX(-1); }
`;
