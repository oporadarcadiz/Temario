#!/usr/bin/env node
/**
 * Importación incremental de explicaciones F1 (Aula 2) desde CSV.
 *
 * - Integra SOLO filas con ESTADO=VALIDADA (o APROBADA si se indica).
 * - No modifica preguntas/respuestas del banco.
 * - Vincula por ID_PREGUNTA (pregunta_uid). Sin duplicados: upsert por PK.
 * - Requiere variables de entorno: SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY.
 *
 * Uso:
 *   node operacion-aula2-privado/scripts/importar_explicaciones_f1.mjs --csv ruta.csv --dry-run
 *   node operacion-aula2-privado/scripts/importar_explicaciones_f1.mjs --csv ruta.csv
 *
 * CSV esperado (cabeceras): ID_PREGUNTA,EXPLICACION,REFERENCIA_NORMATIVA,ID_EXPLICACION,ESTADO
 */
import fs from 'node:fs';

const args = process.argv.slice(2);
const getArg = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };
const has = (name) => args.includes(name);
const csvPath = getArg('--csv');
const dryRun = has('--dry-run');
const allowAprobada = has('--include-aprobada');
const url = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const key = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

if (!csvPath) {
  console.error('Falta --csv <ruta>');
  process.exit(2);
}

function parseCsv(text) {
  // Parser CSV simple con comillas dobles y separador coma o punto y coma.
  const sep = (text.split(/\r?\n/, 1)[0] || '').includes(';') && !(text.split(/\r?\n/, 1)[0] || '').includes(',') ? ';' : ',';
  const rows = [];
  let row = []; let field = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') q = false;
      else field += c;
    } else {
      if (c === '"') q = true;
      else if (c === sep) { row.push(field); field = ''; }
      else if (c === '\n') { row.push(field.replace(/\r$/, '')); rows.push(row); row = []; field = ''; }
      else field += c;
    }
  }
  if (field.length || row.length) { row.push(field.replace(/\r$/, '')); rows.push(row); }
  const [header, ...data] = rows.filter(r => r.some(c => String(c).trim() !== ''));
  const cols = (header || []).map(h => String(h || '').trim());
  return data.map(r => Object.fromEntries(cols.map((c, i) => [c, String(r[i] ?? '').trim()])));
}

function normEstado(v) { return String(v || '').trim().toUpperCase(); }

const raw = fs.readFileSync(csvPath, 'utf8');
const rows = parseCsv(raw);
const estadosPermitidos = new Set(['VALIDADA', ...(allowAprobada ? ['APROBADA'] : [])]);

const seen = new Set();
const validas = [];
const rechazadas = [];
for (const r of rows) {
  const preguntaUid = String(r.ID_PREGUNTA || r.pregunta_uid || '').trim();
  const explicacion = String(r.EXPLICACION || r.explicacion || '').trim();
  const referencia = String(r.REFERENCIA_NORMATIVA || r.referencia_normativa || '').trim();
  const urlOficial = String(r.URL_OFICIAL || r.url_oficial || '').trim();
  const idExp = String(r.ID_EXPLICACION || r.id_explicacion || '').trim();
  const estado = normEstado(r.ESTADO || r.estado);
  if (!estadosPermitidos.has(estado)) { rechazadas.push({ preguntaUid, motivo: `estado=${estado || '(vacío)'}` }); continue; }
  if (!preguntaUid) { rechazadas.push({ preguntaUid, motivo: 'sin ID_PREGUNTA' }); continue; }
  if (!explicacion) { rechazadas.push({ preguntaUid, motivo: 'sin EXPLICACION' }); continue; }
  if (!idExp) { rechazadas.push({ preguntaUid, motivo: 'sin ID_EXPLICACION' }); continue; }
  if (seen.has(preguntaUid)) { rechazadas.push({ preguntaUid, motivo: 'duplicado en CSV (se conserva la primera)' }); continue; }
  seen.add(preguntaUid);
  validas.push({
    pregunta_uid: preguntaUid,
    explicacion,
    referencia_normativa: referencia || null,
    url_oficial: urlOficial || null,
    id_explicacion: idExp,
    estado,
    updated_at: new Date().toISOString(),
  });
}

console.log(JSON.stringify({
  csv: csvPath,
  filasCsv: rows.length,
  validas: validas.length,
  rechazadas: rechazadas.length,
  porMotivo: rechazadas.reduce((a, r) => { a[r.motivo] = (a[r.motivo] || 0) + 1; return a; }, {}),
}, null, 2));

if (dryRun) {
  console.log('DRY RUN: no se ha escrito en Supabase.');
  process.exit(0);
}

if (!url || !key) {
  console.error('Faltan SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en el entorno.');
  process.exit(2);
}

async function upsertBatch(batch) {
  const res = await fetch(`${url}/rest/v1/aula2_explicaciones_f1?on_conflict=pregunta_uid`, {
    method: 'POST',
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates,return=minimal',
    },
    body: JSON.stringify(batch),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Supabase ${res.status}: ${text.slice(0, 300)}`);
}

let ok = 0;
for (let i = 0; i < validas.length; i += 100) {
  const batch = validas.slice(i, i + 100);
  await upsertBatch(batch);
  ok += batch.length;
  console.log(`Upsert ${ok}/${validas.length}`);
}

console.log(`Importación completada: ${ok} filas VALIDADA upsertadas (sin tocar banco de preguntas).`);
