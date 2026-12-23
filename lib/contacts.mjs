// Event texts sometimes carry somebody's phone or address. The index keeps the
// event and its link, and drops the contact with the name that goes with it.
const PHONE = /(?<![\w/=.,-])(?:\(?(?:\+|00)\d{1,3}\)?[\s.-]?)?(?:[6789]\d{2}[\s.-]?\d{3}[\s.-]?\d{3}|[6789]\d{2}(?:[\s.-]?\d{2}){3}|[89]\d[\s.-]\d{3}(?:[\s.-]\d{2}){2})(?![\w%]|[\s.]?(?:€|euro|usuari|users|million|millon))/giu;
const FOREIGN = /(?<![\w/=.,-])\+\d{1,3}(?:[\s.-]?\(?\d{2,4}\)?){2,4}(?!\w)/gu;
const MAIL = /[\w.+-]+(?:@|\s?\[(?:at|arroba)\]\s?)[\w-]+(?:\.[\w-]+)+/giu;
// Case matters here: a name is told from the words around it by its capitals.
const LABEL = "(?:[Pp]ersona de [Cc]ontact[eo]|[Cc]ontact[\\p{L}]*|CONTACT[\\p{L}]*|[Ii]nformaci[\\p{L}]*|[Ii]nscripci[\\p{L}]*|[Rr]eserv[\\p{L}]*|[Mm][ée]s info[\\p{L}]*|[Mm][áa]s info[\\p{L}]*|[Cc]oordina[\\p{L}]*)";
const MEANS = "(?:[Tt](?:el[eéè]fono?n?|el|EL|fno|lf)|[Mm][oó]vil|[Mm][oò]bil|[Ww]h?ats[Aa]pp?|[Ee]-?mail|[Cc]orre[ou](?: electr[oòó]nico?)?|[Mm]ail|[Pp]hone)";
const NAME = "(?:(?:(?:Sr|Sra|Dr|Dra|D|Dña|Mr|Mrs|Ms)\\.?\\s+)?\\p{Lu}[\\p{L}'’-]+(?:\\s+(?:(?:de|del|la|i|y)\\s+)*\\p{Lu}[\\p{L}'’-]+){0,3})";
const HONORIFIC = "(?:(?:Sr|Sra|Dr|Dra|D|Dña|Mr|Mrs|Ms)\\.\\s+\\p{Lu}[\\p{L}'’-]+(?:\\s+(?:(?:de|del|la|i|y)\\s+)*\\p{Lu}[\\p{L}'’-]+){0,3})";
const GAP = `[\\s,;:(–-]*(?:${MEANS}[\\s.:)]*)?`;
const LABELLED = new RegExp(`(?<!\\p{L})${LABEL}(?:\\s+(?:i|y|e|and|de|d['’]|para|per|con|amb)?\\s*\\p{L}+){0,4}\\s*:\\s*(?:${NAME}|${LABEL})?${GAP}(?:\u0000[\\s,;/|)yio-]*(?:${MEANS}[\\s.:)]*)?)+`, "gu");
const NAMED = new RegExp(`${HONORIFIC}${GAP}\u0000`, "gu");
const WRITE_TO = /[^.!?\u0000]*\b(?:escr[ií]b(?:e|enos|irnos|anos)|escriu(?:-nos)?|ll[aá]m(?:a|anos|enos)|truca(?:['’]?ns)?|contacta|contact us|write to|e-?mail us|call us)\b[^.!?\u0000]{0,40}\u0000[\s.!?]*/giu;
const BARE = new RegExp(`(?:\\(\\s*)?(?<!\\p{L})(?:${MEANS}[\\s.:]*)?\u0000(?:\\s*\\))?`, "giu");

export function withoutContacts(text) {
  if (typeof text !== "string") return text;
  const marked = text.replace(MAIL, "\u0000").replace(PHONE, "\u0000").replace(FOREIGN, "\u0000");
  if (!marked.includes("\u0000")) return text;
  return marked.replace(LABELLED, " ").replace(NAMED, " ").replace(WRITE_TO, " ").replace(BARE, " ")
    .replaceAll("\u0000", " ").replace(/\s+([,.;:!?])/g, "$1").replace(/(?<!\.)([.!?])\.(?=\s|$)/g, "$1").replace(/\s+/g, " ").trim();
}
