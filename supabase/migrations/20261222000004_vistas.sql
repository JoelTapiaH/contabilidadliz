-- =====================================================================
-- 0004 · Vistas
-- Todas con security_invoker: respetan los permisos (RLS) de quien consulta.
-- Así una persona de caja chica solo ve el saldo de su propia caja.
-- =====================================================================

-- Fecha de hoy en Lima
create or replace function interno.hoy()
returns date language sql stable as $$ select (now() at time zone 'America/Lima')::date $$;

-- ---------------------------------------------------------------------
-- v_movimientos_cuenta: cada movimiento visto desde cada cuenta que toca,
-- con signo (+ entra, − sale). Un traspaso produce dos filas.
-- Base de saldos, de «entró y salió en el mes» y del detalle de cada caja.
-- ---------------------------------------------------------------------
create view public.v_movimientos_cuenta with (security_invoker = true) as
select m.id as movimiento_id, m.fecha, m.tipo, m.cuenta_id,
       case when m.tipo = 'ingreso' then m.monto else -m.monto end as monto_signo,
       m.cuenta_destino_id as contraparte_id,
       m.categoria, m.linea, m.detalle, m.observado, m.comprobante, m.origen, m.created_by
from public.movimientos m
where not m.anulado
union all
select m.id, m.fecha, m.tipo, m.cuenta_destino_id, m.monto, m.cuenta_id,
       m.categoria, m.linea, m.detalle, m.observado, m.comprobante, m.origen, m.created_by
from public.movimientos m
where not m.anulado and m.tipo = 'traspaso';

-- ---------------------------------------------------------------------
-- v_saldos: saldo de cada cuenta
-- saldo inicial + ingresos + traspasos que entran − egresos − traspasos que salen,
-- solo movimientos no anulados desde la fecha del saldo inicial.
-- ---------------------------------------------------------------------
create view public.v_saldos with (security_invoker = true) as
select c.id as cuenta_id, c.codigo, c.nombre, c.tipo, c.local, c.responsable, c.orden,
       c.saldo_inicial, c.fecha_saldo_inicial, c.saldo_por_confirmar,
       c.saldo_inicial + coalesce(sum(mc.monto_signo), 0)               as saldo,
       coalesce(sum(mc.monto_signo) filter (where mc.monto_signo > 0), 0)  as total_entradas,
       coalesce(-sum(mc.monto_signo) filter (where mc.monto_signo < 0), 0) as total_salidas,
       max(mc.fecha) as ultimo_movimiento
from public.cuentas c
left join public.v_movimientos_cuenta mc
       on mc.cuenta_id = c.id and mc.fecha >= c.fecha_saldo_inicial
where c.activa
group by c.id;

-- ---------------------------------------------------------------------
-- v_facturas: lo cobrado, el saldo y el estado de cada factura
-- ---------------------------------------------------------------------
create view public.v_facturas with (security_invoker = true) as
with cobros as (
  select factura_id, sum(monto) as cobrado, max(fecha) as ultimo_cobro
  from public.movimientos
  where factura_id is not null and not anulado and tipo = 'ingreso'
  group by factura_id
)
select f.id, f.numero, f.fecha_emision, f.vence, f.cliente_id,
       cl.nombre as cliente, cl.tipo as cliente_tipo,
       f.linea, f.monto, f.detraccion_pct, f.detalle, f.origen, f.cierre_id, f.anulada,
       coalesce(co.cobrado, 0) as cobrado,
       case when f.anulada then 0 else greatest(f.monto - coalesce(co.cobrado, 0), 0) end as saldo,
       co.ultimo_cobro,
       case
         when f.anulada                                   then 'anulada'
         when f.monto - coalesce(co.cobrado, 0) <= 0.005  then 'pagada'
         when f.vence < interno.hoy()                     then 'vencida'
         when coalesce(co.cobrado, 0) > 0                 then 'parcial'
         else 'pendiente'
       end as estado,
       case when not f.anulada and f.monto - coalesce(co.cobrado, 0) > 0.005
            then greatest(interno.hoy() - f.vence, 0) else 0 end as dias_vencidos,
       (cl.nombre = 'Por identificar') as sin_cliente
from public.facturas f
join public.clientes cl on cl.id = f.cliente_id
left join cobros co on co.factura_id = f.id;

-- ---------------------------------------------------------------------
-- v_mes_a_mes: tiendas, por mes y por local (fuente: cierres y salidas)
-- Comprobado contra la sección 8 de la especificación.
-- ---------------------------------------------------------------------
create view public.v_mes_a_mes with (security_invoker = true) as
with ventas as (
  select date_trunc('month', fecha)::date as mes, local,
         count(*)                       as dias_con_cierre,
         sum(efectivo)                  as efectivo,
         sum(tarjeta)                   as tarjeta,
         sum(efectivo + tarjeta)        as venta,
         sum(os_pagadas)                as ordenes_pagadas,
         sum(os_registradas)            as ordenes_registradas,
         count(*) filter (where not cuadra) as cierres_sin_cuadre
  from public.cierres
  group by 1, 2
), salidas as (
  select date_trunc('month', fecha)::date as mes, local,
         sum(monto) filter (where tratamiento = 'gasto')                  as gastos_caja,
         sum(monto) filter (where categoria = 'sin_detalle')              as sin_detalle,
         sum(monto) filter (where tratamiento = 'deposito_banco')         as depositado,
         sum(monto) filter (where tratamiento = 'yape_tarjeta')           as yape_tarjeta_en_efectivo,
         sum(monto) filter (where tratamiento = 'dolares')                as dolares,
         sum(monto) filter (where tratamiento = 'factura_por_cobrar')     as facturado_en_tienda
  from public.salidas_caja
  where vigente
  group by 1, 2
)
select v.mes, v.local, v.dias_con_cierre,
       v.efectivo, v.tarjeta, v.venta,
       round(v.venta / nullif(v.dias_con_cierre, 0), 2)             as venta_por_dia,
       lag(v.venta) over w                                          as venta_mes_anterior,
       round(100 * (v.venta / nullif(lag(v.venta) over w, 0) - 1), 1) as cambio_pct,
       v.ordenes_pagadas, v.ordenes_registradas,
       round(v.venta / nullif(v.ordenes_pagadas, 0), 2)            as ticket,
       round(100 * (v.tarjeta + coalesce(s.yape_tarjeta_en_efectivo, 0)) / nullif(v.venta, 0), 1)
                                                                    as pct_tarjeta_yape,
       coalesce(s.gastos_caja, 0)              as gastos_caja,
       coalesce(s.sin_detalle, 0)              as sin_detalle,
       coalesce(s.depositado, 0)               as depositado,
       coalesce(s.yape_tarjeta_en_efectivo, 0) as yape_tarjeta_en_efectivo,
       coalesce(s.dolares, 0)                  as dolares,
       coalesce(s.facturado_en_tienda, 0)      as facturado_en_tienda,
       v.cierres_sin_cuadre
from ventas v
left join salidas s using (mes, local)
window w as (partition by v.local order by v.mes);

-- Gastos de caja de tienda por categoría (para «en qué se fue la caja»)
create view public.v_mes_gastos_categoria with (security_invoker = true) as
select date_trunc('month', s.fecha)::date as mes, s.local, s.categoria, c.nombre as categoria_nombre,
       count(*) as veces, sum(s.monto) as monto
from public.salidas_caja s
join public.categorias c on c.codigo = s.categoria
where s.vigente and s.tratamiento = 'gasto'
group by 1, 2, 3, 4;

-- ---------------------------------------------------------------------
-- v_mes_empresa: lo que entró y salió de la empresa, por mes y concepto.
-- Combina el histórico del banco (jul–set 2026) con los movimientos del sistema.
-- Los traspasos no son ingreso ni gasto; solo se muestran las entregas y
-- devoluciones de caja chica, en filas aparte.
-- ---------------------------------------------------------------------
create view public.v_mes_empresa with (security_invoker = true) as
select h.mes, h.tipo, h.concepto, h.es_mina, h.monto, 'historico'::text as fuente
from public.historico_empresa h
union all
select date_trunc('month', m.fecha)::date, m.tipo,
       case when cl.tipo = 'mina' then cl.nombre || ' (mina)' else coalesce(cat.nombre, 'Sin categoría') end,
       coalesce(cl.tipo = 'mina', false),
       sum(m.monto), 'sistema'
from public.movimientos m
left join public.categorias cat on cat.codigo = m.categoria
left join public.clientes cl on cl.id = m.cliente_id
where not m.anulado and m.tipo in ('ingreso','egreso')
group by 1, 2, 3, 4
union all
select date_trunc('month', m.fecha)::date,
       'caja_chica',
       case when dst.tipo = 'caja_chica' then 'Entregado a caja chica' else 'Devuelto de caja chica' end,
       false, sum(m.monto), 'sistema'
from public.movimientos m
join public.cuentas ori on ori.id = m.cuenta_id
join public.cuentas dst on dst.id = m.cuenta_destino_id
where not m.anulado and m.tipo = 'traspaso'
  and (ori.tipo = 'caja_chica') <> (dst.tipo = 'caja_chica')
group by 1, 2, 3, 4;
