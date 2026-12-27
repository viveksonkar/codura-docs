/** Line icons shared with the console's set. Decorative: every button around them has a label. */
const icon = (d: string) => () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);

export const ChatIcon = icon("M4 5h16v11H11l-5 4v-4H4z");
export const CloseIcon = icon("M6 6l12 12M18 6L6 18");
export const NewIcon = icon("M12 5v14M5 12h14");
export const DownIcon = icon("M6 9l6 6 6-6");
export const SendIcon = icon("M12 20V5M6 11l6-6 6 6");
export const StopIcon = icon("M8 8h8v8H8z");
export const YesIcon = icon("M7 11l4-7c1.5 0 2.5 1 2.3 2.5L13 10h6l-1.5 9H7zM7 11H4v8h3");
export const NoIcon = icon("M7 13l4 7c1.5 0 2.5-1 2.3-2.5L13 14h6l-1.5-9H7zM7 13H4V5h3");
