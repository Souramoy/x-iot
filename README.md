# XIoT — Explainable Autonomous IoT Environmental Intelligence

**Welcome!** If you have never worked with IoT, machine learning, or explainability tools before, this guide walks you through everything XIoT does in plain English first, followed by the technical details for engineers.

---

## 1. What Is XIoT in Plain English?

Think of XIoT as a **smart room safety monitor that explains its thinking and double-checks its own work**.

A basic alarm just beeps when a number goes too high. XIoT does much more:

1. **Reads the room** (temperature, humidity, gas/smoke sensor, air quality, motion, light, sound).
2. **Double-checks the sensors themselves** — asking *"Is this sensor actually broken, stuck, or disconnected, or is the room really in danger?"*
3. **Identifies the situation** using an AI model (Random Forest) — e.g., Normal, Too Hot, Poor Air, Gas Alert, Possible Fire, Dark Room, High Activity, or Broken Sensor.
4. **Explains *why* it reached that answer** using a method called SHAP — showing which sensor readings pushed its decision up or down.
5. **Checks past memory** — asking *"Have we seen at least 7 very similar events before, and did turning on the fan actually fix them?"*
6. **Chooses a safe action** using strict safety rules (for example, **never** automatically turning on a fan during a suspected fire or gas leak without a human saying yes!).
7. **Checks if the action worked** — comparing the room *before* and *after* turning on a simulated fan or light, and explaining why if it failed.
8. **Writes a human-readable report** (with Gemini AI if configured, or a reliable structured template otherwise) and sends cooldown-protected alerts so nobody gets spammed every 2 seconds.

---

## 2. How the 6-Step Pipeline Works

Every reading — whether from **Simulation Mode** (virtual room on your computer) or **Hardware Mode** (a real ESP32 sensor board) — goes through the exact same 6 steps:

```text
1. Read Sensors (Simulation or Real ESP32 Hardware)
          ↓
2. Classify the Situation (Random Forest AI)
          ↓
3. Check Why + Check Sensor Trust (SHAP Explanation + Independent Health Rules)
          ↓
4. Search Past Events (Historical Memory — 5 Safety & Similarity Gates)
   ├── Known Event?  → Reuse a proven action that worked before
   └── New Event?    → Pick a new safe recommendation using policy rules
          ↓
5. Explain the Action & Verify It Worked (Decision Trace + Before/After Check)
          ↓
6. Write Report & Alert People (15-Section Incident Report + Notifications)
```

---

## 3. Guided Walkthrough: What Every Page Does

You will see 10 pages in the left sidebar. Here is what each one means in everyday language:

| Sidebar Page | What It Answers in Plain English | What You Can Do There |
| --- | --- | --- |
| **Overview Dashboard** | *"Is the room safe right now, and what is the system doing?"* | Read the plain-English live summary, try one-click guided demos, or click any of the 6 pipeline steps. |
| **Live Monitoring** | *"How have the readings changed over the last minute?"* | Watch live charts of temperature, humidity, raw gas/air counts, and motion/light/sound. |
| **Simulation Lab** | *"What happens if I make the room hot, smoky, or break a sensor?"* | Click a scenario preset, drag sliders, toggle sensors, or inject sensor and actuator faults. |
| **Sensor Health Centre** | *"Can I actually trust each sensor's numbers right now?"* | See a 0–100 trust score for every sensor, what check failed, and why (stuck, noisy, missing, biased). |
| **Explainability Centre** | *"WHY did the AI give this label instead of another one?"* | View red/blue contribution bars (SHAP), confidence across all room labels, and model accuracy metrics. |
| **Historical Intelligence** | *"Have we seen this exact problem before, and did our fix work?"* | Inspect all 5 gates required to reuse a past fix (default: 7 similar verified past events). |
| **Autonomous Decisions** | *"What action is XIoT recommending, and is it safe?"* | Read the rule-by-rule trace, see rejected alternatives, and **Approve / Reject** high-risk actions. |
| **Response Verification** | *"We turned on the fan/light — did the room actually improve?"* | Manually activate/deactivate simulated devices, inspect before/after changes, and read failure diagnoses. |
| **Incident Reports** | *"Can I save or share a clear summary of what happened?"* | Generate an audit-ready 15-section report (Gemini AI or template fallback) and export as Markdown or JSON. |
| **System Configuration** | *"How do I adjust rules, thresholds, alerts, or ESP32 settings?"* | Change how fast the sim ticks, adjust the 7-event memory threshold, toggle gas safety approval, or send test alerts. |

---

## 4. Six Easy Scenarios You Can Try Right Now

Open **Simulation Lab** (or click the **Try a Guided Demo** buttons on the Overview Dashboard) to test each one:

1. **Normal Room (`Normal Baseline`)**
   All readings stay calm (~23.5°C, 50% humidity). AI says **Normal**, all 7 sensors are **Healthy**, and no action runs.
2. **Overheating Room (`Temperature Hazard`)**
   Room jumps to ~36.2°C. AI predicts **Temperature Hazard**. **Explainability Centre** shows *Temperature* pushed the decision up most. **Historical Intelligence** finds **8 similar past events** (above the threshold of 7) and reuses the proven **Ventilation Fan** action. In **Simulation Mode**, the fan gradually cools the room down, and **Response Verification** confirms recovery!
3. **Broken Sensor (`Sensor Fault Demo`)**
   The real simulated room stays cool (24°C), while the Temperature sensor is set to **Biased High** (+18°C). **Simulation Lab** shows the gap between *Truth* and *Reported*. **Sensor Health Centre** flags the sensor fault, and **Autonomous Decisions** refuses to blindly turn on equipment because the reading cannot be trusted.
4. **Gas Leak Safety Hold (`Gas Hazard (MQ-2)`)**
   Raw MQ-2 reading spikes high. Because a non-spark-rated fan could ignite combustible gas, XIoT **blocks** automatic fan startup and switches to **Human Approval Required** with the safety alarm recommended.
5. **Broken Fan / Missing Device (Actuator Failure)**
   In **Simulation Lab → Actuator Fault Injection**, set **Ventilation Fan** to *Not Installed* or *Command Not Acknowledged*, then trigger **Temperature Hazard**. Watch **Response Verification** clearly separate a confirmed failure (*Not Installed*) from an inconclusive check (*No Acknowledgement*).
6. **Hardware Mode (Real ESP32 Safety Check)**
   Click **Hardware** at the top right. Because no live ESP32 is connected yet, XIoT honestly shows **DISCONNECTED** and clears simulated readings instead of making up fake hardware data.

---

## 5. Sensors Explained (Important Safety Note)

XIoT mirrors a planned ESP32 hardware board with 6 physical sensors producing 7 data channels:

| Sensor | ESP32 Pin | What It Measures | Important Caveat |
| --- | ---: | --- | --- |
| **DHT11** | GPIO 4 | Temperature (°C) & Humidity (% RH) | Checked for missing/out-of-range values; missing values are never turned into `0`. |
| **PIR** | GPIO 5 | Motion (`true` / `false`) | Simple digital presence trigger. |
| **LDR Module** | GPIO 34 | Light (`true` = bright, `false` = dark) | Digital bright/dark state, not lux. |
| **MQ-2** | GPIO 32 | Gas / Smoke sensitivity (**raw 0–4095 ADC**) | **Uncalibrated raw number — NOT ppm or %LEL.** |
| **MQ-135** | GPIO 35 | General air quality (**raw 0–4095 ADC**) | **Uncalibrated raw number — NOT CO₂ ppm or official AQI.** |
| **LM393** | GPIO 13 | Sound threshold (`true` / `false`) | Digital loud-sound trigger, not decibels. |

---

## 6. Plain-English Glossary

- **Ground Truth vs. Reported Reading**: *Ground Truth* is what the simulated room actually feels like (e.g., 24°C). *Reported Reading* is what the sensor *claims* it feels (e.g., 42°C if biased high). Separating them lets XIoT prove its fault detection works.
- **Random Forest (ML Model)**: Think of a committee of 35 simple flowcharts ("decision trees") that each vote on what the room condition is. The majority vote wins, and the percentage of votes gives the confidence score.
- **Synthetic Validation Dataset**: Our AI model was trained on 1,350 computer-generated example readings so it works right away. Its accuracy score reflects *synthetic test data*, **not** guaranteed real-world sensor accuracy.
- **SHAP Explanation**: A mathematical breakdown showing how much each sensor reading pushed the AI's confidence up (red) or down (blue) from its starting guess. *Important:* SHAP explains the AI's math, **not** physical cause-and-effect or broken wiring.
- **Heuristic Reliability Score (0–100)**: A transparent rule-based trust score checking freshness, realistic bounds, sudden jumps, stuck identical readings, noise, and mismatches. It is a helpful indicator, **not** a scientifically calibrated probability.
- **5-Gate Historical Reuse**: XIoT will only automatically repeat a past fix when **all 5** pass: (1) enough similar past cases (default: 7), (2) high similarity score, (3) prior fixes actually worked, (4) current sensors are trustworthy, and (5) safety rules allow it.
- **Decision Trace**: Because safety decisions use clear written rules instead of a black-box AI, XIoT shows a step-by-step checklist of what passed, what was blocked, and why alternative actions were rejected.
- **Response Verification**: After turning on a simulated actuator, XIoT waits and checks if the readings actually moved in the expected direction (`Successfully Verified`, `Partially Successful`, `Response Failed`, or `Verification Inconclusive`).
- **Cooldown & Duplicate Suppression**: Stops the system from emailing/texting you every 2 seconds for the exact same ongoing alert.

---

## 7. Running Locally & Project Structure

### Commands

```bash
npm install                                                  # Install dependencies
npm run dev                                                  # Start Express API + Vite UI on http://localhost:3000
npm run build && npm start                                   # Production build & start
npm run lint                                                 # TypeScript type-check
npx --yes tsx --test server/intelligence/intelligence.test.ts  # Run deterministic intelligence unit tests
```

### Folder Structure

```text
/
├── shared/
│   └── types.ts                     # Shared normalized telemetry schema (v1.0) & domain types
├── server/
│   ├── adapters/
│   │   ├── simulationAdapter.ts     # Virtual room, persistent sliders, faults, actuator physics
│   │   └── hardwareAdapter.ts       # ESP32 REST API adapter & strict validation
│   ├── db/
│   │   └── store.ts                 # Persistent file-backed store (data/xiot_db.json, 16 relational tables)
│   ├── intelligence/
│   │   ├── sensorHealth.ts          # Independent rule-based sensor trust engine
│   │   ├── randomForest.ts          # Seeded 35-tree Random Forest + synthetic dataset & evaluation
│   │   ├── shapExplainer.ts         # Exact tree-path SHAP contribution calculator
│   │   ├── historicalIntelligence.ts# Weighted similarity search & 5-gate reuse evaluator
│   │   ├── decisionEngine.ts        # Safety-first policy engine + structured decision trace
│   │   ├── verificationEngine.ts    # Actuator commands, before/after checks, 7-cause diagnosis
│   │   ├── incidentReporter.ts      # 15-section report generator (Gemini API + deterministic fallback)
│   │   ├── notificationEngine.ts    # Event-driven alerts with cooldown & duplicate suppression
│   │   └── intelligence.test.ts     # Unit tests (node:test)
│   ├── lib/
│   │   └── gemini.ts                # Server-side @google/genai client wrapper
│   └── services/
│       └── pipelineService.ts       # Shared orchestrator connecting both adapters to the pipeline
├── server.ts                        # Express REST API + Vite middleware entry point
├── python_backend/                  # Real Python backend (FastAPI, SQLAlchemy, scikit-learn, SHAP)
└── src/
    ├── stores/useXiotStore.ts       # Zustand state & API client
    ├── components/
    │   ├── Layout.tsx               # Sidebar, single-row header, mobile drawer, hardware safety banner
    │   ├── GuideModal.tsx           # In-app plain-English guide & glossary
    │   └── StatusText.tsx           # Accessible status indicators & formatting helpers
    └── pages/                       # All 10 dashboard views
```

### Real Python Backend (`python_backend/`)

Because the hosted preview container only runs Node.js (without `pip`, `scikit-learn`, `shap`, or `fastapi`), the live preview runs the TypeScript implementation in `server/`. For **actual Python**, a complete matching backend lives in **`python_backend/`** using **FastAPI**, **Pydantic v2**, **SQLAlchemy** (SQLite/PostgreSQL), **scikit-learn** `RandomForestClassifier`, and **`shap.TreeExplainer`**:

```bash
cd python_backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python -m ml.train
uvicorn app.main:app --reload --port 8000
```

See [`python_backend/README.md`](./python_backend/README.md) for CSV retraining, API docs (`/docs`), and connecting the React frontend.

---

## 8. Connecting Real ESP32 Hardware (Future Ready)

Hardware Mode uses the exact same normalized schema as Simulation Mode.

### Planned Endpoints

- **`POST /api/hardware/telemetry`** (Header: `x-api-key: <INGEST_KEY>`)
  Accepts ESP32 JSON:
  ```json
  {
    "device_id": "esp32_01",
    "temperature": 28.5,
    "humidity": 65.2,
    "mq2": 1250,
    "mq135": 980,
    "ldr": true,
    "pir": false,
    "sound": false
  }
  ```
- **`GET /api/telemetry/latest?source=hardware&device_id=esp32_01`** (Header: `x-api-key: <READ_KEY>`)
- **`GET /api/telemetry/history?source=hardware&device_id=esp32_01&limit=50`** (Header: `x-api-key: <READ_KEY>`)

### Environment Variables (See `.env.example`)

| Variable | Purpose |
| --- | --- |
| `GEMINI_API_KEY` | Optional server-side key for Gemini natural-language incident summaries. Never exposed to the browser. |
| `HARDWARE_API_URL` | Optional base URL of an external ESP32 REST API (e.g., Express + Neon PostgreSQL). |
| `HARDWARE_API_KEY` | Optional read key sent server-side via `x-api-key` when polling `HARDWARE_API_URL`. |
| `HARDWARE_DEVICE_ID` | Default ESP32 device identifier (`esp32_01`). |
| `HARDWARE_POLL_INTERVAL_MS` | Poll cadence in milliseconds (`2500`). |
| `INGEST_KEY` / `READ_KEY` | Optional API keys protecting built-in hardware ingestion/read routes. |
| `SMTP_*` / `TWILIO_*` | Optional email/SMS provider settings (simulated locally when blank). |

---

## 9. Built-In Safety Principles

1. Hardware Mode **never** invents fake readings or silently falls back to simulation.
2. Missing sensor data is kept as `MISSING` / `NULL` — never silently converted to `0`.
3. Raw MQ-2 and MQ-135 values are always labeled **uncalibrated ADC raw**, never ppm.
4. Synthetic model validation metrics are never presented as real-world field accuracy.
5. An LLM (Gemini) **never** controls physical actuators directly — it only summarizes already-verified facts.
6. Suspected fire and gas hazards **block** automatic ventilation and require human approval.
7. Simulated actuators are always explicitly labeled **Simulated** and never misrepresented as real physical hardware.
