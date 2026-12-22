import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { exigirSesion } from '@/lib/sesion'
import { conSesion } from '@/lib/supabase/servidor'
import { hoyLima } from '@/lib/formato'
import { FormRegistrar } from './form-registrar'

export const metadata: Metadata = { title: 'Registrar · Lavandería Liz' }

export default async function Registrar({ searchParams }: PageProps<'/registrar'>) {
  const u = await exigirSesion()
  if (u.rol === 'lectura') redirect('/')
  const q = await searchParams
  const db = await conSesion()
  const esAdmin = u.rol === 'admin'
  const [cuentas, categorias, lineas, clientes, facturas, proveedores] = await Promise.all([
    db.from('v_saldos').select('cuenta_id, nombre, tipo, saldo').order('orden'),
    db.from('categorias').select('codigo, nombre, tipo').eq('activa', true).order('orden'),
    db.from('lineas_negocio').select('codigo, nombre').order('orden'),
    esAdmin ? db.from('clientes').select('id, nombre').eq('activo', true).order('nombre') : Promise.resolve({ data: [] }),
    esAdmin ? db.from('v_facturas').select('id, numero, cliente_id, saldo').gt('saldo', 0).order('vence') : Promise.resolve({ data: [] }),
    db.from('proveedores').select('id, nombre').eq('activo', true).order('nombre'),
  ])
  const uno = (k: string) => (Array.isArray(q[k]) ? q[k]![0] : q[k]) as string | undefined
  return (
    <div className="mx-auto w-full max-w-md">
      <h1 className="text-2xl font-semibold">Registrar</h1>
      <p className="mb-4 text-sm text-suave">{u.nombre} · hoy {hoyLima().split('-').reverse().join('/')}</p>
      <FormRegistrar
        rol={u.rol}
        cajaPropia={u.cuenta_caja_chica}
        usuario={u.user_id}
        cuentas={cuentas.data ?? []}
        categorias={categorias.data ?? []}
        lineas={lineas.data ?? []}
        clientes={clientes.data ?? []}
        facturas={facturas.data ?? []}
        proveedores={proveedores.data ?? []}
        inicial={{ tipo: uno('tipo'), origen: uno('origen'), destino: uno('destino'), cliente: uno('cliente'), factura: uno('factura') }}
        hoy={hoyLima()}
      />
    </div>
  )
}
