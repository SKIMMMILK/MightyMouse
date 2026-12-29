// The drawn symbols on dock buttons.
import { ReactNode } from "react";

// Standard symbols for the system / media key buttons (drawn in the button's text colour). A button
// with its own text shows the text instead.
export const glyph = (children: ReactNode) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ display: "block", margin: "auto" }}>
    {children}
  </svg>
);
const speaker = <path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" stroke="none" />;
// A sun (brightness) centred at x = cx.
const sun = (cx: number, r: number, ray: number) => (
  <>
    <circle cx={cx} cy="12" r={r} fill="currentColor" stroke="none" />
    {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => {
      const rad = (a * Math.PI) / 180;
      const r1 = r + 2.3;
      const r2 = r + 2.3 + ray;
      return <line key={a} x1={cx + r1 * Math.cos(rad)} y1={12 + r1 * Math.sin(rad)} x2={cx + r2 * Math.cos(rad)} y2={12 + r2 * Math.sin(rad)} />;
    })}
  </>
);
// Cycle Audio Source: headphones (bottom left) and a speaker (top right), with one arrow curving over
// the top left from the headphones to the speaker and one under the bottom right back again. Both
// arrows are parts of one circle and their heads follow the curve (like a refresh symbol).
export const AUDIO_CYCLE_GLYPH = (
  <svg width="24" height="24" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2.2"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ display: "block", margin: "auto" }}>
    <path d="M16.5 5h3.5l5-4v14l-5-4h-3.5z" fill="currentColor" stroke="none" />
    <path d="M28 5.2a4.2 4.2 0 0 1 0 5.6" strokeWidth="2" />
    <path d="M3.2 18.3A13 13 0 0 1 14.2 3.1" />
    <path d="M11.3 1.5L14.2 3.1L11.9 5.5" />
    <path d="M28.8 13.7A13 13 0 0 1 20.0 28.4" />
    <path d="M23.1 29.5L20.0 28.4L21.9 25.6" />
    <path d="M4.5 27v-3.5a5.5 5.5 0 0 1 11 0V27" />
    <rect x="2.6" y="23.5" width="4.2" height="6.5" rx="1.4" fill="currentColor" stroke="none" />
    <rect x="13.2" y="23.5" width="4.2" height="6.5" rx="1.4" fill="currentColor" stroke="none" />
  </svg>
);
export const KEY_GLYPHS: Record<string, ReactNode> = {
  VOLUMEUP: glyph(<>{speaker}<path d="M16 9a4 4 0 0 1 0 6" /><path d="M18.5 6.5a8 8 0 0 1 0 11" /></>),
  VOLUMEDOWN: glyph(<>{speaker}<path d="M16 9a4 4 0 0 1 0 6" /></>),
  MUTE: glyph(<>{speaker}<path d="M16 9l5 6M21 9l-5 6" /></>),
  PLAYPAUSE: glyph(<><path d="M3 5l9 7-9 7z" fill="currentColor" stroke="none" /><path d="M16 5v14M20.5 5v14" /></>),
  NEXTSONG: glyph(<><path d="M5 5l10 7-10 7z" fill="currentColor" stroke="none" /><path d="M19 5v14" /></>),
  PREVIOUSSONG: glyph(<><path d="M19 5L9 12l10 7z" fill="currentColor" stroke="none" /><path d="M5 5v14" /></>),
  // a smaller sun and a smaller + / - so both fit the same 18 px square as every other symbol (were 22 px wide in
  // a 46 px button)
  BRIGHTNESSUP: glyph(<>{sun(8.2, 2.4, 2)}<path d="M17.5 12h5M20 9.5v5" /></>),
  BRIGHTNESSDOWN: glyph(<>{sun(8.2, 2.4, 2)}<path d="M17.5 12h5" /></>),
};
