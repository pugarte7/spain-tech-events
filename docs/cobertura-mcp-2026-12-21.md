# Cobertura de Spain Tech Events MCP

Medición del 21 de diciembre de 2026 a las 19:19 en Madrid. Se aplicó la misma
hora de corte al [índice anterior](https://github.com/pugarte7/spain-tech-events/tree/faa1afa)
y a la nueva captura. La [revisión inicial](revision-2026-12-21.md) recoge la primera fase.

| Indicador | Antes | Ahora |
|---|---:|---:|
| Fechas próximas o en curso | 565 | 753 |
| Fechas presenciales | 514 | 670 |
| Fechas en línea | 51 | 83 |
| Resultados agrupando series | 391 | 576 |
| Localidades con actividad presencial | 54 | 116 |
| Provincias con actividad presencial | 37 | 50 |
| Comunidades autónomas con actividad presencial | 17 | 17 |
| Comunidades y grupos en el directorio | 456 | 465 |
| Grupos con convocatoria próxima | 101 | 112 |
| Adaptadores configurados, incluida la lista revisada | 29 | 48 |
| Convocatorias de ponencias con plazo abierto | 25 | 26 |

El fichero contiene 755 registros, incluidos dos que ya habían acabado ese día.
La consulta por defecto descarta esos dos. Hay 189 fichas nuevas y dos fichas previas
de EmpleaTECH pasan a ser una. Los 567 identificadores de la captura anterior siguen
resolviendo en el índice por identificador principal o alternativo.

Una actividad simultánea en varias sedes cuenta una vez en España y una vez en cada
provincia con sede. Trece actividades presenciales solo tienen territorio confirmado.
La búsqueda por radio las omite. La distancia se calcula entre centros municipales,
con [datos de 8.132 municipios y su atribución](../data/municipalities.LICENSE).

## Ejemplos para el agente

| Petición | Argumentos de `find_events` |
|---|---|
| Hackathons a 20 km de Bilbao | `{"city":"Bilbao","radius_km":"20","type":"hackathon"}` |
| Próxima sesión de cada serie en Málaga | `{"province":"Málaga","series":"next","view":"summary"}` |
| Competiciones de robótica en Bizkaia | `{"type":"competition","province":"Bizkaia","query":"robótica"}` |
| Fase en línea para Melilla | `{"region":"ML","online":"true","source":"ciberliga"}` |
| Solo eventos de inscripción abierta confirmada | `{"registration":"open"}` |
| Ponencias con plazo de envío abierto | `{"cfp":"open"}` |

La serie agrupa por organizador, título, formato y sede después de filtrar fechas y
exclusiones. Con `series=next` la primera fecha disponible ocupa una posición.
La respuesta incluye el número de coincidencias de la serie y hasta tres fechas
siguientes. El modo predeterminado mantiene cada cita. Los filtros de provincia y
radio también están disponibles en `find_communities`.

## Comprobaciones y límites

- La [sede de Urduliz](https://globalgamejam.org/jam-sites/2027/ggj27-42-urduliz-bizkaia)
  y la [de Vilanova i la Geltrú](https://globalgamejam.org/jam-sites/2027/ggj27-neapolis-emaid)
  conservan su municipio. Al filtrar por el directorio Global Game Jam aparecen
  21 sedes, incluidas las ya encontradas en otros canales.
- Hay 30 torneos de [FIRST LEGO League](https://firstlegoleague.soy/eventos-locales-2026-27-bioglow/),
  diez olimpiadas de informática y trece periodos de clasificación de la
  [Ciberliga](https://web.guardiacivil.es/es/destacados/national-cyberleague/fase-clasificatoria/index.html).
  La participación exige cumplir requisitos. Ceuta y Melilla figuran en línea.
- En Lugo, [CIDIP](https://congresos.aeipro.com/cidip-2027/call-for-papers/) incluye
  un [área de TIC e ingeniería del software](https://congresos.aeipro.com/topic-areas/).
  En Huesca se revisó el [curso de IA de la Cámara](https://www.camarahuesca.com/curso/la-semana-de-la-inteligencia-artificial/)
  y en Toledo la [exposición tecnológica de CaixaForum](https://caixaforum.org/es/otrasubicaciones/castilla-la-mancha/p/nikola-tesla-talavera-de-la-reina).
  Estas dos últimas entradas conservan su fecha real de revisión en `data/reviewed.json`.
- Hay una sola convocatoria presencial en Badajoz, Castellón, Cáceres, Córdoba,
  Guadalajara, Huelva, Huesca, Lugo, Teruel y Toledo. La cobertura puede cambiar
  cuando terminen esas actividades. `npm run coverage` y el resumen diario indican
  qué provincias tienen una sola ficha o ninguna.
- El índice se reconstruyó con lecturas públicas de distintas horas del mismo día.
  La búsqueda global de Meetup devolvió HTTP 403. Las páginas públicas de grupos
  y ciudades siguieron aportando convocatorias. Eventbrite limitó las búsquedas
  adicionales con HTTP 429 y se conservaron las lecturas previas del día. La
  captura local no usó una sesión de X. Los actos privados, sin fecha anunciada
  o publicados en canales inaccesibles pueden quedar fuera.
