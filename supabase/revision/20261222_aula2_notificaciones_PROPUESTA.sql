-- PROPUESTA: revisión previa obligatoria. NO aplicar automáticamente.
-- Sin modificar tablas/funciones existentes, sin triggers sobre compradores, sin enviar correo.
-- La cola se genera mediante sondeo; el acceso no depende del remitente.
begin;
create table public.aula2_notificacion_config (
  singleton boolean primary key default true check(singleton),
  desde timestamptz not null default now()
);
insert into public.aula2_notificacion_config(singleton) values(true);
alter table public.aula2_notificacion_config enable row level security;
revoke all on public.aula2_notificacion_config from public, anon, authenticated, service_role;

create table public.aula2_notificacion_cola (
  id uuid primary key default gen_random_uuid(),
  solicitud_id uuid not null references public.aula2_solicitud_acceso(id) on delete cascade,
  tipo text not null check(tipo in ('SOLICITUD','APROBACION')),
  version timestamptz not null,
  estado text not null default 'PENDIENTE'
    check(estado in ('PENDIENTE','EN_CURSO','ENVIADA','INCIERTA','CANCELADA')),
  creado_en timestamptz not null default now(),
  lease uuid,
  iniciado_en timestamptz,
  finalizado_en timestamptz,
  constraint aula2_notificacion_evento_unico unique(solicitud_id,tipo,version),
  check((estado in ('EN_CURSO','ENVIADA','INCIERTA') and lease is not null and iniciado_en is not null)
    or (estado in ('PENDIENTE','CANCELADA') and lease is null))
);
alter table public.aula2_notificacion_cola enable row level security;
revoke all on public.aula2_notificacion_cola from public, anon, authenticated, service_role;
create index aula2_notificacion_pendiente_idx on public.aula2_notificacion_cola(creado_en,id) where estado='PENDIENTE';

-- Sólo el worker privilegiado llega a esta función; no admite ningún correo arbitrario.
create function public.aula2_notificacion_reclamar()
returns table(evento_id uuid, tipo text, lease_id uuid, destinatario text)
language plpgsql security definer set search_path = ''
as $$
begin
  -- Serializa descubrimiento + reclamación; no hay red dentro de la transacción.
  perform pg_catalog.pg_advisory_xact_lock(57318, 220226);
  -- Un envío con respuesta incierta nunca se reenvía de manera ciega.
  update public.aula2_notificacion_cola c set estado='INCIERTA',finalizado_en=now()
    where c.estado='EN_CURSO' and c.iniciado_en < now()-interval '15 minutes';

  -- Una reserva sin objeto real no es una solicitud lista para revisión.
  insert into public.aula2_notificacion_cola(solicitud_id,tipo,version)
  select s.id,'SOLICITUD','epoch'::timestamptz
    from public.aula2_solicitud_acceso s
    where s.estado='PENDIENTE' and s.justificante_ruta is not null
      and split_part(s.justificante_ruta,'/',1)=s.user_id::text
      and s.justificante_ruta ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(pdf|png|jpg|webp)$'
      and exists(select 1 from storage.objects o where o.bucket_id='aula2-justificantes' and o.name=s.justificante_ruta)
    on conflict on constraint aula2_notificacion_evento_unico do update
      set estado='PENDIENTE',finalizado_en=null
      where aula2_notificacion_cola.estado='CANCELADA' and aula2_notificacion_cola.lease is null;

  -- Solo aprobaciones nuevas desde instalar esta migración; no notificar pruebas ni aprobaciones antiguas.
  insert into public.aula2_notificacion_cola(solicitud_id,tipo,version)
  select s.id,'APROBACION',s.revisado_en
    from public.aula2_solicitud_acceso s
    join public.aula2_autorizacion a on a.user_id=s.user_id and a.estado='ACTIVA' and a.origen='LIBRO_TEST'
    join auth.users u on u.id=s.user_id and u.email_confirmed_at is not null
    where s.estado='AUTORIZADA' and s.revisado_en >= (select desde from public.aula2_notificacion_config)
      and lower(trim(s.email))=lower(trim(u.email))
      and u.email ~ '^[^[:space:]@,;<>]+@[^[:space:]@,;<>]+\.[^[:space:]@,;<>]+$'
      and not exists(select 1 from public.aula2_administrador ad where ad.user_id=s.user_id)
    on conflict on constraint aula2_notificacion_evento_unico do nothing;

  -- Verifica el estado vigente; si ya no procede, el correo se cancela antes de reclamarlo.
  update public.aula2_notificacion_cola c set estado='CANCELADA',finalizado_en=now()
  where c.estado='PENDIENTE' and not exists (
    select 1 from public.aula2_solicitud_acceso s
    where s.id=c.solicitud_id and (
      (c.tipo='SOLICITUD' and s.estado='PENDIENTE' and s.justificante_ruta is not null
       and split_part(s.justificante_ruta,'/',1)=s.user_id::text
       and s.justificante_ruta ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(pdf|png|jpg|webp)$'
       and exists(select 1 from storage.objects o where o.bucket_id='aula2-justificantes' and o.name=s.justificante_ruta))
      or (c.tipo='APROBACION' and s.estado='AUTORIZADA' and s.revisado_en=c.version
        and exists(select 1 from public.aula2_autorizacion a where a.user_id=s.user_id and a.estado='ACTIVA' and a.origen='LIBRO_TEST')
        and exists(select 1 from auth.users u where u.id=s.user_id and u.email_confirmed_at is not null
          and lower(trim(s.email))=lower(trim(u.email)) and u.email ~ '^[^[:space:]@,;<>]+@[^[:space:]@,;<>]+\.[^[:space:]@,;<>]+$')
        and not exists(select 1 from public.aula2_administrador ad where ad.user_id=s.user_id))
    ));

  return query
    with siguiente as (
      select c.id from public.aula2_notificacion_cola c
      join public.aula2_solicitud_acceso s on s.id=c.solicitud_id
      where c.estado='PENDIENTE' and (
        (c.tipo='SOLICITUD' and s.estado='PENDIENTE' and s.justificante_ruta is not null
          and split_part(s.justificante_ruta,'/',1)=s.user_id::text
          and s.justificante_ruta ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(pdf|png|jpg|webp)$'
          and exists(select 1 from storage.objects o where o.bucket_id='aula2-justificantes' and o.name=s.justificante_ruta))
        or (c.tipo='APROBACION' and s.estado='AUTORIZADA' and s.revisado_en=c.version
          and exists(select 1 from public.aula2_autorizacion a where a.user_id=s.user_id and a.estado='ACTIVA' and a.origen='LIBRO_TEST')
          and exists(select 1 from auth.users u where u.id=s.user_id and u.email_confirmed_at is not null
            and lower(trim(s.email))=lower(trim(u.email)) and u.email ~ '^[^[:space:]@,;<>]+@[^[:space:]@,;<>]+\.[^[:space:]@,;<>]+$')
          and not exists(select 1 from public.aula2_administrador ad where ad.user_id=s.user_id))
      ) order by c.creado_en,c.id limit 1 for update of c,s skip locked
    ), reservado as (
      update public.aula2_notificacion_cola c set estado='EN_CURSO',lease=gen_random_uuid(),iniciado_en=now()
      from siguiente q where c.id=q.id returning c.id,c.tipo,c.lease,c.solicitud_id
    )
    select r.id,r.tipo,r.lease,case when r.tipo='APROBACION' then lower(trim(u.email)) else null end
    from reservado r join public.aula2_solicitud_acceso s on s.id=r.solicitud_id
    left join auth.users u on u.id=s.user_id;
end;
$$;
revoke all on function public.aula2_notificacion_reclamar() from public, anon, authenticated;
grant execute on function public.aula2_notificacion_reclamar() to service_role;

create function public.aula2_notificacion_finalizar(p_id uuid,p_lease uuid,p_estado text)
returns boolean language plpgsql security definer set search_path=''
as $$
declare v_count integer;
begin
  if p_estado is null or p_estado not in ('ENVIADA','INCIERTA') then raise exception 'ESTADO_NO_VALIDO'; end if;
  update public.aula2_notificacion_cola c set estado=p_estado,finalizado_en=now()
    where c.id=p_id and c.lease=p_lease and c.estado='EN_CURSO';
  get diagnostics v_count = row_count;
  return v_count=1 or exists(select 1 from public.aula2_notificacion_cola c
    where c.id=p_id and c.lease=p_lease and c.estado=p_estado);
end;
$$;
revoke all on function public.aula2_notificacion_finalizar(uuid,uuid,text) from public, anon, authenticated;
grant execute on function public.aula2_notificacion_finalizar(uuid,uuid,text) to service_role;
commit;
