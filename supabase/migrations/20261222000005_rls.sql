-- =====================================================================
-- 0005 · Permisos por rol (RLS)
--   admin       → ve y edita todo (nunca borra: lo impiden los triggers)
--   lectura     → solo ve
--   caja_chica  → ve su caja y sus movimientos; registra gastos de su caja;
--                 edita lo suyo hasta 24 h después; no anula
-- Los procesos del servidor (cron, importación) usan la service_role, que
-- no pasa por RLS.
-- =====================================================================

-- Rol y caja chica del usuario conectado ------------------------------
create or replace function interno.mi_rol()
returns text language sql stable security definer set search_path = '' as $$
  select rol from public.perfiles where user_id = auth.uid() and activo
$$;

create or replace function interno.mi_caja_chica()
returns uuid language sql stable security definer set search_path = '' as $$
  select cuenta_caja_chica from public.perfiles
  where user_id = auth.uid() and activo and rol = 'caja_chica'
$$;

revoke all on function interno.mi_rol(), interno.mi_caja_chica() from public;
grant execute on function interno.mi_rol(), interno.mi_caja_chica() to authenticated;

-- Los visitantes sin sesión no ven nada --------------------------------
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;

-- Reglas generales para todas las tablas -------------------------------
do $$
declare t text;
begin
  foreach t in array array['lineas_negocio','categorias','cuentas','perfiles','clientes','proveedores',
    'cierres','cierre_ordenes','facturas','gastos_fijos','pagos_programados','salidas_caja',
    'movimientos','arqueos','lecturas_correo','historico_empresa','historial_cambios'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format($p$create policy "admin y lectura ven todo" on public.%I
                     for select to authenticated using (interno.mi_rol() in ('admin','lectura'))$p$, t);
    if t <> 'historial_cambios' then
      execute format($p$create policy "admin registra" on public.%I
                       for insert to authenticated with check (interno.mi_rol() = 'admin')$p$, t);
      execute format($p$create policy "admin edita" on public.%I
                       for update to authenticated using (interno.mi_rol() = 'admin')
                       with check (interno.mi_rol() = 'admin')$p$, t);
    end if;
    -- Sin políticas de DELETE: desde la app nadie borra.
  end loop;
end $$;

-- Caja chica ------------------------------------------------------------
-- Catálogos que necesita para llenar el formulario
create policy "caja chica ve catálogos" on public.lineas_negocio
  for select to authenticated using (interno.mi_rol() = 'caja_chica');
create policy "caja chica ve catálogos" on public.categorias
  for select to authenticated using (interno.mi_rol() = 'caja_chica');
create policy "caja chica ve proveedores" on public.proveedores
  for select to authenticated using (interno.mi_rol() = 'caja_chica' and activo);

-- Su propio perfil y su propia cuenta
create policy "cada uno ve su perfil" on public.perfiles
  for select to authenticated using (user_id = auth.uid());
create policy "caja chica ve su cuenta" on public.cuentas
  for select to authenticated using (id = interno.mi_caja_chica());

-- Movimientos donde está su caja (lo que le entregaron, lo que gastó, lo que devolvió)
create policy "caja chica ve sus movimientos" on public.movimientos
  for select to authenticated
  using (cuenta_id = interno.mi_caja_chica() or cuenta_destino_id = interno.mi_caja_chica());

-- Registrar un gasto de su caja
create policy "caja chica registra gastos" on public.movimientos
  for insert to authenticated
  with check (
    interno.mi_rol() = 'caja_chica'
    and tipo = 'egreso'
    and cuenta_id = interno.mi_caja_chica()
    and created_by = auth.uid()
    and not anulado and origen = 'manual'
    and factura_id is null and pago_id is null and cierre_id is null and salida_id is null
  );

-- Corregir un gasto propio dentro de las 24 horas (no puede anular)
create policy "caja chica corrige lo suyo 24 h" on public.movimientos
  for update to authenticated
  using (
    interno.mi_rol() = 'caja_chica'
    and created_by = auth.uid()
    and cuenta_id = interno.mi_caja_chica()
    and created_at > now() - interval '24 hours'
    and not anulado
  )
  with check (
    tipo = 'egreso'
    and cuenta_id = interno.mi_caja_chica()
    and not anulado and origen = 'manual'
    and factura_id is null and pago_id is null and cierre_id is null and salida_id is null
  );

-- Arqueos de su caja: los ve (los hace la administración)
create policy "caja chica ve arqueos de su caja" on public.arqueos
  for select to authenticated using (cuenta_id = interno.mi_caja_chica());

-- ---------------------------------------------------------------------
-- Storage: fotos de comprobantes, PDF de cierres y respaldos
-- Ruta de las fotos: comprobantes/<user_id>/<archivo>
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
      ('comprobantes', 'comprobantes', false, 10485760, array['image/jpeg','image/png','image/webp','image/heic','application/pdf']),
      ('cierres-pdf',  'cierres-pdf',  false, 5242880,  array['application/pdf']),
      ('respaldos',    'respaldos',    false, 52428800, null)
    on conflict (id) do nothing;

    execute $p$create policy "comprobantes: admin todo" on storage.objects for all to authenticated
      using (bucket_id = 'comprobantes' and interno.mi_rol() = 'admin')
      with check (bucket_id = 'comprobantes' and interno.mi_rol() = 'admin')$p$;
    execute $p$create policy "comprobantes: lectura ve" on storage.objects for select to authenticated
      using (bucket_id in ('comprobantes','cierres-pdf') and interno.mi_rol() = 'lectura')$p$;
    execute $p$create policy "comprobantes: caja chica sube a su carpeta" on storage.objects for insert to authenticated
      with check (bucket_id = 'comprobantes' and interno.mi_rol() = 'caja_chica'
                  and (storage.foldername(name))[1] = auth.uid()::text)$p$;
    execute $p$create policy "comprobantes: caja chica ve su carpeta" on storage.objects for select to authenticated
      using (bucket_id = 'comprobantes' and interno.mi_rol() = 'caja_chica'
             and (storage.foldername(name))[1] = auth.uid()::text)$p$;
    execute $p$create policy "cierres-pdf: admin ve" on storage.objects for select to authenticated
      using (bucket_id = 'cierres-pdf' and interno.mi_rol() = 'admin')$p$;
    -- «respaldos» solo lo usa el servidor (service_role).
  end if;
end $$;
