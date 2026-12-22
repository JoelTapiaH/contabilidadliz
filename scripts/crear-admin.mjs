// Crea el primer acceso de administración (los siguientes se crean desde la pantalla «Usuarios»).
// Uso: node --env-file=.env.local scripts/crear-admin.mjs "correo@ejemplo.com" "Nombre"
import { randomInt } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'

const [email, nombre] = process.argv.slice(2)
if (!email || !nombre) {
  console.error('Uso: node --env-file=.env.local scripts/crear-admin.mjs "correo@ejemplo.com" "Nombre"')
  process.exit(1)
}
const letras = 'abcdefghjkmnpqrstuvwxyz23456789'
const bloque = () => Array.from({ length: 4 }, () => letras[randomInt(letras.length)]).join('')
const clave = `Liz-${bloque()}-${bloque()}`

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
})
const { data, error } = await db.auth.admin.createUser({
  email: email.toLowerCase(), password: clave, email_confirm: true,
  app_metadata: { debe_cambiar_clave: true }, user_metadata: { nombre },
})
if (error) { console.error('No se pudo crear el usuario:', error.message); process.exit(1) }
const { error: e2 } = await db.from('perfiles').insert({ user_id: data.user.id, nombre, rol: 'admin' })
if (e2) {
  await db.auth.admin.deleteUser(data.user.id)
  console.error('No se pudo crear el perfil:', e2.message); process.exit(1)
}
console.log(`\nAcceso de administración creado para ${nombre} (${email}).`)
console.log(`Clave temporal: ${clave}`)
console.log('Entra a https://contabilidadliz.vercel.app y el programa te pedirá cambiarla.\n')
