// Sizes and CSS of everything the overlay draws.
import { FEATURE_CSS } from "../experimental";

// Styles for everything the overlay draws (dock, clock, row arrows, accessibility button).
// dock buttons' corner rounding (see capRadius)
const BTN_RADIUS = 6;
export const CSS = `
[data-ma-root]{position:fixed;left:0;top:0;right:auto;bottom:auto;width:0;height:0;margin:0;padding:0;
  border:0;background:transparent;overflow:visible;color:inherit}
.ma-btn{width:40px;height:var(--ma-h,34px);padding:0;border:none;border-radius:${BTN_RADIUS}px;color:#fff;
  font-size:20px;line-height:var(--ma-h,34px);cursor:pointer;background:none;position:relative;isolation:isolate}
/* A button's shape and its hover highlight are two layers of their own under its icon or text (.ma-bgl,
   .ma-hl). Pointing at a button only cross-fades them (opacity), which the graphics card does by itself:
   nothing is redrawn. Redrawing the button's colour on every hover is what left short lines in that colour at
   the edges for a moment at Steam's fractional screen scale (only part of the edge pixels got redrawn). */
.ma-bgl,.ma-hl{position:absolute;inset:0;border-radius:inherit;z-index:-1;pointer-events:none;
  will-change:opacity;transition:opacity .15s ease}
.ma-bgl{background:var(--ma-bg)}
/* A button's icon or text sits in a box exactly the button's size that cuts off anything bigger: a large Steam
   icon or font character can never make a button taller (or wider than its set width) or spill over its edges.
   Widths still vary on purpose (text buttons are measured, see customW); the height is always --ma-h. */
.ma-in{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;overflow:hidden;
  border-radius:inherit;white-space:nowrap}
.ma-hl{background:var(--ma-hv);opacity:0}
.ma-btn:hover>.ma-hl,.ma-btn[data-hot]>.ma-hl{opacity:1}
.ma-btn:hover>.ma-bgl,.ma-btn[data-hot]>.ma-bgl{opacity:0}
.ma-custom{font-size:13px;white-space:nowrap}
.ma-custom svg{display:block;margin:auto}
.ma-sc-icon{display:block;width:20px;height:20px;margin:auto}
.ma-sc-icon svg{width:20px;height:20px}
@keyframes ma-breathe{0%,100%{box-shadow:inset 0 0 0 1px rgba(150,200,255,.35),0 0 0 0 rgba(110,170,255,0)}
  50%{box-shadow:inset 0 0 0 2px rgba(160,205,255,.95),0 0 14px 4px rgba(110,170,255,.75)}}
.ma-btn.ma-breathe>.ma-bgl,.ma-btn.ma-empty{animation:ma-breathe 1.6s ease-in-out infinite;opacity:1}
[data-passthru]>.ma-btn{pointer-events:auto;position:relative}
/* An always-visible dock lets the mouse through to Steam except on its buttons, so with wider Button Gaps
   things behind the dock can be pointed at and clicked between them. With Button Gaps at 0 (data-bridge) each
   button's hit area reaches halfway into the small gap on either side (--ma-gap), so sliding across the dock
   never touches Steam underneath (it lit up between buttons); a click there presses the nearer button. With a
   backdrop (data-catch) the whole capsule takes the mouse, except while a button gives way to Steam's bottom
   bar (data-giving). A button giving way (data-yield) lets the mouse through, its half-gaps included. */
[data-passthru][data-bridge]>.ma-btn::before{content:"";position:absolute;top:0;bottom:0;
  left:calc(var(--ma-gap) / -2);right:calc(var(--ma-gap) / -2)}
[data-passthru][data-bridge]>.ma-btn:first-child::before{left:0}
[data-passthru][data-bridge]>.ma-btn:last-child::before{right:0}
[data-passthru][data-bridge][data-vertical]>.ma-btn::before{left:0;right:0;top:calc(var(--ma-gap) / -2);
  bottom:calc(var(--ma-gap) / -2)}
[data-passthru][data-bridge][data-vertical]>.ma-btn:first-child::before{top:0}
[data-passthru][data-bridge][data-vertical]>.ma-btn:last-child::before{bottom:0}
[data-passthru][data-catch]:not([data-giving]){pointer-events:auto!important}
.ma-btn[data-yield]{pointer-events:none!important;opacity:.3}
.ma-btn.ma-empty{pointer-events:none!important;cursor:default;background:rgba(0,0,0,.6)!important;
  text-align:center;line-height:var(--ma-h,34px)}
[data-stroke]>.ma-btn{position:relative}
[data-stroke]>.ma-btn::after{content:"";position:absolute;inset:0;border:1.5px solid currentColor;border-radius:inherit;pointer-events:none}
.ma-clock{border:none;padding:0;background:transparent;cursor:pointer;
  transition:background .15s ease}
.ma-clock:hover{background:rgba(255,255,255,.28)}
.ma-clock[data-nohover]:hover{background:transparent}
.ma-ra{position:fixed;display:flex;padding:0;border:none;background:transparent;cursor:pointer;
  transition:opacity .25s ease}
.ma-ra-l{justify-content:flex-end}
.ma-ra-r{justify-content:flex-start}
.ma-ra-vis{display:flex;align-items:center;justify-content:center;height:100%;border-radius:8px;color:#fff;
  font-size:28px;background:var(--ra-bg);
  text-shadow:0 0 2px rgba(0,0,0,.95),0 0 5px rgba(0,0,0,.9),0 1px 9px rgba(0,0,0,.75);
  transition:transform .15s ease,background .15s ease}
.ma-ra-l .ma-ra-vis{transform-origin:left center}
.ma-ra-r .ma-ra-vis{transform-origin:right center}
.ma-ra:hover .ma-ra-vis{background:var(--ra-hv);transform:scale(1.15)}
.ma-ra-l.ma-ra-edge .ma-ra-vis{border-top-left-radius:0;border-bottom-left-radius:0}
.ma-ra-r.ma-ra-edge .ma-ra-vis{border-top-right-radius:0;border-bottom-right-radius:0}
.ma-ra-vis span{display:inline-block;transition:transform .15s ease}
.ma-ra:hover .ma-ra-vis span{transform:scale(1.2)}
.ma-access{padding:10px 18px;border:none;border-radius:6px;background:rgba(255,255,255,.14);color:#fff;
  font-size:15px;cursor:pointer;transition:background .15s ease}
.ma-access:hover{background:rgba(255,255,255,.24)}
${FEATURE_CSS}`;

// Dock button geometry (pixels).
export const BTN_W = 40;
export const BTN_H = 34;
export const GAP = 6;
// The Dock Backdrop's shape, described along / across the dock's direction, so a row and a column get exactly
// the same shape (a row is a column turned on its side). Change the look here, for both.
export const CAP_PAD_ALONG = 8; // padding at the two ends of the dock
export const CAP_PAD_ACROSS = 5; // padding along its two long sides
// One rounding rule for the whole dock: the buttons' corner radius, and the backdrop's corners follow it at the
// backdrop's padding (radius + padding, separately across and along), so the space around an end button is the
// same around its curve as along the straight sides. A future "square" or roundness slider only changes
// BTN_RADIUS (kept above CSS, which uses it).
export const capRadius = (padX: number, padY: number) => `${BTN_RADIUS + padX}px / ${BTN_RADIUS + padY}px`;
export const EDGE_GAP = 4;
