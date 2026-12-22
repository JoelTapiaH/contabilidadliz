import type { Metadata } from 'next'
import Link from 'next/link'
import { Campo, Formulario } from '@/components/formulario'
import { Cifra, Encabezado, Vacio } from '@/components/ui'
import { exigirSesion } from '@/lib/sesion'
import { conSesion } from '@/lib/supabase/servidor'
import { diasEntre, formatoFecha, formatoSoles, hoyLima, inicioMes, n, sumarMeses } from '@/lib/formato'
import { guardarPago } from '../acciones'

export const metadata: Metadata = { title: 'Pagos por hacer · Lavandería Liz' }

const GRUPOS: Record<string, { texto: string; tipos: string[] }> = {
  sueldos: { texto: 'Sueldos y AFP', tipos: ['sueldos'] },
  banco: { texto: 'Bancos', tipos: ['banco'] },
  proveedor: { texto: 'Proveedores', tipos: ['proveedor'] },
  servicios: { texto: 'Alquileres y servicios', tipos: ['alquiler', 'servicios'] },
  impuestos: { texto: 'Impuestos', tipos: ['impuestos'] },
  otro: { texto: 'Otros', tipos: ['otro'] },
}
const TIPOS = [['sueldos', 'Sueldos'], ['banco', 'Banco'], ['proveedor', 'Proveedor'], ['alquiler', 'Alquiler'], ['servicios', 'Servicios'], ['impuestos', 'Impuestos'], ['otro', 'Otro']]

/** Lunes de la semana de una fecha. */
function lunes(iso: string) {
  const d = new Date(`${iso}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7))
  return d.toISOString().slice(0, 10)
}

export default async function Pagos({ searchParams }: PageProps<'/pagos'>) {
  const u = await exigirSesion()
  const grupo = (await searchParams).grupo as string | undefined
  const db = await conSesion()
  const hoy = hoyLima()
  const en30 = new Date(Date.parse(`${hoy}T12:00:00Z`) + 30 * 86400000).toISOString().slice(0, 10)
  if (u.rol === 'admin') {
    await db.rpc('generar_pagos_mes', { p_mes: inicioMes(hoy) })
    if (en30 >= sumarMeses(inicioMes(hoy), 1)) await db.rpc('generar_pagos_mes', { p_mes: sumarMeses(inicioMes(hoy), 1) })
  }
  const [{ data: pendientes }, { data: cuentas }, { data: proveedores }] = await Promise.all([
    db.from('pagos_programados').select('*, proveedores(nombre)').eq('estado', 'pendiente').lte('vence', en30).order('vence'),
    db.from('cuentas').select('id, nombre').eq('activa', true).order('orden'),
    db.from('proveedores').select('id, nombre').eq('activo', true).order('nombre'),
  ])
  const lista = (pendientes ?? []).filter((p) => !grupo || GRUPOS[grupo]?.tipos.includes(p.tipo))
  const atrasados = lista.filter((p) => p.vence < hoy)
  const proximos = lista.filter((p) => p.vence >= hoy)
  const total = (l: typeof lista) => l.reduce((a, p) => a + n(p.monto), 0)
  const semanas = new Map<string, typeof lista>()
  for (const p of proximos) semanas.set(lunes(p.vence), [...(semanas.get(lunes(p.vence)) ?? []), p])

  const fila = (p: (typeof lista)[number]) => (
    <tr key={p.id}>
      <td>
        <span className="font-medium">{p.nombre}</span>
        <span className="block text-xs text-suave">{p.proveedores?.nombre ?? ''}{p.detalle ? ` · ${p.detalle}` : ''}</span>
      </td>
      <td className="whitespace-nowrap">{formatoFecha(p.vence)}{p.vence < hoy && <span className="block text-xs text-alerta">{diasEntre(p.vence, hoy)} días de atraso</span>}</td>
      <td className="num">{p.monto ? formatoSoles(p.monto) : '—'}{p.monto_estimado && <span className="block text-xs text-suave">aprox.</span>}</td>
      <td>{u.rol === 'admin' && <Link className="boton-secundario w-full" href={`/pagos/${p.id}`}>Pagar</Link>}</td>
    </tr>
  )
  const tabla = (filas: typeof lista) => (
    <div className="overflow-x-auto"><table className="tabla min-w-[560px]">
      <thead><tr><th>Pago</th><th>Vence</th><th className="num">Monto</th><th className="w-32"></th></tr></thead>
      <tbody>{filas.map(fila)}</tbody>
    </table></div>
  )

  return (
    <div className="flex flex-col gap-5">
      <Encabezado antetitulo="Próximos 30 días y atrasados" titulo="Pagos por hacer">
        {u.rol === 'admin' && <a className="boton-primario" href="#nuevo">+ Nuevo pago</a>}
      </Encabezado>
      <div className="grid gap-4 sm:grid-cols-3">
        <Cifra etiqueta="Atrasados" valor={formatoSoles(total(atrasados), false)} tono={atrasados.length ? 'alerta' : 'normal'} nota={`${atrasados.length} pagos`} />
        <Cifra etiqueta="Próximos 30 días" valor={formatoSoles(total(proximos), false)} nota={`${proximos.length} pagos`} />
        <Cifra etiqueta="Montos aproximados" valor={String(lista.filter((p) => p.monto_estimado).length)} nota="Gastos variables: se pide el monto real al pagar" />
      </div>
      <div className="flex flex-wrap gap-2">
        <Link href="/pagos" className={`boton ${!grupo ? 'bg-acento text-white' : 'border border-linea bg-white'}`}>Todos</Link>
        {Object.entries(GRUPOS).map(([k, g]) => (
          <Link key={k} href={`/pagos?grupo=${k}`} className={`boton ${grupo === k ? 'bg-acento text-white' : 'border border-linea bg-white'}`}>{g.texto}</Link>
        ))}
      </div>
      {atrasados.length > 0 && (
        <section className="tarjeta border-alerta/40 p-5">
          <h2 className="mb-3 text-[17px] font-semibold text-alerta">Atrasados</h2>
          {tabla(atrasados)}
        </section>
      )}
      <section className="tarjeta p-5">
        <h2 className="mb-3 text-[17px] font-semibold">Por semana</h2>
        {!proximos.length ? <Vacio>No hay pagos en los próximos 30 días.</Vacio> : (
          <div className="flex flex-col gap-5">
            {[...semanas].map(([sem, filas]) => (
              <div key={sem}>
                <p className="mb-1 flex justify-between text-sm font-semibold text-suave">
                  <span>Semana del {formatoFecha(sem)}</span><span className="cifra">{formatoSoles(total(filas))}</span>
                </p>
                {tabla(filas)}
              </div>
            ))}
          </div>
        )}
      </section>
      {u.rol === 'admin' && (
        <section id="nuevo" className="tarjeta p-5">
          <h2 className="mb-1 text-[17px] font-semibold">Nuevo pago</h2>
          <p className="mb-4 text-sm text-suave">Para compras a crédito y pagos sueltos. Los fijos de cada mes se crean solos desde «Gastos fijos».</p>
          <Formulario accion={guardarPago} boton="Agregar pago" reiniciar className="grid gap-3 sm:grid-cols-2">
            <Campo etiqueta="Qué se paga"><input className="entrada" name="nombre" required /></Campo>
            <Campo etiqueta="Tipo">
              <select className="entrada" name="tipo" defaultValue="proveedor">{TIPOS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
            </Campo>
            <Campo etiqueta="Vence"><input className="entrada" type="date" name="vence" required defaultValue={hoy} /></Campo>
            <Campo etiqueta="Monto" ayuda="Vacío si todavía no se sabe."><input className="entrada" name="monto" inputMode="decimal" /></Campo>
            <Campo etiqueta="Proveedor">
              <select className="entrada" name="proveedor" defaultValue=""><option value="">—</option>{(proveedores ?? []).map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}</select>
            </Campo>
            <Campo etiqueta="Sale de">
              <select className="entrada" name="cuenta" defaultValue=""><option value="">—</option>{(cuentas ?? []).map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select>
            </Campo>
            <Campo etiqueta="N° de documento"><input className="entrada" name="numero_documento" /></Campo>
            <Campo etiqueta="Detalle"><input className="entrada" name="detalle" /></Campo>
          </Formulario>
        </section>
      )}
    </div>
  )
}
