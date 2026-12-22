'use server'
import { redirect } from 'next/navigation'
import { conClaveServidor, conSesion, mensajeError } from '@/lib/supabase/servidor'
import type { Estado } from '@/lib/tipos'

const texto = (f: FormData, k: string) => String(f.get(k) ?? '').trim()

export async function entrar(_: Estado, f: FormData): Promise<Estado> {
  const db = await conSesion()
  const { data, error } = await db.auth.signInWithPassword({
    email: texto(f, 'email').toLowerCase(),
    password: String(f.get('clave') ?? ''),
  })
  if (error) {
    if (error.status === 400) return { error: 'El correo o la clave no coinciden.' }
    if (error.status === 429) return { error: 'Demasiados intentos. Espera unos minutos y vuelve a probar.' }
    return { error: mensajeError(error) }
  }
  const { data: p } = await db.from('perfiles').select('activo').eq('user_id', data.user.id).maybeSingle()
  if (!p?.activo) {
    await db.auth.signOut({ scope: 'local' })
    return { error: 'Este acceso no está activo. Pide a administración que lo revise.' }
  }
  redirect(data.user.app_metadata?.debe_cambiar_clave ? '/cuenta/clave' : '/')
}

export async function salir() {
  await (await conSesion()).auth.signOut({ scope: 'local' })
  redirect('/entrar')
}

export async function cambiarClave(_: Estado, f: FormData): Promise<Estado> {
  const db = await conSesion()
  const { data: { user } } = await db.auth.getUser()
  if (!user) redirect('/entrar')
  const clave = String(f.get('clave') ?? '')
  const repetir = String(f.get('repetir') ?? '')
  if (clave.length < 8) return { error: 'La clave debe tener al menos 8 caracteres.' }
  if (clave !== repetir) return { error: 'Las dos claves no son iguales.' }
  const { error } = await db.auth.updateUser({ password: clave })
  if (error) {
    if (error.code === 'same_password') return { error: 'La clave nueva debe ser distinta de la anterior.' }
    if (error.code === 'weak_password') return { error: 'Esa clave es muy fácil de adivinar. Prueba con otra.' }
    return { error: mensajeError(error) }
  }
  // Solo el servidor puede quitar la marca de «debe cambiar la clave».
  if (user.app_metadata?.debe_cambiar_clave) {
    await conClaveServidor().auth.admin.updateUserById(user.id, {
      app_metadata: { ...user.app_metadata, debe_cambiar_clave: false },
    })
    await db.auth.refreshSession()
  }
  redirect('/?clave=ok')
}
