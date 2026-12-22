-- =====================================================================
-- 0002 · Operaciones: cierres de tienda, facturas, pagos, movimientos,
--        arqueos, bitácora del correo e histórico
-- =====================================================================
-- Orden: cierres → facturas → gastos fijos → pagos programados → salidas →
-- movimientos (que apunta a todos los anteriores) → arqueos.

-- ---------------------------------------------------------------------
-- Cierres diarios de tienda (uno por local y día)
-- ---------------------------------------------------------------------
create table public.cierres (
  id uuid primary key default gen_random_uuid(),
  fecha date not null,
  local text not null check (local in ('La Mar','Bolívar')),
  saldo_inicial numeric(12,2),
  efectivo numeric(12,2),
  tarjeta numeric(12,2),
  cobranzas_anteriores numeric(12,2) not null default 0,
  liquidaciones numeric(12,2) not null default 0,
  ajuste numeric(12,2) not null default 0,
  total_egreso numeric(12,2),
  saldo_final numeric(12,2),
  os_registradas int, os_pagadas int, os_entregadas int, os_anuladas int,
  -- saldo_inicial + efectivo − egreso + cobranzas + liquidaciones + ajuste = saldo_final
  -- y Σ salidas = total_egreso (tolerancia 0.01). Lo calcula quien guarda el cierre.
  cuadra boolean not null,
  problemas_cuadre text[] not null default '{}',   -- explicación si no cuadra
  gmail_message_id text,
  pdf_path text,                                    -- ruta del PDF en Storage
  fuente text not null default 'correo' check (fuente in ('correo','importacion')),
  veces_recibido int not null default 1,            -- sube cuando llega un reenvío
  unique (fecha, local)
);
select interno.agregar_auditoria('public.cierres');

create table public.cierre_ordenes (
  id uuid primary key default gen_random_uuid(),
  cierre_id uuid not null references public.cierres on delete cascade,
  orden text,
  cliente text,
  efectivo numeric(12,2) not null default 0,
  tarjeta numeric(12,2) not null default 0
);
select interno.agregar_auditoria('public.cierre_ordenes');
create index on public.cierre_ordenes (cierre_id);

-- ---------------------------------------------------------------------
-- Por cobrar
-- ---------------------------------------------------------------------
create table public.facturas (
  id uuid primary key default gen_random_uuid(),
  numero text not null,
  fecha_emision date not null,
  vence date not null,
  cliente_id uuid not null references public.clientes,
  linea text references public.lineas_negocio,
  monto numeric(12,2) not null check (monto > 0),
  detraccion_pct numeric(5,2) not null default 0 check (detraccion_pct between 0 and 100),
  detalle text,
  anulada boolean not null default false,
  anulada_por uuid references auth.users, anulada_at timestamptz, motivo_anulacion text,
  origen text not null default 'manual' check (origen in ('manual','tienda')),
  cierre_id uuid references public.cierres,         -- si la creó un cierre de tienda
  constraint facturas_vence_despues check (vence >= fecha_emision)
);
select interno.agregar_auditoria('public.facturas');
create unique index facturas_numero_unico on public.facturas (numero) where not anulada;
create index on public.facturas (cliente_id);

-- ---------------------------------------------------------------------
-- Gastos que se repiten (plantillas)
-- ---------------------------------------------------------------------
create table public.gastos_fijos (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  categoria text references public.categorias,
  linea text references public.lineas_negocio,
  proveedor_id uuid references public.proveedores,
  tipo_pago text not null default 'otro'
    check (tipo_pago in ('sueldos','banco','proveedor','alquiler','servicios','impuestos','otro')),
  frecuencia text not null check (frecuencia in ('mensual','semanal','anual','unico','otra')),
  dia_pago int check (dia_pago between 1 and 31),   -- día del mes
  monto numeric(12,2),
  tipo_monto text not null check (tipo_monto in ('fijo','fijo_usd','variable')),
  monto_usd numeric(12,2),
  cuenta_id uuid references public.cuentas,         -- de dónde sale normalmente
  activo boolean not null default true,
  por_confirmar boolean not null default false,
  nota text
);
select interno.agregar_auditoria('public.gastos_fijos');

-- ---------------------------------------------------------------------
-- Pagos por hacer
-- ---------------------------------------------------------------------
create table public.pagos_programados (
  id uuid primary key default gen_random_uuid(),
  gasto_fijo_id uuid references public.gastos_fijos,
  periodo date,                                     -- 1.º del mes al que corresponde (si viene de gasto fijo)
  nombre text not null,
  tipo text not null default 'otro'
    check (tipo in ('sueldos','banco','proveedor','alquiler','servicios','impuestos','otro')),
  vence date,
  monto numeric(12,2),
  monto_estimado boolean not null default false,
  proveedor_id uuid references public.proveedores,
  cuenta_id uuid references public.cuentas,
  estado text not null default 'pendiente' check (estado in ('pendiente','pagado','anulado')),
  numero_documento text,
  detalle text
);
select interno.agregar_auditoria('public.pagos_programados');
-- Un gasto fijo genera un solo pago por periodo (la generación mensual es idempotente)
create unique index pagos_un_periodo on public.pagos_programados (gasto_fijo_id, periodo)
  where gasto_fijo_id is not null and estado <> 'anulado';
create index on public.pagos_programados (vence);

-- ---------------------------------------------------------------------
-- Cada salida de la caja de una tienda, como la escribió la tienda
-- ---------------------------------------------------------------------
create table public.salidas_caja (
  id uuid primary key default gen_random_uuid(),
  cierre_id uuid references public.cierres,
  fecha date not null,
  local text not null check (local in ('La Mar','Bolívar')),
  posicion int,                                     -- orden de la línea dentro del cierre
  motivo text,                                      -- «Gastos Varios - Gastos Varios», «ANULACIÓN DE OT»…
  detalle text not null default '',
  monto numeric(12,2) not null,
  tratamiento text not null
    check (tratamiento in ('gasto','deposito_banco','factura_por_cobrar','yape_tarjeta','dolares')),
  categoria text references public.categorias,
  cliente_id uuid references public.clientes,
  observacion text,
  clasificado_a_mano boolean not null default false, -- una persona corrigió la clasificación
  -- Si el cierre se reenvía, las salidas del envío anterior quedan con
  -- vigente=false (no se borran) y se cargan las nuevas.
  vigente boolean not null default true,
  aclarado boolean not null default false,
  aclarado_por uuid references auth.users,
  aclarado_at timestamptz,
  aclarado_nota text,
  constraint salidas_gasto_con_categoria
    check (tratamiento <> 'gasto' or categoria is not null)
);
select interno.agregar_auditoria('public.salidas_caja');
create index on public.salidas_caja (fecha);
create index on public.salidas_caja (cierre_id) where vigente;

-- ---------------------------------------------------------------------
-- El libro: cada vez que entra, sale o se mueve dinero
-- ---------------------------------------------------------------------
create table public.movimientos (
  id uuid primary key default gen_random_uuid(),
  fecha date not null,
  tipo text not null check (tipo in ('ingreso','egreso','traspaso')),
  monto numeric(12,2) not null check (monto > 0),   -- siempre en soles
  monto_usd numeric(12,2) check (monto_usd > 0),    -- si se pagó o cobró en dólares
  tipo_cambio numeric(8,4) check (tipo_cambio > 0),
  cuenta_id uuid not null references public.cuentas,          -- sale de (egreso/traspaso) o entra a (ingreso)
  cuenta_destino_id uuid references public.cuentas,           -- solo traspaso
  categoria text references public.categorias,
  linea text references public.lineas_negocio,                -- no aplica a traspasos
  cliente_id uuid references public.clientes,
  proveedor_id uuid references public.proveedores,
  medio text check (medio in ('efectivo','transferencia','yape_plin','tarjeta','dolares','cheque','detraccion')),
  comprobante text check (comprobante in ('factura','boleta','recibo_honorarios','ticket','recibo_simple','sin_comprobante')),
  comprobante_numero text,
  comprobante_foto text,                                      -- ruta en Storage
  factura_id uuid references public.facturas,                 -- si es cobro de factura
  pago_id uuid references public.pagos_programados,           -- si es pago de algo programado
  cierre_id uuid references public.cierres,                   -- si lo generó un cierre de tienda
  salida_id uuid references public.salidas_caja,             -- la salida de caja que lo originó
  detalle text,
  observado boolean not null default false,                   -- falta sustento / revisar
  anulado boolean not null default false,
  anulado_por uuid references auth.users,
  anulado_at timestamptz,
  motivo_anulacion text,
  origen text not null default 'manual'
    check (origen in ('manual','cierre_correo','pago_programado','arqueo','importacion')),

  constraint mov_traspaso_tiene_destino check (
    (tipo = 'traspaso' and cuenta_destino_id is not null and cuenta_destino_id <> cuenta_id)
    or (tipo <> 'traspaso' and cuenta_destino_id is null)),
  constraint mov_traspaso_sin_linea check (tipo <> 'traspaso' or linea is null),
  constraint mov_usd_completo check ((monto_usd is null) = (tipo_cambio is null)),
  constraint mov_anulacion_completa check (
    not anulado or (anulado_at is not null and coalesce(motivo_anulacion,'') <> ''))
);
select interno.agregar_auditoria('public.movimientos');
create index on public.movimientos (fecha);
create index on public.movimientos (cuenta_id);
create index on public.movimientos (cuenta_destino_id) where cuenta_destino_id is not null;
create index on public.movimientos (factura_id) where factura_id is not null;
create index on public.movimientos (cierre_id) where cierre_id is not null;
create index on public.movimientos (pago_id) where pago_id is not null;

-- ---------------------------------------------------------------------
-- Conteo físico de una caja
-- ---------------------------------------------------------------------
create table public.arqueos (
  id uuid primary key default gen_random_uuid(),
  fecha date not null,
  cuenta_id uuid not null references public.cuentas,
  saldo_sistema numeric(12,2) not null,
  contado numeric(12,2) not null check (contado >= 0),
  diferencia numeric(12,2) generated always as (contado - saldo_sistema) stored,
  nota text,
  movimiento_ajuste_id uuid references public.movimientos
);
select interno.agregar_auditoria('public.arqueos');
create index on public.arqueos (cuenta_id, fecha desc);

-- ---------------------------------------------------------------------
-- Bitácora de la lectura de correos
-- ---------------------------------------------------------------------
create table public.lecturas_correo (
  id uuid primary key default gen_random_uuid(),
  ejecutada_at timestamptz not null default now(),
  disparada_por text not null default 'cron' check (disparada_por in ('cron','manual')),
  mensajes_vistos int,
  cierres_nuevos int,
  cierres_reemplazados int,
  errores jsonb not null default '[]'
);
select interno.agregar_auditoria('public.lecturas_correo');

-- ---------------------------------------------------------------------
-- Movimientos del banco antes de usar el sistema (jul–set 2026)
-- Solo para el reporte mes a mes.
-- ---------------------------------------------------------------------
create table public.historico_empresa (
  id uuid primary key default gen_random_uuid(),
  mes date not null check (extract(day from mes) = 1),
  tipo text not null check (tipo in ('ingreso','egreso')),
  concepto text not null,
  es_mina boolean not null default false,
  monto numeric(12,2) not null,
  unique (mes, tipo, concepto)
);
select interno.agregar_auditoria('public.historico_empresa');

-- ---------------------------------------------------------------------
-- Historial de cambios: qué tenía la fila antes de cada edición
-- (updated_by solo guarda al último que editó; aquí queda todo).
-- ---------------------------------------------------------------------
create table public.historial_cambios (
  id bigint generated always as identity primary key,
  tabla text not null,
  fila_id uuid not null,
  accion text not null check (accion in ('update','delete')),
  antes jsonb not null,
  despues jsonb,
  hecho_por uuid,
  hecho_at timestamptz not null default now()
);
create index on public.historial_cambios (tabla, fila_id);
