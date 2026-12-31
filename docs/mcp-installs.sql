-- PostHog SQL insight: how many of the links that people copy are in use, by day and by week, and how many had been used before
-- (api/_installs.js). Its figures are private: none in the repository, an issue, a PR or the site.
--
-- A link has one digest from Monday to Sunday and another the week after, so it is counted once a day and once a week, and nothing
-- here follows it further. `Vuelven` are the links seen on an earlier day of that week, or made before the week they are used in.
-- A link made last week and used now for the first time is one of them. Whoever sent X-STE-Internal is one of ours in every call.
WITH seen AS (
    SELECT digest, day, made FROM (
        SELECT toString(properties.week_digest) AS digest, toDate(timestamp) AS day, toString(properties.made) AS made,
            max(if(ifNull(toString(properties.internal), '') = 'true', 1, 0)) OVER (PARTITION BY toString(properties.week_digest)) AS ours
        FROM events WHERE event = 'mcp_install_day' AND timestamp >= toDateTime('2026-12-28 00:00:00') AND properties.$mcp_server_name = 'spain-tech-events')
    WHERE ours = 0
), links AS (
    SELECT digest, toMonday(day) AS week, min(day) AS first, uniq(day) AS days, max(if(made IN ('this_month', 'older'), 1, 0)) AS before
    FROM seen GROUP BY digest, week
)
SELECT 'Día' AS `Periodo`, s.day AS `Desde`, uniq(s.digest) AS `Enlaces usados`, uniqIf(s.digest, l.before = 1 OR s.day > l.first) AS `Vuelven`
FROM seen AS s INNER JOIN links AS l ON s.digest = l.digest GROUP BY s.day
UNION ALL
SELECT 'Semana' AS `Periodo`, week AS `Desde`, count() AS `Enlaces usados`, countIf(before = 1 OR days > 1) AS `Vuelven` FROM links GROUP BY week
ORDER BY `Periodo`, `Desde` DESC LIMIT 500
