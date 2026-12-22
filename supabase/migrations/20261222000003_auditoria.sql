-- =====================================================================
-- 0003 · Auditoría y reglas que no se negocian
--   · cada registro guarda quién lo hizo y cuándo, y quién lo editó
--   · nada se borra: lo mal hecho se anula
--   · un movimiento anulado ya no se puede cambiar
-- =====================================================================

-- Quién y cuándo -------------------------------------------------------
create or replace function interno.tg_auditoria()
returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
    -- Desde la app siempre vale el usuario conectado. Los procesos del
    -- servidor (cron, importación) no tienen usuario y dejan lo que traen.
    new.created_by := coalesce(auth.uid(), new.created_by);
    new.updated_at := null;
    new.updated_by := null;
  else
    new.created_at := old.created_at;     -- no se puede reescribir quién lo creó
    new.created_by := old.created_by;
    new.updated_at := now();
    new.updated_by := coalesce(auth.uid(), new.updated_by);
  end if;
  return new;
end $$;

-- Historial: guarda la fila anterior en cada edición o borrado ---------
create or replace function interno.tg_historial()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.historial_cambios (tabla, fila_id, accion, antes, despues, hecho_por)
  values (tg_table_name, old.id, lower(tg_op), to_jsonb(old),
          case when tg_op = 'UPDATE' then to_jsonb(new) end, auth.uid());
  return coalesce(new, old);
end $$;

-- Prohibido borrar ------------------------------------------------------
create or replace function interno.tg_no_borrar()
returns trigger language plpgsql as $$
begin
  raise exception 'En %, nada se borra: anula el registro en lugar de borrarlo.', tg_table_name
    using errcode = 'P0001';
end $$;

-- Anulación de movimientos ---------------------------------------------
create or replace function interno.tg_movimiento_anulacion()
returns trigger language plpgsql as $$
begin
  if old.anulado then
    raise exception 'El movimiento ya está anulado y no se puede modificar.' using errcode = 'P0001';
  end if;
  if new.anulado then
    new.anulado_at := now();
    new.anulado_por := coalesce(auth.uid(), new.anulado_por);
    -- Al anular solo cambian los campos de anulación; el resto queda como estaba.
    if (to_jsonb(new) - array['anulado','anulado_at','anulado_por','motivo_anulacion','updated_at','updated_by'])
       is distinct from
       (to_jsonb(old) - array['anulado','anulado_at','anulado_por','motivo_anulacion','updated_at','updated_by']) then
      raise exception 'Al anular un movimiento no se pueden cambiar sus datos. Anula y registra el correcto.'
        using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;

create or replace function interno.tg_factura_anulacion()
returns trigger language plpgsql as $$
begin
  if old.anulada and new.anulada is distinct from old.anulada then
    raise exception 'La factura ya está anulada.' using errcode = 'P0001';
  end if;
  if new.anulada and not old.anulada then
    new.anulada_at := now();
    new.anulada_por := coalesce(auth.uid(), new.anulada_por);
  end if;
  return new;
end $$;

-- La categoría debe ser del mismo tipo que el movimiento ---------------
create or replace function interno.tg_movimiento_categoria()
returns trigger language plpgsql as $$
declare t text;
begin
  if new.categoria is not null then
    select tipo into t from public.categorias where codigo = new.categoria;
    if t is distinct from new.tipo then
      raise exception 'La categoría «%» es de tipo % y el movimiento es %.', new.categoria, t, new.tipo
        using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;

-- Aclarar una salida: quién y cuándo -----------------------------------
create or replace function interno.tg_salida_aclarado()
returns trigger language plpgsql as $$
begin
  if new.aclarado and not coalesce(old.aclarado, false) then
    new.aclarado_at := now();
    new.aclarado_por := coalesce(auth.uid(), new.aclarado_por);
  end if;
  return new;
end $$;

-- Conectar los triggers -------------------------------------------------
do $$
declare t text;
begin
  -- auditoría en todas las tablas con columnas created_by
  foreach t in array array['lineas_negocio','categorias','cuentas','perfiles','clientes','proveedores',
    'cierres','cierre_ordenes','facturas','gastos_fijos','pagos_programados','salidas_caja',
    'movimientos','arqueos','lecturas_correo','historico_empresa'] loop
    execute format('create trigger a_auditoria before insert or update on public.%I
                    for each row execute function interno.tg_auditoria()', t);
  end loop;

  -- historial de cambios en lo que tiene que ver con plata
  foreach t in array array['cuentas','perfiles','clientes','proveedores','cierres','facturas',
    'gastos_fijos','pagos_programados','salidas_caja','movimientos','arqueos'] loop
    execute format('create trigger z_historial after update or delete on public.%I
                    for each row execute function interno.tg_historial()', t);
  end loop;

  -- nada se borra
  foreach t in array array['movimientos','facturas','pagos_programados','arqueos','cuentas',
    'clientes','proveedores','cierres','salidas_caja','historico_empresa','historial_cambios'] loop
    execute format('create trigger no_borrar before delete on public.%I
                    for each row execute function interno.tg_no_borrar()', t);
  end loop;
end $$;

create trigger b_anulacion before update on public.movimientos
  for each row execute function interno.tg_movimiento_anulacion();
create trigger b_categoria before insert or update of categoria, tipo on public.movimientos
  for each row execute function interno.tg_movimiento_categoria();
create trigger b_anulacion before update on public.facturas
  for each row execute function interno.tg_factura_anulacion();
create trigger b_aclarado before insert or update on public.salidas_caja
  for each row execute function interno.tg_salida_aclarado();

-- El historial tampoco se edita
create or replace function interno.tg_solo_lectura()
returns trigger language plpgsql as $$
begin
  raise exception 'El historial de cambios no se puede modificar.' using errcode = 'P0001';
end $$;
create trigger no_editar before update on public.historial_cambios
  for each row execute function interno.tg_solo_lectura();
