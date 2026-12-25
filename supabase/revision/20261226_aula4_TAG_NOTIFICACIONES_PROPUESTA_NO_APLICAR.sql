-- PROPUESTA AULA 4 TAG. NO APLICAR hasta revisar y autorizar.
-- Sin triggers de acceso, sin envío externo, sin tocar tablas de Aula 2.
begin;
create table public.aula4_notificacion_config (
 singleton boolean primary key default true check(singleton),
 desde timestamptz not null default now(), habilitada boolean not null default false
);
insert into public.aula4_notificacion_config(singleton,habilitada) values(true,false);
create table public.aula4_notificacion_cola (
 id uuid primary key default gen_random_uuid(),
 solicitud_id uuid not null references public.aula4_solicitud_acceso(id) on delete cascade,
 tipo text not null check(tipo in ('SOLICITUD','APROBACION')),
 version timestamptz not null,
 estado text not null default 'PENDIENTE' check(estado in ('PENDIENTE','EN_CURSO','ENVIADA','INCIERTA','CANCELADA')),
 creado_en timestamptz not null default now(),
 lease uuid, iniciado_en timestamptz, finalizado_en timestamptz,
 constraint aula4_notificacion_evento_unico unique(solicitud_id,tipo,version),
 check((estado in ('EN_CURSO','ENVIADA','INCIERTA') and lease is not null and iniciado_en is not null) or (estado in ('PENDIENTE','CANCELADA') and lease is null))
);
create index aula4_notificacion_cola_pendiente_idx on public.aula4_notificacion_cola(estado,creado_en,id);
alter table public.aula4_notificacion_config enable row level security;
alter table public.aula4_notificacion_cola enable row level security;
revoke all on public.aula4_notificacion_config,public.aula4_notificacion_cola from public,anon,authenticated;
grant select,insert,update,delete on public.aula4_notificacion_config,public.aula4_notificacion_cola to service_role;
CREATE OR REPLACE FUNCTION public.aula4_notificacion_finalizar(p_id uuid, p_lease uuid, p_estado text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_count integer;
begin
  if p_estado is null or p_estado not in ('ENVIADA','INCIERTA') then raise exception 'ESTADO_NO_VALIDO'; end if;
  update public.aula4_notificacion_cola c set estado=p_estado,finalizado_en=now()
    where c.id=p_id and c.lease=p_lease and c.estado='EN_CURSO';
  get diagnostics v_count = row_count;
  return v_count=1 or exists(select 1 from public.aula4_notificacion_cola c
    where c.id=p_id and c.lease=p_lease and c.estado=p_estado);
end;
$function$
;
CREATE OR REPLACE FUNCTION public.aula4_notificacion_reclamar()
 RETURNS TABLE(evento_id uuid, tipo text, lease_id uuid, destinatario text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  -- Serializa descubrimiento + reclamación; no hay red dentro de la transacción.
  perform pg_catalog.pg_advisory_xact_lock(57318, 240226);
  if not exists(select 1 from public.aula4_notificacion_config where singleton and habilitada) then return; end if;
  -- Un envío con respuesta incierta nunca se reenvía de manera ciega.
  update public.aula4_notificacion_cola c set estado='INCIERTA',finalizado_en=now()
    where c.estado='EN_CURSO' and c.iniciado_en < now()-interval '15 minutes';

  -- Una reserva sin objeto real no es una solicitud lista para revisión.
  insert into public.aula4_notificacion_cola(solicitud_id,tipo,version)
  select s.id,'SOLICITUD','epoch'::timestamptz
    from public.aula4_solicitud_acceso s
    where s.estado='PENDIENTE' and s.justificante_ruta is not null
      and split_part(s.justificante_ruta,'/',1)=s.user_id::text
      and s.justificante_ruta ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(pdf|png|jpg|webp)$'
      and exists(select 1 from storage.objects o where o.bucket_id='aula4-justificantes' and o.name=s.justificante_ruta)
    on conflict on constraint aula4_notificacion_evento_unico do update
      set estado='PENDIENTE',finalizado_en=null
      where aula4_notificacion_cola.estado='CANCELADA' and aula4_notificacion_cola.lease is null;

  -- Solo aprobaciones nuevas desde instalar esta migración; no notificar pruebas ni aprobaciones antiguas.
  insert into public.aula4_notificacion_cola(solicitud_id,tipo,version)
  select s.id,'APROBACION',s.revisado_en
    from public.aula4_solicitud_acceso s
    join public.aula4_autorizacion a on a.user_id=s.user_id and a.estado='ACTIVA' and a.origen='LIBRO_TEST'
    join auth.users u on u.id=s.user_id and u.email_confirmed_at is not null
    where s.estado='AUTORIZADA' and s.revisado_en >= (select desde from public.aula4_notificacion_config)
      and lower(trim(s.email))=lower(trim(u.email))
      and u.email ~ '^[^[:space:]@,;<>]+@[^[:space:]@,;<>]+\.[^[:space:]@,;<>]+$'
      and not exists(select 1 from public.aula2_administrador ad where ad.user_id=s.user_id)
    on conflict on constraint aula4_notificacion_evento_unico do nothing;

  -- Verifica el estado vigente; si ya no procede, el correo se cancela antes de reclamarlo.
  update public.aula4_notificacion_cola c set estado='CANCELADA',finalizado_en=now()
  where c.estado='PENDIENTE' and not exists (
    select 1 from public.aula4_solicitud_acceso s
    where s.id=c.solicitud_id and (
      (c.tipo='SOLICITUD' and s.estado='PENDIENTE' and s.justificante_ruta is not null
       and split_part(s.justificante_ruta,'/',1)=s.user_id::text
       and s.justificante_ruta ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(pdf|png|jpg|webp)$'
       and exists(select 1 from storage.objects o where o.bucket_id='aula4-justificantes' and o.name=s.justificante_ruta))
      or (c.tipo='APROBACION' and s.estado='AUTORIZADA' and s.revisado_en=c.version
        and exists(select 1 from public.aula4_autorizacion a where a.user_id=s.user_id and a.estado='ACTIVA' and a.origen='LIBRO_TEST')
        and exists(select 1 from auth.users u where u.id=s.user_id and u.email_confirmed_at is not null
          and lower(trim(s.email))=lower(trim(u.email)) and u.email ~ '^[^[:space:]@,;<>]+@[^[:space:]@,;<>]+\.[^[:space:]@,;<>]+$')
        and not exists(select 1 from public.aula2_administrador ad where ad.user_id=s.user_id))
    ));

  return query
    with siguiente as (
      select c.id from public.aula4_notificacion_cola c
      join public.aula4_solicitud_acceso s on s.id=c.solicitud_id
      where c.estado='PENDIENTE' and (
        (c.tipo='SOLICITUD' and s.estado='PENDIENTE' and s.justificante_ruta is not null
          and split_part(s.justificante_ruta,'/',1)=s.user_id::text
          and s.justificante_ruta ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(pdf|png|jpg|webp)$'
          and exists(select 1 from storage.objects o where o.bucket_id='aula4-justificantes' and o.name=s.justificante_ruta))
        or (c.tipo='APROBACION' and s.estado='AUTORIZADA' and s.revisado_en=c.version
          and exists(select 1 from public.aula4_autorizacion a where a.user_id=s.user_id and a.estado='ACTIVA' and a.origen='LIBRO_TEST')
          and exists(select 1 from auth.users u where u.id=s.user_id and u.email_confirmed_at is not null
            and lower(trim(s.email))=lower(trim(u.email)) and u.email ~ '^[^[:space:]@,;<>]+@[^[:space:]@,;<>]+\.[^[:space:]@,;<>]+$')
          and not exists(select 1 from public.aula2_administrador ad where ad.user_id=s.user_id))
      ) order by c.creado_en,c.id limit 1 for update of c,s skip locked
    ), reservado as (
      update public.aula4_notificacion_cola c set estado='EN_CURSO',lease=gen_random_uuid(),iniciado_en=now()
      from siguiente q where c.id=q.id returning c.id,c.tipo,c.lease,c.solicitud_id
    )
    select r.id,r.tipo,r.lease,case when r.tipo='APROBACION' then lower(trim(u.email)) else null end
    from reservado r join public.aula4_solicitud_acceso s on s.id=r.solicitud_id
    left join auth.users u on u.id=s.user_id;
end;
$function$;

revoke all on function public.aula4_notificacion_reclamar(), public.aula4_notificacion_finalizar(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.aula4_notificacion_reclamar(), public.aula4_notificacion_finalizar(uuid,uuid,text) to service_role;
commit;

