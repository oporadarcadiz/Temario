-- Detener primero el trabajador de Gmail; no cambia ninguna autorización.
begin;
update public.aula4_notificacion_config set habilitada=false;
drop function public.aula4_notificacion_reclamar();
drop function public.aula4_notificacion_finalizar(uuid,uuid,text);
drop table public.aula4_notificacion_cola;
drop table public.aula4_notificacion_config;
commit;
