-- =====================================================================
-- 0009 · Guardar un cierre de tienda y generar sus movimientos (sección 5.4)
--
--   public.guardar_cierre(jsonb)            → lo usan la importación y el cron del correo
--   public.generar_movimientos_cierre(uuid) → también al corregir una clasificación
--
-- Idempotente: si el cierre (fecha, local) ya existe, se actualiza el mismo
-- registro, las salidas anteriores quedan vigente=false, los movimientos
-- generados antes se ANULAN (nada se borra) y se generan de nuevo.
-- =====================================================================

alter table public.facturas add column salida_id uuid references public.salidas_caja;
create index on public.facturas (salida_id) where salida_id is not null;

-- ---------------------------------------------------------------------
-- Genera los movimientos de un cierre
-- ---------------------------------------------------------------------
create or replace function public.generar_movimientos_cierre(p_cierre uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  quien uuid := auth.uid();
  c public.cierres;
  caja public.cuentas;
  v_bcp uuid;
  v_linea text;
  v_sufijo text;
  v_por_identificar uuid;
  v_yape numeric; v_dol numeric; v_fac numeric; v_ef numeric;
  s record;
  f record;
  v_k int;
  v_num text;
  v_movs int := 0;
  v_facturas int := 0;
  v_anulados int := 0;
begin
  -- Desde la app solo administración; los procesos del servidor no tienen usuario.
  if quien is not null and interno.mi_rol() is distinct from 'admin' then
    raise exception 'Solo administración puede regenerar los movimientos de un cierre.' using errcode = 'P0001';
  end if;

  select * into c from public.cierres where id = p_cierre;
  if not found then raise exception 'No existe ese cierre.' using errcode = 'P0001'; end if;

  select * into caja from public.cuentas where tipo = 'caja_local' and local = c.local and activa;
  if not found then raise exception 'No hay una caja activa para el local %.', c.local using errcode = 'P0001'; end if;

  -- Los meses sin datos del banco no generan movimientos (no inflan saldos).
  if c.fecha < caja.fecha_saldo_inicial then
    return jsonb_build_object('movimientos', 0, 'facturas', 0, 'anulados', 0,
                              'nota', 'Cierre anterior al saldo inicial: solo se guarda para los reportes.');
  end if;

  select id into v_bcp from public.cuentas where codigo = 'bcp';
  select id into v_por_identificar from public.clientes where nombre = 'Por identificar';
  v_linea  := case c.local when 'La Mar' then 'lav_lamar' else 'lav_bolivar' end;
  v_sufijo := case c.local when 'La Mar' then 'LM' else 'B' end;

  -- 1. Anular lo generado antes
  update public.movimientos
     set anulado = true, motivo_anulacion = 'Reemplazado al regenerar el cierre', anulado_por = quien
   where cierre_id = p_cierre and origen = 'cierre_correo' and not anulado;
  get diagnostics v_anulados = row_count;

  select coalesce(sum(monto) filter (where tratamiento = 'yape_tarjeta'), 0),
         coalesce(sum(monto) filter (where tratamiento = 'dolares'), 0),
         coalesce(sum(monto) filter (where tratamiento = 'factura_por_cobrar'), 0)
    into v_yape, v_dol, v_fac
    from public.salidas_caja where cierre_id = p_cierre and vigente;

  -- 2. Venta en efectivo que quedó en la caja
  v_ef := coalesce(c.efectivo, 0) - v_yape - v_dol - v_fac;
  if v_ef > 0 then
    insert into public.movimientos (fecha, tipo, monto, cuenta_id, categoria, linea, cliente_id, medio, detalle, origen, cierre_id)
    values (c.fecha, 'ingreso', v_ef, caja.id, 'venta_mostrador', v_linea,
            (select id from public.clientes where nombre = 'Público en mostrador'),
            'efectivo', 'Venta en efectivo del día', 'cierre_correo', p_cierre);
    v_movs := v_movs + 1;
  elsif v_ef < 0 then
    -- Las salidas que no son gasto superan al efectivo: se deja observado para revisar.
    insert into public.movimientos (fecha, tipo, monto, cuenta_id, categoria, linea, medio, detalle, observado, origen, cierre_id)
    values (c.fecha, 'egreso', -v_ef, caja.id, 'otros_egresos', v_linea, 'efectivo',
            'Ajuste: Yape, dólares y facturas anotados superan el efectivo del día', true, 'cierre_correo', p_cierre);
    v_movs := v_movs + 1;
  end if;

  -- 3. Tarjeta + Yape anotados como efectivo → al banco
  if coalesce(c.tarjeta, 0) + v_yape > 0 then
    insert into public.movimientos (fecha, tipo, monto, cuenta_id, categoria, linea, medio, detalle, origen, cierre_id)
    values (c.fecha, 'ingreso', coalesce(c.tarjeta, 0) + v_yape, v_bcp, 'venta_mostrador', v_linea, 'tarjeta',
            'Venta con tarjeta y Yape · ' || c.local, 'cierre_correo', p_cierre);
    v_movs := v_movs + 1;
  end if;

  -- 4. Cobros en dólares (en soles, como los anota la tienda)
  if v_dol > 0 then
    insert into public.movimientos (fecha, tipo, monto, cuenta_id, categoria, linea, medio, detalle, origen, cierre_id)
    values (c.fecha, 'ingreso', v_dol, caja.id, 'venta_mostrador', v_linea, 'dolares',
            'Cobro en dólares (equivalente en soles)', 'cierre_correo', p_cierre);
    v_movs := v_movs + 1;
  end if;

  -- 5. Cobranzas de días anteriores
  if coalesce(c.cobranzas_anteriores, 0) > 0 then
    insert into public.movimientos (fecha, tipo, monto, cuenta_id, categoria, linea, medio, detalle, origen, cierre_id)
    values (c.fecha, 'ingreso', c.cobranzas_anteriores, caja.id, 'venta_mostrador', v_linea, 'efectivo',
            'Cobranzas de días anteriores', 'cierre_correo', p_cierre);
    v_movs := v_movs + 1;
  end if;

  -- 6. Liquidaciones y ajuste del cierre (normalmente 0)
  if coalesce(c.liquidaciones, 0) + coalesce(c.ajuste, 0) > 0 then
    insert into public.movimientos (fecha, tipo, monto, cuenta_id, categoria, linea, medio, detalle, observado, origen, cierre_id)
    values (c.fecha, 'ingreso', c.liquidaciones + c.ajuste, caja.id, 'otros_ingresos', v_linea, 'efectivo',
            'Liquidaciones y ajuste del cierre', true, 'cierre_correo', p_cierre);
    v_movs := v_movs + 1;
  elsif coalesce(c.liquidaciones, 0) + coalesce(c.ajuste, 0) < 0 then
    insert into public.movimientos (fecha, tipo, monto, cuenta_id, categoria, linea, medio, detalle, observado, origen, cierre_id)
    values (c.fecha, 'egreso', -(c.liquidaciones + c.ajuste), caja.id, 'otros_egresos', v_linea, 'efectivo',
            'Liquidaciones y ajuste del cierre', true, 'cierre_correo', p_cierre);
    v_movs := v_movs + 1;
  end if;

  -- 7. Cada salida
  for s in select * from public.salidas_caja where cierre_id = p_cierre and vigente order by posicion nulls last, created_at loop
    if s.tratamiento = 'deposito_banco' then
      insert into public.movimientos (fecha, tipo, monto, cuenta_id, cuenta_destino_id, categoria, medio, detalle, origen, cierre_id, salida_id)
      values (c.fecha, 'traspaso', s.monto, caja.id, v_bcp, 'deposito_banco', 'efectivo',
              coalesce(nullif(s.detalle, ''), 'Depósito'), 'cierre_correo', p_cierre, s.id);
      v_movs := v_movs + 1;
    elsif s.tratamiento = 'gasto' then
      insert into public.movimientos (fecha, tipo, monto, cuenta_id, categoria, linea, medio, comprobante, detalle, observado, origen, cierre_id, salida_id)
      values (c.fecha, 'egreso', s.monto, caja.id, s.categoria, v_linea, 'efectivo', 'sin_comprobante',
              coalesce(nullif(s.detalle, ''), '(sin detalle)'),
              (s.categoria = 'sin_detalle' or coalesce(s.observacion, '') <> '') and not s.aclarado,
              'cierre_correo', p_cierre, s.id);
      v_movs := v_movs + 1;
    end if;
  end loop;

  -- 8. Facturas por cobrar emitidas en tienda
  for s in select * from public.salidas_caja
            where cierre_id = p_cierre and vigente and tratamiento = 'factura_por_cobrar'
            order by posicion nulls last, created_at loop
    if exists (select 1 from public.facturas where salida_id = s.id and not anulada) then
      update public.facturas set cliente_id = coalesce(s.cliente_id, cliente_id), monto = s.monto
       where salida_id = s.id and not anulada and origen = 'tienda';
      continue;
    end if;
    -- ¿Una factura del envío anterior del mismo cierre por el mismo monto? Se reutiliza.
    select fa.id into f from public.facturas fa
      join public.salidas_caja so on so.id = fa.salida_id
     where fa.cierre_id = p_cierre and not fa.anulada and not so.vigente and fa.monto = s.monto
     limit 1;
    if found then
      update public.facturas set salida_id = s.id, cliente_id = coalesce(s.cliente_id, cliente_id) where id = f.id;
      continue;
    end if;
    v_k := 1;
    loop
      v_num := format('T-%s-%s-%s', to_char(c.fecha, 'YYMMDD'), v_sufijo, v_k);
      exit when not exists (select 1 from public.facturas where numero = v_num and not anulada);
      v_k := v_k + 1;
    end loop;
    insert into public.facturas (numero, fecha_emision, vence, cliente_id, linea, monto, detalle, origen, cierre_id, salida_id)
    values (v_num, c.fecha, c.fecha + 30, coalesce(s.cliente_id, v_por_identificar), v_linea, s.monto,
            'Factura emitida en tienda (' || coalesce(nullif(s.detalle, ''), 'sin detalle') || '). Cambiar por el N° real.',
            'tienda', p_cierre, s.id);
    v_facturas := v_facturas + 1;
  end loop;

  -- Facturas de tienda cuya salida ya no es «factura por cobrar»: se anulan si no tienen cobros.
  for f in select fa.id from public.facturas fa
            left join public.salidas_caja sc on sc.id = fa.salida_id
           where fa.cierre_id = p_cierre and fa.origen = 'tienda' and not fa.anulada
             and (sc.id is null or not sc.vigente or sc.tratamiento <> 'factura_por_cobrar')
             and not exists (select 1 from public.movimientos m where m.factura_id = fa.id and not m.anulado) loop
    update public.facturas set anulada = true, motivo_anulacion = 'La salida de caja ya no es una factura por cobrar'
     where id = f.id;
  end loop;

  return jsonb_build_object('movimientos', v_movs, 'facturas', v_facturas, 'anulados', v_anulados);
end $$;

-- ---------------------------------------------------------------------
-- Guarda (o reemplaza) un cierre con sus órdenes y salidas, y genera movimientos
-- p: {fecha, local, saldo_inicial, efectivo, tarjeta, cobranzas_anteriores, liquidaciones,
--     ajuste, total_egreso, saldo_final, os_registradas, os_pagadas, os_entregadas,
--     os_anuladas, gmail_message_id, pdf_path, fuente,
--     ordenes: [{orden, cliente, efectivo, tarjeta}],
--     salidas: [{motivo, detalle, monto, tratamiento, categoria, cliente_id, observacion}]}
-- ---------------------------------------------------------------------
create or replace function public.guardar_cierre(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  quien uuid := auth.uid();
  v_id uuid;
  v_nuevo boolean;
  v_fecha date := (p->>'fecha')::date;
  v_local text := p->>'local';
  v_si numeric := coalesce((p->>'saldo_inicial')::numeric, 0);
  v_ef numeric := coalesce((p->>'efectivo')::numeric, 0);
  v_egr numeric := coalesce((p->>'total_egreso')::numeric, 0);
  v_cob numeric := coalesce((p->>'cobranzas_anteriores')::numeric, 0);
  v_liq numeric := coalesce((p->>'liquidaciones')::numeric, 0);
  v_aj numeric := coalesce((p->>'ajuste')::numeric, 0);
  v_sf numeric := coalesce((p->>'saldo_final')::numeric, 0);
  v_suma_salidas numeric;
  v_problemas text[] := '{}';
  s jsonb;
  v_pos int := 0;
  previa jsonb;
  v_previas jsonb;
  v_idx int;
  v_gen jsonb;
begin
  if quien is not null and interno.mi_rol() is distinct from 'admin' then
    raise exception 'Solo administración puede cargar cierres.' using errcode = 'P0001';
  end if;
  if v_local not in ('La Mar', 'Bolívar') then
    raise exception 'Local desconocido: %', v_local using errcode = 'P0001';
  end if;

  -- Control de cuadre (tolerancia 0.01)
  select coalesce(sum((x->>'monto')::numeric), 0) into v_suma_salidas from jsonb_array_elements(coalesce(p->'salidas', '[]')) x;
  if abs(v_si + v_ef - v_egr + v_cob + v_liq + v_aj - v_sf) > 0.01 then
    v_problemas := v_problemas || format('Saldo inicial + efectivo − egreso + cobranzas + liquidaciones + ajuste = %s, pero el saldo final dice %s',
                                         round(v_si + v_ef - v_egr + v_cob + v_liq + v_aj, 2), v_sf);
  end if;
  if abs(v_suma_salidas - v_egr) > 0.01 then
    v_problemas := v_problemas || format('Las salidas suman %s y el total de egreso dice %s', v_suma_salidas, v_egr);
  end if;

  select id into v_id from public.cierres where fecha = v_fecha and local = v_local;
  v_nuevo := v_id is null;

  if v_nuevo then
    insert into public.cierres (fecha, local, saldo_inicial, efectivo, tarjeta, cobranzas_anteriores, liquidaciones, ajuste,
                                total_egreso, saldo_final, os_registradas, os_pagadas, os_entregadas, os_anuladas,
                                cuadra, problemas_cuadre, gmail_message_id, pdf_path, fuente)
    values (v_fecha, v_local, v_si, v_ef, coalesce((p->>'tarjeta')::numeric, 0), v_cob, v_liq, v_aj,
            v_egr, v_sf, (p->>'os_registradas')::int, (p->>'os_pagadas')::int, (p->>'os_entregadas')::int, (p->>'os_anuladas')::int,
            cardinality(v_problemas) = 0, v_problemas, p->>'gmail_message_id', p->>'pdf_path', coalesce(p->>'fuente', 'correo'))
    returning id into v_id;
  else
    update public.cierres set
      saldo_inicial = v_si, efectivo = v_ef, tarjeta = coalesce((p->>'tarjeta')::numeric, 0),
      cobranzas_anteriores = v_cob, liquidaciones = v_liq, ajuste = v_aj, total_egreso = v_egr, saldo_final = v_sf,
      os_registradas = (p->>'os_registradas')::int, os_pagadas = (p->>'os_pagadas')::int,
      os_entregadas = (p->>'os_entregadas')::int, os_anuladas = (p->>'os_anuladas')::int,
      cuadra = cardinality(v_problemas) = 0, problemas_cuadre = v_problemas,
      gmail_message_id = coalesce(p->>'gmail_message_id', gmail_message_id),
      pdf_path = coalesce(p->>'pdf_path', pdf_path),
      fuente = coalesce(p->>'fuente', fuente),
      veces_recibido = veces_recibido + 1
    where id = v_id;
    delete from public.cierre_ordenes where cierre_id = v_id;   -- detalle de órdenes: no es dinero, se reemplaza
  end if;

  insert into public.cierre_ordenes (cierre_id, orden, cliente, efectivo, tarjeta)
  select v_id, o->>'orden', o->>'cliente', coalesce((o->>'efectivo')::numeric, 0), coalesce((o->>'tarjeta')::numeric, 0)
    from jsonb_array_elements(coalesce(p->'ordenes', '[]')) o;

  -- Salidas: las anteriores dejan de valer; las nuevas conservan una corrección
  -- manual si la misma línea (detalle y monto) ya se había corregido o aclarado.
  select coalesce(jsonb_agg(to_jsonb(x) order by x.posicion), '[]'::jsonb) into v_previas
    from (select detalle, monto, tratamiento, categoria, cliente_id, observacion,
                 aclarado, aclarado_por, aclarado_at, aclarado_nota, posicion
            from public.salidas_caja where cierre_id = v_id and vigente and (clasificado_a_mano or aclarado)) x;
  update public.salidas_caja set vigente = false where cierre_id = v_id and vigente;

  for s in select * from jsonb_array_elements(coalesce(p->'salidas', '[]')) loop
    v_pos := v_pos + 1;
    v_idx := null;
    select o.i - 1 into v_idx from jsonb_array_elements(v_previas) with ordinality o(e, i)
     where o.e->>'detalle' = coalesce(s->>'detalle', '') and (o.e->>'monto')::numeric = (s->>'monto')::numeric
     order by o.i limit 1;
    if v_idx is not null then
      previa := v_previas->v_idx;
      v_previas := v_previas - v_idx;
      insert into public.salidas_caja (cierre_id, fecha, local, posicion, motivo, detalle, monto, tratamiento, categoria,
                                       cliente_id, observacion, clasificado_a_mano, aclarado, aclarado_por, aclarado_at, aclarado_nota)
      values (v_id, v_fecha, v_local, v_pos, s->>'motivo', coalesce(s->>'detalle', ''), (s->>'monto')::numeric,
              previa->>'tratamiento', previa->>'categoria', (previa->>'cliente_id')::uuid, previa->>'observacion', true,
              (previa->>'aclarado')::boolean, (previa->>'aclarado_por')::uuid, (previa->>'aclarado_at')::timestamptz,
              previa->>'aclarado_nota');
    else
      insert into public.salidas_caja (cierre_id, fecha, local, posicion, motivo, detalle, monto, tratamiento, categoria, cliente_id, observacion)
      values (v_id, v_fecha, v_local, v_pos, s->>'motivo', coalesce(s->>'detalle', ''), (s->>'monto')::numeric,
              s->>'tratamiento', nullif(s->>'categoria', ''), nullif(s->>'cliente_id', '')::uuid, nullif(s->>'observacion', ''));
    end if;
  end loop;

  v_gen := public.generar_movimientos_cierre(v_id);
  return jsonb_build_object('cierre_id', v_id, 'nuevo', v_nuevo, 'cuadra', cardinality(v_problemas) = 0,
                            'problemas', to_jsonb(v_problemas)) || v_gen;
end $$;

revoke all on function public.generar_movimientos_cierre(uuid), public.guardar_cierre(jsonb) from public, anon;
grant execute on function public.generar_movimientos_cierre(uuid), public.guardar_cierre(jsonb) to authenticated, service_role;
