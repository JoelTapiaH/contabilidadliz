import Link from 'next/link'
import { formatoMes, formatoSoles } from '@/lib/formato'

export function Encabezado({ antetitulo, titulo, children }: { antetitulo?: string; titulo: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        {antetitulo && <p className="text-sm text-suave">{antetitulo}</p>}
        <h1 className="mt-1 text-2xl leading-tight font-semibold md:text-[34px]">{titulo}</h1>
      </div>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </div>
  )
}

export function Cifra({ etiqueta, valor, nota, tono = 'normal' }: {
  etiqueta: string; valor: string; nota?: React.ReactNode; tono?: 'normal' | 'bien' | 'alerta'
}) {
  const color = tono === 'bien' ? 'text-acento font-semibold' : tono === 'alerta' ? 'text-alerta font-semibold' : 'text-suave'
  return (
    <div className="tarjeta p-5">
      <p className="text-sm text-suave">{etiqueta}</p>
      <p className="cifra my-1.5 font-titulo text-[28px] leading-tight font-semibold">{valor}</p>
      {nota && <p className={`text-[13px] ${color}`}>{nota}</p>}
    </div>
  )
}

export function Seccion({ titulo, children, accion, className = '' }: {
  titulo: string; children: React.ReactNode; accion?: React.ReactNode; className?: string
}) {
  return (
    <section className={`tarjeta p-5 ${className}`}>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-[17px] font-semibold">{titulo}</h2>
        {accion}
      </div>
      {children}
    </section>
  )
}

/** Barras horizontales: etiqueta · barra · monto. */
export function Barras({ filas, max }: { filas: { etiqueta: string; valor: number; alerta?: boolean }[]; max?: number }) {
  const tope = max ?? Math.max(1, ...filas.map((f) => f.valor))
  if (!filas.length) return <p className="text-sm text-suave">Sin datos.</p>
  return (
    <div className="flex flex-col gap-2 text-sm">
      {filas.map((f) => (
        <div key={f.etiqueta} className="grid grid-cols-[9.5em_minmax(0,1fr)_6em] items-center gap-2.5">
          <span className="truncate">{f.etiqueta}</span>
          <div className="h-2.5 rounded-sm bg-fondo">
            <div className={`h-2.5 rounded-sm ${f.alerta ? 'bg-alerta' : 'bg-acento'}`} style={{ width: `${Math.max(1, (100 * f.valor) / tope)}%` }} />
          </div>
          <span className="num">{formatoSoles(f.valor, false)}</span>
        </div>
      ))}
    </div>
  )
}

const ESTADOS: Record<string, string> = {
  pendiente: 'bg-fondo text-texto',
  parcial: 'bg-ambar/20 text-[#5E3E00]',
  vencida: 'bg-alerta/10 text-alerta',
  atrasado: 'bg-alerta/10 text-alerta',
  pagada: 'bg-acento/10 text-acento',
  pagado: 'bg-acento/10 text-acento',
  anulada: 'bg-fondo text-suave line-through',
  anulado: 'bg-fondo text-suave line-through',
  cuadra: 'bg-acento/10 text-acento',
  'no cuadra': 'bg-alerta/10 text-alerta',
  observado: 'bg-ambar/20 text-[#5E3E00]',
}
export function Etiqueta({ texto, tono }: { texto: string; tono?: string }) {
  return <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ${ESTADOS[tono ?? texto] ?? 'bg-fondo'}`}>{texto}</span>
}

/** Aviso que lleva a otra pantalla (para «Requiere atención»). */
export function Aviso({ href, titulo, detalle, tono = 'gris' }: { href: string; titulo: string; detalle?: string; tono?: 'rojo' | 'ambar' | 'gris' }) {
  const colores = { rojo: 'bg-[#FBE9E7] text-[#7A1C15]', ambar: 'bg-[#FCF1DA] text-[#5E3E00]', gris: 'bg-[#EEF3F4] text-texto' }[tono]
  return (
    <Link href={href} className={`block rounded-lg px-3.5 py-3 hover:brightness-95 ${colores}`}>
      <b className="block text-sm">{titulo}</b>
      {detalle && <span className="text-[13px]">{detalle}</span>}
    </Link>
  )
}

/** «‹ noviembre 2026 · diciembre 2026 › » con enlaces que cambian ?mes= */
export function SelectorMes({ mes, ruta, extra = '' }: { mes: string; ruta: string; extra?: string }) {
  const [a, m] = mes.split('-').map(Number)
  const mover = (d: number) => {
    const f = new Date(Date.UTC(a, m - 1 + d, 1))
    return `${f.getUTCFullYear()}-${String(f.getUTCMonth() + 1).padStart(2, '0')}-01`
  }
  return (
    <div className="flex items-center gap-1">
      <Link className="boton-secundario" href={`${ruta}?mes=${mover(-1)}${extra}`} aria-label="Mes anterior">‹</Link>
      <span className="min-w-36 text-center font-medium capitalize">{formatoMes(mes)}</span>
      <Link className="boton-secundario" href={`${ruta}?mes=${mover(1)}${extra}`} aria-label="Mes siguiente">›</Link>
    </div>
  )
}

export function Vacio({ children }: { children: React.ReactNode }) {
  return <p className="rounded-lg bg-fondo px-4 py-6 text-center text-sm text-suave">{children}</p>
}
