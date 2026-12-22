// Formatos de Perú: soles «S/ 1,234.56», fechas «dd/mm/aaaa», hora de Lima.

export const ZONA = 'America/Lima'

const soles = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const solesSinDecimales = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })

/** 1234.5 → «S/ 1,234.50»; −20 → «−S/ 20.00» */
export function formatoSoles(monto: number | string | null | undefined, decimales = true): string {
  if (monto === null || monto === undefined || monto === '') return '—'
  const n = Number(monto)
  const txt = (decimales ? soles : solesSinDecimales).format(Math.abs(n))
  return `${n < 0 ? '−' : ''}S/ ${txt}`
}

export function formatoDolares(monto: number | string | null | undefined): string {
  if (monto === null || monto === undefined || monto === '') return '—'
  return `US$ ${soles.format(Number(monto))}`
}

/** «2026-12-21» (como viene de Postgres) → «21/12/2026». No pasa por Date: sin líos de zona horaria. */
export function formatoFecha(iso: string | null | undefined): string {
  if (!iso) return '—'
  const [a, m, d] = iso.slice(0, 10).split('-')
  return `${d}/${m}/${a}`
}

/** «21/12/2026» → «2026-12-21». Devuelve null si no es una fecha válida. */
export function leerFecha(ddmmaaaa: string): string | null {
  const r = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(ddmmaaaa.trim())
  if (!r) return null
  const [, d, m, a] = r
  const iso = `${a}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`
  const f = new Date(`${iso}T12:00:00Z`)
  return f.getUTCDate() === Number(d) && f.getUTCMonth() + 1 === Number(m) ? iso : null
}

/** Fecha de hoy en Lima como «aaaa-mm-dd». */
export function hoyLima(ahora: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: ZONA }).format(ahora)
}

/** Fecha y hora en Lima: «21/12/2026 20:45». */
export function formatoFechaHora(ts: string | Date | null | undefined): string {
  if (!ts) return '—'
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('es-PE', {
      timeZone: ZONA, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
    }).formatToParts(new Date(ts)).map((x) => [x.type, x.value]),
  )
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'setiembre', 'octubre', 'noviembre', 'diciembre']

/** «2026-12-01» → «diciembre 2026»; con corto: «dic 2026». */
export function formatoMes(iso: string, corto = false): string {
  const [a, m] = iso.split('-')
  const nombre = MESES[Number(m) - 1]
  return `${corto ? nombre.slice(0, 3) : nombre} ${a}`
}
