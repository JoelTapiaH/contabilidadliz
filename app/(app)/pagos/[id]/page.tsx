import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Campo, Formulario } from '@/components/formulario'
import { exigirAdmin } from '@/lib/sesion'
import { conSesion } from '@/lib/supabase/servidor'
import { formatoFecha, formatoSoles, hoyLima } from '@/lib/formato'
import { anularPago, pagar } from '../../acciones'

export const metadata: Metadata = { title: 'Pagar · Lavandería Liz' }

export default async function Pagar({ params }: PageProps<'/pagos/[id]'>) {
  await exigirAdmin()
  const { id } = await params
  const db = await conSesion()
  const { data: p } = await db.from('pagos_programados').select('*, gastos_fijos(categoria, tipo_monto, monto_usd), proveedores(nombre)').eq('id', id).maybeSingle()
  if (!p) notFound()
  const [{ data: cuentas }, { data: categorias }] = await Promise.all([
    db.from('cuentas').select('id, nombre').eq('activa', true).order('orden'),
    db.from('categorias').select('codigo, nombre').eq('tipo', 'egreso').order('orden'),
  ])
  const bcp = (cuentas ?? []).find((c) => c.nombre === 'Banco BCP')?.id
  const enDolares = p.gastos_fijos?.tipo_monto === 'fijo_usd'
  return (
    <div className="flex max-w-2xl flex-col gap-5">
      <div>
        <Link href="/pagos" className="text-sm text-acento hover:underline">‹ Pagos por hacer</Link>
        <h1 className="mt-1 text-2xl font-semibold md:text-3xl">{p.nombre}</h1>
        <p className="mt-1 text-sm text-suave">
          Vence {formatoFecha(p.vence)} · {p.monto ? `${p.monto_estimado ? 'aprox. ' : ''}${formatoSoles(p.monto)}` : 'monto por definir'}
          {p.proveedores ? ` · ${p.proveedores.nombre}` : ''}{p.detalle ? ` · ${p.detalle}` : ''}
        </p>
      </div>
      {p.estado !== 'pendiente' ? <p className="aviso-ok">Este pago ya está {p.estado}.</p> : (
        <section className="tarjeta p-5">
          <Formulario accion={pagar} boton="Registrar pago" className="grid gap-3 sm:grid-cols-2">
            <input type="hidden" name="pago" value={p.id} />
            <Campo etiqueta={p.monto_estimado ? 'Monto real pagado' : 'Monto pagado'} ayuda={p.monto_estimado ? 'Es un gasto variable: escribe lo que dice el recibo.' : undefined}>
              <input className="entrada" name="monto" inputMode="decimal" defaultValue={p.monto_estimado ? '' : p.monto} required autoFocus={p.monto_estimado} />
            </Campo>
            <Campo etiqueta="Fecha"><input className="entrada" type="date" name="fecha" defaultValue={hoyLima()} max={hoyLima()} required /></Campo>
            {enDolares && (
              <Campo etiqueta="Monto en dólares" ayuda="Se pagó en US$: el tipo de cambio se calcula solo.">
                <input className="entrada" name="monto_usd" inputMode="decimal" defaultValue={p.gastos_fijos?.monto_usd ?? ''} />
              </Campo>
            )}
            <Campo etiqueta="Sale de">
              <select className="entrada" name="cuenta" defaultValue={p.cuenta_id ?? bcp} required>
                {(cuentas ?? []).map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
              </select>
            </Campo>
            <Campo etiqueta="Categoría">
              <select className="entrada" name="categoria" defaultValue={p.gastos_fijos?.categoria ?? 'otros_egresos'}>
                {(categorias ?? []).map((c) => <option key={c.codigo} value={c.codigo}>{c.nombre}</option>)}
              </select>
            </Campo>
            <Campo etiqueta="Medio">
              <select className="entrada" name="medio" defaultValue="transferencia">
                <option value="transferencia">Transferencia</option><option value="efectivo">Efectivo</option><option value="cheque">Cheque</option><option value="yape_plin">Yape / Plin</option>
              </select>
            </Campo>
            <Campo etiqueta="Comprobante">
              <select className="entrada" name="comprobante" defaultValue="factura">
                <option value="factura">Factura</option><option value="boleta">Boleta</option><option value="recibo_honorarios">Recibo por honorarios</option>
                <option value="recibo_simple">Recibo simple</option><option value="ticket">Ticket</option><option value="sin_comprobante">Sin comprobante</option>
              </select>
            </Campo>
            <Campo etiqueta="N° de comprobante"><input className="entrada" name="comprobante_numero" /></Campo>
          </Formulario>
        </section>
      )}
      {p.estado === 'pendiente' && (
        <details className="tarjeta p-5">
          <summary className="cursor-pointer font-semibold">Este mes no corresponde pagarlo</summary>
          <Formulario accion={anularPago} boton="Quitar de la lista" claseBoton="boton-secundario" className="mt-4 flex flex-col gap-3">
            <input type="hidden" name="pago" value={p.id} />
            <Campo etiqueta="Motivo"><input className="entrada" name="motivo" required /></Campo>
          </Formulario>
        </details>
      )}
    </div>
  )
}
