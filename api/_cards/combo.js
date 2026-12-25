// The streak: ×1, ×2, ×3... up to ×10, over the card that is already in play underneath.
// play(n, { kept, calm }) starts a new one and stop() takes it away.
// Everything is drawn on one canvas of 176 by 136 pixels, from the time since the choice.
const combo = (() => {
  const WIDTH = 176, HEIGHT = 136, SCALE = 4, MOST = 10;
  // What the streak has gathered by each number: sparks, lightning, fire, both, and a crown.
  const LEVELS = [
    { from: 10, ms: 585, sparks: 8, lightning: true, fire: true, crown: true, face: ["#ffffff", "#fff7a4", "#ffdc2f", "#ff9321"] },
    { from: 8, ms: 555, sparks: 7, lightning: true, fire: true, face: ["#fffde5", "#fff497", "#ffda39", "#ff9815"] },
    { from: 6, ms: 525, sparks: 6, fire: true, face: ["#fffde5", "#fff497", "#ffda39", "#ff9815"] },
    { from: 4, ms: 485, sparks: 5, lightning: true, face: ["#fffed8", "#fff583", "#ffdb39", "#ffb125"] },
    { from: 1, ms: 448, sparks: 4, face: ["#fffcc9", "#ffe96e", "#ffde4f", "#ffc348"] },
  ];
  const INK = "#2b142b", SNOW = "#fffce6", YELLOW = "#ffda47", GOLD = "#ff9f21";
  const { sin, cos, abs, min, max, round, floor, PI } = Math, TURN = PI * 2;
  const clamp = (x) => max(0, min(1, x));
  const ramp = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const out = (x) => 1 - (1 - clamp(x)) ** 3;
  const bump = (x, at, wide) => Math.exp(-(((x - at) / wide) ** 2));
  const random = (i) => { const f = sin(328.761 * i + 49.454) * 47308.392; return f - floor(f); };

  const place = document.querySelector("#combo");
  const sheet = (width, height) => Object.assign(document.createElement("canvas"), { width, height });
  // The same canvas for every choice: a phone is slow to give back the memory of the old ones.
  const canvas = sheet(WIDTH * SCALE, HEIGHT * SCALE), g = canvas.getContext("2d");
  let frame, timer;

  // --- The number, five pixels to a dot -------------------------------------------------------

  const numbers = new Map();
  function numberOf(n, face) {
    if (numbers.has(n)) return numbers.get(n);
    const dots = [];
    let across = 0;
    for (const ch of "×" + n) {
      const rows = DIGITS[ch].split("/");
      rows.forEach((row, y) => [...row].forEach((dot, x) => { if (dot === "x") dots.push([across + x, y]); }));
      across += rows[0].length + 1;
    }
    const drawn = sheet((across - 1) * 5 + 20, 57), g = drawn.getContext("2d");
    const has = (x, y) => dots.some(([a, b]) => a === x && b === y);
    const fill = (color, x, y, w, h) => { g.fillStyle = color; g.fillRect(x, y, w, h); };
    g.translate(10, 8);
    // From the outside in: a pale edge, a dark one, and the depth of the number. The edges are
    // one piece, with no hole between the × and the first digit.
    const solid = [...dots, [6, 3], [7, 3], [8, 3]];
    for (const [grow, down, color] of [[6, 5, SNOW], [6, 0, SNOW], [5, 5, INK], [5, 0, INK], [2, 4, "#63233c"], [1, 3, "#da5526"], [1, 1, "#ff912a"]])
      for (const [x, y] of grow > 2 ? solid : dots) fill(color, 5 * x - grow, 5 * y - grow + down, 5 + 2 * grow, 5 + 2 * grow);
    for (const [x, y] of dots) {
      const left = x * 5, top = y * 5;
      fill(face[y < 1 ? 0 : y < 3 ? 1 : y < 5 ? 2 : 3], left, top, 5, 5);
      if (!has(x, y - 1)) fill("#fffee6", left, top, 5, 1);
      if (!has(x, y + 1)) fill("#ff9321", left, top + 4, 5, 1);
      if (!has(x - 1, y) && !has(x, y - 1)) fill("white", left, top, 2, 2);
    }
    numbers.set(n, drawn);
    return drawn;
  }

  // --- What surrounds it ------------------------------------------------------------------------

  function square(g, x, y, size, color) {
    g.fillStyle = color;
    g.fillRect(round(x - size / 2), round(y - size / 2), size, size);
  }
  function star(g, x, y, size, color) {
    const n = round(size), b = max(1, round(size * .24));
    if (n < 1) return;
    x = round(x);
    y = round(y);
    for (const edge of [1, 0]) {
      g.fillStyle = edge ? INK : color;
      g.fillRect(x - b - edge, y - n - edge, 2 * (b + edge) + 1, 2 * (n + edge) + 1);
      g.fillRect(x - n - edge, y - b - edge, 2 * (n + edge) + 1, 2 * (b + edge) + 1);
      if (n >= 4) g.fillRect(x - b - edge - 1, y - b - edge - 1, 2 * (b + edge) + 3, 2 * (b + edge) + 3);
    }
    square(g, x, y, 3, "#ffffe2");
  }

  /** One bolt through these points, drawn as far as `reach` (0 to 1). It thins towards its tip. */
  function bolt(g, points, reach, thick) {
    const dots = [];
    for (let j = 1; j < points.length; j++) {
      const [x0, y0] = points[j - 1], [x1, y1] = points[j], steps = max(abs(x1 - x0), abs(y1 - y0));
      for (let q = 0; q <= steps; q++) {
        const along = (j - 1 + q / steps) / (points.length - 1);
        if (along > reach) break;
        dots.push([round(x0 + (x1 - x0) * q / steps), round(y0 + (y1 - y0) * q / steps), along]);
      }
    }
    ["#32194a", "#2356d6", "#53eaff", "#fffef1"].forEach((color, m) => {
      g.fillStyle = color;
      for (const [x, y, along] of dots) {
        const d = m === 3 ? 0 : max(0, (thick ? 3 : 2) - m + 1 - floor(1.59 * along));
        g.fillRect(x - d, y - d, d * 2 + 1, d * 2 + 1);
      }
    });
  }
  /** One bolt to each side. Next to the fire they come out wider, to be seen beyond it. */
  function lightning(g, ms, u, beside) {
    const still = floor(ms / 54), reach = ramp(26, 104, ms) * (1 - ramp(.65, .94, u)), wide = beside ? 9 : 0;
    if (reach < .02) return;
    for (const side of [-1, 1]) {
      const r = (j) => random((still % 9) * 11 + side * 47 + j * 229 + 99) - .5;
      const dx = (i) => round(6 * r(i)) + wide, dy = (i) => round(13 * r(i + 7)) + wide;
      const main = [[25, -2], [43 + dx(1), -13 + dy(1)], [41 + dx(2), -4 + dy(2)], [58 + dx(3), -18 + dy(3)], [54 + dx(4), -9 + dy(4)], [71 + dx(5), -27 + dy(5)]];
      g.save();
      g.scale(side, 1);
      bolt(g, main, reach, true);
      const branch = clamp(1.5 * reach - .49); // it leaves once the main one is there
      if (!beside && branch) bolt(g, [main[1], [41 + dx(3), -25 + dy(1)], [47 + dx(1), -25 + dy(2)], [53 + dx(7), -37 + dy(3)]], branch, false);
      g.restore();
    }
  }

  // Tongues of fire that bend and narrow. Where they overlap the hottest one shows.
  const HEAT = [[0, 73, 21, 49], [.12, 185, 27, 42], [.23, 247, 40, 15], [.38, 255, 98, 8], [.51, 255, 164, 9], [.74, 255, 222, 31], [Infinity, 255, 252, 159]];
  const FIRE = { width: 136, height: 88 };
  let flame;
  function fire(g, ms, u, strong) {
    const { width, height } = FIRE, still = floor(ms / 34) * .48;
    const grown = (.27 + .73 * out((ms - 18) / 104)) * (1 - ramp(.65, .97, u));
    if (grown < .02) return;
    flame ??= sheet(width, height);
    const heat = new Float32Array(width * height), tongues = strong ? 18 : 14;
    for (let j = 0; j < tongues; j++) {
      const f = j / (tongues - 1) * 2 - 1, root = (strong ? 47 : 38) * f, a = still * (.77 + .37 * random(j * 7)) + j * 6.92;
      const wide = (strong ? 11 : 9) + 6 * random(21 * j) + 2.5 * cos(a * .56);
      const wish = (strong ? 63 : 54) - 11 * abs(f) + 12 * sin(j * 4.77) + 11 * sin(a * .74) + 5 * cos(a * 1.6);
      const low = strong ? 1 - .53 * (1 - ramp(.08, .51, abs(f))) : 1; // room for the crown
      const cap = 52 - 6 * abs(f), tall = grown * low * (wish < cap ? wish : cap + 11 * Math.tanh((wish - cap) / 10));
      const lean = f * (strong ? 15 : 7) + 5 * sin(j * 94 + still * .6), foot = round(67 - f * f * 10 + 2 * sin(j));
      for (let k = 0; k < tall && k <= foot; k++) {
        const v = k / tall, middle = 68 + root * (.63 + .37 * out(v * 2.15)) + lean * v + v * (6 * sin(a - 5 * v) + 4 * sin(v * 8 - a * .63));
        const radius = max(.6, wide * (.48 + .52 * out(v * 4)) * (1 - v) ** .8 * (.91 + .23 * sin(a + v * 9)));
        for (let x = max(0, floor(middle - radius)); x <= min(width - 1, middle + radius); x++) {
          const at = (foot - k) * width + x;
          heat[at] = max(heat[at], (1 - ((x - middle) / radius) ** 2) * (.92 - v * .72));
        }
      }
    }
    const paint = flame.getContext("2d"), image = paint.createImageData(width, height);
    for (let y = 1; y < height - 1; y++) for (let x = 1; x < width - 1; x++) {
      const at = y * width + x, power = heat[at];
      if (!power && !heat[at - 1] && !heat[at + 1] && !heat[at - width] && !heat[at + width]) continue;
      const [, red, green, blue] = power ? HEAT.find(([below]) => power < below) : HEAT[0];
      image.data.set([red, green, blue, 255], at * 4);
    }
    paint.putImageData(image, 0, 0);
    g.drawImage(flame, -68, -49);
    for (let j = 0; j < 7; j++) { // embers
      const v = (ms * .0029 + random(113 * j)) % 1, size = round((1 - v) * (3 + 3 * random(j)));
      const x = (j % 2 ? 1 : -1) * ((strong ? 36 : 24) + 25 * random(61 * j)) + 5 * sin(6 * v + 29 * j), y = (8 - 63 * v) * grown;
      if (size) { square(g, x, y, size + 1, "#b13220"); square(g, x, y, size, v > .62 ? "#ff7b13" : YELLOW); }
    }
  }

  let crown;
  function crowned() {
    const inks = { k: INK, w: "#fffde6", y: "#ffed60", a: "#ffb11b", o: "#ed6718", r: "#f61c45" }, g = (crown = sheet(25, 18)).getContext("2d");
    [
      "...........kkk...........", "..........kwwyk..........", "..........kwyyk..........", ".kkk.....kkyoykk.....kkk.", "kwyyk....kyyoyyk....kyywk",
      "kyoykk..kyyyaoyyk..kkyoyk", ".kyyykkkyyaaoaayykkkyyyk.", ".kyyyyoyyyaaoaaayyyoyyyk.", "..kyyaaaaaaaraaaaaaaayk..", "..kyaaaaaarwrrraaaaaayk..",
      "..kyyaaaarwwrrrraaaayyk..", "...kyyaaaarrrrraaaayyk...", "...kyaaaaaarrraaaaaaak...", "...koooooooooooooooook...", "...kkkkkkkkkkkkkkkkkkk...",
      "...kwwyyyyyyyyyyyyyyyk...", "...kaayaaayaaayaaayaak...", "...kkkkkkkkkkkkkkkkkkk...",
    ].forEach((row, y) => [...row].forEach((ink, x) => { if (ink !== ".") { g.fillStyle = inks[ink]; g.fillRect(x, y, 1, 1); } }));
    return crown;
  }

  function sparks(g, ms, many, kept) {
    for (let j = 0; j < many; j++) {
      const angle = j / many * TURN + .42, w = clamp((ms - 24 - random(21 * j) * 57) / (255 + random(18 * j) * 111));
      const size = round((1 - w) * 5), far = 27 + out(w) * (27 + 10 * random(j * 127));
      if (w === 0 || size < 2) continue;
      const x = far * cos(angle), y = far * sin(angle) * .72 + 7 * w * w, color = [YELLOW, kept ? "#76fda5" : "#ff675b", GOLD][j % 3];
      if (j % 2) star(g, x, y, 3.4 * sin(PI * w) ** .52, color);
      else { square(g, x, y, size + 2, INK); square(g, x, y, size, color); }
    }
  }

  // --- One choice -----------------------------------------------------------------------------------

  function draw(n, level, ms, kept, calm) {
    const u = clamp(ms / level.ms), number = numberOf(n, level.face);
    const size = n === MOST ? .86 : .7 + .035 * (n - 1); // each choice weighs a little more
    g.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    g.globalAlpha = 1;
    g.clearRect(0, 0, WIDTH, HEIGHT);
    g.imageSmoothingEnabled = false;
    if (calm) return g.drawImage(number, (WIDTH - number.width * size) / 2, HEIGHT / 2 - 27 * size, number.width * size, number.height * size);

    const come = out(ms / 92), leave = ramp(.746, 1, u);
    const scale = (.53 + .47 * come + .17 * bump(ms, 83, 33) - .041 * bump(ms, 141, 29)) * (1 - .26 * leave);
    g.translate(WIDTH / 2, 73 + (level.crown ? 7 : level.fire ? 3 : 0) + 10 * (1 - come) - 15 * leave);
    g.globalAlpha = clamp(ms / 36) * (1 - leave);
    if (level.fire) fire(g, ms, u, level.crown);
    if (level.lightning) lightning(g, ms, u, level.fire);
    sparks(g, ms, level.sparks, kept);
    g.save();
    g.rotate((kept ? -1 : 1) * (3.5 + 2.7 * sin(u * PI)) * PI / 180);
    g.scale(size * scale, size * scale);
    g.drawImage(number, -number.width / 2, -27);
    g.restore();
    if (level.crown) {
      const show = out((ms - 65) / 111), wide = (34 + 2.25 * sin(u * PI)) * show;
      g.save();
      g.translate(-3, -34 - 13 * (1 - show) - 2.5 * sin(PI * clamp((ms - 87) / 220)));
      g.rotate(-.128 + .076 * sin(u * TURN));
      g.drawImage(crown ?? crowned(), -wide / 2, -wide * .42, wide, wide * .72);
      g.restore();
    }
  }

  function stop() {
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    place.replaceChildren();
  }
  function play(streak, { kept, calm }) {
    stop();
    const n = min(streak, MOST), level = LEVELS.find(({ from }) => n >= from), started = performance.now();
    draw(n, level, 0, kept, calm);
    place.append(canvas);
    if (calm) { timer = setTimeout(stop, 340); return; }
    const next = () => {
      const ms = performance.now() - started;
      if (ms >= level.ms) return stop();
      draw(n, level, ms, kept);
      frame = requestAnimationFrame(next);
    };
    frame = requestAnimationFrame(next);
  }

  return { play, stop };
})();
