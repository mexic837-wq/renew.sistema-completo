-- ==============================================================================
-- SECCIÓN "SERVICIOS" (mantenimientos a clientes que ya están en el sistema)
-- Ejecutar una sola vez en el editor SQL de Supabase.
--
-- Cada fila es una visita de mantenimiento:
--   - Se crea a mano (Admin/CEO para cualquier cliente; vendedores solo para los suyos).
--   - Estados: Pendiente → Realizado.
--   - Unidades: Renew Water y Renew Solar.
--   - Se sincroniza con Google Calendar (google_event_id) e invita a los técnicos.
-- La app nunca escribe esta tabla directamente: todo pasa por /api/servicios en el
-- servidor, que valida los permisos.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.servicios_mantenimiento (
    id                 TEXT PRIMARY KEY,
    cliente_id         TEXT NOT NULL,
    proyecto_id        TEXT,
    unidad             TEXT NOT NULL CHECK (unidad IN ('Renew Water', 'Renew Solar')),
    tipo               TEXT NOT NULL DEFAULT 'Mantenimiento',
    descripcion        TEXT,
    fecha_programada   TIMESTAMPTZ NOT NULL,
    duracion_min       INTEGER NOT NULL DEFAULT 60,
    tecnico_ids        JSONB NOT NULL DEFAULT '[]'::jsonb,
    estado             TEXT NOT NULL DEFAULT 'Pendiente' CHECK (estado IN ('Pendiente', 'Realizado')),
    -- Lo que se registra al marcarlo como realizado
    trabajo_realizado  TEXT,
    notas_realizado    TEXT,
    fotos              JSONB NOT NULL DEFAULT '[]'::jsonb,
    firma_url          TEXT,
    fecha_realizado    TIMESTAMPTZ,
    realizado_por      TEXT,
    -- Control
    creado_por         TEXT,
    google_event_id    TEXT,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS servicios_mant_cliente_idx ON public.servicios_mantenimiento (cliente_id);
CREATE INDEX IF NOT EXISTS servicios_mant_fecha_idx   ON public.servicios_mantenimiento (fecha_programada);
CREATE INDEX IF NOT EXISTS servicios_mant_estado_idx  ON public.servicios_mantenimiento (estado);

-- Sin políticas: solo el servidor (llave de servicio) puede leer y escribir.
ALTER TABLE public.servicios_mantenimiento ENABLE ROW LEVEL SECURITY;
