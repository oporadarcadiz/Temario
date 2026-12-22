/**
 * MADRE — puente SERVIDOR-ONLY al Supabase real de Aula 2.
 *
 * - Identidad canónica: auth.users.id (UUID), obtenida validando el JWT de la
 *   autenticación OTP existente de Supabase (`GET /auth/v1/user`).
 * - Autorización: aula2_autorizacion.estado = 'ACTIVA' comprobada en servidor.
 * - Escritura académica: exclusivamente con service_role (nunca desde navegador).
 * - Contrato compartido con F1/F2/F3: crearProgresoAula2.
 * - No crea autenticación ni base de datos. No expone claves al frontend.
 *
 * Uso: crearClienteMadre({url, serviceKey, anonKey, fetchImpl})
 *      crearRepositorioMadre(cliente, catalogo)
 *      crearMadreReal({cliente, catalogo, requireJwt})
 */
import { crearProgresoAula2 } from './progreso-aula2.mjs';

const MODOS_DB = Object.freeze({
  test_tema: 'tests-por-temas',
  test_aleatorio: 'tests-aleatorios',
  simulacro: 'simulacros',
  repaso_errores: 'tests-por-temas'
});
const MODOS_CONTRATO = Object.freeze(Object.fromEntries(Object.entries(MODOS_DB).map(([k, v]) => [v, k])));
const RESULTADO_DB = Object.freeze({ ACIERTO: 'correcta', ERROR: 'incorrecta', BLANCO: 'omitida' });
const RESULTADO_CONTRATO = Object.freeze(Object.fromEntries(Object.entries(RESULTADO_DB).map(([k, v]) => [v, k])));

function fail(status, code, message) {
  return Object.assign(new Error(message), { status, code });
}

/** Cliente REST de servidor. serviceKey jamás se serializa ni se envía al navegador. */
export function crearClienteMadre({ url, serviceKey, anonKey = '', fetchImpl = globalThis.fetch } = {}) {
  if (!url || !serviceKey || typeof fetchImpl !== 'function') {
    throw new Error('MADRE requiere url, serviceKey y fetchImpl en servidor');
  }
  const base = String(url).replace(/\/+$/, '');
  const anon = anonKey || serviceKey;

  async function rest(method, table, { query = '', body, prefer = '' } = {}) {
    const headers = {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      'Content-Type': 'application/json',
      Accept: 'application/json'
    };
    if (prefer) headers.Prefer = prefer;
    const res = await fetchImpl(`${base}/rest/v1/${table}${query}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store'
    });
    const text = await res.text();
    let data = null;
    if (text) {
      try { data = JSON.parse(text); } catch { data = text; }
    }
    if (!res.ok) {
      throw fail(res.status, 'MADRE_REST_ERROR', `Supabase respondió ${res.status} para ${table}`);
    }
    return data;
  }

  async function getUser(jwt) {
    if (typeof jwt !== 'string' || !jwt.trim()) throw fail(401, 'JWT_AUSENTE', 'Sesión no autenticada.');
    const res = await fetchImpl(`${base}/auth/v1/user`, {
      method: 'GET',
      headers: { apikey: anon, Authorization: `Bearer ${jwt}`, Accept: 'application/json' },
      cache: 'no-store'
    });
    if (!res.ok) throw fail(401, 'JWT_NO_VALIDO', 'La sesión OTP no es válida.');
    const data = await res.json();
    if (!data || typeof data.id !== 'string') throw fail(401, 'JWT_SIN_ID', 'La sesión OTP no identifica al usuario.');
    return { userId: data.id, email: data.email || '' };
  }

  async function requireActiva(jwt) {
    const user = await getUser(jwt);
    const rows = await rest('GET', 'aula2_autorizacion', {
      query: `?select=user_id,estado&user_id=eq.${encodeURIComponent(user.userId)}&estado=eq.ACTIVA&limit=1`
    });
    if (!Array.isArray(rows) || rows.length !== 1) {
      throw fail(403, 'NO_AUTORIZADO', 'La cuenta no tiene autorización ACTIVA.');
    }
    return { userId: user.userId, email: user.email };
  }

  return Object.freeze({ rest, getUser, requireActiva, base });
}

/** Repositorio con el contrato usado por crearProgresoAula2 (F1/F2/F3). */
export function crearRepositorioMadre(cliente, catalogo) {
  if (!cliente?.rest || !Array.isArray(catalogo) || !catalogo.length) {
    throw new Error('Repositorio MADRE incompleto');
  }
  const permitidas = new Map(catalogo.map(c => [c.questionId || c.id, Number(c.tema_id)]));

  function attemptFromRows(sesion, intentos) {
    if (!sesion || sesion.estado !== 'FINALIZADA') return null;
    const mode = MODOS_DB[sesion.modo];
    if (!mode) return null;
    const items = intentos
      .filter(i => i.sesion_id === sesion.id)
      .map(i => ({
        questionId: i.pregunta_uid,
        tema_id: Number(i.tema_id),
        resultado: RESULTADO_DB[i.resultado]
      }))
      .filter(i => permitidas.has(i.questionId) && permitidas.get(i.questionId) === i.tema_id && i.resultado);
    if (!items.length || items.length !== intentos.filter(i => i.sesion_id === sesion.id).length) return null;
    return {
      id: sesion.id,
      mode,
      completedAt: new Date(sesion.finalizada_en || sesion.actualizada_en).toISOString(),
      items
    };
  }

  async function sesionesDe(userId, id = null) {
    const extra = id ? `&id=eq.${encodeURIComponent(id)}` : '';
    const sesiones = await cliente.rest('GET', 'aula2_test_sesion', {
      query: `?select=*&user_id=eq.${encodeURIComponent(userId)}&estado=eq.FINALIZADA${extra}&order=finalizada_en.asc`
    });
    if (!sesiones.length) return [];
    const ids = sesiones.map(s => s.id).join(',');
    const intentos = await cliente.rest('GET', 'aula2_test_intento', {
      query: `?select=*&user_id=eq.${encodeURIComponent(userId)}&sesion_id=in.(${ids})&order=respondida_en.asc`
    });
    return sesiones.map(s => attemptFromRows(s, intentos)).filter(Boolean);
  }

  async function marcasDe(userId) {
    return cliente.rest('GET', 'aula2_marcada', {
      query: `?select=pregunta_uid,marcada,version&user_id=eq.${encodeURIComponent(userId)}`
    }).then(rows => rows
      .filter(m => permitidas.has(m.pregunta_uid))
      .map(m => ({ questionId: m.pregunta_uid, marcada: Boolean(m.marcada), version: Number(m.version) })));
  }

  return {
    permitidas,
    async leerSesionServidor(p, id) {
      const attempts = await sesionesDe(p.userId, id);
      const a = attempts[0];
      return a ? { ...a, userId: p.userId, aula: 'aula2-subalterno', finalized: true } : null;
    },
    async insertAttemptIfAbsent(p, intento) {
      // El intento ya fue persistido por el servidor al finalizar; aquí solo se
      // verifica idempotencia. Nunca se aceptan respuestas del navegador.
      const stored = (await sesionesDe(p.userId, intento.id))[0];
      if (!stored) return { status: 'conflict' };
      return { status: JSON.stringify(stored) === JSON.stringify(intento) ? 'duplicate' : 'conflict' };
    },
    async readSnapshot(p, mode) {
      const attempts = (await sesionesDe(p.userId)).filter(a => a.mode === mode);
      return { attempts, marks: await marcasDe(p.userId) };
    },
    async readSnapshotAll(p, modes) {
      const attempts = (await sesionesDe(p.userId)).filter(a => modes.includes(a.mode));
      return { attempts, marks: await marcasDe(p.userId) };
    },
    async setMarkCAS(p, { questionId, marcada, version }) {
      if (version === 0) {
        const previas = await cliente.rest('GET', 'aula2_marcada', {
          query: `?select=pregunta_uid,version&user_id=eq.${encodeURIComponent(p.userId)}&pregunta_uid=eq.${encodeURIComponent(questionId)}&limit=1`
        });
        if (Array.isArray(previas) && previas.length) {
          return { status: 'conflict', version: Number(previas[0].version) };
        }
        const rows = await cliente.rest('POST', 'aula2_marcada', {
          body: { user_id: p.userId, pregunta_uid: questionId, marcada, version: 1 },
          prefer: 'return=representation,resolution=ignore-duplicates'
        });
        if (Array.isArray(rows) && rows.length && Number(rows[0].version) === 1) {
          return { status: 'saved', version: 1 };
        }
        const actual = await marcasDe(p.userId);
        const m = actual.find(x => x.questionId === questionId);
        return { status: 'conflict', version: m ? m.version : undefined };
      }
      const rows = await cliente.rest('PATCH', 'aula2_marcada', {
        query: `?user_id=eq.${encodeURIComponent(p.userId)}&pregunta_uid=eq.${encodeURIComponent(questionId)}&version=eq.${Number(version)}`,
        body: { marcada, version: Number(version) + 1 },
        prefer: 'return=representation'
      });
      if (!Array.isArray(rows) || !rows.length) return { status: 'conflict' };
      return { status: 'saved', version: Number(rows[0].version) };
    },
    async esPreguntaAutorizada(p, questionId) {
      return permitidas.has(questionId);
    },
    async crearSesion(p, input) {
      const modo = MODOS_CONTRATO[input.modo];
      if (!modo) throw fail(400, 'MODO_INVALIDO', 'Modalidad no disponible');
      // Abandonar sesión anterior (conserva historial).
      await cliente.rest('PATCH', 'aula2_test_sesion', {
        query: `?user_id=eq.${encodeURIComponent(p.userId)}&estado=eq.EN_CURSO`,
        body: { estado: 'ABANDONADA', abandonada_en: new Date().toISOString(), motivo_abandono: 'Nueva sesión iniciada' },
        prefer: 'return=minimal'
      });
      const rows = await cliente.rest('POST', 'aula2_test_sesion', {
        body: {
          user_id: p.userId,
          modo,
          modo_correccion: input.modoCorreccion || (modo === 'simulacro' ? 'EXAMEN' : 'GUIADO'),
          estado: 'EN_CURSO',
          temas: input.temas || [],
          procedencia: input.procedencia || 'AMBAS',
          cantidad_solicitada: Number(input.cantidadSolicitada),
          preguntas_uid: input.preguntasUid || []
        },
        prefer: 'return=representation'
      });
      return rows[0];
    },
    async guardarIntento(p, { sesionId, preguntaUid, temaId, procedencia, modo, respuesta, resultado, finalizacionId }) {
      const rows = await cliente.rest('POST', 'aula2_test_intento', {
        body: {
          sesion_id: sesionId,
          user_id: p.userId,
          pregunta_uid: preguntaUid,
          tema_id: Number(temaId),
          procedencia: procedencia || null,
          modo,
          respuesta: respuesta ?? null,
          resultado,
          finalizacion_id: finalizacionId || null
        },
        prefer: 'return=representation,resolution=ignore-duplicates'
      });
      return rows[0] || null;
    },
    async finalizarSesion(p, { sesionId, resumen, actualizarProgreso = [] }) {
      for (const item of actualizarProgreso) {
        await cliente.rest('POST', 'aula2_progreso_pregunta', {
          query: '?on_conflict=user_id,pregunta_uid',
          body: {
            user_id: p.userId,
            pregunta_uid: item.preguntaUid,
            ultimo_resultado: item.ultimoResultado,
            aciertos_seguidos: Math.max(0, Number(item.aciertosSeguidos || 0) | 0),
            proximo_repaso_at: item.proximoRepasoAt || null,
            updated_at: new Date().toISOString()
          },
          prefer: 'resolution=merge-duplicates,return=minimal'
        });
      }
      const rows = await cliente.rest('PATCH', 'aula2_test_sesion', {
        query: `?id=eq.${encodeURIComponent(sesionId)}&user_id=eq.${encodeURIComponent(p.userId)}&estado=eq.EN_CURSO`,
        body: { estado: 'FINALIZADA', finalizada_en: new Date().toISOString(), resumen },
        prefer: 'return=representation'
      });
      return rows[0] || null;
    }
  };
}

/** Fachada única F1/F2/F3 sobre el contrato MADRE ya validado. */
export async function crearMadreReal({ cliente, catalogo, requireJwt }) {
  if (typeof requireJwt !== 'function') throw new Error('requireJwt es obligatorio');
  const repo = crearRepositorioMadre(cliente, catalogo);
  const base = crearProgresoAula2({
    autorizarAula2: async req => {
      const p = await cliente.requireActiva(requireJwt(req));
      return { userId: p.userId, aula: 'aula2-subalterno', autorizado: true, email: p.email };
    },
    leerSesionServidor: repo.leerSesionServidor,
    esPreguntaAutorizada: repo.esPreguntaAutorizada,
    repo
  });
  const progreso = Object.freeze({ ...base, consultarConjunto: base.consultar });
  return Object.freeze({ cliente, repo, progreso });
}
