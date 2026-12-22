'use server'
import { randomInt } from 'node:crypto'
import { revalidatePath } from 'next/cache'
import { exigirAdmin } from '@/lib/sesion'
import { conClaveServidor, mensajeError } from '@/lib/supabase/servidor'
import { hoyLima } from '@/lib/formato'
import type { Estado, Rol } from '@/lib/tipos'

const texto = (f: FormData, k: string) => String(f.get(k) ?? '').trim()
const ROLES: Rol[] = ['admin', 'caja_chica', 'lectura']
const BANEO_INDEFINIDO = '876000h' // 100 años

/** Clave temporal fácil de dictar: «Liz-7k3m-q9tp» (sin letras que se confundan: 0/o, 1/l). */
function claveTemporal() {
  const letras = 'abcdefghjkmnpqrstuvwxyz23456789'
  const bloque = () => Array.from({ length: 4 }, () => letras[randomInt(letras.length)]).join('')
  return `Liz-${bloque()}-${bloque()}`
}

const codigoCaja = (nombre: string) =>
  'cc_' + nombre.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 30)

export async function crearAcceso(_: Estado, f: FormData): Promise<Estado> {
  const admin = await exigirAdmin()
  const nombre = texto(f, 'nombre').replace(/\s+/g, ' ')
  const email = texto(f, 'email').toLowerCase()
  const rol = texto(f, 'rol') as Rol
  const caja = texto(f, 'caja')

  if (nombre.length < 2) return { error: 'Escribe el nombre.' }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'Revisa el correo.' }
  if (!ROLES.includes(rol)) return { error: 'Elige el rol.' }
  if (rol === 'caja_chica' && !caja) return { error: 'Elige la caja chica de esta persona.' }

  const db = conClaveServidor()

  // 1. El usuario, con clave temporal
  const clave = claveTemporal()
  const { data: creado, error: e1 } = await db.auth.admin.createUser({
    email, password: clave, email_confirm: true,
    app_metadata: { debe_cambiar_clave: true }, user_metadata: { nombre },
  })
  if (e1) {
    if (e1.code === 'email_exists' || e1.status === 422) return { error: 'Ya existe un acceso con ese correo.' }
    return { error: mensajeError(e1) }
  }

  // 2. La caja chica (existente o nueva). Si falla, se deshace el usuario.
  let cuentaCajaChica: string | null = null
  if (rol === 'caja_chica') {
    if (caja === 'nueva') {
      const { data, error } = await db.from('cuentas').insert({
        codigo: codigoCaja(nombre), nombre: `Caja chica ${nombre}`, tipo: 'caja_chica', responsable: nombre,
        saldo_inicial: 0, fecha_saldo_inicial: hoyLima(), orden: 50, created_by: admin.user_id,
      }).select('id').single()
      if (error) {
        await db.auth.admin.deleteUser(creado.user.id)
        return { error: error.code === '23505' ? 'Ya existe una caja chica con ese nombre. Elígela de la lista.' : mensajeError(error) }
      }
      cuentaCajaChica = data.id
    } else {
      cuentaCajaChica = caja
    }
  }

  // 3. Su perfil y rol. Si falla, se deshace el usuario para no dejarlo a medias.
  const { error: e2 } = await db.from('perfiles').insert({
    user_id: creado.user.id, nombre, rol, cuenta_caja_chica: cuentaCajaChica, created_by: admin.user_id,
  })
  if (e2) {
    await db.auth.admin.deleteUser(creado.user.id)
    return { error: mensajeError(e2) }
  }

  revalidatePath('/usuarios')
  return { ok: `Acceso creado para ${nombre} (${email}). Que entre a contabilidadliz.vercel.app con su correo y esta clave; el programa le pedirá cambiarla.`, clave }
}

export async function nuevaClave(_: Estado, f: FormData): Promise<Estado> {
  await exigirAdmin()
  const id = texto(f, 'user_id')
  const clave = claveTemporal()
  const db = conClaveServidor()
  const { data: actual } = await db.auth.admin.getUserById(id)
  const { error } = await db.auth.admin.updateUserById(id, {
    password: clave, app_metadata: { ...(actual.user?.app_metadata ?? {}), debe_cambiar_clave: true },
  })
  if (error) return { error: mensajeError(error) }
  return { ok: 'Nueva clave temporal lista.', clave }
}

export async function cambiarActivo(_: Estado, f: FormData): Promise<Estado> {
  const admin = await exigirAdmin()
  const id = texto(f, 'user_id')
  const activar = texto(f, 'activar') === '1'
  if (id === admin.user_id) return { error: 'No puedes desactivar tu propio acceso.' }
  const db = conClaveServidor()
  const { error: e1 } = await db.auth.admin.updateUserById(id, { ban_duration: activar ? 'none' : BANEO_INDEFINIDO })
  if (e1) return { error: mensajeError(e1) }
  const { error: e2 } = await db.from('perfiles').update({ activo: activar, updated_by: admin.user_id }).eq('user_id', id)
  if (e2) return { error: mensajeError(e2) }
  revalidatePath('/usuarios')
  return { ok: activar ? 'Acceso activado.' : 'Acceso desactivado: ya no puede entrar.' }
}
