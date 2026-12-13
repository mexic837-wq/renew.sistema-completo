-- ==============================================================================
-- Pasar a "En Proceso" (proyecto en la FASE 1) a los clientes que están en
-- Prospecto y tienen una Aplicación de Crédito hecha.
--
-- Criterio:
--   - Tiene aplicación de crédito: adjuntos_oficina.app_url, credit_app_url
--     o adjuntos_oficina.ultima_credit_fecha.
--   - Está en Prospecto: no tiene ningún proyecto y no está Declinado ni Cancelado.
--   - Unidad: Renew Home si su departamento es Home (y no Water); si no, Renew Water.
--   - El proyecto queda con la fecha de la aplicación de crédito.
--
-- Uso en el editor SQL de Supabase:
--   1) Ejecuta solo el PASO 1 para ver la lista (no cambia nada).
--   2) Si la lista está bien, ejecuta el PASO 2 completo (de BEGIN a COMMIT).
-- ==============================================================================


-- ─── PASO 1: VER LA LISTA (no cambia nada) ────────────────────────────────────
WITH candidatos AS (
  SELECT c.id, c.nombre,
         CASE WHEN (coalesce(c.departamento, '') || ' ' || coalesce(c.departamentos_activos::text, '')) ILIKE '%home%'
               AND (coalesce(c.departamento, '') || ' ' || coalesce(c.departamentos_activos::text, '')) NOT ILIKE '%water%'
              THEN 'home' ELSE 'water' END AS unidad,
         coalesce(
           CASE WHEN c.adjuntos_oficina->>'ultima_credit_fecha' ~ '^\d{4}-\d{2}-\d{2}' THEN left(c.adjuntos_oficina->>'ultima_credit_fecha', 10) END,
           CASE WHEN c.fecha_inicio::text ~ '^\d{4}-\d{2}-\d{2}' THEN left(c.fecha_inicio::text, 10) END,
           CASE WHEN c.fecha::text ~ '^\d{4}-\d{2}-\d{2}' THEN left(c.fecha::text, 10) END,
           to_char(now(), 'YYYY-MM-DD')
         )::date AS fecha_aplicacion
  FROM public.clientes_maestro c
  WHERE (coalesce(c.adjuntos_oficina->>'app_url', '') <> ''
         OR coalesce(c.credit_app_url, '') <> ''
         OR coalesce(c.adjuntos_oficina->>'ultima_credit_fecha', '') <> '')
    AND NOT EXISTS (SELECT 1 FROM public.proyectos_dinamicos p WHERE p.cliente_id = c.id)
    AND (coalesce(c.macro_estado, '') || ' ' || coalesce(c.estado, '')) NOT ILIKE '%declinad%'
    AND (coalesce(c.macro_estado, '') || ' ' || coalesce(c.estado, '')) NOT ILIKE '%cancelad%'
)
SELECT k.nombre, k.id, pip.nombre AS pipeline, f.nombre AS fase_1, k.fecha_aplicacion
FROM candidatos k
LEFT JOIN LATERAL (
  SELECT * FROM public.admin_pipelines ap WHERE ap.nombre ILIKE '%' || k.unidad || '%' ORDER BY ap.nombre LIMIT 1
) pip ON true
LEFT JOIN LATERAL (
  SELECT * FROM public.admin_fases af WHERE af.pipeline_id = pip.id ORDER BY af.orden ASC LIMIT 1
) f ON true
ORDER BY k.fecha_aplicacion DESC;


-- ─── PASO 2: APLICAR EL CAMBIO ────────────────────────────────────────────────
BEGIN;

CREATE TEMP TABLE _credito_a_proceso ON COMMIT DROP AS
WITH candidatos AS (
  SELECT c.id, c.nombre, c.vendedor_asignado_id,
         coalesce(c.adjuntos_oficina->>'app_url', c.credit_app_url) AS pdf_url,
         CASE WHEN (coalesce(c.departamento, '') || ' ' || coalesce(c.departamentos_activos::text, '')) ILIKE '%home%'
               AND (coalesce(c.departamento, '') || ' ' || coalesce(c.departamentos_activos::text, '')) NOT ILIKE '%water%'
              THEN 'home' ELSE 'water' END AS unidad,
         coalesce(
           CASE WHEN c.adjuntos_oficina->>'ultima_credit_fecha' ~ '^\d{4}-\d{2}-\d{2}' THEN left(c.adjuntos_oficina->>'ultima_credit_fecha', 10) END,
           CASE WHEN c.fecha_inicio::text ~ '^\d{4}-\d{2}-\d{2}' THEN left(c.fecha_inicio::text, 10) END,
           CASE WHEN c.fecha::text ~ '^\d{4}-\d{2}-\d{2}' THEN left(c.fecha::text, 10) END,
           to_char(now(), 'YYYY-MM-DD')
         )::date AS fecha_aplicacion
  FROM public.clientes_maestro c
  WHERE (coalesce(c.adjuntos_oficina->>'app_url', '') <> ''
         OR coalesce(c.credit_app_url, '') <> ''
         OR coalesce(c.adjuntos_oficina->>'ultima_credit_fecha', '') <> '')
    AND NOT EXISTS (SELECT 1 FROM public.proyectos_dinamicos p WHERE p.cliente_id = c.id)
    AND (coalesce(c.macro_estado, '') || ' ' || coalesce(c.estado, '')) NOT ILIKE '%declinad%'
    AND (coalesce(c.macro_estado, '') || ' ' || coalesce(c.estado, '')) NOT ILIKE '%cancelad%'
)
SELECT k.id AS cliente_id, k.nombre, k.vendedor_asignado_id, k.pdf_url, k.fecha_aplicacion,
       pip.id AS pipeline_id, pip.nombre AS pipeline, f.id AS fase_id, f.nombre AS fase,
       'proy_cred_' || substr(md5(random()::text || k.id), 1, 10) AS proyecto_id
FROM candidatos k
JOIN LATERAL (
  SELECT * FROM public.admin_pipelines ap WHERE ap.nombre ILIKE '%' || k.unidad || '%' ORDER BY ap.nombre LIMIT 1
) pip ON true
JOIN LATERAL (
  SELECT * FROM public.admin_fases af WHERE af.pipeline_id = pip.id ORDER BY af.orden ASC LIMIT 1
) f ON true;

-- 2a. Crear el proyecto en la fase 1
INSERT INTO public.proyectos_dinamicos (id, cliente_id, pipeline_id, fase_id, responsable_id, fecha, estado)
SELECT proyecto_id, cliente_id, pipeline_id, fase_id, vendedor_asignado_id, fecha_aplicacion, 'Activo'
FROM _credito_a_proceso;

-- 2b. Si la fase 1 tiene un campo "Aplicación de Crédito", se llena con el PDF (no avanza de fase)
INSERT INTO public.respuestas_dinamicas (id, proyecto_id, campo_id, valor)
SELECT 'resp_cred_' || substr(md5(random()::text || t.proyecto_id), 1, 10), t.proyecto_id, cf.id, t.pdf_url
FROM _credito_a_proceso t
JOIN LATERAL (
  SELECT id FROM public.admin_campos_formulario acf
  WHERE acf.fase_id = t.fase_id AND acf.tipo ~* 'cr[eé]dito'
  LIMIT 1
) cf ON true
WHERE coalesce(t.pdf_url, '') <> '';

-- 2c. El cliente pasa a "En Proceso"
UPDATE public.clientes_maestro c
SET estado = 'En Proceso', macro_estado = 'En Proceso'
FROM _credito_a_proceso t
WHERE c.id = t.cliente_id;

-- Resultado: quiénes se movieron
SELECT nombre, pipeline, fase, fecha_aplicacion FROM _credito_a_proceso ORDER BY fecha_aplicacion DESC;

COMMIT;
