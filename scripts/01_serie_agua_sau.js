/***************************
 * APAIT · Proyecto GEE · Grupo E · Script 1 (base: S2_2)
 * SERIE TEMPORAL DE SUPERFICIE DE AGUA: PANTANO DE SAU (Barcelona), 2019–2025
 *
 * Pregunta: ¿cuánto se redujo la lámina de agua hasta su mínimo en la sequía de 2024
 *           y cuánto tardó en recuperarse?
 * Sensor:   Sentinel-2 L2A (COPERNICUS/S2_SR_HARMONIZED) + Cloud Score+
 * Índice:   MNDWI = (B3 − B11) / (B3 + B11)
 *
 * ORDEN DE EJECUCIÓN (ver README):
 *   1) Este script con UMBRAL_MNDWI = 0 → fechas de máximo y mínimo.
 *   2) 02_umbral_otsu_sau.js → umbral final.
 *   3) Este script otra vez con el UMBRAL_MNDWI final → exportar el CSV (bloque 8).
 **************************/

// ===== 0. ZONA DE ESTUDIO Y PARÁMETROS ======================================
// Rectángulo que engloba el embalse y la cola del Ter. 
// Si la superficie máxima sale muy por debajo de lo esperado, el AOI corta la cola.
var aoi = ee.Geometry.Rectangle([2.30, 41.95, 2.419, 42.02]);

var INICIO = '2019-01-01';
var FIN    = '2026-01-01';      // el final de filterDate es exclusivo: incluye todo 2025
var ESCALA = 20;                // m, para los mapas
var ESCALA_SERIE = 30;          // m, para la serie (menos píxeles por fecha)
var UMBRAL_MNDWI = 0;           // umbral final (Otsu en el mínimo: 0,095; ver script 02)
var RECUP_FRAC = 0.80;          // se considera "recuperado" al llegar al 80 % del máximo
var EXPORTAR_POR_ANIO = false;  // true: además, un CSV por año (si el total da error de memoria)
var SERIE_ASSET = 'projects/apait-509809/assets/serie_agua_sau';  // asset con la serie exportada (bloque 8); si está vacío, se recalcula

Map.centerObject(aoi, 12);
Map.addLayer(ee.Image().paint(aoi, 0, 2), {palette: ['yellow']}, '0. AOI');

// ===== 1. ZONA DEL EMBALSE A PARTIR DE JRC GLOBAL SURFACE WATER ==============
// max_extent = píxeles que han tenido agua alguna vez (1984–2021): zona de análisis.
var extMax = ee.Image('JRC/GSW1_4/GlobalSurfaceWater').select('max_extent').clip(aoi);
var zona = extMax.selfMask().rename('zona');
Map.addLayer(extMax.selfMask(), {palette: ['0000ff']}, '1a. Extensión máxima histórica (JRC)');

print('1. Superficie máxima histórica en el AOI (ha), debe rondar 500–650 ha:',
  extMax.selfMask().multiply(ee.Image.pixelArea()).divide(1e4).reduceRegion({
    reducer: ee.Reducer.sum(), geometry: aoi, scale: 30, maxPixels: 1e10
  }).get('max_extent'));

// ===== 2. SENTINEL-2 ENMASCARADO (mosaicos diarios) ==========================
var S2 = ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED');
var CS = ee.ImageCollection('GOOGLE/CLOUD_SCORE_PLUS/V1/S2_HARMONIZED');
var BANDAS = ['B2', 'B3', 'B4', 'B8', 'B11', 'B12'];

function coleccionesRango(ini, fin) {
  return {
    s2: S2.filterBounds(aoi).filterDate(ini, fin)
      .filter(ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', 70)),   // descarta escenas casi cubiertas
    cs: CS.filterBounds(aoi).filterDate(ini, fin)
  };
}
// Lista de días con imagen (solo metadatos)
function fechas(coleccion) {
  return coleccion.aggregate_array('system:time_start')
    .map(function (t) { return ee.Date(t).format('YYYY-MM-dd'); })
    .distinct();
}
// Mosaico de todo lo adquirido el mismo día (el embalse puede caer entre dos teselas)
// y DESPUÉS enmascarado con Cloud Score+ (cs_cdf ≥ 0,60).
function imagenDiaDe(c, fecha) {
  var f = ee.Date.parse('YYYY-MM-dd', fecha);
  var s2 = c.s2.filterDate(f, f.advance(1, 'day')).mosaic();
  var cs = c.cs.filterDate(f, f.advance(1, 'day')).mosaic();
  return s2.select(BANDAS).divide(10000)
    .updateMask(cs.select('cs_cdf').gte(0.60))
    .clip(aoi)
    .set('system:time_start', f.millis())
    .set('fecha', fecha);
}

var cG = coleccionesRango(INICIO, FIN);
var diasG = fechas(cG.s2).filter(ee.Filter.inList('item', fechas(cG.cs)));
print('2. Nº de escenas Sentinel-2 (nubosidad < 70 %):', cG.s2.size());
print('2. Días con Sentinel-2 y Cloud Score+ (mosaicos diarios):', diasG.length());
function imagenDia(fecha) { return imagenDiaDe(cG, fecha); }

// ===== 3. FECHA DE EJEMPLO: IMAGEN, MNDWI Y AGUA =============================
// Día con menos nubes de marzo de 2024 (cambiable por cualquier 'YYYY-MM-dd')
var FECHA_EJEMPLO = cG.s2.filterDate('2024-03-01', '2024-04-01')
  .sort('CLOUDY_PIXEL_PERCENTAGE')
  .aggregate_array('system:time_start')
  .map(function (t) { return ee.Date(t).format('YYYY-MM-dd'); })
  .filter(ee.Filter.inList('item', diasG))
  .get(0);
print('3. Fecha del ejemplo:', FECHA_EJEMPLO);
var ejemplo = imagenDia(FECHA_EJEMPLO);
Map.addLayer(ejemplo, {bands: ['B8', 'B11', 'B4'], min: 0, max: 0.4}, '3a. Imagen ejemplo (agua en negro)', false);
var mndwiEj = ejemplo.normalizedDifference(['B3', 'B11']).rename('MNDWI');
Map.addLayer(mndwiEj, {min: -0.6, max: 0.6, palette: ['ffffff', '00ffff', '0000ff']}, '3b. MNDWI ejemplo', false);
Map.addLayer(mndwiEj.gt(UMBRAL_MNDWI).updateMask(zona).selfMask(),
  {palette: ['0000ff']}, '3c. Agua ejemplo (MNDWI > umbral, dentro de la zona)');

// ===== 4. SUPERFICIE DE AGUA Y FRACCIÓN VÁLIDA POR FECHA =====================
var zonaHa = ee.Number(zona.gt(0).multiply(ee.Image.pixelArea()).divide(1e4).reduceRegion({
  reducer: ee.Reducer.sum(), geometry: aoi, scale: ESCALA_SERIE, maxPixels: 1e10
}).get('zona'));

function superficieAgua(img) {
  var ha = ee.Image.pixelArea().divide(1e4);
  var agua = img.normalizedDifference(['B3', 'B11']).gt(UMBRAL_MNDWI).multiply(ha).rename('agua');
  var valido = img.select('B3').mask().gt(0).multiply(ha).rename('valido');
  var suma = agua.addBands(valido).updateMask(zona).reduceRegion({
    reducer: ee.Reducer.sum(), geometry: aoi, scale: ESCALA_SERIE,
    maxPixels: 1e10, tileScale: 4
  });
  return ee.Feature(null, {
    'system:time_start': img.get('system:time_start'),
    fecha: img.get('fecha'),
    ha_agua: suma.get('agua'),
    fraccion_valida: ee.Number(suma.get('valido')).divide(zonaHa)
  });
}
// Serie de un rango de fechas (se usa para todo el periodo y, opcionalmente, por año)
function crearSerie(ini, fin) {
  var c = coleccionesRango(ini, fin);
  var dias = fechas(c.s2).filter(ee.Filter.inList('item', fechas(c.cs)));
  return ee.FeatureCollection(ee.ImageCollection.fromImages(
    dias.map(function (d) { return imagenDiaDe(c, d); })).map(superficieAgua));
}
// Si ya se exportó el CSV y se subió como asset, se carga de ahí (rápido)
function conFechaSerie(fc) {
  return fc.map(function (f) {
    return f.set('system:time_start', ee.Date.parse('YYYY-MM-dd', f.get('fecha')).millis());
  });
}
var serieTodas = SERIE_ASSET ? conFechaSerie(ee.FeatureCollection(SERIE_ASSET))
                             : crearSerie(INICIO, FIN);
// Descarta fechas cuyo valor cae por debajo del 85 % de la mediana de las fechas
// vecinas (±20 días): son nubes, niebla o sombras que Cloud Score+ no ha marcado.
var VENTANA_DIAS = 20;
var FACTOR_ATIPICO = 0.85;
var validas = serieTodas.filter(ee.Filter.gt('fraccion_valida', 0.95));
var conVecinas = ee.Join.saveAll('vecinas').apply({
  primary: validas, secondary: validas,
  condition: ee.Filter.maxDifference({
    difference: VENTANA_DIAS * 86400000,
    leftField: 'system:time_start', rightField: 'system:time_start'
  })
});
var serieAgua = ee.FeatureCollection(conVecinas).map(function (f) {
  var med = ee.Number(ee.FeatureCollection(ee.List(f.get('vecinas')))
    .reduceColumns(ee.Reducer.median(), ['ha_agua']).get('median'));
  return f.set('mediana_local', med)
    .set('atipico', ee.Number(f.get('ha_agua')).lt(med.multiply(FACTOR_ATIPICO)));
}).filter(ee.Filter.eq('atipico', 0))
  .select(['system:time_start', 'fecha', 'ha_agua', 'fraccion_valida'])
  .sort('system:time_start');

print('4. Fechas válidas (>95 % de la zona sin nubes y sin atipicos):', serieAgua.size());

// ===== 5. GRÁFICOS: TODAS LAS FECHAS FRENTE A SOLO LAS VÁLIDAS ===============

print(ui.Chart.feature.byFeature({
  features: serieTodas, xProperty: 'system:time_start', yProperties: ['ha_agua']
}).setChartType('ScatterChart').setOptions({
  title: '5a. Superficie de agua, todas las fechas (las nubes "quitan" agua)',
  vAxis: {title: 'ha'}, pointSize: 2, legend: {position: 'none'}, colors: ['999999']
}));
print(ui.Chart.feature.byFeature({
  features: serieAgua, xProperty: 'system:time_start', yProperties: ['ha_agua']
}).setChartType('LineChart').setOptions({
  title: '5b. Pantano de Sau: superficie de agua (Sentinel-2, MNDWI), solo fechas válidas',
  vAxis: {title: 'superficie (ha)'}, hAxis: {title: 'fecha'},
  pointSize: 3, lineWidth: 1, legend: {position: 'none'}, colors: ['0000ff']
}));

// Máximo y mínimo de cada año (para contextualizar la sequía)
var porAnio = ee.FeatureCollection(ee.List.sequence(2019, 2025).map(function (y) {
  var s = serieAgua.filter(ee.Filter.calendarRange(y, y, 'year'));
  return ee.Feature(null, {
    anio: y, ha_max: s.aggregate_max('ha_agua'), ha_min: s.aggregate_min('ha_agua'), n_fechas: s.size()
  });
}));
print('5. Máximo y mínimo por año:', porAnio);
print(ui.Chart.feature.byFeature({features: porAnio, xProperty: 'anio', yProperties: ['ha_max', 'ha_min']})
  .setChartType('ColumnChart')
  .setOptions({title: '5c. Superficie máxima y mínima de agua por año (ha)', vAxis: {title: 'ha'}}));

// ===== 6. MÁXIMO, MÍNIMO, % PERDIDO Y RECUPERACIÓN ===========================
function mapaFecha(fecha, nombre, color) {
  var img = imagenDia(fecha);
  Map.addLayer(img, {bands: ['B8', 'B11', 'B4'], min: 0, max: 0.4}, nombre + ' · imagen', false);
  Map.addLayer(img.normalizedDifference(['B3', 'B11']).gt(UMBRAL_MNDWI)
    .updateMask(zona).selfMask(), {palette: [color]}, nombre);
}
var maximo = ee.Feature(serieAgua.sort('ha_agua', false).first());
var minimo = ee.Feature(serieAgua.sort('ha_agua').first());

// Primera fecha posterior al mínimo con ≥ RECUP_FRAC del máximo
var tras = serieAgua
  .filter(ee.Filter.gt('system:time_start', minimo.get('system:time_start')))
  .filter(ee.Filter.gte('ha_agua', ee.Number(maximo.get('ha_agua')).multiply(RECUP_FRAC)))
  .sort('system:time_start');
var hayRecup = tras.size().gt(0);
var fechaRec = ee.Algorithms.If(hayRecup, ee.Feature(tras.first()).get('fecha'), 'no alcanzada');
var diasRec  = ee.Algorithms.If(hayRecup,
  ee.Date.parse('YYYY-MM-dd', fechaRec).difference(ee.Date.parse('YYYY-MM-dd', minimo.get('fecha')), 'day'), -1);

ee.Dictionary({
  fechaMax: maximo.get('fecha'), haMax: maximo.get('ha_agua'),
  fechaMin: minimo.get('fecha'), haMin: minimo.get('ha_agua'),
  fechaRec: fechaRec, diasRec: diasRec
}).evaluate(function (e, error) {
  if (error) { print('6. Error al calcular las fechas extremas:', error); return; }
  var perdidaHa = e.haMax - e.haMin;
  print('6. Máximo: ' + e.fechaMax + ' · ' + Math.round(e.haMax) + ' ha');
  print('6. Mínimo: ' + e.fechaMin + ' · ' + Math.round(e.haMin) + ' ha');
  print('6. Pérdida: ' + Math.round(perdidaHa) + ' ha (' + (100 * perdidaHa / e.haMax).toFixed(1) + ' % del máximo)');
  print('6. Recuperación (≥ ' + (RECUP_FRAC * 100) + ' % del máximo): ' + e.fechaRec +
        (e.diasRec >= 0 ? ' · ' + e.diasRec + ' días tras el mínimo' : ''));
  mapaFecha(e.fechaMax, '6a. Agua en la fecha de MÁXIMO (' + e.fechaMax + ')', '08306b');
  mapaFecha(e.fechaMin, '6b. Agua en la fecha de MÍNIMO (' + e.fechaMin + ')', 'ff0000');
});

// ===== 7. FRECUENCIA DE AGUA EN EL PERIODO ===================================
// % de observaciones válidas con agua. Escena a escena (más ligero que los mosaicos).
var frecuencia = cG.s2.linkCollection(CS, ['cs_cdf']).map(function (img) {
  return img.normalizedDifference(['B3', 'B11']).gt(UMBRAL_MNDWI)
    .updateMask(img.select('cs_cdf').gte(0.60));
}).mean().multiply(100).updateMask(zona).clip(aoi);
Map.addLayer(frecuencia, {min: 0, max: 100, palette: ['ffffcc', '41b6c4', '081d58']},
  '7. Frecuencia de agua ' + INICIO.slice(0, 4) + '–2025 (%)', false);

// ===== 8. EXPORTAR LA SERIE ==================================================
// Tasks → Run. Después: subir el CSV como asset.
Export.table.toDrive({
  collection: serieAgua, description: 'serie_agua_sau', folder: 'APAIT', fileFormat: 'CSV',
  selectors: ['fecha', 'ha_agua', 'fraccion_valida']
});
if (EXPORTAR_POR_ANIO) {
  [2019, 2020, 2021, 2022, 2023, 2024, 2025].forEach(function (a) {
    Export.table.toDrive({
      collection: crearSerie(a + '-01-01', (a + 1) + '-01-01').filter(ee.Filter.gt('fraccion_valida', 0.95)),
      description: 'serie_agua_sau_' + a, folder: 'APAIT', fileFormat: 'CSV',
      selectors: ['fecha', 'ha_agua', 'fraccion_valida']
    });
  });
}
