// Public Meetup groups in Spain that are in neither the directory nor
// communities.mjs: found in Meetup's own topic pages for Spain and in earlier
// indexes, and kept when they met in the last six months. Half of them each
// day: an event stays three days after it was last seen, so none drops out.
import { collect } from "../coverage.mjs";
import { groupOf, parse } from "./meetup.mjs";

export const GROUPS = [
  "a-coruna-microsoft-azure-meetup-group", "agile-canarias", "agile-delivery-es", "agilenorte", "ai-101-barcelona",
  "ai-builders-founders-claude-lovers-madrid-afterwork", "ai-future-of-work", "ai-workshops-alicante", "aidatascience-datamecum",
  "aidatascience-vlc-datamecum", "aiseceng-spain", "alicante-frontend", "alicante-google-technology-user-group-meetup-group",
  "alicante-tech-vibes", "alicantetech", "ansible-barcelona", "aprende-a-programar-en-valencia", "atlassian-experts", "awakatech",
  "aws-bilbao", "aws-las-palmas-user-group", "aws-sbg-at-charles-iii-univ-of-madrid-colmenarejo-campus",
  "aws-sbg-at-europea-university-andalucia-campus", "aws-sbg-at-university-of-salamanca-science-campus", "aws-user-group-asturias",
  "aws-user-group-malaga", "aws-user-group-sevilla", "aws-valencia", "awszgz", "azurebrains", "badajoz-wordpress-meetup-group",
  "barcelona-ai-machine-learning-and-computer-vision-meetup", "barcelona-atlassian-community-events", "barcelona-cybersec",
  "barcelona-data-science-odsc", "barcelona-elastic-fantastics", "barcelona-game-creators", "barcelona-postgresql-meetup-group",
  "barcelona-product-and-design-tech-networking", "barcelona-pythonistas-and-coders-exploring-ai-and-space", "barcelona-rb",
  "barcelona-snowflake-user-group", "barcelona-user-research-meetup-group", "barcelonajs", "barcelonajug", "bcnkode-mobile-kotlin",
  "bcnrust", "bilbao-cyber-security-for-control-systems", "bilbo-dev", "bimtechnologyusergroup", "bitcoin-barcelona",
  "bitcoin-blockchain-en-bilbao", "bitcoin-mallorca", "browserstack-qa-meetup-group-madrid", "buzoku", "capitole-tech-talks",
  "celonis-tech-meetups-madrid", "claude-code-barcelona", "clickhouse-spain-user-group", "cloud-data-valencia",
  "codebar-barcelona", "codemotion-espana", "codewomen", "comunidad-de-formadores-it-en-madrid", "comunidad-ux-en-valencia",
  "continuous-testing-meetup-barcelona", "databricks-barcelona-group", "datamecum", "desarrollo-de-videojuegos-en-zaragoza",
  "design-for-flow", "devops-zaragoza", "docker-logrono", "ecommerce-talks", "edoignite-barcelona", "elixir-barcelona", "es_uxpa",
  "ethereum-spain", "eu-pvsec", "fabricusergroupesp", "factoria-f5-coding-bootcamp", "female-founder-circle-malaga",
  "fintech-builder", "florida-universitaria-unity-user-group", "gamedevmurcia", "gdg-girona", "gdg-jaen", "gdg-marbella",
  "gdgtoledo_es", "global-ai-barcelona", "grafana-and-friends-barcelona", "grafana-and-friends-madrid", "granadajam",
  "graphdb-spain", "growthconfbcn", "grupo-de-meetup-design-thinking-espana", "hack-the-box-meetup-caceres-es",
  "hack-the-box-meetup-salamanca-es", "hackerspace-valencia", "hacking-cybersecurity-ncn-mallorca", "hacking-sevillaqk14",
  "hacklab", "hacknight-valencia", "ia-empresa-y-humanismo-digital-humanism-institute-group",
  "ia-para-agencias-freelancers-y-consultores", "igualada-wordpress-meetup", "iotbarcelona", "isolutions-tech-meetup", "itan-labs",
  "kong-barcelona", "kong-madrid", "las-palmas-net", "le-wagon-madrid-coding-bootcamp", "leaddev-barcelona-meetup",
  "leanagilebarcelona", "leon-ai", "lgbt-tech-barcelona", "mad-tech-hub", "madrid-ai-builders",
  "madrid-ai-machine-learning-and-computer-vision-meetup", "madrid-career-network-meetup-group",
  "madrid-cyber-security-for-control-systems", "madrid-databricks-meetup", "madrid-dbt-meetup", "madrid-devops",
  "madrid-elasticsearch-meetup", "madrid-houdini-user-group-madhug", "madrid-servicenow-meetup-group",
  "madrid-sketch-ux-product-design", "madrid-startup-network", "madrid-unity-meetup-group", "madridsingularity", "madrust",
  "makers-of-murcia", "malaga-ai-creators", "malaga-atlassian-community-events", "malaga-game-creators", "malaga-startup-weekend",
  "mataro-ai-hands-on-meetup", "meetup-de-innoit-consulting-en-barcelona", "meetup-de-innoit-consulting-en-madrid",
  "meetup-group-dfobicdz", "meetup-group-ffiltyls", "meetup-group-miukloht", "monitoring-observability-victoriametrics-valencia",
  "murciadev", "odsc-madrid-data-science", "open-data-barcelona", "out-in-tech-madrid", "owasp-logrono-chapter", "php-barcelona",
  "power-bi-barcelona", "power-platform-madrid", "power-platform-mallorca", "power-platform-vigo", "power-platform-zaragoza",
  "producttank-barcelona", "producttank-coruna", "producttank-valencia", "pydata-madrid", "pydata-valencia", "python-bilbao",
  "pythongirona", "quedadas-wordpress", "reactjs-barcelona", "real-time-data-at-scale-barcelona", "rebels_ai",
  "role-players-geeks-and-gamers-madrid", "saas-founder-meetup", "sherrynets-jerez", "smarticity-makers", "sqlserverespanol",
  "startup-grind-valencia", "startup-investor-accelerator", "startup-oasis-founders-malaga", "startup-valencia-community",
  "svelte-barcelona", "swiftbarcelona", "symfony-php-meetup-barcelona-by-sensiolabs", "sysarmy-madrid", "techconnect-donostia",
  "techfems", "techies-barcelona", "the-cloud-builders-club", "the-nest-aprender-crear-y-conectar-en-jerez",
  "theproductgroupmadrid", "thoughtworks-barcelona", "thoughtworks-madrid", "unit8-ai-data-and-analytics-group",
  "unity-malaga-developers", "ux-for-change-barcelona", "valencia-admin-nights",
  "valencia-ai-machine-learning-and-computer-vision-meetup", "valencia-digitalnomads-club",
  "valencia-saas-software-as-a-service-meetup-group", "valenciajug", "vlcqualityclub", "wordpress-collado-villalba",
  "wordpress-denia", "wordpress-las-palmas-de-gran-canaria", "wordpress-vilagarcia-de-arousa", "write-the-docs-barcelona",
  "xamarin-madrid", "xantardev", "zamora-wordpress-meetup-group", "zaragoza-atlassian-community-events", "zaragoza-hackathons",
];
// Active groups that the directory lacks, looked at by hand on 28 December 2026: read every day, and
// listed as communities between two events too (lib/alive.mjs).
export const LISTED = ["alicante-frontend", "aws-bilbao", "bcnrust", "gdg-marbella", "grafana-and-friends-madrid", "iotbarcelona", "leanagilebarcelona",
  "madrid-devops", "madrust", "producttank-barcelona", "reactjs-barcelona", "swiftbarcelona"];
// Weekly talks inside a group that is not about technology.
const ONLY = new Map([["valencia-digitalnomads-club", /artificial intelligence|\bAI\b/i], ["barcelona-product-and-design-tech-networking", /product/i]]);

export const today = (now) => GROUPS.filter((name, i) => LISTED.includes(name) || i % 2 === Math.floor(now.getTime() / 86_400_000) % 2);

export async function crawl(http, now = new Date()) {
  const groups = {};
  const read = await collect("meetup extra", today(now), async (name, add) => {
    const html = await http.text(`https://www.meetup.com/${name}/events/`), events = parse(html), group = groupOf(html);
    if (group) groups[name] = group;
    add(ONLY.has(name) ? events.filter((event) => ONLY.get(name).test(event.title)) : events);
  }, { allowGone: true });
  return { ...(Array.isArray(read) ? { records: read } : read), groups };
}
