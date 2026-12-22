'use client'
import { useState } from 'react'
import { Formulario } from '@/components/formulario'
import { corregirSalida } from '../../acciones'

const TRAT = [['gasto', 'Gasto'], ['deposito_banco', 'Depósito al banco'], ['factura_por_cobrar', 'Factura por cobrar'], ['yape_tarjeta', 'Yape o tarjeta'], ['dolares', 'Dólares']]

/** Corregir cómo se clasificó una salida; al guardar se regeneran los movimientos del día. */
export function FormSalida({ salida, categorias, clientes }: {
  salida: { id: string; tratamiento: string; categoria: string | null; cliente_id: string | null }
  categorias: { codigo: string; nombre: string }[]; clientes: { id: string; nombre: string }[]
}) {
  const [tratamiento, setTratamiento] = useState(salida.tratamiento)
  return (
    <details className="mt-1">
      <summary className="cursor-pointer text-sm text-acento">Corregir clasificación</summary>
      <Formulario accion={corregirSalida} boton="Guardar y regenerar" claseBoton="boton-secundario" className="mt-2 grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-start">
        <input type="hidden" name="id" value={salida.id} />
        <select className="entrada" name="tratamiento" value={tratamiento} onChange={(e) => setTratamiento(e.target.value)} aria-label="Tratamiento">
          {TRAT.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
        </select>
        {tratamiento === 'gasto' && (
          <select className="entrada" name="categoria" defaultValue={salida.categoria ?? ''} aria-label="Categoría">
            <option value="">Categoría</option>
            {categorias.map((c) => <option key={c.codigo} value={c.codigo}>{c.nombre}</option>)}
          </select>
        )}
        {tratamiento === 'factura_por_cobrar' && (
          <select className="entrada" name="cliente" defaultValue={salida.cliente_id ?? ''} aria-label="Cliente">
            <option value="">Por identificar</option>
            {clientes.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
          </select>
        )}
        {!['gasto', 'factura_por_cobrar'].includes(tratamiento) && <span />}
      </Formulario>
    </details>
  )
}
