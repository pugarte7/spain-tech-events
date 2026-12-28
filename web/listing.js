// An agent may share a community via web_url. Run only a read-only
// id lookup against the local MCP endpoint, never a catalogue search.
export async function lookup(query, send = fetch) {
  const id = query.get("community");
  if (!/^(cb|meetup|luma|bevy)-[a-f0-9]{12}$/.test(id)) return null;
  const response = await send("/mcp", {
    method: "POST",
    headers: { "Content-Type":"application/json", "Accept":"application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc:"2.0", id:1, method:"tools/call",
      params:{ name:"find_communities", arguments:{id, limit:"1"} } }),
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw new Error("MCP unavailable");
  const data = (await response.json()).result?.structuredContent;
  if (!Array.isArray(data?.communities)) throw new Error("Missing MCP response");
  const record = data.communities.find((r) => r.id === id);
  return record ? { record, stale:data.stale || record.source_stale } : null;
}

const node = (tag, text) => {
  const el = document.createElement(tag);
  el.textContent = text;
  return el;
};

function link(label, target, primary = false) {
  if (!/^https?:\/\//i.test(target)) return node("span", label);
  const a = node("a", label + " ↗");
  a.href = target;
  if (primary) a.className = "primary";
  return a;
}

export async function listing(container, query, t) {
  let found;
  try {
    found = await lookup(query);
  } catch {
    const retry = node("button", t("Reintentar", "Retry"));
    retry.onclick = () => {
      retry.disabled = true;
      listing(container, query, t);
    };
    container.replaceChildren(node("p", t("No se pudo consultar el MCP.", "Couldn’t reach the MCP server.")), retry);
    return;
  }
  if (!found) {
    container.replaceChildren(node("h1", t("Ficha no disponible", "Listing unavailable")),
      node("p",t("Pide a tu agente que repita la búsqueda.", "Ask your agent to run the search again.")));
    return;
  }
  const { record, stale } = found;
  document.title = record.name + " · Spain Tech Events MCP";
  container.replaceChildren(node("h1", record.name));
  const place = record.online ? "Online" : record.cities?.join(", ") || record.city || record.region_name;
  const date = (value) => {
    const timed = value.includes("T");
    const zone = record.region === "CN" ? "Atlantic/Canary" : "Europe/Madrid";
    return new Date(value).toLocaleString(t("es-ES","en-GB"), {
      timeZone: timed ? zone : "UTC", dateStyle:"long", ...(timed ? { timeStyle:"short" } : {}),
    });
  };
  if (place) container.append(node("p", place));
  if (record.next_event) container.append(node("p", t("Próximo evento: ","Next event: ") + date(record.next_event.start)));
  else if (record.last_event) container.append(node("p", t("Última reunión: ","Last met: ") + date(record.last_event)));
  if (stale) container.append(node("p", t("Datos de una lectura anterior. Comprueba los detalles en origen.",
    "Older listing. Verify the details with the organiser.")));
  const links = node("div", "");
  links.className = "links";
  links.append(link(t("Ir a la comunidad","Visit community"), record.url, true));
  container.append(links);
  if (record.credits) {
    const credit = node("p", t("Fuente: ","Source: "));
    record.credits.forEach((list, i) => credit.append(i ? ", " : "", link(list.name, list.url)));
    container.append(credit);
  }
}
