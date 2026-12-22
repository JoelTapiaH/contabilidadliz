import { Campo } from '@/components/formulario'

type Item = { id?: string; codigo?: string; nombre: string }
/** Campos de una factura (nueva o para corregir número, cliente o fechas). */
export function CamposFactura({ clientes, lineas, f }: { clientes: Item[]; lineas: Item[]; f?: Record<string, unknown> }) {
  const v = (k: string) => (f?.[k] ?? '') as string
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo etiqueta="N° de factura"><input className="entrada" name="numero" defaultValue={v('numero')} required placeholder="F001-1234" /></Campo>
        <Campo etiqueta="Cliente">
          <select className="entrada" name="cliente" defaultValue={v('cliente_id')} required>
            <option value="">Elige</option>
            {clientes.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
          </select>
        </Campo>
        <Campo etiqueta="Monto (con IGV)"><input className="entrada" name="monto" inputMode="decimal" defaultValue={v('monto')} required /></Campo>
        <Campo etiqueta="Línea de negocio">
          <select className="entrada" name="linea" defaultValue={v('linea')}>
            <option value="">—</option>
            {lineas.map((l) => <option key={l.codigo} value={l.codigo}>{l.nombre}</option>)}
          </select>
        </Campo>
        <Campo etiqueta="Emitida"><input className="entrada" type="date" name="fecha_emision" defaultValue={v('fecha_emision')} required /></Campo>
        <Campo etiqueta="Vence" ayuda="Vacío: según el plazo del cliente."><input className="entrada" type="date" name="vence" defaultValue={v('vence')} /></Campo>
        <Campo etiqueta="Detracción %" ayuda="Vacío: la del cliente."><input className="entrada" name="detraccion_pct" inputMode="decimal" defaultValue={v('detraccion_pct')} /></Campo>
        <Campo etiqueta="Detalle"><input className="entrada" name="detalle" defaultValue={v('detalle')} /></Campo>
      </div>
    </>
  )
}
