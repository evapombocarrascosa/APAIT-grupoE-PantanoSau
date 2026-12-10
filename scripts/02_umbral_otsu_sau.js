/***************************
 * APAIT · Proyecto GEE · Grupo E · Script 2 (base: S2_3)
 * UMBRAL DEL MNDWI: UMBRAL FIJO (0) FRENTE A OTSU, CON HISTOGRAMA
 *
 * Se comparan dos métodos de umbral en tres fechas (mínimo, intermedia y máximo):
 *   - Método A: MNDWI > 0 (Xu, 2006).
 *   - Método B: umbral de Otsu sobre el histograma del MNDWI en un anillo de 300 m
 *               alrededor de la extensión máxima histórica (agua + orilla).
  * En el histograma, la fecha de mínimo es bimodal (agua / fango y vegetación);
 * en la de máximo casi todo es agua y Otsu no es fiable.
 **************************/

// ===== 0. PARÁMETROS ========================================================
var aoi = ee.Geometry.Rectangle([2.30, 41.95, 2.419, 42.02]);   // igual que el script 1
var INICIO = '2019-01-01';
var FIN    = '2026-01-01';
var ESCALA = 20;
var ESCALA_HIST = 30;          // escala para histogramas y áreas de este script

// Fechas del máximo y el mínimo obtenidas en el script 1 (bloque 6); FECHA_INT es una fecha intermedia.
// Si el día exacto no tiene imagen, se usa el día válido más cercano y se imprime cuál.
var FECHA_MIN = '2024-02-11';
var FECHA_MAX = '2020-07-11';
var FECHA_INT = '2022-09-01';

Map.centerObject(aoi, 12);
Map.addLayer(ee.Image().paint(aoi, 0, 2), {palette: ['yellow']}, '0. AOI');

// ===== 1. ZONA Y ANILLO =====================================================
var extMax = ee.Image('JRC/GSW1_4/GlobalSurfaceWater').select('max_extent').clip(aoi);
var zona = extMax.selfMask().rename('zona');
// Anillo de 300 m alrededor de la zona: incluye orilla, fango y vegetación
var anillo = zona.unmask(0).focalMax({radius: 300, kernelType: 'circle', units: 'meters'})
  .selfMask().clip(aoi);
Map.addLayer(anillo, {palette: ['ffa500'], opacity: 0.3}, '1a. Anillo de 300 m (para el histograma)', false);
Map.addLayer(zona, {palette: ['0000ff'], opacity: 0.4}, '1b. Zona de análisis (JRC)', false);

// ===== 2. SENTINEL-2 ENMASCARADO (igual que el script 1) =====================
var S2 = ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED');
var CS = ee.ImageCollection('GOOGLE/CLOUD_SCORE_PLUS/V1/S2_HARMONIZED');
var BANDAS = ['B2', 'B3', 'B4', 'B8', 'B11', 'B12'];
var s2col = S2.filterBounds(aoi).filterDate(INICIO, FIN)
  .filter(ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', 70));
var cscol = CS.filterBounds(aoi).filterDate(INICIO, FIN);
function fechas(coleccion) {
  return coleccion.aggregate_array('system:time_start')
    .map(function (t) { return ee.Date(t).format('YYYY-MM-dd'); }).distinct();
}
var diasValidos = fechas(s2col).filter(ee.Filter.inList('item', fechas(cscol)));

function imagenDia(fecha) {
  var f = ee.Date.parse('YYYY-MM-dd', fecha);
  var s2 = s2col.filterDate(f, f.advance(1, 'day')).mosaic();
  var cs = cscol.filterDate(f, f.advance(1, 'day')).mosaic();
  return s2.select(BANDAS).divide(10000)
    .updateMask(cs.select('cs_cdf').gte(0.60)).clip(aoi)
    .set('fecha', fecha);
}
// Día con imagen más cercano a la fecha pedida
function diaMasCercano(fecha) {
  var objetivo = ee.Date(fecha).millis();
  return ee.FeatureCollection(diasValidos.map(function (d) {
    return ee.Feature(null, {
      dia: d, dif: ee.Date.parse('YYYY-MM-dd', d).millis().subtract(objetivo).abs()
    });
  })).sort('dif').first().get('dia');
}

// ===== 3. OTSU (Función de Otsu adaptada del script de clase S2_3) ======================================
function otsu(histograma) {
  histograma = ee.Dictionary(histograma);
  var cuentas = ee.Array(histograma.get('histogram'));
  var medias  = ee.Array(histograma.get('bucketMeans'));
  var n       = medias.length().get([0]);
  var total   = cuentas.reduce(ee.Reducer.sum(), [0]).get([0]);
  var suma    = medias.multiply(cuentas).reduce(ee.Reducer.sum(), [0]).get([0]);
  var media   = suma.divide(total);
  var varEntre = ee.List.sequence(1, n.subtract(1)).map(function (i) {
    var cA = cuentas.slice(0, 0, i);
    var nA = cA.reduce(ee.Reducer.sum(), [0]).get([0]);
    var mA = medias.slice(0, 0, i).multiply(cA)
      .reduce(ee.Reducer.sum(), [0]).get([0]).divide(nA);
    var nB = total.subtract(nA);
    var mB = suma.subtract(nA.multiply(mA)).divide(nB);
    return nA.multiply(mA.subtract(media).pow(2))
      .add(nB.multiply(mB.subtract(media).pow(2)));
  });
  return medias.slice(0, 0, n.subtract(1)).sort(varEntre).get([-1]);
}

// ===== 4. ANÁLISIS POR FECHA =================================================
var HA = ee.Image.pixelArea().divide(1e4);
function haAgua(mndwi, umbral) {
  return mndwi.gt(umbral).updateMask(zona).multiply(HA).rename('ha').reduceRegion({
    reducer: ee.Reducer.sum(), geometry: aoi, scale: ESCALA_HIST, maxPixels: 1e10, tileScale: 4
  }).get('ha');
}

[['MÍNIMO', FECHA_MIN], ['INTERMEDIA', FECHA_INT], ['MÁXIMO', FECHA_MAX]].forEach(function (caso) {
  var etiqueta = caso[0];
  var fecha = diaMasCercano(caso[1]);
  var img = imagenDia(fecha);
  var mndwi = img.normalizedDifference(['B3', 'B11']).rename('MNDWI');
  var enAnillo = mndwi.updateMask(anillo);

  var hist = enAnillo.reduceRegion({
    reducer: ee.Reducer.histogram(255, 0.01), geometry: aoi, scale: ESCALA_HIST,
    maxPixels: 1e10, bestEffort: true, tileScale: 4
  }).get('MNDWI');
  var u = ee.Number(otsu(hist));

  print('4. ' + etiqueta + ' · día usado:', fecha);
  print('4. ' + etiqueta + ' · umbral de Otsu:', u);
  print('4. ' + etiqueta + ' · agua con MNDWI > 0 (ha):', haAgua(mndwi, 0));
  print('4. ' + etiqueta + ' · agua con MNDWI > Otsu (ha):', haAgua(mndwi, u));
  print(ui.Chart.image.histogram(enAnillo, aoi, ESCALA_HIST, 100).setOptions({
    title: '4. Histograma del MNDWI en el anillo · ' + etiqueta,
    hAxis: {title: 'MNDWI'}, vAxis: {title: 'nº de píxeles'}, legend: {position: 'none'}
  }));

  // Mapas comparativos (solo en el mínimo, donde la diferencia importa)
  if (etiqueta === 'MÍNIMO') {
    Map.addLayer(img, {bands: ['B8', 'B11', 'B4'], min: 0, max: 0.4}, '4a. Imagen del mínimo', false);
    Map.addLayer(mndwi.gt(0).updateMask(zona).selfMask(), {palette: ['0000ff']}, '4b. Agua MNDWI > 0');
    Map.addLayer(mndwi.gt(u).updateMask(zona).selfMask(), {palette: ['ff0000']}, '4c. Agua MNDWI > Otsu', false);
    // 1 = solo umbral 0 · 2 = solo Otsu · 3 = ambos
    Map.addLayer(mndwi.gt(0).updateMask(zona).unmask(0).add(mndwi.gt(u).updateMask(zona).unmask(0).multiply(2))
      .selfMask(), {min: 1, max: 3, palette: ['0000ff', 'ff0000', '800080']},
      '4d. Acuerdo (azul: solo 0 · rojo: solo Otsu · morado: ambos)', false);
  }
});

// ===== 5. DECISIÓN ===========================================================
// Se mantiene MNDWI > 0 como umbral final (UMBRAL_MNDWI = 0 en los scripts 1, 3 y 4).
// Otsu en el mínimo da 0,095 y la validación (script 3) da el mismo resultado con ambos.
