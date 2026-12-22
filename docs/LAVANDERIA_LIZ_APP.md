# Lavandería Liz · App de finanzas

Especificación para construir la aplicación con **Next.js + Supabase + Vercel**.
Preparada el 22/12/2026 a partir del trabajo de consultoría con JJ Servicios Liz E.I.R.L. (Huaraz, Áncash, Perú).

Archivos que acompañan este documento (ponerlos en la carpeta del proyecto, en `docs/`):
- `datos_iniciales_jul_dic_2026.json`: 289 cierres diarios, 1,081 salidas de caja y 5 facturas de tienda de diciembre, ya limpios y clasificados.
- `parse_cierre_referencia.py`: lector de cierres en Python, probado con los 36 cierres de diciembre (todos cuadran). Es la referencia para escribir el lector en TypeScript.

Mockup de las pantallas (8 pantallas, con datos reales): https://claude.ai/artifact/GaTrmhX6af9eAHfzEQCsAc

---

## 1. Qué es y para quién

Programa interno para controlar la plata de la empresa: lo que entra, lo que sale, dónde está el dinero, quién debe rendir, quién nos debe y qué hay que pagar. Reemplaza los Excel desordenados y la «caja chica sin rendir» (S/ 93,200 entre julio y setiembre).

**La empresa**
- JJ Servicios Liz E.I.R.L. Una sola cuenta bancaria: **BCP 375-1757899-0-31**.
- Líneas de negocio:
  - **Lavandería:** dos locales, La Mar (Jr. José de la Mar 674) y Bolívar (Jr. Simón Bolívar 707), más un «nuevo local».
  - **Servicios a mina:** Lincuna paga vía Santander y Norcobre vía Interproveedores.
  - **Vehículos:** camión y combi.
  - **Taller y tienda.**
  - **Gastos personales de la dueña:** se registran como **retiro**, no como gasto del negocio.
- Clientes:
  - 2 minas;
  - varios B2B (VO Hoteles S.A.C., Hotel Cordillera Blanca E.I.R.L., Depamia, Grupo Andes Mágicos, Vravia, Pampa Nevada, Ministerio Público…);
  - muchos B2C que pagan en el mostrador.
- Moneda: soles (S/). Algunos pagos son en dólares (alquiler La Mar y cuota del camión) y algunos clientes pagan en dólares en tienda.

**Usuarios y permisos**

| Persona | Rol | Puede |
|---|---|---|
| Ladmila (Gerente de Finanzas) | `admin` | Ver y editar todo, aprobar pagos, anular movimientos, configurar |
| Administradora (nombre por confirmar) | `admin` | Igual que Ladmila |
| Marisol Rimac | `caja_chica` | Registrar gastos de **su** caja chica, ver solo su caja y sus movimientos |
| Alipio Tapia | `caja_chica` | Igual que Marisol, con su propia caja |
| Dueña (opcional) | `lectura` | Ver todo, sin editar |

Reglas que no se negocian:
- **Nada se borra.** Un movimiento mal hecho se **anula** (queda visible, tachado, con quién y cuándo) y se registra el correcto.
- **Cada registro guarda quién lo hizo y cuándo**, y si se editó, quién y cuándo.
- **Las cajas chicas son cuentas.** Darle dinero a Marisol es un **traspaso** del banco a «Caja chica Marisol Rimac». Cada gasto que ella hace sale de su caja. **El saldo de su caja es lo que debe rendir.**

---

## 2. Stack

- **Next.js** (App Router, TypeScript) + **Tailwind**. Interfaz en español (Perú) y fechas `dd/mm/aaaa`. Montos formateados `S/ 1,234.56`. Zona horaria `America/Lima`.
- **Supabase:**
  - Postgres con RLS;
  - Auth por email con enlace mágico o contraseña, sin registro público (solo invitados);
  - Storage para las fotos de comprobantes.
- **Vercel:** hosting y **Vercel Cron** para leer los correos todos los días. Plan Pro, porque el Hobby es solo para uso no comercial.
- **Gmail API** (googleapis) para leer `operaciones@lavanderializ.com`, que es Google Workspace. Usar una app OAuth **interna** del Workspace con alcance `gmail.readonly` y guardar el refresh token en variables de entorno de Vercel. Si no se puede, usar una cuenta de servicio con delegación de dominio.
- **Lectura de PDF:** `pdfjs-dist` (o `unpdf`) agrupando el texto por coordenadas `y` para rearmar las líneas, y por `x` para distinguir las columnas EFECTIVO y TARJETA. Ver la sección 5.
- Respaldos: si el Supabase es plan Free (no tiene backups), un cron semanal que exporte todas las tablas a CSV y las guarde en Storage o las envíe por correo.

Variables de entorno: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN`, `GMAIL_USER=operaciones@lavanderializ.com`, `CRON_SECRET`.

---

## 3. Modelo de datos (Supabase / Postgres)

Todas las tablas tienen `id uuid default gen_random_uuid()`, `created_at`, `created_by uuid references auth.users`, `updated_at` y `updated_by`.

```sql
-- Personas con acceso
create table perfiles (
  user_id uuid primary key references auth.users,
  nombre text not null,
  rol text not null check (rol in ('admin','caja_chica','lectura')),
  cuenta_caja_chica uuid  -- para rol caja_chica: su cuenta
);

-- Dónde está el dinero
create table cuentas (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,              -- 'Banco BCP', 'Caja La Mar', 'Caja chica Marisol Rimac'
  tipo text not null check (tipo in ('banco','caja_local','caja_chica')),
  responsable text,
  numero text,
  local text check (local in ('La Mar','Bolívar')),  -- solo cajas de local
  saldo_inicial numeric(12,2) not null default 0,
  fecha_saldo_inicial date not null,
  activa boolean not null default true,
  orden int default 99
);

create table lineas_negocio (codigo text primary key, nombre text not null);
-- 'lav_lamar' Lavandería La Mar · 'lav_bolivar' Lavandería Bolívar · 'lav_nuevo' Lavandería nuevo local
-- 'mina' Servicios a mina · 'vehiculos' Vehículos · 'taller' Taller y tienda
-- 'admin' Administración general · 'duena' Dueña (personal)

create table categorias (
  codigo text primary key,
  nombre text not null,
  tipo text not null check (tipo in ('ingreso','egreso','traspaso'))
);

create table clientes (
  id uuid primary key default gen_random_uuid(),
  nombre text not null, tipo text not null check (tipo in ('mina','b2b','b2c')),
  ruc_dni text, contacto text, plazo_dias int default 30, detraccion_pct numeric(5,2) default 0,
  activo boolean default true
);

create table proveedores (
  id uuid primary key default gen_random_uuid(),
  nombre text not null, rubro text, ruc text, contacto text, plazo_dias int default 0, activo boolean default true
);

-- El libro: cada vez que entra, sale o se mueve dinero
create table movimientos (
  id uuid primary key default gen_random_uuid(),
  fecha date not null,
  tipo text not null check (tipo in ('ingreso','egreso','traspaso')),
  monto numeric(12,2) not null check (monto > 0),
  cuenta_id uuid not null references cuentas,          -- sale de (egreso/traspaso) o entra a (ingreso)
  cuenta_destino_id uuid references cuentas,           -- solo traspaso
  categoria text references categorias,
  linea text references lineas_negocio,                -- no aplica a traspasos
  cliente_id uuid references clientes,
  proveedor_id uuid references proveedores,
  medio text check (medio in ('efectivo','transferencia','yape_plin','tarjeta','dolares','cheque','detraccion')),
  comprobante text check (comprobante in ('factura','boleta','recibo_honorarios','ticket','recibo_simple','sin_comprobante')),
  comprobante_numero text,
  comprobante_foto text,                               -- ruta en Storage
  factura_id uuid references facturas,                 -- si es cobro de factura
  pago_id uuid references pagos_programados,           -- si es pago de algo programado
  cierre_id uuid references cierres,                   -- si lo generó un cierre de tienda
  detalle text,
  observado boolean not null default false,            -- falta sustento / revisar
  anulado boolean not null default false,
  anulado_por uuid, anulado_at timestamptz, motivo_anulacion text,
  origen text not null default 'manual' check (origen in ('manual','cierre_correo','pago_programado','arqueo','importacion'))
);
create index on movimientos (fecha);
create index on movimientos (cuenta_id);

-- Cierres diarios de tienda (uno por local y día)
create table cierres (
  id uuid primary key default gen_random_uuid(),
  fecha date not null, local text not null check (local in ('La Mar','Bolívar')),
  saldo_inicial numeric(12,2), efectivo numeric(12,2), tarjeta numeric(12,2),
  cobranzas_anteriores numeric(12,2) default 0, liquidaciones numeric(12,2) default 0, ajuste numeric(12,2) default 0,
  total_egreso numeric(12,2), saldo_final numeric(12,2),
  os_registradas int, os_pagadas int, os_entregadas int, os_anuladas int,
  cuadra boolean not null,                  -- saldo_inicial + efectivo - egreso + cobranzas + liquidaciones + ajuste = saldo_final
  gmail_message_id text, pdf_path text,     -- PDF guardado en Storage
  fuente text not null default 'correo',    -- 'correo' | 'importacion'
  unique (fecha, local)
);

create table cierre_ordenes (
  id uuid primary key default gen_random_uuid(),
  cierre_id uuid not null references cierres on delete cascade,
  orden text, cliente text, efectivo numeric(12,2), tarjeta numeric(12,2)
);

-- Cada salida de la caja de una tienda, como la escribió la tienda
create table salidas_caja (
  id uuid primary key default gen_random_uuid(),
  cierre_id uuid references cierres on delete cascade,
  fecha date not null, local text not null,
  detalle text not null, monto numeric(12,2) not null,
  tratamiento text not null check (tratamiento in ('gasto','deposito_banco','factura_por_cobrar','yape_tarjeta','dolares')),
  categoria text references categorias,
  cliente_id uuid references clientes,
  observacion text,
  aclarado boolean not null default false, aclarado_por uuid, aclarado_nota text
);

-- Por cobrar
create table facturas (
  id uuid primary key default gen_random_uuid(),
  numero text not null, fecha_emision date not null, vence date not null,
  cliente_id uuid not null references clientes, linea text references lineas_negocio,
  monto numeric(12,2) not null, detraccion_pct numeric(5,2) default 0,
  detalle text, anulada boolean default false, origen text default 'manual'  -- 'manual' | 'tienda'
);
-- cobrado = suma de movimientos no anulados con factura_id; saldo y estado se calculan en una vista.

-- Gastos que se repiten (plantillas)
create table gastos_fijos (
  id uuid primary key default gen_random_uuid(),
  nombre text not null, categoria text references categorias, linea text references lineas_negocio,
  proveedor_id uuid references proveedores,
  frecuencia text not null check (frecuencia in ('mensual','semanal','anual','otra')),
  dia_pago int,                                  -- día del mes
  monto numeric(12,2),
  tipo_monto text not null check (tipo_monto in ('fijo','fijo_usd','variable')),
  monto_usd numeric(12,2),
  cuenta_id uuid references cuentas,             -- de dónde sale normalmente
  activo boolean default true, por_confirmar boolean default false
);

-- Pagos por hacer (cada mes se generan desde gastos_fijos; también se crean a mano)
create table pagos_programados (
  id uuid primary key default gen_random_uuid(),
  gasto_fijo_id uuid references gastos_fijos,
  nombre text not null, tipo text check (tipo in ('sueldos','banco','proveedor','alquiler','servicios','impuestos','otro')),
  vence date, monto numeric(12,2), monto_estimado boolean default false,
  proveedor_id uuid references proveedores, cuenta_id uuid references cuentas,
  estado text not null default 'pendiente' check (estado in ('pendiente','pagado','anulado')),
  numero_documento text, detalle text
);

-- Conteo físico de una caja
create table arqueos (
  id uuid primary key default gen_random_uuid(),
  fecha date not null, cuenta_id uuid not null references cuentas,
  saldo_sistema numeric(12,2) not null, contado numeric(12,2) not null,
  diferencia numeric(12,2) generated always as (contado - saldo_sistema) stored,
  nota text, movimiento_ajuste_id uuid references movimientos
);

-- Bitácora de la lectura de correos
create table lecturas_correo (
  id uuid primary key default gen_random_uuid(),
  ejecutada_at timestamptz default now(),
  mensajes_vistos int, cierres_nuevos int, errores jsonb
);

-- Movimientos del banco antes de usar el sistema (jul–set 2026), solo para el reporte mes a mes
create table historico_empresa (mes date, tipo text, concepto text, monto numeric(12,2));
```

**Vistas:**
- `v_saldos`: saldo de cada cuenta. Es el saldo inicial más los ingresos, más los traspasos que entran, menos los egresos, menos los traspasos que salen. Solo cuenta movimientos no anulados, con fecha igual o posterior a `fecha_saldo_inicial`.
- `v_facturas`: una fila por factura, con lo cobrado, el saldo, el estado (pendiente / parcial / vencida / pagada / anulada) y los días vencidos.
- `v_mes_a_mes`: por mes y por local, la venta (efectivo + tarjeta), las órdenes pagadas, el ticket, los gastos de caja por categoría, los depósitos y las salidas sin detalle. Por mes también lo que entró y salió de la empresa, que combina `movimientos` e `historico_empresa`.

**RLS:**
- `admin`: todo.
- `lectura`: solo `select`.
- `caja_chica`:
  - `select` de su cuenta y de los movimientos donde `cuenta_id` o `cuenta_destino_id` es su cuenta;
  - `insert` de egresos desde su cuenta, con `created_by = auth.uid()`;
  - no puede anular ni editar movimientos de otros, ni editar después de 24 horas.

**Datos iniciales:**
- Cuentas, cada una con su saldo inicial al 01/12/2026:

  | Cuenta | Saldo inicial |
  |---|---|
  | Banco BCP | [por confirmar] |
  | Detracciones Banco de la Nación | [por confirmar si existe] |
  | Caja La Mar | S/ 32.33 |
  | Caja Bolívar | S/ 75.60 |
  | Caja chica Marisol Rimac | 0 |
  | Caja chica Alipio Tapia | 0 |

  Los saldos de las cajas de local salen del cierre del 01/12/2026.
- Clientes: Lincuna (mina), Norcobre (mina), VO Hoteles S.A.C., Hotel Cordillera Blanca E.I.R.L., Depamia S.A.C., Grupo Andes Mágicos S.A.C., Vravia S.A.C., Pampa Nevada S.A.C., Ministerio Público, «Por identificar» y «Público en mostrador» (b2c).
- Importar `datos_iniciales_jul_dic_2026.json`:
  - `cierres` → tabla `cierres` con `fuente='importacion'`;
  - `salidas_caja` → tabla `salidas_caja`;
  - generar `movimientos` solo desde el 01/12/2026 con las reglas de la sección 5.4, para no inflar saldos con meses sin datos del banco;
  - `facturas_tienda_dic` → tabla `facturas` con `origen='tienda'`.
- `historico_empresa`, de jul a set 2026, en soles (fuente: Excel «Control Financiero JJ Servicios»):

  | Tipo | Concepto | Jul | Ago | Set |
  |---|---|---|---|---|
  | ingreso | Lincuna (mina) | 77,099.00 | 129,011.96 | 81,399.12 |
  | ingreso | Norcobre (mina) | 67,208.22 | 64,936.08 | 48,994.00 |
  | ingreso | Hotel Cordillera Blanca | 3,673.53 | 4,083.51 | 3,469.27 |
  | ingreso | Otros clientes | 432.00 | 1,450.00 | 0 |
  | ingreso | Lavanderías: depósitos, tarjeta y Yape | 52,891.68 | 47,683.00 | 45,464.26 |
  | egreso | Caja chica sin rendir | 16,700 | 54,500 | 22,000 |
  | egreso | Planilla y AFP | 26,926.08 | 50,286.22 | 0 |
  | egreso | Mina (personal, subidas) | 700 | 40,007.51 | 5,200 |
  | egreso | Lavandería (locales) | 30,327.27 | 8,697.90 | 3,695.10 |
  | egreso | Vehículos | 16,883.22 | 15,001.89 | 5,373.86 |
  | egreso | Terreno (inversión) | 0 | 0 | 20,000 |
  | egreso | Retiro de la dueña | 5,149.80 | 9,139.10 | 308.70 |
  | egreso | Pago personal planta (por confirmar) | 13,160 | 0 | 0 |
  | egreso | Préstamo BCP | 5,938.10 | 0 | 5,860.10 |
  | egreso | Sin identificar | 2,790 | 1,995 | 2,689.67 |
  | egreso | Taller y tienda | 1,056 | 1,130 | 4,211.60 |
  | egreso | Pinar (por confirmar) | 0 | 3,595.20 | 2,313.90 |

  Octubre y noviembre no tienen datos del banco.

---

## 4. Categorías

- **Ingreso:**
  - Venta mostrador
  - Cobro de factura
  - Servicio a mina
  - Otros ingresos
  - Sobrante de caja
  - Aporte de la dueña
  - Préstamo recibido
- **Egreso:**
  - Planilla y AFP
  - Pagos a personas sin comprobante
  - Personal de mina (subidas, viáticos)
  - Alquiler
  - Luz
  - Agua
  - Gas
  - Cable e internet
  - Insumos de lavado
  - Mantenimiento y repuestos
  - Alimentación del personal
  - Movilidad y combustible
  - Vehículos (cuota, seguro, reparación)
  - Útiles y embalaje
  - Costura
  - Publicidad
  - Vigilancia
  - Comisión de tarjeta
  - Descuentos y devoluciones
  - Impuestos (SUNAT)
  - Préstamo (cuota)
  - Inversión (maquinaria, terreno)
  - Compras a proveedor
  - Retiro de la dueña
  - Faltante de caja
  - Sin detalle (por aclarar)
  - Otros egresos
- **Traspaso:**
  - Depósito de caja al banco
  - Entrega de caja chica
  - Rendición o devolución de caja chica
  - Traspaso entre cuentas

---

## 5. Lectura automática de los cierres del correo (lo más importante)

### 5.1 Cómo llegan
- Cuenta: `operaciones@lavanderializ.com`. Remitente: `liz.lavanderia@gmail.com`.
- Asuntos:
  - `Cierre de caja - L12 del Lunes 21/12/2026 Turno:1 (La Mar)`;
  - `Cierre de caja - L1 del Lunes 21/12/2026 Turno:1 (Bolivar)`.
- Cuerpo: «Se adjuntan cierre de caja del … CAJA 2. Tienda : La Mar.»
- Adjunto PDF: `AAAAMMDD_CierreT1.Pdf`, de unos 20 a 27 KB, con 1 o 2 páginas.
- Llegan cada noche entre las 20:00 y las 23:00 (hora de Lima). El domingo no se abre.
- **A veces el cierre se reenvía en el mismo hilo**, con 2 mensajes. **Vale el último mensaje** de cada (fecha, local).
- Búsqueda Gmail: `from:liz.lavanderia@gmail.com subject:"Cierre de caja" after:AAAA/MM/DD`.

### 5.2 Formato del PDF (texto con `pdftotext -layout`)

```
LAVANDERÍA LIZ
Jr. José de la Mar 674
La Mar                                            <- línea 3: nombre del local ("La Mar" o "Bolivar")
                                              CIERRE DIARIO DE CAJA
MIÉRCOLES, 02 DE DICIEMBRE DE 2026 | Hora de Cierre (08:28:05 PM)
              MOTIVO                               DETALLE               EFECTIVO          TARJETA     USUARIO
 SALDO INICIAL                                                                  39.33
 Ord. Serv. 0083610                  JOEL ELIAS MORALES GOMEZ                   12.00                CAJA 2
 Ord. Serv. 0085147                  DIANA FLORINDA CORDOVA ALVARADO                0.00       22.00 CAJA 2
 Ord. Serv. 0086056                  GENARA NORA NOEL MALDONADO                       9.50        8.00 CAJA 2
 ...
 TOTAL INGRESO                                                                    682.50    383.50

 Gastos Varios - Gastos Varios          MENÙ                                       20.00             CAJA 2
 Gastos Varios - Gastos Varios          SUAVISANTE Y JABON                         24.40             CAJA 2
 Gastos Varios - Gastos Varios          BANCO                                     600.00             CAJA 2
 TOTAL EGRESO                                                                   -644.40

 TOTAL LIQUIDACIONES                                                                 0.00

 Ingreso a caja                         CAJA                                         4.00            CAJA 2
 TOTAL COBRANZAS ANTERIORES                                                          4.00

 AJUSTE                                                                              0.00

 SALDO FINAL DEL DÍA                                                               81.43    383.50

        ORD. SERV.                   ORD. SERV.          ORD. SERV.       ORD. SERV.          GASTOS
       REGISTRADAS                    PAGADAS           ENTREGADAS        ANULADAS          REGISTRADOS
              037                       044                  043             00                  03
       S/ 1124.10                    S/ 1066.00          S/ 993.00         S/ 0.00           S/ 644.40
```

Notas del formato:
- **En los PDF de 2 páginas, la cabecera (local, título y fecha) se repite al inicio de la página 2.** Hay que ignorarla.
- **Fecha:** se toma de `<DÍA>, DD DE <MES> DE AAAA`. Los meses están en español y en mayúsculas, a veces con tilde («SETIEMBRE» o «SEPTIEMBRE»).
- **Líneas de orden:** con un solo número, es efectivo. Con dos números, el primero es efectivo y el segundo tarjeta. En `pdfjs` decidirlo por la posición `x` de la columna. La suma de las órdenes debe dar los totales de TOTAL INGRESO.
- **Salidas:** son las líneas entre `TOTAL INGRESO` y `TOTAL EGRESO`. El MOTIVO suele ser «Gastos Varios - Gastos Varios» y puede venir otro, como «ANULACIÓN DE OT». El DETALLE es texto libre que escribe la cajera y puede venir vacío.
- **Cobranzas anteriores:** son líneas «Ingreso a caja» antes de `TOTAL COBRANZAS ANTERIORES`. Es efectivo que entra a la caja.
- **Control de cuadre:** `saldo_inicial + efectivo − total_egreso + cobranzas + liquidaciones + ajuste = saldo_final`, con tolerancia de 0.01. También se controla que la suma de las salidas sea igual al total de egreso. Si algo no cuadra, se guarda el cierre con `cuadra=false` y se muestra como alerta. Nunca se descarta en silencio.
- El conteo de órdenes registradas a veces trae montos absurdos (por ejemplo S/ 209,150 en Bolívar). Usar los **conteos**, no esos montos.

### 5.3 Clasificación de cada salida (lineamientos acordados con el cliente el 13/10/2026)

Se aplica en este orden, sobre el detalle en mayúsculas y sin tildes:

| Si el detalle… | Tratamiento | Categoría |
|---|---|---|
| contiene `BANC` (BANCO, BANC) | `deposito_banco` | Depósito de caja al banco |
| contiene YAPE, PLIN o «pago con tarjeta» | `yape_tarjeta` (era tarjeta o Yape anotado como efectivo; va al banco) | – |
| contiene DOLAR o DOLLAR | `dolares` (cobro en dólares; no es gasto) | – |
| contiene FACTURA, BOLETA, GUIA(S) o el nombre de un cliente B2B (p. ej. «vo hoteles») | `factura_por_cobrar` (venta a crédito; crea factura por cobrar) | – |
| DSCTO, DESC, VUELTO, DEVOL o empieza con `G-` + número | gasto | Descuentos y devoluciones |
| MENU, ALMUERZO, DESAYUNO, REFRESCO, GASEOSA, COMIDA, PAN, CENA, LIMONADA, FRUTA | gasto | Alimentación del personal |
| GAS (palabra) | gasto | Gas |
| LUZ / AGUA / CABLE o INTERNET | gasto | Luz / Agua / Cable e internet |
| LEJIA, SUAVIZ/SUAVIS, JABON, DETERG, GUANTE, PINO | gasto | Insumos de lavado |
| VIGILAN | gasto | Vigilancia |
| BOLSA, GANCHO, CINTA, PAPEL, PLUMON, ETIQUET, EMBALA, CHISGUETE | gasto | Útiles y embalaje |
| COSTUR, BASTA | gasto | Costura |
| AVISO, PUBLIC | gasto | Publicidad |
| FOCO, REPAR, ARREGL, MANTEN, TECNICO, GASFIT, CEMENTO | gasto | Mantenimiento y repuestos |
| MOVIL, TAXI, PASAJE, COMBUST, GASOLIN | gasto | Movilidad y combustible |
| FALTA, FALTANTE | gasto | Faltante de caja (observado) |
| PLANCH, DESCARG, DOMINGO, PAGO, o un nombre de persona solo (ALIPIO, LADMILA…) | gasto | Pagos a personas sin comprobante (observado) |
| cualquier otra cosa, vacío, «GASTO(S)», «CAJA», «VARIOS» | gasto | Sin detalle (por aclarar) |

Reglas de observación (`observacion` no vacía, para aclarar con la tienda):
- Una salida «Sin detalle» de S/ 300 o más. Si ese día no hubo depósito BANCO en ese local, agregar «puede ser un depósito sin rotular».
- Una «Factura por cobrar» sin cliente identificado: dejarla con el cliente «Por identificar».
- Una alimentación de S/ 100 o más.
- Un nombre de persona como detalle.

La clasificación debe poder corregirse a mano desde la pantalla de Cierres. Cuando se corrige, se regeneran los movimientos de ese cierre.

### 5.4 Movimientos que genera cada cierre (desde el 01/12/2026)

Para cada cierre (fecha, local) con su caja `C` (Caja La Mar o Caja Bolívar) y su línea (`lav_lamar` o `lav_bolivar`):
1. **Ingreso a C, efectivo, «Venta mostrador»:** `efectivo − Σ yape_tarjeta − Σ dolares − Σ factura_por_cobrar`.
2. **Ingreso a Banco BCP, medio tarjeta, «Venta mostrador»:** `tarjeta + Σ yape_tarjeta`.
3. **Ingreso a C, medio dólares:** `Σ dolares`. Va en soles equivalentes, tal como lo anota la tienda.
4. **Ingreso a C, efectivo, «Venta mostrador»:** `cobranzas_anteriores`, con el detalle «Cobranzas de días anteriores».
5. **Por cada `deposito_banco`:** traspaso de C a Banco BCP, «Depósito de caja al banco».
6. **Por cada `gasto`:** egreso de C, categoría según la tabla, comprobante «sin_comprobante». Si la categoría es «Sin detalle» o hay observación, `observado = true`.
7. **Por cada `factura_por_cobrar`:** crear una factura en `facturas` con `origen='tienda'`, número provisional `T-AAMMDD-B-1` o `T-AAMMDD-LM-1`, vencimiento a 30 días, y el cliente si se identificó o «Por identificar».

Todo con `origen='cierre_correo'` y `cierre_id`. **Debe ser idempotente**: si el cierre de (fecha, local) ya existe y llega uno nuevo, se reemplaza el cierre, se borran sus movimientos generados y se vuelven a generar.

Comprobación hecha con diciembre: los movimientos generados dan exactamente el saldo final del último cierre. Caja La Mar: 32.33 + 12,264.40 − 11,763.00 = **533.73**. Caja Bolívar: 75.60 + 8,456.45 − 8,457.10 = **74.95**.

### 5.5 Cron
- Vercel Cron todos los días a las **07:00 de Lima (12:00 UTC)**: `GET /api/cron/leer-cierres`, protegido con `CRON_SECRET`.
- Busca los correos de los últimos 3 días, para recuperar los que llegaron tarde. Descarga los PDF, los guarda en Storage, los procesa y registra el resultado en `lecturas_correo`.
- Agregar en «Cierres de tiendas» un botón **«Leer correos ahora»** para correrlo a mano.
- Alerta si un día hábil (lunes a sábado) no llegó el cierre de un local.

---

## 6. Pantallas (ver el mockup)

Menú lateral (en el celular se convierte en menú inferior o hamburguesa): Resumen del mes · Mes a mes · Registrar · Cajas y cajas chicas · Cobros a clientes · Pagos por hacer · Gastos fijos · Cierres de tiendas. Los usuarios `caja_chica` solo ven **Registrar** y **Mi caja chica**.

1. **Resumen del mes:**
   - Selector de mes.
   - Título con la conclusión, por ejemplo «Las tiendas vendieron S/ 37,349 en diciembre».
   - Cuatro cifras: venta de tiendas (con venta por local y día frente al mes anterior), gastos pagados con caja (% de la venta), depositado al banco (% del efectivo que quedó) y por cobrar (con lo vencido).
   - Barras de venta por local en los últimos 6 meses.
   - «Requiere atención», con enlaces: salidas sin detalle, facturas sin cliente, pagos que vencen antes de fin de mes, caja de un local sin depositar, cierres que no cuadran o que no llegaron, cajas chicas con más de 7 días sin rendir.
   - Tabla por local (venta, órdenes, ticket) y barras de en qué se fue la caja.
2. **Mes a mes:**
   - Columnas por mes (jul 2026 en adelante) con un selector Tiendas / Empresa / Todo.
   - Filas de tiendas: venta total y por local, cambio frente al mes anterior, venta por local y día, órdenes pagadas, ticket, % cobrado con tarjeta o Yape, gastos de caja, sin detalle y depositado.
   - Filas de empresa: entró (con las minas aparte), salió, caja chica entregada sin rendir y retiros de la dueña.
   - Tres conclusiones arriba.
   - Exportar a Excel o CSV.
3. **Registrar:** pensado para el celular.
   - Selector Ingreso / Gasto / Entrega (traspaso).
   - Campos: monto, cuenta de donde sale o a la que entra, cuenta destino si es entrega, categoría, local o línea, comprobante y N°, **foto del comprobante** (subida a Storage) y detalle.
   - Al guardar muestra el saldo que le queda a la caja.
   - Si es ingreso de un cliente con facturas pendientes, ofrece «aplicar a factura».
4. **Cajas y cajas chicas:**
   - Una tarjeta por cuenta con el saldo, lo que entró y salió en el mes y el último arqueo.
   - En cada caja chica: entregado, gastado (y cuánto sin comprobante), **por rendir**, días desde la última rendición y sus últimos movimientos.
   - Botones: Entregar más, Rendir / devolver, Arqueo.
5. **Cobros a clientes:**
   - Totales: minas, empresas, personas y vencido.
   - Filtros por tipo de cliente y «solo vencidas».
   - Tabla: cliente, factura, emitida, vence (con los días vencidos), saldo, estado y botón **Cobrar**. Las facturas sin cliente muestran **Asignar**.
   - **Cobrar** registra el ingreso y, si hay detracción, separa la parte que llega a la cuenta de detracciones.
6. **Pagos por hacer:**
   - Próximos 30 días y atrasados.
   - Calendario por semanas y filtros (sueldos y AFP, bancos, proveedores, alquileres y servicios, impuestos).
   - **Pagar** registra el egreso, y si el monto es variable pide el monto real.
   - «+ Nuevo pago» para compras a crédito y pagos sueltos.
7. **Gastos fijos:**
   - Plantillas con frecuencia, día, monto habitual, tipo (fijo, fijo en US$, variable), cuenta y si está por confirmar.
   - Al empezar cada mes, un cron (o la primera visita del mes) crea los `pagos_programados`.
   - Muestra lo pagado en los últimos 3 meses para comparar.
8. **Cierres de tiendas:**
   - Estado del último cierre recibido.
   - Tabla por día y local: venta, salidas, en caja, órdenes y si cuadra.
   - Al tocar un día se ve el detalle: órdenes, salidas con su clasificación editable y el PDF original.
   - Lista «Por aclarar con la tienda», con el botón **Marcar como aclarado**.

Estilo del mockup:
- Fondo `#F4F7F7` y tarjetas blancas con borde `#E1E7E8` y radio de 12 px.
- Menú `#0B3B40`.
- Acento `#0B6E75`, alerta roja `#B3261E` y ámbar `#E0A526`.
- Títulos en Space Grotesk y texto en Inter.
- Botones de 44 px mínimo, pensados para el celular.

---

## 7. Gastos fijos conocidos (cargar como datos iniciales)

Del banco (Excel jul–set 2026):

| Gasto | Frecuencia | Monto habitual | Tipo | Pagado jul · ago · set | Nota |
|---|---|---|---|---|---|
| Planilla (sueldos) | mensual, fin de mes | S/ 25,951 | fijo | 25,951 · 25,970 · 24,317 | |
| AFP (Hábitat, Integra, Profuturo) | mensual | S/ 975 | fijo | 975 · – · – | |
| Préstamo BCP | mensual | S/ 5,860 | fijo | 5,938 · – · 5,860 | |
| Cuota del camión (Araujo) | mensual | ≈ S/ 5,746 | fijo_usd | 6,174 · 5,746 · – | se compran dólares |
| Alquiler La Mar | mensual | ≈ S/ 3,718 | fijo_usd | 3,773 · 3,718 · – | se compran dólares |
| Alquiler Bolívar | mensual | S/ 2,500 | fijo | sin pagos registrados | por confirmar |
| Alquiler nuevo local | mensual | S/ 1,600 | fijo | – · 1,600 · – | por confirmar |
| Gasolina de vehículos | varias por semana | ≈ S/ 4,540 | variable | 3,354 · 6,478 · 3,794 | |
| Luz · Hidrandina (locales) | mensual | ≈ S/ 2,065 | variable | 2,261 · 2,065 · – | |
| Agua · EPS Chavín (La Mar y Bolívar) | mensual | ≈ S/ 1,170 | variable | 1,219 · 654 · 1,638 | |
| Seguro del camión · Mapfre | por confirmar | S/ 1,103 | fijo | – · 1,103 · – | por confirmar |
| SUNAT (IGV y renta) | mensual, según cronograma | [monto] | variable | – | |
| Máquina importada (China) | pago único | ≈ S/ 22,100 | fijo | 30% pagado en julio (S/ 9,474) | saldo por confirmar |

De la caja de las tiendas (llegan con los cierres; no se programan, solo se comparan cada mes):

| Gasto | Frecuencia | Por mes | Monto de cada vez |
|---|---|---|---|
| Gas · Bolívar | 2 o 3 por semana | ≈ S/ 1,133 (jul 1,604 → nov 914) | S/ 44 a S/ 200 |
| Menú del personal · La Mar | diario | ≈ S/ 582 | S/ 20 |
| Menú del personal · Bolívar | diario | ≈ S/ 516 | S/ 10.50 a S/ 13 |
| Vigilancia | semanal | ≈ S/ 93 | S/ 12 por local |
| Cable e internet | mensual | S/ 55 por local | |

---

## 8. Cifras para comprobar que todo está bien (julio a diciembre 2026, tiendas)

| | Jul | Ago | Set | Oct | Nov | Dic (al 21) |
|---|---|---|---|---|---|---|
| Venta La Mar | 33,963 | 32,406 | 31,213 | 29,610 | 25,221 | 21,667 |
| Venta Bolívar | 30,248 | 27,679 | 26,004 | 23,462 | 19,701 | 15,682 |
| Órdenes pagadas La Mar / Bolívar | 1,487 / 899 | 1,284 / 703 | 1,227 / 667 | 1,258 / 520 | 1,019 / 552 | 840 / 423 |
| Gastos de caja | 6,911 | 4,921 | 4,162 | 2,823 | 2,356 | 2,998 |
| Sin detalle | 2,159 | 1,323 | 1,717 | 520 | 286 | 1,215 |
| Depositado al banco | 29,900 | 26,028 | 25,245 | 22,100 | 21,093 | 17,222 |

Si la importación no da estas cifras, hay un error.

---

## 9. Pendientes que debe confirmar el cliente

- Saldo del BCP al 01/12/2026 y si existe una cuenta de detracciones en el Banco de la Nación.
- Nombre de la administradora y correos de las 4 personas que van a usar el sistema.
- Día de vencimiento de cada gasto fijo.
- Si el alquiler de Bolívar se paga, si sigue el del nuevo local y cada cuánto se paga el seguro del camión.
- Montos y fechas de SUNAT, saldo de la máquina importada y qué es «Pinar».
- Si las facturas a minas llevan detracción y de qué porcentaje.
- Quién administra Google Workspace de lavanderializ.com, para autorizar la lectura del correo.

---

## 10. Orden de trabajo sugerido

1. Crear el proyecto Next.js y conectarlo a Supabase. Crear las tablas, vistas y RLS (migraciones en `supabase/migrations`).
2. Login con invitación y tabla `perfiles` con roles.
3. Lector de cierres en TypeScript (`lib/cierres/parse.ts` y `lib/cierres/clasificar.ts`) con pruebas usando PDF reales. Comparar contra `parse_cierre_referencia.py`.
4. Importar `datos_iniciales_jul_dic_2026.json`, generar los movimientos de diciembre y comprobar las cifras de la sección 8 y los saldos 533.73 y 74.95.
5. Conexión a Gmail y cron diario.
6. Pantallas, en este orden: Registrar → Cajas → Resumen → Cierres → Cobros → Pagos y Gastos fijos → Mes a mes.
7. Publicar en Vercel, invitar a los usuarios y hacer una semana de prueba en paralelo con el Excel.

---

## Primer mensaje para Claude Code

> Lee `docs/LAVANDERIA_LIZ_APP.md` completo. Vamos a construir esa aplicación con Next.js (App Router, TypeScript, Tailwind), Supabase y Vercel. Empieza por el paso 1 de la sección 10: crea el proyecto, las migraciones de la sección 3 (tablas, vistas `v_saldos`, `v_facturas`, `v_mes_a_mes` y RLS por rol) y los datos iniciales de cuentas, categorías, líneas y clientes. Antes de escribir código, dime qué necesitas de mí (claves de Supabase, cuenta de Vercel, acceso a Gmail) y muéstrame el plan. Todo en español: la interfaz, los mensajes y los comentarios para el usuario.
