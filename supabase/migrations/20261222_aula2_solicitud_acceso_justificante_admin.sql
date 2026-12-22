-- PREPARADA (NO EJECUTADA). Revisar antes de aplicar en Supabase real.
-- Objetivo: soporte de justificante y revisión admin para solicitudes de acceso Aula 2.
-- Reutiliza aula2_solicitud_acceso / aula2_autorizacion / aula2_administrador existentes.

begin;

alter table public.aula2_solicitud_acceso
  add column if not exists justificante_nombre text,
  add column if not exists justificante_ruta text,
  add column if not exists justificante_tipo text,
  add column if not exists nota_admin text;

-- Evita reutilización del mismo pedido normalizado por cuentas distintas.
create unique index if not exists aula2_solicitud_acceso_pedido_normalizado_uidx
  on public.aula2_solicitud_acceso (pedido_normalizado)
  where pedido_normalizado is not null and pedido_normalizado <> '';

-- Una solicitud activa por usuario (pendiente o autorizada).
create unique index if not exists aula2_solicitud_acceso_user_activa_uidx
  on public.aula2_solicitud_acceso (user_id)
  where estado in ('PENDIENTE','AUTORIZADA');

-- RLS: escrituras SOLO por service_role (API servidor). Ningún usuario autenticado puede
-- INSERT/UPDATE/DELETE en solicitud, autorización ni justificantes.
-- La política SELECT propia existente (aula2_usuario_ve_su_solicitud) se mantiene.
drop policy if exists aula2_solicitud_insert_own on public.aula2_solicitud_acceso;
drop policy if exists aula2_solicitud_update_own_pending on public.aula2_solicitud_acceso;
-- No se crean políticas de INSERT/UPDATE/DELETE para authenticated/anon.

-- Bucket privado para justificantes (si se usa Supabase Storage).
insert into storage.buckets (id, name, public)
values ('aula2-justificantes', 'aula2-justificantes', false)
on conflict (id) do nothing;

-- Storage: sin políticas para authenticated/anon => acceso denegado por RLS.
-- El servidor usa service_role (bypassa RLS) solo tras requireAuth/requireAdmin.

revoke all on table public.aula2_solicitud_acceso from anon, authenticated;
grant select on table public.aula2_solicitud_acceso to authenticated; -- lectura propia cubierta por RLS SELECT existente

revoke all on table public.aula2_autorizacion from anon, authenticated;
grant select on table public.aula2_autorizacion to authenticated; -- lectura propia cubierta por RLS SELECT existente

-- Operaciones admin atómicas (evitan estados contradictorios).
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
begin
  if not exists (select 1 from public.aula2_administrador where user_id = p_admin_id) then
    raise exception 'Administradora no registrada';
  end if;
  if p_estado not in ('AUTORIZADA','RECHAZADA') then
    raise exception 'Estado no válido';
  end if;
  select user_id into v_user_id from public.aula2_solicitud_acceso where id = p_solicitud_id for update;
  if v_user_id is null then
    raise exception 'Solicitud no encontrada';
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
    set estado='REVOCADA', updated_at=now()
  where user_id = p_user_id;
  update public.aula2_solicitud_acceso
    set estado='REVOCADA', actualizado_en=now(), revisado_por=p_admin_id, revisado_en=now()
  where user_id = p_user_id and estado='AUTORIZADA';
end;
$$;

revoke all on function public.aula2_admin_resolver_solicitud(uuid,uuid,text,text) from public, anon, authenticated;
revoke all on function public.aula2_admin_revocar_acceso(uuid,uuid) from public, anon, authenticated;
grant execute on function public.aula2_admin_resolver_solicitud(uuid,uuid,text,text) to service_role;
grant execute on function public.aula2_admin_revocar_acceso(uuid,uuid) to service_role;

commit;
