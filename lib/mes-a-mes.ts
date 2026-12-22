import 'server-only'
import type { Db } from '@/lib/supabase/servidor'
import { formatoMes, hoyLima, inicioMes, n, sumarMeses } from '@/lib/formato'

export type Vista = 'tiendas' | 'empresa' | 'todo'
export type FilaTabla = { titulo: string; valores: (number | null)[]; formato: 'soles' | 'numero' | 'pct'; seccion: string; destacar?: boolean }

const PRIMER_MES = '2026-07-01'

/** Arma las filas de «Mes a mes» (una columna por mes desde jul 2026). */
export async function armarMesAMes(db: Db, vista: Vista) {
  const ultimo = inicioMes(hoyLima())
  const meses: string[] = []
  for (let m = PRIMER_MES; m <= ultimo; m = sumarMeses(m, 1)) meses.push(m)
  const [{ data: tiendas }, { data: empresa }] = await Promise.all([
    db.from('v_mes_a_mes').select('*').gte('mes', PRIMER_MES),
    db.from('v_mes_empresa').select('*').gte('mes', PRIMER_MES),
  ])
  const t = (mes: string, local: string | null, k: string) =>
    (tiendas ?? []).filter((f) => f.mes === mes && (!local || f.local === local)).reduce((a, f) => a + n(f[k]), 0)
  const e = (mes: string, filtro: (f: Record<string, unknown>) => boolean) =>
    (empresa ?? []).filter((f) => f.mes === mes && filtro(f)).reduce((a, f) => a + n(f.monto), 0)
  const hay = (mes: string) => (empresa ?? []).some((f) => f.mes === mes && f.tipo !== 'caja_chica')
  const filas: FilaTabla[] = []
  const por = (vals: number[], fn: (v: number, i: number) => number | null) => vals.map(fn)

  if (vista !== 'empresa') {
    const venta = meses.map((m) => t(m, null, 'venta'))
    filas.push({ seccion: 'Tiendas', titulo: 'Venta total', valores: venta, formato: 'soles', destacar: true })
    for (const l of ['La Mar', 'Bolívar']) filas.push({ seccion: 'Tiendas', titulo: `  Venta ${l}`, valores: meses.map((m) => t(m, l, 'venta')), formato: 'soles' })
    filas.push({ seccion: 'Tiendas', titulo: 'Cambio frente al mes anterior', formato: 'pct', valores: por(venta, (v, i) => (i && venta[i - 1] ? (100 * (v / venta[i - 1] - 1)) : null)) })
    for (const l of ['La Mar', 'Bolívar'])
      filas.push({ seccion: 'Tiendas', titulo: `Venta por día · ${l}`, formato: 'soles', valores: meses.map((m) => (t(m, l, 'dias_con_cierre') ? t(m, l, 'venta') / t(m, l, 'dias_con_cierre') : null)) })
    const ord = meses.map((m) => t(m, null, 'ordenes_pagadas'))
    filas.push({ seccion: 'Tiendas', titulo: 'Órdenes pagadas', valores: ord, formato: 'numero' })
    filas.push({ seccion: 'Tiendas', titulo: 'Ticket promedio', formato: 'soles', valores: por(venta, (v, i) => (ord[i] ? v / ord[i] : null)) })
    filas.push({ seccion: 'Tiendas', titulo: '% cobrado con tarjeta o Yape', formato: 'pct',
      valores: por(venta, (v, i) => (v ? (100 * (t(meses[i], null, 'tarjeta') + t(meses[i], null, 'yape_tarjeta_en_efectivo'))) / v : null)) })
    filas.push({ seccion: 'Tiendas', titulo: 'Gastos de caja', valores: meses.map((m) => t(m, null, 'gastos_caja')), formato: 'soles' })
    filas.push({ seccion: 'Tiendas', titulo: '  Sin detalle', valores: meses.map((m) => t(m, null, 'sin_detalle')), formato: 'soles' })
    filas.push({ seccion: 'Tiendas', titulo: 'Depositado al banco', valores: meses.map((m) => t(m, null, 'depositado')), formato: 'soles' })
  }
  if (vista !== 'tiendas') {
    const conDatos = (m: string, v: number) => (hay(m) ? v : null)
    filas.push({ seccion: 'Empresa', titulo: 'Entró', destacar: true, formato: 'soles', valores: meses.map((m) => conDatos(m, e(m, (f) => f.tipo === 'ingreso'))) })
    filas.push({ seccion: 'Empresa', titulo: '  De minas', formato: 'soles', valores: meses.map((m) => conDatos(m, e(m, (f) => f.tipo === 'ingreso' && Boolean(f.es_mina)))) })
    filas.push({ seccion: 'Empresa', titulo: 'Salió', destacar: true, formato: 'soles', valores: meses.map((m) => conDatos(m, e(m, (f) => f.tipo === 'egreso'))) })
    filas.push({ seccion: 'Empresa', titulo: 'Caja chica entregada sin rendir', formato: 'soles',
      valores: meses.map((m) => conDatos(m, e(m, (f) => f.concepto === 'Caja chica sin rendir' || f.concepto === 'Entregado a caja chica') - e(m, (f) => f.concepto === 'Devuelto de caja chica'))) })
    filas.push({ seccion: 'Empresa', titulo: 'Retiros de la dueña', formato: 'soles', valores: meses.map((m) => conDatos(m, e(m, (f) => String(f.concepto).startsWith('Retiro de la dueña')))) })
  }

  // Tres conclusiones
  const conclusiones: string[] = []
  const v = meses.map((m) => t(m, null, 'venta'))
  const completos = meses.slice(0, -1)
  if (completos.length >= 2) {
    const i0 = 0, i1 = completos.length - 1
    if (v[i0] && v[i1]) conclusiones.push(`De ${formatoMes(meses[i0]).split(' ')[0]} a ${formatoMes(meses[i1]).split(' ')[0]} la venta de las tiendas ${v[i1] < v[i0] ? 'bajó' : 'subió'} ${Math.abs(Math.round(100 * (v[i1] / v[i0] - 1)))}%.`)
  }
  const sd = meses.map((m) => t(m, null, 'sin_detalle')); const gc = meses.map((m) => t(m, null, 'gastos_caja'))
  const k = meses.length - 1
  if (gc[k]) conclusiones.push(`En ${formatoMes(meses[k]).split(' ')[0]}, ${Math.round((100 * sd[k]) / gc[k])}% de los gastos de caja salió sin detalle (${Math.round((100 * sd[0]) / (gc[0] || 1))}% en ${formatoMes(meses[0]).split(' ')[0]}).`)
  const sinBanco = meses.filter((m) => !hay(m)).map((m) => formatoMes(m).split(' ')[0])
  if (sinBanco.length) conclusiones.push(`Sin datos del banco en ${sinBanco.join(', ')}: la parte «Empresa» de esos meses queda vacía.`)
  return { meses, filas, conclusiones }
}
