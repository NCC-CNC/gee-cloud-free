/*
================================================================================
Dan Wismer, Data Specialist IT, NCC

DESCRIPTION:
Generates the clearest, analysis-ready Sentinel-2 composite for the Boreal 
Wildlands area for a specified month and year. 

METHODOLOGY:
1. Cloud Masking: Uses the Cloud Score+ (cs_cdf) V1 dataset to identify and 
   mask cloudy pixels (threshold > 0.6).
2. Compositing: Creates a pixel-wise quality mosaic based on the cloud score, 
   ensuring the clearest available pixel is selected for every location.
3. Indices: Calculates three spectral indices on the final clean mosaic:
   - Enhanced Vegetation Index (EVI): Highlights vegetation health/density.
   - Burn Area Index (BAI): Highlights potential burned areas.
   - Normalized Burn Ratio (NBR): Highlights vegetation loss and disturbance.

EXPORTS (Optimized for ArcGIS Pro):
1. Optical Stack (Uint16): A single 5-band GeoTIFF (Blue, Green, Red, NIR, SWIR) 
   scaled to standard Sentinel integers (0–10000). This allows instant switching 
   between True Color (RGB) and Color Infrared (False Color) in GIS.
2. Analytic Bands (Float): Separate GeoTIFFs for BAI, EVI, and NBR preserving 
   exact decimal values (-1.0 to 1.0) for scientific analysis.

Links:
https://medium.com/google-earth/all-clear-with-cloud-score-bd6ee2e2235e
https://code.earthengine.google.com/f13d26191db4a639731012df6412f561
https://developers.google.com/earth-engine/datasets/catalog/GOOGLE_CLOUD_SCORE_PLUS_V1_S2_HARMONIZED#:~:text=The%20cs%20band%20scores%20QA,a%20given%20location%20through%20time.
================================================================================
*/

// 1. Define AOI with buffer
var aoi = ee.FeatureCollection(
  "projects/canvas-setup-437317-u8/assets/boreal_wildlands"
);
var aoi_geometry = aoi.geometry().buffer(1000);

// 2. Spectral Indices Functions:
// Enhanced Vegetation Index
var calculateEVI = function (image) {
  var evi = image
    .expression("2.5 * ((NIR - RED) / (NIR + 6 * RED - 7.5 * BLUE + 1))", {
      NIR: image.select("B8"),
      RED: image.select("B4"),
      BLUE: image.select("B2"),
    })
    .rename("evi");
  return image.addBands(evi);
};

// Burn Area Index
var calculateBAI = function (image) {
  var bai = image
    .expression("1 / ((0.1 - RED)**2 + (0.06 - NIR)**2)", {
      RED: image.select("B4"),
      NIR: image.select("B8"),
    })
    .rename("bai");
  return image.addBands(bai);
};

// Normalized Burn Ratio
var calculateNBR = function (image) {
  var nbr = image.normalizedDifference(["B8", "B12"]).rename("nbr");
  return image.addBands(nbr);
};

// 3. Define cloud masking parameters
var csPlus = ee.ImageCollection("GOOGLE/CLOUD_SCORE_PLUS/V1/S2_HARMONIZED");
var QA_BAND = "cs_cdf";
var CLEAR_THRESHOLD = 0.6;

// 4. Function to generate the clearest Sentinel-2 composite
function getBestComposite(year, startMonth, endMonth, region) {
  // define start-end dates
  var startDate = ee.Date.fromYMD(year, startMonth, 1);
  var endDate = ee.Date.fromYMD(year, endMonth, 1).advance(1, "month");

  // filter image collection, create cloud mask, scale optical bands
  var collection = ee
    .ImageCollection("COPERNICUS/S2_SR_HARMONIZED")
    .filterDate(startDate, endDate)
    .filterBounds(region)
    .linkCollection(csPlus, [QA_BAND])
    .map(function (img) {
      // extract QA and create mask (using raw 0-1 values)
      var qa = img.select(QA_BAND);
      var isClear = qa.gte(CLEAR_THRESHOLD);

      // select and scale optical bands (0-10000 -> 0-1)
      var optical = img
        .select(["B2", "B3", "B4", "B8", "B11", "B12"])
        .divide(10000);

      // combine scaled optical + raw QA, apply mask, keep metadata
      return optical
        .addBands(qa)
        .updateMask(isClear)
        .copyProperties(img, img.propertyNames());
    });

  // Create pixel-wise best composite based on QA band
  var mosaic = collection.qualityMosaic(QA_BAND).clip(region);

  // Chain indices on the final result
  var finalComposite = calculateNBR(calculateBAI(calculateEVI(mosaic)));

  return finalComposite;
}

// 5. Generate composites
var bestSept23 = getBestComposite(2023, 9, 9, aoi_geometry);
var bestSept24 = getBestComposite(2024, 9, 9, aoi_geometry);
var bestSept25 = getBestComposite(2025, 9, 9, aoi_geometry);

// 6. Visualization Check
Map.centerObject(aoi_geometry, 11);
Map.addLayer(
  bestSept23,
  { bands: ["B4", "B3", "B2"], min: 0, max: 0.25, gamma: 1.3 },
  "Sept 2023 RGB"
);

// =====================================================================================
// 7. Export bands
// =====================================================================================

// Define export paramaters
var rootFolder = "Boreal_Wildlands";
var targetCRS = "EPSG:26917"; // NAD 1983, UTM Zone 17N
var composites = {
  2023: bestSept23,
  2024: bestSept24,
  2025: bestSept25,
};

// Loop over each composite and ...
Object.keys(composites).forEach(function (year) {
  var image = composites[year];
  var folder = rootFolder + "/bw_" + year;
  var filePrefix = "bw_09" + year;

  // A. export optical stack as multi-band tif
  // multiply by 10000 to convert back to Uint16 (atandard sentinel-2 digital numbers)
  var opticalStack = image
    .select(["B4", "B3", "B2", "B8", "B11", "B12"])
    .multiply(10000)
    .toUint16();

  Export.image.toDrive({
    image: opticalStack,
    description: filePrefix + "_optical",
    folder: folder,
    fileNamePrefix: filePrefix + "_optical",
    region: aoi_geometry,
    scale: 10,
    crs: targetCRS,
    maxPixels: 1e13,
  });

  // B. export analytical bands as separate tif files (keep as float)
  var analyticBands = ["bai", "evi", "nbr"];

  analyticBands.forEach(function (bandName) {
    var singleBand = image.select(bandName);

    Export.image.toDrive({
      image: singleBand,
      description: filePrefix + "_" + bandName,
      folder: folder,
      fileNamePrefix: filePrefix + "_" + bandName,
      region: aoi_geometry,
      scale: 10,
      crs: targetCRS,
      maxPixels: 1e13,
    });
  });
});

// 8. Export AOI as shapefile (project from WGS84 to target CRS)
var aoi_export = ee.FeatureCollection(aoi_geometry).map(function (f) {
  return f.transform(targetCRS, 1);
});

Export.table.toDrive({
  collection: aoi_export,
  description: "boreal_wildlands_1km_buffer",
  folder: "Boreal_Wildlands",
  fileNamePrefix: "boreal_wildlands_1km_buffer",
  fileFormat: "SHP",
});
