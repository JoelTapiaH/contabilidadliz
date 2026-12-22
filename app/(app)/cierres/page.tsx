import type { Metadata } from 'next'
import Link from 'next/link'
import { Campo, Formulario } from '@/components/formulario'
import { Encabezado, Etiqueta, Seccion, SelectorMes, Vacio } from '@/components/ui'
import { exigirSesion } from '@/lib/sesion'
import { conSesion } from '@/lib/supabase/servidor'
import { diaSemana, finMes, formatoFecha, formatoFechaHora, formatoSoles, mesDeParametro, n } from '@/lib/formato'
import { marcarAclarado } from '../acciones'

export const metadata: Metadata = { title: 'Cierres de tiendas · Lavandería Liz' }
const LOCALES = ['La Mar', 'Bolívar']

export default async function Cierres({ searchParams }: PageProps<'/cierres'>) {
  const u = await exigirSesion()
  const mes = mesDeParametro((await searchParams).mes)
  const db = await conSesion()
  const [{ data: cierres }, { data: ultimos }, { data: porAclarar }] = await Promise.all([
    db.from('cierres').select('id, fecha, local, efectivo, tarjeta, total_egreso, saldo_final, os_pagadas, cuadra, fuente, veces_recibido')
      .gte('fecha', mes).lte('fecha', finMes(mes)).order('fecha', { ascending: false }),
    db.from('cierres').select('fecha, local, fuente, created_at, updated_at, cuadra').order('fecha', { ascending: false }).limit(6),
    db.from('salidas_caja').select('id, cierre_id, fecha, local, detalle, monto, categoria, tratamiento, observacion, categorias(nombre)')
      .eq('vigente', true).eq('aclarado', false).not('observacion', 'is', null).order('fecha', { ascending: false }).limit(60),
  ])
  const dias = [...new Set((cierres ?? []).map((c) => c.fecha))]
  const de = (f: string, l: string) => (cierres ?? []).find((c) => c.fecha === f && c.local === l)

  return (
    <div className="flex flex-col gap-5">
      <Encabezado antetitulo="Llegan cada noche por correo" titulo="Cierres de tiendas">
        <button className="boton-secundario opacity-60" disabled title="Se activa al conectar Gmail (paso 5)">Leer correos ahora</button>
      </Encabezado>

      <div className="grid gap-4 sm:grid-cols-2">
        {LOCALES.map((l) => {
          const c = (ultimos ?? []).find((x) => x.local === l)
          return (
            <div key={l} className="tarjeta p-5">
              <p className="text-sm text-suave">Último cierre · {l}</p>
              {c ? (
                <>
                  <p className="font-titulo text-2xl font-semibold capitalize">{diaSemana(c.fecha)} {formatoFecha(c.fecha)}</p>
                  <p className="mt-1 text-[13px] text-suave">
                    {c.fuente === 'importacion' ? 'Importado del archivo' : `Recibido ${formatoFechaHora(c.updated_at ?? c.created_at)}`}
                    {' · '}{c.cuadra ? 'cuadra' : 'no cuadra'}
                  </p>
                </>
              ) : <p className="text-suave">Todavía no hay cierres.</p>}
            </div>
          )
        })}
      </div>

      <Seccion titulo="Por día" accion={<SelectorMes mes={mes} ruta="/cierres" />}>
        {!dias.length ? <Vacio>No hay cierres en este mes.</Vacio> : (
          <div className="overflow-x-auto">
            <table className="tabla min-w-[760px]">
              <thead>
                <tr><th rowSpan={2}>Día</th>{LOCALES.map((l) => <th key={l} colSpan={4} className="text-center">{l}</th>)}</tr>
                <tr>{LOCALES.map((l) => ['Venta', 'Salidas', 'En caja', 'Órd.'].map((t) => <th key={l + t} className="num">{t}</th>))}</tr>
              </thead>
              <tbody>
                {dias.map((f) => (
                  <tr key={f}>
                    <td className="whitespace-nowrap capitalize">{diaSemana(f).slice(0, 3)} {formatoFecha(f).slice(0, 5)}</td>
                    {LOCALES.map((l) => {
                      const c = de(f, l)
                      if (!c) return <td key={l} colSpan={4} className="text-center text-suave">{diaSemana(f) === 'domingo' ? 'cerrado' : 'no llegó'}</td>
                      return [
                        <td key={l + 'v'} className="num"><Link className="text-acento hover:underline" href={`/cierres/${c.id}`}>{formatoSoles(n(c.efectivo) + n(c.tarjeta))}</Link></td>,
                        <td key={l + 's'} className="num">{formatoSoles(c.total_egreso)}</td>,
                        <td key={l + 'c'} className="num">{formatoSoles(c.saldo_final)}</td>,
                        <td key={l + 'o'} className="num">{c.os_pagadas ?? '—'} {!c.cuadra && <Etiqueta texto="no cuadra" />}</td>,
                      ]
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Seccion>

      <section id="por-aclarar" className="tarjeta p-5">
        <h2 className="text-[17px] font-semibold">Por aclarar con la tienda</h2>
        <p className="mb-3 text-sm text-suave">Salidas sin detalle, montos altos o pagos a personas. Pregunta a la tienda y márcalas como aclaradas.</p>
        {!porAclarar?.length ? <Vacio>Nada por aclarar.</Vacio> : (
          <ul className="flex flex-col divide-y divide-borde">
            {porAclarar.map((s) => (
              <li key={s.id} className="grid gap-2 py-3 md:grid-cols-[1fr_auto]">
                <div>
                  <p className="font-medium">
                    {formatoSoles(s.monto)} · «{s.detalle || 'vacío'}» <span className="font-normal text-suave">· {s.local}, {formatoFecha(s.fecha)}</span>
                  </p>
                  <p className="text-sm text-suave">{s.categorias?.nombre ?? s.tratamiento} · {s.observacion}</p>
                  <Link href={`/cierres/${s.cierre_id}`} className="text-sm text-acento hover:underline">Ver el cierre y corregir</Link>
                </div>
                {u.rol === 'admin' && (
                  <Formulario accion={marcarAclarado} boton="Marcar como aclarado" claseBoton="boton-secundario" className="flex flex-col gap-2 md:w-72">
                    <input type="hidden" name="id" value={s.id} />
                    <Campo etiqueta="Qué dijo la tienda (opcional)"><input className="entrada" name="nota" /></Campo>
                  </Formulario>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
