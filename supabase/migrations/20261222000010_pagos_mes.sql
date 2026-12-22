-- =====================================================================
-- 0010 · Pagos del mes a partir de los gastos fijos
-- Crea un pago pendiente por cada gasto fijo mensual activo (uno por periodo:
-- correrla de nuevo no duplica). Sin día de pago → vence el último día del mes.
-- =====================================================================
create or replace function public.generar_pagos_mes(p_mes date)
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_mes date := date_trunc('month', p_mes)::date;
  v_fin date := (date_trunc('month', p_mes) + interval '1 month - 1 day')::date;
  v_n int;
begin
  if auth.uid() is not null and interno.mi_rol() is distinct from 'admin' then
    raise exception 'Solo administración genera los pagos del mes.' using errcode = 'P0001';
  end if;
  insert into public.pagos_programados
    (gasto_fijo_id, periodo, nombre, tipo, vence, monto, monto_estimado, proveedor_id, cuenta_id, detalle, created_by)
  select g.id, v_mes, g.nombre, g.tipo_pago,
         least(v_mes + (coalesce(g.dia_pago, 31) - 1), v_fin),
         g.monto, g.tipo_monto <> 'fijo' or g.monto is null, g.proveedor_id, g.cuenta_id,
         case when g.por_confirmar then 'Por confirmar' end, auth.uid()
    from public.gastos_fijos g
   where g.activo and g.frecuencia = 'mensual'
  on conflict (gasto_fijo_id, periodo) where gasto_fijo_id is not null and estado <> 'anulado' do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

revoke all on function public.generar_pagos_mes(date) from public, anon;
grant execute on function public.generar_pagos_mes(date) to authenticated, service_role;
