# Karnataka GeoAI – FastAPI + Google Earth Engine Backend

This directory contains the Python FastAPI geospatial server implementing the Earth Engine workflows from `Karnataka_LULC_Analysis_2026_2030.ipynb`.

## Setup

```bash
pip install -r backend/requirements.txt
export GEE_PROJECT_ID="academic-atlas-510809-h4"
# Optional for headless server deployment:
# export GEE_SERVICE_ACCOUNT="your-sa@your-project.iam.gserviceaccount.com"
# export GEE_PRIVATE_KEY_FILE="/secure/path/to/gee-key.json"
uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

Then set `FASTAPI_BACKEND_URL="http://127.0.0.1:8000"` in your environment so the Node/Express gateway (`server.ts`) routes `/api/*` requests directly to FastAPI.

## Endpoints

- `GET /api/boundaries/state` — Karnataka state GeoJSON
- `GET /api/boundaries/districts` — Karnataka district GeoJSON
- `GET /api/boundaries/taluks` — Karnataka taluk GeoJSON
- `GET /api/layers/lulc/{layer_id}?year=2025&mode=present`
- `GET /api/layers/forest/{layer_id}`
- `GET /api/layers/soil/{layer_id}`
- `GET /api/layers/vegetation/{layer_id}?year=2025`
- `GET /api/layers/environment/{layer_id}?year=2025`
- `GET /api/layers/prediction/{layer_id}`
- `GET /api/statistics/{level}/{unit_id}?year=2025`
