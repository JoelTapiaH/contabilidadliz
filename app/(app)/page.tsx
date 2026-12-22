import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Aviso, Barras, Cifra, Encabezado, Seccion, SelectorMes } from '@/components/ui'
import { exigirSesion } from '@/lib/sesion'
import { conSesion } from '@/lib/supabase/servidor'
import { diaSemana, diasEntre, finMes, formatoFecha, formatoMes, formatoSoles, hoyLima, inicioMes, mesDeParametro, n, sumarMeses } from '@/lib/formato'

type FilaMes = {
  mes: string; local: string; venta: number; efectivo: number; tarjeta: number; dias_con_cierre: number
  ordenes_pagadas: number; gastos_caja: number; cobranzas: number; sin_detalle: number; depositado: number
  yape_tarjeta_en_efectivo: number; facturado_en_tienda: number; dolares: number; cierres_sin_cuadre: number
}
const LOCALES = ['La Mar', 'Bolívar'] as const
const miles = (v: number) => `${(v / 1000).toFixed(1)}k`

export default async function Resumen({ searchParams }: PageProps<'/'>) {
  const u = await exigirSesion()
  if (u.rol === 'caja_chica') redirect(`/cajas/${u.cuenta_caja_chica}`)
  const q = await searchParams
  const mes = mesDeParametro(q.mes)
  const hoy = hoyLima()
  const db = await conSesion()
  const desde = sumarMeses(mes, -5)
  if (u.rol === 'admin') await db.rpc('generar_pagos_mes', { p_mes: inicioMes(hoy) }) // idempotente

  const [{ data: filas }, { data: gastosCat }, { data: facturas }, { data: pagos }, { data: cierresMes }, { data: salidasObs }, { data: saldos }, { data: ccMovs }] = await Promise.all([
    db.from('v_mes_a_mes').select('*').gte('mes', desde).lte('mes', mes),
    db.from('v_mes_gastos_categoria').select('categoria, categoria_nombre, monto').eq('mes', mes),
    db.from('v_facturas').select('numero, cliente, monto, saldo, estado, sin_cliente, fecha_emision, vence').gt('saldo', 0),
    db.from('pagos_programados').select('nombre, vence, monto, estado').eq('estado', 'pendiente').lte('vence', finMes(inicioMes(hoy))).order('vence'),
    db.from('cierres').select('fecha, local, cuadra, saldo_final').gte('fecha', mes).lte('fecha', finMes(mes)),
    db.from('salidas_caja').select('fecha, local, detalle, monto, categoria, tratamiento, observacion, aclarado')
      .eq('vigente', true).eq('aclarado', false).gte('fecha', mes).lte('fecha', finMes(mes)).not('observacion', 'is', null),
    db.from('v_saldos').select('cuenta_id, nombre, tipo, local, saldo'),
    db.from('v_movimientos_cuenta').select('cuenta_id, fecha, tipo, monto_signo'),
  ])
  const datos = (filas ?? []) as unknown as FilaMes[]
  const delMes = datos.filter((f) => f.mes === mes)
  const antMes = datos.filter((f) => f.mes === sumarMeses(mes, -1))
  const suma = (lista: FilaMes[], k: keyof FilaMes) => lista.reduce((a, f) => a + n(f[k]), 0)

  const venta = suma(delMes, 'venta')
  const dias = suma(delMes, 'dias_con_cierre')
  const ventaDia = dias ? venta / dias : 0
  const ventaDiaAnt = suma(antMes, 'dias_con_cierre') ? suma(antMes, 'venta') / suma(antMes, 'dias_con_cierre') : 0
  const gastos = suma(delMes, 'gastos_caja')
  const depositado = suma(delMes, 'depositado')
  const efectivoQueQuedo = suma(delMes, 'efectivo') + suma(delMes, 'cobranzas') - suma(delMes, 'yape_tarjeta_en_efectivo') - suma(delMes, 'facturado_en_tienda') - suma(delMes, 'dolares') - gastos
  const porCobrar = (facturas ?? []).reduce((a, f) => a + n(f.saldo), 0)
  const vencidas = (facturas ?? []).filter((f) => f.estado === 'vencida')
  const ultimoDia = (cierresMes ?? []).map((c) => c.fecha).sort().at(-1)

  // Barras de seis meses
  const meses = Array.from({ length: 6 }, (_, i) => sumarMeses(desde, i))
  const ventaDe = (m: string, l: string) => n(datos.find((f) => f.mes === m && f.local === l)?.venta)
  const tope = Math.max(1, ...meses.flatMap((m) => LOCALES.map((l) => ventaDe(m, l))))

  // Requiere atención
  const avisos: { href: string; titulo: string; detalle?: string; tono: 'rojo' | 'ambar' | 'gris' }[] = []
  const sinDetalle = (salidasObs ?? []).filter((s) => s.categoria === 'sin_detalle')
  if (sinDetalle.length) avisos.push({ href: '/cierres#por-aclarar', tono: 'rojo',
    titulo: `${formatoSoles(sinDetalle.reduce((a, s) => a + n(s.monto), 0), false)} salieron sin detalle`,
    detalle: sinDetalle.slice(0, 2).map((s) => `«${s.detalle || 'vacío'}» ${formatoSoles(s.monto, false)} en ${s.local} (${formatoFecha(s.fecha).slice(0, 5)})`).join(' y ') + (sinDetalle.length > 2 ? ` y ${sinDetalle.length - 2} más` : '') })
  const otrasObs = (salidasObs ?? []).filter((s) => s.categoria !== 'sin_detalle' && s.tratamiento === 'gasto')
  if (otrasObs.length) avisos.push({ href: '/cierres#por-aclarar', tono: 'ambar',
    titulo: `${otrasObs.length} salida${otrasObs.length > 1 ? 's' : ''} por confirmar con la tienda`,
    detalle: otrasObs.slice(0, 2).map((s) => `${s.detalle} ${formatoSoles(s.monto, false)} (${s.local}, ${formatoFecha(s.fecha).slice(0, 5)})`).join(' · ') })
  const sinCliente = (facturas ?? []).filter((f) => f.sin_cliente)
  if (sinCliente.length) avisos.push({ href: '/cobros', tono: 'ambar', titulo: `${sinCliente.length} factura${sinCliente.length > 1 ? 's' : ''} de tienda sin cliente`,
    detalle: sinCliente.map((f) => `${formatoSoles(f.monto)} (${formatoFecha(f.fecha_emision).slice(0, 5)})`).join(' y ') })
  if (vencidas.length) avisos.push({ href: '/cobros?vencidas=1', tono: 'rojo', titulo: `${vencidas.length} factura${vencidas.length > 1 ? 's' : ''} vencida${vencidas.length > 1 ? 's' : ''}`,
    detalle: `Saldo ${formatoSoles(vencidas.reduce((a, f) => a + n(f.saldo), 0))}` })
  if (pagos?.length) avisos.push({ href: '/pagos', tono: 'rojo', titulo: `Pagar antes del ${formatoFecha(finMes(inicioMes(hoy)))}: ${formatoSoles(pagos.reduce((a, p) => a + n(p.monto), 0), false)}`,
    detalle: pagos.slice(0, 2).map((p) => `${p.nombre} ${p.monto ? formatoSoles(p.monto, false) : ''}`).join(' y ') + (pagos.length > 2 ? ` y ${pagos.length - 2} más` : '') })
  for (const c of (cierresMes ?? []).filter((c) => !c.cuadra))
    avisos.push({ href: '/cierres', tono: 'rojo', titulo: `El cierre de ${c.local} del ${formatoFecha(c.fecha)} no cuadra` })
  if (mes === inicioMes(hoy)) {
    // Cierres que no llegaron (lunes a sábado, hasta ayer)
    for (let d = mes; d < hoy; d = new Date(Date.parse(`${d}T12:00:00Z`) + 86400000).toISOString().slice(0, 10)) {
      if (diaSemana(d) === 'domingo') continue
      for (const l of LOCALES)
        if (!(cierresMes ?? []).some((c) => c.fecha === d && c.local === l) && diasEntre(d, hoy) <= 7)
          avisos.push({ href: '/cierres', tono: 'ambar', titulo: `No llegó el cierre de ${l} del ${diaSemana(d)} ${formatoFecha(d).slice(0, 5)}` })
    }
    for (const s of (saldos ?? []).filter((s) => s.tipo === 'caja_local' && n(s.saldo) >= 300))
      avisos.push({ href: `/cajas/${s.cuenta_id}`, tono: 'gris', titulo: `${s.nombre} con ${formatoSoles(s.saldo)}`, detalle: 'Efectivo sin depositar' })
    for (const s of (saldos ?? []).filter((s) => s.tipo === 'caja_chica' && n(s.saldo) > 0)) {
      const ult = (ccMovs ?? []).filter((m) => m.cuenta_id === s.cuenta_id && (m.tipo === 'egreso' || n(m.monto_signo) < 0)).map((m) => m.fecha).sort().at(-1)
        ?? (ccMovs ?? []).filter((m) => m.cuenta_id === s.cuenta_id).map((m) => m.fecha).sort()[0]
      if (ult && diasEntre(ult, hoy) > 7)
        avisos.push({ href: `/cajas/${s.cuenta_id}`, tono: 'ambar', titulo: `${s.nombre}: ${diasEntre(ult, hoy)} días sin rendir`, detalle: `Por rendir ${formatoSoles(s.saldo)}` })
    }
  }

  // En qué se fue la caja
  const cats = new Map<string, number>()
  for (const g of gastosCat ?? []) cats.set(g.categoria_nombre, (cats.get(g.categoria_nombre) ?? 0) + n(g.monto))
  const ordenadas = [...cats].sort((a, b) => b[1] - a[1])
  const top = ordenadas.slice(0, 6).map(([etiqueta, valor]) => ({ etiqueta: etiqueta.replace(' (por aclarar)', '').replace(' del personal', ''), valor, alerta: etiqueta.startsWith('Sin detalle') }))
  const otros = ordenadas.slice(6).reduce((a, [, v]) => a + v, 0)
  if (otros > 0) top.push({ etiqueta: 'Otros', valor: otros, alerta: false })

  const cambioDia = ventaDiaAnt ? Math.round(100 * (ventaDia / ventaDiaAnt - 1)) : null
  return (
    <div className="flex flex-col gap-5">
      <Encabezado
        antetitulo={`${formatoMes(mes)}${ultimoDia ? ` · cierres hasta el ${diaSemana(ultimoDia)} ${Number(ultimoDia.slice(8))}` : ' · sin cierres'}`}
        titulo={venta ? `Las tiendas vendieron ${formatoSoles(venta, false)} en ${formatoMes(mes).split(' ')[0]}` : `Sin ventas registradas en ${formatoMes(mes)}`}>
        <SelectorMes mes={mes} ruta="/" />
        {u.rol === 'admin' && <Link className="boton-primario" href="/registrar">+ Registrar</Link>}
      </Encabezado>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Cifra etiqueta="Venta de tiendas" valor={formatoSoles(venta, false)} tono="bien"
          nota={`${formatoSoles(ventaDia, false)} por local y día${ventaDiaAnt ? ` · mes anterior ${formatoSoles(ventaDiaAnt, false)}` : ''}`} />
        <Cifra etiqueta="Gastos pagados con caja" valor={formatoSoles(gastos, false)} nota={venta ? `${Math.round((100 * gastos) / venta)}% de la venta` : undefined} />
        <Cifra etiqueta="Depositado al banco" valor={formatoSoles(depositado, false)}
          nota={efectivoQueQuedo > 0 ? `${Math.round((100 * depositado) / efectivoQueQuedo)}% del efectivo que quedó` : undefined} />
        <Cifra etiqueta="Por cobrar" valor={formatoSoles(porCobrar, false)} tono={vencidas.length ? 'alerta' : 'normal'}
          nota={`${facturas?.length ?? 0} facturas · ${vencidas.length} vencidas`} />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Seccion titulo="Venta por local, últimos seis meses" className="lg:col-span-2"
          accion={<div className="flex gap-4 text-[13px] text-suave">
            <span><span className="mr-1.5 inline-block size-2.5 rounded-sm bg-acento" />La Mar</span>
            <span><span className="mr-1.5 inline-block size-2.5 rounded-sm bg-ambar" />Bolívar</span></div>}>
          <div role="img" aria-label="Venta mensual por local" className="mt-2 grid h-56 grid-cols-6 items-end gap-3 border-b border-linea">
            {meses.map((m) => (
              <div key={m} className="flex items-end justify-center gap-1">
                {LOCALES.map((l) => (
                  <div key={l} title={`${l}: ${formatoSoles(ventaDe(m, l), false)}`}
                    className={`w-[22px] rounded-t-[3px] ${l === 'La Mar' ? 'bg-acento' : 'bg-ambar'} ${m === mes ? '' : 'opacity-75'}`}
                    style={{ height: `${(200 * ventaDe(m, l)) / tope}px` }} />
                ))}
              </div>
            ))}
          </div>
          <div className="mt-2 grid grid-cols-6 gap-3 text-center text-[13px] text-suave">
            {meses.map((m) => (
              <div key={m} className="capitalize">{formatoMes(m, true).split(' ')[0]}<br />
                <b className="text-texto">{miles(LOCALES.reduce((a, l) => a + ventaDe(m, l), 0))}</b></div>
            ))}
          </div>
          {cambioDia !== null && (
            <p className="mt-4 text-sm text-suave">
              La venta por local y día {cambioDia >= 0 ? 'sube' : 'baja'} {Math.abs(cambioDia)}% frente al mes anterior.
            </p>
          )}
        </Seccion>
        <Seccion titulo="Requiere atención">
          <div className="flex flex-col gap-2.5">
            {avisos.length ? avisos.slice(0, 8).map((a, i) => <Aviso key={i} {...a} />) : <p className="text-sm text-suave">Nada pendiente. Todo en orden.</p>}
          </div>
        </Seccion>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Seccion titulo="Por local">
          <table className="tabla">
            <thead><tr><th>Local</th><th className="num">Venta</th><th className="num">Órdenes</th><th className="num">Ticket</th></tr></thead>
            <tbody>
              {LOCALES.map((l) => {
                const f = delMes.find((x) => x.local === l)
                return (
                  <tr key={l}><th className="font-medium">{l}</th><td className="num">{formatoSoles(f?.venta ?? 0, false)}</td>
                    <td className="num">{n(f?.ordenes_pagadas).toLocaleString('en-US')}</td>
                    <td className="num">{f && n(f.ordenes_pagadas) ? formatoSoles(n(f.venta) / n(f.ordenes_pagadas), false) : '—'}</td></tr>
                )
              })}
            </tbody>
            <tfoot><tr className="font-bold"><th className="border-t-2 border-texto">Total</th>
              <td className="num border-t-2 border-texto">{formatoSoles(venta, false)}</td>
              <td className="num border-t-2 border-texto">{suma(delMes, 'ordenes_pagadas').toLocaleString('en-US')}</td>
              <td className="num border-t-2 border-texto">{suma(delMes, 'ordenes_pagadas') ? formatoSoles(venta / suma(delMes, 'ordenes_pagadas'), false) : '—'}</td></tr></tfoot>
          </table>
        </Seccion>
        <Seccion titulo="En qué se fue la caja de las tiendas"><Barras filas={top} /></Seccion>
      </div>
    </div>
  )
}
