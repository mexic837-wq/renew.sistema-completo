-- ==============================================================================
-- RECORDATORIOS DE FASES SIN COMPLETAR
-- Ejecutar una sola vez en el editor SQL de Supabase (repetirlo no hace daño).
--
-- Cuenta cuántas veces se le recordó al vendedor cada fase de cada proyecto (máximo 3).
-- Solo la usa el servidor (fases-recordatorios.js); no cambia ninguna tabla que ya existe.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.fases_recordatorios (
    proyecto_id TEXT NOT NULL,
    fase_id     TEXT NOT NULL,
    veces       INTEGER NOT NULL DEFAULT 0,
    ultimo      TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (proyecto_id, fase_id)
);

-- Sin políticas: solo el servidor (llave de servicio) puede leer y escribir.
ALTER TABLE public.fases_recordatorios ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.fases_recordatorios TO service_role;

NOTIFY pgrst, 'reload schema';
