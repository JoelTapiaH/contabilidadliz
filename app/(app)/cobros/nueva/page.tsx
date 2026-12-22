import type { Metadata } from 'next'
import Link from 'next/link'
import { Campo, Formulario } from '@/components/formulario'
import { exigirAdmin } from '@/lib/sesion'
import { conSesion } from '@/lib/supabase/servidor'
import { guardarCliente, guardarFactura } from '../../acciones'
import { CamposFactura } from '../campos-factura'

export const metadata: Metadata = { title: 'Nueva factura · Lavandería Liz' }

export default async function NuevaFactura() {
  await exigirAdmin()
  const db = await conSesion()
  const [{ data: clientes }, { data: lineas }] = await Promise.all([
    db.from('clientes').select('id, nombre').eq('activo', true).order('nombre'),
    db.from('lineas_negocio').select('codigo, nombre').order('orden'),
  ])
  return (
    <div className="flex max-w-3xl flex-col gap-5">
      <div>
        <Link href="/cobros" className="text-sm text-acento hover:underline">‹ Cobros</Link>
        <h1 className="mt-1 text-2xl font-semibold md:text-3xl">Nueva factura por cobrar</h1>
      </div>
      <section className="tarjeta p-5">
        <Formulario accion={guardarFactura} boton="Guardar factura" reiniciar>
          <CamposFactura clientes={clientes ?? []} lineas={lineas ?? []} />
        </Formulario>
      </section>
      <details className="tarjeta p-5">
        <summary className="cursor-pointer font-semibold">¿El cliente no está en la lista? Agregar cliente</summary>
        <Formulario accion={guardarCliente} boton="Agregar cliente" reiniciar className="mt-4 grid gap-3 sm:grid-cols-2">
          <Campo etiqueta="Nombre o razón social"><input className="entrada" name="nombre" required /></Campo>
          <Campo etiqueta="Tipo">
            <select className="entrada" name="tipo" defaultValue="b2b"><option value="mina">Mina</option><option value="b2b">Empresa</option><option value="b2c">Persona</option></select>
          </Campo>
          <Campo etiqueta="RUC o DNI"><input className="entrada" name="ruc_dni" inputMode="numeric" /></Campo>
          <Campo etiqueta="Plazo (días)"><input className="entrada" name="plazo_dias" inputMode="numeric" defaultValue="30" /></Campo>
          <Campo etiqueta="Detracción %"><input className="entrada" name="detraccion_pct" inputMode="decimal" defaultValue="0" /></Campo>
        </Formulario>
      </details>
    </div>
  )
}
