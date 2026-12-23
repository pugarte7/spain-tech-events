// The number that jumps out with each choice. It is a piece of its own: another style replaces
// this file and combo.css, and the deck and its gesture stay as they are. The deck calls
//   combo.play(n, { kept, calm })   after a choice: how many in a row, whether it was saved, and
//                                   calm with reduced motion or the keyboard, where nothing moves
//   combo.stop()                    when something interrupts: undo, the list, a new width
// It draws in #combo, over the middle of the card, and never takes a touch.
const combo = (() => {
  const place = document.querySelector("#combo");
  let timer;
  function number(n, calm) {
    const { d, width } = lettering(calm ? String(n) : "×" + n, DIGITS);
    const edges = calm ? "" : ["#00ccfa", "#ff6f54", "#ffdf4c"].map((ink, i) => `<path transform="translate(0 ${.9 - i * .3})" fill="${ink}" d="${d}"/>`).join("");
    return `<svg class="combo" viewBox="-1 -1 ${width + 2} 10" aria-hidden="true"><path d="${d}" fill="white" stroke="white" stroke-width=".58"/>${edges}<path fill="currentColor" d="${d}"/></svg>`;
  }
  function stop() {
    clearTimeout(timer);
    place.getAnimations({ subtree: true }).forEach((a) => a.cancel());
    place.replaceChildren();
  }
  function play(n, { calm }) {
    stop();
    place.innerHTML = number(n, calm);
    if (calm) { timer = setTimeout(stop, 340); return; }
    const colors = ["#00ccfa", "#ff7b51", "#ffcb24", "#00985e", "#7352d2"];
    for (let i = 0; i < 16; i++) {
      const dot = document.createElement("i"), angle = i * Math.PI / 8, far = i % 2 ? 110 : 135;
      const x = Math.round(Math.cos(angle) * far), y = Math.round(Math.sin(angle) * far * .78);
      dot.style.background = colors[i % colors.length];
      place.append(dot);
      dot.animate([
        { transform: `translate(${x * .45}px,${y * .45}px) scale(.5)`, easing: "cubic-bezier(.23,1,.32,1)" },
        { transform: `translate(${x * .92}px,${y * .92}px)`, opacity: 1, offset: .7 },
        { transform: `translate(${x}px,${y + 12}px) scale(.55)`, opacity: 0 },
      ], { duration: 290, fill: "forwards" });
    }
    const shown = place.firstElementChild;
    shown.animate([
      { transform: "scale(.9)", opacity: 0, easing: "cubic-bezier(.23,1,.32,1)" },
      { transform: "scale(1.04)", opacity: 1, offset: .25 },
      { transform: "scale(1)", opacity: 1, offset: .46 },
      { transform: "scale(1)", opacity: 1, offset: .7 },
      { transform: "translateY(-13px) scale(.97)", opacity: 0 },
    ], { duration: 370 }).onfinish = () => { if (shown.isConnected) stop(); };
  }
  return { play, stop };
})();
