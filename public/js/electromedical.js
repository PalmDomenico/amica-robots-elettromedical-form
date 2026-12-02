(function () {
  'use strict';

  const STORAGE_DRAFT = 'amica_em_draft_v2';
  const STORAGE_HISTORY = 'amica_em_history_v1';

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const pad = (n) => String(n).padStart(2, '0');
  const uid = () => Math.random().toString(36).slice(2, 10);

  function dateToLocal(d) {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }
  function localToDate(s) {
    if (!s) return null;
    const d = new Date(s.length === 16 ? s + ':00' : s);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  function localToIso(s) {
    const d = localToDate(s);
    return d ? d.toISOString().replace(/\.\d{3}Z$/, 'Z') : '';
  }
  function isoToLocal(iso) {
    if (!iso) return '';
    const raw = typeof iso === 'object' && iso.$date ? iso.$date : iso;
    const d = new Date(raw);
    return Number.isNaN(d.getTime()) ? '' : dateToLocal(d);
  }
  const nowLocal = () => dateToLocal(new Date());
  function addSecondsLocal(s, sec) {
    const d = localToDate(s) || new Date();
    return dateToLocal(new Date(d.getTime() + sec * 1000));
  }

  // ------------------------------------------------------------------
  // Schemi misurazioni (POST /api/measurements) con range fisiologici
  // ------------------------------------------------------------------
  const SCHEMAS = {
    BLOOD_PRESSURE: {
      label: 'Pressione arteriosa',
      badge: 'BLOOD_PRESSURE',
      cls: 'em-bp',
      fields: [
        { name: 'SYSTOLIC', label: 'Sistolica (Massima)', unit: 'mmHg', required: true, step: '1', min: 40, max: 300, placeholder: 'es. 125' },
        { name: 'DIASTOLIC', label: 'Diastolica (Minima)', unit: 'mmHg', required: true, step: '1', min: 20, max: 200, placeholder: 'es. 78' },
        { name: 'HEART_RATE', label: 'Frequenza cardiaca', unit: 'bpm', required: false, step: '1', min: 20, max: 250, placeholder: 'opz. es. 72' },
      ],
    },
    OXIMETRY: {
      label: 'Ossimetria',
      badge: 'OXIMETRY',
      cls: 'em-oxi',
      fields: [
        { name: 'SPO2', label: 'Saturazione (SpO2)', unit: '%', required: true, step: '1', min: 50, max: 100, placeholder: 'es. 98' },
        { name: 'HEART_RATE', label: 'Frequenza cardiaca', unit: 'bpm', required: true, step: '1', min: 20, max: 250, placeholder: 'es. 74' },
        { name: 'PI', label: 'Indice di perfusione (PI)', unit: '%', required: false, step: '0.1', min: 0, max: 30, placeholder: 'opz. es. 3.5' },
      ],
    },
    HEART_RATE: {
      label: 'Frequenza cardiaca',
      badge: 'HEART_RATE',
      cls: 'em-hr',
      fields: [
        { name: 'HEART_RATE', label: 'Frequenza cardiaca', unit: 'bpm', required: true, step: '1', min: 20, max: 250, placeholder: 'es. 72' },
      ],
    },
    BLOOD_SUGAR: {
      label: 'Glicemia',
      badge: 'BLOOD_SUGAR',
      cls: 'em-bs',
      fields: [
        { name: 'BLOOD_SUGAR', label: 'Glicemia', unit: 'mg/dL', required: true, step: '1', min: 10, max: 700, placeholder: 'es. 115' },
      ],
    },
    TEMPERATURE: {
      label: 'Temperatura corporea',
      badge: 'TEMPERATURE',
      cls: 'em-temp',
      fields: [
        { name: 'TEMPERATURE', label: 'Temperatura', unit: '°C', required: true, step: '0.1', min: 30, max: 45, placeholder: 'es. 36.5' },
      ],
    },
    BODY_COMPOSITION: {
      label: 'Composizione corporea / Peso',
      badge: 'BODY_COMPOSITION',
      cls: 'em-bc',
      fields: [
        { name: 'WEIGHT', label: 'Peso', unit: 'Kg', required: true, step: '0.1', min: 10, max: 350, placeholder: 'es. 76.4' },
      ],
      optionalFields: [
        { name: 'BFP', label: 'Massa grassa (BFP)', unit: '%', step: '0.1', min: 0, max: 80, placeholder: 'es. 27.5' },
        { name: 'SMP', label: 'Massa muscolare % (SMP)', unit: '%', step: '0.1', min: 0, max: 80, placeholder: 'es. 30.2' },
        { name: 'SMM', label: 'Massa muscolare Kg (SMM)', unit: 'Kg', step: '0.1', min: 0, max: 150, placeholder: 'es. 27.5' },
        { name: 'VFR', label: 'Grasso viscerale (VFR)', unit: '', step: '1', min: 0, max: 60, placeholder: 'es. 9' },
        { name: 'BMI', label: 'BMI', unit: '', step: '0.1', min: 5, max: 100, placeholder: 'es. 25.4' },
        { name: 'BMR', label: 'Metabolismo basale (BMR)', unit: 'kcal', step: '1', min: 0, max: 6000, placeholder: 'es. 1680' },
        { name: 'FM', label: 'Fat Mass (FM)', unit: 'Kg', step: '0.1', min: 0, max: 250, placeholder: 'es. 20.1' },
        { name: 'FFM', label: 'Fat-Free Mass (FFM)', unit: 'Kg', step: '0.1', min: 0, max: 200, placeholder: 'es. 55.0' },
        { name: 'SLMP', label: 'Soft Lean Mass % (SLMP)', unit: '%', step: '0.1', min: 0, max: 100, placeholder: 'es. 68.0' },
      ],
    },
  };

  const TYPE_ALIASES = {
    OXYMETRY: 'OXIMETRY',
    GLUCOSE: 'BLOOD_SUGAR',
  };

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

  function canonicalType(t) {
    const up = String(t || '').trim().toUpperCase();
    return TYPE_ALIASES[up] || up;
  }

  function nextAvailableTimestamp(type, baseTs) {
    let ts = baseTs || nowLocal();
    if (!state || !Array.isArray(state.measurements)) return ts;
    const targetType = canonicalType(type);
    if (!targetType || targetType === '__CUSTOM') return ts;
    for (let guard = 0; guard < 120; guard++) {
      const sec = Math.floor((localToDate(ts)?.getTime() || 0) / 1000);
      const clash = state.measurements.some((m) => {
        const mType = canonicalType(SCHEMAS[m.type] ? m.type : m.customType);
        const mSec = Math.floor((localToDate(m.timestamp)?.getTime() || 0) / 1000);
        return mType === targetType && mSec === sec;
      });
      if (!clash) break;
      ts = addSecondsLocal(ts, 60);
    }
    return ts;
  }

  function makeMeasurement(type, presetValues, timestamp) {
    const isKnown = Boolean(SCHEMAS[type]);
    const valuesMap = {};
    if (isKnown) {
      const schema = SCHEMAS[type];
      schema.fields.forEach((f) => {
        valuesMap[f.name] = presetValues && presetValues[f.name] !== undefined ? String(presetValues[f.name]) : '';
      });
      if (schema.optionalFields) {
        schema.optionalFields.forEach((f) => {
          valuesMap[f.name] = presetValues && presetValues[f.name] !== undefined ? String(presetValues[f.name]) : '';
        });
      }
      return {
        id: uid(),
        type,
        customType: '',
        timestamp: timestamp || nowLocal(),
        values: valuesMap,
        customValues: [],
        showOptional: Boolean(
          schema.optionalFields &&
            schema.optionalFields.some((f) => presetValues && presetValues[f.name] !== undefined && presetValues[f.name] !== '')
        ),
      };
    }

    return {
      id: uid(),
      type: '__CUSTOM',
      customType: type === '__CUSTOM' ? '' : String(type || ''),
      timestamp: timestamp || nowLocal(),
      values: {},
      customValues: Array.isArray(presetValues) && presetValues.length
        ? presetValues.map((v) => ({
            id: uid(),
            name: String(v.name || ''),
            value: v.value !== undefined && v.value !== null ? String(v.value) : '',
            unit: String(v.unit || ''),
          }))
        : [{ id: uid(), name: '', value: '', unit: '' }],
      showOptional: false,
    };
  }

  function emptyDoc() {
    return {
      documentType: 'ECG',
      documentTitle: '',
      documentFilename: '',
      documentMime: 'application/pdf',
      creationDateTime: nowLocal(),
      base64: '',
      fileSize: 0,
    };
  }

  function emptyState() {
    return {
      mode: 'measurements', // 'measurements' | 'documents'
      patientId: '',
      measurements: [makeMeasurement('BLOOD_PRESSURE')],
      doc: emptyDoc(),
    };
  }

  function loadDraft() {
    try {
      const raw = localStorage.getItem(STORAGE_DRAFT);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return null;
      const s = Object.assign(emptyState(), parsed);
      if (!Array.isArray(s.measurements) || !s.measurements.length) {
        s.measurements = [makeMeasurement('BLOOD_PRESSURE')];
      }
      // Non persistiamo base64 di file grandi in localStorage
      s.doc = Object.assign(emptyDoc(), parsed.doc || {}, { base64: '', fileSize: 0 });
      return s;
    } catch {
      return null;
    }
  }

  let state = loadDraft() || emptyState();
  let saveTimer;
  function saveDraft() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try {
        const snapshot = {
          mode: state.mode,
          patientId: state.patientId,
          measurements: state.measurements,
          doc: Object.assign({}, state.doc, { base64: '', fileSize: 0 }),
        };
        localStorage.setItem(STORAGE_DRAFT, JSON.stringify(snapshot));
      } catch { /* quota */ }
    }, 250);
  }

  // ------------------------------------------------------------------
  // Costruzione payload API & validazione
  // ------------------------------------------------------------------
  function parseNum(raw) {
    if (raw === '' || raw === null || raw === undefined) return null;
    const normalized = String(raw).trim().replace(',', '.');
    if (!normalized) return null;
    const n = Number(normalized);
    return Number.isFinite(n) ? n : NaN;
  }

  function buildMeasurementsBody() {
    const measurements = state.measurements.map((m) => {
      const schema = SCHEMAS[m.type];
      const outType = schema ? m.type : (m.customType || '').trim();
      const values = [];

      if (schema) {
        const allFields = schema.fields.concat(schema.optionalFields || []);
        allFields.forEach((f) => {
          const raw = m.values ? m.values[f.name] : '';
          const n = parseNum(raw);
          if (n !== null && !Number.isNaN(n)) {
            values.push({ name: f.name, value: n, unit: f.unit });
          }
        });
      } else {
        (m.customValues || []).forEach((cv) => {
          const n = parseNum(cv.value);
          if ((cv.name || '').trim() && n !== null && !Number.isNaN(n)) {
            values.push({ name: cv.name.trim(), value: n, unit: (cv.unit || '').trim() });
          }
        });
      }

      return {
        type: outType,
        timestamp: localToIso(m.timestamp),
        values,
      };
    });

    return {
      patient_id: (state.patientId || '').trim(),
      measurements,
    };
  }

  const EXT_MIMES = {
    pdf: 'application/pdf',
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    webp: 'image/webp',
    gif: 'image/gif',
    bmp: 'image/bmp',
    tif: 'image/tiff',
    tiff: 'image/tiff',
    txt: 'text/plain',
    xml: 'application/xml',
    json: 'application/json',
  };

  function inferMime(filename, browserMime) {
    if (browserMime && String(browserMime).trim()) return String(browserMime).trim();
    const m = String(filename || '').toLowerCase().match(/\.([a-z0-9]+)$/);
    return (m && EXT_MIMES[m[1]]) || 'application/pdf';
  }

  function buildDocumentBody(truncateBase64) {
    const d = state.doc;
    const b64 = d.base64 || '';
    const displayData = truncateBase64 && b64.length > 80
      ? `${b64.slice(0, 60)}… (${b64.length} caratteri Base64)`
      : b64;
    const filename = (d.documentFilename || '').trim();
    const mime = inferMime(filename, d.documentMime);
    return {
      document: {
        patient_id: (state.patientId || '').trim(),
        header: {
          document_type: (d.documentType || '').trim(),
          document_content_presentation: mime,
          document_filename: filename,
          document_title: (d.documentTitle || '').trim(),
          creation_date_time: localToIso(d.creationDateTime),
        },
        observation: {
          encoding_datatype: 'text/plain',
          encoding: 'Base64',
          data: displayData,
        },
      },
    };
  }

  function validateMeasurements(body) {
    const issues = [];
    const invalidFields = new Set(); // chiavi `${m.id}:${fieldName}` o `${m.id}:__ts`
    const err = (msg, key) => {
      issues.push({ level: 'error', msg });
      if (key) invalidFields.add(key);
    };
    const warn = (msg) => issues.push({ level: 'warn', msg });

    if (!body.patient_id) {
      err('Seleziona un paziente (patient_id obbligatorio)');
    } else if (window.AmicaPatients && window.AmicaPatients.getList().length > 0 && !window.AmicaPatients.findById(body.patient_id)) {
      warn(`"${body.patient_id}" non risulta nella lista attuale di amica-patients.patients_patient`);
    }

    if (!state.measurements.length) {
      err('Aggiungi almeno una misurazione');
    }

    const seenTypeTs = new Map();
    const futureLimitMs = Date.now() + 5 * 60 * 1000;

    state.measurements.forEach((m, i) => {
      const idx = i + 1;
      const schema = SCHEMAS[m.type];
      const built = body.measurements[i];
      const title = schema ? schema.label : (m.customType || 'Personalizzata');

      if (!built.type) err(`Misurazione #${idx}: tipo obbligatorio`);
      if (!built.timestamp) {
        err(`Misurazione #${idx} (${title}): data/ora obbligatoria`, `${m.id}:__ts`);
      } else {
        const ms = Date.parse(built.timestamp);
        if (ms > futureLimitMs) {
          warn(`Misurazione #${idx} (${title}): la data/ora inserita è nel futuro`);
        }
        if (built.type) {
          const dupKey = `${canonicalType(built.type)}@${Math.floor(ms / 1000)}`;
          if (seenTypeTs.has(dupKey)) {
            const prev = seenTypeTs.get(dupKey);
            err(
              `Misurazione #${idx} (${title}): non puoi inserire due rilevazioni dello stesso tipo alla stessa data/ora (uguale alla #${prev.idx})`,
              `${m.id}:__ts`
            );
            invalidFields.add(`${prev.id}:__ts`);
          } else {
            seenTypeTs.set(dupKey, { idx, id: m.id });
          }
        }
      }

      if (schema) {
        const checkField = (f) => {
          const raw = m.values ? m.values[f.name] : '';
          const n = parseNum(raw);
          if (f.required && n === null) {
            err(`Misurazione #${idx} (${title}): ${f.label} obbligatorio`, `${m.id}:${f.name}`);
          } else if (Number.isNaN(n)) {
            err(`Misurazione #${idx} (${title}): ${f.label} deve essere un numero`, `${m.id}:${f.name}`);
          } else if (n !== null) {
            if ((f.min !== undefined && n < f.min) || (f.max !== undefined && n > f.max)) {
              const u = f.unit ? ` ${f.unit}` : '';
              err(
                `Misurazione #${idx} (${title}): ${f.label} (${n}${u}) fuori range realistico (${f.min}–${f.max}${u})`,
                `${m.id}:${f.name}`
              );
            }
          }
          return n;
        };

        const vals = {};
        schema.fields.forEach((f) => { vals[f.name] = checkField(f); });
        (schema.optionalFields || []).forEach((f) => { vals[f.name] = checkField(f); });

        if (
          m.type === 'BLOOD_PRESSURE' &&
          vals.SYSTOLIC !== null && !Number.isNaN(vals.SYSTOLIC) &&
          vals.DIASTOLIC !== null && !Number.isNaN(vals.DIASTOLIC) &&
          vals.SYSTOLIC <= vals.DIASTOLIC
        ) {
          err(
            `Misurazione #${idx} (${title}): la Sistolica (${vals.SYSTOLIC}) deve essere maggiore della Diastolica (${vals.DIASTOLIC})`,
            `${m.id}:SYSTOLIC`
          );
          invalidFields.add(`${m.id}:DIASTOLIC`);
        }
      } else {
        let validCount = 0;
        const customMap = {};
        (m.customValues || []).forEach((cv, j) => {
          const hasAny = (cv.name || '').trim() || String(cv.value || '').trim();
          if (!hasAny) return;
          const n = parseNum(cv.value);
          const nm = (cv.name || '').trim();
          if (!nm) {
            err(`Misurazione #${idx}, parametro #${j + 1}: nome obbligatorio`);
          } else if (n === null || Number.isNaN(n)) {
            err(`Misurazione #${idx}, parametro "${nm}": valore numerico non valido`);
          } else {
            const rule = VALUE_RANGES[nm.toUpperCase()];
            if (rule && (n < rule.min || n > rule.max)) {
              const u = rule.unit ? ` ${rule.unit}` : '';
              err(`Misurazione #${idx}: ${rule.label} (${n}${u}) fuori range realistico (${rule.min}–${rule.max}${u})`);
            }
            customMap[nm.toUpperCase()] = n;
            validCount += 1;
          }
        });
        if (customMap.SYSTOLIC !== undefined && customMap.DIASTOLIC !== undefined && customMap.SYSTOLIC <= customMap.DIASTOLIC) {
          err(`Misurazione #${idx}: la Sistolica (${customMap.SYSTOLIC}) deve essere maggiore della Diastolica (${customMap.DIASTOLIC})`);
        }
        if (!validCount) err(`Misurazione #${idx} (${title}): inserisci almeno un parametro numerico`);
      }
    });

    return { issues, invalidFields };
  }

  function validateDocument(body) {
    const issues = [];
    const err = (msg) => issues.push({ level: 'error', msg });
    const warn = (msg) => issues.push({ level: 'warn', msg });

    const d = body.document;
    if (!d.patient_id) {
      err('Seleziona un paziente (patient_id obbligatorio)');
    } else if (window.AmicaPatients && window.AmicaPatients.getList().length > 0 && !window.AmicaPatients.findById(d.patient_id)) {
      warn(`"${d.patient_id}" non risulta nella lista attuale di amica-patients.patients_patient`);
    }

    if (!d.header.document_type) err('Tipo documento obbligatorio');
    if (!d.header.document_title) err('Titolo documento obbligatorio');
    if (!d.header.document_filename) err('Nome file obbligatorio');
    if (!d.header.creation_date_time) err('Data e ora creazione obbligatoria');
    if (!state.doc.base64) err('Carica un file da allegare');

    return issues;
  }

  // ------------------------------------------------------------------
  // Rendering
  // ------------------------------------------------------------------
  let pickerHandle = null;

  function renderHeader() {
    if (pickerHandle) pickerHandle.sync();

    const isDocs = state.mode === 'documents';
    $$('[data-em-mode]').forEach((btn) => {
      const active = btn.dataset.emMode === state.mode;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    const measPanel = $('#em-mode-measurements');
    const docsPanel = $('#em-mode-documents');
    if (measPanel) measPanel.hidden = isDocs;
    if (docsPanel) docsPanel.hidden = !isDocs;

    const tplSel = $('#em-template-select');
    if (tplSel) tplSel.hidden = isDocs;
    const countEl = $('#em-count');
    if (countEl) countEl.hidden = isDocs;

    const titleEl = $('#em-section-title');
    if (titleEl) titleEl.textContent = isDocs ? 'Documento allegato' : 'Misurazioni';
    const epEl = $('#em-section-endpoint');
    if (epEl) epEl.textContent = isDocs ? '(/api/documents)' : '(/api/measurements)';
    const infoEl = $('#em-endpoint-info');
    if (infoEl) {
      infoEl.innerHTML = isDocs
        ? 'Endpoint API: <code>POST /api/documents</code>'
        : 'Endpoint API: <code>POST /api/measurements</code>';
    }
    const sendBtn = $('#em-send-btn');
    if (sendBtn && !sending) {
      sendBtn.textContent = isDocs ? 'Invia documento ad Amica' : 'Invia misure ad Amica';
    }

    // Sincronizza campi documento
    const d = state.doc;
    const setVal = (sel, v) => { const el = $(sel); if (el && el.value !== v) el.value = v; };
    setVal('#em-doc-type', d.documentType || '');
    setVal('#em-doc-title', d.documentTitle || '');
    setVal('#em-doc-filename', d.documentFilename || '');
    setVal('#em-doc-ts', d.creationDateTime || '');
    const fileInfo = $('#em-doc-file-info');
    if (fileInfo) {
      if (d.base64) {
        const kb = Math.max(1, Math.round((d.fileSize || (d.base64.length * 3) / 4) / 1024));
        const mime = inferMime(d.documentFilename, d.documentMime);
        fileInfo.textContent = `File pronto: ${d.documentFilename} (~${kb} KB · ${mime})`;
      } else {
        fileInfo.textContent = 'Nessun file selezionato (PDF o immagine).';
      }
    }
  }

  function toolButton(label, title, action, disabled) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'icon-btn' + (action === 'delete' ? ' icon-danger' : '');
    b.textContent = label;
    b.title = title;
    b.setAttribute('aria-label', title);
    b.dataset.emAction = action;
    b.disabled = !!disabled;
    return b;
  }

  function createNumericField(field, value, fieldKey, onInput) {
    const wrap = document.createElement('label');
    wrap.className = 'field';

    const span = document.createElement('span');
    span.textContent = field.label + ' ';
    if (field.required) {
      const req = document.createElement('em');
      req.className = 'req';
      req.textContent = '*';
      span.appendChild(req);
    }

    const group = document.createElement('div');
    group.className = 'input-group';

    const input = document.createElement('input');
    input.type = 'number';
    input.step = field.step || 'any';
    if (field.min !== undefined) input.min = String(field.min);
    if (field.max !== undefined) input.max = String(field.max);
    input.dataset.vkey = fieldKey;
    input.inputMode = 'decimal';
    input.placeholder = field.placeholder || '';
    input.value = value !== undefined && value !== null ? String(value) : '';
    input.addEventListener('input', () => onInput(input.value));
    group.appendChild(input);

    if (field.unit) {
      const unit = document.createElement('span');
      unit.className = 'input-suffix';
      unit.textContent = field.unit;
      group.appendChild(unit);
    }

    wrap.append(span, group);
    return wrap;
  }

  function renderMeasurements() {
    const root = $('#em-blocks');
    if (!root) return;
    root.textContent = '';

    state.measurements.forEach((m, i) => {
      const schema = SCHEMAS[m.type];
      const card = document.createElement('div');
      card.className = 'block em-block ' + (schema ? schema.cls : 'em-custom');
      card.dataset.id = m.id;

      const head = document.createElement('div');
      head.className = 'block-head';

      const titleWrap = document.createElement('div');
      titleWrap.className = 'block-title em-block-title';
      const titleText = document.createElement('span');
      titleText.textContent = `#${i + 1} · ${schema ? schema.label : 'Misurazione personalizzata'}`;
      const typeBadge = document.createElement('span');
      typeBadge.className = 'role ' + (schema ? schema.cls : '');
      typeBadge.textContent = schema ? schema.badge : (m.customType || 'CUSTOM');
      titleWrap.append(titleText, typeBadge);

      const tools = document.createElement('div');
      tools.className = 'block-tools';
      tools.append(
        toolButton('↑', 'Sposta su', 'up', i === 0),
        toolButton('↓', 'Sposta giù', 'down', i === state.measurements.length - 1),
        toolButton('⧉', 'Duplica', 'dup', false),
        toolButton('✕', 'Elimina', 'delete', false)
      );
      tools.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-em-action]');
        if (btn) measurementAction(m.id, btn.dataset.emAction);
      });

      head.append(titleWrap, tools);
      card.appendChild(head);

      const body = document.createElement('div');
      body.className = 'part';

      const topRow = document.createElement('div');
      topRow.className = 'grid grid-2';

      if (!schema) {
        const ctField = document.createElement('label');
        ctField.className = 'field';
        const ctLab = document.createElement('span');
        ctLab.innerHTML = 'Tipo misurazione (<code>type</code>) <em class="req">*</em>';
        const ctIn = document.createElement('input');
        ctIn.type = 'text';
        ctIn.placeholder = 'es. ECG o SPIROMETRY';
        ctIn.value = m.customType || '';
        ctIn.addEventListener('input', () => {
          m.customType = ctIn.value;
          typeBadge.textContent = m.customType.trim() || 'CUSTOM';
          changed();
        });
        ctField.append(ctLab, ctIn);
        topRow.appendChild(ctField);
      }

      const tsField = document.createElement('label');
      tsField.className = 'field';
      const tsLab = document.createElement('span');
      tsLab.innerHTML = 'Data e ora rilevazione <em class="req">*</em>';
      const tsGroup = document.createElement('div');
      tsGroup.className = 'input-group';
      const tsIn = document.createElement('input');
      tsIn.type = 'datetime-local';
      tsIn.step = '1';
      tsIn.dataset.vkey = `${m.id}:__ts`;
      tsIn.value = m.timestamp || '';
      tsIn.addEventListener('input', () => {
        m.timestamp = tsIn.value;
        changed();
      });
      const tsNow = document.createElement('button');
      tsNow.type = 'button';
      tsNow.className = 'btn btn-ghost btn-sm';
      tsNow.textContent = 'Adesso';
      tsNow.addEventListener('click', () => {
        const v = nowLocal();
        m.timestamp = v;
        tsIn.value = v;
        changed();
      });
      tsGroup.append(tsIn, tsNow);
      tsField.append(tsLab, tsGroup);
      topRow.appendChild(tsField);

      body.appendChild(topRow);

      if (schema) {
        const grid = document.createElement('div');
        grid.className = schema.fields.length === 1 ? 'grid grid-2' : 'grid grid-3';
        schema.fields.forEach((f) => {
          grid.appendChild(
            createNumericField(f, m.values ? m.values[f.name] : '', `${m.id}:${f.name}`, (val) => {
              if (!m.values) m.values = {};
              m.values[f.name] = val;
              changed();
            })
          );
        });
        body.appendChild(grid);

        if (schema.optionalFields && schema.optionalFields.length) {
          const det = document.createElement('details');
          det.className = 'em-optional-details';
          if (m.showOptional) det.open = true;
          det.addEventListener('toggle', () => {
            m.showOptional = det.open;
            saveDraft();
          });

          const sum = document.createElement('summary');
          sum.className = 'em-optional-summary muted small';
          sum.textContent = 'Parametri avanzati opzionali (BFP, SMP, SMM, VFR, BMI, BMR, FM, FFM, SLMP)';
          det.appendChild(sum);

          const optGrid = document.createElement('div');
          optGrid.className = 'grid grid-3';
          schema.optionalFields.forEach((f) => {
            optGrid.appendChild(
              createNumericField(f, m.values ? m.values[f.name] : '', `${m.id}:${f.name}`, (val) => {
                if (!m.values) m.values = {};
                m.values[f.name] = val;
                changed();
              })
            );
          });
          det.appendChild(optGrid);
          body.appendChild(det);
        }
      } else {
        const customList = document.createElement('div');
        customList.className = 'em-custom-list';
        (m.customValues || []).forEach((cv, j) => {
          const row = document.createElement('div');
          row.className = 'em-custom-row';

          const nIn = document.createElement('input');
          nIn.type = 'text';
          nIn.placeholder = 'Nome (es. SPO2)';
          nIn.value = cv.name || '';
          nIn.addEventListener('input', () => { cv.name = nIn.value; changed(); });

          const vIn = document.createElement('input');
          vIn.type = 'number';
          vIn.step = 'any';
          vIn.placeholder = 'Valore';
          vIn.value = cv.value || '';
          vIn.addEventListener('input', () => { cv.value = vIn.value; changed(); });

          const uIn = document.createElement('input');
          uIn.type = 'text';
          uIn.placeholder = 'Unità (es. %)';
          uIn.value = cv.unit || '';
          uIn.addEventListener('input', () => { cv.unit = uIn.value; changed(); });

          const delBtn = document.createElement('button');
          delBtn.type = 'button';
          delBtn.className = 'icon-btn icon-danger';
          delBtn.textContent = '✕';
          delBtn.title = 'Rimuovi parametro';
          delBtn.disabled = m.customValues.length <= 1;
          delBtn.addEventListener('click', () => {
            m.customValues.splice(j, 1);
            renderMeasurements();
            changed();
          });

          row.append(nIn, vIn, uIn, delBtn);
          customList.appendChild(row);
        });

        const addRowBtn = document.createElement('button');
        addRowBtn.type = 'button';
        addRowBtn.className = 'btn btn-ghost btn-sm';
        addRowBtn.textContent = '+ Aggiungi parametro';
        addRowBtn.addEventListener('click', () => {
          m.customValues.push({ id: uid(), name: '', value: '', unit: '' });
          renderMeasurements();
          changed();
        });

        body.append(customList, addRowBtn);
      }

      card.appendChild(body);
      root.appendChild(card);
    });

    $('#em-blocks-empty').hidden = state.measurements.length > 0;
    $('#em-count').textContent = String(state.measurements.length);
  }

  function measurementAction(id, action) {
    const i = state.measurements.findIndex((m) => m.id === id);
    if (i < 0) return;
    if (action === 'up' && i > 0) {
      [state.measurements[i - 1], state.measurements[i]] = [state.measurements[i], state.measurements[i - 1]];
    } else if (action === 'down' && i < state.measurements.length - 1) {
      [state.measurements[i + 1], state.measurements[i]] = [state.measurements[i], state.measurements[i + 1]];
    } else if (action === 'dup') {
      const copy = JSON.parse(JSON.stringify(state.measurements[i]));
      copy.id = uid();
      copy.timestamp = nextAvailableTimestamp(SCHEMAS[copy.type] ? copy.type : copy.customType, copy.timestamp);
      state.measurements.splice(i + 1, 0, copy);
    } else if (action === 'delete') {
      state.measurements.splice(i, 1);
    }
    renderMeasurements();
    changed();
  }

  let sending = false;

  function renderPreview() {
    const isDocs = state.mode === 'documents';
    const body = isDocs ? buildDocumentBody(false) : buildMeasurementsBody();
    const displayBody = isDocs ? buildDocumentBody(true) : body;
    const validation = isDocs
      ? { issues: validateDocument(body), invalidFields: new Set() }
      : validateMeasurements(body);
    const { issues, invalidFields } = validation;

    // Evidenzia in rosso i campi fuori range o duplicati
    $$('#em-blocks input[data-vkey]').forEach((el) => {
      el.classList.toggle('input-invalid', invalidFields.has(el.dataset.vkey));
    });

    const pre = $('#em-preview');
    if (pre) pre.textContent = JSON.stringify(displayBody, null, 2);

    const list = $('#em-issues');
    if (list) {
      list.textContent = '';
      issues.forEach((it) => {
        const li = document.createElement('li');
        li.className = 'issue issue-' + it.level;
        li.textContent = it.msg;
        list.appendChild(li);
      });
    }
    const sendBtn = $('#em-send-btn');
    if (sendBtn) sendBtn.disabled = issues.some((i) => i.level === 'error') || sending;

    return { body, issues };
  }

  function changed() {
    renderPreview();
    saveDraft();
  }

  function renderAll() {
    const res = $('#em-result');
    if (res) res.hidden = true;
    renderHeader();
    renderMeasurements();
    renderPreview();
  }

  // ------------------------------------------------------------------
  // Esempi pronti (Misure)
  // ------------------------------------------------------------------
  function loadPreset(name) {
    if (!name) return;
    state.mode = 'measurements';
    const ts = nowLocal();
    const next = [];
    switch (name) {
      case 'bp_oxi':
        next.push(
          makeMeasurement('BLOOD_PRESSURE', { SYSTOLIC: 124, DIASTOLIC: 78, HEART_RATE: 72 }, ts),
          makeMeasurement('OXIMETRY', { SPO2: 98, HEART_RATE: 72, PI: 3.4 }, ts)
        );
        break;
      case 'bp':
        next.push(makeMeasurement('BLOOD_PRESSURE', { SYSTOLIC: 128, DIASTOLIC: 80, HEART_RATE: 74 }, ts));
        break;
      case 'oxi':
        next.push(makeMeasurement('OXIMETRY', { SPO2: 97, HEART_RATE: 75, PI: 2.3 }, ts));
        break;
      case 'hr':
        next.push(makeMeasurement('HEART_RATE', { HEART_RATE: 72 }, ts));
        break;
      case 'bs':
        next.push(makeMeasurement('BLOOD_SUGAR', { BLOOD_SUGAR: 118 }, ts));
        break;
      case 'temp':
        next.push(makeMeasurement('TEMPERATURE', { TEMPERATURE: 36.5 }, ts));
        break;
      case 'bc_full':
        next.push(
          makeMeasurement(
            'BODY_COMPOSITION',
            { WEIGHT: 82.5, BFP: 26.4, SMP: 30.7, VFR: 11, BMI: 26.8, BMR: 1700 },
            ts
          )
        );
        break;
      default:
        return;
    }
    state.measurements = next;
    renderAll();
    saveDraft();
  }

  // ------------------------------------------------------------------
  // Import JSON
  // ------------------------------------------------------------------
  function importJson(text) {
    let data = JSON.parse(text);
    if (Array.isArray(data)) data = data[0];
    if (!data || typeof data !== 'object') throw new Error('Oggetto JSON atteso');

    if (data.document && typeof data.document === 'object') {
      const d = data.document;
      const h = d.header || {};
      const o = d.observation || {};
      state.mode = 'documents';
      state.patientId = String(d.patient_id || '').trim();
      state.doc = {
        documentType: String(h.document_type || 'ECG'),
        documentTitle: String(h.document_title || ''),
        documentFilename: String(h.document_filename || ''),
        documentMime: String(h.document_content_presentation || 'application/pdf'),
        creationDateTime: isoToLocal(h.creation_date_time) || nowLocal(),
        base64: String(o.data || o.base_64_encoded_file || ''),
        fileSize: 0,
      };
      return;
    }

    if (!Array.isArray(data.measurements)) {
      throw new Error('Struttura non riconosciuta: servono { patient_id, measurements[] } oppure { document: {...} }');
    }

    state.mode = 'measurements';
    state.patientId = String(data.patient_id || '').trim();
    state.measurements = [];

    data.measurements.forEach((m) => {
      if (!m || typeof m !== 'object') return;
      const rawType = String(m.type || '').trim();
      const mappedType = TYPE_ALIASES[rawType] || rawType;
      const ts = isoToLocal(m.timestamp) || nowLocal();
      const vals = Array.isArray(m.values) ? m.values : [];

      if (SCHEMAS[mappedType]) {
        const map = {};
        vals.forEach((v) => {
          if (!v || !v.name) return;
          let key = String(v.name).trim();
          if (mappedType === 'BLOOD_PRESSURE' && key === 'PULSE') key = 'HEART_RATE';
          if (mappedType === 'TEMPERATURE' && key === 'BODY_TEMPERATURE') key = 'TEMPERATURE';
          if (mappedType === 'BLOOD_SUGAR' && key === 'GLUCOSE') key = 'BLOOD_SUGAR';
          map[key] = v.value;
        });
        state.measurements.push(makeMeasurement(mappedType, map, ts));
      } else {
        state.measurements.push(makeMeasurement(rawType || '__CUSTOM', vals, ts));
      }
    });

    if (!state.measurements.length) state.measurements.push(makeMeasurement('BLOOD_PRESSURE'));
  }

  // ------------------------------------------------------------------
  // Storico locale
  // ------------------------------------------------------------------
  function getHistory() {
    try { return JSON.parse(localStorage.getItem(STORAGE_HISTORY) || '[]'); } catch { return []; }
  }
  function pushHistory(entry) {
    const h = getHistory();
    h.unshift(entry);
    try { localStorage.setItem(STORAGE_HISTORY, JSON.stringify(h.slice(0, 30))); } catch { /* quota */ }
    renderHistory();
  }
  function buildHistorySummaryRows(it) {
    const sent = it.sent;
    if (!sent || typeof sent !== 'object') return [];
    if (sent.document && sent.document.header) {
      const h = sent.document.header;
      return [{
        title: `Documento · ${h.document_type || 'N/D'}`,
        sub: h.creation_date_time ? new Date(h.creation_date_time).toLocaleString('it-IT') : '',
        body: `${h.document_title || ''} — ${h.document_filename || ''} (${h.document_content_presentation || ''})`,
      }];
    }
    if (Array.isArray(sent.measurements)) {
      return sent.measurements.map((m) => {
        const schema = SCHEMAS[m.type];
        const label = schema ? `${schema.label} (${m.type})` : m.type;
        const vals = (m.values || [])
          .map((v) => `${v.name}: ${v.value}${v.unit ? ' ' + v.unit : ''}`)
          .join(' · ');
        return {
          title: label,
          sub: m.timestamp ? new Date(m.timestamp).toLocaleString('it-IT') : '',
          body: vals || '(nessun valore)',
        };
      });
    }
    return [];
  }

  function renderHistory() {
    const h = getHistory();
    const ul = $('#em-history');
    if (!ul) return;
    ul.textContent = '';
    h.forEach((it) => {
      const li = document.createElement('li');
      li.className = (it.ok ? 'ok' : 'ko') + ' clickable';
      li.title = 'Clicca per vedere i dettagli di ciò che è stato inviato';
      const top = document.createElement('div');
      top.className = 'history-top';
      const strong = document.createElement('strong');
      strong.textContent = it.patient_label || it.patient_id;
      const badge = document.createElement('span');
      badge.className = 'badge ' + (it.ok ? 'badge-ok' : 'badge-err');
      badge.textContent = it.ok ? 'OK' : String(it.status || 'ERR');
      top.append(strong, badge);
      const meta = document.createElement('div');
      meta.className = 'muted small';
      meta.textContent = `${it.types} · ${new Date(it.at).toLocaleString('it-IT')}`;
      const hint = document.createElement('div');
      hint.className = 'history-hint';
      hint.textContent = 'Clicca per dettagli ▸';
      li.append(top, meta, hint);
      li.addEventListener('click', () => {
        if (!window.AmicaPatients || !window.AmicaPatients.openHistoryModal) return;
        const canReload = Boolean(it.sent && Array.isArray(it.sent.measurements));
        window.AmicaPatients.openHistoryModal({
          title: it.patient_label || it.patient_id,
          meta: `${it.types} · ${new Date(it.at).toLocaleString('it-IT')}`,
          ok: it.ok,
          statusLabel: it.status,
          summaryRows: buildHistorySummaryRows(it),
          payload: it.sent || null,
          response: it.response,
          onReload: canReload
            ? () => {
                importJson(JSON.stringify(it.sent));
                renderAll();
                saveDraft();
              }
            : null,
        });
      });
      ul.appendChild(li);
    });
    $('#em-history-empty').hidden = h.length > 0;
  }

  // ------------------------------------------------------------------
  // Invio tramite API Elettromedicali
  // ------------------------------------------------------------------
  function showResult(kind, title, detail) {
    const box = $('#em-result');
    box.hidden = false;
    box.className = 'result result-' + kind;
    box.textContent = '';
    const h = document.createElement('strong');
    h.textContent = title;
    box.appendChild(h);
    if (detail !== undefined) {
      const det = document.createElement('details');
      const sum = document.createElement('summary');
      sum.textContent = 'Dettagli risposta API';
      const pre = document.createElement('pre');
      pre.className = 'code';
      pre.textContent = typeof detail === 'string' ? detail : JSON.stringify(detail, null, 2);
      det.append(sum, pre);
      box.appendChild(det);
    }
  }

  async function send() {
    const isDocs = state.mode === 'documents';
    const { body, issues } = renderPreview();
    if (issues.some((i) => i.level === 'error')) return;

    const pid = isDocs ? body.document.patient_id : body.patient_id;
    const matched = window.AmicaPatients ? window.AmicaPatients.findById(pid) : null;
    const patientLabel = matched ? matched.label : pid;
    const summaryLabel = isDocs
      ? `DOC ${body.document.header.document_type} (${body.document.header.document_filename})`
      : body.measurements.map((m) => m.type).join(', ');

    const dlg = $('#confirm-dialog');
    $('#confirm-text').textContent = isDocs
      ? `Inviare il documento "${body.document.header.document_title}" (${body.document.header.document_type}) per ${patientLabel} all'API Elettromedicali (/api/documents)?`
      : `Inviare ${body.measurements.length} misurazione/i (${summaryLabel}) per ${patientLabel} all'API Elettromedicali (/api/measurements)?`;
    dlg.returnValue = '';
    dlg.showModal();
    const choice = await new Promise((resolve) => dlg.addEventListener('close', () => resolve(dlg.returnValue), { once: true }));
    if (choice !== 'ok') return;

    sending = true;
    const btn = $('#em-send-btn');
    btn.disabled = true;
    btn.textContent = 'Invio in corso…';

    try {
      const endpoint = isDocs ? '/api/documents' : '/api/measurements';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify(body),
      });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      const data = await res.json().catch(() => ({}));
      const ok = res.ok && data.ok;
      const sentForHistory = isDocs ? buildDocumentBody(true) : body;
      pushHistory({
        at: Date.now(),
        ok,
        status: data.upstreamStatus || res.status,
        patient_id: pid,
        patient_label: patientLabel,
        types: summaryLabel,
        sent: sentForHistory,
        response: data.response !== undefined ? data.response : data.error || data.details || null,
      });
      if (ok) {
        showResult('ok', isDocs ? 'Documento inviato correttamente ✓' : 'Misurazioni inviate correttamente ✓', data.response);
      } else if (data.details) {
        showResult('err', data.error || 'Dati non validi', data.details.join('\n'));
      } else if (data.upstreamStatus) {
        const msg =
          data.upstreamStatus === 401 || data.upstreamStatus === 403
            ? `Token API elettromedicali rifiutato (${data.upstreamStatus})`
            : `L'API elettromedicali ha risposto con errore ${data.upstreamStatus}`;
        showResult('err', msg, data.response);
      } else {
        showResult('err', data.error || `Errore ${res.status}`);
      }
    } catch (err) {
      showResult('err', 'Errore di rete: ' + err.message);
    } finally {
      sending = false;
      btn.textContent = isDocs ? 'Invia documento ad Amica' : 'Invia misure ad Amica';
      renderPreview();
    }
  }

  // ------------------------------------------------------------------
  // Event binding
  // ------------------------------------------------------------------
  function bind() {
    if (window.AmicaPatients) {
      pickerHandle = window.AmicaPatients.bindCombobox({
        rootEl: $('#em-patient-combobox'),
        inputEl: $('#em-patient-input'),
        listEl: $('#em-patient-list'),
        clearEl: $('#em-patient-clear'),
        refreshEl: $('#em-patients-refresh'),
        statusEl: $('#em-patient-status'),
        getCurrentId: () => state.patientId,
        onChange: (id) => {
          state.patientId = id;
          changed();
        },
      });
    }

    $$('[data-em-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.mode = btn.dataset.emMode === 'documents' ? 'documents' : 'measurements';
        renderHeader();
        changed();
      });
    });

    $$('[data-em-add]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const type = btn.dataset.emAdd;
        const ts = nextAvailableTimestamp(type, nowLocal());
        state.measurements.push(makeMeasurement(type, null, ts));
        renderMeasurements();
        changed();
        const last = $('#em-blocks').lastElementChild;
        if (last) {
          last.scrollIntoView({ behavior: 'smooth', block: 'center' });
          const inp = $('input[type="number"]', last);
          if (inp) inp.focus({ preventScroll: true });
        }
      });
    });

    // Campi sezione Documenti
    const docFileIn = $('#em-doc-file');
    if (docFileIn) {
      docFileIn.addEventListener('change', () => {
        const file = docFileIn.files && docFileIn.files[0];
        if (!file) {
          state.doc.base64 = '';
          state.doc.fileSize = 0;
          renderHeader();
          changed();
          return;
        }
        const reader = new FileReader();
        reader.onload = () => {
          const result = String(reader.result || '');
          const comma = result.indexOf(',');
          state.doc.base64 = comma >= 0 ? result.slice(comma + 1) : result;
          state.doc.fileSize = file.size;
          state.doc.documentFilename = file.name;
          state.doc.documentMime = inferMime(file.name, file.type);
          if (!state.doc.documentTitle) {
            state.doc.documentTitle = file.name.replace(/\.[^.]+$/, '');
          }
          renderHeader();
          changed();
        };
        reader.readAsDataURL(file);
      });
    }

    const bindDocInput = (sel, key) => {
      const el = $(sel);
      if (el) {
        el.addEventListener('input', () => {
          state.doc[key] = el.value;
          if (key === 'documentFilename') state.doc.documentMime = inferMime(el.value, '');
          changed();
        });
      }
    };
    bindDocInput('#em-doc-type', 'documentType');
    bindDocInput('#em-doc-title', 'documentTitle');
    bindDocInput('#em-doc-filename', 'documentFilename');
    bindDocInput('#em-doc-ts', 'creationDateTime');

    const docNowBtn = $('#em-doc-now');
    if (docNowBtn) {
      docNowBtn.addEventListener('click', () => {
        const v = nowLocal();
        state.doc.creationDateTime = v;
        $('#em-doc-ts').value = v;
        changed();
      });
    }

    const presetSel = $('#em-template-select');
    if (presetSel) {
      presetSel.addEventListener('change', () => {
        if (presetSel.value) loadPreset(presetSel.value);
        presetSel.value = '';
      });
    }

    $('#em-reset-btn').addEventListener('click', () => {
      if (!window.confirm('Svuotare i dati elettromedicali inseriti?')) return;
      const keepPatient = state.patientId;
      const keepMode = state.mode;
      state = emptyState();
      state.patientId = keepPatient;
      state.mode = keepMode;
      const fileEl = $('#em-doc-file');
      if (fileEl) fileEl.value = '';
      renderAll();
      saveDraft();
    });

    $('#em-copy-btn').addEventListener('click', async () => {
      try {
        const fullBody = state.mode === 'documents' ? buildDocumentBody(false) : buildMeasurementsBody();
        await navigator.clipboard.writeText(JSON.stringify(fullBody, null, 2));
        $('#em-copy-btn').textContent = 'Copiato!';
      } catch {
        $('#em-copy-btn').textContent = 'Errore';
      }
      setTimeout(() => { $('#em-copy-btn').textContent = 'Copia JSON'; }, 1500);
    });

    $('#em-send-btn').addEventListener('click', send);

    const importDlg = $('#em-import-dialog');
    $('#em-import-btn').addEventListener('click', () => {
      $('#em-import-text').value = '';
      $('#em-import-error').hidden = true;
      importDlg.showModal();
    });
    $('#em-import-confirm').addEventListener('click', (e) => {
      e.preventDefault();
      try {
        importJson($('#em-import-text').value);
        importDlg.close();
        renderAll();
        saveDraft();
      } catch (err) {
        $('#em-import-error').textContent = err.message;
        $('#em-import-error').hidden = false;
      }
    });

    $('#em-clear-history').addEventListener('click', () => {
      localStorage.removeItem(STORAGE_HISTORY);
      renderHistory();
    });
  }

  bind();
  renderAll();
  renderHistory();
})();
