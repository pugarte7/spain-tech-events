// /privacidad/ and /en/privacy/: who runs the site and what it counts. The text
// has to match web/count.js, web/code.js, api/_track.js, api/_callers.js, api/_installs.js, api/_signups.js,
// api/_steps.js and ops/aws.
const SITE = "https://spaintechevents.com";
const PATHS = { es: "/privacidad/", en: "/en/privacy/" };
const X = "https://x.com/pugarte7", REPO = "https://github.com/pugarte7/spain-tech-events";
const a = (href, label) => `<a href="${href}">${label}</a>`;

const TEXT = {
  es: {
    title: "Privacidad y aviso legal", home: "/", back: "Volver al inicio", skip: "Saltar al contenido", language: "Idioma",
    description: "Quién está detrás de Spain Tech Events, qué se cuenta cuando usas la web o el agente y cómo pedir que se corrija un evento.",
    sections: [
      ["Quién está detrás", [
        `Spain Tech Events es un proyecto personal y gratuito de Pablo Ugarte, con el código publicado en GitHub. Puedes escribir a ${a(X, "@pugarte7 en X")} o abrir una ${a(REPO + "/issues", "incidencia en GitHub")}. Las incidencias son públicas. Para consultas sobre datos personales, envía un mensaje directo por X.`]],
      ["Los eventos", [
        `Salen de calendarios públicos y de las páginas de quienes los organizan. De cada uno publicamos sus datos (título, fecha, lugar, precio, organizador), su descripción si la tiene y el enlace a la página original. Consulta ${a(REPO + "/blob/main/docs/sources.md", "las fuentes")} y ${a("/notices.txt", "sus licencias")}.`,
        "No organizamos los eventos ni tenemos relación con quienes los organizan. Los datos pueden cambiar o tener errores, así que compruébalos en la página original antes de ir.",
        `Si organizas un evento, o apareces en uno, y quieres corregir o quitar algo, envía un mensaje directo a ${a(X, "@pugarte7 en X")}.`]],
      ["Cuando visitas la web", [
        "No hace falta cuenta y no usamos cookies. Amazon Web Services aloja la web y procesa tu dirección IP para responder. CloudFront no guarda registros de acceso.",
        "Contamos las visitas con PostHog, en la Unión Europea: qué página se abre, desde qué web se llega, el tipo de navegador, el país y la ciudad aproximada, si se copia el enlace o se va a GitHub, y los errores. La dirección de la página puede incluir lo que buscas en las tarjetas, así que no escribas ahí datos personales. No grabamos la pantalla.",
        "Para no contar dos veces a la misma persona, PostHog calcula un código con la IP, el navegador y el dominio. Ese código cambia cada día y no guarda nada en tu dispositivo.",
        "Si tu navegador pide que no te rastreen (Global Privacy Control o Do Not Track), la web y las tarjetas no cuentan nada en él."]],
      ["Las tarjetas y las agendas", [
        "Contamos si guardas o pasas una tarjeta, y de qué tipo de evento era. Si abres la página de un evento, su inscripción o su cita para el calendario, o pides a tu agente que te apunte, contamos también cuál. En un chat, un número al azar agrupa los pasos de esas tarjetas y desaparece con ellas. Llegan a nuestro servidor, que los envía a PostHog sin tu IP.",
        "En la web, los eventos que guardas se quedan en tu navegador hasta que cierras la pestaña. No nos llegan. En un chat, tu agente ve cuáles has guardado para poder apuntarte.",
        "Si tu agente solo tiene el enlace y dibuja las tarjetas en el chat, van enteras en lo que dibuja: no descargan nada, no envían nada y no cuentan nada. Las que se dibujaron antes del 27 de diciembre de 2026 descargan el programa y los eventos de jsDelivr, una red pública de archivos que recibe tu dirección IP."]],
      ["Cuando preguntas a tu agente", [
        "El servidor recibe lo que tu agente le pide y envía a PostHog la herramienta usada, el programa cliente, el país, los filtros y las palabras de la búsqueda, cuántos resultados hubo, los errores y lo que tardó. Antes de enviarlo borra lo que parece un correo, un teléfono, una IP o una clave. No envía tu IP.",
        "Lo que hablas con tu agente se queda con tu agente y se rige por sus condiciones."]],
      ["Cuántas personas lo usan", [
        "Lo que hace tu agente en el servidor llega a PostHog con un código, para saber cuántas personas lo usan. Da igual si lo has añadido o si solo abre el enlace. Calculamos el código con la dirección IP de la conexión y una clave aleatoria. En ChatGPT, en lugar de la IP, usamos el identificador anónimo de usuario que envía OpenAI. No enviamos a PostHog ni la IP ni ese identificador.",
        "La clave cambia cada cuatro semanas. La anterior se borra con la siguiente actualización de la web, que suele ser diaria. Desde entonces nadie puede saber de qué conexión salió un código ni relacionarlo con los siguientes. Mientras la clave existe, el código es un dato seudónimo sobre ti, y solo lo usamos para contar.",
        "El chat de Claude y otros servicios que llaman desde servidores compartidos no llevan código. Tampoco lo calculamos cuando el enlace trae el suyo."]],
      ["El código del enlace que copias", [
        "Cada vez que pulsas el botón de copiar, el enlace sale con un código nuevo al final, después de «?c=». Lo hace tu navegador en ese momento, con el día y ocho letras y números al azar. Tu navegador no lo guarda. Si pide que no te rastreen, el enlace se copia sin código. Cuando un agente te ofrece añadir el servidor, su enlace lleva el código del que pegaste o uno nuevo.",
        "Sirve para contar cuántos enlaces se usan y cuántos se vuelven a usar otro día. Cuando tu agente usa uno, el servidor envía a PostHog un aviso aparte con el día y con la edad del enlace: de hoy, de esta semana, de este mes o de antes. No lleva el código, lo que buscas, el evento, el país ni tu IP.",
        "Para no contar dos veces el mismo enlace, el aviso lleva un número calculado con el código y una clave que solo vale una semana. La clave se borra con la primera actualización de la web de la semana siguiente, y desde entonces nadie puede seguir un enlace de una semana a otra. El código no lo guardamos.",
        "Un código deja de contar a los trece meses. Puedes borrar del enlace todo lo que hay desde «?c=» y funciona igual."]],
      ["Cuánto tiempo se guarda", [
        "PostHog guarda lo que contamos durante doce meses."]],
      ["Cuando te apuntas", [
        "La inscripción se hace en la página de quien organiza, con sus condiciones. Tu nombre, tu correo y tus respuestas no pasan por aquí.",
        "Después de intentarlo, tu agente puede decirnos cómo ha acabado: qué evento era y si la inscripción se ha enviado o por qué no (pide una cuenta, un captcha, está cerrada, cuesta dinero, has dicho que no, el agente no tenía navegador u otra cosa). Lo contamos en PostHog con el día y el programa que usas como agente, aparte de tus búsquedas y sin el país ni nada que diga quién eres. Nos sirve para saber en qué páginas se atasca un agente. Le pedimos que te lo diga al enseñarte el formulario y que no lo mande si no quieres."]],
      ["Tus derechos", [
        `Contamos estos datos porque necesitamos saber si la web funciona y se usa (interés legítimo). Puedes oponerte, o pedir acceso, corrección o borrado, por mensaje directo a ${a(X, "@pugarte7 en X")}. Con lo que guardamos no podemos saber qué visitas son tuyas, así que danos algún detalle para encontrarlas. También puedes reclamar ante la ${a("https://www.aepd.es/", "Agencia Española de Protección de Datos")}.`]],
    ],
    updated: "Última revisión: 31 de diciembre de 2026.",
  },
  en: {
    title: "Privacy and legal notice", home: "/en/", back: "Back to home", skip: "Skip to content", language: "Language",
    description: "Who runs Spain Tech Events, what is counted when you use the site or the agent, and how to have an event corrected.",
    sections: [
      ["Who runs this", [
        `Spain Tech Events is a free, personal project by Pablo Ugarte, with its code published on GitHub. Contact ${a(X, "@pugarte7 on X")} or open an ${a(REPO + "/issues", "issue on GitHub")}. Issues are public. For personal data requests, send a direct message on X.`]],
      ["The events", [
        `They come from public calendars and organisers’ websites. For each one we publish its details (title, date, place, price, organiser), its description if it has one, and the link to the original page. See ${a(REPO + "/blob/main/docs/sources.md", "the sources")} and ${a("/notices.txt", "their licences")}.`,
        "We do not run the events and are not connected to their organisers. Details can change or be wrong, so check the original page before you go.",
        `If you run an event, or appear in one, and want something corrected or removed, send a direct message to ${a(X, "@pugarte7 on X")}.`]],
      ["When you visit the site", [
        "You need no account and we use no cookies. Amazon Web Services hosts the site and processes your IP address to answer. CloudFront does not keep access logs.",
        "We count visits with PostHog, in the European Union: which page is opened, which site you came from, the type of browser, the country and approximate city, whether the link is copied or GitHub is opened, and errors. The page’s address may include what you search for in the cards, so do not type personal details there. We do not record the screen.",
        "To avoid counting the same person twice, PostHog works out a code from the IP, the browser and the domain. That code changes every day and stores nothing on your device.",
        "If your browser asks not to be tracked (Global Privacy Control or Do Not Track), the site and the cards count nothing in it."]],
      ["The cards and the calendars", [
        "We count whether you save or pass a card, and what type of event it was. If you open an event’s page, its sign-up or its calendar file, or ask your agent to sign you up, we also count which one. In a chat, a random number groups the steps of those cards and is gone with them. They reach our server, which sends them to PostHog without your IP.",
        "On the site, the events you save stay in your browser until you close the tab. They do not reach us. In a chat, your agent sees which ones you saved so that it can sign you up.",
        "If your agent only has the link and draws the cards in the chat, all of them are in what it draws: they download nothing, send nothing and count nothing. Those drawn before 27 December 2026 download the program and the events from jsDelivr, a public file network that receives your IP address."]],
      ["When you ask your agent", [
        "The server receives what your agent asks for and sends PostHog the tool used, the client program, the country, the filters and search words, how many results there were, errors and how long it took. Before sending it, the server removes whatever looks like an email, a phone number, an IP or a key. It does not send your IP.",
        "What you discuss with your agent stays with your agent, under its terms."]],
      ["How many people use it", [
        "What your agent does on the server goes to PostHog with a code, so that we know how many people use it. It is the same whether you have added the server or your agent only opens the link. We work the code out from the IP address of the connection and a random key. In ChatGPT, instead of the IP, we use the anonymous user ID that OpenAI sends. We send PostHog neither the IP nor that ID.",
        "The key changes every four weeks. The old one is deleted with the site’s next update, which is usually daily. From then on nobody can tell which connection a code came from or link it to later ones. While the key exists, the code is pseudonymous data about you, and we use it only to count.",
        "Claude’s chat and other services that call from shared servers get no code. We do not work one out either when the link brings its own."]],
      ["The code in the link you copy", [
        "Each time you press the copy button, the link comes with a new code at the end, after “?c=”. Your browser makes it at that moment, from the day and eight random letters and digits, and does not keep it. If your browser asks not to be tracked, the link is copied without a code. When an agent offers to add the server for you, its link has the code of the one you pasted, or a new one.",
        "We use it to count how many links are used and how many are used again another day. When your agent uses one, the server sends PostHog a separate notice with the day and the age of the link: from today, this week, this month or before. It has no code, search, event, country or IP address.",
        "To avoid counting the same link twice, the notice has a number worked out from the code and a key that is good for one week. The key is deleted with the site’s first update of the following week, and from then on nobody can follow a link from one week to the next. We do not keep the code.",
        "A code stops counting after thirteen months. You can delete everything from “?c=” on and the link works the same."]],
      ["How long it is kept", [
        "PostHog keeps what we count for twelve months."]],
      ["When you sign up", [
        "You sign up on the organiser’s page, under their terms. Your name, email and answers do not pass through here.",
        "After trying, your agent can tell us how it ended: which event it was, and whether the sign-up was sent or why not (it asks for an account, a CAPTCHA, it is closed, it costs money, you said no, the agent had no browser, or something else). We count it in PostHog with the day and the program you use as your agent, apart from your searches and without the country or anything that says who you are. It shows us which pages an agent gets stuck on. We ask it to tell you when it shows you the form, and to send nothing if you would rather not."]],
      ["Your rights", [
        `We count this because we need to know whether the site works and is used (legitimate interest). You can object, or ask for access, correction or deletion, by direct message to ${a(X, "@pugarte7 on X")}. We cannot tell which visits are yours from what we keep, so give us some detail to find them. You can also complain to the ${a("https://www.aepd.es/", "Spanish Data Protection Agency")}.`]],
    ],
    updated: "Last reviewed: 31 December 2026.",
  },
};

export function privacyPages() {
  return Object.keys(PATHS).map((lang) => {
    const t = TEXT[lang];
    const other = (code, name) => `<a lang="${code}" hreflang="${code}"${code === lang ? ' aria-current="true"' : ""} href="${PATHS[code]}" aria-label="${code.toUpperCase()}, ${name}">${code.toUpperCase()}</a>`;
    return [PATHS[lang], `<!doctype html>
<html lang="${lang}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <title>${t.title} | Spain Tech Events</title>
  <meta name="description" content="${t.description}">
  <meta name="theme-color" content="#faf6ee">
  <link rel="canonical" href="${SITE}${PATHS[lang]}">
  <link rel="alternate" hreflang="es" href="${SITE}${PATHS.es}">
  <link rel="alternate" hreflang="en" href="${SITE}${PATHS.en}">
  <link rel="icon" href="/favicon.ico" sizes="16x16 32x32 48x48">
  <link rel="icon" href="/favicon.svg" type="image/svg+xml" sizes="any">
  <link rel="apple-touch-icon" href="/apple-touch-icon.png">
  <link rel="manifest" href="/site.webmanifest">
  <link rel="preload" href="/fonts/fraunces-latin.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="preload" href="/fonts/dm-sans-latin.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="/style.css">
  <script src="/count.js" defer></script>
</head>
<body>
  <a class="skip" href="#main">${t.skip}</a>
  <header>
    <a class="brand" href="${t.home}">Spain Tech Events</a>
    <nav class="language" aria-label="${t.language}">
      ${other("es", "Español")}
      <span aria-hidden="true">/</span>
      ${other("en", "English")}
    </nav>
  </header>
  <main id="main" class="legal">
    <h1>${t.title}</h1>
${t.sections.map(([name, paragraphs]) => `    <section>
      <h2>${name}</h2>
${paragraphs.map((p) => `      <p>${p}</p>`).join("\n")}
    </section>`).join("\n")}
    <p class="reviewed">${t.updated}</p>
  </main>
  <footer><div><a href="${t.home}">${t.back}</a></div></footer>
</body>
</html>
`];
  });
}
