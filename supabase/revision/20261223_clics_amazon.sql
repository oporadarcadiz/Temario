BEGIN;
CREATE TABLE public.muestra_libro_clics_amazon_diarios (
  dia date PRIMARY KEY,
  clics bigint NOT NULL CHECK (clics > 0)
);
ALTER TABLE public.muestra_libro_clics_amazon_diarios ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.muestra_libro_clics_amazon_diarios FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.muestra_libro_clics_amazon_diarios TO service_role;
CREATE FUNCTION public.registrar_clic_amazon_libro_test()
RETURNS void
LANGUAGE sql SECURITY INVOKER
SET search_path = ''
AS $$
  INSERT INTO public.muestra_libro_clics_amazon_diarios(dia,clics)
  VALUES ((statement_timestamp() AT TIME ZONE 'Europe/Madrid')::date,1)
  ON CONFLICT (dia) DO UPDATE SET clics=public.muestra_libro_clics_amazon_diarios.clics+1;
$$;
REVOKE ALL ON FUNCTION public.registrar_clic_amazon_libro_test() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.registrar_clic_amazon_libro_test() TO service_role;
COMMIT;
