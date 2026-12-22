import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { Campo, Formulario } from '@/components/formulario'
import { yo } from '@/lib/sesion'
import { entrar } from '../acciones-sesion'

export const metadata: Metadata = { title: 'Entrar · Lavandería Liz' }

export default async function Entrar() {
  if (await yo()) redirect('/')
  return (
    <main className="flex flex-1 items-center justify-center p-4">
      <div className="tarjeta w-full max-w-sm p-6">
        <p className="text-sm text-suave">JJ Servicios Liz E.I.R.L.</p>
        <h1 className="mt-1 mb-6 text-2xl font-semibold text-menu">Lavandería Liz · Finanzas</h1>
        <Formulario accion={entrar} boton="Entrar">
          <Campo etiqueta="Correo">
            <input className="entrada" name="email" type="email" autoComplete="username" inputMode="email" required />
          </Campo>
          <Campo etiqueta="Clave">
            <input className="entrada" name="clave" type="password" autoComplete="current-password" required />
          </Campo>
        </Formulario>
        <p className="mt-4 text-sm text-suave">¿Olvidaste tu clave? Pide a administración una clave temporal nueva.</p>
      </div>
    </main>
  )
}
