-- ==============================================================================
-- QUIÉN PUEDE ABRIR LAS APLICACIONES DE CRÉDITO
-- Ejecutar una sola vez en el editor SQL de Supabase (repetirlo no hace daño).
--
-- OJO: al crear esta tabla se enciende la protección. En unos 5 minutos el servidor pasa todas las
-- aplicaciones a un almacén privado y los enlaces empiezan a pedir un código de WhatsApp.
-- Por eso los teléfonos autorizados se agregan en la misma ejecución (abajo hay un ejemplo).
-- ==============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.creditos_accesos (
    telefono      TEXT PRIMARY KEY,               -- con código de país, solo números
    nombre        TEXT,
    activo        BOOLEAN NOT NULL DEFAULT true,  -- false = ya no puede entrar
    codigo_hash   TEXT,
    expira_en     TIMESTAMPTZ,
    intentos      INTEGER NOT NULL DEFAULT 0,
    envios        INTEGER NOT NULL DEFAULT 0,
    ventana_desde TIMESTAMPTZ,
    ultimo_envio  TIMESTAMPTZ
);

-- Sin políticas: solo el servidor (llave de servicio) puede leer y escribir.
ALTER TABLE public.creditos_accesos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.creditos_accesos FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.creditos_accesos TO service_role;

-- Los teléfonos reales no se guardan en este archivo.
-- INSERT INTO public.creditos_accesos (telefono) VALUES ('14075550101') ON CONFLICT (telefono) DO UPDATE SET activo = true;

COMMIT;

NOTIFY pgrst, 'reload schema';
