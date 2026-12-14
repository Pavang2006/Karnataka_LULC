"""
Karnataka GeoAI – Land Intelligence System
FastAPI Backend with Google Earth Engine + Official Karnataka GeoJSON Boundaries.

Run locally with:
    uvicorn backend.main:app --host 127.0.0.1 --port 8000 --reload
"""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any, Dict, Literal

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware

from .gee_service import GeeService

load_dotenv()

ROOT_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT_DIR / "data"

BOUNDARY_FILES: Dict[str, Path] = {
    "state": DATA_DIR / "karnataka_state.geojson",
    "districts": DATA_DIR / "karnataka_districts.geojson",
    "taluks": DATA_DIR / "karnataka_taluks.geojson",
}

app = FastAPI(
    title="Karnataka GeoAI – Land Intelligence System API",
    version="1.0.0",
    description="Geospatial API serving Karnataka boundaries, Earth Engine raster tile layers, and regional land statistics.",
)

allowed_origins = [
    o.strip()
    for o in os.getenv("ALLOWED_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000").split(",")
    if o.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=False,
    allow_methods=["GET"],
    allow_headers=["*"],
)

gee = GeeService()


def _load_geojson(kind: str) -> Dict[str, Any]:
    path = BOUNDARY_FILES.get(kind)
    if path is None or not path.exists():
        raise HTTPException(status_code=404, detail=f"Boundary dataset '{kind}' not found.")
    with path.open("r", encoding="utf-8") as fp:
        return json.load(fp)


@app.get("/api/health")
def health() -> Dict[str, Any]:
    return {
        "status": "ok",
        "backend": "fastapi",
        "geeInitialized": gee.initialized,
        "geeMessage": None if gee.initialized else gee.init_error,
    }


@app.get("/api/boundaries/state")
def get_state_boundary() -> Dict[str, Any]:
    return _load_geojson("state")


@app.get("/api/boundaries/districts")
def get_district_boundaries() -> Dict[str, Any]:
    return _load_geojson("districts")


@app.get("/api/boundaries/taluks")
def get_taluk_boundaries() -> Dict[str, Any]:
    return _load_geojson("taluks")


@app.get("/api/layers/lulc/{layer_id}")
def get_lulc_layer(
    layer_id: str,
    year: int = Query(2025, ge=2016, le=2026),
    mode: Literal["historical", "present", "prediction2030"] = "present",
) -> Dict[str, Any]:
    try:
        return gee.get_lulc_tile(layer_id, year=year, mode=mode)
    except RuntimeError as exc:
        return {"available": False, "reason": str(exc)}


@app.get("/api/layers/forest/{layer_id}")
def get_forest_layer(layer_id: str) -> Dict[str, Any]:
    try:
        return gee.get_forest_tile(layer_id)
    except RuntimeError as exc:
        return {"available": False, "reason": str(exc)}


@app.get("/api/layers/soil/{layer_id}")
def get_soil_layer(layer_id: str) -> Dict[str, Any]:
    try:
        return gee.get_soil_tile(layer_id)
    except RuntimeError as exc:
        return {"available": False, "reason": str(exc)}


@app.get("/api/layers/vegetation/{layer_id}")
def get_vegetation_layer(
    layer_id: str,
    year: int = Query(2025, ge=2016, le=2026),
) -> Dict[str, Any]:
    try:
        return gee.get_vegetation_tile(layer_id, year=year)
    except RuntimeError as exc:
        return {"available": False, "reason": str(exc)}


@app.get("/api/layers/environment/{layer_id}")
def get_environment_layer(
    layer_id: str,
    year: int = Query(2025, ge=2016, le=2026),
) -> Dict[str, Any]:
    try:
        return gee.get_environment_tile(layer_id, year=year)
    except RuntimeError as exc:
        return {"available": False, "reason": str(exc)}


@app.get("/api/layers/prediction/{layer_id}")
def get_prediction_layer(layer_id: str) -> Dict[str, Any]:
    try:
        return gee.get_prediction_tile(layer_id)
    except RuntimeError as exc:
        return {"available": False, "reason": str(exc)}


@app.get("/api/layers/change/{change_type}")
def get_change_layer(
    change_type: Literal[
        "forest-loss", "forest-gain", "agri-conversion", "urban-expansion", "water-change"
    ],
    start_year: int = Query(2016, ge=2016, le=2025),
    end_year: int = Query(2025, ge=2016, le=2026),
) -> Dict[str, Any]:
    try:
        return gee.get_historical_change_tile(
            change_type, start_year=start_year, end_year=end_year
        )
    except RuntimeError as exc:
        return {"available": False, "reason": str(exc)}


@app.get("/api/validation")
def get_validation_report() -> Dict[str, Any]:
    return gee.get_validation_report()



@app.get("/api/statistics/{level}/{unit_id}")
def get_region_statistics(
    level: Literal["district", "taluk"],
    unit_id: str,
    year: int = Query(2025, ge=2016, le=2026),
) -> Dict[str, Any]:
    dataset_key = "districts" if level == "district" else "taluks"
    fc = _load_geojson(dataset_key)
    feature = next(
        (f for f in fc.get("features", []) if f.get("properties", {}).get("id") == unit_id),
        None,
    )
    if feature is None:
        raise HTTPException(status_code=404, detail=f"Region '{unit_id}' not found.")

    props = feature["properties"]
    if not gee.initialized:
        return {
            "unitId": unit_id,
            "unitName": props.get("name"),
            "level": level,
            "areaKm2": props.get("area_km2"),
            "geeConnected": False,
            "unavailableNote": gee.init_error,
        }

    metrics = gee.compute_region_statistics(feature["geometry"], year=year)
    return {
        "unitId": unit_id,
        "unitName": props.get("name"),
        "level": level,
        "geeConnected": True,
        **metrics,
    }
