import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Encabezado } from '@/components/ui'
import { exigirSesion } from '@/lib/sesion'
import { conSesion } from '@/lib/supabase/servidor'
import { diasEntre, finMes, formatoFecha, formatoSoles, hoyLima, inicioMes, n } from '@/lib/formato'

export const metadata: Metadata = { title: 'Cajas · Lavandería Liz' }

const TIPO: Record<string, string> = { banco: 'Banco', caja_local: 'Caja de tienda', caja_chica: 'Caja chica' }

export default async function Cajas() {
  const u = await exigirSesion()
  if (u.rol === 'caja_chica') redirect(`/cajas/${u.cuenta_caja_chica}`)
  const db = await conSesion()
  const hoy = hoyLima()
  const mes = inicioMes(hoy)
  const [{ data: saldos }, { data: movsMes }, { data: arqueos }] = await Promise.all([
    db.from('v_saldos').select('*').order('orden'),
    db.from('v_movimientos_cuenta').select('cuenta_id, monto_signo').gte('fecha', mes).lte('fecha', finMes(mes)),
    db.from('arqueos').select('cuenta_id, fecha, diferencia').order('fecha', { ascending: false }),
  ])
  const cajasChicas = (saldos ?? []).filter((s) => s.tipo === 'caja_chica').map((s) => s.cuenta_id)
  const { data: movsCC } = cajasChicas.length
    ? await db.from('v_movimientos_cuenta').select('cuenta_id, fecha, tipo, monto_signo, comprobante').in('cuenta_id', cajasChicas)
    : { data: [] }

  const mesDe = (id: string) => {
    const m = (movsMes ?? []).filter((x) => x.cuenta_id === id)
    return { entro: m.filter((x) => n(x.monto_signo) > 0).reduce((a, x) => a + n(x.monto_signo), 0),
             salio: -m.filter((x) => n(x.monto_signo) < 0).reduce((a, x) => a + n(x.monto_signo), 0) }
  }
  const ultimoArqueo = (id: string) => (arqueos ?? []).find((a) => a.cuenta_id === id)
  const datosCC = (id: string) => {
    const m = (movsCC ?? []).filter((x) => x.cuenta_id === id)
    const entregas = m.filter((x) => x.tipo === 'traspaso' && n(x.monto_signo) > 0)
    const devoluciones = m.filter((x) => x.tipo === 'traspaso' && n(x.monto_signo) < 0)
    const gastos = m.filter((x) => x.tipo === 'egreso')
    const ultimaRendicion = [...devoluciones, ...gastos].map((x) => x.fecha).sort().at(-1)
    const primeraEntrega = entregas.map((x) => x.fecha).sort()[0]
    return {
      entregado: entregas.reduce((a, x) => a + n(x.monto_signo), 0),
      gastado: -gastos.reduce((a, x) => a + n(x.monto_signo), 0),
      sinComprobante: -gastos.filter((x) => !x.comprobante || x.comprobante === 'sin_comprobante').reduce((a, x) => a + n(x.monto_signo), 0),
      dias: ultimaRendicion ? diasEntre(ultimaRendicion, hoy) : primeraEntrega ? diasEntre(primeraEntrega, hoy) : null,
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <Encabezado antetitulo="Saldos al día de hoy" titulo="Cajas y cajas chicas">
        {u.rol === 'admin' && <Link className="boton-primario" href="/registrar?tipo=entrega">+ Entrega o traspaso</Link>}
      </Encabezado>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {(saldos ?? []).map((s) => {
          const m = mesDe(s.cuenta_id)
          const a = ultimoArqueo(s.cuenta_id)
          const cc = s.tipo === 'caja_chica' ? datosCC(s.cuenta_id) : null
          return (
            <article key={s.cuenta_id} className="tarjeta flex flex-col gap-3 p-5">
              <div>
                <p className="text-xs tracking-wide text-suave uppercase">{TIPO[s.tipo]}</p>
                <Link href={`/cajas/${s.cuenta_id}`} className="font-medium hover:underline">{s.nombre}</Link>
              </div>
              <div>
                <p className={`cifra font-titulo text-3xl font-semibold ${n(s.saldo) < 0 ? 'text-alerta' : ''}`}>{formatoSoles(s.saldo)}</p>
                <p className="text-xs text-suave">{cc ? 'Por rendir' : 'Saldo'}{s.saldo_por_confirmar ? ' · saldo inicial por confirmar' : ''}</p>
              </div>
              {cc ? (
                <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
                  <dt className="text-suave">Entregado</dt><dd className="num">{formatoSoles(cc.entregado)}</dd>
                  <dt className="text-suave">Gastado</dt><dd className="num">{formatoSoles(cc.gastado)}</dd>
                  <dt className="text-suave">Sin comprobante</dt><dd className={`num ${cc.sinComprobante > 0 ? 'text-alerta' : ''}`}>{formatoSoles(cc.sinComprobante)}</dd>
                  <dt className="text-suave">Días sin rendir</dt>
                  <dd className={`num ${cc.dias !== null && cc.dias > 7 && n(s.saldo) > 0 ? 'font-semibold text-alerta' : ''}`}>{cc.dias ?? '—'}</dd>
                </dl>
              ) : (
                <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
                  <dt className="text-suave">Entró este mes</dt><dd className="num">{formatoSoles(m.entro)}</dd>
                  <dt className="text-suave">Salió este mes</dt><dd className="num">{formatoSoles(m.salio)}</dd>
                  <dt className="text-suave">Último arqueo</dt>
                  <dd className="num">{a ? `${formatoFecha(a.fecha)}${n(a.diferencia) ? ` (${formatoSoles(a.diferencia)})` : ' ✓'}` : '—'}</dd>
                </dl>
              )}
              <div className="mt-auto flex flex-wrap gap-2 pt-1">
                {u.rol === 'admin' && cc && <Link className="boton-secundario flex-1" href={`/registrar?tipo=entrega&destino=${s.cuenta_id}`}>Entregar más</Link>}
                {u.rol === 'admin' && cc && <Link className="boton-secundario flex-1" href={`/registrar?tipo=entrega&origen=${s.cuenta_id}`}>Rendir / devolver</Link>}
                <Link className="boton-secundario flex-1" href={`/cajas/${s.cuenta_id}`}>{u.rol === 'admin' ? 'Movimientos y arqueo' : 'Movimientos'}</Link>
              </div>
            </article>
          )
        })}
      </div>
    </div>
  )
}
