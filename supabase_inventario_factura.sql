-- Inventario: datos opcionales de la factura en las entradas de material (+)
ALTER TABLE public.historial_inventario
  ADD COLUMN IF NOT EXISTS factura_numero text,
  ADD COLUMN IF NOT EXISTS factura_url    text,
  ADD COLUMN IF NOT EXISTS fecha_factura  date;

-- Refresca la caché de columnas de la API de Supabase
NOTIFY pgrst, 'reload schema';
