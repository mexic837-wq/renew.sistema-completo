-- ==============================================================================
-- SECCIÓN "TAREAS"
-- Ejecutar una sola vez en el editor SQL de Supabase (repetirlo no hace daño).
--
--   - Las crean Admin/CEO: quién la recibe, colaboradores, nota, fecha y hora.
--   - La completa quien la recibe, quien la asignó o Admin/CEO.
--   - La ven sus participantes y Admin/CEO.
-- La app nunca escribe esta tabla directamente: todo pasa por /api/tareas en el
-- servidor, que valida los permisos, avisa por WhatsApp e invita en Google Calendar.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.tareas (
    id                TEXT PRIMARY KEY,
    nota              TEXT NOT NULL,
    fecha             TIMESTAMPTZ NOT NULL,
    asignada_por      TEXT NOT NULL,
    asignada_a        TEXT NOT NULL,
    colaborador_ids   JSONB NOT NULL DEFAULT '[]'::jsonb,
    estado            TEXT NOT NULL DEFAULT 'Pendiente' CHECK (estado IN ('Pendiente', 'Completada')),
    fecha_completada  TIMESTAMPTZ,
    completada_por    TEXT,
    -- Cuándo se mandó el recordatorio del día anterior (o cuándo se decidió que no aplica)
    recordatorio_en   TIMESTAMPTZ,
    google_event_id   TEXT,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS tareas_fecha_idx      ON public.tareas (fecha);
CREATE INDEX IF NOT EXISTS tareas_estado_idx     ON public.tareas (estado, fecha);
CREATE INDEX IF NOT EXISTS tareas_asignada_a_idx ON public.tareas (asignada_a);

-- Sin políticas: solo el servidor (llave de servicio) puede leer y escribir.
ALTER TABLE public.tareas ENABLE ROW LEVEL SECURITY;
