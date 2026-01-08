## Description
These Google Earth Engine script generates analysis-ready, cloud-free Sentinel-2 composites for a specified area and date range. It uses Cloud Score+ to mask cloudy pixels (threshold > 0.6) and applies a pixel-wise quality mosaic to select the clearest available pixel for every cell.

By prioritizing the highest cloud score rather than averaging pixel values, the clearest observation for each location is selected. This approach preserves the true data values, ensuring data integrity for carbon forest monitoring. 

## Indices
The following remote-sensing indices are generated:

1. Enhanced Vegetation Index (EVI): highlights vegetation health.  
2. Burn Area Index (BAI): identifies potential burned areas.  
3. Normalized Burn Ratio (NBR): detects vegetation loss, wildfire burn severity, or canopy disturbance.

## Download
Data is exported to Google Drive in formats optimized for ArcGIS Pro:
1. Optical Stack (Uint16): A single 6-band GeoTIFF (Blue, Green, Red, NIR, SWIR1, SWIR2) scaled to standard Sentinel integers (0–10000). This enables instant True Color, Color Infrared, and SWIR visualization in GIS.
2. Analytic Bands (Float): Separate GeoTIFFs for BAI, EVI, and NBR, preserving exact decimal precision for scientific analysis.
