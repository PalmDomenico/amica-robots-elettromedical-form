# Amica Robot & Elettromedicali – Form di invio dati

Web app protetta da login con **due sezioni a tab** per l'inserimento guidato dei dati nella piattaforma Amica:

1. **Elettromedicali**:
   - **Misure** → inoltra via API a `POST http://159.8.215.146:8001/api/measurements` (`BLOOD_PRESSURE`, `OXIMETRY`, `HEART_RATE`, `BLOOD_SUGAR`, `TEMPERATURE`, `BODY_COMPOSITION` o personalizzate).
   - **Documenti (PDF / ECG)** → codifica il file in Base64 e lo inoltra via API a `POST http://159.8.215.146:8001/api/documents`.
2. **Robot**:
   - Compone eventi/dialoghi robot (storie, quiz, questionari, AI Q&A) e li inoltra via API a `POST http://159.8.215.146:8000/robot-events/`.

In entrambe le sezioni, l'elenco dei pazienti viene caricato automaticamente da MongoDB (`amica-patients.patients_patient`) con ricerca per nome, cognome o codice fiscale.

```mermaid
flowchart LR
  U["Operatore (browser)"] -- "login + tab Elettromedicali / Robot" --> W["amica-robots-elettromedical-form"]
  W -- "lettura pazienti" --> MP[("MongoDB amica-patients.patients_patient")]
  W -- "POST /api/measurements e /api/documents + Bearer" --> AE["API Elettromedicali (:8001)"]
  W -- "POST /robot-events/ + Bearer" --> AR["API Robot (:8000)"]
  AE --> ME[("MongoDB amica-electromedical.measurements")]
  AR --> MR[("MongoDB robot_events")]
```

Token API e credenziali MongoDB **non arrivano mai al browser**: il server valida i dati e gestisce tutte le chiamate lato backend.

## Configurazione

Copia [`.env.example`](.env.example) in `.env` e imposta le variabili:

| Variabile | Descrizione |
|---|---|
| `ELECTROMEDICAL_API_URL` | Endpoint misure (default `http://159.8.215.146:8001/api/measurements`) |
| `ELECTROMEDICAL_DOCUMENTS_API_URL` | Endpoint documenti (default `http://159.8.215.146:8001/api/documents`) |
| `ELECTROMEDICAL_API_KEY` | Token Bearer per le API Elettromedicali (`:8001`) |
| `ROBOT_API_URL` | Endpoint Robot (default `http://159.8.215.146:8000/robot-events/`) |
| `ROBOT_API_KEY` | Token Bearer per `/robot-events/` (`:8000`) |
| `MONGODB_URI` | Connection string MongoDB per leggere i pazienti |
| `MONGO_PATIENTS_DB` | Database pazienti (default `amica-patients`) |
| `MONGO_PATIENTS_COLLECTION` | Collection pazienti (default `patients_patient`) |
| `AUTH_USERS` | Utenti `utente:password` separati da virgola |
| `SESSION_SECRET` | Segreto per firmare i cookie di sessione |

## Deploy sul server (Docker)

```bash
docker compose pull
docker compose up -d --force-recreate amica-robots-elettromedical-form
```

Applicazione raggiungibile sulla porta `3001`.
