import 'server-only'
import { createServerClient } from '@supabase/ssr'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { cookies } from 'next/headers'
import { env } from '@/lib/env'

/*
 * Cliente con consultas sin tipos generados. La librería intenta deducir el tipo de cada
 * .select('…') y con muchas consultas TypeScript tarda minutos; así cada fila es `any`.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
/** Una fila cualquiera; `data` sirve como lista (select) o como fila (single). */
export type Fila = Record<string, any>
type Respuesta = { data: any[] & Fila; error: { code?: string; message: string } | null; count: number | null }
type Consulta = { [metodo: string]: (...args: any[]) => Consulta } & PromiseLike<Respuesta>
/* eslint-enable @typescript-eslint/no-explicit-any */
export type Db = Omit<SupabaseClient, 'from' | 'rpc'> & {
  from: (tabla: string) => Consulta
  rpc: (funcion: string, args?: Record<string, unknown>) => Consulta
}

/** Actúa con los permisos (RLS) de quien inició sesión. Para páginas y acciones del servidor. */
export async function conSesion(): Promise<Db> {
  const jar = await cookies()
  return createServerClient(env('NEXT_PUBLIC_SUPABASE_URL'), env('NEXT_PUBLIC_SUPABASE_ANON_KEY'), {
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (lista) => {
        // Una página no puede escribir cookies; el proxy renueva la sesión.
        try {
          lista.forEach(({ name, value, options }) => jar.set(name, value, options))
        } catch {}
      },
    },
  }) as unknown as Db
}

/**
 * Salta los permisos (service_role). Solo para procesos del servidor:
 * cron de correos, importación, respaldos e invitación de usuarios.
 * Nunca usarlo para responder a lo que pide un usuario sin revisar su rol.
 */
export const conClaveServidor = () =>
  createClient(env('NEXT_PUBLIC_SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  }) as unknown as Db

/** Las reglas de la base responden con P0001 y un texto listo para mostrar. */
export function mensajeError(e: { code?: string; message: string }) {
  if (e.code === 'P0001') return e.message
  if (e.code === '42501') return 'No tienes permiso para hacer esto.'
  console.error('[finanzas-liz]', e.code, e.message)
  return 'No se pudo completar. Revisa la conexión e inténtalo otra vez.'
}
