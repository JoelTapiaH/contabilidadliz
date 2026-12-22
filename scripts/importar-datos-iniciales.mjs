// Importa docs/datos_iniciales_jul_dic_2026.json: clientes que faltan, 289 cierres con sus
// salidas, y (desde el 01/12/2026) los movimientos y facturas de tienda que generan.
// Es idempotente: se puede correr de nuevo sin duplicar nada.
//
// A Supabase:   node --env-file=.env.local scripts/importar-datos-iniciales.mjs
// Solo SQL:     node scripts/importar-datos-iniciales.mjs --sql salida.sql   (para la base de prueba)
import { readFileSync, writeFileSync } from 'node:fs'

const datos = JSON.parse(readFileSync(new URL('../docs/datos_iniciales_jul_dic_2026.json', import.meta.url), 'utf8'))
const soloSql = process.argv.indexOf('--sql')
const archivoSql = soloSql >= 0 ? process.argv[soloSql + 1] : null

const TRATAMIENTO = {
  'Gasto': 'gasto',
  'Depósito al banco': 'deposito_banco',
  'Factura por cobrar': 'factura_por_cobrar',
  'Yape o tarjeta': 'yape_tarjeta',
  'Dólares': 'dolares',
}
const CATEGORIA = {
  'Alimentación del personal': 'alimentacion', 'Sin detalle (por aclarar)': 'sin_detalle', 'Gas': 'gas',
  'Descuentos y devoluciones': 'descuentos', 'Vigilancia': 'vigilancia', 'Insumos de lavado': 'insumos_lavado',
  'Movilidad y combustible': 'movilidad', 'Útiles y embalaje': 'utiles_embalaje',
  'Pagos a personas sin comprobante': 'pagos_personas', 'Agua': 'agua', 'Mantenimiento y repuestos': 'mantenimiento',
  'Cable e internet': 'cable_internet', 'Publicidad': 'publicidad', 'Luz': 'luz', 'Faltante de caja': 'faltante_caja',
  'Costura': 'costura', 'Otros egresos': 'otros_egresos',
}

/** Nombre de cliente como viene en el JSON → { nombre, tipo, nota } del cliente a usar. */
function clienteDe(texto) {
  if (!texto) return null
  if (/^no identificado/i.test(texto) || texto === 'Por identificar') return { nombre: 'Por identificar', tipo: 'b2c', nota: texto }
  const boleta = /\s*\(boleta\)\s*$/i
  if (boleta.test(texto)) return { nombre: texto.replace(boleta, ''), tipo: 'b2c' }
  return { nombre: texto, tipo: 'b2b' }
}

// Agrupar salidas por (fecha, local) respetando su orden original
const salidasDe = new Map()
for (const s of datos.salidas_caja) {
  const k = `${s.fecha}|${s.local}`
  if (!salidasDe.has(k)) salidasDe.set(k, [])
  salidasDe.get(k).push(s)
}

const clientesNecesarios = new Map()
for (const s of datos.salidas_caja) {
  const c = clienteDe(s.cliente)
  if (c) clientesNecesarios.set(c.nombre, c.tipo)
}

function armarCierre(c, idCliente) {
  const salidas = (salidasDe.get(`${c.fecha}|${c.local}`) ?? []).map((s) => {
    const tratamiento = TRATAMIENTO[s.tratamiento]
    if (!tratamiento) throw new Error(`Tratamiento desconocido: ${s.tratamiento}`)
    const categoria = tratamiento === 'gasto' ? CATEGORIA[s.categoria] : null
    if (tratamiento === 'gasto' && !categoria) throw new Error(`Categoría desconocida: ${s.categoria}`)
    const cli = clienteDe(s.cliente)
    const obs = [s.observacion, cli?.nota && cli.nota !== 'Por identificar' ? `Cliente: ${cli.nota}` : null].filter(Boolean).join(' · ')
    return {
      motivo: 'Gastos Varios - Gastos Varios', detalle: s.detalle ?? '', monto: s.monto, tratamiento, categoria,
      cliente_id: cli ? idCliente(cli.nombre) : null, observacion: obs || null,
    }
  })
  return {
    fecha: c.fecha, local: c.local, saldo_inicial: c.saldo_inicial, efectivo: c.efectivo, tarjeta: c.tarjeta,
    cobranzas_anteriores: c.cobranzas ?? 0, liquidaciones: 0, ajuste: 0, total_egreso: c.egresos, saldo_final: c.saldo_final,
    os_registradas: c.os_reg, os_pagadas: c.os_pag, os_entregadas: c.os_ent, os_anuladas: null,
    fuente: 'importacion', ordenes: [], salidas,
  }
}

const cierres = [...datos.cierres].sort((a, b) => (a.fecha + a.local).localeCompare(b.fecha + b.local))

if (archivoSql) {
  // Para la base de prueba: los ids de cliente se buscan por nombre dentro del SQL.
  const lit = (x) => `'${String(x).replace(/'/g, "''")}'`
  const lineas = ['begin;']
  for (const [nombre, tipo] of clientesNecesarios)
    lineas.push(`insert into public.clientes (nombre, tipo) values (${lit(nombre)}, ${lit(tipo)}) on conflict do nothing;`)
  for (const c of cierres) {
    const p = armarCierre(c, (n) => `@@${n}@@`)
    let json = lit(JSON.stringify(p))
    json = json.replace(/"@@(.+?)@@"/g, (_, n) => `"' || (select id from public.clientes where nombre = ${lit(n.replace(/''/g, "'"))}) || '"`)
    lineas.push(`select public.guardar_cierre((${json})::jsonb);`)
  }
  lineas.push('commit;')
  writeFileSync(archivoSql, lineas.join('\n'))
  console.log(`SQL escrito en ${archivoSql}: ${cierres.length} cierres.`)
} else {
  const { createClient } = await import('@supabase/supabase-js')
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  // Clientes que faltan
  const { data: existentes, error: e0 } = await db.from('clientes').select('id, nombre')
  if (e0) throw e0
  const ids = new Map(existentes.map((c) => [c.nombre, c.id]))
  const faltan = [...clientesNecesarios].filter(([n]) => !ids.has(n)).map(([nombre, tipo]) => ({ nombre, tipo }))
  if (faltan.length) {
    const { data, error } = await db.from('clientes').insert(faltan).select('id, nombre')
    if (error) throw error
    data.forEach((c) => ids.set(c.nombre, c.id))
    console.log(`Clientes nuevos: ${faltan.map((c) => c.nombre).join(', ')}`)
  }
  let movs = 0, facturas = 0, noCuadran = 0
  for (const [i, c] of cierres.entries()) {
    const { data, error } = await db.rpc('guardar_cierre', { p: armarCierre(c, (n) => ids.get(n)) })
    if (error) throw new Error(`${c.fecha} ${c.local}: ${error.message}`)
    movs += data.movimientos; facturas += data.facturas
    if (!data.cuadra) { noCuadran++; console.log(`No cuadra ${c.fecha} ${c.local}:`, data.problemas) }
    if ((i + 1) % 50 === 0) console.log(`  ${i + 1}/${cierres.length} cierres…`)
  }
  console.log(`Listo: ${cierres.length} cierres, ${movs} movimientos y ${facturas} facturas generados, ${noCuadran} sin cuadre.`)
}
