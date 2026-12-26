-- ==============================================================================
-- RECORDATORIO DE SERVICIOS INCOMPLETOS
-- Ejecutar una sola vez en el editor SQL de Supabase (repetirlo no hace daño).
--
-- Da a n8n (n8n/servicios-incompletos.json) los servicios ya realizados a los que les
-- faltan fotos, firma o monto: de los últimos 14 días, hasta 3 avisos cada uno, uno cada 2 días.
-- ==============================================================================

ALTER TABLE public.servicios_mantenimiento
  ADD COLUMN IF NOT EXISTS last_reminder_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS reminder_count   INTEGER NOT NULL DEFAULT 0;

CREATE OR REPLACE FUNCTION public.servicios_incompletos()
RETURNS TABLE (
  servicio_id TEXT, cliente_nombre TEXT, tipo TEXT, unidad TEXT, fecha_realizado TIMESTAMPTZ,
  notas_realizado TEXT, fotos JSONB, firma_url TEXT, monto_cobrar NUMERIC,
  reminder_count INTEGER, usuario_id TEXT, usuario_nombre TEXT, usuario_telefono TEXT
) LANGUAGE sql STABLE AS $$
  SELECT s.id, c.nombre::text, s.tipo, s.unidad, s.fecha_realizado,
         s.notas_realizado, s.fotos, s.firma_url, s.monto_cobrar::numeric,
         s.reminder_count, u.id::text, u.nombre::text, u.telefono::text
  FROM servicios_mantenimiento s
  JOIN clientes_maestro c ON c.id::text = s.cliente_id
  -- Los técnicos asignados; si no hay ninguno, quien lo marcó como realizado
  JOIN usuarios u ON u.id::text IN (
        SELECT jsonb_array_elements_text(s.tecnico_ids)
        UNION ALL
        SELECT s.realizado_por WHERE jsonb_array_length(s.tecnico_ids) = 0)
  WHERE s.estado = 'Realizado'
    AND s.fecha_realizado BETWEEN now() - interval '14 days' AND now() - interval '2 hours'
    AND (jsonb_array_length(s.fotos) = 0
         OR COALESCE(btrim(s.firma_url), '') = ''
         OR (s.monto_cobrar IS NULL AND s.tipo NOT ILIKE '%garant%'))
    AND s.reminder_count < 3
    AND (s.last_reminder_at IS NULL OR s.last_reminder_at < now() - interval '47 hours')
    AND COALESCE(u.is_suspended, false) = false
    AND COALESCE(btrim(u.telefono), '') <> ''
  ORDER BY s.fecha_realizado
  LIMIT 40;
$$;

REVOKE ALL ON FUNCTION public.servicios_incompletos() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.servicios_incompletos() TO service_role;
NOTIFY pgrst, 'reload schema';
