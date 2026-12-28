// Around the deck when an agent saved it as a file (drawnFile in api/_drawn.js), or drew one saved before:
// the links work by themselves, every event is already here, and the way to the agent is sendPrompt, where the
// frame has it, and the clipboard.
{
  const box = $("#spain-tech-events"), site = "https://spaintechevents.com", total = Number(box.dataset.total);
  // The chat's own text colour, by the names Claude and T3 Code give it, says whether its page is dark.
  context = { locale: box.dataset.lang };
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
      if (typeof window.sendPrompt !== "function") { await navigator.clipboard.writeText(words); return "copied"; }
      // It says nothing when the chat takes no message, as in Cowork, so the text is on the clipboard too.
      const copied = navigator.clipboard?.writeText(words).then(() => true, () => false);
      window.sendPrompt(words);
      return (await copied) ? "both" : "written";
    },
  };
  paint();
  new MutationObserver(paint).observe(root, { attributeFilter: ["class", "style", "data-mode", "data-theme"] });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", paint);
  // What the search was taken for, and the place that had nothing.
  const { near: missed, read, quiet, unread, cfp } = box.dataset, near = missed !== undefined;
  if (cfp !== undefined) asked = { cfp: "open" };
  present({ structuredContent: { total, events: near ? [] : box.found, understood: read ? [{ place: read }] : [], price_not_published: Number(quiet ?? 0), unread_dates: unread ? [unread] : [],
    no_match: near ? { suggestions: box.found, place: missed, nearest_first: Boolean(missed) } : undefined } });
}
