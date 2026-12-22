-- =====================================================================
-- 0007 · Fija el search_path de las funciones internas (aviso de seguridad
-- de Supabase «function_search_path_mutable»). Todas usan nombres completos
-- (public.…, auth.…), así que con search_path vacío funcionan igual.
-- =====================================================================
alter function interno.agregar_auditoria(regclass) set search_path = '';
alter function interno.tg_auditoria()               set search_path = '';
alter function interno.tg_no_borrar()               set search_path = '';
alter function interno.tg_solo_lectura()            set search_path = '';
alter function interno.tg_movimiento_anulacion()    set search_path = '';
alter function interno.tg_factura_anulacion()       set search_path = '';
alter function interno.tg_movimiento_categoria()    set search_path = '';
alter function interno.tg_salida_aclarado()         set search_path = '';
alter function interno.hoy()                        set search_path = '';
