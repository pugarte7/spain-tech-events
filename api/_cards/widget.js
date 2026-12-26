// The deck in a tool that draws HTML in a conversation, such as Claude's show_widget or T3 Code's
// html_render. The agent only passes on the short piece of api/_drawn.js, with a link and this script.
//
// Those frames reach very few addresses. cdn.jsdelivr.net is one and serves the files of a public
// repository, so all of it comes from there, at the commit the site was deployed from: the same
// pieces as the view of the chats, and the events. If anything is missing, the link stays.
{
  const script = document.currentScript ?? document.querySelector('script[src$="/api/_cards/widget.js"]');
  const box = document.getElementById("spain-tech-events"), at = (path) => new URL(`../../${path}`, script.src).href;
  // Holds the page's load event until the deck is there. An agent may look at the page before it shows it, and T3 Code's
  // html_preview takes the picture at load: with only the link in it, agents drew something else instead.
  const wait = document.body.appendChild(Object.assign(document.createElement("iframe"), { hidden: true }));
  const ready = () => { wait.contentDocument?.close(); wait.remove(); };
  wait.contentDocument?.open();
  setTimeout(ready, 8000);
  const get = async (path, as = "text") => {
    const response = await fetch(at(path));
    if (!response.ok) throw new Error(`${path} answered ${response.status}`);
    return response[as]();
  };
  const pieces = (kind, ...names) => Promise.all(names.map((name) => get(`api/_cards/${name}.${kind}`)));
  const add = (tag, text) => document.head.appendChild(Object.assign(document.createElement(tag), { textContent: text }));
  Promise.all([get("api/_events_app.html"), pieces("css", "deck", "card", "combo"), get("data/events.json", "json"), import(at("api/_credits.js")),
    pieces("js", "pixels", "scenes", "words", "card", "combo", "deck", "drawn")]).then(([page, styles, index, { creditsOf }, scripts]) => {
    const wanted = box.dataset.events.split(" ");
    const full = (e) => e.spots_left === 0 && (!e.registration || e.registration === "open"); // as registrationOf in api/_discovery.js
    box.found = wanted.map((id) => index.events.find((e) => e.id.startsWith(id))).filter(Boolean)
      .map((e) => ({ ...e, credits: creditsOf(e), registration: full(e) ? "full" : e.registration }));
    if (!box.found.length) return;
    for (const [family, weight, name] of [["Fraunces", "400", "fraunces"], ["DM Sans", "100 1000", "dm-sans"]])
      document.fonts.add(new FontFace(family, `url(${at(`web/fonts/${name}-latin.woff2`)})`, { weight }));
    // The frame styles buttons and titles, by id too. Inside the box its rules are undone and ours
    // weigh two ids; outside it nothing of ours applies except the names of the colours.
    const css = styles.join("");
    add("style", `${css.match(/^:root[^}]*\}/gm).join("\n")}
#spain-tech-events#spain-tech-events {
all:initial; display:block; color:var(--ink); font:400 16px/1.35 "DM Sans",system-ui,sans-serif;
:where(:not(svg, svg *)) { all:revert; }
${css}
}`);
    box.rest = box.querySelector("a").href;
    box.innerHTML = /<main>[^]*<\/main>/.exec(page)[0];
    // Closed in a function: the frame has names of its own.
    add("script", `(() => { "use strict";\n${scripts.join("\n")}\n})();`);
  }).catch((error) => console.error("The cards stay as a link:", error)).finally(ready);
}
