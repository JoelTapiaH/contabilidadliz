-- =====================================================================
-- 0006 · Datos iniciales: líneas, categorías, cuentas, clientes,
--        proveedores, gastos fijos e histórico jul–set 2026
-- (Los cierres y salidas jul–dic se cargan con el script de importación.)
-- =====================================================================

-- Líneas de negocio ----------------------------------------------------
insert into public.lineas_negocio (codigo, nombre, orden) values
  ('lav_lamar',   'Lavandería La Mar',        1),
  ('lav_bolivar', 'Lavandería Bolívar',       2),
  ('lav_nuevo',   'Lavandería nuevo local',   3),
  ('mina',        'Servicios a mina',         4),
  ('vehiculos',   'Vehículos',                5),
  ('taller',      'Taller y tienda',          6),
  ('admin',       'Administración general',   7),
  ('duena',       'Dueña (personal)',         8);

-- Categorías -----------------------------------------------------------
insert into public.categorias (codigo, nombre, tipo, orden) values
  -- ingresos
  ('venta_mostrador',      'Venta mostrador',                       'ingreso',  1),
  ('cobro_factura',        'Cobro de factura',                      'ingreso',  2),
  ('servicio_mina',        'Servicio a mina',                       'ingreso',  3),
  ('otros_ingresos',       'Otros ingresos',                        'ingreso',  4),
  ('sobrante_caja',        'Sobrante de caja',                      'ingreso',  5),
  ('aporte_duena',         'Aporte de la dueña',                    'ingreso',  6),
  ('prestamo_recibido',    'Préstamo recibido',                     'ingreso',  7),
  -- egresos
  ('planilla_afp',         'Planilla y AFP',                        'egreso',  10),
  ('pagos_personas',       'Pagos a personas sin comprobante',      'egreso',  11),
  ('personal_mina',        'Personal de mina (subidas, viáticos)',  'egreso',  12),
  ('alquiler',             'Alquiler',                              'egreso',  13),
  ('luz',                  'Luz',                                   'egreso',  14),
  ('agua',                 'Agua',                                  'egreso',  15),
  ('gas',                  'Gas',                                   'egreso',  16),
  ('cable_internet',       'Cable e internet',                      'egreso',  17),
  ('insumos_lavado',       'Insumos de lavado',                     'egreso',  18),
  ('mantenimiento',        'Mantenimiento y repuestos',             'egreso',  19),
  ('alimentacion',         'Alimentación del personal',             'egreso',  20),
  ('movilidad',            'Movilidad y combustible',               'egreso',  21),
  ('vehiculos',            'Vehículos (cuota, seguro, reparación)', 'egreso',  22),
  ('utiles_embalaje',      'Útiles y embalaje',                     'egreso',  23),
  ('costura',              'Costura',                               'egreso',  24),
  ('publicidad',           'Publicidad',                            'egreso',  25),
  ('vigilancia',           'Vigilancia',                            'egreso',  26),
  ('comision_tarjeta',     'Comisión de tarjeta',                   'egreso',  27),
  ('descuentos',           'Descuentos y devoluciones',             'egreso',  28),
  ('impuestos',            'Impuestos (SUNAT)',                     'egreso',  29),
  ('prestamo_cuota',       'Préstamo (cuota)',                      'egreso',  30),
  ('inversion',            'Inversión (maquinaria, terreno)',       'egreso',  31),
  ('compras_proveedor',    'Compras a proveedor',                   'egreso',  32),
  ('retiro_duena',         'Retiro de la dueña',                    'egreso',  33),
  ('faltante_caja',        'Faltante de caja',                      'egreso',  34),
  ('sin_detalle',          'Sin detalle (por aclarar)',             'egreso',  35),
  ('otros_egresos',        'Otros egresos',                         'egreso',  36),
  -- traspasos
  ('deposito_banco',       'Depósito de caja al banco',             'traspaso', 40),
  ('entrega_caja_chica',   'Entrega de caja chica',                 'traspaso', 41),
  ('rendicion_caja_chica', 'Rendición o devolución de caja chica',  'traspaso', 42),
  ('traspaso_cuentas',     'Traspaso entre cuentas',                'traspaso', 43);

-- Cuentas (saldos al 01/12/2026) ----------------------------------------
-- Las cajas de local salen del cierre del 30/11/2026 (= saldo inicial del 01/12).
insert into public.cuentas (codigo, nombre, tipo, responsable, numero, local,
                            saldo_inicial, fecha_saldo_inicial, saldo_por_confirmar, activa, orden) values
  ('bcp',          'Banco BCP',                        'banco',      null, '375-1757899-0-31', null,
                   0,     '2026-12-01', true,  true,  1),
  ('detracciones', 'Detracciones Banco de la Nación',  'banco',      null, null, null,
                   0,     '2026-12-01', true,  false, 2),   -- inactiva hasta que confirmen que existe
  ('caja_lamar',   'Caja La Mar',                      'caja_local', null, null, 'La Mar',
                   32.33, '2026-12-01', false, true,  3),
  ('caja_bolivar', 'Caja Bolívar',                     'caja_local', null, null, 'Bolívar',
                   75.60, '2026-12-01', false, true,  4),
  ('cc_marisol',   'Caja chica Marisol Rimac',         'caja_chica', 'Marisol Rimac', null, null,
                   0,     '2026-12-01', false, true,  5),
  ('cc_alipio',    'Caja chica Alipio Tapia',          'caja_chica', 'Alipio Tapia', null, null,
                   0,     '2026-12-01', false, true,  6);

-- Clientes ---------------------------------------------------------------
-- alias: texto (mayúsculas, sin tildes) que identifica al cliente en el
-- detalle de una salida de caja («SE HIZO FACTURA VO HOTELES»).
insert into public.clientes (nombre, tipo, plazo_dias, alias) values
  ('Lincuna',                          'mina', 30, '{LINCUNA}'),
  ('Norcobre',                         'mina', 30, '{NORCOBRE}'),
  ('VO Hoteles S.A.C.',                'b2b',  30, '{VO HOTELES,VO HOTEL}'),
  ('Hotel Cordillera Blanca E.I.R.L.', 'b2b',  30, '{CORDILLERA BLANCA}'),
  ('Depamia S.A.C.',                   'b2b',  30, '{DEPAMIA}'),
  ('Grupo Andes Mágicos S.A.C.',       'b2b',  30, '{ANDES MAGICOS}'),
  ('Vravia S.A.C.',                    'b2b',  30, '{VRAVIA}'),
  ('Pampa Nevada S.A.C.',              'b2b',  30, '{PAMPA NEVADA}'),
  ('Ministerio Público',               'b2b',  30, '{MINISTERIO PUBLICO,FISCALIA}'),
  ('Por identificar',                  'b2c',  30, '{}'),
  ('Público en mostrador',             'b2c',   0, '{}');

-- Proveedores conocidos -------------------------------------------------
insert into public.proveedores (nombre, rubro) values
  ('Hidrandina',                     'Luz'),
  ('EPS Chavín',                     'Agua'),
  ('Mapfre',                         'Seguro del camión'),
  ('BCP',                            'Préstamo'),
  ('Araujo',                         'Cuota del camión'),
  ('SUNAT',                          'Impuestos'),
  ('AFP Hábitat, Integra, Profuturo','AFP');

-- Gastos fijos (sección 7) ------------------------------------------------
-- dia_pago 31 = último día del mes. El día de cada gasto está por confirmar.
insert into public.gastos_fijos
  (nombre, categoria, linea, proveedor_id, tipo_pago, frecuencia, dia_pago, monto, tipo_monto, monto_usd,
   cuenta_id, por_confirmar, nota)
select g.nombre, g.categoria, g.linea, p.id, g.tipo_pago, g.frecuencia, g.dia_pago, g.monto, g.tipo_monto, null,
       (select id from public.cuentas where codigo = 'bcp'), g.por_confirmar, g.nota
from (values
  ('Planilla (sueldos)',                 'planilla_afp',   'admin',     null,           'sueldos',   'mensual', 31,   25951.00, 'fijo',     false, 'Jul 25,951 · ago 25,970 · set 24,317'),
  ('AFP (Hábitat, Integra, Profuturo)',  'planilla_afp',   'admin',     'AFP Hábitat, Integra, Profuturo', 'sueldos', 'mensual', null, 975.00, 'fijo', false, 'Jul 975'),
  ('Préstamo BCP',                       'prestamo_cuota', 'admin',     'BCP',          'banco',     'mensual', null, 5860.00,  'fijo',     false, 'Jul 5,938 · set 5,860'),
  ('Cuota del camión (Araujo)',          'vehiculos',      'vehiculos', 'Araujo',       'banco',     'mensual', null, 5746.00,  'fijo_usd', false, 'Se compran dólares. Jul 6,174 · ago 5,746'),
  ('Alquiler La Mar',                    'alquiler',       'lav_lamar', null,           'alquiler',  'mensual', null, 3718.00,  'fijo_usd', false, 'Se compran dólares. Jul 3,773 · ago 3,718'),
  ('Alquiler Bolívar',                   'alquiler',       'lav_bolivar', null,         'alquiler',  'mensual', null, 2500.00,  'fijo',     true,  'Sin pagos registrados jul–set'),
  ('Alquiler nuevo local',               'alquiler',       'lav_nuevo', null,           'alquiler',  'mensual', null, 1600.00,  'fijo',     true,  'Ago 1,600'),
  ('Gasolina de vehículos',              'movilidad',      'vehiculos', null,           'otro',      'otra',    null, 4540.00,  'variable', false, 'Varias por semana. Jul 3,354 · ago 6,478 · set 3,794'),
  ('Luz · Hidrandina (locales)',         'luz',            'admin',     'Hidrandina',   'servicios', 'mensual', null, 2065.00,  'variable', false, 'Jul 2,261 · ago 2,065'),
  ('Agua · EPS Chavín (La Mar y Bolívar)','agua',          'admin',     'EPS Chavín',   'servicios', 'mensual', null, 1170.00,  'variable', false, 'Jul 1,219 · ago 654 · set 1,638'),
  ('Seguro del camión · Mapfre',         'vehiculos',      'vehiculos', 'Mapfre',       'otro',      'otra',    null, 1103.00,  'fijo',     true,  'Frecuencia por confirmar. Ago 1,103'),
  ('SUNAT (IGV y renta)',                'impuestos',      'admin',     'SUNAT',        'impuestos', 'mensual', null, null,     'variable', true,  'Según cronograma SUNAT; monto por confirmar'),
  ('Máquina importada (China)',          'inversion',      'admin',     null,           'proveedor', 'unico',   null, 22100.00, 'fijo',     true,  '30% pagado en julio (S/ 9,474); saldo por confirmar')
) as g(nombre, categoria, linea, proveedor, tipo_pago, frecuencia, dia_pago, monto, tipo_monto, por_confirmar, nota)
left join public.proveedores p on p.nombre = g.proveedor;

-- Histórico de la empresa jul–set 2026 (Excel «Control Financiero JJ Servicios»)
-- Octubre y noviembre no tienen datos del banco.
insert into public.historico_empresa (mes, tipo, concepto, es_mina, monto)
select v.mes::date, v.tipo, v.concepto, v.es_mina, v.monto
from (values
  ('ingreso','Lincuna (mina)',                         true,  77099.00, 129011.96, 81399.12),
  ('ingreso','Norcobre (mina)',                        true,  67208.22,  64936.08, 48994.00),
  ('ingreso','Hotel Cordillera Blanca',                false,  3673.53,   4083.51,  3469.27),
  ('ingreso','Otros clientes',                         false,   432.00,   1450.00,     0.00),
  ('ingreso','Lavanderías: depósitos, tarjeta y Yape', false, 52891.68,  47683.00, 45464.26),
  ('egreso', 'Caja chica sin rendir',                  false, 16700.00,  54500.00, 22000.00),
  ('egreso', 'Planilla y AFP',                         false, 26926.08,  50286.22,     0.00),
  ('egreso', 'Mina (personal, subidas)',               false,   700.00,  40007.51,  5200.00),
  ('egreso', 'Lavandería (locales)',                   false, 30327.27,   8697.90,  3695.10),
  ('egreso', 'Vehículos',                              false, 16883.22,  15001.89,  5373.86),
  ('egreso', 'Terreno (inversión)',                    false,     0.00,      0.00, 20000.00),
  ('egreso', 'Retiro de la dueña',                     false,  5149.80,   9139.10,   308.70),
  ('egreso', 'Pago personal planta (por confirmar)',   false, 13160.00,      0.00,     0.00),
  ('egreso', 'Préstamo BCP',                           false,  5938.10,      0.00,  5860.10),
  ('egreso', 'Sin identificar',                        false,  2790.00,   1995.00,  2689.67),
  ('egreso', 'Taller y tienda',                        false,  1056.00,   1130.00,  4211.60),
  ('egreso', 'Pinar (por confirmar)',                  false,     0.00,   3595.20,  2313.90)
) as h(tipo, concepto, es_mina, jul, ago, sep)
cross join lateral (values ('2026-07-01', h.jul), ('2026-08-01', h.ago), ('2026-09-01', h.sep)) as m(mes, monto)
cross join lateral (select m.mes, h.tipo, h.concepto, h.es_mina, m.monto) as v
where v.monto <> 0;
