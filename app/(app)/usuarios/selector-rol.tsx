'use client'
import { useState } from 'react'
import { Campo } from '@/components/formulario'

const AYUDA: Record<string, string> = {
  admin: 'Ve y edita todo, aprueba pagos, anula movimientos y crea accesos.',
  caja_chica: 'Solo registra los gastos de su caja chica y ve su saldo.',
  lectura: 'Ve todo, sin poder cambiar nada (por ejemplo, la dueña).',
}

/** Rol y, si es caja chica, qué caja le toca. */
export function SelectorRol({ cajas }: { cajas: { id: string; nombre: string }[] }) {
  const [rol, setRol] = useState('caja_chica')
  return (
    <>
      <Campo etiqueta="Rol" ayuda={AYUDA[rol]}>
        <select className="entrada" name="rol" value={rol} onChange={(e) => setRol(e.target.value)}>
          <option value="admin">Administración</option>
          <option value="caja_chica">Caja chica</option>
          <option value="lectura">Solo lectura</option>
        </select>
      </Campo>
      {rol === 'caja_chica' && (
        <Campo etiqueta="Su caja chica">
          <select className="entrada" name="caja" required defaultValue={cajas[0]?.id ?? 'nueva'}>
            {cajas.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
            <option value="nueva">Crear una caja chica nueva a su nombre</option>
          </select>
        </Campo>
      )}
    </>
  )
}
