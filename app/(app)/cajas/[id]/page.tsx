import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Campo, Formulario } from '@/components/formulario'
import { Encabezado, Etiqueta, SelectorMes, Vacio } from '@/components/ui'
import { exigirSesion } from '@/lib/sesion'
import { conSesion } from '@/lib/supabase/servidor'
import { finMes, formatoFecha, formatoFechaHora, formatoSoles, mesDeParametro, n } from '@/lib/formato'
import { anularMovimiento, registrarArqueo } from '../../acciones'
import { FotoComprobante } from './foto'

export const metadata: Metadata = { title: 'Movimientos de la cuenta · Lavandería Liz' }

export default async function DetalleCuenta({ params, searchParams }: PageProps<'/cajas/[id]'>) {
  const u = await exigirSesion()
  const { id } = await params
  const mes = mesDeParametro((await searchParams).mes)
  const db = await conSesion()
  const { data: cuenta } = await db.from('v_saldos').select('*').eq('cuenta_id', id).maybeSingle()
  if (!cuenta) notFound()
  const [{ data: movs }, { data: cuentas }, { data: categorias }, { data: arqueos }] = await Promise.all([
    db.from('movimientos')
      .select('id, fecha, tipo, monto, cuenta_id, cuenta_destino_id, categoria, detalle, comprobante, comprobante_numero, comprobante_foto, observado, anulado, motivo_anulacion, anulado_at, origen, created_at')
      .or(`cuenta_id.eq.${id},cuenta_destino_id.eq.${id}`)
      .gte('fecha', mes).lte('fecha', finMes(mes))
      .order('fecha', { ascending: false }).order('created_at', { ascending: false }),
    db.from('cuentas').select('id, nombre'),
    db.from('categorias').select('codigo, nombre'),
    db.from('arqueos').select('fecha, saldo_sistema, contado, diferencia, nota').eq('cuenta_id', id).order('fecha', { ascending: false }).limit(5),
  ])
  const nombreCuenta = new Map((cuentas ?? []).map((c) => [c.id, c.nombre]))
  const nombreCat = new Map((categorias ?? []).map((c) => [c.codigo, c.nombre]))
  const esAdmin = u.rol === 'admin'
  const vigentes = (movs ?? []).filter((m) => !m.anulado)
  const entra = (m: { tipo: string; cuenta_id: string }) => m.tipo === 'ingreso' || (m.tipo === 'traspaso' && m.cuenta_id !== id)
  const totalEntro = vigentes.filter(entra).reduce((a, m) => a + n(m.monto), 0)
  const totalSalio = vigentes.filter((m) => !entra(m)).reduce((a, m) => a + n(m.monto), 0)

  return (
    <div className="flex flex-col gap-6">
      <Encabezado antetitulo={cuenta.tipo === 'caja_chica' ? 'Caja chica' : 'Cuenta'} titulo={cuenta.nombre}>
        {u.rol !== 'lectura' && <Link className="boton-primario" href="/registrar">+ Registrar</Link>}
      </Encabezado>
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="tarjeta p-5">
          <p className="text-sm text-suave">{cuenta.tipo === 'caja_chica' ? 'Por rendir hoy' : 'Saldo hoy'}</p>
          <p className="cifra font-titulo text-3xl font-semibold">{formatoSoles(cuenta.saldo)}</p>
        </div>
        <div className="tarjeta p-5"><p className="text-sm text-suave">Entró en el mes</p><p className="cifra font-titulo text-2xl font-semibold">{formatoSoles(totalEntro)}</p></div>
        <div className="tarjeta p-5"><p className="text-sm text-suave">Salió en el mes</p><p className="cifra font-titulo text-2xl font-semibold">{formatoSoles(totalSalio)}</p></div>
      </div>

      <section className="tarjeta p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[17px] font-semibold">Movimientos</h2>
          <SelectorMes mes={mes} ruta={`/cajas/${id}`} />
        </div>
        {!movs?.length ? <Vacio>No hay movimientos en este mes.</Vacio> : (
          <div className="overflow-x-auto">
            <table className="tabla min-w-[720px]">
              <thead><tr><th>Fecha</th><th>Detalle</th><th>Categoría</th><th className="num">Entra</th><th className="num">Sale</th><th></th></tr></thead>
              <tbody>
                {movs.map((m) => {
                  const entrada = entra(m)
                  const contraparte = m.tipo === 'traspaso' ? nombreCuenta.get(entrada ? m.cuenta_id : m.cuenta_destino_id!) : null
                  return (
                    <tr key={m.id} className={m.anulado ? 'text-suave' : ''}>
                      <td className="whitespace-nowrap">{formatoFecha(m.fecha)}</td>
                      <td>
                        <span className={m.anulado ? 'line-through' : ''}>
                          {m.detalle ?? '—'}{contraparte ? ` · ${entrada ? 'desde' : 'a'} ${contraparte}` : ''}
                        </span>
                        <div className="mt-0.5 flex flex-wrap gap-1">
                          {m.observado && !m.anulado && <Etiqueta texto="observado" />}
                          {m.comprobante_numero && <span className="text-xs text-suave">{m.comprobante_numero}</span>}
                          {m.comprobante_foto && <FotoComprobante ruta={m.comprobante_foto} />}
                          {m.anulado && <span className="text-xs">Anulado {formatoFechaHora(m.anulado_at)}: {m.motivo_anulacion}</span>}
                        </div>
                      </td>
                      <td className="text-suave">{m.categoria ? nombreCat.get(m.categoria) : '—'}</td>
                      <td className={`num ${m.anulado ? 'line-through' : ''}`}>{entrada ? formatoSoles(m.monto) : ''}</td>
                      <td className={`num ${m.anulado ? 'line-through' : ''}`}>{entrada ? '' : formatoSoles(m.monto)}</td>
                      <td className="w-40">
                        {esAdmin && !m.anulado && (
                          <details>
                            <summary className="cursor-pointer text-sm text-acento">Anular</summary>
                            <Formulario accion={anularMovimiento} boton="Confirmar anulación" claseBoton="boton-secundario w-full text-alerta" className="mt-2 flex flex-col gap-2">
                              <input type="hidden" name="id" value={m.id} />
                              <input className="entrada" name="motivo" placeholder="Motivo" required minLength={3} />
                            </Formulario>
                          </details>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {esAdmin && (
        <div className="grid gap-4 md:grid-cols-2">
          <section className="tarjeta p-5" id="arqueo">
            <h2 className="mb-1 text-[17px] font-semibold">Arqueo</h2>
            <p className="mb-4 text-sm text-suave">
              Cuenta el dinero que hay físicamente. Si no coincide con {formatoSoles(cuenta.saldo)}, la diferencia se registra como sobrante o faltante.
            </p>
            <Formulario accion={registrarArqueo} boton="Guardar arqueo" reiniciar>
              <input type="hidden" name="cuenta" value={id} />
              <Campo etiqueta="Dinero contado"><input className="entrada" name="contado" inputMode="decimal" required placeholder="S/ 0.00" /></Campo>
              <Campo etiqueta="Nota (opcional)"><input className="entrada" name="nota" /></Campo>
            </Formulario>
          </section>
          <section className="tarjeta p-5">
            <h2 className="mb-3 text-[17px] font-semibold">Últimos arqueos</h2>
            {!arqueos?.length ? <Vacio>Todavía no hay arqueos.</Vacio> : (
              <table className="tabla">
                <thead><tr><th>Fecha</th><th className="num">Sistema</th><th className="num">Contado</th><th className="num">Diferencia</th></tr></thead>
                <tbody>{arqueos.map((a, i) => (
                  <tr key={i}><td>{formatoFecha(a.fecha)}</td><td className="num">{formatoSoles(a.saldo_sistema)}</td><td className="num">{formatoSoles(a.contado)}</td>
                    <td className={`num ${n(a.diferencia) < 0 ? 'text-alerta' : ''}`}>{formatoSoles(a.diferencia)}</td></tr>
                ))}</tbody>
              </table>
            )}
          </section>
        </div>
      )}
    </div>
  )
}
