BEGIN;
CREATE TABLE public.muestra_libro_descargas_diarias (
    dia date PRIMARY KEY,
    descargas bigint NOT NULL CHECK (descargas > 0)
);
ALTER TABLE public.muestra_libro_descargas_diarias ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.muestra_libro_descargas_diarias FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.muestra_libro_descargas_diarias TO service_role;
CREATE FUNCTION public.registrar_descarga_muestra_libro()
RETURNS void
LANGUAGE sql SECURITY INVOKER
SET search_path = ''
AS $$
  INSERT INTO public.muestra_libro_descargas_diarias(dia,descargas)
  VALUES ((statement_timestamp() AT TIME ZONE 'Europe/Madrid')::date,1)
  ON CONFLICT (dia) DO UPDATE
    SET descargas = public.muestra_libro_descargas_diarias.descargas + 1;
$$;
REVOKE ALL ON FUNCTION public.registrar_descarga_muestra_libro() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.registrar_descarga_muestra_libro() TO service_role;
COMMIT;
