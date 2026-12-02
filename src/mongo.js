'use strict';

const { MongoClient } = require('mongodb');
const config = require('./config');

const CF_RE = /^[A-Z]{6}[0-9A-Z]{2}[A-Z][0-9A-Z]{2}[A-Z][0-9A-Z]{3}[A-Z]$/i;

const PATIENT_ID_CANDIDATES = [
  'fiscal_code',
  'tax_code',
  'codice_fiscale',
  'patient_id',
  'cf',
  'tax_id',
  'ssn',
  'national_id',
  'code',
  'identifier',
  'external_id',
];

let clientPromise = null;

function isMongoConfigured() {
  return Boolean(config.mongoUri);
}

async function getClient() {
  if (!config.mongoUri) {
    const err = new Error('MONGODB_URI non configurata sul server');
    err.status = 500;
    throw err;
  }
  if (!clientPromise) {
    const client = new MongoClient(config.mongoUri, {
      serverSelectionTimeoutMS: config.mongoTimeoutMs,
      connectTimeoutMS: config.mongoTimeoutMs,
    });
    clientPromise = client.connect().catch((err) => {
      clientPromise = null;
      throw err;
    });
  }
  return clientPromise;
}

async function closeMongo() {
  if (!clientPromise) return;
  const pending = clientPromise;
  clientPromise = null;
  try {
    const client = await pending;
    await client.close();
  } catch {
    // ignore shutdown errors
  }
}

function strVal(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'string') return v.trim();
  if (typeof v === 'number') return String(v);
  return '';
}

function extractPatientId(doc) {
  if (config.mongoPatientIdField) {
    const explicit = strVal(doc[config.mongoPatientIdField]);
    if (explicit) return explicit;
  }

  for (const key of PATIENT_ID_CANDIDATES) {
    const val = strVal(doc[key]);
    if (val) return val;
  }

  for (const [k, v] of Object.entries(doc)) {
    if (k === '_id' || typeof v !== 'string') continue;
    const trimmed = v.trim();
    if (trimmed.length === 16 && CF_RE.test(trimmed)) return trimmed;
  }

  if (doc.id !== undefined && doc.id !== null) return strVal(doc.id);
  if (doc._id !== undefined && doc._id !== null) return String(doc._id);
  return '';
}

function extractPatientName(doc) {
  if (config.mongoPatientNameFields.length > 0) {
    const parts = config.mongoPatientNameFields.map((f) => strVal(doc[f])).filter(Boolean);
    if (parts.length) return parts.join(' ');
  }

  const pairs = [
    ['last_name', 'first_name'],
    ['surname', 'name'],
    ['cognome', 'nome'],
    ['family_name', 'given_name'],
  ];
  for (const [a, b] of pairs) {
    const va = strVal(doc[a]);
    const vb = strVal(doc[b]);
    if (va || vb) return [va, vb].filter(Boolean).join(' ');
  }

  for (const k of ['full_name', 'display_name', 'name', 'nome']) {
    const v = strVal(doc[k]);
    if (v) return v;
  }

  return '';
}

function normalizePatient(doc) {
  if (!doc || typeof doc !== 'object') return null;
  const id = extractPatientId(doc);
  if (!id) return null;
  const name = extractPatientName(doc);
  const label = name && name.toLowerCase() !== id.toLowerCase() ? `${name} (${id})` : id;
  return { id, name, label };
}

async function listPatients() {
  const client = await getClient();
  const col = client.db(config.mongoPatientsDb).collection(config.mongoPatientsCollection);
  const docs = await col.find({}).limit(2000).toArray();

  const seen = new Map();
  for (const doc of docs) {
    const p = normalizePatient(doc);
    if (p && !seen.has(p.id)) seen.set(p.id, p);
  }

  return Array.from(seen.values()).sort((a, b) =>
    a.label.localeCompare(b.label, 'it', { sensitivity: 'base' })
  );
}

module.exports = {
  isMongoConfigured,
  listPatients,
  normalizePatient,
  closeMongo,
};
