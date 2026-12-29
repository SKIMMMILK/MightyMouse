// How a scrolling dock moves over time: gliding to a spot (arrows, wheel, trackbar clicks), being dragged, coasting
// on after a flick, and springing back from an end. One animation loop, which only runs while something moves.
import { bound, mod, type Strip } from "./scroll-math";

// The same coasting as the middle-mouse drag on Steam's own rows (useMiddleDrag in rows/middle-drag.ts): per 16 ms frame the
// speed drops to 94 %, and a release slower than 2 px a frame does not coast.
const COAST = 0.94;
const COAST_START = 2;
const COAST_STOP = 0.5;
const GLIDE_MS = 75; // time constant of a glide
const HOLD_SPEED = 0.5; // px per ms while an arrow is held
const STRETCH = 0.32; // how far past an end a drag still follows the pointer

export class ScrollMotion {
  offset: number;
  private mode: "still" | "glide" | "coast" | "drag" | "hold" = "still";
  private target = 0;
  private speed = 0;
  private raf = 0;
  private last = 0;
  private dragFrom = 0;
  private samples: { t: number; d: number }[] = [];
  constructor(private win: Window, public strip: Strip, offset: number, private draw: (offset: number, moving: boolean) => void) {
    this.offset = bound(strip, offset);
  }
  // the buttons or the length changed: stay as near as possible to where we were
  setStrip(s: Strip) {
    this.strip = s;
    if (this.mode === "glide") this.target = bound(s, this.target);
    if (this.mode === "still") this.offset = bound(s, this.offset);
    this.draw(this.offset, this.mode !== "still");
  }
  // where it will come to rest, so quick clicks add up
  get heading() {
    return this.mode === "glide" ? this.target : this.offset;
  }
  glideTo(t: number) {
    this.target = bound(this.strip, t);
    this.run("glide");
  }
  jumpTo(t: number) {
    this.stop();
    this.offset = bound(this.strip, t);
    this.draw(this.offset, true);
  }
  hold(dir: -1 | 1) {
    this.speed = dir * HOLD_SPEED;
    this.run("hold");
  }
  letGo() {
    if (this.mode === "hold") this.glideTo(this.offset + this.speed * 60);
  }
  grab() {
    this.stop();
    this.mode = "drag";
    this.dragFrom = this.offset;
    this.samples = [];
  }
  // moved = how far the pointer has gone along the dock since grab()
  dragTo(moved: number, t: number) {
    const want = this.dragFrom - moved;
    const ok = bound(this.strip, want);
    const over = want - ok;
    // past an end the buttons follow less and less
    this.offset = ok + Math.sign(over) * Math.min(this.strip.view * 0.2, Math.abs(over) * STRETCH);
    this.samples.push({ t, d: moved });
    if (this.samples.length > 6) this.samples.shift();
    this.draw(this.offset, true);
  }
  release(now: number) {
    const a = this.samples[0];
    const b = this.samples[this.samples.length - 1];
    let v = 0;
    if (a && b && b.t > a.t && now - b.t < 100) v = (-(b.d - a.d) / (b.t - a.t)) * 16;
    if (bound(this.strip, this.offset) !== this.offset || Math.abs(v) < COAST_START) {
      this.glideTo(this.offset); // back from past an end, or just settle
      return;
    }
    this.speed = v;
    this.run("coast");
  }
  stop() {
    if (this.raf) this.win.cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.mode = "still";
  }
  private run(mode: "glide" | "coast" | "hold") {
    this.mode = mode;
    if (this.raf) return;
    this.last = this.win.performance.now();
    this.raf = this.win.requestAnimationFrame(this.step);
  }
  private step = (now: number) => {
    const dt = Math.max(1, Math.min(40, now - this.last));
    this.last = now;
    this.raf = 0;
    let more = true;
    if (this.mode === "glide") {
      const left = this.target - this.offset;
      if (Math.abs(left) < 0.4) {
        this.offset = this.target;
        more = false;
      } else this.offset += left * (1 - Math.exp(-dt / GLIDE_MS));
    } else if (this.mode === "coast") {
      this.offset += (this.speed * dt) / 16;
      const past = bound(this.strip, this.offset) !== this.offset;
      this.speed *= Math.pow(past ? 0.55 : COAST, dt / 16); // hitting an end: a small give, then back
      if (Math.abs(this.speed) < COAST_STOP) {
        if (past) {
          this.target = bound(this.strip, this.offset);
          this.mode = "glide";
        } else more = false;
      }
    } else if (this.mode === "hold") {
      const next = this.offset + this.speed * dt;
      this.offset = bound(this.strip, next);
      more = this.offset === next;
    } else more = false;
    if (!more) {
      this.mode = "still";
      if (this.strip.loop) this.offset = mod(this.offset, this.strip.period); // the same picture, small numbers
    }
    this.draw(this.offset, more);
    if (more) this.raf = this.win.requestAnimationFrame(this.step);
  };
}
