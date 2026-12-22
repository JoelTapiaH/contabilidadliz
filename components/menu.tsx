'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useState } from 'react'
import type { ItemMenu } from '@/lib/menu'

function Enlaces({ items, alElegir }: { items: ItemMenu[]; alElegir?: () => void }) {
  const ruta = usePathname()
  return (
    <ul className="flex flex-col gap-1">
      {items.map((i) => {
        const activo = i.href === '/' ? ruta === '/' : ruta.startsWith(i.href)
        if (!i.listo)
          return (
            <li key={i.texto} className="flex min-h-11 items-center justify-between rounded-lg px-3 text-white/45">
              {i.texto}
              <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] uppercase tracking-wide">pronto</span>
            </li>
          )
        return (
          <li key={i.texto}>
            <Link
              href={i.href}
              onClick={alElegir}
              className={`flex min-h-11 items-center rounded-lg px-3 ${activo ? 'bg-fondo font-semibold text-menu' : 'font-medium text-[#CFE4E5] hover:bg-[#145057] hover:text-white'}`}
            >
              {i.texto}
            </Link>
          </li>
        )
      })}
    </ul>
  )
}

/** Menú lateral en computadora; en el celular, barra superior con botón «Menú». */
export function Menu({ items, nombre, rol, salir }: {
  items: ItemMenu[]; nombre: string; rol: string; salir: () => Promise<void>
}) {
  const [abierto, setAbierto] = useState(false)
  const pie = (
    <div className="border-t border-white/10 pt-3 text-sm">
      <p className="px-3 font-medium text-white">{nombre}</p>
      <p className="px-3 text-white/60">{rol}</p>
      <div className="mt-2 flex flex-col">
        <Link href="/cuenta/clave" className="flex min-h-11 items-center rounded-lg px-3 text-white/80 hover:bg-white/10">Cambiar mi clave</Link>
        <form action={salir}>
          <button className="flex min-h-11 w-full items-center rounded-lg px-3 text-left text-white/80 hover:bg-white/10">Salir</button>
        </form>
      </div>
    </div>
  )
  const marca = (
    <div className="px-3">
      <p className="font-titulo text-lg font-semibold text-white">Lavandería Liz</p>
      <p className="text-xs text-white/60">Finanzas</p>
    </div>
  )
  return (
    <>
      {/* Computadora */}
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col gap-6 overflow-y-auto bg-menu p-3 md:flex">
        <div className="pt-3">{marca}</div>
        <nav className="flex-1"><Enlaces items={items} /></nav>
        {pie}
      </aside>
      {/* Celular */}
      <header className="sticky top-0 z-20 flex items-center justify-between bg-menu px-2 py-2 md:hidden">
        {marca}
        <button className="boton text-white" onClick={() => setAbierto(!abierto)} aria-expanded={abierto}>
          {abierto ? 'Cerrar' : 'Menú'}
        </button>
      </header>
      {abierto && (
        <div className="fixed inset-x-0 top-[60px] bottom-0 z-20 flex flex-col gap-4 overflow-y-auto bg-menu p-3 md:hidden">
          <nav><Enlaces items={items} alElegir={() => setAbierto(false)} /></nav>
          {pie}
        </div>
      )}
    </>
  )
}
