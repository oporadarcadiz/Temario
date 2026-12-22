-- REVISADA (22/12/2026, compatible con el contrato MADRE; NO ejecutada desde este ordenador).
-- Objetivo: soporte de justificante y revisión admin para solicitudes de acceso Aula 2,
-- respetando los CHECK reales confirmados por auditoría en Supabase:
--   aula2_autorizacion.estado      IN ('ACTIVA','SUSPENDIDA','PENDIENTE')
--   aula2_solicitud_acceso.estado  IN ('PENDIENTE','AUTORIZADA','RECHAZADA')
-- Por tanto, la revocación se representa con SUSPENDIDA en aula2_autorizacion
-- y RECHAZADA en aula2_solicitud_acceso (NUNCA 'REVOCADA').
-- Reutiliza las restricciones UNIQUE existentes (user_id, pedido_normalizado) y las
-- políticas SELECT individuales existentes: NO crea índices redundantes ni reemplaza SELECT.
-- Reutiliza aula2_solicitud_acceso / aula2_autorizacion / aula2_administrador existentes.
-- NO toca aula2_banco_preguntas ni aula2_explicaciones_f1 (1.150 / 1.150 intactos).

begin;

alter table public.aula2_solicitud_acceso
  add column if not exists justificante_nombre text,
  add column if not exists justificante_ruta text,
  add column if not exists justificante_tipo text,
  add column if not exists nota_admin text;

-- Índices: NO se crean nuevos. Supabase ya dispone de UNIQUE sobre user_id y
-- pedido_normalizado; cualquier índice adicional con otro nombre sería redundante.
-- Comprobación previa recomendada (solo lectura):
--   select tablename, indexname, indexdef from pg_indexes
--   where tablename = 'aula2_solicitud_acceso' order by indexname;

-- RLS: se eliminan únicamente políticas permisivas de escritura si existieran.
-- Las políticas SELECT propias existentes se conservan intactas.
drop policy if exists aula2_solicitud_insert_own on public.aula2_solicitud_acceso;
drop policy if exists aula2_solicitud_update_own_pending on public.aula2_solicitud_acceso;

-- Bucket privado para justificantes (sin políticas para authenticated/anon).
insert into storage.buckets (id, name, public)
values ('aula2-justificantes', 'aula2-justificantes', false)
on conflict (id) do nothing;

-- Retirar escrituras directas de anon/authenticated sin alterar sus permisos SELECT.
revoke insert, update, delete on table public.aula2_solicitud_acceso from anon, authenticated;
grant select on table public.aula2_solicitud_acceso to authenticated;
revoke insert, update, delete on table public.aula2_autorizacion from anon, authenticated;
grant select on table public.aula2_autorizacion to authenticated;

-- Operaciones admin atómicas (evitan estados contradictorios y respetan los CHECK).
-- Transiciones de aula2_solicitud_acceso:
--   PENDIENTE  -> AUTORIZADA  (activa aula2_autorizacion = ACTIVA)
--   PENDIENTE  -> RECHAZADA   (sin cambios en autorizacion)
--   RECHAZADA  -> AUTORIZADA  (reautoriza: ACTIVA)
--   AUTORIZADA -> RECHAZADA   (revoca: aula2_autorizacion = SUSPENDIDA)
create or replace function public.aula2_admin_resolver_solicitud(
  p_solicitud_id uuid,
  p_admin_id uuid,
  p_estado text,
  p_nota text default null
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
  v_estado_actual text;
begin
  if not exists (select 1 from public.aula2_administrador where user_id = p_admin_id) then
    raise exception 'Administradora no registrada';
  end if;
  if p_estado not in ('AUTORIZADA','RECHAZADA') then
    raise exception 'Estado no válido';
  end if;
  select user_id, estado into v_user_id, v_estado_actual
    from public.aula2_solicitud_acceso where id = p_solicitud_id for update;
  if v_user_id is null then
    raise exception 'Solicitud no encontrada';
  end if;
  if v_estado_actual = p_estado then
    return; -- idempotente
  end if;
  if not (
      (v_estado_actual = 'PENDIENTE' and p_estado in ('AUTORIZADA','RECHAZADA')) or
      (v_estado_actual = 'RECHAZADA' and p_estado = 'AUTORIZADA') or
      (v_estado_actual = 'AUTORIZADA' and p_estado = 'RECHAZADA')
     ) then
    raise exception 'Transición de estado no permitida: % -> %', v_estado_actual, p_estado;
  end if;
  update public.aula2_solicitud_acceso
    set estado = p_estado,
        revisado_por = p_admin_id,
        revisado_en = now(),
        actualizado_en = now(),
        nota_admin = coalesce(p_nota, nota_admin)
  where id = p_solicitud_id;
  if p_estado = 'AUTORIZADA' then
    insert into public.aula2_autorizacion (user_id, estado, origen, updated_at)
    values (v_user_id, 'ACTIVA', 'LIBRO_TEST', now())
    on conflict (user_id) do update set estado='ACTIVA', origen='LIBRO_TEST', updated_at=now();
  elsif v_estado_actual = 'AUTORIZADA' then
    -- Revocación: MADRE usa SUSPENDIDA (no ACTIVA) para denegar el acceso.
    update public.aula2_autorizacion
      set estado='SUSPENDIDA', updated_at=now()
    where user_id = v_user_id;
  end if;
end;
$$;

create or replace function public.aula2_admin_revocar_acceso(
  p_user_id uuid,
  p_admin_id uuid
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.aula2_administrador where user_id = p_admin_id) then
    raise exception 'Administradora no registrada';
  end if;
  update public.aula2_autorizacion
    set estado='SUSPENDIDA', updated_at=now()
  where user_id = p_user_id;
  update public.aula2_solicitud_acceso
    set estado='RECHAZADA', actualizado_en=now(), revisado_por=p_admin_id, revisado_en=now(),
        nota_admin = coalesce(nota_admin, 'Acceso revocado por administración')
  where user_id = p_user_id and estado='AUTORIZADA';
end;
$$;

revoke all on function public.aula2_admin_resolver_solicitud(uuid,uuid,text,text) from public, anon, authenticated;
revoke all on function public.aula2_admin_revocar_acceso(uuid,uuid) from public, anon, authenticated;
grant execute on function public.aula2_admin_resolver_solicitud(uuid,uuid,text,text) to service_role;
grant execute on function public.aula2_admin_revocar_acceso(uuid,uuid) to service_role;

commit;
