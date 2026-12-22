-- PROPUESTA DE REVERSIÓN. NO ejecutar de forma automática.
-- Antes: pausar el activador privado Apps Script y esperar que no haya envíos
-- en curso (o conservarlos como INCIERTA para conciliación manual).
-- Deshabilitar también rama/endpoint de avisos si procede.
-- Fase 1: bloqueo reversible, conserva toda la evidencia y evita reenvíos.
begin;
revoke execute on function public.aula2_notificacion_reclamar() from service_role;
revoke execute on function public.aula2_notificacion_finalizar(uuid,uuid,text) from service_role;
commit;

-- Para reactivar la MISMA versión, solamente con autorización posterior,
-- restaurar sus dos GRANT EXECUTE y después su activador. No reinstalar el
-- SQL inicial: conservar cola, fecha de corte y deduplicación.
--
-- Fase 2 OPCIONAL: desinstalación total SOLO si la cola nunca ha tenido eventos
-- o se ha archivado y aprobado expresamente un plan que no reproduzca avisos.
-- No usar CASCADE. Este bloque está deliberadamente comentado.
-- begin;
-- do $$ begin
--   if exists(select 1 from public.aula2_notificacion_cola) then
--     raise exception 'COLA_NO_VACIA: conservar historial; utilizar solo fase 1';
--   end if;
-- end $$;
-- drop function public.aula2_notificacion_finalizar(uuid,uuid,text);
-- drop function public.aula2_notificacion_reclamar();
-- drop table public.aula2_notificacion_cola;
-- drop table public.aula2_notificacion_config;
-- commit;
-- No modifica solicitudes, autorizaciones, administradores, objetos,
-- autenticación, preguntas, explicaciones, fichas ni ninguna función anterior.
