import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const api = readFileSync(new URL('../../functions/aulas/subalterno/api/[[path]].js', import.meta.url), 'utf8');
const { onRequest } = await import('data:text/javascript;base64,' + Buffer.from(api).toString('base64'));

const env = { SUPABASE_URL: 'https://synthetic.invalid', SUPABASE_SERVICE_ROLE_KEY: 'server-test-only', SUPABASE_ANON_KEY: 'anon-test-only' };

function mkReq(path, { method='GET', token, body, headers={} } = {}) {
  const h = { ...headers };
  if (token) h.Authorization = `Bearer ${token}`;
  if (body !== undefined) h['Content-Type'] = 'application/json';
  return new Request('https://preview.invalid/aulas/subalterno/api' + path, { method, headers: h, body: body !== undefined ? JSON.stringify(body) : undefined });
}

test('solicitud/admin: perfiles y protecciones', async (t) => {
  const original = globalThis.fetch;
  const state = {
    solicitudes: [],
    storage:new Map(),
    autorizaciones: [{ user_id: 'dddddddd-dddd-4ddd-dddd-dddddddddddd', estado: 'ACTIVA', origen: 'MANUAL', created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' }],
    admins: new Set(['dddddddd-dddd-4ddd-dddd-dddddddddddd']),
    users: { buyer: { id: 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa', email: 'buyer@example.com' }, pending: { id: 'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb', email: 'pending@example.com' }, revoked: { id: 'cccccccc-cccc-4ccc-cccc-cccccccccccc', email: 'revoked@example.com' }, admin: { id: 'dddddddd-dddd-4ddd-dddd-dddddddddddd', email: 'admin@example.com' }, visitor: null }
  };
  globalThis.fetch = async (input, config={}) => {
    const u = new URL(String(input));
    const h = new Headers(config.headers || {});
    const method = String(config.method || 'GET').toUpperCase();
    if (u.pathname === '/auth/v1/user') {
      const token = String(h.get('Authorization') || '');
      const map = { 'Bearer token-buyer': state.users.buyer, 'Bearer token-pending': state.users.pending, 'Bearer token-revoked': state.users.revoked, 'Bearer token-admin': state.users.admin, 'Bearer token-invalid': null };
      const user = Object.prototype.hasOwnProperty.call(map, token) ? map[token] : null;
      if (!user) return new Response('{}', { status: 401 });
      return Response.json(user);
    }
    assert.equal(h.get('Authorization'), 'Bearer server-test-only');
    if (u.pathname.startsWith('/storage/v1/object/aula2-justificantes/')) {
      const ruta=u.pathname.split('aula2-justificantes/')[1];
      if(method==='POST'){state.storage.set(ruta,new Uint8Array(config.body));return Response.json({}, {status:201});}
      return state.storage.has(ruta)?new Response(state.storage.get(ruta)):Response.json({statusCode:'404'},{status:400});
    }
    const table = u.pathname.split('/').pop();
    const body = config.body ? JSON.parse(config.body) : null;
    if (table === 'aula2_administrador') {
      const user = decodeURIComponent((u.searchParams.get('user_id') || '').replace('eq.', ''));
      return Response.json(state.admins.has(user) ? [{ user_id: user }] : []);
    }
    if (table === 'aula2_autorizacion') {
      if (method === 'GET') {
        const user = decodeURIComponent((u.searchParams.get('user_id') || '').replace('eq.', ''));
        if (user) return Response.json(state.autorizaciones.filter(a => a.user_id === user));
        return Response.json(state.autorizaciones);
      }
      if (method === 'POST') {
        const row = body;
        const i = state.autorizaciones.findIndex(a => a.user_id === row.user_id);
        if (i >= 0) state.autorizaciones[i] = { ...state.autorizaciones[i], ...row };
        else state.autorizaciones.push({ created_at: '2026-01-01T00:00:00Z', ...row });
        return new Response(JSON.stringify([row]), { status: 201, headers: { 'Content-Type': 'application/json' } });
      }
      if (method === 'PATCH') {
        const user = decodeURIComponent((u.searchParams.get('user_id') || '').replace('eq.', ''));
        state.autorizaciones = state.autorizaciones.map(a => a.user_id === user ? { ...a, ...body } : a);
        return new Response(JSON.stringify([]), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
    }
    if (table === 'aula2_solicitud_acceso') {
      if (method === 'GET') {
        let rows = [...state.solicitudes];
        const user = (u.searchParams.get('user_id') || '').replace('eq.', '');
        const pedido = (u.searchParams.get('pedido_normalizado') || '').replace('eq.', '');
        const id = (u.searchParams.get('id') || '').replace('eq.', '');
        if (user) rows = rows.filter(r => r.user_id === decodeURIComponent(user));
        if (pedido) rows = rows.filter(r => r.pedido_normalizado === decodeURIComponent(pedido));
        if (id) rows = rows.filter(r => r.id === decodeURIComponent(id));
        return Response.json(rows);
      }
      if (method === 'POST') {
        const row = { id: 'sol-' + (state.solicitudes.length + 1), creado_en: '2026-12-22T10:00:00Z', actualizado_en: '2026-12-22T10:00:00Z', revisado_en: null, revisado_por: null, nota_admin: null, justificante_nombre: null, justificante_ruta: null, justificante_tipo: null, ...body };
        state.solicitudes.push(row);
        return new Response(JSON.stringify([row]), { status: 201, headers: { 'Content-Type': 'application/json' } });
      }
      if (method === 'PATCH') {
        const id = decodeURIComponent((u.searchParams.get('id') || '').replace('eq.', ''));
        const user = decodeURIComponent((u.searchParams.get('user_id') || '').replace('eq.', ''));
        state.solicitudes = state.solicitudes.map(r => {
          if (id && r.id !== id) return r;
          if (user && r.user_id !== user) return r;
          if (!id && !user) return r;
          return { ...r, ...body };
        });
        return new Response(JSON.stringify([]), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
    }
    if (u.pathname.startsWith('/rest/v1/rpc/')) {
      assert.equal(body.p_admin_id,'dddddddd-dddd-4ddd-dddd-dddddddddddd');
      if (table === 'aula2_admin_resolver_solicitud') {
        const sol=state.solicitudes.find(r=>r.id===body.p_solicitud_id);
        assert.ok(sol);
        sol.estado=body.p_estado;
        if (body.p_estado==='AUTORIZADA') state.autorizaciones.push({user_id:sol.user_id,estado:'ACTIVA',origen:'LIBRO_TEST'});
        return new Response('null',{status:200});
      }
      if (table==='aula2_admin_revocar_acceso'){
        state.autorizaciones=state.autorizaciones.map(r=>r.user_id===body.p_user_id?{...r,estado:'SUSPENDIDA'}:r);
        state.solicitudes=state.solicitudes.map(r=>r.user_id===body.p_user_id&&r.estado==='AUTORIZADA'?{...r,estado:'RECHAZADA'}:r);
        return new Response('null',{status:200});
      }
    }
    return new Response('not mocked ' + u.pathname, { status: 500 });
  };
  t.after(() => globalThis.fetch = original);

  // visitante no autenticado
  let res = await onRequest({ env, request: mkReq('/aula/solicitud') });
  assert.equal(res.status, 401);

  const bytes=Buffer.alloc(70); Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]).copy(bytes);
  const proof={justificante_nombre:'prueba.png',justificante_tipo:'image/png',justificante_datos:'data:image/png;base64,'+bytes.toString('base64')};
  // comprador pendiente crea solicitud
  res = await onRequest({ env, request: mkReq('/aula/solicitud', { method:'POST', token:'token-pending', body:{ email:'pending@example.com', pedido_amazon:'123-1234567-1234567',...proof } }) });
  assert.equal(res.status, 200);
  let data = await res.json();
  assert.equal(data.solicitud.estado, 'PENDIENTE');
  assert.equal(data.creada, true);

  // duplicada por mismo usuario
  res = await onRequest({ env, request: mkReq('/aula/solicitud', { method:'POST', token:'token-pending', body:{ email:'pending@example.com', pedido_amazon:'123-1234567-1234567',...proof } }) });
  data = await res.json();
  assert.equal(data.yaExistia, true);

  // mismo pedido por otro usuario => conflicto
  res = await onRequest({ env, request: mkReq('/aula/solicitud', { method:'POST', token:'token-buyer', body:{ email:'buyer@example.com', pedido_amazon:'123-1234567-1234567',...proof } }) });
  assert.equal(res.status, 409);

  // usuario ordinario no puede ver admin
  res = await onRequest({ env, request: mkReq('/admin/resumen', { token:'token-pending' }) });
  assert.equal(res.status, 403);
  res = await onRequest({ env, request: mkReq('/admin/solicitudes', { token:'token-buyer' }) });
  assert.equal(res.status, 403);
  res = await onRequest({ env, request: mkReq('/admin/solicitudes/sol-1/autorizar', { method:'POST', token:'token-buyer', body:{nota:'x'} }) });
  assert.equal(res.status, 403);

  // admin ve resumen y solicitudes
  res = await onRequest({ env, request: mkReq('/admin/resumen', { token:'token-admin' }) });
  data = await res.json();
  assert.equal(res.status, 200);
  assert.equal(data.pendientes, 1);

  res = await onRequest({ env, request: mkReq('/admin/solicitudes', { token:'token-admin' }) });
  data = await res.json();
  assert.equal(data.solicitudes.length, 1);
  assert.equal(data.solicitudes[0].estado, 'PENDIENTE');

  // admin autoriza
  res = await onRequest({ env, request: mkReq('/admin/solicitudes/sol-1/autorizar', { method:'POST', token:'token-admin', body:{nota:'Pedido verificado'} }) });
  data = await res.json();
  assert.equal(res.status, 200);
  assert.equal(data.accion, 'AUTORIZADA');
  assert.equal(state.autorizaciones.find(a=>a.user_id==='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb').estado, 'ACTIVA');
  assert.equal(state.solicitudes[0].estado, 'AUTORIZADA');

  // admin revoca
  res = await onRequest({ env, request: mkReq('/admin/autorizaciones/bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb/revocar', { method:'POST', token:'token-admin', body:{} }) });
  assert.equal(res.status, 200);
  // Contrato MADRE: revocación = SUSPENDIDA (autorización) + RECHAZADA (solicitud).
  assert.equal(state.autorizaciones.find(a=>a.user_id==='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb').estado, 'SUSPENDIDA');
  assert.equal(state.solicitudes[0].estado, 'RECHAZADA');

  // solicitante consulta su estado
  res = await onRequest({ env, request: mkReq('/aula/solicitud', { token:'token-pending' }) });
  data = await res.json();
  assert.equal(res.status, 200);
  assert.equal(data.solicitud.user_id, 'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb');

  // justificante falsificado (mime pdf pero contenido no PDF)
  res = await onRequest({ env, request: mkReq('/aula/solicitud', { method:'POST', token:'token-buyer', body:{ email:'buyer@example.com', pedido_amazon:'999-1234567-1234567', justificante_nombre:'fake.pdf', justificante_tipo:'application/pdf', justificante_datos:'data:application/pdf;base64,' + btoa('esto no es un pdf real pero tiene texto') } }) });
  assert.equal(res.status, 400);

  // justificante demasiado grande (>3MB) - se rechaza antes de subir
  const grande = 'data:image/png;base64,' + 'A'.repeat(4 * 1024 * 1024);
  res = await onRequest({ env, request: mkReq('/aula/solicitud', { method:'POST', token:'token-buyer', body:{ email:'buyer@example.com', pedido_amazon:'999-1234567-1234567', justificante_nombre:'big.png', justificante_tipo:'image/png', justificante_datos:grande } }) });
  assert.equal(res.status, 400);
});
