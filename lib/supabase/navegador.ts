'use client'
import { createBrowserClient } from '@supabase/ssr'

/** Cliente para componentes del navegador (p. ej. subir la foto del comprobante). Respeta RLS. */
export const clienteNavegador = () =>
  createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!)
