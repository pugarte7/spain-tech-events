-- PostHog SQL insight: how many people use Spain Tech Events through an agent, by day, week and four weeks. The first
-- three rows are the last of each. Its figures are private: none in the repository, an issue, a PR or the site.
--
-- `Contados` are the codes of api/_callers.js, one per connection or ChatGPT user. Two people in one house are one, and one
-- person at home and at work is two. `Aproximados` stands for the calls with no code (Claude's chat, Cursor's cloud, machines
-- in the United States): those calls over what one counted person makes in the same span. Codes change every four weeks, so
-- nothing here crosses a period.
--
-- `Con conector` has added the server, and `Solo con el enlace` opens its pages or sends a POST from a shell.
-- `Del enlace al conector` did the first and later the second in the same span: only the counted ones can be followed.
--
-- `Con código en el enlace` came with a link of their own (docs/mcp-installs.sql) and are not in the columns before. A link cannot be
-- followed from one week to the next, so four weeks have the ones of their best week.
--
-- A visit ends after 30 minutes without calls and counts on the day it starts. It is scheduled when the same person starts one
-- within five minutes of the same time on three other days, so a new schedule is told from the fourth day on, and a script with
-- 60 calls in ten minutes. A person is the most human of their visits. Whoever sent X-STE-Internal is one of ours in every call.
WITH seen AS (
    SELECT coalesce(toString(properties.ste_caller), '') AS who, toString(properties.ste_via) AS via, timestamp AS t,
        toUnixTimestamp(timestamp) AS s, if(ifNull(toString(properties.internal), '') = 'true', 1, 0) AS ours
    FROM events
    WHERE event IN ('$mcp_tool_call', 'link_opened') AND timestamp >= toDateTime('2026-12-28 00:00:00')
      AND properties.$mcp_server_name = 'spain-tech-events' AND isNotNull(properties.ste_via)
      AND toString(properties.ste_caller_by) != 'install'
      AND NOT match(lower(concat(replaceRegexpAll(coalesce(toString(properties.$mcp_client_user_agent), ''), 'https?://[^ ;)]+', ''), ' ', coalesce(toString(properties.$mcp_client_name), ''))),
          'bot|probe|check|crawl|spider|registry|survey|collector|monitor|liveness|availability|catalog|census|scan|inspect|index|verif|directory|marketplace|inventory|observatory|audit|externalagent|[(]compatible[)]')
), calls AS (
    SELECT who, via, t, s FROM (SELECT who, via, t, s, if(who = '', ours, max(ours) OVER (PARTITION BY who)) AS own FROM seen) WHERE own = 0
), gaps AS (
    SELECT who AS code, via, t, s, if(s - lagInFrame(s, 1, 0) OVER (PARTITION BY who ORDER BY s ROWS BETWEEN 1 PRECEDING AND CURRENT ROW) > 1800, 1, 0) AS starts
    FROM calls WHERE who != ''
), numbered AS (
    SELECT code, via, t, s, sum(starts) OVER (PARTITION BY code ORDER BY s ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS visit FROM gaps
), visits AS (
    SELECT code, visit, min(first) AS began, sum(n) AS calls, max(n) AS peak, sum(connected) AS by_connector, min(link_at) AS linked_at, min(connector_at) AS connected_at
    FROM (SELECT code, visit, intDiv(s, 600) AS slot, min(t) AS first, count() AS n, countIf(via = 'connector') AS connected,
              min(if(via = 'link', s, 4000000000)) AS link_at, min(if(via = 'connector', s, 4000000000)) AS connector_at
          FROM numbered GROUP BY code, visit, slot)
    GROUP BY code, visit
), placed AS (
    SELECT code, toDate(began) AS day, dateDiff('day', toDate('2026-12-28'), toDate(began)) AS nth,
        toHour(began) * 60 + toMinute(began) AS minute, calls, peak, by_connector, linked_at, connected_at
    FROM visits
), habits AS (
    SELECT code, groupArray(tuple(nth, minute)) AS seen_at FROM placed GROUP BY code
), kinds AS (
    SELECT p.code AS code, p.day AS day, p.calls AS calls, p.by_connector AS by_connector, p.linked_at AS linked_at, p.connected_at AS connected_at,
        multiIf(length(arrayDistinct(arrayMap(x -> x.1, arrayFilter(x -> x.1 != p.nth AND abs(x.1 - p.nth) <= 12
                AND (abs(x.2 - p.minute) <= 5 OR abs(x.2 - p.minute) >= 1435), h.seen_at)))) >= 3, 2,
            p.peak >= 60, 3, 1) AS kind
    FROM placed AS p INNER JOIN habits AS h ON p.code = h.code
), days AS (
    SELECT code, day, kind, calls, by_connector, linked_at, connected_at FROM kinds
    UNION ALL
    SELECT '' AS code, toDate(t) AS day, 0 AS kind, count() AS calls, countIf(via = 'connector') AS by_connector, 0 AS linked_at, 0 AS connected_at
    FROM calls WHERE who = '' GROUP BY day
), spans AS (
    SELECT code, kind, calls, by_connector, linked_at, connected_at, arrayJoin([tuple('Día', day), tuple('Semana', toMonday(day)),
        tuple('4 semanas', toDate('2026-12-28') + 28 * intDiv(dateDiff('day', toDate('2026-12-28'), day), 28))]) AS at
    FROM days
), people AS (
    SELECT at.1 AS span, at.2 AS since, code, min(kind) AS most, sum(calls) AS n, sumIf(calls, kind = 3) AS bulk, sum(by_connector) AS connected,
        min(linked_at) AS link_from, min(connected_at) AS connector_from
    FROM spans GROUP BY span, since, code
), totals AS (
    SELECT span, since, countIf(most = 1) AS counted, countIf(most = 1 AND connected > 0) AS with_connector,
        countIf(most = 1 AND connected > 0 AND link_from < connector_from) AS moved, countIf(most = 2) AS scheduled, countIf(most = 3) AS scripts,
        sumIf(n - bulk, most = 1) / nullIf(countIf(most = 1), 0) AS each, sumIf(connected, code = '') AS uncoded_connector,
        sumIf(n - connected, code = '') AS uncoded_link, sum(n) AS all_calls
    FROM people GROUP BY span, since
), guessed AS (
    SELECT *, if(uncoded_connector > 0, greatest(1, toInt(round(ifNull(uncoded_connector / each, 1)))), 0) AS more_connector,
        if(uncoded_link > 0, greatest(1, toInt(round(ifNull(uncoded_link / each, 1)))), 0) AS more_link,
        row_number() OVER (PARTITION BY span ORDER BY since DESC) AS back
    FROM totals
), own_links AS (
    SELECT digest, day FROM (
        SELECT toString(properties.week_digest) AS digest, toDate(timestamp) AS day,
            max(if(ifNull(toString(properties.internal), '') = 'true', 1, 0)) OVER (PARTITION BY toString(properties.week_digest)) AS ours
        FROM events WHERE event = 'mcp_install_day' AND timestamp >= toDateTime('2026-12-28 00:00:00') AND properties.$mcp_server_name = 'spain-tech-events')
    WHERE ours = 0
), weekly_links AS (
    SELECT toMonday(day) AS week, uniq(digest) AS n FROM own_links GROUP BY week
), linked AS (
    SELECT 'Día' AS span, day AS since, uniq(digest) AS n FROM own_links GROUP BY day
    UNION ALL SELECT 'Semana' AS span, week AS since, n FROM weekly_links
    UNION ALL SELECT '4 semanas' AS span, toDate('2026-12-28') + 28 * intDiv(dateDiff('day', toDate('2026-12-28'), week), 28) AS since, max(n) AS n FROM weekly_links GROUP BY since
)
SELECT g.span AS `Periodo`, g.since AS `Desde`, counted + more_connector + more_link + ifNull(l.n, 0) AS `Usuarios`,
    counted AS `Contados`, more_connector + more_link AS `Aproximados`,
    with_connector + more_connector AS `Con conector`, counted - with_connector + more_link AS `Solo con el enlace`, moved AS `Del enlace al conector`,
    ifNull(l.n, 0) AS `Con código en el enlace`,
    scheduled AS `Aparte: búsqueda programada`, scripts AS `Aparte: script`, all_calls AS `Llamadas`
FROM guessed AS g LEFT JOIN linked AS l ON g.span = l.span AND g.since = l.since
ORDER BY back > 1, multiIf(g.span = 'Día', 1, g.span = 'Semana', 2, 3), g.since DESC LIMIT 500
