# XIoT Python Backend (FastAPI + scikit-learn + SHAP + SQLAlchemy)

This folder is the **actual Python implementation** of the XIoT backend using:
- **FastAPI** & **Pydantic v2** for REST APIs and strict request validation
- **SQLAlchemy 2.0** for relational persistence (SQLite locally, PostgreSQL/Neon via `DATABASE_URL`)
- **scikit-learn** (`RandomForestClassifier`) for real environmental classification
- **SHAP** (`shap.TreeExplainer`) for real TreeSHAP feature attributions
- **NumPy** & **Pandas** for dataset generation, evaluation metrics, and real CSV training support

> **Why is there also a TypeScript server at the root?**  
> The hosted AI Studio preview container only runs Node.js (Python 3.11 there has no `pip`, `scikit-learn`, `shap`, or `fastapi`). The root `server.ts` powers the live browser preview, while this `/python_backend/` directory gives you the real Python/FastAPI/scikit-learn/SHAP backend to run locally or deploy anywhere with Python.

---

## Quick Start (Local Machine)

```bash
cd python_backend

# 1. Create and activate a virtual environment
python3 -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate

# 2. Install real Python ML & API packages
pip install -r requirements.txt

# 3. Configure environment
cp .env.example .env

# 4. Train the scikit-learn Random Forest model (creates ml/models/rf_env_model.joblib)
python -m ml.train

#    Or train on your own real ESP32 labeled CSV dataset later:
#    python -m ml.train --csv path/to/real_esp32_data.csv

# 5. Start the FastAPI server with interactive Swagger docs
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

Open interactive API documentation at: **http://localhost:8000/docs**

---

## Connect the React Dashboard to This Python Backend

With FastAPI running on port `8000`, open a second terminal in the **project root** and run:

- **macOS / Linux:**
  ```bash
  npm run dev:py
  ```
- **Windows PowerShell:**
  ```powershell
  $env:USE_PYTHON_BACKEND="true"; npx vite --port 3000
  ```

`vite.config.ts` automatically forwards all `/api` requests to `http://localhost:8000` (override with `PYTHON_BACKEND_URL` if needed). Open **http://localhost:3000** — 100% of predictions (`scikit-learn`) and explanations (`shap.TreeExplainer`) now run in Python. Confirm anytime at **http://localhost:3000/api/health**.

---

## Key Safety & Scientific Notes

- **Synthetic dataset caveat:** `ml.train` generates a reproducible 1,350-row synthetic dataset (150 per class) by default so you can run immediately. Its evaluation metrics reflect **synthetic validation only**, never guaranteed real-world sensor accuracy.
- **Raw MQ-2 / MQ-135 values:** Treated as uncalibrated 12-bit ESP32 ADC counts (`0–4095`), never ppm or CO2.
- **SHAP caveat:** `shap.TreeExplainer` explains how features affected the Random Forest probability output — not physical causality or broken wiring.
- **Hardware Mode safety:** Never fabricates fake sensor values when disconnected; missing readings stay `None` (`null`), never `0`.
- **Actuator safety:** Gas and fire alerts pause for human approval; Gemini (if configured) only writes summaries and never commands actuators.

---

## Folder Structure

```text
python_backend/
├── requirements.txt
├── .env.example
├── ml/
│   ├── dataset.py               # Reproducible synthetic generator + real CSV loader
│   ├── train.py                 # scikit-learn RandomForestClassifier + TreeSHAP importance
│   └── models/                  # Saved rf_env_model.joblib + metrics.json (after running train)
└── app/
    ├── config.py                # Env settings & constants
    ├── database.py              # SQLAlchemy engine/session (SQLite or PostgreSQL)
    ├── models.py                # 16 relational SQLAlchemy ORM tables
    ├── schemas.py               # Pydantic v2 telemetry & API schemas (v1.0)
    ├── adapters/
    │   ├── simulation_adapter.py # Persistent virtual room, faults, gradual actuator physics
    │   └── hardware_adapter.py   # ESP32 REST validation & staleness tracking
    ├── intelligence/
    │   ├── sensor_health.py      # Independent heuristic trust checks (0-100)
    │   ├── classifier.py         # scikit-learn inference loader & safety guard
    │   ├── shap_explainer.py     # Real shap.TreeExplainer contributions
    │   ├── historical.py         # Weighted similarity search & 5-gate reuse evaluator
    │   ├── decision_engine.py    # Deterministic safety policy & human approval holds
    │   ├── verification.py       # Actuator commands, before/after checks & diagnosis
    │   ├── reporter.py           # 15-section incident reporter (Gemini + fallback)
    │   └── notifier.py           # Cooldown & duplicate-suppressed notification log
    ├── services/
    │   └── pipeline.py           # Shared orchestrator for Simulation & Hardware modes
    └── main.py                   # FastAPI application matching the React frontend contract
```
