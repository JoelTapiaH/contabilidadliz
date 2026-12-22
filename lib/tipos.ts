export type Rol = 'admin' | 'caja_chica' | 'lectura'

export type Perfil = {
  user_id: string
  nombre: string
  rol: Rol
  cuenta_caja_chica: string | null
  activo: boolean
}

/** Resultado de una acción de formulario: mensaje de error o de éxito. */
export type Estado = { error?: string; ok?: string; clave?: string } | null

export const NOMBRE_ROL: Record<Rol, string> = {
  admin: 'Administración',
  caja_chica: 'Caja chica',
  lectura: 'Solo lectura',
}
