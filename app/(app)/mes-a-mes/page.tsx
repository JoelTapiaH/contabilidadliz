import type { Metadata } from 'next'
import Link from 'next/link'
import { Encabezado } from '@/components/ui'
import { exigirSesion } from '@/lib/sesion'
import { conSesion } from '@/lib/supabase/servidor'
import { formatoMes, formatoSoles } from '@/lib/formato'
import { armarMesAMes, type FilaTabla, type Vista } from '@/lib/mes-a-mes'

export const metadata: Metadata = { title: 'Mes a mes · Lavandería Liz' }

const formatear = (v: number | null, f: FilaTabla['formato']) =>
  v === null ? '—' : f === 'soles' ? formatoSoles(v, false) : f === 'pct' ? `${v.toFixed(0)}%` : Math.round(v).toLocaleString('en-US')

export default async function MesAMes({ searchParams }: PageProps<'/mes-a-mes'>) {
  await exigirSesion()
  const q = (await searchParams).vista
  const vista: Vista = q === 'empresa' || q === 'todo' ? q : 'tiendas'
  const { meses, filas, conclusiones } = await armarMesAMes(await conSesion(), vista)
  return (
    <div className="flex flex-col gap-5">
      <Encabezado antetitulo="Desde julio 2026" titulo="Mes a mes">
        <a className="boton-secundario" href={`/mes-a-mes/csv?vista=${vista}`}>Exportar a Excel (CSV)</a>
      </Encabezado>
      <div className="flex flex-wrap gap-2">
        {(['tiendas', 'empresa', 'todo'] as Vista[]).map((v) => (
          <Link key={v} href={`/mes-a-mes?vista=${v}`} className={`boton capitalize ${vista === v ? 'bg-acento text-white' : 'border border-linea bg-white'}`}>{v}</Link>
        ))}
      </div>
      {conclusiones.length > 0 && (
        <div className="grid gap-3 md:grid-cols-3">
          {conclusiones.map((c) => <p key={c} className="tarjeta p-4 text-sm">{c}</p>)}
        </div>
      )}
      <section className="tarjeta p-5">
        <div className="overflow-x-auto">
          <table className="tabla min-w-[760px]">
            <thead><tr><th className="sticky left-0 bg-white"></th>{meses.map((m) => <th key={m} className="num capitalize">{formatoMes(m, true)}</th>)}</tr></thead>
            <tbody>
              {filas.map((f, i) => {
                const cabecera = vista === 'todo' && (i === 0 || filas[i - 1].seccion !== f.seccion)
                return [
                  cabecera && <tr key={f.seccion}><th colSpan={meses.length + 1} className="bg-fondo text-xs tracking-wide text-suave uppercase">{f.seccion}</th></tr>,
                  <tr key={f.seccion + f.titulo} className={f.destacar ? 'font-semibold' : ''}>
                    <th className={`sticky left-0 bg-white font-normal whitespace-pre ${f.destacar ? 'font-semibold' : ''}`}>{f.titulo}</th>
                    {f.valores.map((v, i) => (
                      <td key={i} className={`num ${f.formato === 'pct' && v !== null && f.titulo.startsWith('Cambio') ? (v < 0 ? 'text-alerta' : 'text-acento') : ''}`}>{formatear(v, f.formato)}</td>
                    ))}
                  </tr>,
                ]
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-suave">El mes en curso va hasta el último cierre recibido. «Empresa» de jul–set viene del Excel del banco; desde diciembre, de lo registrado en el programa.</p>
      </section>
    </div>
  )
}
