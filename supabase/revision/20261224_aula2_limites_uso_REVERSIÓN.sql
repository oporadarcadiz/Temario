-- Revertir antes el código de Cloudflare que llama a la función.
BEGIN;
DROP FUNCTION IF EXISTS public.aula2_consumir_limite(text,text,integer);
DROP TABLE IF EXISTS public.aula2_limite_uso;
COMMIT;
