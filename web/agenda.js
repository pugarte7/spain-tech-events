import { ownAddress } from "./code.js";

document.querySelector(".programme")?.addEventListener("click", (event) => {
  // Detail pages count the click through to Sarao at their own button.
  const id = event.target.closest('a.event[rel~="external"]')?.closest("li").id.slice(2);
  if (id) window.posthog?.capture?.("event_opened", { event_id: id });
});

// Without the Clipboard API the link goes straight to the copy field on the homepage.
const agent = document.querySelector("[data-mcp]");
if (navigator.clipboard?.writeText) {
  const label = agent.querySelector("span");
  const es = document.documentElement.lang === "es";
  const copy = es ? "Copiar enlace MCP" : "Copy MCP link";
  let timer;
  label.textContent = copy;
  agent.addEventListener("click", async event => {
    if (event.ctrlKey || event.shiftKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    try {
      await navigator.clipboard.writeText(ownAddress(agent.dataset.mcp));
      window.posthog?.capture?.("link_copied");
      label.textContent = es ? "Enlace copiado" : "Link copied";
      clearTimeout(timer);
      timer = setTimeout(() => { label.textContent = copy; }, 2000);
    } catch {
      location.assign(agent.href);
    }
  });
}
