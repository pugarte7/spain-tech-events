// An agent may share a single result via web_url. Run only a read-only
// id lookup against the local MCP endpoint, never a catalogue search.
import { invite } from "./calendar.js";

export async function lookup(query, send = fetch) {
  const group = query.has("community");
  const id = query.get(group ? "community" : "event");
  if (!(group ? /^(cb|meetup|luma|bevy)-[a-f0-9]{12}$/ : /^[a-f0-9]{10}$/).test(id)) return null;
  const response = await send("/mcp", {
    method: "POST",
    headers: { "Content-Type":"application/json", "Accept":"application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc:"2.0", id:1, method:"tools/call",
      params:{ name:group ? "find_communities" : "find_events", arguments:{id, limit:"1"} } }),
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw new Error("MCP unavailable");
  const data = (await response.json()).result?.structuredContent;
  const records = group ? data?.communities : data?.events;
  if (!Array.isArray(records)) throw new Error("Missing MCP response");
  const record = records.find((r) => r.id === id || (!group && r.also_ids?.includes(id)));
  return record ? { group, record, stale:data.stale || record.source_stale } : null;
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
  const { record, group, stale } = found;
  // Old links, including earlier IDs, use the same reviewed page as a new share.
  if (!group && /^[a-f0-9]{10}$/.test(record.id) &&
      record.web_url === "https://spaintechevents.com/evento/" + record.id + "/") {
    location.replace(t("/evento/", "/en/event/") + record.id + "/");
    return;
  }
  const title = group ? record.name : record.title;
  document.title = title + " · Spain Tech Events MCP";
  container.replaceChildren(node("h1", title));
  const place = record.online ? "Online" : record.cities?.join(", ") || record.city || record.region_name;
  const date = (value) => {
    const timed = value.includes("T");
    const zone = record.region === "CN" ? "Atlantic/Canary" : "Europe/Madrid";
    return new Date(value).toLocaleString(t("es-ES","en-GB"), {
      timeZone: timed ? zone : "UTC", dateStyle:"long", ...(timed ? { timeStyle:"short" } : {}),
    });
  };
  const month = record.date_precision === "month";
  if (month) {
    const name = new Date(record.date).toLocaleDateString(t("es-ES","en-GB"), { timeZone:"UTC", month:"long", year:"numeric" });
    container.append(node("p", name[0].toUpperCase() + name.slice(1) + t(", día por confirmar", ", day to be confirmed")));
  } else if (!group) {
    const end = record.end && record.end !== record.start ? " – " + date(record.end) : "";
    container.append(node("p", date(record.start) + end));
  }
  if (place) container.append(node("p", place));
  if (group && record.next_event) container.append(node("p", t("Próximo evento: ","Next event: ") + date(record.next_event.start)));
  else if (group && record.last_event) container.append(node("p", t("Última reunión: ","Last met: ") + date(record.last_event)));
  if (stale) container.append(node("p", t("Datos de una lectura anterior. Comprueba los detalles en origen.",
    "Older listing. Verify the details with the organiser.")));
  const links = node("div", "");
  links.className = "links";
  links.append(link(group ? t("Ir a la comunidad","Visit community") : t("Ver evento en ","View on ") + record.source, record.url, true));
  if (!group) {
    if (record.register_url && record.register_url !== record.url)
      links.append(link(t("Inscripción","Registration"),record.register_url));
    if (record.cfp_status === "open") links.append(link(t("Proponer una charla","Submit a talk"),record.cfp_url));
    if (!month) {
      const ics = node("a", t("Descargar .ics","Download .ics"));
      ics.href = "data:text/calendar;charset=utf-8," + encodeURIComponent(invite(record));
      ics.download = "spain-tech-events-" + record.id + ".ics";
      links.append(ics);
    }
  }
  container.append(links);
  if (record.credits) {
    const credit = node("p", t("Fuente: ","Source: "));
    record.credits.forEach((list, i) => credit.append(i ? ", " : "", link(list.name, list.url)));
    container.append(credit);
  }
}
