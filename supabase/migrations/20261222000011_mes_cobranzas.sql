-- =====================================================================
-- 0011 · v_mes_a_mes con las cobranzas de días anteriores (para el
-- «% del efectivo que quedó» del Resumen). Columna nueva al final.
-- =====================================================================
create or replace view public.v_mes_a_mes with (security_invoker = true) as
with ventas as (
  select date_trunc('month', fecha)::date as mes, local,
         count(*)                       as dias_con_cierre,
         sum(efectivo)                  as efectivo,
         sum(tarjeta)                   as tarjeta,
         sum(efectivo + tarjeta)        as venta,
         sum(os_pagadas)                as ordenes_pagadas,
         sum(os_registradas)            as ordenes_registradas,
         count(*) filter (where not cuadra) as cierres_sin_cuadre,
         sum(cobranzas_anteriores)      as cobranzas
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
       v.cierres_sin_cuadre,
       v.cobranzas
from ventas v
left join salidas s using (mes, local)
window w as (partition by v.local order by v.mes);

