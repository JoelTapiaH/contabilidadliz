-- =====================================================================
-- Lavandería Liz · App de finanzas
-- 0001 · Tablas base: catálogos, cuentas, personas, clientes y proveedores
-- =====================================================================
-- Convención: todas las tablas llevan created_at, created_by, updated_at y
-- updated_by. Los triggers de 0003 los llenan solos con auth.uid().

-- Esquema para funciones internas. No se expone por la API de Supabase
-- (solo «public» se expone), así nadie puede llamarlas desde el navegador.
create schema if not exists interno;
grant usage on schema interno to authenticated, service_role;

-- Columnas de auditoría que se repiten (se agregan con esta función auxiliar
-- para no copiar las cuatro líneas en cada tabla).
create or replace function interno.agregar_auditoria(tabla regclass)
returns void language plpgsql as $$
begin
  execute format('alter table %s
    add column if not exists created_at timestamptz not null default now(),
    add column if not exists created_by uuid references auth.users,
    add column if not exists updated_at timestamptz,
    add column if not exists updated_by uuid references auth.users', tabla);
end $$;

-- ---------------------------------------------------------------------
-- Catálogos
-- ---------------------------------------------------------------------
create table public.lineas_negocio (
  codigo text primary key,
  nombre text not null,
  orden  int not null default 99
);
select interno.agregar_auditoria('public.lineas_negocio');

create table public.categorias (
  codigo text primary key,
  nombre text not null unique,
  tipo   text not null check (tipo in ('ingreso','egreso','traspaso')),
  orden  int not null default 99,
  activa boolean not null default true
);
select interno.agregar_auditoria('public.categorias');

-- ---------------------------------------------------------------------
-- Cuentas: dónde está el dinero
-- ---------------------------------------------------------------------
create table public.cuentas (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique,            -- clave estable: 'bcp', 'caja_lamar', 'cc_marisol'…
  nombre text not null,
  tipo text not null check (tipo in ('banco','caja_local','caja_chica')),
  responsable text,
  numero text,
  local text check (local in ('La Mar','Bolívar')),
  moneda text not null default 'PEN' check (moneda in ('PEN','USD')),
  saldo_inicial numeric(12,2) not null default 0,
  fecha_saldo_inicial date not null,
  saldo_por_confirmar boolean not null default false,
  activa boolean not null default true,
  orden int default 99,
  constraint cuentas_local_solo_caja_local
    check ((tipo = 'caja_local') = (local is not null))
);
select interno.agregar_auditoria('public.cuentas');
create unique index cuentas_un_local on public.cuentas (local) where tipo = 'caja_local' and activa;

-- ---------------------------------------------------------------------
-- Personas con acceso (una fila por usuario invitado)
-- ---------------------------------------------------------------------
create table public.perfiles (
  user_id uuid primary key references auth.users on delete cascade,
  nombre text not null,
  rol text not null check (rol in ('admin','caja_chica','lectura')),
  cuenta_caja_chica uuid references public.cuentas,
  activo boolean not null default true,
  constraint perfiles_caja_chica_tiene_cuenta
    check ((rol = 'caja_chica') = (cuenta_caja_chica is not null))
);
select interno.agregar_auditoria('public.perfiles');

-- ---------------------------------------------------------------------
-- Clientes y proveedores
-- ---------------------------------------------------------------------
create table public.clientes (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  tipo text not null check (tipo in ('mina','b2b','b2c')),
  ruc_dni text,
  contacto text,
  plazo_dias int not null default 30,
  detraccion_pct numeric(5,2) not null default 0 check (detraccion_pct between 0 and 100),
  activo boolean not null default true,
  -- Palabras que, si aparecen en el detalle de una salida de caja, identifican
  -- al cliente (p. ej. {'VO HOTELES'}). En mayúsculas y sin tildes.
  alias text[] not null default '{}'
);
select interno.agregar_auditoria('public.clientes');
create unique index clientes_nombre_unico on public.clientes (lower(nombre));

create table public.proveedores (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  rubro text,
  ruc text,
  contacto text,
  plazo_dias int not null default 0,
  activo boolean not null default true
);
select interno.agregar_auditoria('public.proveedores');
create unique index proveedores_nombre_unico on public.proveedores (lower(nombre));
