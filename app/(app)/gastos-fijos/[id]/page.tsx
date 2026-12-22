import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Formulario } from '@/components/formulario'
import { exigirAdmin } from '@/lib/sesion'
import { conSesion } from '@/lib/supabase/servidor'
import { guardarGastoFijo } from '../../acciones'
import { CamposGastoFijo } from '../campos'

export const metadata: Metadata = { title: 'Gasto fijo · Lavandería Liz' }

export default async function EditarGastoFijo({ params }: PageProps<'/gastos-fijos/[id]'>) {
  await exigirAdmin()
  const { id } = await params
  const db = await conSesion()
  const { data: g } = await db.from('gastos_fijos').select('*').eq('id', id).maybeSingle()
  if (!g) notFound()
  const [cat, lin, cue, pro] = await Promise.all([
    db.from('categorias').select('codigo, nombre').eq('tipo', 'egreso').order('orden'),
    db.from('lineas_negocio').select('codigo, nombre').order('orden'),
    db.from('cuentas').select('id, nombre').eq('activa', true).order('orden'),
    db.from('proveedores').select('id, nombre').eq('activo', true).order('nombre'),
  ])
  return (
    <div className="flex max-w-3xl flex-col gap-5">
      <div>
        <Link href="/gastos-fijos" className="text-sm text-acento hover:underline">‹ Gastos fijos</Link>
        <h1 className="mt-1 text-2xl font-semibold md:text-3xl">{g.nombre}</h1>
        <p className="mt-1 text-sm text-suave">Los cambios valen para los próximos meses; los pagos ya creados no cambian.</p>
      </div>
      <section className="tarjeta p-5">
        <Formulario accion={guardarGastoFijo} boton="Guardar cambios">
          <input type="hidden" name="id" value={g.id} />
          <CamposGastoFijo g={g} categorias={cat.data ?? []} lineas={lin.data ?? []} cuentas={cue.data ?? []} proveedores={pro.data ?? []} />
        </Formulario>
      </section>
    </div>
  )
}
