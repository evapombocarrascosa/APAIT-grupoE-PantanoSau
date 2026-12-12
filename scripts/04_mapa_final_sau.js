/***************************
 * APAIT · Proyecto GEE · Grupo E · Script 4 (base: S3_4)
 * MAPA FINAL, PANEL DE RESULTADOS Y EXPORTACIÓN · PANTANO DE SAU
 *
 * Mapa: agua en el máximo, agua en el mínimo y agua perdida entre ambos.
 * Cifras: superficie en el máximo y en el mínimo, y % perdido (la recuperación se calcula en el script 1).
 * Exportación en ETRS89 / UTM 31N (EPSG:25831).
 **************************/

// ===== 0. PARÁMETROS (los mismos que en los scripts 1 y 2) ===================
var aoi = ee.Geometry.Rectangle([2.30, 41.95, 2.419, 42.02]);
var FECHA_MAX = '2020-07-11';
var FECHA_MIN = '2024-02-11';
var SERIE_ASSET = 'projects/apait-509809/assets/serie_agua_sau';
var UMBRAL_MNDWI = 0;            // umbral final (ver script 2)
var ESCALA = 20;                 // m, mapas y exportaciones
var ESCALA_SERIE = 30;           // m, mismas cifras que la serie del script 1
var CRS = 'EPSG:25831';          // ETRS89 / UTM 31N (Sau)

// ===== 1. IMÁGENES Y MÁSCARAS DE AGUA ========================================
var extMax = ee.Image('JRC/GSW1_4/GlobalSurfaceWater').select('max_extent').clip(aoi);
var zona = extMax.selfMask().rename('zona');
var S2 = ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED');
var CS = ee.ImageCollection('GOOGLE/CLOUD_SCORE_PLUS/V1/S2_HARMONIZED');
var BANDAS = ['B2', 'B3', 'B4', 'B8', 'B11', 'B12'];

function imagenDia(fecha) {
  var f = ee.Date.parse('YYYY-MM-dd', fecha);
  var s2 = S2.filterBounds(aoi).filterDate(f, f.advance(1, 'day')).mosaic();
  var cs = CS.filterBounds(aoi).filterDate(f, f.advance(1, 'day')).mosaic();
  return s2.select(BANDAS).divide(10000)
    .updateMask(cs.select('cs_cdf').gte(0.60)).clip(aoi);
}
// 1 = agua dentro de la zona JRC; las nubes quedan enmascaradas
function agua(img) {
  return img.normalizedDifference(['B3', 'B11']).gt(UMBRAL_MNDWI)
    .multiply(zona.unmask(0)).rename('agua');
}
var imgMax = imagenDia(FECHA_MAX);
var imgMin = imagenDia(FECHA_MIN);
var aMax = agua(imgMax);
var aMin = agua(imgMin);
// Agua perdida: había agua en el máximo y no en el mínimo
var perdida = aMax.eq(1).and(aMin.eq(0)).selfMask().rename('perdida');

// ===== 2. MAPA LIMPIO PARA PRESENTAR =========================================
Map.setOptions('SATELLITE');
Map.centerObject(aoi, 12);
Map.addLayer(imgMin, {bands: ['B12', 'B8', 'B4'], min: 0, max: 0.4}, '2a. Composite del mínimo (SWIR)', false);
Map.addLayer(aMax.selfMask(), {palette: ['1f78b4']}, '2b. Agua en el máximo (' + FECHA_MAX + ')');
Map.addLayer(aMin.selfMask(), {palette: ['08306b']}, '2c. Agua en el mínimo (' + FECHA_MIN + ')');
Map.addLayer(perdida, {palette: ['ff7f00']}, '2d. Agua perdida entre ambas fechas');
Map.addLayer(ee.Image().paint(aoi, 0, 2), {palette: ['ffff00']}, '2e. AOI', false);

// ===== 3. LEYENDA ============================================================
var leyenda = ui.Panel({style: {position: 'bottom-left', padding: '8px 12px'}});
leyenda.add(ui.Label('Pantano de Sau · Sentinel-2 (MNDWI)', {fontWeight: 'bold', margin: '0 0 6px 0'}));
[['1f78b4', 'Agua en el máximo ' + FECHA_MAX], ['08306b', 'Agua en el mínimo ' + FECHA_MIN],
 ['ff7f00', 'Agua perdida entre ambas']].forEach(function (c) {
  leyenda.add(ui.Panel([
    ui.Label('', {backgroundColor: '#' + c[0], padding: '8px', margin: '0 6px 4px 0'}),
    ui.Label(c[1], {margin: '0 0 4px 0'})
  ], ui.Panel.Layout.flow('horizontal')));
});
Map.add(leyenda);

// ===== 4. PANEL LATERAL: TÍTULO, DATOS Y CIFRAS ==============================
var HA = ee.Image.pixelArea().divide(1e4);
function ha(imgBin) {
  return imgBin.multiply(HA).rename('ha').updateMask(zona).reduceRegion({
    reducer: ee.Reducer.sum(), geometry: aoi, scale: ESCALA_SERIE, maxPixels: 1e10, tileScale: 4
  }).get('ha');
}
var panel = ui.Panel({style: {width: '340px', padding: '10px'}});
panel.add(ui.Label('Sequía en el pantano de Sau (río Ter)', {fontSize: '18px', fontWeight: 'bold'}));
panel.add(ui.Label('Sentinel-2 L2A · Cloud Score+ ≥ 0,60 · MNDWI > ' + UMBRAL_MNDWI +
  ' · máximo ' + FECHA_MAX + ' · mínimo ' + FECHA_MIN));
panel.add(ui.Label('Zona de análisis: extensión máxima histórica de JRC Global Surface Water.',
  {fontSize: '12px', color: '555555'}));
var etiqueta = ui.Label('Calculando superficies...', {fontSize: '14px', color: '08306b', whiteSpace: 'pre'});
panel.add(etiqueta);

ee.Dictionary({haMax: ha(aMax), haMin: ha(aMin), haPerdida: ha(perdida.unmask(0))})
  .evaluate(function (e, error) {
    if (error) { etiqueta.setValue('Error: ' + error); return; }
    var pct = 100 * (e.haMax - e.haMin) / e.haMax;
    etiqueta.setValue(
      'Máximo: ' + Math.round(e.haMax).toLocaleString('es-ES') + ' ha\n' +
      'Mínimo: ' + Math.round(e.haMin).toLocaleString('es-ES') + ' ha\n' +
      'Pérdida: ' + Math.round(e.haMax - e.haMin).toLocaleString('es-ES') + ' ha (' + pct.toFixed(1) + ' %)\n' +
      'Agua perdida cartografiada: ' + Math.round(e.haPerdida).toLocaleString('es-ES') + ' ha');
  });

if (SERIE_ASSET) {
  var VENTANA_DIAS = 20, FACTOR_ATIPICO = 0.85;
    var cruda = ee.FeatureCollection(SERIE_ASSET).map(function (f) {
    return f.set('system:time_start', ee.Date.parse('YYYY-MM-dd', f.get('fecha')).millis());
  }).filter(ee.Filter.gt('fraccion_valida', 0.95));
  var unida = ee.Join.saveAll('vecinas').apply({
    primary: cruda, secondary: cruda,
    condition: ee.Filter.maxDifference({
      difference: VENTANA_DIAS * 86400000,
      leftField: 'system:time_start', rightField: 'system:time_start'})
  });
  var serie = ee.FeatureCollection(unida.map(function (f) {
    var med = ee.List(f.get('vecinas')).map(function (g) {
      return ee.Feature(g).get('ha_agua');
    }).reduce(ee.Reducer.median());
    var ok = ee.Number(f.get('ha_agua')).gte(ee.Number(med).multiply(FACTOR_ATIPICO));
    return f.set('ok', ok);
  })).filter(ee.Filter.eq('ok', 1))
    .select(['system:time_start', 'fecha', 'ha_agua']).sort('system:time_start');
  panel.add(ui.Chart.feature.byFeature({features: serie, xProperty: 'system:time_start',
      yProperties: ['ha_agua']}).setChartType('LineChart')
    .setOptions({title: 'Superficie de agua (ha)', legend: {position: 'none'},
      colors: ['1f78b4'], vAxis: {title: 'ha'}, lineWidth: 1, pointSize: 2}));
}
panel.add(ui.Label('APAIT · Grado en Ingeniería Informática · Grupo E', {fontSize: '11px', color: '888888'}));
ui.root.insert(0, panel);

// ===== 5. EXPORTACIONES (pestaña Tasks → Run) ================================
// Estado: 0 sin agua · 1 solo en el máximo (perdida) · 2 solo en el mínimo · 3 en ambas
var estado = aMax.unmask(0).add(aMin.unmask(0).multiply(2)).toByte().rename('estado').clip(aoi);
Export.image.toDrive({
  image: estado, description: 'estado_agua_sau', folder: 'APAIT',
  region: aoi, scale: ESCALA, crs: CRS, maxPixels: 1e10
});
Export.image.toDrive({
  image: imgMin.visualize({bands: ['B12', 'B8', 'B4'], min: 0, max: 0.4}),
  description: 'composite_minimo_rgb', folder: 'APAIT',
  region: aoi, scale: ESCALA, crs: CRS, maxPixels: 1e10
});
// Perímetros vectoriales del agua en cada fecha
function vectorizar(imgBin, nombre) {
  return imgBin.selfMask().toInt().reduceToVectors({
    geometry: aoi, scale: ESCALA, geometryType: 'polygon', eightConnected: true,
    labelProperty: 'agua', maxPixels: 1e10, tileScale: 4
  }).map(function (f) { return f.set('fecha', nombre); });
}
Export.table.toDrive({
  collection: vectorizar(aMax, FECHA_MAX).merge(vectorizar(aMin, FECHA_MIN)),
  description: 'perimetros_agua_sau', folder: 'APAIT', fileFormat: 'SHP'
});
print('5. Exportaciones preparadas (pestaña Tasks).');
