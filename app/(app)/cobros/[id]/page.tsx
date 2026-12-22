import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Campo, Formulario } from '@/components/formulario'
import { Etiqueta, Seccion, Vacio } from '@/components/ui'
import { exigirSesion } from '@/lib/sesion'
import { conSesion } from '@/lib/supabase/servidor'
import { formatoFecha, formatoSoles, hoyLima, n } from '@/lib/formato'
import { anularFactura, asignarCliente, cobrarFactura, guardarFactura } from '../../acciones'
import { CamposFactura } from '../campos-factura'

export const metadata: Metadata = { title: 'Factura · Lavandería Liz' }

export default async function DetalleFactura({ params }: PageProps<'/cobros/[id]'>) {
  const u = await exigirSesion()
  const { id } = await params
  const db = await conSesion()
  const { data: f } = await db.from('v_facturas').select('*').eq('id', id).maybeSingle()
  if (!f) notFound()
  const [{ data: cobros }, { data: cuentas }, { data: clientes }, { data: lineas }, { data: det }] = await Promise.all([
    db.from('movimientos').select('id, fecha, monto, medio, anulado, cuentas!movimientos_cuenta_id_fkey(nombre)').eq('factura_id', id).order('fecha'),
    db.from('cuentas').select('id, nombre').eq('activa', true).order('orden'),
    db.from('clientes').select('id, nombre').eq('activo', true).order('nombre'),
    db.from('lineas_negocio').select('codigo, nombre').order('orden'),
    db.from('cuentas').select('id').eq('codigo', 'detracciones').eq('activa', true).maybeSingle(),
  ])
  const esAdmin = u.rol === 'admin'
  const bcp = (cuentas ?? []).find((c) => c.nombre === 'Banco BCP')?.id

  return (
    <div className="flex max-w-4xl flex-col gap-5">
      <div>
        <Link href="/cobros" className="text-sm text-acento hover:underline">‹ Cobros</Link>
        <h1 className="mt-1 text-2xl font-semibold md:text-3xl">Factura {f.numero}</h1>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-suave">
          <Etiqueta texto={f.estado} />
          <span>{f.sin_cliente ? 'Sin cliente asignado' : f.cliente}</span>
          <span>· emitida {formatoFecha(f.fecha_emision)} · vence {formatoFecha(f.vence)}</span>
          {n(f.dias_vencidos) > 0 && <span className="text-alerta">· {f.dias_vencidos} días vencida</span>}
        </div>
        {f.detalle && <p className="mt-2 text-sm">{f.detalle}</p>}
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="tarjeta p-5"><p className="text-sm text-suave">Monto</p><p className="cifra font-titulo text-2xl font-semibold">{formatoSoles(f.monto)}</p></div>
        <div className="tarjeta p-5"><p className="text-sm text-suave">Cobrado</p><p className="cifra font-titulo text-2xl font-semibold">{formatoSoles(f.cobrado)}</p></div>
        <div className="tarjeta p-5"><p className="text-sm text-suave">Saldo</p><p className="cifra font-titulo text-2xl font-semibold">{formatoSoles(f.saldo)}</p></div>
      </div>

      {esAdmin && n(f.saldo) > 0 && (f.sin_cliente ? (
        <Seccion titulo="Asignar cliente">
          <p className="mb-3 text-sm text-suave">La tienda no anotó a quién se facturó. Asigna el cliente para poder cobrarla.</p>
          <Formulario accion={asignarCliente} boton="Asignar cliente" className="flex flex-col gap-3 sm:flex-row">
            <input type="hidden" name="factura" value={f.id} />
            <select name="cliente" className="entrada" required aria-label="Cliente">
              <option value="">Elige el cliente</option>
              {(clientes ?? []).filter((c) => c.nombre !== 'Por identificar').map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
            </select>
          </Formulario>
        </Seccion>
      ) : (
        <Seccion titulo="Registrar cobro">
          <Formulario accion={cobrarFactura} boton="Registrar cobro" className="grid gap-3 sm:grid-cols-2">
            <input type="hidden" name="factura" value={f.id} />
            <Campo etiqueta="Monto cobrado"><input className="entrada" name="monto" inputMode="decimal" defaultValue={n(f.saldo).toFixed(2)} required /></Campo>
            <Campo etiqueta="Fecha"><input className="entrada" type="date" name="fecha" defaultValue={hoyLima()} max={hoyLima()} required /></Campo>
            <Campo etiqueta="Entra a">
              <select className="entrada" name="cuenta" defaultValue={bcp} required>
                {(cuentas ?? []).map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
              </select>
            </Campo>
            <Campo etiqueta="Medio">
              <select className="entrada" name="medio" defaultValue="transferencia">
                <option value="transferencia">Transferencia</option><option value="efectivo">Efectivo</option>
                <option value="yape_plin">Yape / Plin</option><option value="cheque">Cheque</option>
              </select>
            </Campo>
            {n(f.detraccion_pct) > 0 && (det ? (
              <label className="flex items-center gap-2 text-sm sm:col-span-2">
                <input type="checkbox" name="separar_detraccion" defaultChecked className="size-5" />
                Separar la detracción ({f.detraccion_pct}% = {formatoSoles((n(f.monto) * n(f.detraccion_pct)) / 100)}) a la cuenta de detracciones
              </label>
            ) : (
              <p className="text-sm text-suave sm:col-span-2">Esta factura tiene detracción de {f.detraccion_pct}%, pero la cuenta de detracciones aún no está activa: todo entra a la cuenta elegida.</p>
            ))}
          </Formulario>
        </Seccion>
      ))}

      <Seccion titulo="Cobros">
        {!cobros?.length ? <Vacio>Todavía no hay cobros.</Vacio> : (
          <table className="tabla">
            <thead><tr><th>Fecha</th><th>Cuenta</th><th>Medio</th><th className="num">Monto</th></tr></thead>
            <tbody>{cobros.map((c) => (
              <tr key={c.id} className={c.anulado ? 'text-suave line-through' : ''}>
                <td>{formatoFecha(c.fecha)}</td><td>{c.cuentas?.nombre}</td><td>{c.medio ?? '—'}</td><td className="num">{formatoSoles(c.monto)}</td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </Seccion>

      {esAdmin && !f.anulada && (
        <div className="grid gap-4 md:grid-cols-2">
          <details className="tarjeta p-5">
            <summary className="cursor-pointer font-semibold">Corregir datos (número real, cliente, fechas)</summary>
            <Formulario accion={guardarFactura} boton="Guardar cambios" className="mt-4 flex flex-col gap-3">
              <input type="hidden" name="id" value={f.id} />
              <CamposFactura clientes={clientes ?? []} lineas={lineas ?? []} f={f} />
            </Formulario>
          </details>
          {n(f.cobrado) === 0 && (
            <details className="tarjeta p-5">
              <summary className="cursor-pointer font-semibold text-alerta">Anular factura</summary>
              <Formulario accion={anularFactura} boton="Anular" claseBoton="boton-secundario text-alerta" className="mt-4 flex flex-col gap-3">
                <input type="hidden" name="factura" value={f.id} />
                <Campo etiqueta="Motivo"><input className="entrada" name="motivo" required minLength={3} /></Campo>
              </Formulario>
            </details>
          )}
        </div>
      )}
    </div>
  )
}
