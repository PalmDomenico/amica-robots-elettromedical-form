'use strict';

const config = require('./config');

const ISO_8601_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,6})?)?(Z|[+-]\d{2}:?\d{2})$/;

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
    body.measurements.forEach((m, i) => {
      const idx = i + 1;
      if (!m || typeof m !== 'object' || Array.isArray(m)) {
        errors.push(`Misurazione #${idx}: oggetto non valido`);
        return;
      }
      if (typeof m.type !== 'string' || !m.type.trim()) {
        errors.push(`Misurazione #${idx}: type obbligatorio`);
      }
      if (!isIsoDate(m.timestamp)) {
        errors.push(`Misurazione #${idx}: timestamp deve essere una data ISO 8601`);
      }
      if (!Array.isArray(m.values) || m.values.length === 0) {
        errors.push(`Misurazione #${idx}: values deve contenere almeno un parametro`);
      } else {
        m.values.forEach((v, j) => {
          if (!v || typeof v !== 'object' || Array.isArray(v)) {
            errors.push(`Misurazione #${idx}, valore #${j + 1}: oggetto non valido`);
            return;
          }
          if (typeof v.name !== 'string' || !v.name.trim()) {
            errors.push(`Misurazione #${idx}, valore #${j + 1}: name obbligatorio`);
          }
          if (typeof v.value !== 'number' || !Number.isFinite(v.value)) {
            errors.push(`Misurazione #${idx}, valore "${v.name || j + 1}": deve essere un numero`);
          }
          if (v.unit !== undefined && typeof v.unit !== 'string') {
            errors.push(`Misurazione #${idx}, valore "${v.name || j + 1}": unit deve essere una stringa`);
          }
        });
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
