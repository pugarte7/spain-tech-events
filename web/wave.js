// The canvas is temporary. The heading stays selectable, accessible and in
// its final position even if the script, font or drawing context is missing.
const shapes = {
  E: ["11111","10000","10000","11110","10000","10000","11111"],
  F: ["11111","10000","10000","11110","10000","10000","10000"],
  S: ["01111","10000","10000","01110","00001","00001","11110"],
  a: ["0110","0001","0111","1001","0111"],
  c: ["0111","1000","1000","1000","0111"],
  d: ["00001","00001","01101","10011","10001","10001","01111"],
  e: ["0110","1001","1111","1000","0111"],
  h: ["10000","10000","10110","11001","10001","10001","10001"],
  i: ["1","0","1","1","1","1","1"],
  n: ["11110","10001","10001","10001","10001"],
  ñ: ["01001","10110","00000","11110","10001","10001","10001","10001"],
  o: ["01110","10001","10001","10001","01110"],
  p: ["11110","10001","10001","10001","11110","10000","10000"],
  r: ["1011","1100","1000","1000","1000"],
  s: ["0111","1000","0110","0001","1110"],
  t: ["010","111","010","010","010","001"],
  u: ["10001","10001","10001","10001","01111"],
  v: ["10001","10001","10001","01010","00100"]
};

const title = document.getElementById("title");
const setup = document.getElementById("setup");
const duration = 950;
const part = t => Math.max(0, Math.min(1, t));
const arc = t => t > 0 && t < 1 ? 4 * t * (1 - t) : 0;

function mosaic(ch, size, width, index) {
  const shape = shapes[ch];
  const cols = shape[0].length;
  const unit = Math.min(size / 10, width / (cols + .75));
  const baseline = shape.length - (ch === "p" ? 2 : 0);
  const blocks = [];
  shape.forEach((row, y) => {
    for (let x = 0; x < cols; x++) {
      if (row[x] === "0") continue;
      const n = (x * 7 + y * 13 + index * 11) % 17;
      blocks.push({
        x: (x - cols/2) * unit, y: (y - baseline) * unit,
        dx: (n%3 - 1) * unit * .25, dy: ((n%5 - 2) * .35 - .95) * unit,
      });
    }
  });
  return (ctx, x, y, age) => {
    const spread = (1 - part(age/160)) ** 3;
    const dot = Math.max(2, Math.round(unit * (1 - .18 * spread)));
    for (const b of blocks) {
      ctx.fillRect(Math.round(x + b.x + b.dx * spread), Math.round(y + b.y + b.dy * spread), dot, dot);
    }
  };
}

// Read the browser's own letter positions once, including kerning and wraps.
function measure(ctx, box, size, spacing) {
  const colors = [...document.querySelectorAll(".trail svg")].map(svg => svg.getAttribute("fill"));
  [colors[0], colors[1]] = [colors[1], colors[0]];
  const ascent = ctx.measureText("E").fontBoundingBoxAscent ?? size * .98;
  const range = new Range();
  const letters = [];
  for (const word of title.querySelectorAll("#action,#subject,#in,#spain")) {
    const node = word.firstChild;
    for (let i = 0; i < node.length; i++) {
      const ch = node.data[i];
      if (ch === " ") continue;
      if (!shapes[ch]) return [];
      range.setStart(node, i);
      range.setEnd(node, i + 1);
      const rect = range.getBoundingClientRect();
      const left = rect.left - box.left;
      const index = letters.length;
      const color = colors[index % colors.length];
      letters.push({
        ch, left, center: left + (rect.width - spacing)/2, baseline: rect.top - box.top + ascent,
        color, rgb: color.slice(1).match(/../g).map(hex => parseInt(hex, 16)),
        height: size * (.26 + .07 * Math.sin(index * 1.1)),
        draw: mosaic(ch, size, rect.width, index),
      });
    }
  }
  letters.forEach((letter, i) => {
    const position = i / (letters.length - 1);
    letter.start = 350 * position * (1.16 - .16 * position);
  });
  return letters;
}

function play() {
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const box = title.getBoundingClientRect();
  const css = getComputedStyle(title);
  const size = parseFloat(css.fontSize);
  const ink = css.color;
  const channels = ink.match(/\d+/g).map(Number);
  const top = Math.ceil(size * .4);
  const scale = Math.min(devicePixelRatio, 2);
  canvas.width = Math.ceil(box.width * scale);
  canvas.height = Math.ceil((top + box.height + size * .2) * scale);
  canvas.style.width = canvas.width/scale + "px";
  canvas.style.height = canvas.height/scale + "px";
  canvas.style.top = -top + "px";
  ctx.setTransform(scale, 0, 0, scale, 0, top * scale);
  ctx.font = `${css.fontWeight} ${css.fontSize} ${css.fontFamily}`;
  const letters = measure(ctx, box, size, parseFloat(css.letterSpacing) || 0);
  if (!letters.length) return;

  const bounceStart = 354;
  const bounceDuration = 122;
  function draw(time) {
    ctx.clearRect(0, -top, canvas.width/scale, canvas.height/scale);
    for (const letter of letters) {
      const age = time - letter.start;
      const jump = arc((age - 112)/242) + .22 * arc((age - bounceStart)/bounceDuration);
      const y = letter.baseline - letter.height * jump;
      const form = part((age - 115)/75);
      if (form < 1) {
        ctx.fillStyle = letter.color;
        ctx.globalAlpha = 1 - form;
        letter.draw(ctx, letter.center, y, age);
      }
      if (!form) continue;
      const fade = part((age - 462)/138);
      ctx.globalAlpha = form;
      ctx.fillStyle = fade === 1 ? ink : fade === 0 ? letter.color :
        "rgb(" + letter.rgb.map((v, i) => Math.round(v + (channels[i] - v) * fade)).join(",") + ")";
      ctx.fillText(letter.ch, letter.left, y);
    }
  }

  let frame;
  function finish() {
    cancelAnimationFrame(frame);
    resize.disconnect();
    motion.disconnect();
    title.removeEventListener("pointerdown", finish);
    title.style.removeProperty("--reveal");
    canvas.remove();
  }
  const resize = new ResizeObserver(([{ contentRect }]) => {
    if (Math.abs(contentRect.width - box.width) > .1 || Math.abs(contentRect.height - box.height) > .1) finish();
  });
  const motion = new MutationObserver(() => {
    if (!setup.classList.contains("moving")) finish();
  });
  draw(0);
  resize.observe(title);
  motion.observe(setup, { attributes: true, attributeFilter: ["class"] });
  title.addEventListener("pointerdown", finish);
  title.append(canvas);

  const settled = letters.at(-1).start + bounceStart + bounceDuration;
  const start = performance.now();
  function tick(now) {
    const time = now - start;
    if (time >= duration) {
      finish();
      return;
    }
    // Crossfade after the last bounce, leaving the final frame on real text.
    if (time > settled) {
      const t = part((time - settled) / 100);
      title.style.setProperty("--reveal", t * t * (3 - 2 * t));
    }
    try { draw(time); }
    catch { finish(); return; }
    frame = requestAnimationFrame(tick);
  }
  frame = requestAnimationFrame(tick);
}

// Skip the effect if the visitor has already been reading the page.
if (setup.classList.contains("moving") && !matchMedia("(forced-colors: active)").matches) {
  document.fonts.load("400 1em Fraunces").then(() => {
    const paint = performance.getEntriesByName("first-contentful-paint")[0];
    const navigation = performance.getEntriesByType("navigation")[0];
    const late = paint ? performance.now() - paint.startTime > 50 :
      performance.now() - (navigation?.responseStart ?? 0) > 250;
    if (!late && setup.classList.contains("moving")) play();
  }, () => {});
}
