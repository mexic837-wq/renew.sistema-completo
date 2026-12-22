-- ==============================================================================
-- TAREAS VINCULADAS A UN CLIENTE
-- Ejecutar una sola vez en el editor SQL de Supabase (repetirlo no hace daño).
-- Las tareas que se crean desde la ficha de un cliente guardan de quién son.
-- ==============================================================================

ALTER TABLE public.tareas ADD COLUMN IF NOT EXISTS cliente_id     TEXT;
ALTER TABLE public.tareas ADD COLUMN IF NOT EXISTS cliente_nombre TEXT;
CREATE INDEX IF NOT EXISTS tareas_cliente_idx ON public.tareas (cliente_id);

NOTIFY pgrst, 'reload schema';
