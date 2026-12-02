'use strict';

const config = require('./config');

const ISO_8601_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,6})?)?(Z|[+-]\d{2}:?\d{2})$/;

const VALUE_RANGES = {
  SYSTOLIC: { min: 40, max: 300, label: 'Sistolica', unit: 'mmHg' },
  DIASTOLIC: { min: 20, max: 200, label: 'Diastolica', unit: 'mmHg' },
  HEART_RATE: { min: 20, max: 250, label: 'Frequenza cardiaca', unit: 'bpm' },
  PULSE: { min: 20, max: 250, label: 'Frequenza cardiaca', unit: 'bpm' },
  SPO2: { min: 50, max: 100, label: 'SpO2', unit: '%' },
  PI: { min: 0, max: 30, label: 'Indice di perfusione (PI)', unit: '%' },
  BLOOD_SUGAR: { min: 10, max: 700, label: 'Glicemia', unit: 'mg/dL' },
  GLUCOSE: { min: 10, max: 700, label: 'Glicemia', unit: 'mg/dL' },
  TEMPERATURE: { min: 30, max: 45, label: 'Temperatura', unit: '°C' },
  BODY_TEMPERATURE: { min: 30, max: 45, label: 'Temperatura', unit: '°C' },
  WEIGHT: { min: 10, max: 350, label: 'Peso', unit: 'Kg' },
  BFP: { min: 0, max: 80, label: 'Massa grassa (BFP)', unit: '%' },
  SMP: { min: 0, max: 80, label: 'Massa muscolare % (SMP)', unit: '%' },
  SMM: { min: 0, max: 150, label: 'Massa muscolare Kg (SMM)', unit: 'Kg' },
  VFR: { min: 0, max: 60, label: 'Grasso viscerale (VFR)', unit: '' },
  BMI: { min: 5, max: 100, label: 'BMI', unit: '' },
  BMR: { min: 0, max: 6000, label: 'Metabolismo basale (BMR)', unit: 'kcal' },
  FM: { min: 0, max: 250, label: 'Fat Mass (FM)', unit: 'Kg' },
  FFM: { min: 0, max: 200, label: 'Fat-Free Mass (FFM)', unit: 'Kg' },
  SLMP: { min: 0, max: 100, label: 'Soft Lean Mass % (SLMP)', unit: '%' },
};

const CANONICAL_TYPES = {
  OXYMETRY: 'OXIMETRY',
  GLUCOSE: 'BLOOD_SUGAR',
};

function isIsoDate(value) {
  return typeof value === 'string' && ISO_8601_RE.test(value) && !Number.isNaN(Date.parse(value));
}

/**
 * Valida il payload per POST /api/measurements secondo la specifica Elettromedicali 1.2.
 */
function validateMeasurements(body) {
  const errors = [];
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return ['Il corpo della richiesta deve essere un oggetto JSON'];
  }

  if (typeof body.patient_id !== 'string' || !body.patient_id.trim()) {
    errors.push('patient_id obbligatorio (codice fiscale o identificativo paziente)');
  }

  if (!Array.isArray(body.measurements) || body.measurements.length === 0) {
    errors.push('measurements deve contenere almeno una misurazione');
  } else {
    const seenTypeTs = new Map();

    body.measurements.forEach((m, i) => {
      const idx = i + 1;
      if (!m || typeof m !== 'object' || Array.isArray(m)) {
        errors.push(`Misurazione #${idx}: oggetto non valido`);
        return;
      }
      const rawType = typeof m.type === 'string' ? m.type.trim() : '';
      if (!rawType) {
        errors.push(`Misurazione #${idx}: type obbligatorio`);
      }
      const validTs = isIsoDate(m.timestamp);
      if (!validTs) {
        errors.push(`Misurazione #${idx}: timestamp deve essere una data ISO 8601`);
      }

      if (rawType && validTs) {
        const canonType = CANONICAL_TYPES[rawType.toUpperCase()] || rawType.toUpperCase();
        const epochSec = Math.floor(Date.parse(m.timestamp) / 1000);
        const dupKey = `${canonType}@${epochSec}`;
        if (seenTypeTs.has(dupKey)) {
          errors.push(
            `Misurazione #${idx} (${rawType}): duplicata alla stessa data/ora della misurazione #${seenTypeTs.get(dupKey)}`
          );
        } else {
          seenTypeTs.set(dupKey, idx);
        }
      }

      if (!Array.isArray(m.values) || m.values.length === 0) {
        errors.push(`Misurazione #${idx}: values deve contenere almeno un parametro`);
      } else {
        const byName = {};
        m.values.forEach((v, j) => {
          if (!v || typeof v !== 'object' || Array.isArray(v)) {
            errors.push(`Misurazione #${idx}, valore #${j + 1}: oggetto non valido`);
            return;
          }
          const vName = typeof v.name === 'string' ? v.name.trim() : '';
          if (!vName) {
            errors.push(`Misurazione #${idx}, valore #${j + 1}: name obbligatorio`);
          }
          if (typeof v.value !== 'number' || !Number.isFinite(v.value)) {
            errors.push(`Misurazione #${idx}, valore "${vName || j + 1}": deve essere un numero`);
          } else if (vName) {
            const upper = vName.toUpperCase();
            byName[upper] = v.value;
            const rule = VALUE_RANGES[upper];
            if (rule && (v.value < rule.min || v.value > rule.max)) {
              const u = rule.unit ? ` ${rule.unit}` : '';
              errors.push(
                `Misurazione #${idx}: ${rule.label} (${v.value}${u}) fuori range consentito (${rule.min}–${rule.max}${u})`
              );
            }
          }
          if (v.unit !== undefined && typeof v.unit !== 'string') {
            errors.push(`Misurazione #${idx}, valore "${vName || j + 1}": unit deve essere una stringa`);
          }
        });

        if (byName.SYSTOLIC !== undefined && byName.DIASTOLIC !== undefined && byName.SYSTOLIC <= byName.DIASTOLIC) {
          errors.push(
            `Misurazione #${idx}: la pressione Sistolica (${byName.SYSTOLIC}) deve essere maggiore della Diastolica (${byName.DIASTOLIC})`
          );
        }
      }
    });
  }

  return errors;
}

/**
 * Valida il payload per POST /api/documents secondo la specifica Elettromedicali 1.1.
 */
function validateDocument(body) {
  const errors = [];
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return ['Il corpo della richiesta deve essere un oggetto JSON'];
  }
  const doc = body.document;
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) {
    return ['Oggetto "document" obbligatorio'];
  }

  if (typeof doc.patient_id !== 'string' || !doc.patient_id.trim()) {
    errors.push('document.patient_id obbligatorio');
  }

  const h = doc.header;
  if (!h || typeof h !== 'object' || Array.isArray(h)) {
    errors.push('document.header obbligatorio');
  } else {
    if (typeof h.document_type !== 'string' || !h.document_type.trim()) errors.push('header.document_type obbligatorio');
    if (typeof h.document_content_presentation !== 'string' || !h.document_content_presentation.trim()) {
      errors.push('header.document_content_presentation obbligatorio');
    }
    if (typeof h.document_filename !== 'string' || !h.document_filename.trim()) {
      errors.push('header.document_filename obbligatorio');
    }
    if (typeof h.document_title !== 'string' || !h.document_title.trim()) {
      errors.push('header.document_title obbligatorio');
    }
    if (!isIsoDate(h.creation_date_time)) {
      errors.push('header.creation_date_time deve essere una data ISO 8601');
    }
  }

  const obs = doc.observation;
  if (!obs || typeof obs !== 'object' || Array.isArray(obs)) {
    errors.push('document.observation obbligatorio');
  } else {
    if (typeof obs.encoding_datatype !== 'string' || !obs.encoding_datatype.trim()) {
      errors.push('observation.encoding_datatype obbligatorio');
    }
    if (typeof obs.encoding !== 'string' || !obs.encoding.trim()) {
      errors.push('observation.encoding obbligatorio');
    }
    if (typeof obs.data !== 'string' || !obs.data.trim()) {
      errors.push('observation.data (file Base64) obbligatorio');
    }
  }

  return errors;
}

async function postElectromedical(url, body, label) {
  if (!config.electromedicalApiKey) {
    const err = new Error('ELECTROMEDICAL_API_KEY non configurata sul server');
    err.status = 500;
    throw err;
  }

  let response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.electromedicalApiKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(config.electromedicalApiTimeoutMs),
    });
  } catch (cause) {
    const timeout = cause && (cause.name === 'TimeoutError' || cause.name === 'AbortError');
    const err = new Error(
      timeout ? `Timeout nella chiamata all'API ${label}` : `API ${label} non raggiungibile: ${cause.message}`
    );
    err.status = timeout ? 504 : 502;
    throw err;
  }

  const text = await response.text();
  let parsed;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = { raw: text };
  }
  return { status: response.status, body: parsed, sent: body };
}

async function sendMeasurements(payload) {
  const body = {
    patient_id: payload.patient_id.trim(),
    measurements: payload.measurements.map((m) => ({
      type: m.type.trim(),
      timestamp: m.timestamp,
      values: m.values.map((v) => ({
        name: v.name.trim(),
        value: Number(v.value),
        unit: typeof v.unit === 'string' ? v.unit : '',
      })),
    })),
  };
  return postElectromedical(config.electromedicalApiUrl, body, 'elettromedicali /api/measurements');
}

async function sendDocument(payload) {
  const d = payload.document;
  const body = {
    document: {
      patient_id: d.patient_id.trim(),
      header: {
        document_type: d.header.document_type.trim(),
        document_content_presentation: d.header.document_content_presentation.trim(),
        document_filename: d.header.document_filename.trim(),
        document_title: d.header.document_title.trim(),
        creation_date_time: d.header.creation_date_time,
      },
      observation: {
        encoding_datatype: d.observation.encoding_datatype.trim(),
        encoding: d.observation.encoding.trim(),
        data: d.observation.data.trim(),
      },
    },
  };
  return postElectromedical(config.electromedicalDocumentsUrl, body, 'elettromedicali /api/documents');
}

module.exports = {
  validateMeasurements,
  validateDocument,
  sendMeasurements,
  sendDocument,
};
