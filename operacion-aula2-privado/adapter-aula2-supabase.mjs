/**
 * Adapter MADRE (candidato) para esquema REAL Supabase Aula 2.
 * - Identidad canónica: user_id UUID (= auth.users.id). NUNCA id TEXT histórico.
 * - No crea auth ni BD. No usa claves en frontend.
 * - Corrección/nota solo en servidor (este módulo asume que recibe resultado ya calculado por servidor).
 * - Compatible con tablas reales confirmadas: aula2_autorizacion, aula2_progreso_pregunta.
 * - Ampliaciones candidatas: aula2_test_sesion, aula2_test_intento, aula2_marcada.
 *
 * Dependencias inyectadas (db): { query(sql, params), one(sql, params), tx(fn) }.
 */
const MODOS = new Set(['test_tema', 'test_aleatorio', 'simulacro', 'repaso_errores']);
const CORRECCION = new Set(['GUIADO', 'EXAMEN']);
const PROC = new Set(['EXAMEN_OFICIAL', 'CREACION_PROPIA', 'AMBAS']);
const RESULTADOS = new Set(['ACIERTO', 'ERROR', 'BLANCO']);

function err(status, code, message) {
  return Object.assign(new Error(message), { status, code });
}
function asUuid(value) {
  const v = String(value || '').trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v)) {
    throw err(400, 'USER_ID_INVALIDO', 'Identidad de usuario no válida.');
  }
  return v.toLowerCase();
}
function cleanText(v, max = 200) {
  const s = String(v ?? '').trim();
  if (!s || s.length > max) throw err(400, 'VALOR_INVALIDO', 'Valor no válido.');
  return s;
}

export function crearAdapterAula2Supabase(db) {
  if (!db?.query || !db?.one || !db?.tx) throw new Error('db incompleta');

  async function requireActiva(userId) {
    const uid = asUuid(userId);
    const row = await db.one(
      `SELECT user_id, estado FROM public.aula2_autorizacion WHERE user_id = $1`,
      [uid]
    );
    if (!row || row.estado !== 'ACTIVA') throw err(403, 'NO_AUTORIZADO', 'Acceso no autorizado.');
    return uid;
  }

  async function listarProgreso(userId) {
    const uid = await requireActiva(userId);
    const rows = await db.query(
      `SELECT pregunta_uid, ultimo_resultado, aciertos_seguidos, proximo_repaso_at, updated_at
       FROM public.aula2_progreso_pregunta WHERE user_id = $1 ORDER BY updated_at DESC`,
      [uid]
    );
    return rows;
  }

  async function upsertProgreso(userId, { preguntaUid, ultimoResultado, aciertosSeguidos, proximoRepasoAt }) {
    const uid = await requireActiva(userId);
    const pid = cleanText(preguntaUid);
    if (!RESULTADOS.has(ultimoResultado)) throw err(400, 'RESULTADO_INVALIDO', 'Resultado no válido.');
    const seguidos = Math.max(0, Number(aciertosSeguidos || 0) | 0);
    await db.query(
      `INSERT INTO public.aula2_progreso_pregunta
        (user_id, pregunta_uid, ultimo_resultado, aciertos_seguidos, proximo_repaso_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,now())
       ON CONFLICT (user_id, pregunta_uid) DO UPDATE SET
         ultimo_resultado = EXCLUDED.ultimo_resultado,
         aciertos_seguidos = EXCLUDED.aciertos_seguidos,
         proximo_repaso_at = EXCLUDED.proximo_repaso_at,
         updated_at = now()`,
      [uid, pid, ultimoResultado, seguidos, proximoRepasoAt || null]
    );
    return { ok: true };
  }

  async function crearSesion(userId, input) {
    const uid = await requireActiva(userId);
    const modo = cleanText(input?.modo, 30);
    const modoCorreccion = cleanText(input?.modoCorreccion || (modo === 'simulacro' ? 'EXAMEN' : 'GUIADO'), 10).toUpperCase();
    if (!MODOS.has(modo)) throw err(400, 'MODO_INVALIDO', 'Modo no válido.');
    if (!CORRECCION.has(modoCorreccion)) throw err(400, 'CORRECCION_INVALIDA', 'Modo de corrección no válido.');
    const procedencia = String(input?.procedencia || 'AMBAS').toUpperCase();
    if (!PROC.has(procedencia)) throw err(400, 'PROCEDENCIA_INVALIDA', 'Procedencia no válida.');
    const cantidad = Math.max(1, Number(input?.cantidadSolicitada || input?.cantidad || 10) | 0);
    const preguntasUid = Array.isArray(input?.preguntasUid) ? input.preguntasUid.map((x) => cleanText(x)) : [];
    if (!preguntasUid.length) throw err(400, 'SIN_PREGUNTAS', 'La sesión necesita preguntas.');
    const temas = Array.isArray(input?.temas) ? input.temas.map((n) => Number(n) | 0) : [];

    return db.tx(async (t) => {
      // Abandonar sesión anterior en curso (conserva historial/intentos)
      await t.query(
        `UPDATE public.aula2_test_sesion
         SET estado='ABANDONADA', abandonada_en=now(), actualizada_en=now(), motivo_abandono='Nueva sesión iniciada'
         WHERE user_id=$1 AND estado='EN_CURSO'`,
        [uid]
      );
      const row = await t.one(
        `INSERT INTO public.aula2_test_sesion
          (user_id, modo, modo_correccion, estado, temas, procedencia, cantidad_solicitada, preguntas_uid)
         VALUES ($1,$2,$3,'EN_CURSO',$4,$5,$6,$7)
         RETURNING *`,
        [uid, modo, modoCorreccion, temas, procedencia, cantidad, preguntasUid]
      );
      return row;
    });
  }

  async function registrarIntento(userId, { sesionId, preguntaUid, temaId, procedencia, modo, respuesta, resultado, finalizacionId }) {
    const uid = await requireActiva(userId);
    const sid = asUuid(sesionId);
    const pid = cleanText(preguntaUid);
    if (!RESULTADOS.has(resultado)) throw err(400, 'RESULTADO_INVALIDO', 'Resultado no válido.');
    const resp = respuesta == null || respuesta === '' ? null : String(respuesta).toUpperCase();
    if (resp !== null && !['A', 'B', 'C', 'D'].includes(resp)) throw err(400, 'RESPUESTA_INVALIDA', 'Respuesta no válida.');

    return db.tx(async (t) => {
      const sesion = await t.one(`SELECT id, user_id, estado, modo_correccion FROM public.aula2_test_sesion WHERE id=$1`, [sid]);
      if (!sesion || sesion.user_id !== uid) throw err(404, 'SESION_NO_ENCONTRADA', 'Sesión no encontrada.');
      if (sesion.estado !== 'EN_CURSO') throw err(409, 'SESION_NO_ACTIVA', 'La sesión ya no está en curso.');
      // Idempotente por (sesion_id, pregunta_uid)
      await t.query(
        `INSERT INTO public.aula2_test_intento
          (sesion_id, user_id, pregunta_uid, tema_id, procedencia, modo, respuesta, resultado, finalizacion_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
         ON CONFLICT (sesion_id, pregunta_uid) DO NOTHING`,
        [sid, uid, pid, Number(temaId) | 0, procedencia || null, modo || sesion.modo_correccion, resp, resultado, finalizacionId || null]
      );
      const row = await t.one(
        `SELECT * FROM public.aula2_test_intento WHERE sesion_id=$1 AND pregunta_uid=$2`,
        [sid, pid]
      );
      return row;
    });
  }

  async function finalizarSesion(userId, { sesionId, resumen, actualizarProgreso = [] }) {
    const uid = await requireActiva(userId);
    const sid = asUuid(sesionId);
    return db.tx(async (t) => {
      const sesion = await t.one(`SELECT * FROM public.aula2_test_sesion WHERE id=$1 FOR UPDATE`, [sid]);
      if (!sesion || sesion.user_id !== uid) throw err(404, 'SESION_NO_ENCONTRADA', 'Sesión no encontrada.');
      if (sesion.estado === 'FINALIZADA') {
        return { sesion, idempotente: true }; // idempotente
      }
      if (sesion.estado !== 'EN_CURSO') throw err(409, 'SESION_NO_ACTIVA', 'La sesión no se puede finalizar.');

      // Actualizar progreso por pregunta (server-side). Usa tabla real confirmada.
      for (const item of actualizarProgreso) {
        const pid = cleanText(item.preguntaUid);
        if (!RESULTADOS.has(item.ultimoResultado)) continue;
        const seguidos = Math.max(0, Number(item.aciertosSeguidos || 0) | 0);
        await t.query(
          `INSERT INTO public.aula2_progreso_pregunta
            (user_id, pregunta_uid, ultimo_resultado, aciertos_seguidos, proximo_repaso_at, updated_at)
           VALUES ($1,$2,$3,$4,$5,now())
           ON CONFLICT (user_id, pregunta_uid) DO UPDATE SET
             ultimo_resultado = EXCLUDED.ultimo_resultado,
             aciertos_seguidos = EXCLUDED.aciertos_seguidos,
             proximo_repaso_at = EXCLUDED.proximo_repaso_at,
             updated_at = now()`,
          [uid, pid, item.ultimoResultado, seguidos, item.proximoRepasoAt || null]
        );
      }

      const fin = await t.one(
        `UPDATE public.aula2_test_sesion
         SET estado='FINALIZADA', finalizada_en=now(), actualizada_en=now(), resumen=$2
         WHERE id=$1 RETURNING *`,
        [sid, JSON.stringify(resumen || null)]
      );
      return { sesion: fin, idempotente: false };
    });
  }

  async function marcarPregunta(userId, { preguntaUid, marcada, versionEsperada }) {
    const uid = await requireActiva(userId);
    const pid = cleanText(preguntaUid);
    const ver = Math.max(0, Number(versionEsperada || 0) | 0);
    return db.tx(async (t) => {
      const existing = await t.one(`SELECT pregunta_uid, marcada, version FROM public.aula2_marcada WHERE user_id=$1 AND pregunta_uid=$2 FOR UPDATE`, [uid, pid]);
      if (!existing) {
        if (ver !== 0) throw err(409, 'CONFLICTO_MARCADA', 'Marcado desactualizado; recarga.');
        const row = await t.one(
          `INSERT INTO public.aula2_marcada (user_id,pregunta_uid,marcada,version,updated_at)
           VALUES ($1,$2,$3,1,now()) RETURNING *`,
          [uid, pid, Boolean(marcada)]
        );
        return row;
      }
      if (existing.version !== ver) throw err(409, 'CONFLICTO_MARCADA', 'Marcado desactualizado; recarga.');
      const row = await t.one(
        `UPDATE public.aula2_marcada SET marcada=$3, version=version+1, updated_at=now()
         WHERE user_id=$1 AND pregunta_uid=$2 AND version=$4 RETURNING *`,
        [uid, pid, Boolean(marcada), ver]
      );
      if (!row) throw err(409, 'CONFLICTO_MARCADA', 'Marcado desactualizado; recarga.');
      return row;
    });
  }

  async function obtenerErroresPendientes(userId) {
    const uid = await requireActiva(userId);
    // Pendiente = último resultado ERROR o BLANCO. Superado = último resultado ACIERTO.
    const rows = await db.query(
      `SELECT pregunta_uid, ultimo_resultado, aciertos_seguidos, proximo_repaso_at, updated_at
       FROM public.aula2_progreso_pregunta
       WHERE user_id=$1 AND ultimo_resultado IN ('ERROR','BLANCO')
       ORDER BY updated_at DESC`,
      [uid]
    );
    return rows;
  }

  return {
    requireActiva,
    listarProgreso,
    upsertProgreso,
    crearSesion,
    registrarIntento,
    finalizarSesion,
    marcarPregunta,
    obtenerErroresPendientes
  };
}
