const HTML = { nbsp:" ", amp:"&", quot:'"', apos:"'", lt:"<", gt:">", ndash:"–", mdash:"—", rsquo:"’",
  aacute:"á", eacute:"é", iacute:"í", oacute:"ó", uacute:"ú", ntilde:"ñ", uuml:"ü", ordm:"º", ordf:"ª" };

export function textOf(html) {
  return String(html ?? "").replace(/<!--[\s\S]*?-->|<(script|style|svg)\b[^>]*>[\s\S]*?<\/\1>|<[^>]+>/gi, " ")
    .replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (original, entity) => {
      if (entity.startsWith("#")) {
        const n = Number(entity.slice(1).replace(/^x/i, "0x"));
        return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : original;
      }
      return Object.hasOwn(HTML, entity) ? HTML[entity] : original;
    }).replace(/\s+/g," ").trim();
}
