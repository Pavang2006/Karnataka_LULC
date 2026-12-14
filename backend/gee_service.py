"""
Google Earth Engine service module porting the datasets, classification schemes,
and zonal analysis from Karnataka_LULC_Analysis_2026_2030.ipynb.

Credentials are read strictly from server-side environment variables:
  - GEE_PROJECT_ID
  - GEE_SERVICE_ACCOUNT (optional service account email)
  - GEE_PRIVATE_KEY_FILE (optional path to service account JSON key)
"""

from __future__ import annotations

import os
from functools import lru_cache
from typing import Any, Dict, Optional

try:
    import ee  # type: ignore
except ImportError:
    ee = None


# Exact ESA WorldCover v200 codes & colors from Part 2 of the notebook
WC_NAMES = [
    "Tree cover",
    "Shrubland",
    "Grassland",
    "Cropland",
    "Built-up",
    "Bare / sparse",
    "Water",
    "Wetland",
    "Mangroves",
]
WC_COLORS = [
    "006400",
    "ffbb22",
    "ffff4c",
    "f096ff",
    "fa0000",
    "b4b4b4",
    "0064c8",
    "0096a0",
    "00cf75",
]
WC_CODES = [10, 20, 30, 40, 50, 60, 80, 90, 95]

# Exact Google Dynamic World V1 classes & colors from Part 6 of the notebook
DW_NAMES = [
    "Water",
    "Trees",
    "Grass",
    "Flooded vegetation",
    "Crops",
    "Shrub and scrub",
    "Built-up",
    "Bare",
    "Snow and ice",
]
DW_COLORS = [
    "419bdf",
    "397d49",
    "88b053",
    "7a87c6",
    "e49635",
    "dfc35a",
    "c4281b",
    "a59b8f",
    "b39fe1",
]


class GeeService:
    def __init__(self) -> None:
        self.project_id = os.getenv("GEE_PROJECT_ID", "academic-atlas-510809-h4")
        self.service_account = os.getenv("GEE_SERVICE_ACCOUNT", "").strip()
        self.private_key_file = os.getenv("GEE_PRIVATE_KEY_FILE", "").strip()
        self.initialized = False
        self.init_error: Optional[str] = None
        self._try_initialize()

    def _try_initialize(self) -> None:
        if ee is None:
            self.init_error = "earthengine-api Python package is not installed."
            return
        try:
            if self.service_account and self.private_key_file:
                credentials = ee.ServiceAccountCredentials(
                    self.service_account, self.private_key_file
                )
                ee.Initialize(credentials=credentials, project=self.project_id)
            else:
                ee.Initialize(project=self.project_id)
            self.initialized = True
        except Exception as exc:  # pragma: no cover
            self.initialized = False
            self.init_error = f"Earth Engine initialization pending credentials: {exc}"

    def _require_ee(self) -> None:
        if not self.initialized or ee is None:
            raise RuntimeError(
                self.init_error
                or "Google Earth Engine is not initialized. Configure GEE_PROJECT_ID and service account credentials."
            )

    @lru_cache(maxsize=1)
    def get_karnataka_aoi(self) -> Any:
        self._require_ee()
        state_fc = ee.FeatureCollection("FAO/GAUL/2025/level1")
        cols = {c.lower(): c for c in state_fc.first().propertyNames().getInfo()}
        in_state = ee.Filter.And(
            ee.Filter.eq(cols["gaul0_name"], "India"),
            ee.Filter.eq(cols["gaul1_name"], "Karnataka"),
        )
        return state_fc.filter(in_state).geometry()

    def _tile_url(self, image: Any, vis_params: Dict[str, Any]) -> str:
        map_id = image.getMapId(vis_params)
        return map_id["tile_fetcher"].url_format

    def _soil_30cm(self, prop: str, factor: float, aoi: Any) -> Any:
        img = ee.Image(f"projects/soilgrids-isric/{prop}_mean")
        d = lambda depth: img.select(f"{prop}_{depth}cm_mean")
        return (
            d("0-5")
            .multiply(5)
            .add(d("5-15").multiply(10))
            .add(d("15-30").multiply(15))
            .divide(30)
            .divide(factor)
            .rename(prop)
            .clip(aoi)
        )

    def _soil_score(self, img: Any, low: float, high: float) -> Any:
        return img.subtract(low).divide(high - low).clamp(0, 1)

    def get_lulc_tile(self, layer_id: str, year: int, mode: str) -> Dict[str, Any]:
        self._require_ee()
        aoi = self.get_karnataka_aoi()

        if mode == "historical" and 2016 <= year <= 2025:
            dw = (
                ee.ImageCollection("GOOGLE/DYNAMICWORLD/V1")
                .filterBounds(aoi)
                .filterDate(f"{year}-01-01", f"{year}-05-01")
                .select("label")
                .mode()
                .clip(aoi)
            )
            dw_class_map = {
                "lulc-water": (0, "419bdf"),
                "lulc-forest": (1, "397d49"),
                "lulc-grassland": (2, "88b053"),
                "lulc-wetlands": (3, "7a87c6"),
                "lulc-agriculture": (4, "e49635"),
                "lulc-shrubland": (5, "dfc35a"),
                "lulc-builtup": (6, "c4281b"),
                "lulc-barren": (7, "a59b8f"),
            }
            if layer_id in dw_class_map:
                code, color = dw_class_map[layer_id]
                masked = dw.eq(code).selfMask()
                return {
                    "available": True,
                    "protocol": "xyz",
                    "tileUrl": self._tile_url(masked, {"palette": [color]}),
                    "source": f"Google Dynamic World V1 ({year} Jan–Apr mode)",
                }
            return {
                "available": True,
                "protocol": "xyz",
                "tileUrl": self._tile_url(dw, {"min": 0, "max": 8, "palette": DW_COLORS}),
                "source": f"Google Dynamic World V1 ({year})",
            }

        worldcover = ee.ImageCollection("ESA/WorldCover/v200").first().clip(aoi)
        lulc = worldcover.remap(WC_CODES, list(range(9))).rename("label")
        wc_class_map = {
            "lulc-forest": ([0], "006400"),
            "lulc-shrubland": ([1], "ffbb22"),
            "lulc-grassland": ([2], "ffff4c"),
            "lulc-agriculture": ([3], "f096ff"),
            "lulc-builtup": ([4], "fa0000"),
            "lulc-barren": ([5], "b4b4b4"),
            "lulc-water": ([6], "0064c8"),
            "lulc-wetlands": ([7, 8], "0096a0"),
        }
        if layer_id in wc_class_map:
            codes, color = wc_class_map[layer_id]
            mask = lulc.eq(codes[0])
            for c in codes[1:]:
                mask = mask.Or(lulc.eq(c))
            return {
                "available": True,
                "protocol": "xyz",
                "tileUrl": self._tile_url(mask.selfMask(), {"palette": [color]}),
                "source": "ESA/WorldCover/v200 (10 m)",
            }
        return {
            "available": True,
            "protocol": "xyz",
            "tileUrl": self._tile_url(lulc, {"min": 0, "max": 8, "palette": WC_COLORS}),
            "source": "ESA/WorldCover/v200 (10 m)",
        }

    def get_forest_tile(self, layer_id: str) -> Dict[str, Any]:
        self._require_ee()
        aoi = self.get_karnataka_aoi()
        gfc = ee.Image("UMD/hansen/global_forest_change_2025_v1_13")
        forest2000 = gfc.select("treecover2000").gte(30)

        if layer_id == "forest-cover":
            remaining = forest2000.And(gfc.select("loss").Not()).selfMask().clip(aoi)
            url = self._tile_url(remaining, {"palette": ["006400"]})
        elif layer_id == "forest-loss":
            lost = forest2000.And(gfc.select("lossyear").gte(16)).selfMask().clip(aoi)
            url = self._tile_url(lost, {"palette": ["ff0000"]})
        elif layer_id == "forest-gain":
            gain = gfc.select("gain").selfMask().clip(aoi)
            url = self._tile_url(gain, {"palette": ["10b981"]})
        elif layer_id == "forest-density":
            density = gfc.select("treecover2000").selfMask().clip(aoi)
            url = self._tile_url(
                density, {"min": 0, "max": 100, "palette": ["f7fcf5", "a1d99b", "41ab5d", "00441b"]}
            )
        else:
            return {"available": False, "reason": f"Unknown forest layer '{layer_id}'."}

        return {
            "available": True,
            "protocol": "xyz",
            "tileUrl": url,
            "source": "UMD/hansen/global_forest_change_2025_v1_13",
        }

    def get_soil_tile(self, layer_id: str) -> Dict[str, Any]:
        if layer_id in ("soil-phosphorus", "soil-potassium"):
            return {
                "available": False,
                "reason": "Phosphorus and Potassium are not published in ISRIC SoilGrids v2.0 or Karnataka_LULC_Analysis_2026_2030.ipynb. Connect a Soil Health Card raster or CSV.",
            }
        self._require_ee()
        aoi = self.get_karnataka_aoi()

        if layer_id == "soil-ph":
            ph = self._soil_30cm("phh2o", 10, aoi)
            url = self._tile_url(
                ph, {"min": 5, "max": 8.5, "palette": ["d73027", "fee08b", "1a9850", "4575b4"]}
            )
        elif layer_id == "soil-soc":
            soc = self._soil_30cm("soc", 10, aoi)
            url = self._tile_url(
                soc, {"min": 5, "max": 35, "palette": ["ffffe5", "fec44f", "cc4c02", "662506"]}
            )
        elif layer_id == "soil-nitrogen":
            nit = self._soil_30cm("nitrogen", 100, aoi)
            url = self._tile_url(
                nit, {"min": 0.5, "max": 2.5, "palette": ["f0f9e8", "bae4bc", "7bccc4", "2b8cbe"]}
            )
        elif layer_id == "soil-fertility-index":
            ph = self._soil_30cm("phh2o", 10, aoi)
            soc = self._soil_30cm("soc", 10, aoi)
            nit = self._soil_30cm("nitrogen", 100, aoi)
            cec = self._soil_30cm("cec", 10, aoi)
            clay = self._soil_30cm("clay", 10, aoi)
            ph_score = self._soil_score(ph, 5.0, 6.5).min(self._soil_score(ph, 9.0, 7.5))
            clay_score = self._soil_score(clay, 5, 20).min(self._soil_score(clay, 60, 40))
            fertility = (
                self._soil_score(soc, 5, 25)
                .multiply(0.30)
                .add(self._soil_score(nit, 0.5, 2.5).multiply(0.25))
                .add(self._soil_score(cec, 10, 40).multiply(0.20))
                .add(ph_score.multiply(0.15))
                .add(clay_score.multiply(0.10))
            )
            fert_class = fertility.gt(0.4).add(fertility.gt(0.6))
            url = self._tile_url(
                fert_class, {"min": 0, "max": 2, "palette": ["d7301f", "fee08b", "1a9850"]}
            )
        else:
            return {"available": False, "reason": f"Unknown soil layer '{layer_id}'."}

        return {
            "available": True,
            "protocol": "xyz",
            "tileUrl": url,
            "source": "ISRIC SoilGrids (top 30 cm weighted mean)",
        }

    def get_vegetation_tile(self, layer_id: str, year: int) -> Dict[str, Any]:
        self._require_ee()
        aoi = self.get_karnataka_aoi()
        start, end = f"{year}-01-01", f"{year + 1}-01-01"

        if layer_id == "veg-ndvi":
            img = (
                ee.ImageCollection("MODIS/061/MOD13Q1")
                .filterDate(start, end)
                .select("NDVI")
                .mean()
                .multiply(0.0001)
                .clip(aoi)
            )
            url = self._tile_url(
                img, {"min": 0, "max": 0.8, "palette": ["a50026", "fdae61", "ffffbf", "66bd63", "006837"]}
            )
            source = f"MODIS/061/MOD13Q1 NDVI ({year})"
        elif layer_id == "veg-evi":
            img = (
                ee.ImageCollection("MODIS/061/MOD13Q1")
                .filterDate(start, end)
                .select("EVI")
                .mean()
                .multiply(0.0001)
                .clip(aoi)
            )
            url = self._tile_url(
                img, {"min": 0, "max": 0.8, "palette": ["d7191c", "fdae61", "ffffbf", "a6d96a", "1a9641"]}
            )
            source = f"MODIS/061/MOD13Q1 EVI ({year})"
        elif layer_id == "veg-savi":
            s2 = (
                ee.ImageCollection("COPERNICUS/S2_SR_HARMONIZED")
                .filterBounds(aoi)
                .filterDate(f"{year}-01-01", f"{year}-04-01")
                .median()
                .divide(10000)
                .clip(aoi)
            )
            nir, red = s2.select("B8"), s2.select("B4")
            savi = nir.subtract(red).divide(nir.add(red).add(0.5)).multiply(1.5)
            url = self._tile_url(
                savi, {"min": 0, "max": 0.8, "palette": ["b2182b", "ef8a62", "fddbc7", "a6dba0", "1b7837"]}
            )
            source = f"Sentinel-2 SR Harmonized SAVI ({year})"
        else:
            return {"available": False, "reason": f"Unknown vegetation layer '{layer_id}'."}

        return {"available": True, "protocol": "xyz", "tileUrl": url, "source": source}

    def get_environment_tile(self, layer_id: str, year: int) -> Dict[str, Any]:
        self._require_ee()
        aoi = self.get_karnataka_aoi()

        if layer_id == "env-rainfall":
            rain = (
                ee.ImageCollection("UCSB-CHG/CHIRPS/DAILY")
                .filterDate(f"{year}-01-01", f"{year + 1}-01-01")
                .select("precipitation")
                .sum()
                .clip(aoi)
            )
            url = self._tile_url(
                rain, {"min": 400, "max": 4000, "palette": ["ffffcc", "41b6c4", "0c2c84"]}
            )
            source = f"UCSB-CHG/CHIRPS/DAILY ({year} cumulative mm)"
        elif layer_id == "env-elevation":
            dem = ee.Image("USGS/SRTMGL1_003").clip(aoi)
            url = self._tile_url(
                dem, {"min": 0, "max": 1500, "palette": ["1a9850", "fee08b", "a6611a", "ffffff"]}
            )
            source = "USGS/SRTMGL1_003 (30 m DEM)"
        elif layer_id == "env-slope":
            slope = ee.Terrain.products(ee.Image("USGS/SRTMGL1_003")).select("slope").clip(aoi)
            url = self._tile_url(slope, {"min": 0, "max": 20, "palette": ["ffffff", "fdae61", "a50026"]})
            source = "USGS/SRTMGL1_003 Slope (degrees)"
        elif layer_id == "env-water-resources":
            water = ee.Image("JRC/GSW1_4/GlobalSurfaceWater").select("occurrence")
            url = self._tile_url(
                water.updateMask(water.gt(10)).clip(aoi),
                {"min": 10, "max": 100, "palette": ["c6dbef", "08306b"]},
            )
            source = "JRC/GSW1_4/GlobalSurfaceWater (occurrence %)"
        elif layer_id == "env-lst":
            lst = (
                ee.ImageCollection("MODIS/061/MOD11A2")
                .filterDate(f"{year}-01-01", f"{year + 1}-01-01")
                .select("LST_Day_1km")
                .mean()
                .multiply(0.02)
                .subtract(273.15)
                .clip(aoi)
            )
            url = self._tile_url(
                lst, {"min": 20, "max": 48, "palette": ["2c7bb6", "abd9e9", "ffffbf", "fdae61", "d7191c"]}
            )
            source = f"MODIS/061/MOD11A2 Daytime LST ({year}, °C)"
        else:
            return {"available": False, "reason": f"Unknown environment layer '{layer_id}'."}

        return {"available": True, "protocol": "xyz", "tileUrl": url, "source": source}

    def get_prediction_tile(self, layer_id: str) -> Dict[str, Any]:
        self._require_ee()
        aoi = self.get_karnataka_aoi()
        asset_prefix = f"projects/{self.project_id}/assets/"
        pred_2030 = ee.Image(f"{asset_prefix}ka_lulc_2030_from2026").clip(aoi)
        actual_2026 = ee.Image(f"{asset_prefix}ka_lulc_2026").clip(aoi)

        if layer_id == "pred-lulc-2030":
            url = self._tile_url(pred_2030, {"min": 0, "max": 8, "palette": DW_COLORS})
        elif layer_id == "pred-forest-change":
            tree_lost = actual_2026.eq(1).And(pred_2030.neq(1)).selfMask()
            url = self._tile_url(tree_lost, {"palette": ["ff8c00"]})
        elif layer_id == "pred-agri-change":
            agri_change = actual_2026.eq(4).And(pred_2030.neq(4)).selfMask()
            url = self._tile_url(agri_change, {"palette": ["d97706"]})
        elif layer_id == "pred-urban-expansion":
            built_new = pred_2030.eq(6).And(actual_2026.neq(6)).selfMask()
            url = self._tile_url(built_new, {"palette": ["d00000"]})
        else:
            return {"available": False, "reason": f"Unknown prediction layer '{layer_id}'."}

        return {
            "available": True,
            "protocol": "xyz",
            "tileUrl": url,
            "source": f"GEE Random Forest Asset ({asset_prefix}ka_lulc_2030_from2026)",
            "observationType": "model-prediction",
            "acquisitionDate": "2030 Forecast (RF + 500 m CA-Neighborhood)",
            "isPartialYear": False,
        }

    def get_historical_change_tile(
        self, change_type: str, start_year: int = 2016, end_year: int = 2025
    ) -> Dict[str, Any]:
        self._require_ee()
        aoi = self.get_karnataka_aoi()

        def dw_mode(yr: int) -> Any:
            return (
                ee.ImageCollection("GOOGLE/DYNAMICWORLD/V1")
                .filterBounds(aoi)
                .filterDate(f"{yr}-01-01", f"{yr}-05-01")
                .select("label")
                .mode()
                .clip(aoi)
            )

        y0 = dw_mode(start_year)
        y1 = dw_mode(end_year)

        if change_type == "forest-loss":
            mask = y0.eq(1).And(y1.neq(1)).selfMask()
            palette = ["dc2626"]
            label = f"Dynamic World Tree Cover Loss ({start_year}–{end_year})"
        elif change_type == "forest-gain":
            mask = y0.neq(1).And(y1.eq(1)).selfMask()
            palette = ["10b981"]
            label = f"Dynamic World Tree Cover Gain ({start_year}–{end_year})"
        elif change_type == "agri-conversion":
            mask = y0.eq(4).And(y1.neq(4)).selfMask()
            palette = ["f59e0b"]
            label = f"Agricultural Land Conversion ({start_year}–{end_year})"
        elif change_type == "urban-expansion":
            mask = y0.neq(6).And(y1.eq(6)).selfMask()
            palette = ["ef4444"]
            label = f"Urban / Built-up Expansion ({start_year}–{end_year})"
        elif change_type == "water-change":
            mask = y0.eq(0).neq(y1.eq(0)).selfMask()
            palette = ["0284c7"]
            label = f"Surface Water Change ({start_year}–{end_year})"
        else:
            return {"available": False, "reason": f"Unknown historical change type '{change_type}'."}

        return {
            "available": True,
            "protocol": "xyz",
            "tileUrl": self._tile_url(mask, {"palette": palette}),
            "source": label,
            "observationType": "satellite-observation",
            "acquisitionDate": f"{start_year}–{end_year} Change Detection",
            "isPartialYear": False,
        }

    def get_validation_report(self) -> Dict[str, Any]:
        return {
            "available": False,
            "source": "Karnataka_LULC_Analysis_2026_2030.ipynb (Cells 24 & 32)",
            "methodSummary": (
                "Cell 24 Historical Holdout (2018→2022 predicting 2026 vs persistence baseline) "
                "and Cell 32 0.25° Spatial-Block Cross-Validation (9×9 confusion matrix)."
            ),
            "unavailableReason": (
                "Run Cells 24 and 32 in Google Colab with your Earth Engine project to export the "
                "confusion matrix and holdout accuracy, then upload it in the Validation tab."
            ),
        }


    def compute_region_statistics(self, geometry_geojson: Dict[str, Any], year: int) -> Dict[str, Any]:
        self._require_ee()
        region = ee.Geometry(geometry_geojson)
        area_km2 = region.area(maxError=100).divide(1e6).getInfo()

        worldcover = ee.ImageCollection("ESA/WorldCover/v200").first().clip(region)
        lulc = worldcover.remap(WC_CODES, list(range(9))).rename("label")
        px_area = ee.Image.pixelArea()
        stack = ee.Image.cat(
            [px_area.updateMask(lulc.eq(i)).unmask(0).rename(f"c{i}") for i in range(9)]
        )
        sums = stack.reduceRegion(
            reducer=ee.Reducer.sum(), geometry=region, scale=250, maxPixels=1e10, tileScale=8
        ).getInfo()
        total = sum(v or 0 for v in sums.values()) or 1.0

        ph = self._soil_30cm("phh2o", 10, region)
        soc = self._soil_30cm("soc", 10, region)
        nit = self._soil_30cm("nitrogen", 100, region)
        cec = self._soil_30cm("cec", 10, region)
        clay = self._soil_30cm("clay", 10, region)
        sand = self._soil_30cm("sand", 10, region)

        ndvi = (
            ee.ImageCollection("MODIS/061/MOD13Q1")
            .filterDate(f"{year}-01-01", f"{year + 1}-01-01")
            .select("NDVI")
            .mean()
            .multiply(0.0001)
            .rename("ndvi")
        )
        evi = (
            ee.ImageCollection("MODIS/061/MOD13Q1")
            .filterDate(f"{year}-01-01", f"{year + 1}-01-01")
            .select("EVI")
            .mean()
            .multiply(0.0001)
            .rename("evi")
        )
        dem = ee.Image("USGS/SRTMGL1_003")
        terrain = ee.Terrain.products(dem).select(["elevation", "slope"])
        rain = (
            ee.ImageCollection("UCSB-CHG/CHIRPS/DAILY")
            .filterDate(f"{year}-01-01", f"{year + 1}-01-01")
            .select("precipitation")
            .sum()
            .rename("rain_mm")
        )

        means = (
            ee.Image.cat([ph, soc, nit, cec, clay, sand, ndvi, evi, terrain, rain])
            .reduceRegion(
                reducer=ee.Reducer.mean(), geometry=region, scale=500, maxPixels=1e10, tileScale=8
            )
            .getInfo()
        )

        return {
            "areaKm2": round(float(area_km2), 1),
            "forestPct": round((sums.get("c0", 0) / total) * 100, 2),
            "shrublandPct": round((sums.get("c1", 0) / total) * 100, 2),
            "grasslandPct": round((sums.get("c2", 0) / total) * 100, 2),
            "agriculturePct": round((sums.get("c3", 0) / total) * 100, 2),
            "urbanPct": round((sums.get("c4", 0) / total) * 100, 2),
            "barrenPct": round((sums.get("c5", 0) / total) * 100, 2),
            "waterPct": round((sums.get("c6", 0) / total) * 100, 2),
            "wetlandsPct": round(((sums.get("c7", 0) + sums.get("c8", 0)) / total) * 100, 2),
            "soilPh": means.get("phh2o"),
            "soilOrganicCarbon": means.get("soc"),
            "soilNitrogen": means.get("nitrogen"),
            "soilCec": means.get("cec"),
            "soilClay": means.get("clay"),
            "soilSand": means.get("sand"),
            "ndvi": means.get("ndvi"),
            "evi": means.get("evi"),
            "elevationM": means.get("elevation"),
            "slopeDeg": means.get("slope"),
            "rainfallMm": means.get("rain_mm"),
        }
