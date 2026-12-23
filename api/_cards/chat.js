// In a chat: MCP Apps, JSON-RPC between this frame and the one around it.
if (!root.hasAttribute("data-page") && window.parent !== window) {
  // Who answers the first message is known by a number nobody else has, and from then on by its
  // address. Comparing event.source with window.parent is not enough: in WebKit they can differ.
  const hello = crypto.getRandomValues(new Uint32Array(1))[0];
  let ready = false, from = null, can = {}, last = 1;
  const waiting = new Map();
  const send = (message) => window.parent.postMessage({ jsonrpc: "2.0", ...message }, "*");
  const ask = (method, params, ms = 30000) => new Promise((resolve, reject) => {
    const id = hello + ++last, timer = setTimeout(() => { waiting.delete(id); reject(new Error("no answer")); }, ms);
    waiting.set(id, (reply) => { clearTimeout(timer); reply.error || reply.result?.isError ? reject(new Error("refused")) : resolve(reply.result); });
    send({ id, method, params });
  });
  const main = $("main");
  const size = new ResizeObserver(() => {
    if (!context.containerDimensions?.height) send({ method: "ui/notifications/size-changed", params: { height: Math.ceil(main.getBoundingClientRect().height) } });
  });
  const room = () => setHigh(context.containerDimensions?.height ?? context.containerDimensions?.maxHeight ?? window.openai?.maxHeight);
  // Only ids go to the chat: a title is someone else's text and must not become part of a request.
  const message = (saved) => t(
    "Apúntame a los eventos que he guardado en Spain Tech Events. Lee registration_guide y usa event_registration con estos identificadores. Dime primero cuáles son de pago, están cerrados o sin plazas, o son solo con invitación. Pregúntame en un solo mensaje lo que falte y enséñame cada inscripción completa. No envíes nada hasta que te diga que sí.",
    "Sign me up for the events I saved in Spain Tech Events. Read registration_guide and use event_registration with these ids. Tell me first which ones are paid, closed, full or by invitation only. Ask me for everything missing in one message and show me each complete sign-up. Do not send anything until I say yes.",
  ) + "\n" + JSON.stringify(saved.map((e) => e.id));
  function connect() {
    host = { message,
      open: can.openLinks ? (url) => ask("ui/open-link", { url }) : window.openai?.openExternal ? async (url) => window.openai.openExternal({ href: url }) : null,
      hand: async (saved) => {
        const words = message(saved);
        if (can.message) await ask("ui/message", { role: "user", content: [{ type: "text", text: words }] });
        else if (window.openai?.sendFollowUpMessage) await window.openai.sendFollowUpMessage({ prompt: words });
        else { await navigator.clipboard.writeText(words); return "copied"; }
        return "sent";
      },
      more: can.serverTools ? () => ask("tools/call", { name: "find_events", arguments: { ...asked, offset: String(result.next_offset) } }) : null,
      save() { try { window.openai?.setWidgetState?.({ yes: [...yes] }); } catch {} },
    };
  }
  addEventListener("message", (event) => {
    const msg = event.data;
    if (msg?.jsonrpc !== "2.0") return;
    if (!ready) {
      if (msg.id !== hello || !msg.result) return;
      ready = true;
      from = event.origin;
      context = msg.result.hostContext ?? {};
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
    context = { locale: api.locale, theme: api.theme };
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
