# APAIT · Proyecto GEE · Grupo E · Pantano de Sau (sequía de 2024)

Algoritmos de procesado y análisis de imagen. Aplicación a teledetección · Grado en Ingeniería Informática (UPM) · Curso 2026–2027

**Autores:** Alejandro Cruz Palomo, Eva Pombo Carrascosa, Jaime Esteban Reaño

## Pregunta

¿Cuánto se redujo la lámina de agua del pantano de Sau hasta su mínimo en la sequía de 2024 y cuánto tardó en recuperarse?

## Resultados principales

| Cifra | Valor | Script |
|---|---|---|
| Máximo de superficie | 464 ha (2020-07-11) | 1 (bloque 6) |
| Mínimo de superficie | 112 ha (2024-02-11) | 1 (bloque 6) |
| Pérdida | 352 ha (−75,9 % del máximo) | 1 (bloque 6) |
| Recuperación al 80 % del máximo | 457 días (2025-05-13) | 1 (bloque 6) |
| Exactitud global / Kappa (80 puntos, umbral 0) | 1,00 / 1,00 | 3 (bloque 3) |
| Pearson superficie–volumen (ACA, n = 220) | 0,966 (R² lineal 0,933) | 3 (bloque 5) |

## Qué genera cada figura y cada cifra de la presentación

| Diapositiva | Figuras y cifras | Script y bloque |
|---|---|---|
| 1. Portada | Mapa máximo / mínimo / pérdida y cifras 464 ha, 112 ha, −75,9 % | Script 4 (mapa y panel); cifras en el script 1, bloque 6 |
| 2. Datos | 359 escenas, 357 días, 220 fechas válidas, 478 ha de zona JRC | Script 1, bloques 1, 2 y 4 |
| 3. Método | Histograma del MNDWI en el mínimo, tabla de Otsu y hectáreas con cada umbral | Script 2, bloque 4 |
| 4. Resultados | 464 ha, 112 ha, −75,9 %, 457 días y gráfico de superficie y volumen (5c) | Script 1, bloque 6 y script 3, bloque 5 (gráfico 5c) |
| 5. Mapa | Mapa final con leyenda | Script 4 |
| 6. Validación | Matriz de confusión, exactitud, Kappa, ACA (Pearson, R², ajuste) y Random Forest | Script 3, bloques 3, 5 y 6 |
| 7. Conclusión | Cifras de respuesta y limitaciones | Script 1, bloque 6 y script 3 |

## Datos y parámetros

| Elemento | Valor |
|---|---|
| Sensor | Sentinel-2 L2A (`COPERNICUS/S2_SR_HARMONIZED`) |
| Máscara de nubes | Cloud Score+ (`GOOGLE/CLOUD_SCORE_PLUS/V1/S2_HARMONIZED`), `cs_cdf` ≥ 0,60 |
| Periodo | 2019-01-01 a 2025-12-31 |
| Índice y umbral | MNDWI = (B3 − B11) / (B3 + B11) > 0 (Otsu en el mínimo: 0,095; ver script 2) |
| Zona de análisis | `JRC/GSW1_4` `max_extent` dentro del AOI |
| AOI | Rectángulo `[2.30, 41.95, 2.419, 42.02]` (WGS84) |
| Escala | 30 m (serie), 20 m (mapas y validación) |
| Fechas válidas | Más del 95 % de la zona sin nubes |
| Filtro de atípicos | Ventana ±20 días, se descarta si < 0,85 × mediana local |
| `FECHA_MAX` / `FECHA_MIN` / `FECHA_INT` | 2020-07-11 / 2024-02-11 / 2022-09-01 |
| Exportaciones raster | ETRS89 / UTM 31N (EPSG:25831); el shapefile va en EPSG:4326 |

## Scripts y orden de ejecución

Se ejecutan en el Code Editor de GEE. El AOI, las fechas y los parámetros están al principio de cada uno.

| Orden | Script | Qué hace | Figuras / cifras | Capturas en `resultados/` |
|---|---|---|---|---|
| 1 | `scripts/01_serie_agua_sau.js` | Serie de superficie, máximo, mínimo, % perdido, recuperación, frecuencia de agua; exporta `serie_agua_sau` | Cifras de la tabla de arriba, gráficos 5b y 5c, mapas 6a y 6b, frecuencia (7) | `01_*.png` |
| 2 | `scripts/02_umbral_otsu_sau.js` | MNDWI > 0 frente a Otsu en mínimo, fecha intermedia y máximo | Umbrales de Otsu, hectáreas con cada umbral, histogramas | `02_*.png` |
| 3 | `scripts/03_validacion_sau.js` | Matriz de confusión con 80 puntos fotointerpretados, superficie frente a volumen (ACA), Random Forest | Matrices, exactitud, Kappa, Pearson, ajuste lineal, gráficos 5a–5c | `03_*.png` |
| 4 | `scripts/04_mapa_final_sau.js` | Mapa final, leyenda, panel con cifras y exportaciones | Mapa final, GeoTIFF y shapefile | `04_*.png` |

Pasos:

1. Script 1 con `UMBRAL_MNDWI = 0`; las fechas y cifras salen en el bloque 6.
2. Script 2 con `FECHA_MIN`, `FECHA_MAX` y `FECHA_INT`.
3. Script 1 para exportar `serie_agua_sau` (Tasks → Run) y subirlo como asset.
4. Script 3: necesita los assets de la serie y de la ACA y los puntos de validación (ver abajo).
5. Script 4 con las fechas y el umbral finales.

## Datos y assets propios

| Archivo | Contenido |
|---|---|
| `datos/serie_agua_sau.csv` | Salida del script 1 (`fecha`, `ha_agua`, `fraccion_valida`). Es la serie con fracción válida > 95 %, sin el filtro de atípicos; ese filtro (ventana ±20 días, 0,85 × mediana local) se aplica en los scripts 1, 3 y 4 al leerla |
| `datos/aca_sau.csv` | Volumen embalsado de Sau (ACA): `fecha`, `vol_hm3`, `pct` |
| `datos/puntos_validacion_sau.csv` | Dos geometrías MultiPoint (`clase` = 1: 30 puntos de agua; `clase` = 0: 50 puntos de no agua), fotointerpretadas sobre la imagen del 2024-02-11. Son 80 puntos en total, sin duplicados y todos dentro del AOI. El archivo tiene solo 2 filas, porque cada clase se dibujó como una capa de geometría |

Assets de GEE (permiso de lectura para cualquiera con el enlace):

- Serie: `projects/apait-509809/assets/serie_agua_sau`
- ACA: `projects/apait-509809/assets/aca_sau`

El script 1 trae `SERIE_ASSET` relleno con la serie ya exportada y la lee en lugar de recalcularla. Para recalcular la serie desde cero, hay que dejar `SERIE_ASSET` vacío (`''`) y ejecutarlo; tarda más y exporta el CSV en el bloque 8.

### Puntos de validación

El script 3 espera dos variables, `puntosAgua` y `puntosNoAgua`: dos geometrías MultiPoint dibujadas en el editor (30 y 50 puntos). Sus coordenadas están en `datos/puntos_validacion_sau.csv` (columna `.geo`, lon/lat WGS84). Para reproducirlas, crear dos geometrías de tipo MultiPoint con esas coordenadas e importarlas como `puntosAgua` (`clase` = 1) y `puntosNoAgua` (`clase` = 0).

Con las capas dibujadas, el `print` «Nº de puntos por clase» del bloque 2 muestra **1 y 1** (una geometría por clase), no 30 y 50. No es un error. El número de puntos se comprueba en la matriz de confusión del bloque 3: sus celdas suman **80** (50 de no agua y 30 de agua), porque `sampleRegions` toma cada punto de la geometría.

Enlaces a los scripts en GEE (Get Link, compartidos en lectura):

- Script 1 (`01_serie_agua_sau.js`): https://code.earthengine.google.com/250a1221dc6b351b8b5247062c942acf
- Script 2 (`02_umbral_otsu_sau.js`): https://code.earthengine.google.com/321e97f3fedf344c3e2eb3c2972d0770
- Script 3 (`03_validacion_sau.js`): https://code.earthengine.google.com/c01518c11529d7569fd3fa8e98ec5e0a
- Script 4 (`04_mapa_final_sau.js`): https://code.earthengine.google.com/0e89d244382fdbbc5e3ac7cb47e457c0

### Random Forest (script 3, bloque 6)

Random Forest se usa solo como comprobación del umbral. En las ejecuciones del script 3 da unas 100–101 ha en el mínimo (100,2 ha en la captura `resultados/03_random_forest_6.png` y 101,3 ha en otra repetición), frente a 110,2 ha con el umbral: un 8–9 % menos. El valor varía en torno a 1 ha entre ejecuciones, porque el bosque se entrena con 100 árboles y una parte aleatoria; el umbral, en cambio, es determinista. Las cifras principales del proyecto (MNDWI > 0) no dependen del Random Forest.

## Exportaciones del script 4

Se ejecutan desde la pestaña Tasks → Run.

| Exportación | Contenido | Sistema de referencia |
|---|---|---|
| `estado_agua_sau.tiff` (GeoTIFF, 20 m) | Raster de estado: **0** sin agua, **1** agua solo en el máximo (perdida), **2** agua solo en el mínimo, **3** agua en ambas fechas | ETRS89 / UTM 31N (EPSG:25831) |
| `composite_minimo_rgb.tiff` (GeoTIFF, 20 m) | Composición B12, B8, B4 de la fecha del mínimo | EPSG:25831 |
| `perimetros_agua_sau` (shapefile) | Polígonos del agua en el máximo y en el mínimo (campos `fecha`, `count` y `agua`; el archivo se compone de `.shp`, `.shx`, `.dbf`, `.prj` y `.cpg`) | **EPSG:4326** (WGS84, el predeterminado de GEE para vectores); no está en 25831 |

## Limitaciones

- La zona de análisis (JRC `max_extent`) suma unas 478 ha en este AOI (consola del script 1, bloque 1).
- La validación usa 80 puntos y no evalúa los píxeles mezclados del borde, así que el 1,00 es optimista. Una primera revisión dio 0,90, con 8 omisiones que eran puntos de referencia mal colocados; se corrigieron y se repitió.
- La zona de análisis es la extensión máxima histórica de JRC (1984–2021) y no detecta agua fuera de ella.
- Resolución de 20–30 m: ±1 píxel en el contorno. El filtro de atípicos puede quitar variaciones bruscas reales.
- La relación superficie–volumen es casi lineal, pero depende de la batimetría del vaso.

## Fuentes

- Sentinel-2 L2A y Cloud Score+: Copernicus / ESA, Google Earth Engine.
- JRC Global Surface Water: Pekel et al. (2016), *Nature*, `JRC/GSW1_4`.
- MNDWI: Xu, H. (2006), *International Journal of Remote Sensing*, 27(14).
- Otsu, N. (1979), *IEEE Transactions on Systems, Man, and Cybernetics*.
- Volúmenes embalsados: Agència Catalana de l'Aigua, datos abiertos de la Generalitat de Catalunya.
