import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { Campo, Formulario } from '@/components/formulario'
import { yo } from '@/lib/sesion'
import { cambiarClave, salir } from '../../acciones-sesion'

export const metadata: Metadata = { title: 'Cambiar clave · Lavandería Liz' }

export default async function CambiarClave() {
  const u = await yo()
  if (!u) redirect('/entrar')
  return (
    <main className="flex flex-1 items-center justify-center p-4">
      <div className="tarjeta w-full max-w-sm p-6">
        <h1 className="text-2xl font-semibold text-menu">Elige tu clave</h1>
        <p className="mt-2 mb-6 text-sm text-suave">
          {u.debeCambiarClave
            ? `Hola, ${u.nombre}. Entraste con una clave temporal: crea una tuya para seguir.`
            : 'Escribe tu nueva clave dos veces.'}
        </p>
        <Formulario accion={cambiarClave} boton="Guardar clave">
          <Campo etiqueta="Clave nueva" ayuda="Al menos 8 caracteres.">
            <input className="entrada" name="clave" type="password" autoComplete="new-password" minLength={8} required />
          </Campo>
          <Campo etiqueta="Repite la clave">
            <input className="entrada" name="repetir" type="password" autoComplete="new-password" minLength={8} required />
          </Campo>
        </Formulario>
        <form action={salir} className="mt-4">
          <button className="text-sm text-suave underline">Salir</button>
        </form>
      </div>
    </main>
  )
}
