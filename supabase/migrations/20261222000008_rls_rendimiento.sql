-- =====================================================================
-- 0008 · Rendimiento de RLS (aviso «auth_rls_initplan» de Supabase):
-- (select auth.uid()) se calcula una vez por consulta y no una vez por fila.
-- Las reglas no cambian.
-- =====================================================================
alter policy "cada uno ve su perfil" on public.perfiles
  using (user_id = (select auth.uid()));

alter policy "caja chica registra gastos" on public.movimientos
  with check (
    (select interno.mi_rol()) = 'caja_chica'
    and tipo = 'egreso'
    and cuenta_id = (select interno.mi_caja_chica())
    and created_by = (select auth.uid())
    and not anulado and origen = 'manual'
    and factura_id is null and pago_id is null and cierre_id is null and salida_id is null
  );

alter policy "caja chica corrige lo suyo 24 h" on public.movimientos
  using (
    (select interno.mi_rol()) = 'caja_chica'
    and created_by = (select auth.uid())
    and cuenta_id = (select interno.mi_caja_chica())
    and created_at > now() - interval '24 hours'
    and not anulado
  );
