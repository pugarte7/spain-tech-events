// The open lists that ask for a visible credit, and the credit each one asks
// for. A joined event carries every list it came from. The licence texts that
// must travel with the data are in data/NOTICES.md.
const LISTS = {
  sarao: { name: "Sarao", url: "https://saraoia.com", license: "CC BY 4.0" },
  hackbarna: { name: "HackBarna Digest", url: "https://digest.hackbarna.com", license: "CC BY 4.0" },
  "eventos.wiki": { name: "eventos.wiki", url: "https://eventos.wiki", license: "CC BY 4.0" },
  techconf: { name: "techconf.es", url: "https://techconf.es", license: "CC BY 4.0" },
  "developers.events": { name: "developers.events", url: "https://developers.events", license: "CC BY-NC 4.0" },
  "confs.tech": { name: "confs.tech", url: "https://confs.tech", license: "MIT" },
};

export const creditsOf = (event) => [...new Set([event.source, event.via, ...(event.also_sources ?? [])])]
  .filter((name) => Object.hasOwn(LISTS, name)).map((name) => LISTS[name]);
