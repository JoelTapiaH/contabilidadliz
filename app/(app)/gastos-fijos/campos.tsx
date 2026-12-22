import { Campo } from '@/components/formulario'

type Item = { id?: string; codigo?: string; nombre: string }
const FRECUENCIAS = [['mensual', 'Mensual'], ['semanal', 'Semanal'], ['anual', 'Anual'], ['unico', 'Pago único'], ['otra', 'Otra']]
const TIPOS = [['sueldos', 'Sueldos y AFP'], ['banco', 'Banco'], ['proveedor', 'Proveedor'], ['alquiler', 'Alquiler'], ['servicios', 'Servicios'], ['impuestos', 'Impuestos'], ['otro', 'Otro']]

export function CamposGastoFijo({ g, categorias, lineas, cuentas, proveedores }: {
  g?: Record<string, unknown>; categorias: Item[]; lineas: Item[]; cuentas: Item[]; proveedores: Item[]
}) {
  const v = (k: string) => (g?.[k] ?? '') as string
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Campo etiqueta="Nombre"><input className="entrada" name="nombre" defaultValue={v('nombre')} required /></Campo>
      <Campo etiqueta="Tipo de pago">
        <select className="entrada" name="tipo_pago" defaultValue={v('tipo_pago') || 'otro'}>{TIPOS.map(([a, b]) => <option key={a} value={a}>{b}</option>)}</select>
      </Campo>
      <Campo etiqueta="Frecuencia" ayuda="Solo los mensuales se programan solos cada mes.">
        <select className="entrada" name="frecuencia" defaultValue={v('frecuencia') || 'mensual'}>{FRECUENCIAS.map(([a, b]) => <option key={a} value={a}>{b}</option>)}</select>
      </Campo>
      <Campo etiqueta="Día de pago" ayuda="Vacío: último día del mes."><input className="entrada" name="dia_pago" inputMode="numeric" defaultValue={v('dia_pago')} /></Campo>
      <Campo etiqueta="Tipo de monto">
        <select className="entrada" name="tipo_monto" defaultValue={v('tipo_monto') || 'fijo'}>
          <option value="fijo">Fijo en soles</option><option value="fijo_usd">Fijo en dólares</option><option value="variable">Variable</option>
        </select>
      </Campo>
      <Campo etiqueta="Monto habitual (S/)"><input className="entrada" name="monto" inputMode="decimal" defaultValue={v('monto')} /></Campo>
      <Campo etiqueta="Monto en US$ (si es en dólares)"><input className="entrada" name="monto_usd" inputMode="decimal" defaultValue={v('monto_usd')} /></Campo>
      <Campo etiqueta="Sale de">
        <select className="entrada" name="cuenta" defaultValue={v('cuenta_id')}><option value="">—</option>{cuentas.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select>
      </Campo>
      <Campo etiqueta="Categoría">
        <select className="entrada" name="categoria" defaultValue={v('categoria')}><option value="">—</option>{categorias.map((c) => <option key={c.codigo} value={c.codigo}>{c.nombre}</option>)}</select>
      </Campo>
      <Campo etiqueta="Línea">
        <select className="entrada" name="linea" defaultValue={v('linea')}><option value="">—</option>{lineas.map((c) => <option key={c.codigo} value={c.codigo}>{c.nombre}</option>)}</select>
      </Campo>
      <Campo etiqueta="Proveedor">
        <select className="entrada" name="proveedor" defaultValue={v('proveedor_id')}><option value="">—</option>{proveedores.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select>
      </Campo>
      <Campo etiqueta="Nota"><input className="entrada" name="nota" defaultValue={v('nota')} /></Campo>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="por_confirmar" defaultChecked={Boolean(g?.por_confirmar)} className="size-5" /> Por confirmar con el cliente</label>
      <label className="flex items-center gap-2 text-sm">
        <input type="hidden" name="activo" value="off" />
        <input type="checkbox" name="activo" value="on" defaultChecked={g ? Boolean(g.activo) : true} className="size-5" /> Activo
      </label>
    </div>
  )
}
