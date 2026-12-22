'use client'
import { startTransition, useActionState } from 'react'
import type { Estado } from '@/lib/tipos'

type Accion = (e: Estado, f: FormData) => Promise<Estado>

/** Formulario con mensaje de resultado. Conserva lo escrito cuando hay un error. */
export function Formulario({ accion, boton, children, className = 'flex flex-col gap-4', reiniciar = false, claseBoton = 'boton-primario' }: {
  accion: Accion; boton: string; children?: React.ReactNode; className?: string; reiniciar?: boolean; claseBoton?: string
}) {
  const [estado, enviar, enviando] = useActionState(accion, null)
  return (
    <form
      className={className}
      onSubmit={(e) => {
        e.preventDefault()
        const form = e.currentTarget
        const f = new FormData(form)
        startTransition(async () => {
          await enviar(f)
          if (reiniciar) form.reset()
        })
      }}
    >
      {children}
      <button className={`${claseBoton} disabled:opacity-60`} disabled={enviando}>
        {enviando ? 'Un momento…' : boton}
      </button>
      <div role="status" aria-live="polite">
        {!enviando && estado?.error && <p className="aviso-error">{estado.error}</p>}
        {!enviando && estado?.ok && (
          <div className="aviso-ok">
            <p>{estado.ok}</p>
            {estado.clave && (
              <p className="mt-2">
                Clave temporal: <strong className="cifra select-all rounded bg-white px-2 py-1 text-lg">{estado.clave}</strong>
                <br />
                <span className="text-sm">Cópiala ahora: no se vuelve a mostrar. Pásala por WhatsApp o en persona.</span>
              </p>
            )}
          </div>
        )}
      </div>
    </form>
  )
}

export function Campo({ etiqueta, ayuda, children }: { etiqueta: string; ayuda?: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-sm font-medium">
      {etiqueta}
      {children}
      {ayuda && <span className="text-xs font-normal text-suave">{ayuda}</span>}
    </label>
  )
}
