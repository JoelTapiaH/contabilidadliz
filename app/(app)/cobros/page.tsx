import type { Metadata } from 'next'
import Link from 'next/link'
import { Formulario } from '@/components/formulario'
import { Cifra, Encabezado, Etiqueta, Vacio } from '@/components/ui'
import { exigirSesion } from '@/lib/sesion'
import { conSesion } from '@/lib/supabase/servidor'
import { formatoFecha, formatoSoles, n } from '@/lib/formato'
import { asignarCliente } from '../acciones'

export const metadata: Metadata = { title: 'Cobros a clientes · Lavandería Liz' }

const FILTROS = [['', 'Todos'], ['mina', 'Minas'], ['b2b', 'Empresas'], ['b2c', 'Personas']]

export default async function Cobros({ searchParams }: PageProps<'/cobros'>) {
  const u = await exigirSesion()
  const q = await searchParams
  const tipo = typeof q.tipo === 'string' ? q.tipo : ''
  const soloVencidas = q.vencidas === '1'
  const verPagadas = q.pagadas === '1'
  const db = await conSesion()
  const [{ data: todas }, { data: clientes }] = await Promise.all([
    db.from('v_facturas').select('*').order('vence'),
    db.from('clientes').select('id, nombre').eq('activo', true).neq('nombre', 'Por identificar').order('nombre'),
  ])
  const abiertas = (todas ?? []).filter((f) => n(f.saldo) > 0)
  const total = (t: string) => abiertas.filter((f) => f.cliente_tipo === t).reduce((a, f) => a + n(f.saldo), 0)
  const vencido = abiertas.filter((f) => f.estado === 'vencida').reduce((a, f) => a + n(f.saldo), 0)
  const lista = (verPagadas ? (todas ?? []) : abiertas)
    .filter((f) => !tipo || f.cliente_tipo === tipo)
    .filter((f) => !soloVencidas || f.estado === 'vencida')
  const enlace = (cambios: Record<string, string>) => {
    const p = new URLSearchParams({ ...(tipo && { tipo }), ...(soloVencidas && { vencidas: '1' }), ...(verPagadas && { pagadas: '1' }), ...cambios })
    for (const [k, v] of [...p]) if (!v) p.delete(k)
    return `/cobros${p.size ? `?${p}` : ''}`
  }

  return (
    <div className="flex flex-col gap-5">
      <Encabezado antetitulo={`${abiertas.length} facturas con saldo`} titulo="Cobros a clientes">
        {u.rol === 'admin' && <Link className="boton-primario" href="/cobros/nueva">+ Nueva factura</Link>}
      </Encabezado>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Cifra etiqueta="Minas" valor={formatoSoles(total('mina'), false)} />
        <Cifra etiqueta="Empresas" valor={formatoSoles(total('b2b'), false)} />
        <Cifra etiqueta="Personas y por identificar" valor={formatoSoles(total('b2c'), false)} />
        <Cifra etiqueta="Vencido" valor={formatoSoles(vencido, false)} tono={vencido ? 'alerta' : 'normal'} nota={vencido ? 'Llamar a cobrar' : 'Nada vencido'} />
      </div>

      <section className="tarjeta p-5">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          {FILTROS.map(([v, t]) => (
            <Link key={v} href={enlace({ tipo: v })} className={`boton ${tipo === v ? 'bg-acento text-white' : 'border border-linea bg-white'}`}>{t}</Link>
          ))}
          <Link href={enlace({ vencidas: soloVencidas ? '' : '1' })} className={`boton ${soloVencidas ? 'bg-alerta text-white' : 'border border-linea bg-white'}`}>Solo vencidas</Link>
          <Link href={enlace({ pagadas: verPagadas ? '' : '1' })} className="ml-auto text-sm text-acento underline">{verPagadas ? 'Ocultar pagadas y anuladas' : 'Ver también pagadas y anuladas'}</Link>
        </div>
        {!lista.length ? <Vacio>No hay facturas con estos filtros.</Vacio> : (
          <div className="overflow-x-auto">
            <table className="tabla min-w-[820px]">
              <thead><tr><th>Cliente</th><th>Factura</th><th>Emitida</th><th>Vence</th><th className="num">Monto</th><th className="num">Saldo</th><th>Estado</th><th></th></tr></thead>
              <tbody>
                {lista.map((f) => (
                  <tr key={f.id}>
                    <td className={f.sin_cliente ? 'text-alerta' : ''}>{f.sin_cliente ? 'Sin cliente' : f.cliente}</td>
                    <td><Link href={`/cobros/${f.id}`} className="text-acento hover:underline">{f.numero}</Link></td>
                    <td className="whitespace-nowrap">{formatoFecha(f.fecha_emision)}</td>
                    <td className="whitespace-nowrap">{formatoFecha(f.vence)}{n(f.dias_vencidos) > 0 && <span className="block text-xs text-alerta">{f.dias_vencidos} días vencida</span>}</td>
                    <td className="num">{formatoSoles(f.monto)}</td>
                    <td className="num font-semibold">{formatoSoles(f.saldo)}</td>
                    <td><Etiqueta texto={f.estado} /></td>
                    <td className="w-56">
                      {u.rol === 'admin' && n(f.saldo) > 0 && (f.sin_cliente ? (
                        <Formulario accion={asignarCliente} boton="Asignar" claseBoton="boton-secundario" className="flex gap-2">
                          <input type="hidden" name="factura" value={f.id} />
                          <select name="cliente" className="entrada min-w-0" required aria-label="Cliente">
                            <option value="">Cliente…</option>
                            {(clientes ?? []).map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
                          </select>
                        </Formulario>
                      ) : <Link className="boton-secundario w-full" href={`/cobros/${f.id}`}>Cobrar</Link>)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
