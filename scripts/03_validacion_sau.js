/***************************
 * APAIT · Proyecto GEE · Grupo E · Script 3 (base: S3_3)
 * VALIDACIÓN: PUNTOS FOTOINTERPRETADOS Y DATOS OFICIALES DE LA ACA
 *
 * A) Matriz de confusión agua / no agua en la fecha del mínimo, con puntos
 *    dibujados a mano (30–50 por clase), fotointerpretados sobre la imagen de FECHA_VAL y revisados tras un primer análisis de errores (ver README).
 *    Se comparan los dos umbrales (0 y Otsu).
 * B) Relación superficie–volumen: ¿es lineal? Con los volúmenes embalsados de la
 *    Agència Catalana de l'Aigua (ACA).
 * C) Random Forest comparado con el umbral.
 *
 * PUNTOS: la validación usa dos capas FeatureCollection, "puntosAgua" (30) y "puntosNoAgua" (50),
 * fotointerpretadas sobre la imagen de FECHA_VAL (se importan desde datos/puntos_validacion_sau.csv; ver README).
 * Sin ellas el script se detiene en el bloque 2: no se genera pseudo-referencia, porque inflaría la exactitud.
 **************************/

// ===== 0. PARÁMETROS ========================================================
var aoi = ee.Geometry.Rectangle([2.30, 41.95, 2.419, 42.02]);
var INICIO = '2019-01-01';
var FIN    = '2026-01-01';
var ESCALA = 20;

var FECHA_VAL = '2024-02-11';
var UMBRAL_0 = 0;
var UMBRAL_OTSU = 0.095; // umbral de Otsu en el minimo (script 2)
var UMBRAL_FINAL = 0;

// Datos para el bloque 5 (relación superficie–volumen). 
//  · SERIE_ASSET: el CSV exportado por el script 1 (columnas fecha, ha_agua, fraccion_valida)
//  · ACA_ASSET:   el CSV de la ACA para Sau con columnas renombradas a
//                 fecha (YYYY-MM-DD), vol_hm3 (número) y pct (número)
var SERIE_ASSET = 'projects/apait-509809/assets/serie_agua_sau';
var ACA_ASSET = 'projects/apait-509809/assets/aca_sau';

Map.centerObject(aoi, 12);
Map.addLayer(ee.Image().paint(aoi, 0, 2), {palette: ['yellow']}, '0. AOI');

// ===== 1. IMAGEN, MNDWI Y PREDICCIONES =======================================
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
var img = imagenDia(FECHA_VAL);
var mndwi = img.normalizedDifference(['B3', 'B11']).rename('MNDWI');

// Predicción 0/1 (agua = 1). Fuera de la zona JRC se predice "no agua"; las nubes
// quedan enmascaradas y esos puntos no entran en la matriz.
function prediccion(umbral) {
  return mndwi.gt(umbral).multiply(zona.unmask(0)).rename('pred');
}
var predA = prediccion(UMBRAL_0);
var predB = prediccion(UMBRAL_OTSU);
var pred  = prediccion(UMBRAL_FINAL);

Map.addLayer(img, {bands: ['B4', 'B3', 'B2'], min: 0, max: 0.3}, '1a. Color verdadero ' + FECHA_VAL);
Map.addLayer(img, {bands: ['B8', 'B11', 'B4'], min: 0, max: 0.4}, '1b. (B8, B11, B4)', false);
Map.addLayer(pred.selfMask(), {palette: ['0000ff']}, '1c. Agua (umbral final)', false);

// ===== 2. PUNTOS DE VALIDACIÓN ==============================================
// Puntos propuestos por muestreo estratificado: solo sirven de guía para
// fotointerpretar uno a uno con el Inspector (NO son la referencia).
var candidatos = pred.stratifiedSample({
  numPoints: 40, classBand: 'pred', region: aoi, scale: ESCALA,
  seed: 42, geometries: true, tileScale: 4
});
Map.addLayer(candidatos, {color: 'ffff00'}, '2d. Puntos propuestos para fotointerpretar', false);

var validacion;
if (typeof puntosAgua !== 'undefined' && typeof puntosNoAgua !== 'undefined') {
  validacion = ee.FeatureCollection(puntosAgua).map(function (f) { return f.set('clase', 1); })
    .merge(ee.FeatureCollection(puntosNoAgua).map(function (f) { return f.set('clase', 0); }));
  print('2. Validación con puntos DIBUJADOS (fotointerpretados).');
  print('2. Nº de puntos por clase:', validacion.aggregate_histogram('clase'));
  Map.addLayer(validacion.filter(ee.Filter.eq('clase', 1)), {color: '0000ff'}, '2b. Referencia: agua');
  Map.addLayer(validacion.filter(ee.Filter.eq('clase', 0)), {color: '00ff00'}, '2c. Referencia: no agua');
} else {
  print('2. No hay puntos de validación: importar las capas "puntosAgua" y "puntosNoAgua" (ver README).');
}

// ===== 3. MATRIZ DE CONFUSIÓN Y MÉTRICAS (solo si hay puntos) ================
function evaluar(predImg, etiqueta) {
  var muestras = predImg.sampleRegions({
    collection: validacion, properties: ['clase'], scale: ESCALA, geometries: true, tileScale: 4
  });
  var matriz = muestras.errorMatrix('clase', 'pred');
  print('3. [' + etiqueta + '] Matriz (filas = referencia, columnas = mapa; 0 = no agua, 1 = agua):', matriz);
  print('3. [' + etiqueta + '] Exactitud global:', matriz.accuracy());
  print('3. [' + etiqueta + '] Kappa:', matriz.kappa());
  print('3. [' + etiqueta + '] Exactitud del productor (1 − omisión):', matriz.producersAccuracy());
  print('3. [' + etiqueta + '] Exactitud del usuario (1 − comisión):', matriz.consumersAccuracy());
  return muestras;
}
if (validacion) {
  evaluar(predA, 'A: MNDWI > 0');
  evaluar(predB, 'B: Otsu');
  // Aciertos y errores del umbral final, para el análisis de errores
  var muestrasF = pred.sampleRegions({
    collection: validacion, properties: ['clase'], scale: ESCALA, geometries: true, tileScale: 4
  });
  var iguales = ee.Filter.equals({leftField: 'clase', rightField: 'pred'});
  Map.addLayer(muestrasF.filter(iguales), {color: 'ffffff'}, '3a. Aciertos (umbral final)');
  Map.addLayer(muestrasF.filter(iguales.not()), {color: '000000'}, '3b. Errores (umbral final)');
  // Diagnóstico de los errores: valor de MNDWI y pertenencia a la zona JRC
  var errores = muestrasF.filter(iguales.not());
  var detalle = mndwi.addBands(zona.unmask(0)).sampleRegions({
    collection: errores, properties: ['clase', 'pred'],
    scale: ESCALA, geometries: true, tileScale: 4
  });
  print('3. Errores: clase de referencia, predicción, MNDWI y zona JRC:',
        detalle.select(['clase', 'pred', 'MNDWI', 'zona']));
}

// ===== 4. COMPARACIÓN CON JRC MONTHLY HISTORY (solo hasta dic. 2021) =========
// Comparación solo cualitativa, con un mes de ejemplo (marzo de 2021): el JRC está a 30 m
// y con lagunas por nubes, así que no se calcula exactitud con él.
var mensual = ee.ImageCollection('JRC/GSW1_4/MonthlyHistory')
  .filterDate('2019-01-01', '2022-01-01');
print('4. Meses JRC disponibles en 2019–2021:', mensual.size());

var mesVal = ee.Image(mensual.filterDate('2021-03-01', '2021-04-01').first()).eq(2).selfMask();
Map.addLayer(mesVal.clip(aoi), {palette: ['ff00ff']}, '4. JRC mensual (marzo 2021, cualitativo)', false);

// ===== 5. RELACIÓN SUPERFICIE–VOLUMEN CON DATOS DE LA ACA ====================
function conFecha(fc) {
  return fc.map(function (f) {
    return f.set('system:time_start', ee.Date.parse('YYYY-MM-dd', f.get('fecha')).millis());
  });
}
if (SERIE_ASSET && ACA_ASSET) {
var VENTANA_DIAS = 20;
var FACTOR_ATIPICO = 0.85;
var validas = conFecha(ee.FeatureCollection(SERIE_ASSET))
  .filter(ee.Filter.gt('fraccion_valida', 0.95));
var conVecinas = ee.Join.saveAll('vecinas').apply({
  primary: validas, secondary: validas,
  condition: ee.Filter.maxDifference({
    difference: VENTANA_DIAS * 86400000,
    leftField: 'system:time_start', rightField: 'system:time_start'
  })
});
var serie = ee.FeatureCollection(conVecinas).map(function (f) {
  var med = ee.Number(ee.FeatureCollection(ee.List(f.get('vecinas')))
    .reduceColumns(ee.Reducer.median(), ['ha_agua']).get('median'));
  return f.set('atipico', ee.Number(f.get('ha_agua')).lt(med.multiply(FACTOR_ATIPICO)));
}).filter(ee.Filter.eq('atipico', 0))
  .select(['system:time_start', 'fecha', 'ha_agua', 'fraccion_valida'])
  .sort('system:time_start');
  var aca = conFecha(ee.FeatureCollection(ACA_ASSET));
  // Cada fecha de la serie con el dato ACA del mismo día (tolerancia: 1 día)
  var unidos = ee.Join.saveFirst('aca').apply({
    primary: serie, secondary: aca,
    condition: ee.Filter.maxDifference({
      difference: 86400000, leftField: 'system:time_start', rightField: 'system:time_start'
    })
  });
  var datos = ee.FeatureCollection(unidos).map(function (f) {
    var a = ee.Feature(f.get('aca'));
    return ee.Feature(null, {
      'system:time_start': f.get('system:time_start'), fecha: f.get('fecha'),
      ha_agua: f.get('ha_agua'), vol_hm3: a.get('vol_hm3'), pct: a.get('pct')
    });
  });
  print('5. Fechas con superficie y volumen:', datos.size());

  var cor = datos.reduceColumns(ee.Reducer.pearsonsCorrelation(), ['ha_agua', 'vol_hm3']);
  print('5. Correlación de Pearson superficie–volumen:', cor);
  var ajuste = datos.reduceColumns(ee.Reducer.linearFit(), ['ha_agua', 'vol_hm3']);
  print('5. Ajuste lineal (volumen = offset + scale · superficie):', ajuste);

  // Dispersión con dos ajustes y su R²: si el cuadrático mejora claramente al lineal,
  // la relación no es lineal (los fondos de un vaso suelen ser más estrechos).
  print(ui.Chart.feature.byFeature({features: datos, xProperty: 'ha_agua', yProperties: ['vol_hm3']})
    .setChartType('ScatterChart').setOptions({
      title: '5a. Volumen embalsado (ACA) frente a superficie de agua (Sentinel-2) · ajuste lineal',
      hAxis: {title: 'superficie (ha)'}, vAxis: {title: 'volumen (hm³)'}, pointSize: 3,
      legend: {position: 'none'},
      trendlines: {0: {type: 'linear', showR2: true, visibleInLegend: true}}
    }));
  print(ui.Chart.feature.byFeature({features: datos, xProperty: 'ha_agua', yProperties: ['vol_hm3']})
    .setChartType('ScatterChart').setOptions({
      title: '5b. Mismo gráfico con ajuste polinómico de grado 2',
      hAxis: {title: 'superficie (ha)'}, vAxis: {title: 'volumen (hm³)'}, pointSize: 3,
      legend: {position: 'none'},
      trendlines: {0: {type: 'polynomial', degree: 2, showR2: true, visibleInLegend: true}}
    }));
  // Evolución conjunta (dos ejes)
  print(ui.Chart.feature.byFeature({features: datos, xProperty: 'system:time_start',
      yProperties: ['ha_agua', 'vol_hm3']})
    .setChartType('LineChart').setOptions({
      title: '5c. Superficie (ha) y volumen (hm³) a lo largo del tiempo',
      series: {0: {targetAxisIndex: 0, color: '0000ff'}, 1: {targetAxisIndex: 1, color: 'ff6600'}},
      vAxes: {0: {title: 'superficie (ha)'}, 1: {title: 'volumen (hm³)'}}, pointSize: 2, lineWidth: 1
    }));
} else {
  print('5. Falta SERIE_ASSET o ACA_ASSET: se necesitan ambos assets (ver README).');
}

// ===== 6. RANDOM FOREST COMO COMPROBACIÓN DE SENSIBILIDAD FRENTE AL UMBRAL ===
if (validacion) {
  var predictores = img.addBands(mndwi)
    .addBands(img.normalizedDifference(['B8', 'B4']).rename('NDVI'));
  var datosRF = predictores.sampleRegions({
    collection: validacion, properties: ['clase'], scale: ESCALA, tileScale: 4
  }).randomColumn('azar', 7);
  var entrenamiento = datosRF.filter(ee.Filter.lt('azar', 0.7));
  var prueba        = datosRF.filter(ee.Filter.gte('azar', 0.7));
  print('6. Puntos de entrenamiento / prueba:', entrenamiento.size(), prueba.size());

  var rf = ee.Classifier.smileRandomForest(100).train({
    features: entrenamiento, classProperty: 'clase', inputProperties: predictores.bandNames()
  });
  var anillo = zona.unmask(0).focalMax({radius: 300, kernelType: 'circle', units: 'meters'}).selfMask();
  var clasificado = predictores.classify(rf).updateMask(anillo).rename('rf');
  Map.addLayer(clasificado.selfMask(), {palette: ['ff00ff']}, '6a. Agua según Random Forest', false);
  // 1 = solo umbral · 2 = solo RF · 3 = ambos
  Map.addLayer(pred.unmask(0).add(clasificado.unmask(0).multiply(2)).selfMask(),
    {min: 1, max: 3, palette: ['ffa500', 'ff00ff', '800000']},
    '6b. Umbral frente a RF (naranja: solo umbral · rosa: solo RF · granate: ambos)', false);

  var matrizRF = prueba.classify(rf).errorMatrix('clase', 'classification');
  print('6. Matriz RF (puntos de prueba):', matrizRF);
  print('6. Exactitud RF (prueba):', matrizRF.accuracy());
  print('6. Importancia de las variables:', ee.Dictionary(rf.explain()).get('importance'));
  var HA = ee.Image.pixelArea().divide(1e4);
  print('6. Superficie RF (ha):', clasificado.multiply(HA).reduceRegion({
    reducer: ee.Reducer.sum(), geometry: aoi, scale: ESCALA, maxPixels: 1e10, tileScale: 4}).get('rf'));
  print('6. Superficie umbral (ha):', pred.multiply(HA).reduceRegion({
    reducer: ee.Reducer.sum(), geometry: aoi, scale: ESCALA, maxPixels: 1e10, tileScale: 4}).get('pred'));
  Map.addLayer(mndwi, {min: -0.6, max: 0.6, palette: ['ffffff', '00ffff', '0000ff']}, 'MNDWI', false);
  Map.addLayer(zona, {palette: ['ff00ff'], opacity: 0.5}, 'Zona JRC', false);
  Export.table.toDrive({
  collection: validacion, description: 'puntos_validacion_sau', folder: 'APAIT',
  fileFormat: 'CSV', selectors: ['clase', '.geo']
  });
}
