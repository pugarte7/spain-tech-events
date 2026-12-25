// Pixel drawings: a letter per pixel, "." for none. The words of the kinds of event are
// eleven rows high whatever their length, with strokes two pixels wide.
const LETTERS = {
  A: ".xxxxx./xxxxxxx/xx...xx/xx...xx/xx...xx/xxxxxxx/xxxxxxx/xx...xx/xx...xx/xx...xx/xx...xx",
  C: ".xxxxx./xxxxxxx/xx...xx/xx...xx/xx...../xx...../xx...../xx...xx/xx...xx/xxxxxxx/.xxxxx.",
  D: "xxxxxx./xxxxxxx/xx...xx/xx...xx/xx...xx/xx...xx/xx...xx/xx...xx/xx...xx/xxxxxxx/xxxxxx.",
  E: "xxxxxx/xxxxxx/xx..../xx..../xx..../xxxxx./xxxxx./xx..../xx..../xxxxxx/xxxxxx",
  F: "xxxxxx/xxxxxx/xx..../xx..../xx..../xxxxx./xxxxx./xx..../xx..../xx..../xx....",
  G: ".xxxxx./xxxxxxx/xx...xx/xx...../xx...../xx.xxxx/xx.xxxx/xx...xx/xx...xx/xxxxxxx/.xxxxx.",
  H: "xx...xx/xx...xx/xx...xx/xx...xx/xx...xx/xxxxxxx/xxxxxxx/xx...xx/xx...xx/xx...xx/xx...xx",
  I: "xxxx/xxxx/.xx./.xx./.xx./.xx./.xx./.xx./.xx./xxxx/xxxx",
  K: "xx...xx/xx...xx/xx..xx./xx.xx../xxxx.../xxxx.../xxxxx../xx.xx../xx..xx./xx...xx/xx...xx",
  L: "xx..../xx..../xx..../xx..../xx..../xx..../xx..../xx..../xx..../xxxxxx/xxxxxx",
  M: "xx.....xx/xxx...xxx/xxx...xxx/xxxx.xxxx/xx.xxx.xx/xx..x..xx/xx.....xx/xx.....xx/xx.....xx/xx.....xx/xx.....xx",
  N: "xx...xx/xx...xx/xxx..xx/xxx..xx/xxxx.xx/xx.x.xx/xx.xxxx/xx..xxx/xx..xxx/xx...xx/xx...xx",
  O: ".xxxxx./xxxxxxx/xx...xx/xx...xx/xx...xx/xx...xx/xx...xx/xx...xx/xx...xx/xxxxxxx/.xxxxx.",
  P: "xxxxxx./xxxxxxx/xx...xx/xx...xx/xx...xx/xxxxxxx/xxxxxx./xx...../xx...../xx...../xx.....",
  R: "xxxxxx./xxxxxxx/xx...xx/xx...xx/xx...xx/xxxxxxx/xxxxxx./xx.xx../xx..xx./xx...xx/xx...xx",
  S: ".xxxxx./xxxxxxx/xx...xx/xx...../xxxxxx./.xxxxxx/.....xx/.....xx/xx...xx/xxxxxxx/.xxxxx.",
  T: "xxxxxx/xxxxxx/..xx../..xx../..xx../..xx../..xx../..xx../..xx../..xx../..xx..",
  U: "xx...xx/xx...xx/xx...xx/xx...xx/xx...xx/xx...xx/xx...xx/xx...xx/xx...xx/xxxxxxx/.xxxxx.",
  V: "xx...xx/xx...xx/xx...xx/xx...xx/xx...xx/xx...xx/xx...xx/.xx.xx./.xx.xx./..xxx../...x...",
  W: "xx.....xx/xx.....xx/xx.....xx/xx.....xx/xx.....xx/xx..x..xx/xx.xxx.xx/xx.xxx.xx/xxxx.xxxx/xxx...xxx/.xx...xx.",
  X: "xx...xx/xx...xx/.xx.xx./.xx.xx./..xxx../...x.../..xxx../.xx.xx./.xx.xx./xx...xx/xx...xx",
};

const DIGITS = {
  "×": "......./xx...xx/.xx.xx./..xxx../.xx.xx./xx...xx/.......",
  0: ".xxx./xx.xx/xx.xx/xx.xx/xx.xx/xx.xx/.xxx.", 1: "..xx./.xxx./..xx./..xx./..xx./..xx./.xxxx",
  2: "xxxx./...xx/...xx/.xxx./xx.../xx.../xxxxx", 3: "xxxx./...xx/...xx/.xxx./...xx/...xx/xxxx.",
  4: "...xx/..xxx/.xxxx/xx.xx/xxxxx/...xx/...xx", 5: "xxxxx/xx.../xx.../xxxx./...xx/...xx/xxxx.",
  6: ".xxx./xx.../xx.../xxxx./xx.xx/xx.xx/.xxx.", 7: "xxxxx/...xx/...xx/..xx./.xx../.xx../.xx..",
  8: ".xxx./xx.xx/xx.xx/.xxx./xx.xx/xx.xx/.xxx.", 9: ".xxx./xx.xx/xx.xx/.xxxx/...xx/...xx/.xxx.",
};

// One path per ink, with a rectangle for each run of the same pixel.
function trace(rows, x = 0, y = 0, inks = {}) {
  rows.forEach((row, j) => {
    for (const run of row.matchAll(/([a-z])\1*/g)) {
      const n = run[0].length;
      inks[run[1]] = (inks[run[1]] ?? "") + `M${run.index + x} ${y + j}h${n}v1h-${n}z`;
    }
  });
  return inks;
}
function lettering(text, font) {
  let x = 0;
  const inks = {};
  for (const ch of text) {
    const letter = ch.normalize("NFD")[0], rows = font[letter].split("/");
    trace(rows, x, 0, inks);
    if (letter !== ch) inks.x += `M${x + 3} -2h2v1h-2zM${x + 4} -3h2v1h-2z`; // its accent
    x += rows[0].length + 1;
  }
  return { d: inks.x, width: x - 1 };
}
function pixelWord(text) {
  const { d, width } = lettering(text.toUpperCase(), LETTERS);
  return `<svg class="pixel" aria-hidden="true" viewBox="0 0 ${width} 11" preserveAspectRatio="none"><path d="${d}" fill="currentColor"/></svg>`;
}

const ART = {
  heart: "..xxx...xxx../.xxxxx.xxxxx./xxxxxxxxxxxxx/xxxxxxxxxxxxx/xxxxxxxxxxxxx/xxxxxxxxxxxxx/.xxxxxxxxxxx./..xxxxxxxxx../...xxxxxxx.../....xxxxx..../.....xxx...../......x......",
  link: "...xxxxxx/...xxxxxx/......xxx/.....xxxx/....xx.xx/...xx..xx/..xx...../.xx....../xx.......",
  undo: "...xx....../..xx......./.xx......../xxxxxxxx.../xxxxxxxxxx./.xx......xx/..xx.....xx/...xx....xx/.........xx/.....xxxxx./.....xxx...",
  check: "..........xx/.........xxx/........xxx./.......xxx../xx....xxx.../xxx..xxx..../.xxxxxx...../..xxxx....../...xx.......",
};
function art(name) {
  const rows = ART[name].split("/");
  return `<svg class="art ${name}" viewBox="0 0 ${rows[0].length} ${rows.length}" aria-hidden="true"><path fill="currentColor" d="${trace(rows).x}"/></svg>`;
}

// The two buttons of a card: a cross and a heart with a dark edge, on a key that sinks.
const KEYS = {
  pass: ".xx...xx./xxxx.xxxx/.xxxxxxx./..xxxxx../...xxx.../..xxxxx../.xxxxxxx./xxxx.xxxx/.xx...xx.",
  keep: ".xxx...xxx./xxxxx.xxxxx/xxxxxxxxxxx/xxxxxxxxxxx/xxxxxxxxxxx/.xxxxxxxxx./..xxxxxxx../...xxxxx.../....xxx..../.....x.....",
};
function key(name) {
  const rows = KEYS[name].split("/"), edge = (15 - rows[0].length) / 2;
  return `<span class="key"><svg viewBox="${-edge} ${-edge} 15 15" aria-hidden="true"><path d="${trace(rows).x}"/></svg></span>`;
}
