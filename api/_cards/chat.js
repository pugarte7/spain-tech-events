// In a chat: MCP Apps, JSON-RPC between this frame and the one around it.
if (!root.hasAttribute("data-page") && window.parent !== window) {
  // Who answers the first message is known by a number nobody else has, and from then on by its
  // address. Comparing event.source with window.parent is not enough: in WebKit they can differ.
  const hello = crypto.getRandomValues(new Uint32Array(1))[0];
  let ready = false, from = null, can = {}, last = 1;
  const waiting = new Map();
  let telling;
  const send = (message) => window.parent.postMessage({ jsonrpc: "2.0", ...message }, "*");
  const ask = (method, params, ms = 30000) => new Promise((resolve, reject) => {
    const id = hello + ++last, timer = setTimeout(() => { waiting.delete(id); reject(new Error("no answer")); }, ms);
    waiting.set(id, (reply) => { clearTimeout(timer); reply.error || reply.result?.isError ? reject(new Error("refused")) : resolve(reply.result); });
    send({ id, method, params });
  });
  // One random number for this view, gone with it. The token is empty outside production.
  const token = "__COUNT_TOKEN__", view = `view_${hello}`;
  function count(step, about) {
    if (!token || privacyQuery()) return;
    fetch("https://eu.i.posthog.com/batch/", { method: "POST", credentials: "omit", referrerPolicy: "no-referrer", keepalive: true,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ api_key: token, batch: [{ event: "card_step", distinct_id: view,
        properties: { step, surface: "chat", $mcp_server_name: "spain-tech-events", ...about, $geoip_disable: true, $process_person_profile: false } }] }),
    }).catch(() => {});
  }
  const main = $("main");
  const size = new ResizeObserver(() => {
    if (!context.containerDimensions?.height) send({ method: "ui/notifications/size-changed", params: { height: Math.ceil(main.getBoundingClientRect().height) } });
  });
  const room = () => setHigh(context.containerDimensions?.height ?? context.containerDimensions?.maxHeight ?? window.openai?.maxHeight);
  function connect() {
    host = {
      site: "https://spaintechevents.com", count,
      open: can.openLinks ? (url) => ask("ui/open-link", { url }) : window.openai?.openExternal ? async (url) => window.openai.openExternal({ href: url }) : null,
      more: can.serverTools ? () => ask("tools/call", { name: "find_events", arguments: { ...asked, offset: String(result.next_offset) } }) : null,
      // Only ids: a title is the organiser's text, and this is written in the person's name.
      message: (ids) => t(`Apúntame a ${ids.length === 1 ? "este evento" : "estos eventos"} de Spain Tech Events: ${ids.join(", ")}. Rellena cada inscripción, enséñamela y envíala solo cuando te diga que sí.`,
        `Sign me up for ${ids.length === 1 ? "this event" : "these events"} from Spain Tech Events: ${ids.join(", ")}. Fill in each sign-up, show it to me and send it only when I say yes.`),
      hand: async (words) => {
        if (can.message) await ask("ui/message", { role: "user", content: [{ type: "text", text: words }] });
        else if (window.openai?.sendFollowUpMessage) await window.openai.sendFollowUpMessage({ prompt: words });
        else { await navigator.clipboard.writeText(words); return "copied"; }
        return "sent";
      },
      save() {
        try { window.openai?.setWidgetState?.({ yes: [...yes] }); } catch {}
        if (!can.updateModelContext) return;
        // For a person who writes "sign me up for the ones I saved" instead of using the button.
        clearTimeout(telling);
        telling = setTimeout(() => ask("ui/update-model-context", { content: [{ type: "text", text: yes.size
          ? `Events the person has saved in the cards so far, by id: ${[...yes].join(", ")}. They have not asked for anything yet.`
          : "The person has no saved events in the cards." }] }).catch(() => {}), 600);
      },
    };
  }
  addEventListener("message", (event) => {
    const msg = event.data;
    if (msg?.jsonrpc !== "2.0") return;
    if (!ready) {
      if (msg.id !== hello || !msg.result) return;
      ready = true;
      from = event.origin;
      context = { locale: navigator.language, ...msg.result.hostContext };
      can = msg.result.hostCapabilities ?? {};
      connect();
      room();
      render();
      send({ method: "ui/notifications/initialized", params: {} });
      size.observe(main);
      return;
    }
    if (event.origin !== from) return;
    if (waiting.has(msg.id) && !msg.method) { const done = waiting.get(msg.id); waiting.delete(msg.id); return done(msg); }
    if (msg.method === "ui/notifications/tool-input") asked = msg.params?.arguments ?? {};
    else if (msg.method === "ui/notifications/tool-result") present(msg.params);
    else if (msg.method === "ui/notifications/tool-cancelled") present(null);
    else if (msg.method === "ui/notifications/host-context-changed") {
      const before = context;
      context = { ...context, ...msg.params };
      room();
      if (context.locale !== before.locale) { stop(); clear(); }
      if (context.locale !== before.locale || context.theme !== before.theme) render();
    } else if (msg.method === "ui/resource-teardown") { stop(); size.disconnect(); send({ id: msg.id, result: {} }); }
    else if (msg.method === "ping" && msg.id !== undefined) send({ id: msg.id, result: {} });
  });
  // ChatGPT's own bridge, for a version that does not speak MCP Apps.
  let shown;
  const fromOpenAI = () => {
    const api = window.openai;
    if (ready || !api?.toolOutput || shown === api.toolOutput) return;
    shown = api.toolOutput;
    context = { locale: api.locale || navigator.language, theme: api.theme };
    asked = api.toolInput ?? {};
    connect();
    room();
    for (const id of api.widgetState?.yes ?? []) if (ID.test(id)) yes.add(id);
    present({ structuredContent: shown, _meta: api.toolResponseMetadata });
  };
  addEventListener("openai:set_globals", fromOpenAI);
  send({ id: hello, method: "ui/initialize", params: { protocolVersion: "2026-01-26", appCapabilities: {}, appInfo: { name: "spain-tech-events", version: "2.0.0" } } });
  fromOpenAI();
}
