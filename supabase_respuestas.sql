-- ==============================================================================
-- RESPUESTA "SÍ / NO" EN SERVICIOS Y TAREAS
-- Ejecutar una sola vez en el editor SQL de Supabase (repetirlo no hace daño).
--
-- Guarda, por cada persona asignada, si aceptó o no y por qué:
--   { "<id de usuario>": { "pedida": fecha, "por": quién asignó,
--                          "acepta": true | false, "motivo": texto, "fecha": fecha } }
-- (En Clientes no hace falta nada: va dentro de su historial de asignaciones.)
-- ==============================================================================

ALTER TABLE public.servicios_mantenimiento ADD COLUMN IF NOT EXISTS respuestas JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.tareas                  ADD COLUMN IF NOT EXISTS respuestas JSONB NOT NULL DEFAULT '{}'::jsonb;

-- Que la API vea las columnas nuevas de inmediato
NOTIFY pgrst, 'reload schema';
