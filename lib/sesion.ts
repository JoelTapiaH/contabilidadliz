import 'server-only'
import { redirect } from 'next/navigation'
import { cache } from 'react'
import { conSesion } from '@/lib/supabase/servidor'
import type { Perfil } from '@/lib/tipos'

export type Yo = Perfil & { email: string; debeCambiarClave: boolean }

/** Quién está conectado (una sola consulta por página). null si no hay sesión o no tiene perfil activo. */
export const yo = cache(async (): Promise<Yo | null> => {
  const db = await conSesion()
  const { data: { user } } = await db.auth.getUser()
  if (!user) return null
  const { data } = await db
    .from('perfiles')
    .select('user_id, nombre, rol, cuenta_caja_chica, activo')
    .eq('user_id', user.id)
    .maybeSingle()
  if (!data?.activo) return null
  return { ...(data as unknown as Perfil), email: user.email ?? '', debeCambiarClave: Boolean(user.app_metadata?.debe_cambiar_clave) }
})

/** Página para cualquier persona con acceso. */
export async function exigirSesion() {
  const u = await yo()
  if (!u) redirect('/entrar')
  if (u.debeCambiarClave) redirect('/cuenta/clave')
  return u
}

/** Página o acción solo para administración. */
export async function exigirAdmin() {
  const u = await exigirSesion()
  if (u.rol !== 'admin') redirect('/')
  return u
}
