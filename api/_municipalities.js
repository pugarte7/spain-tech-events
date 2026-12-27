// Static municipality centroids, not attendee data or venue coordinates.
// Attribution, snapshot and licence in data/municipalities.LICENSE.
import data from "../data/municipalities.json" with { type: "json" };
import { canonicalCity, norm, regionOf } from "./_events.js";
import { plainWords } from "./_classify.js";

const provinces = new Map(), towns = new Map(), codes = new Map();
/** Every municipality by its INE code. */
export { codes as municipalities };
export const PROVINCES = Object.keys(data);
const key = name => plainWords(canonicalCity(name));
for (const [province, rows] of Object.entries(data)) {
  const region = regionOf(province);
  provinces.set(key(province), province);
  for (const [name, code, lat, lon] of rows) {
    const town = {name, code, province, region, lat, lon};
    codes.set(code,town);
    const k = key(name);
    if (!towns.has(k)) towns.set(k,[]);
    towns.get(k).push(town);
  }
}
for (const [alias, name] of [
  ["Vizcaya","Bizkaia"], ["Guipúzcoa","Gipuzkoa"], ["Álava","Araba"], ["Baleares","Illes Balears"],
  ["Islas Baleares","Illes Balears"], ["Castellón","Castelló"], ["Rioja","La Rioja"],
]) provinces.set(key(alias), name);
// Locality names used by organisers. No point coordinates for a venue are
// inferred from these aliases.
for (const [place, code] of [
  ["Calpe","03047"], ["Bellaterra","08266"], ["Arcos de la Llana","09023"],
  ["Quintana de Raneros","24162"], ["Navatejera","24222"], ["San Millán-Donemiliaga","01053"], ["Elburgo/Burgelu","01021"],
]) towns.set(key(place), [codes.get(code)]);

export const provinceOf = name => provinces.get(key(name));
export function municipalitiesNamed(name, province) {
  const exact = codes.get(String(name).trim());
  if (exact) return [exact];
  const matches = towns.get(key(name)) ?? [];
  if (province && matches.length > 1) return matches.filter(t => t.province === province);
  // Colloquial abbreviations can be shared with a different municipality.
  // Prefer the full official name when the caller supplied one.
  const literal = matches.filter(t => norm(t.name) === norm(name));
  if (literal.length === 1 && norm(name) !== norm(canonicalCity(name))) return literal;
  if (norm(name) === "castellon" || /de la plana$/.test(norm(name))) {
    const capital = matches.find(t => t.code === "12040");
    if (capital) return [capital];
  }
  return matches;
}

export function municipality(name, region) {
  const found = municipalitiesNamed(name);
  if (found.length === 1) return found[0];
  const local = found.filter(t => t.region === region);
  if (local.length === 1) return local[0];
  const exact = local.filter(t => norm(t.name) === norm(name));
  return exact.length === 1 ? exact[0] : null;
}

const radians = degrees => degrees * Math.PI / 180;
export function distanceKm(a,b) {
  const dLat = radians(b.lat - a.lat), dLon = radians(b.lon - a.lon);
  const h = Math.sin(dLat/2) ** 2 + Math.cos(radians(a.lat)) * Math.cos(radians(b.lat)) * Math.sin(dLon/2) ** 2;
  return 12742 * Math.asin(Math.min(1,Math.sqrt(h)));
}

/** The municipality whose centre is closest to a point, and how far it is. Near
 * a boundary that can be the town next door: use it for the province or region. */
export function nearestTown(point) {
  let nearest = null;
  for (const town of codes.values()) {
    const km = distanceKm(point, town);
    if (!nearest || km < nearest.km) nearest = { ...town, km };
  }
  return nearest;
}
