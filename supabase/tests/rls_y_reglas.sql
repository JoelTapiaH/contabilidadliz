-- =====================================================================
-- Pruebas de permisos (RLS) y reglas del libro.
-- Se corre con psql contra una base con las migraciones aplicadas:
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/rls_y_reglas.sql
-- Todo ocurre dentro de una transacción que al final se deshace (ROLLBACK):
-- no deja datos. Si una prueba falla, se detiene con «FALLÓ: …».
-- =====================================================================
begin;

-- Utilidades de prueba ---------------------------------------------------
create function pg_temp.como(usuario uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true);
end $$;

create function pg_temp.debe_fallar(sql text, que text) returns void language plpgsql as $$
begin
  begin
    execute sql;
  exception when others then
    raise notice 'ok · %  (%)', que, sqlerrm;
    return;
  end;
  raise exception 'FALLÓ: se esperaba un error · %', que;
end $$;

create function pg_temp.igual(obtenido numeric, esperado numeric, que text) returns void language plpgsql as $$
begin
  if obtenido is distinct from esperado then
    raise exception 'FALLÓ: % · se obtuvo %, se esperaba %', que, obtenido, esperado;
  end if;
  raise notice 'ok · %', que;
end $$;

grant execute on all functions in schema pg_temp to authenticated, anon;

-- Saldos y conteos antes de las pruebas (la base puede tener datos reales)
create temp table ini as
  select (select saldo from public.v_saldos where codigo = 'bcp') as bcp,
         (select count(*) from public.movimientos) as movimientos,
         (select count(*) from public.clientes) as clientes;
grant select on ini to authenticated, anon;

-- Personas de prueba -------------------------------------------------------
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'admin@prueba'),
  ('00000000-0000-0000-0000-00000000000b', 'marisol@prueba'),
  ('00000000-0000-0000-0000-00000000000c', 'alipio@prueba'),
  ('00000000-0000-0000-0000-00000000000d', 'duena@prueba'),
  ('00000000-0000-0000-0000-00000000000e', 'sinperfil@prueba');
insert into public.perfiles (user_id, nombre, rol, cuenta_caja_chica) values
  ('00000000-0000-0000-0000-00000000000a', 'Admin prueba', 'admin', null),
  ('00000000-0000-0000-0000-00000000000b', 'Marisol', 'caja_chica', (select id from public.cuentas where codigo='cc_marisol')),
  ('00000000-0000-0000-0000-00000000000c', 'Alipio',  'caja_chica', (select id from public.cuentas where codigo='cc_alipio')),
  ('00000000-0000-0000-0000-00000000000d', 'Dueña',   'lectura', null);

-- ---------------------------------------------------------------------
-- 1. Admin entrega S/ 500 a la caja chica de Marisol (traspaso)
-- ---------------------------------------------------------------------
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-00000000000a');

insert into public.movimientos (fecha, tipo, monto, cuenta_id, cuenta_destino_id, categoria, medio, detalle)
select '2026-12-05', 'traspaso', 500,
       (select id from public.cuentas where codigo='bcp'),
       (select id from public.cuentas where codigo='cc_marisol'),
       'entrega_caja_chica', 'efectivo', 'Entrega para compras';

select pg_temp.igual((select count(*) from public.movimientos
                      where created_by = '00000000-0000-0000-0000-00000000000a'), 1,
                     'el movimiento guarda quién lo registró');
select pg_temp.igual((select saldo from public.v_saldos where codigo='cc_marisol'), 500,
                     'caja chica Marisol queda con 500 por rendir');
select pg_temp.igual((select saldo from public.v_saldos where codigo='bcp') - (select bcp from ini), -500,
                     'el banco baja 500');
select pg_temp.igual((select count(*) from public.v_saldos), 5,
                     'admin ve las 5 cuentas activas');

select pg_temp.debe_fallar($$insert into public.movimientos (fecha,tipo,monto,cuenta_id,categoria)
  select '2026-12-05','ingreso',10,(select id from public.cuentas where codigo='bcp'),'gas'$$,
  'categoría de egreso en un ingreso');
select pg_temp.debe_fallar($$insert into public.movimientos (fecha,tipo,monto,cuenta_id)
  select '2026-12-05','traspaso',10,(select id from public.cuentas where codigo='bcp')$$,
  'traspaso sin cuenta destino');
select pg_temp.debe_fallar($$insert into public.movimientos (fecha,tipo,monto,cuenta_id)
  select '2026-12-05','egreso',-10,(select id from public.cuentas where codigo='bcp')$$,
  'monto negativo');

-- ---------------------------------------------------------------------
-- 2. Marisol registra un gasto de su caja
-- ---------------------------------------------------------------------
select pg_temp.como('00000000-0000-0000-0000-00000000000b');

insert into public.movimientos (fecha, tipo, monto, cuenta_id, categoria, linea, comprobante, detalle)
select '2026-12-06', 'egreso', 50, (select id from public.cuentas where codigo='cc_marisol'),
       'insumos_lavado', 'lav_lamar', 'boleta', 'Lejía';

select pg_temp.igual((select count(*) from public.cuentas), 1, 'Marisol solo ve su cuenta');
select pg_temp.igual((select count(*) from public.movimientos), 2, 'Marisol ve la entrega y su gasto');
select pg_temp.igual((select saldo from public.v_saldos), 450, 'Marisol ve su saldo por rendir: 450');
select pg_temp.igual((select count(*) from public.categorias), 38, 'Marisol ve las 38 categorías');
select pg_temp.igual((select count(*) from public.clientes), 0, 'Marisol no ve clientes');
select pg_temp.igual((select count(*) from public.perfiles), 1, 'Marisol solo ve su perfil');

select pg_temp.debe_fallar($$insert into public.movimientos (fecha,tipo,monto,cuenta_id,categoria)
  select '2026-12-06','egreso',10,(select id from public.cuentas where codigo='cc_alipio'),'gas'$$,
  'Marisol no puede gastar de la caja de Alipio');
select pg_temp.debe_fallar($$insert into public.movimientos (fecha,tipo,monto,cuenta_id,categoria)
  select '2026-12-06','ingreso',10,interno.mi_caja_chica(),'otros_ingresos'$$,
  'Marisol no puede registrar ingresos');
-- Si intenta registrar a nombre de otro, igual queda a su nombre
insert into public.movimientos (fecha,tipo,monto,cuenta_id,categoria,created_by,detalle)
select '2026-12-06','egreso',10,interno.mi_caja_chica(),'gas','00000000-0000-0000-0000-00000000000c','Gas';
select pg_temp.igual((select count(*) from public.movimientos where detalle='Gas'
                      and created_by='00000000-0000-0000-0000-00000000000b'), 1,
                     'el gasto queda a nombre de Marisol aunque mande otro created_by');

-- Corrige su gasto dentro de las 24 h: sí
update public.movimientos set detalle = 'Lejía 1 galón' where detalle = 'Lejía';
select pg_temp.igual((select count(*) from public.movimientos where detalle='Lejía 1 galón'
                      and updated_by='00000000-0000-0000-0000-00000000000b'), 1,
                     'Marisol corrige su gasto y queda quién editó');
-- No puede cambiar la entrega (la hizo el admin)
update public.movimientos set monto = 5000 where tipo = 'traspaso';
select pg_temp.igual((select monto from public.movimientos where tipo='traspaso'), 500,
                     'Marisol no puede cambiar la entrega del admin');
-- No puede anular
select pg_temp.debe_fallar($$update public.movimientos set anulado=true, anulado_at=now(),
  motivo_anulacion='x' where detalle='Gas'$$, 'Marisol no puede anular');
-- No puede borrar (sin política de DELETE: no borra nada)
delete from public.movimientos;
select pg_temp.igual((select count(*) from public.movimientos), 3, 'Marisol no puede borrar');

-- ---------------------------------------------------------------------
-- 3. Pasadas 24 horas ya no puede corregir
-- ---------------------------------------------------------------------
reset role;
alter table public.movimientos disable trigger a_auditoria;
alter table public.movimientos disable trigger z_historial;
update public.movimientos set created_at = now() - interval '25 hours' where detalle = 'Gas';
alter table public.movimientos enable trigger a_auditoria;
alter table public.movimientos enable trigger z_historial;
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-00000000000b');
update public.movimientos set monto = 1 where detalle = 'Gas';
select pg_temp.igual((select monto from public.movimientos where detalle='Gas'), 10,
                     'después de 24 h Marisol ya no edita');

-- ---------------------------------------------------------------------
-- 4. Alipio no ve nada de Marisol
-- ---------------------------------------------------------------------
select pg_temp.como('00000000-0000-0000-0000-00000000000c');
select pg_temp.igual((select count(*) from public.movimientos), 0, 'Alipio no ve movimientos de Marisol');
select pg_temp.igual((select saldo from public.v_saldos where codigo='cc_alipio'), 0, 'Alipio ve su caja en 0');
select pg_temp.igual((select count(*) from public.v_saldos), 1, 'Alipio solo ve su caja');

-- ---------------------------------------------------------------------
-- 5. Lectura (dueña): ve todo, no cambia nada
-- ---------------------------------------------------------------------
select pg_temp.como('00000000-0000-0000-0000-00000000000d');
select pg_temp.igual((select count(*) from public.movimientos) - (select movimientos from ini), 3, 'la dueña ve todos los movimientos');
select pg_temp.igual((select count(*) from public.clientes), (select clientes from ini), 'la dueña ve todos los clientes');
select pg_temp.debe_fallar($$insert into public.clientes (nombre,tipo) values ('X','b2c')$$,
  'la dueña no puede registrar');
update public.cuentas set saldo_inicial = 999;
select pg_temp.igual((select max(saldo_inicial) from public.cuentas), 75.60, 'la dueña no puede editar');

-- ---------------------------------------------------------------------
-- 6. Usuario sin perfil y visitante sin sesión: no ven nada
-- ---------------------------------------------------------------------
select pg_temp.como('00000000-0000-0000-0000-00000000000e');
select pg_temp.igual((select count(*) from public.movimientos), 0, 'usuario sin perfil no ve movimientos');
select pg_temp.igual((select count(*) from public.cuentas), 0, 'usuario sin perfil no ve cuentas');
reset role;
set local role anon;
select pg_temp.como(null);
select pg_temp.debe_fallar('select * from public.movimientos', 'visitante sin sesión no puede leer');
select pg_temp.debe_fallar('select * from public.v_saldos', 'visitante sin sesión no ve saldos');

-- ---------------------------------------------------------------------
-- 7. Admin anula: queda visible, con quién y cuándo, y ya no suma
-- ---------------------------------------------------------------------
reset role;
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-00000000000a');

select pg_temp.debe_fallar($$update public.movimientos set anulado=true, motivo_anulacion='mal', monto=1
  where detalle='Gas'$$, 'al anular no se pueden cambiar los datos');
select pg_temp.debe_fallar($$update public.movimientos set anulado=true where detalle='Gas'$$,
  'anular exige motivo');
update public.movimientos set anulado = true, motivo_anulacion = 'Registrado dos veces' where detalle = 'Gas';
select pg_temp.igual((select count(*) from public.movimientos where detalle='Gas' and anulado
                      and anulado_por='00000000-0000-0000-0000-00000000000a' and anulado_at is not null), 1,
                     'el anulado queda visible con quién y cuándo');
select pg_temp.igual((select saldo from public.v_saldos where codigo='cc_marisol'), 450,
                     'lo anulado no cuenta en el saldo');
select pg_temp.debe_fallar($$update public.movimientos set detalle='otra cosa' where detalle='Gas'$$,
  'un movimiento anulado ya no se puede tocar');
select pg_temp.debe_fallar($$update public.movimientos set anulado=false where detalle='Gas'$$,
  'no se puede desanular');

-- Nada se borra, ni siquiera el admin ni el servidor
delete from public.movimientos;
select pg_temp.igual((select count(*) from public.movimientos) - (select movimientos from ini), 3, 'el admin no borra desde la app');
reset role;
select pg_temp.debe_fallar('delete from public.movimientos', 'el servidor tampoco puede borrar movimientos');
select pg_temp.debe_fallar('delete from public.cuentas', 'no se borran cuentas');
select pg_temp.debe_fallar('delete from public.historial_cambios', 'no se borra el historial');
select pg_temp.igual((select count(*) from public.historial_cambios where tabla='movimientos'
                      and antes->>'detalle' in ('Lejía','Gas')), 2,
                     'el historial guarda la edición de Marisol y la anulación');

-- ---------------------------------------------------------------------
-- 8. Facturas: cobro parcial, estado y vencidos
-- ---------------------------------------------------------------------
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-00000000000a');
insert into public.facturas (numero, fecha_emision, vence, cliente_id, monto)
select 'F001-1', current_date - 40, current_date - 10, id, 1000 from public.clientes where nombre='Lincuna';
insert into public.movimientos (fecha, tipo, monto, cuenta_id, categoria, cliente_id, factura_id)
select current_date, 'ingreso', 400, (select id from public.cuentas where codigo='bcp'), 'cobro_factura',
       f.cliente_id, f.id from public.facturas f where numero='F001-1';
select pg_temp.igual((select saldo from public.v_facturas where numero='F001-1'), 600, 'factura: saldo 600');
select pg_temp.igual((select (estado='vencida')::int from public.v_facturas where numero='F001-1'), 1, 'factura vencida');
select pg_temp.igual((select dias_vencidos from public.v_facturas where numero='F001-1'), 10, 'factura: 10 días vencida');

-- ---------------------------------------------------------------------
-- 9. Datos iniciales
-- ---------------------------------------------------------------------
reset role;
select pg_temp.igual((select count(*) from public.lineas_negocio), 8, '8 líneas de negocio');
select pg_temp.igual((select count(*) from public.gastos_fijos), 13, '13 gastos fijos');
select pg_temp.igual((select sum(monto) from public.v_mes_empresa
                      where mes='2026-07-01' and tipo='ingreso' and fuente='historico'), 201304.43,
                     'histórico: ingresos de julio');
select pg_temp.igual((select sum(monto) from public.v_mes_empresa
                      where mes='2026-08-01' and tipo='ingreso' and es_mina), 193948.04,
                     'histórico: minas en agosto');

\echo '>>> TODAS LAS PRUEBAS PASARON'
rollback;
