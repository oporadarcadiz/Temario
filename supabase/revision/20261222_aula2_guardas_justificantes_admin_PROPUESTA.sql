-- PROPUESTA PARA REVISIÓN por ChatGPT. NO APLICAR en Supabase ni producción.
-- Grupo A existente no se repite. Reemplaza SOLO dos funciones y conserva grants.
-- Sin tablas nuevas, ni cambios a datos, políticas o preguntas.
begin;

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
  v_justificante_ruta text;
begin
  lock table public.aula2_administrador in share mode;
  if not exists (select 1 from public.aula2_administrador where user_id = p_admin_id) then
    raise exception 'Administradora no registrada';
  end if;
  if p_estado is null or p_estado not in ('AUTORIZADA','RECHAZADA') then
    raise exception 'Estado no válido';
  end if;
  select user_id, estado, justificante_ruta into v_user_id, v_estado_actual, v_justificante_ruta
    from public.aula2_solicitud_acceso where id = p_solicitud_id for update;
  if v_user_id is null then
    raise exception 'Solicitud no encontrada';
  end if;
  if p_estado = 'RECHAZADA' and exists (select 1 from public.aula2_administrador where user_id = v_user_id) then
    raise exception using errcode = 'P0001', message = 'ADMIN_NO_REVOCABLE';
  end if;
  if p_estado = 'AUTORIZADA' and v_estado_actual <> 'AUTORIZADA' and (v_justificante_ruta is null
     or split_part(v_justificante_ruta,'/',1) <> v_user_id::text
     or v_justificante_ruta !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(pdf|png|jpg|webp)$'
     or not exists (select 1 from storage.objects where bucket_id = 'aula2-justificantes' and name = v_justificante_ruta)) then
    raise exception using errcode = 'P0001', message = 'JUSTIFICANTE_PENDIENTE';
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
  lock table public.aula2_administrador in share mode;
  if not exists (select 1 from public.aula2_administrador where user_id = p_admin_id) then
    raise exception 'Administradora no registrada';
  end if;
  if exists (select 1 from public.aula2_administrador where user_id = p_user_id) then
    raise exception using errcode = 'P0001', message = 'ADMIN_NO_REVOCABLE';
  end if;
  -- Same lock order as resolver: lock all relevant request rows before authorization.
  perform 1 from public.aula2_solicitud_acceso where user_id = p_user_id for update;
  update public.aula2_solicitud_acceso
    set estado='RECHAZADA', actualizado_en=now(), revisado_por=p_admin_id, revisado_en=now(),
        nota_admin = coalesce(nota_admin, 'Acceso revocado por administración')
  where user_id = p_user_id and estado='AUTORIZADA';
  update public.aula2_autorizacion
    set estado='SUSPENDIDA', updated_at=now()
  where user_id = p_user_id;
end;
$$;

revoke all on function public.aula2_admin_resolver_solicitud(uuid,uuid,text,text) from public, anon, authenticated;
revoke all on function public.aula2_admin_revocar_acceso(uuid,uuid) from public, anon, authenticated;
grant execute on function public.aula2_admin_resolver_solicitud(uuid,uuid,text,text) to service_role;
grant execute on function public.aula2_admin_revocar_acceso(uuid,uuid) to service_role;

commit;
