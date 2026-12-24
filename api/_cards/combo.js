// An emblem of the card just chosen. The next card is already in play underneath it.
// play(n, { kept, calm, type }) starts a new one. stop() cancels even the delayed pieces.
const combo = (() => {
  const place = document.querySelector("#combo");
  const levels = [1, 2, 3, 5, 10];
  const animations = [];
  let timer;

  function stop() {
    clearTimeout(timer);
    for (const animation of animations) animation.cancel();
    animations.length = 0;
    place.replaceChildren();
  }

  const svg = (width, height, paths) => `<svg viewBox="0 0 ${width} ${height}" aria-hidden="true">${paths}</svg>`;
  function multiplier(value, calm) {
    const { d, width } = lettering(calm ? String(value) : "×" + value, DIGITS);
    const edge = calm ? 'fill="white" stroke="white" stroke-width=".64"'
      : 'transform="translate(0 .4)" fill="#ffda65" stroke="#ffda65" stroke-width=".15"';
    return `<svg viewBox="-1 -1 ${width + 2} 10" aria-hidden="true"><path ${edge} d="${d}"/><path fill="currentColor" d="${d}"/></svg>`;
  }

  function ribbon(kept, color) {
    const fold = kept ? "#00ccfa" : "#ff9564";
    return svg(46, 18, `<path fill="currentColor" d="M0 4h6V2h2V0h30v2h2v2h6v3h-2v2h-2v2h2v2h2v3h-6v2h-6v-3H12v3H6v-2H0v-3h2v-2h2V9H2V7H0z"/>
      <path fill="${fold}" d="M2 5h4v9h1v1H2v-1h1v-2h2V8H3V6H2zM44 5h-4v9h-1v1h5v-1h-1v-2h-2V8h2V6h1z"/>
      <path fill="${kept ? color : "#f9f6f0"}" d="M7 3h2V1h28v2h2v10H7z"/>
      <path fill="#fff" opacity=".7" d="M9 1h28v1H9z"/>
      <path fill="${fold}" d="M8 14h3v2H8zM35 14h3v2h-3z"/>`);
  }

  function seal(kept) {
    const mark = trace((kept ? ART.heart : ART.cross).split("/")).x;
    return svg(20, 20, `<path d="M4 0h12v2h2v2h2v12h-2v2h-2v2H4v-2H2v-2H0V4h2V2h2z" fill="currentColor"/>
      <path d="M4 2h12v2h2v12h-2v2H4v-2H2V4h2z" fill="${kept ? "#00ccfa" : "white"}"/>
      <path transform="translate(${kept ? 3.5 : 4.5} 4)" d="${mark}" fill="currentColor"/>`);
  }

  const crownInks = { k: "#3d2b21", a: "#ffda65", w: "#fff", p: "#ff8fd8", r: "#ff9060" };
  const crown = svg(11, 8, Object.entries(trace([
    ".....k.....", "k...kak...k", "kk.kawak.kk", "kakaaaaakak", "kawaaaaaaak", ".kaapapaak.", ".krrrrrrrk.", ".kkkkkkkkk.",
  ])).map(([ink, d]) => `<path fill="${crownInks[ink]}" d="${d}"/>`).join(""));

  // Every transform is relative to the centre of the card.
  const at = (x, y, scale = 1, angle = 0) => `translate3d(${x}px,${y}px,0) rotate(${angle}deg) scale(${scale})`;
  const path = (from, here, to, arrive = .32, leave = .7) => [
    { transform: from, opacity: 0, easing: "cubic-bezier(.23,1,.32,1)" },
    { transform: here, opacity: 1, offset: arrive },
    { transform: here, opacity: 1, offset: leave },
    { transform: to, opacity: 0 },
  ];

  function piece(drawing, width, height, frames, duration, delay = 0) {
    const node = document.createElement("div");
    node.style.width = width + "px";
    node.style.height = height + "px";
    node.innerHTML = drawing;
    place.append(node);
    if (frames) animations.push(node.animate(frames, { duration, delay, fill: "both" }));
  }

  function play(n, { kept, calm, type }) {
    stop();
    const level = Math.min(n, levels.length) - 1;
    const number = multiplier(levels[level], calm);
    if (calm) {
      piece(number, 120, 96);
      timer = setTimeout(stop, 340);
      return;
    }

    const [color, drawing] = SCENES[type] ?? SCENES.event;
    const ms = 340 + level * 25, dir = kept ? 1 : -1;
    const size = 48 + level * 12, y = 16 + level * 4;
    const height = 61 + level * 11, width = height * 46 / 18;
    const top = y - height * .37 - size / 2;
    const sweep = (x, h) => path(at(x - dir * 56, h + (kept ? 24 : -12), .76, dir * 12),
      at(x, h, 1, kept ? 0 : -7), at(x + dir * 60, h + (kept ? -34 : 26), .8, -dir * 18), .29, .68);

    if (level >= 1) {
      for (const side of [-1, 1]) {
        const x = side * (size / 2 + 12 + level * 4), h = top + 8, w = 28 + level * 9;
        const mirror = side < 0 ? "" : 'transform="translate(15 0) scale(-1 1)"';
        const wing = svg(15, 9, `<path ${mirror} fill="${color}" stroke="currentColor" d="M1 1h13v2H5v2h7v2H8v1H2z"/>`);
        piece(wing, w, w * .6, path(at(x * .35, h, .6), at(x, h), at(x + dir * 45, h - 7, .85)), ms - 32, 32);
      }
    }
    piece(scene(drawing), size, size, sweep(0, top), ms);
    if (level >= 2) {
      const colors = ["#ffda65", "#00ccfa", "#ff8fd8", "#ff9060"];
      for (let i = 0; i < (level === 2 ? 2 : 4); i++) {
        const x = (i % 2 ? 1 : -1) * (size / 2 + (i < 2 ? 46 : 32));
        const h = top + (i < 2 ? -22 : 11), w = i < 2 ? 20 : 13;
        const star = svg(5, 5, `<path fill="${colors[i]}" d="M2 0h1v2h2v1H3v2H2V3H0V2h2z"/><path fill="white" d="M2 2h1v1H2z"/>`);
        piece(star, w, w, path(at(x, h + 8, .55), at(x, h), at(x, h - 8, .6)), ms - 72, 46);
      }
    }
    if (level === 4) piece(crown, 43, 32, sweep(0, top - size / 2 - 13), ms - 30, 30);
    piece(ribbon(kept, color), width, height, sweep(0, y), ms);
    const digits = width * (level === 4 ? .62 : .47);
    piece(number, digits, digits * .66, sweep(0, y - height * .08), ms);
    piece(seal(kept), size * .46, size * .46, sweep(dir * (size / 2 - 1), top - size * .25), ms - 25, 25);
    timer = setTimeout(stop, ms + 16);
  }

  return { play, stop };
})();
