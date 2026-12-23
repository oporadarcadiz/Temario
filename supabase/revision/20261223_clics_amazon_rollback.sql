-- Retirar previamente la integración y exportar el contador si se desea conservar.
BEGIN;
DROP FUNCTION public.registrar_clic_amazon_libro_test();
DROP TABLE public.muestra_libro_clics_amazon_diarios;
COMMIT;
