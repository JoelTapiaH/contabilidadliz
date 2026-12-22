import type { Metadata } from 'next'
import Link from 'next/link'
import { Fragment } from 'react'
import { notFound } from 'next/navigation'
import { Etiqueta, Seccion, Vacio } from '@/components/ui'
import { exigirSesion } from '@/lib/sesion'
import { conSesion } from '@/lib/supabase/servidor'
import { diaSemana, formatoFecha, formatoSoles, n } from '@/lib/formato'
import { FormSalida } from './form-salida'

export const metadata: Metadata = { title: 'Cierre · Lavandería Liz' }

const TRAT: Record<string, string> = {
  gasto: 'Gasto', deposito_banco: 'Depósito al banco', factura_por_cobrar: 'Factura por cobrar',
  yape_tarjeta: 'Yape o tarjeta', dolares: 'Dólares',
}

export default async function DetalleCierre({ params }: PageProps<'/cierres/[id]'>) {
  const u = await exigirSesion()
  const { id } = await params
  const db = await conSesion()
  const { data: c } = await db.from('cierres').select('*').eq('id', id).maybeSingle()
  if (!c) notFound()
  const [{ data: salidas }, { data: ordenes }, { data: categorias }, { data: clientes }, { data: movs }] = await Promise.all([
    db.from('salidas_caja').select('*, categorias(nombre), clientes(nombre)').eq('cierre_id', id).eq('vigente', true).order('posicion'),
    db.from('cierre_ordenes').select('orden, cliente, efectivo, tarjeta').eq('cierre_id', id),
    db.from('categorias').select('codigo, nombre').eq('tipo', 'egreso').order('orden'),
    db.from('clientes').select('id, nombre').eq('activo', true).order('nombre'),
    db.from('movimientos').select('id').eq('cierre_id', id).eq('anulado', false),
  ])
  let pdf: string | null = null
  if (c.pdf_path) {
    const { data } = await db.storage.from('cierres-pdf').createSignedUrl(c.pdf_path, 600)
    pdf = data?.signedUrl ?? null
  }
  const filas: [string, unknown][] = [
    ['Saldo inicial', c.saldo_inicial], ['Efectivo', c.efectivo], ['Tarjeta', c.tarjeta], ['Cobranzas anteriores', c.cobranzas_anteriores],
    ['Salidas (egreso)', c.total_egreso], ['Liquidaciones', c.liquidaciones], ['Ajuste', c.ajuste], ['Saldo final en caja', c.saldo_final],
  ]

  return (
    <div className="flex flex-col gap-5">
      <div>
        <Link href={`/cierres?mes=${c.fecha.slice(0, 7)}-01`} className="text-sm text-acento hover:underline">‹ Cierres</Link>
        <h1 className="mt-1 text-2xl font-semibold capitalize md:text-3xl">{c.local} · {diaSemana(c.fecha)} {formatoFecha(c.fecha)}</h1>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-suave">
          <Etiqueta texto={c.cuadra ? 'cuadra' : 'no cuadra'} />
          <span>{c.fuente === 'importacion' ? 'Importado del archivo jul–dic' : `Recibido por correo${c.veces_recibido > 1 ? ` (${c.veces_recibido} veces)` : ''}`}</span>
          <span>· {movs?.length ?? 0} movimientos generados</span>
          {pdf && <a href={pdf} target="_blank" rel="noopener" className="text-acento underline">Ver PDF original</a>}
        </div>
        {!c.cuadra && (c.problemas_cuadre ?? []).map((p: string) => <p key={p} className="aviso-error mt-2">{p}</p>)}
      </div>

      <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
        <Seccion titulo="Resumen del día">
          <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1.5 text-sm">
            {filas.map(([k, v]) => (<Fragment key={k}><dt className="text-suave">{k}</dt><dd className="num">{formatoSoles(v as number)}</dd></Fragment>))}
            <dt className="text-suave">Órdenes pagadas</dt><dd className="num">{c.os_pagadas ?? '—'}</dd>
            <dt className="text-suave">Ticket</dt><dd className="num">{n(c.os_pagadas) ? formatoSoles((n(c.efectivo) + n(c.tarjeta)) / n(c.os_pagadas)) : '—'}</dd>
          </dl>
        </Seccion>
        <Seccion titulo={`Salidas de caja (${salidas?.length ?? 0})`}>
          {!salidas?.length ? <Vacio>Sin salidas este día.</Vacio> : (
            <ul className="flex flex-col divide-y divide-borde">
              {salidas.map((s) => (
                <li key={s.id} className="py-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p><b className="cifra">{formatoSoles(s.monto)}</b> · «{s.detalle || 'vacío'}»</p>
                    <div className="flex gap-1">
                      {s.clasificado_a_mano && <Etiqueta texto="corregido a mano" tono="pendiente" />}
                      {s.observacion && !s.aclarado && <Etiqueta texto="observado" />}
                      {s.aclarado && <Etiqueta texto="aclarado" tono="pagado" />}
                    </div>
                  </div>
                  <p className="text-sm text-suave">
                    {TRAT[s.tratamiento]}{s.categorias ? ` · ${s.categorias.nombre}` : ''}{s.clientes ? ` · ${s.clientes.nombre}` : ''}
                    {s.observacion ? ` · ${s.observacion}` : ''}{s.aclarado_nota ? ` · Aclarado: ${s.aclarado_nota}` : ''}
                  </p>
                  {u.rol === 'admin' && (
                    <FormSalida salida={{ id: s.id, tratamiento: s.tratamiento, categoria: s.categoria, cliente_id: s.cliente_id }}
                      categorias={categorias ?? []} clientes={clientes ?? []} />
                  )}
                </li>
              ))}
            </ul>
          )}
        </Seccion>
      </div>

      <Seccion titulo={`Órdenes cobradas (${ordenes?.length ?? 0})`}>
        {!ordenes?.length ? <Vacio>{c.fuente === 'importacion' ? 'Los cierres importados del archivo no traen el detalle de órdenes.' : 'Sin órdenes.'}</Vacio> : (
          <div className="overflow-x-auto"><table className="tabla">
            <thead><tr><th>Orden</th><th>Cliente</th><th className="num">Efectivo</th><th className="num">Tarjeta</th></tr></thead>
            <tbody>{ordenes.map((o, i) => (
              <tr key={i}><td>{o.orden}</td><td>{o.cliente}</td><td className="num">{n(o.efectivo) ? formatoSoles(o.efectivo) : ''}</td><td className="num">{n(o.tarjeta) ? formatoSoles(o.tarjeta) : ''}</td></tr>
            ))}</tbody>
          </table></div>
        )}
      </Seccion>
    </div>
  )
}
