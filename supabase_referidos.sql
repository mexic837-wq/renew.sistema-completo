-- ==============================================================================
-- PROGRAMA DE REFERIDOS (Renew Water)
-- Copiar y ejecutar completo en el editor SQL de Supabase. Sirve igual la primera vez o para
-- actualizar una versión anterior: se puede repetir y no borra datos.
--
--   - referidores:        quien comparte su enlace (cualquier persona, entra con su teléfono).
--   - referidos:          cada persona que agregó quien refiere en su panel, o que registró un vendedor.
--   - referidos_premios:  un premio por cada proyecto terminado (proyecto_id único).
--   - referidos_premios_mes: el premio sorpresa de cada mes (lo ponen Admin y CEO).
--   - referidos_config:   montos por nivel y equipo que se puede escoger (se edita en Admin).
--   - referidos_codigos:  códigos de acceso por WhatsApp (se guardan cifrados).
-- La app nunca escribe estas tablas directamente: todo pasa por /api/referidos (referidos.js).
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.referidores (
    id                TEXT PRIMARY KEY,
    nombre            TEXT NOT NULL,
    telefono          TEXT NOT NULL UNIQUE,          -- 10 dígitos
    direccion         TEXT,
    codigo            TEXT NOT NULL UNIQUE,          -- identifica a quien refiere
    vendedor_id       TEXT,
    vendedor_nombre   TEXT,
    idioma            TEXT NOT NULL DEFAULT 'es' CHECK (idioma IN ('es', 'en')),
    creado_por        TEXT,                          -- vendedor que lo registró (vacío si entró solo)
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS referidores_vendedor_idx ON public.referidores (vendedor_id);

CREATE TABLE IF NOT EXISTS public.referidos (
    id                    TEXT PRIMARY KEY,
    referidor_id          TEXT NOT NULL REFERENCES public.referidores (id),
    nombre                TEXT NOT NULL,
    telefono              TEXT NOT NULL,
    direccion             TEXT,
    email                 TEXT,
    estado                TEXT NOT NULL DEFAULT 'Registrado'
                          CHECK (estado IN ('Registrado', 'En proceso', 'Instalado', 'Premio ganado', 'Cancelado', 'Vencido', 'No cuenta')),
    motivo                TEXT,                      -- por qué no cuenta (solo lo ve el equipo)
    lead_id               TEXT,
    cliente_id            TEXT,
    vendedor_id           TEXT,
    vendedor_nombre       TEXT,
    registrado_por        TEXT,                      -- vacío si lo agregó quien refiere
    registrado_por_nombre TEXT,
    acepta_contacto       BOOLEAN NOT NULL DEFAULT false,
    acepta_en             TIMESTAMPTZ,
    alerta_24h_en         TIMESTAMPTZ,
    vence_en              TIMESTAMPTZ NOT NULL,
    created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Gana el primero que lo refirió: un teléfono solo puede contar una vez
CREATE UNIQUE INDEX IF NOT EXISTS referidos_telefono_unico ON public.referidos (telefono) WHERE estado <> 'No cuenta';
CREATE INDEX IF NOT EXISTS referidos_referidor_idx ON public.referidos (referidor_id);
CREATE INDEX IF NOT EXISTS referidos_estado_idx    ON public.referidos (estado);

CREATE TABLE IF NOT EXISTS public.referidos_premios (
    id               TEXT PRIMARY KEY,
    referido_id      TEXT NOT NULL REFERENCES public.referidos (id),
    referidor_id     TEXT NOT NULL REFERENCES public.referidores (id),
    proyecto_id      TEXT NOT NULL UNIQUE,           -- nunca dos premios por el mismo proyecto
    numero           INTEGER NOT NULL,               -- qué número de premio es para ese referidor
    equipo           TEXT NOT NULL CHECK (equipo IN ('sistema', 'osmosis')),
    -- Montos que valían el día que se ganó: cambiar la configuración no los mueve
    monto_sistema    NUMERIC(10,2) NOT NULL,
    monto_osmosis    NUMERIC(10,2) NOT NULL,
    monto            NUMERIC(10,2) NOT NULL,
    venta            NUMERIC(12,2),                  -- precio de la Orden de Trabajo (solo Admin/CEO)
    opcion           TEXT CHECK (opcion IN ('dinero', 'equipo', 'especial')),
    opcion_nombre    TEXT,
    estado           TEXT NOT NULL DEFAULT 'Por aprobar' CHECK (estado IN ('Por aprobar', 'Aprobado', 'Pagado', 'Anulado')),
    motivo           TEXT,
    anulado_auto     BOOLEAN NOT NULL DEFAULT false, -- se anuló porque el proyecto se declinó
    aprobado_por     TEXT,
    aprobado_en      TIMESTAMPTZ,
    pagado_por       TEXT,
    pagado_en        TIMESTAMPTZ,
    referencia_pago  TEXT,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS referidos_premios_referidor_idx ON public.referidos_premios (referidor_id);
CREATE INDEX IF NOT EXISTS referidos_premios_estado_idx    ON public.referidos_premios (estado);

-- Premio sorpresa: uno por mes. Lo puede escoger quien ganó en ese mes, en lugar del dinero
CREATE TABLE IF NOT EXISTS public.referidos_premios_mes (
    mes             TEXT PRIMARY KEY CHECK (mes ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),   -- 2027-01
    nombre          TEXT NOT NULL,
    nombre_en       TEXT,
    descripcion     TEXT,
    descripcion_en  TEXT,
    foto            TEXT NOT NULL,
    puesto_por      TEXT,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Columnas agregadas después de la primera versión
ALTER TABLE public.referidos_premios ADD COLUMN IF NOT EXISTS mes TEXT;                -- mes en que se ganó (hora de Florida)
ALTER TABLE public.referidos         ADD COLUMN IF NOT EXISTS en_proceso_en TIMESTAMPTZ;
-- Acceso personal que se envía a un cliente desde su ficha o su proyecto (entra sin registrarse)
ALTER TABLE public.referidores       ADD COLUMN IF NOT EXISTS cliente_id    TEXT;        -- su ficha en clientes_maestro
ALTER TABLE public.referidores       ADD COLUMN IF NOT EXISTS acceso_hash   TEXT;        -- acceso pendiente de usar (cifrado); vacío si ya entró
ALTER TABLE public.referidores       ADD COLUMN IF NOT EXISTS acceso_expira TIMESTAMPTZ;
ALTER TABLE public.referidores       ADD COLUMN IF NOT EXISTS invitado_en   TIMESTAMPTZ;
ALTER TABLE public.referidores       ADD COLUMN IF NOT EXISTS invitado_por  TEXT;        -- quién se lo envió
CREATE INDEX IF NOT EXISTS referidores_cliente_idx ON public.referidores (cliente_id);
CREATE UNIQUE INDEX IF NOT EXISTS referidores_acceso_idx ON public.referidores (acceso_hash) WHERE acceso_hash IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.referidos_config (
    id              TEXT PRIMARY KEY,
    datos           JSONB NOT NULL,
    actualizado_por TEXT,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.referidos_codigos (
    telefono      TEXT PRIMARY KEY,
    codigo_hash   TEXT,
    expira_en     TIMESTAMPTZ,
    intentos      INTEGER NOT NULL DEFAULT 0,
    envios        INTEGER NOT NULL DEFAULT 0,
    ventana_desde TIMESTAMPTZ NOT NULL DEFAULT now(),
    ultimo_envio  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Sin políticas: solo el servidor (llave de servicio) puede leer y escribir.
ALTER TABLE public.referidores       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referidos         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referidos_premios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referidos_config  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referidos_codigos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referidos_premios_mes ENABLE ROW LEVEL SECURITY;
