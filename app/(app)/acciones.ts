'use server'
import { revalidatePath } from 'next/cache'
import { exigirAdmin, exigirSesion } from '@/lib/sesion'
import { conSesion, mensajeError } from '@/lib/supabase/servidor'
import { formatoSoles, hoyLima, leerFecha } from '@/lib/formato'
import type { Estado } from '@/lib/tipos'

const texto = (f: FormData, k: string) => String(f.get(k) ?? '').trim()
const opcional = (f: FormData, k: string) => texto(f, k) || null

/** «1,234.50», «S/ 48.5», «48,50» → 48.5 */
function leerMonto(v: string): number | null {
  let t = v.replace(/S\/|\s/gi, '')
  if (/^\d+,\d{1,2}$/.test(t)) t = t.replace(',', '.')
  t = t.replace(/,/g, '')
  const x = Number(t)
  return Number.isFinite(x) && x > 0 ? Math.round(x * 100) / 100 : null
}

/** Fecha del formulario: acepta «aaaa-mm-dd» (input date) o «dd/mm/aaaa». */
function leerFechaForm(v: string): string | null {
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v
  return v ? leerFecha(v) : hoyLima()
}

function refrescar() {
  for (const r of ['/', '/cajas', '/cobros', '/pagos', '/cierres', '/mes-a-mes', '/gastos-fijos']) revalidatePath(r, 'layout')
}

// ---------------------------------------------------------------------
// Registrar ingreso, gasto o entrega
// ---------------------------------------------------------------------
export async function registrarMovimiento(_: Estado, f: FormData): Promise<Estado> {
  const u = await exigirSesion()
  const tipoForm = texto(f, 'tipo')
  const tipo = tipoForm === 'entrega' ? 'traspaso' : tipoForm === 'gasto' ? 'egreso' : tipoForm === 'ingreso' ? 'ingreso' : null
  if (!tipo) return { error: 'Elige si es ingreso, gasto o entrega.' }
  if (u.rol === 'lectura') return { error: 'Tu acceso es de solo lectura.' }
  if (u.rol === 'caja_chica' && tipo !== 'egreso') return { error: 'Desde tu caja chica solo puedes registrar gastos.' }

  const monto = leerMonto(texto(f, 'monto'))
  if (!monto) return { error: 'Escribe el monto (mayor que cero).' }
  const fecha = leerFechaForm(texto(f, 'fecha'))
  if (!fecha) return { error: 'Revisa la fecha.' }
  if (fecha > hoyLima()) return { error: 'La fecha no puede ser futura.' }

  const cuenta = u.rol === 'caja_chica' ? u.cuenta_caja_chica! : texto(f, 'cuenta')
  if (!cuenta) return { error: 'Elige la cuenta.' }
  const destino = tipo === 'traspaso' ? texto(f, 'destino') : null
  if (tipo === 'traspaso' && (!destino || destino === cuenta)) return { error: 'Elige a qué cuenta entra (distinta de la de origen).' }

  let categoria = opcional(f, 'categoria')
  const facturaId = tipo === 'ingreso' ? opcional(f, 'factura') : null
  if (facturaId) categoria = 'cobro_factura'
  if (!categoria) return { error: 'Elige la categoría.' }

  const comprobante = tipo === 'traspaso' ? null : opcional(f, 'comprobante')
  const db = await conSesion()
  const fila = {
    fecha, tipo, monto, cuenta_id: cuenta, cuenta_destino_id: destino, categoria,
    linea: tipo === 'traspaso' ? null : opcional(f, 'linea'),
    cliente_id: tipo === 'ingreso' ? opcional(f, 'cliente') : null,
    proveedor_id: tipo === 'egreso' ? opcional(f, 'proveedor') : null,
    medio: opcional(f, 'medio'),
    comprobante, comprobante_numero: comprobante && comprobante !== 'sin_comprobante' ? opcional(f, 'comprobante_numero') : null,
    comprobante_foto: opcional(f, 'foto'),
    factura_id: facturaId,
    detalle: opcional(f, 'detalle'),
    observado: tipo === 'egreso' && (!comprobante || comprobante === 'sin_comprobante'),
    created_by: u.user_id,
  }
  const { error } = await db.from('movimientos').insert(fila)
  if (error) return { error: mensajeError(error) }

  const { data: s } = await db.from('v_saldos').select('nombre, saldo, tipo').eq('cuenta_id', cuenta).maybeSingle()
  refrescar()
  const resto = s
    ? s.tipo === 'caja_chica'
      ? ` A ${s.nombre} le quedan ${formatoSoles(s.saldo)} por rendir.`
      : ` Saldo de ${s.nombre}: ${formatoSoles(s.saldo)}.`
    : ''
  return { ok: `Guardado.${resto}` }
}

// ---------------------------------------------------------------------
// Anular un movimiento (queda visible, tachado)
// ---------------------------------------------------------------------
export async function anularMovimiento(_: Estado, f: FormData): Promise<Estado> {
  await exigirAdmin()
  const motivo = texto(f, 'motivo')
  if (motivo.length < 3) return { error: 'Escribe el motivo de la anulación.' }
  const db = await conSesion()
  const { error } = await db.from('movimientos').update({ anulado: true, motivo_anulacion: motivo }).eq('id', texto(f, 'id'))
  if (error) return { error: mensajeError(error) }
  refrescar()
  return { ok: 'Movimiento anulado. Si hacía falta, registra el correcto.' }
}

// ---------------------------------------------------------------------
// Arqueo: conteo físico; la diferencia se registra como sobrante o faltante
// ---------------------------------------------------------------------
export async function registrarArqueo(_: Estado, f: FormData): Promise<Estado> {
  const u = await exigirAdmin()
  const cuenta = texto(f, 'cuenta')
  const contado = Number(texto(f, 'contado').replace(/S\/|,|\s/g, ''))
  if (!Number.isFinite(contado) || contado < 0) return { error: 'Escribe cuánto dinero contaste.' }
  const db = await conSesion()
  const { data: s, error: e0 } = await db.from('v_saldos').select('saldo, local').eq('cuenta_id', cuenta).single()
  if (e0) return { error: mensajeError(e0) }
  const diferencia = Math.round((contado - Number(s.saldo)) * 100) / 100
  let ajuste: string | null = null
  if (diferencia !== 0) {
    const { data: m, error } = await db.from('movimientos').insert({
      fecha: hoyLima(), tipo: diferencia > 0 ? 'ingreso' : 'egreso', monto: Math.abs(diferencia), cuenta_id: cuenta,
      categoria: diferencia > 0 ? 'sobrante_caja' : 'faltante_caja',
      linea: s.local === 'La Mar' ? 'lav_lamar' : s.local === 'Bolívar' ? 'lav_bolivar' : 'admin',
      medio: 'efectivo', detalle: `Arqueo: se contó ${formatoSoles(contado)} y el sistema decía ${formatoSoles(s.saldo)}`,
      observado: diferencia < 0, origen: 'arqueo', created_by: u.user_id,
    }).select('id').single()
    if (error) return { error: mensajeError(error) }
    ajuste = m.id
  }
  const { error } = await db.from('arqueos').insert({
    fecha: hoyLima(), cuenta_id: cuenta, saldo_sistema: s.saldo, contado, nota: opcional(f, 'nota'),
    movimiento_ajuste_id: ajuste, created_by: u.user_id,
  })
  if (error) return { error: mensajeError(error) }
  refrescar()
  return {
    ok: diferencia === 0
      ? 'Arqueo guardado: cuadra exacto.'
      : `Arqueo guardado. ${diferencia > 0 ? 'Sobrante' : 'Faltante'} de ${formatoSoles(Math.abs(diferencia))} registrado.`,
  }
}

// ---------------------------------------------------------------------
// Cobros
// ---------------------------------------------------------------------
export async function cobrarFactura(_: Estado, f: FormData): Promise<Estado> {
  const u = await exigirAdmin()
  const db = await conSesion()
  const { data: fa, error: e0 } = await db.from('v_facturas').select('*').eq('id', texto(f, 'factura')).single()
  if (e0) return { error: mensajeError(e0) }
  if (fa.sin_cliente) return { error: 'Primero asigna el cliente de esta factura.' }
  const monto = leerMonto(texto(f, 'monto'))
  if (!monto) return { error: 'Escribe el monto cobrado.' }
  if (monto > Number(fa.saldo) + 0.005) return { error: `El saldo de la factura es ${formatoSoles(fa.saldo)}.` }
  const fecha = leerFechaForm(texto(f, 'fecha'))
  if (!fecha) return { error: 'Revisa la fecha.' }
  const cuenta = texto(f, 'cuenta')

  // Detracción: si la factura la tiene y existe la cuenta de detracciones activa, se separa esa parte.
  const filas: Record<string, unknown>[] = []
  const pct = Number(fa.detraccion_pct)
  const { data: det } = await db.from('cuentas').select('id').eq('codigo', 'detracciones').eq('activa', true).maybeSingle()
  const base = {
    fecha, tipo: 'ingreso', categoria: fa.cliente_tipo === 'mina' ? 'servicio_mina' : 'cobro_factura',
    linea: fa.linea, cliente_id: fa.cliente_id, factura_id: fa.id, comprobante: 'factura',
    comprobante_numero: fa.numero, created_by: u.user_id,
  }
  if (pct > 0 && det && texto(f, 'separar_detraccion') === 'on') {
    const parteDet = Math.round(Number(fa.monto) * pct) / 100
    const aDet = Math.min(parteDet, monto)
    filas.push({ ...base, monto: aDet, cuenta_id: det.id, medio: 'detraccion', detalle: `Detracción ${pct}% · ${fa.numero}` })
    if (monto - aDet > 0) filas.push({ ...base, monto: Math.round((monto - aDet) * 100) / 100, cuenta_id: cuenta, medio: opcional(f, 'medio'), detalle: `Cobro ${fa.numero}` })
  } else {
    filas.push({ ...base, monto, cuenta_id: cuenta, medio: opcional(f, 'medio'), detalle: `Cobro ${fa.numero}` })
  }
  const { error } = await db.from('movimientos').insert(filas)
  if (error) return { error: mensajeError(error) }
  refrescar()
  return { ok: `Cobro de ${formatoSoles(monto)} registrado.` }
}

export async function guardarFactura(_: Estado, f: FormData): Promise<Estado> {
  const u = await exigirAdmin()
  const id = opcional(f, 'id')
  const numero = texto(f, 'numero')
  const cliente = texto(f, 'cliente')
  const monto = leerMonto(texto(f, 'monto'))
  const emision = leerFechaForm(texto(f, 'fecha_emision'))
  if (!numero) return { error: 'Escribe el número de factura.' }
  if (!cliente) return { error: 'Elige el cliente.' }
  if (!monto) return { error: 'Escribe el monto.' }
  if (!emision) return { error: 'Revisa la fecha de emisión.' }
  const db = await conSesion()
  const { data: cl } = await db.from('clientes').select('plazo_dias, detraccion_pct').eq('id', cliente).single()
  const venceForm = texto(f, 'vence')
  const vence = venceForm ? leerFechaForm(venceForm) : new Date(Date.parse(`${emision}T12:00:00Z`) + (cl?.plazo_dias ?? 30) * 86400000).toISOString().slice(0, 10)
  if (!vence || vence < emision) return { error: 'El vencimiento debe ser igual o posterior a la emisión.' }
  const fila = {
    numero, cliente_id: cliente, monto, fecha_emision: emision, vence, linea: opcional(f, 'linea'),
    detraccion_pct: texto(f, 'detraccion_pct') ? Number(texto(f, 'detraccion_pct')) : (cl?.detraccion_pct ?? 0),
    detalle: opcional(f, 'detalle'),
  }
  const { error } = id
    ? await db.from('facturas').update(fila).eq('id', id)
    : await db.from('facturas').insert({ ...fila, created_by: u.user_id })
  if (error) return { error: error.code === '23505' ? 'Ya existe una factura con ese número.' : mensajeError(error) }
  refrescar()
  return { ok: id ? 'Factura actualizada.' : 'Factura registrada.' }
}

export async function asignarCliente(_: Estado, f: FormData): Promise<Estado> {
  await exigirAdmin()
  const cliente = texto(f, 'cliente')
  if (!cliente) return { error: 'Elige el cliente.' }
  const db = await conSesion()
  const { error } = await db.from('facturas').update({ cliente_id: cliente }).eq('id', texto(f, 'factura'))
  if (error) return { error: mensajeError(error) }
  refrescar()
  return { ok: 'Cliente asignado.' }
}

export async function anularFactura(_: Estado, f: FormData): Promise<Estado> {
  await exigirAdmin()
  const motivo = texto(f, 'motivo')
  if (motivo.length < 3) return { error: 'Escribe el motivo.' }
  const db = await conSesion()
  const { data: fa } = await db.from('v_facturas').select('cobrado').eq('id', texto(f, 'factura')).single()
  if (fa && Number(fa.cobrado) > 0) return { error: 'La factura tiene cobros: anula primero esos cobros.' }
  const { error } = await db.from('facturas').update({ anulada: true, motivo_anulacion: motivo }).eq('id', texto(f, 'factura'))
  if (error) return { error: mensajeError(error) }
  refrescar()
  return { ok: 'Factura anulada.' }
}

export async function guardarCliente(_: Estado, f: FormData): Promise<Estado> {
  const u = await exigirAdmin()
  const nombre = texto(f, 'nombre')
  if (nombre.length < 2) return { error: 'Escribe el nombre del cliente.' }
  const db = await conSesion()
  const { error } = await db.from('clientes').insert({
    nombre, tipo: texto(f, 'tipo') || 'b2b', ruc_dni: opcional(f, 'ruc_dni'),
    plazo_dias: Number(texto(f, 'plazo_dias') || 30), detraccion_pct: Number(texto(f, 'detraccion_pct') || 0),
    created_by: u.user_id,
  })
  if (error) return { error: error.code === '23505' ? 'Ya existe un cliente con ese nombre.' : mensajeError(error) }
  refrescar()
  return { ok: `Cliente ${nombre} agregado.` }
}

// ---------------------------------------------------------------------
// Pagos por hacer
// ---------------------------------------------------------------------
export async function pagar(_: Estado, f: FormData): Promise<Estado> {
  const u = await exigirAdmin()
  const db = await conSesion()
  const { data: p, error: e0 } = await db
    .from('pagos_programados').select('*, gastos_fijos(categoria, linea)').eq('id', texto(f, 'pago')).single()
  if (e0) return { error: mensajeError(e0) }
  if (p.estado !== 'pendiente') return { error: 'Este pago ya no está pendiente.' }
  const monto = leerMonto(texto(f, 'monto'))
  if (!monto) return { error: 'Escribe el monto que se pagó.' }
  const fecha = leerFechaForm(texto(f, 'fecha'))
  if (!fecha) return { error: 'Revisa la fecha.' }
  const cuenta = texto(f, 'cuenta')
  if (!cuenta) return { error: 'Elige de qué cuenta sale.' }
  const montoUsd = texto(f, 'monto_usd') ? Number(texto(f, 'monto_usd')) : null
  const comprobante = opcional(f, 'comprobante')
  const { error } = await db.from('movimientos').insert({
    fecha, tipo: 'egreso', monto, cuenta_id: cuenta,
    categoria: texto(f, 'categoria') || p.gastos_fijos?.categoria || 'otros_egresos',
    linea: p.gastos_fijos?.linea ?? 'admin', proveedor_id: p.proveedor_id, medio: opcional(f, 'medio'),
    monto_usd: montoUsd, tipo_cambio: montoUsd ? Math.round((monto / montoUsd) * 10000) / 10000 : null,
    comprobante, comprobante_numero: opcional(f, 'comprobante_numero'),
    pago_id: p.id, detalle: p.nombre, origen: 'pago_programado',
    observado: !comprobante || comprobante === 'sin_comprobante', created_by: u.user_id,
  })
  if (error) return { error: mensajeError(error) }
  const { error: e2 } = await db.from('pagos_programados').update({ estado: 'pagado', monto }).eq('id', p.id)
  if (e2) return { error: mensajeError(e2) }
  refrescar()
  return { ok: `Pago de ${formatoSoles(monto)} registrado.` }
}

export async function guardarPago(_: Estado, f: FormData): Promise<Estado> {
  const u = await exigirAdmin()
  const nombre = texto(f, 'nombre')
  if (nombre.length < 2) return { error: 'Escribe qué se va a pagar.' }
  const vence = leerFechaForm(texto(f, 'vence'))
  if (!vence) return { error: 'Revisa la fecha de vencimiento.' }
  const montoTxt = texto(f, 'monto')
  const monto = montoTxt ? leerMonto(montoTxt) : null
  if (montoTxt && !monto) return { error: 'Revisa el monto.' }
  const db = await conSesion()
  const { error } = await db.from('pagos_programados').insert({
    nombre, tipo: texto(f, 'tipo') || 'otro', vence, monto, monto_estimado: !monto || texto(f, 'estimado') === 'on',
    proveedor_id: opcional(f, 'proveedor'), cuenta_id: opcional(f, 'cuenta'),
    numero_documento: opcional(f, 'numero_documento'), detalle: opcional(f, 'detalle'), created_by: u.user_id,
  })
  if (error) return { error: mensajeError(error) }
  refrescar()
  return { ok: 'Pago agregado.' }
}

export async function anularPago(_: Estado, f: FormData): Promise<Estado> {
  await exigirAdmin()
  const db = await conSesion()
  const { error } = await db.from('pagos_programados').update({ estado: 'anulado', detalle: opcional(f, 'motivo') })
    .eq('id', texto(f, 'pago')).eq('estado', 'pendiente')
  if (error) return { error: mensajeError(error) }
  refrescar()
  return { ok: 'Pago quitado de la lista.' }
}

export async function guardarGastoFijo(_: Estado, f: FormData): Promise<Estado> {
  const u = await exigirAdmin()
  const id = opcional(f, 'id')
  const nombre = texto(f, 'nombre')
  if (nombre.length < 2) return { error: 'Escribe el nombre del gasto.' }
  const tipoMonto = texto(f, 'tipo_monto')
  const montoTxt = texto(f, 'monto')
  const monto = montoTxt ? leerMonto(montoTxt) : null
  if (montoTxt && !monto) return { error: 'Revisa el monto habitual.' }
  const dia = texto(f, 'dia_pago') ? Number(texto(f, 'dia_pago')) : null
  if (dia !== null && (dia < 1 || dia > 31)) return { error: 'El día de pago va del 1 al 31.' }
  const fila = {
    nombre, categoria: opcional(f, 'categoria'), linea: opcional(f, 'linea'), proveedor_id: opcional(f, 'proveedor'),
    tipo_pago: texto(f, 'tipo_pago') || 'otro', frecuencia: texto(f, 'frecuencia') || 'mensual', dia_pago: dia,
    monto, tipo_monto: tipoMonto || 'fijo', monto_usd: texto(f, 'monto_usd') ? Number(texto(f, 'monto_usd')) : null,
    cuenta_id: opcional(f, 'cuenta'), por_confirmar: texto(f, 'por_confirmar') === 'on', activo: !f.has('activo') || f.getAll('activo').includes('on'),
    nota: opcional(f, 'nota'),
  }
  const db = await conSesion()
  const { error } = id
    ? await db.from('gastos_fijos').update(fila).eq('id', id)
    : await db.from('gastos_fijos').insert({ ...fila, created_by: u.user_id })
  if (error) return { error: mensajeError(error) }
  refrescar()
  return { ok: id ? 'Gasto fijo actualizado.' : 'Gasto fijo agregado.' }
}

// ---------------------------------------------------------------------
// Cierres: corregir la clasificación de una salida y marcarla como aclarada
// ---------------------------------------------------------------------
export async function corregirSalida(_: Estado, f: FormData): Promise<Estado> {
  await exigirAdmin()
  const tratamiento = texto(f, 'tratamiento')
  const categoria = tratamiento === 'gasto' ? opcional(f, 'categoria') : null
  if (tratamiento === 'gasto' && !categoria) return { error: 'Un gasto necesita categoría.' }
  const db = await conSesion()
  const { data: s, error } = await db.from('salidas_caja').update({
    tratamiento, categoria, cliente_id: tratamiento === 'factura_por_cobrar' ? opcional(f, 'cliente') : null,
    clasificado_a_mano: true,
  }).eq('id', texto(f, 'id')).select('cierre_id').single()
  if (error) return { error: mensajeError(error) }
  const { data: g, error: e2 } = await db.rpc('generar_movimientos_cierre', { p_cierre: s.cierre_id })
  if (e2) return { error: mensajeError(e2) }
  refrescar()
  return { ok: g?.nota ? 'Clasificación guardada (cierre anterior al 01/12: no genera movimientos).' : 'Clasificación guardada y movimientos del día regenerados.' }
}

export async function marcarAclarado(_: Estado, f: FormData): Promise<Estado> {
  await exigirAdmin()
  const db = await conSesion()
  const { data: s, error } = await db.from('salidas_caja')
    .update({ aclarado: true, aclarado_nota: opcional(f, 'nota') }).eq('id', texto(f, 'id')).select('cierre_id').single()
  if (error) return { error: mensajeError(error) }
  // El gasto que generó esta salida deja de estar «observado»
  await db.from('movimientos').update({ observado: false }).eq('salida_id', texto(f, 'id')).eq('anulado', false)
  void s
  refrescar()
  return { ok: 'Marcado como aclarado.' }
}
