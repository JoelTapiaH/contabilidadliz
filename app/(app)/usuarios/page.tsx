import type { Metadata } from 'next'
import { Campo, Formulario } from '@/components/formulario'
import { exigirAdmin } from '@/lib/sesion'
import { conClaveServidor } from '@/lib/supabase/servidor'
import { formatoFechaHora } from '@/lib/formato'
import { NOMBRE_ROL, type Perfil } from '@/lib/tipos'
import { SelectorRol } from './selector-rol'
import { cambiarActivo, crearAcceso, nuevaClave } from './acciones'

export const metadata: Metadata = { title: 'Usuarios · Lavandería Liz' }

export default async function Usuarios() {
  const admin = await exigirAdmin()
  const db = conClaveServidor() // solo después de comprobar que es admin
  const [{ data: perfiles }, { data: lista }, { data: cajas }] = await Promise.all([
    db.from('perfiles').select('user_id, nombre, rol, cuenta_caja_chica, activo').order('nombre'),
    db.auth.admin.listUsers({ perPage: 200 }),
    db.from('cuentas').select('id, nombre').eq('tipo', 'caja_chica').eq('activa', true).order('orden'),
  ])
  const usuarios = new Map((lista?.users ?? []).map((x) => [x.id, x]))
  const nombreCaja = new Map((cajas ?? []).map((c) => [c.id, c.nombre]))
  const cajasOcupadas = new Set((perfiles ?? []).filter((p) => p.activo).map((p) => p.cuenta_caja_chica))
  const cajasLibres = (cajas ?? []).filter((c) => !cajasOcupadas.has(c.id))

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold md:text-3xl">Usuarios</h1>
        <p className="mt-1 text-suave">Quién puede entrar al programa y qué puede hacer.</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <section className="flex flex-col gap-3">
          {(perfiles as unknown as Perfil[] | null)?.length ? null : <p className="tarjeta p-5 text-suave">Todavía no hay accesos.</p>}
          {(perfiles as unknown as Perfil[] | null)?.map((p) => {
            const u = usuarios.get(p.user_id)
            const pendiente = Boolean(u?.app_metadata?.debe_cambiar_clave)
            return (
              <article key={p.user_id} className={`tarjeta p-4 ${p.activo ? '' : 'opacity-60'}`}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-medium">
                      {p.nombre} {p.user_id === admin.user_id && <span className="text-sm text-suave">(tú)</span>}
                    </p>
                    <p className="text-sm text-suave">{u?.email}</p>
                  </div>
                  <div className="flex flex-wrap gap-1 text-xs">
                    <span className="rounded-full bg-acento/10 px-2 py-1 text-acento">{NOMBRE_ROL[p.rol]}</span>
                    {!p.activo && <span className="rounded-full bg-alerta/10 px-2 py-1 text-alerta">Desactivado</span>}
                    {p.activo && pendiente && <span className="rounded-full bg-ambar/20 px-2 py-1">Aún no cambia su clave temporal</span>}
                  </div>
                </div>
                <p className="mt-2 text-sm text-suave">
                  {p.cuenta_caja_chica && <>Caja: {nombreCaja.get(p.cuenta_caja_chica) ?? '—'} · </>}
                  {u?.last_sign_in_at ? `Último ingreso ${formatoFechaHora(u.last_sign_in_at)}` : 'Nunca ha entrado'}
                </p>
                {p.user_id !== admin.user_id && (
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    {p.activo && (
                      <Formulario accion={nuevaClave} boton="Nueva clave temporal" claseBoton="boton-secundario w-full" className="flex flex-col gap-2">
                        <input type="hidden" name="user_id" value={p.user_id} />
                      </Formulario>
                    )}
                    <Formulario accion={cambiarActivo} boton={p.activo ? 'Desactivar acceso' : 'Activar acceso'} claseBoton="boton-secundario w-full" className="flex flex-col gap-2">
                      <input type="hidden" name="user_id" value={p.user_id} />
                      <input type="hidden" name="activar" value={p.activo ? '0' : '1'} />
                    </Formulario>
                  </div>
                )}
              </article>
            )
          })}
        </section>

        <section className="tarjeta h-fit p-5">
          <h2 className="mb-1 text-lg font-semibold">Nuevo acceso</h2>
          <p className="mb-4 text-sm text-suave">
            Se crea con una clave temporal que le pasas a la persona. Al entrar por primera vez, elige la suya.
          </p>
          <Formulario accion={crearAcceso} boton="Crear acceso" reiniciar>
            <Campo etiqueta="Nombre">
              <input className="entrada" name="nombre" required minLength={2} maxLength={80} autoComplete="off" />
            </Campo>
            <Campo etiqueta="Correo">
              <input className="entrada" name="email" type="email" required autoComplete="off" inputMode="email" />
            </Campo>
            <SelectorRol cajas={cajasLibres} />
          </Formulario>
        </section>
      </div>
    </div>
  )
}
