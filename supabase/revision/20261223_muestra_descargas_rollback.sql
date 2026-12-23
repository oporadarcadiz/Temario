-- Ejecutar solo después de retirar el botón y exportar las cifras si se desean conservar.
BEGIN;
DROP FUNCTION public.registrar_descarga_muestra_libro();
DROP TABLE public.muestra_libro_descargas_diarias;
COMMIT;
