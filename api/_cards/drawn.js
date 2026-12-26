// Around the deck when a tool drew it (widget.js): the links work by themselves, every event is
// already here, and the way to the agent is sendPrompt, where the frame has it, or the clipboard.
{
  const box = $("#spain-tech-events"), site = "https://spaintechevents.com", total = Number(box.dataset.total);
  // The chat's own text colour, by the names Claude and T3 Code give it, says whether its page is dark.
  const probe = document.body.appendChild(Object.assign(document.createElement("i"), { hidden: true }));
  probe.style.color = "var(--text-primary, var(--foreground, CanvasText))";
  const dark = () => {
    const pen = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d");
    pen.fillStyle = getComputedStyle(probe).color;
    pen.fillRect(0, 0, 1, 1);
    const [red, green, blue] = pen.getImageData(0, 0, 1, 1).data;
    return red + green + blue > 384;
  };
  const paint = () => {
    const theme = dark() ? "dark" : "light";
    if (theme === context.theme) return;
    context = { ...context, theme };
    render();
  };
  host = {
    ...host, site,
    rest: total > box.found.length ? { url: box.rest, total } : null,
    message: (ids) => signupWords(site, ids),
    hand: async (words) => {
      if (typeof window.sendPrompt === "function") { window.sendPrompt(words); return "written"; }
      await navigator.clipboard.writeText(words);
      return "copied";
    },
  };
  paint();
  new MutationObserver(paint).observe(root, { attributeFilter: ["class", "style", "data-mode", "data-theme"] });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", paint);
  const near = "near" in box.dataset;
  present({ structuredContent: { total, events: near ? [] : box.found, no_match: near ? { suggestions: box.found } : undefined } });
}
