/** Inline line icons (24 px grid). Decorative: always paired with text or an aria-label. */
const PATHS = {
  home: "M3 11l9-7 9 7v9H3zM9.5 20v-6h5v6",
  book: "M4 5a2 2 0 012-2h13v18H6a2 2 0 01-2-2zM4 18a2 2 0 012-2h13",
  chat: "M4 5h16v11H11l-5 4v-4H4z",
  plug: "M8.5 12a2.5 2.5 0 11-5 0 2.5 2.5 0 015 0zM20.5 6a2.5 2.5 0 11-5 0 2.5 2.5 0 015 0zM20.5 18a2.5 2.5 0 11-5 0 2.5 2.5 0 015 0zM8.3 11l7.4-4M8.3 13l7.4 4",
  inbox: "M4 6h16M4 12h16M4 18h10",
  chart: "M5 20v-7M12 20V5M19 20v-10",
  users: "M12.5 8a3.5 3.5 0 11-7 0 3.5 3.5 0 017 0zM2.5 20c.5-4 3-6 6.5-6s6 2 6.5 6M16 5a3.5 3.5 0 010 6.5M18 14.5c2 .8 3.2 2.6 3.5 5.5",
  card: "M5 5h14a2 2 0 012 2v10a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2zM3 10h18",
  gear: "M4 7h9M17 7h3M4 17h3M11 17h9M17 7a2 2 0 11-4 0 2 2 0 014 0zM11 17a2 2 0 11-4 0 2 2 0 014 0z",
  building: "M4 21V4h10v17M14 9h6v12M8 8h2M8 12h2M8 16h2",
  layers: "M12 3l9 5-9 5-9-5zM3 13l9 5 9-5",
  cpu: "M8 6h8a2 2 0 012 2v8a2 2 0 01-2 2H8a2 2 0 01-2-2V8a2 2 0 012-2zM9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3",
  file: "M6 3h8l5 5v13H6zM14 3v5h5",
  shield: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z",
  plus: "M12 5v14M5 12h14",
  search: "M17.5 11a6.5 6.5 0 11-13 0 6.5 6.5 0 0113 0zM16 16l5 5",
  upload: "M12 16V5M7 10l5-5 5 5M4 20h16",
  dots: "M5 12h.01M12 12h.01M19 12h.01",
  menu: "M4 7h16M4 12h16M4 17h16",
  close: "M6 6l12 12M18 6L6 18",
  yes: "M7 11l4-7c1.5 0 2.5 1 2.3 2.5L13 10h6l-1.5 9H7zM7 11H4v8h3",
  no: "M7 13l4 7c1.5 0 2.5-1 2.3-2.5L13 14h6l-1.5-9H7zM7 13H4V5h3",
  down: "M6 9l6 6 6-6",
  external: "M14 4h6v6M20 4l-9 9M18 14v6H4V6h6",
  check: "M5 12l5 5 9-10",
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg className="icon" aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={name === "dots" ? 3.5 : 1.8} strokeLinecap="round" strokeLinejoin="round">
      <path d={PATHS[name]} />
    </svg>
  );
}

export function Brand() {
  return (
    <div className="brand">
      <svg aria-hidden="true" width="34" height="34" viewBox="0 0 34 34">
        <path d="M4 6a4 4 0 014-4h18a4 4 0 014 4v16a4 4 0 01-4 4H15l-7 6v-6a4 4 0 01-4-4z" fill="var(--logo)" />
        <path d="M11 10h12M11 15h12" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" />
        <path d="M11 20h6" stroke="var(--sun)" strokeWidth="2.5" strokeLinecap="round" />
      </svg>
      <span>Codura Docs</span>
    </div>
  );
}

/** A Document passage becoming a cited chat answer: what the product does. */
export function AnswerArt() {
  return (
    <svg className="art" aria-hidden="true" viewBox="0 0 300 210">
      <path d="M22 60l84-16 24 126-84 16z" fill="#fff" opacity=".5" />
      <path d="M48 38h88l22 22v150H48z" fill="#fff" />
      <path d="M136 38l22 22h-22z" fill="var(--deep)" opacity=".25" />
      <path d="M64 78h70M64 96h78M64 132h60M64 150h72M64 168h66M64 186h74" stroke="var(--deep)" opacity=".35" strokeWidth="6" strokeLinecap="round" />
      <path d="M64 114h78" stroke="var(--sun)" strokeWidth="12" strokeLinecap="round" />
      <path d="M142 114c22 0 14-24 34-26" stroke="var(--sun)" strokeWidth="4" fill="none" strokeDasharray="1 9" strokeLinecap="round" />
      <path d="M184 34h84a16 16 0 0116 16v62a16 16 0 01-16 16h-50l-24 22v-22h-10a16 16 0 01-16-16V50a16 16 0 0116-16z" fill="var(--sun)" />
      <path d="M188 60h74M188 78h58" stroke="var(--deep)" strokeWidth="6" strokeLinecap="round" />
      <rect x="185" y="94" width="42" height="16" rx="8" fill="#fff" />
    </svg>
  );
}
