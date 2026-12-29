// Where the pictures of a row are, so arrows line up with them and not with the text around them.
import { steamElementAt } from "../../steam/windows";

// Where the box art sits inside a game row, as offsets from the row's top edge: [top, bottom], or null
// when no pictures can be found (then the whole row box is used). A game tile is its picture plus a caption
// that appears underneath when it is hovered or selected; the row's box includes room for that caption,
// but the arrows should line up with the pictures only. Pictures are found by behaviour, not class names:
// <img>/<video>/<canvas> elements, or (when there are fewer than two of those) elements painted with a
// CSS background-image. Small badges are ignored by size. The pictures are then grouped by where they sit
// vertically, and the group with the most picture area wins: most tiles are at rest, so one hovered
// (lifted, enlarged) tile, a blurred backdrop or a row of tiny icons cannot decide the answer.
// Read only when a row is first measured or really moved.
export let artNote = ""; // what the last artBand() call found, for the tuning log
// Rows whose arrows follow the box art (the main game row and rows like it, not card rows):
// the Game Row position / height settings apply to these.
export const gameRows = new WeakSet<HTMLElement>();
// Does the element paint a solid (not mostly transparent) background? Computed colours come back in
// several notations (rgb(), rgba(), color(srgb ...), lab() ...); anything that is not plainly
// transparent counts, unless its alpha is given and low. A gradient or picture background counts too.
function hasSolidBackground(win: Window, el: HTMLElement): boolean {
  const cs = win.getComputedStyle(el);
  if (cs.backgroundImage && cs.backgroundImage !== "none") return true;
  const c = cs.backgroundColor;
  if (!c || c === "transparent") return false;
  const slash = c.match(/\/\s*([\d.]+)(%?)\s*\)/);
  if (slash) return parseFloat(slash[1]) / (slash[2] ? 100 : 1) >= 0.3;
  const m = c.match(/^rgba?\(([^)]*)\)/);
  if (m) {
    const parts = m[1].split(/[,\s/]+/).filter(Boolean);
    return parts.length < 4 || parseFloat(parts[3]) >= 0.3;
  }
  return true; // some other colour notation without an alpha part: opaque
}

export function artBand(win: Window, row: HTMLElement): [number, number] | null {
  gameRows.delete(row); // set again below only if the arrows follow box art
  const rr = row.getBoundingClientRect();
  const W = win.innerWidth;
  const found: { top: number; bottom: number; area: number; left: number; right: number; el: Element }[] = [];
  const consider = (el: Element) => {
    const r = el.getBoundingClientRect();
    if (r.width < 40 || r.height < 40) return; // icons, badges
    if (r.right <= Math.max(rr.left, 0) || r.left >= Math.min(rr.right, W)) return; // scrolled out of view
    if (r.height > rr.height * 1.05) return; // a backdrop, not a tile picture
    found.push({ top: r.top, bottom: r.bottom, area: r.width * r.height, left: r.left, right: r.right, el });
  };
  let seen = 0;
  for (const el of Array.from(row.querySelectorAll("img, video, canvas"))) {
    if (++seen > 80) break;
    consider(el);
  }
  let method = "img";
  if (found.length < 2) {
    // no (usable) <img>: look for elements that paint a picture as their background
    method = "bg";
    seen = 0;
    for (const el of Array.from(row.querySelectorAll<HTMLElement>("div, span"))) {
      if (++seen > 500) break;
      const r = el.getBoundingClientRect();
      if (r.width < 40 || r.height < 40 || r.height > rr.height * 1.05) continue;
      const bg = win.getComputedStyle(el).backgroundImage;
      if (bg && bg !== "none" && bg.includes("url(")) consider(el);
    }
  }
  if (!found.length) {
    artNote = "none";
    return null;
  }
  // group by vertical position (within 6 px), score a group by its total picture area
  const TOL = 6;
  const groups: { n: number; top: number; bottom: number; score: number }[] = [];
  for (const f of found) {
    const g = groups.find((x) => Math.abs(x.top / x.n - f.top) <= TOL && Math.abs(x.bottom / x.n - f.bottom) <= TOL);
    if (g) {
      g.n++;
      g.top += f.top;
      g.bottom += f.bottom;
      g.score += f.area;
    } else groups.push({ n: 1, top: f.top, bottom: f.bottom, score: f.area });
  }
  groups.sort((x, y) => y.score - x.score);
  const g = groups[0];
  const top = g.top / g.n;
  const bottom = g.bottom / g.n;
  artNote = `${method} found=${found.length} groups=${groups.length} used=${g.n}`;
  if (bottom - top < 40) return null;
  // A card row (news, downloads, ...) has a solid text panel under each picture, and the arrow should
  // match the whole card. The home game row has only empty room there (captions appear on hover), and
  // there the arrow matches the picture. Told apart by probing just under a few pictures for an
  // element with a solid background.
  const probeY = bottom + 10;
  if (probeY < rr.bottom - 2) {
    const doc = row.ownerDocument;
    const members = found.filter((f) => Math.abs(f.top - top) <= TOL && Math.abs(f.bottom - bottom) <= TOL);
    const step = Math.max(1, Math.floor(members.length / 5));
    let sampled = 0;
    let solid = 0;
    for (let i = 0; i < members.length && sampled < 5; i += step) {
      const m = members[i];
      const x = Math.min(Math.max((m.left + m.right) / 2, Math.max(rr.left, 0) + 2), Math.min(rr.right, W) - 2);
      sampled++;
      for (const hit of doc.elementsFromPoint(x, probeY)) {
        if (!(hit instanceof HTMLElement) || hit === row || hit.closest("[data-ma-root]")) continue;
        if (!row.contains(hit)) break; // reached the page behind the row
        if (hasSolidBackground(win, hit)) {
          solid++;
          break;
        }
      }
    }
    // The second sign of a card row: readable text sitting under (nearly) every picture. On the game
    // row only the selected / hovered tile shows its caption; the others have none, or an invisible one.
    const texts: number[] = [];
    const range = doc.createRange();
    const walker = doc.createTreeWalker(row, NodeFilter.SHOW_TEXT);
    let visited = 0;
    for (let node = walker.nextNode(); node && visited < 400; node = walker.nextNode()) {
      visited++;
      const pe = node.parentElement;
      if (!pe || !node.nodeValue || !node.nodeValue.trim() || pe.closest("[data-ma-root]")) continue;
      range.selectNodeContents(node);
      const r = range.getBoundingClientRect();
      if (r.width < 4 || r.height < 4 || r.top < bottom - 4) continue;
      const cx = (r.left + r.right) / 2;
      const cy = (r.top + r.bottom) / 2;
      if (cx < 0 || cx > W || cy < 0 || cy > win.innerHeight) continue;
      const cv = (pe as HTMLElement & { checkVisibility?: (o: object) => boolean }).checkVisibility;
      if (typeof cv === "function" && !cv.call(pe, { opacityProperty: true, visibilityProperty: true })) continue;
      const hit = steamElementAt(doc, cx, cy);
      if (!hit || !(pe.contains(hit) || hit.contains(pe))) continue; // hidden, clipped or covered
      texts.push(cx);
    }
    const withText = members.filter((m) => texts.some((x) => x >= m.left && x <= m.right)).length;
    artNote += ` panelUnder=${solid}/${sampled} textUnder=${withText}/${members.length}`;
    if ((sampled > 0 && solid * 2 >= sampled) || (members.length > 0 && withText * 5 >= members.length * 3)) {
      // Card row: from the top of the picture to the bottom of the card. The row box itself is
      // taller (a date label sits above each card), so the card's own bottom is looked up: the
      // largest box around the picture that is no wider than the picture (the card), measured on
      // a few cards and the middle value used.
      const bottoms: number[] = [];
      for (let i = 0; i < members.length && bottoms.length < 5; i += step) {
        const pr = members[i].el.getBoundingClientRect();
        // the card is the first box around the picture that reaches below it (its text panel);
        // anything further out (a column wrapper, a focus frame) may be taller than the card
        let best = 0;
        for (let el = members[i].el.parentElement; el && el !== row; el = el.parentElement) {
          const r = el.getBoundingClientRect();
          if (r.width > pr.width * 1.15 + 4) break; // reached the row / column, not the card
          if (r.bottom > pr.bottom + 10) {
            best = r.bottom;
            break;
          }
        }
        if (best) bottoms.push(best);
      }
      bottoms.sort((x, y) => x - y);
      const cardBottom = Math.min(bottoms[Math.floor(bottoms.length / 2)] ?? rr.bottom, rr.bottom);
      artNote += ` card=${Math.round(top - rr.top)},${Math.round(cardBottom - rr.top)}`;
      if (cardBottom - bottom > 10) return [top - rr.top, cardBottom - rr.top];
      return [0, rr.height]; // the card could not be measured: the whole row box
    }
  }
  gameRows.add(row);
  return [top - rr.top, bottom - rr.top];
}

// The picture band found for each row, kept while the row keeps its size. Re-entering a row that was
// scrolled sideways sometimes measured a smaller, lower band; the band that was found first (or the
// tallest one since) is kept, because the pictures of a row do not change size when it scrolls.
const artMemo = new WeakMap<HTMLElement, { w: number; h: number; art: [number, number] }>();
export function rememberedArt(row: HTMLElement, rr: DOMRect, fresh: [number, number] | null): [number, number] | null {
  const m = artMemo.get(row);
  const sameSize = m && Math.abs(m.w - rr.width) < 8 && Math.abs(m.h - rr.height) < 8;
  if (fresh && (!sameSize || fresh[1] - fresh[0] > m!.art[1] - m!.art[0] + 2)) {
    artMemo.set(row, { w: rr.width, h: rr.height, art: fresh });
    return fresh;
  }
  if (sameSize) return m!.art;
  return fresh;
}
