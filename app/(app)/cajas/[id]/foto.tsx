'use client'
import { clienteNavegador } from '@/lib/supabase/navegador'

/** Abre la foto del comprobante con un enlace temporal (el bucket es privado). */
export function FotoComprobante({ ruta }: { ruta: string }) {
  async function abrir() {
    const { data } = await clienteNavegador().storage.from('comprobantes').createSignedUrl(ruta, 300)
    if (data?.signedUrl) window.open(data.signedUrl, '_blank', 'noopener')
  }
  return <button type="button" onClick={abrir} className="text-xs text-acento underline">Ver foto</button>
}
