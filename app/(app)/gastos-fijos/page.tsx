import type { Metadata } from 'next'
import Link from 'next/link'
import { Formulario } from '@/components/formulario'
import { Encabezado, Etiqueta, Seccion } from '@/components/ui'
import { exigirSesion } from '@/lib/sesion'
import { conSesion } from '@/lib/supabase/servidor'
import { formatoMes, formatoSoles, hoyLima, inicioMes, n, sumarMeses } from '@/lib/formato'
import { guardarGastoFijo } from '../acciones'
import { CamposGastoFijo } from './campos'

export const metadata: Metadata = { title: 'Gastos fijos · Lavandería Liz' }

const FREC: Record<string, string> = { mensual: 'Mensual', semanal: 'Semanal', anual: 'Anual', unico: 'Pago único', otra: 'Otra' }
const TIPO: Record<string, string> = { fijo: 'Fijo', fijo_usd: 'Fijo en US$', variable: 'Variable' }

export default async function GastosFijos() {
  const u = await exigirSesion()
  const db = await conSesion()
  const mesActual = inicioMes(hoyLima())
  const meses = [sumarMeses(mesActual, -2), sumarMeses(mesActual, -1), mesActual]
  const [{ data: gastos }, { data: pagados }, { data: tiendas }, cat, lin, cue, pro] = await Promise.all([
    db.from('gastos_fijos').select('*, cuentas(nombre)').order('activo', { ascending: false }).order('monto', { ascending: false, nullsFirst: false }),
    db.from('movimientos').select('fecha, monto, pagos_programados!inner(gasto_fijo_id)').eq('anulado', false).gte('fecha', meses[0]),
    db.from('v_mes_gastos_categoria').select('mes, local, categoria_nombre, monto').gte('mes', meses[0]).in('categoria', ['gas', 'alimentacion', 'vigilancia', 'cable_internet']),
    db.from('categorias').select('codigo, nombre').eq('tipo', 'egreso').order('orden'),
    db.from('lineas_negocio').select('codigo, nombre').order('orden'),
    db.from('cuentas').select('id, nombre').eq('activa', true).order('orden'),
    db.from('proveedores').select('id, nombre').eq('activo', true).order('nombre'),
  ])
  const pagadoEn = (id: string, mes: string) => (pagados ?? [])
    .filter((m) => m.pagos_programados?.gasto_fijo_id === id && m.fecha.slice(0, 7) === mes.slice(0, 7))
    .reduce((a, m) => a + n(m.monto), 0)
  const tiendaEn = (cat: string, local: string, mes: string) => (tiendas ?? [])
    .filter((t) => t.categoria_nombre === cat && t.local === local && t.mes === mes).reduce((a, t) => a + n(t.monto), 0)
  const filasTienda = [...new Set((tiendas ?? []).map((t) => `${t.categoria_nombre}|${t.local}`))].sort()

  return (
    <div className="flex flex-col gap-5">
      <Encabezado antetitulo="Plantillas: cada mes se crean los pagos por hacer" titulo="Gastos fijos">
        {u.rol === 'admin' && <a className="boton-primario" href="#nuevo">+ Nuevo gasto fijo</a>}
      </Encabezado>
      <section className="tarjeta p-5">
        <div className="overflow-x-auto">
          <table className="tabla min-w-[900px]">
            <thead><tr><th>Gasto</th><th>Frecuencia</th><th className="num">Día</th><th className="num">Monto habitual</th><th>Tipo</th><th>Sale de</th>
              {meses.map((m) => <th key={m} className="num capitalize">{formatoMes(m, true)}</th>)}</tr></thead>
            <tbody>
              {(gastos ?? []).map((g) => (
                <tr key={g.id} className={g.activo ? '' : 'text-suave'}>
                  <td>
                    {u.rol === 'admin' ? <Link href={`/gastos-fijos/${g.id}`} className="font-medium text-acento hover:underline">{g.nombre}</Link> : <span className="font-medium">{g.nombre}</span>}
                    <div className="mt-0.5 flex flex-wrap gap-1">
                      {g.por_confirmar && <Etiqueta texto="por confirmar" tono="observado" />}
                      {!g.activo && <Etiqueta texto="inactivo" tono="anulado" />}
                    </div>
                    {g.nota && <span className="block text-xs text-suave">{g.nota}</span>}
                  </td>
                  <td>{FREC[g.frecuencia]}</td>
                  <td className="num">{g.dia_pago ? (g.dia_pago === 31 ? 'fin de mes' : g.dia_pago) : '—'}</td>
                  <td className="num">{g.monto ? `${g.tipo_monto !== 'fijo' ? '≈ ' : ''}${formatoSoles(g.monto, false)}` : '—'}{g.monto_usd ? <span className="block text-xs text-suave">US$ {g.monto_usd}</span> : null}</td>
                  <td>{TIPO[g.tipo_monto]}</td>
                  <td>{g.cuentas?.nombre ?? '—'}</td>
                  {meses.map((m) => { const v = pagadoEn(g.id, m); return <td key={m} className="num">{v ? formatoSoles(v, false) : '—'}</td> })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-suave">Las columnas de los meses muestran lo pagado desde el programa. Lo de jul–set 2026 está en la nota de cada gasto.</p>
      </section>

      <Seccion titulo="Gastos que salen de la caja de las tiendas (se comparan cada mes)">
        <div className="overflow-x-auto">
          <table className="tabla min-w-[560px]">
            <thead><tr><th>Gasto</th><th>Local</th>{meses.map((m) => <th key={m} className="num capitalize">{formatoMes(m, true)}</th>)}</tr></thead>
            <tbody>{filasTienda.map((k) => { const [c, l] = k.split('|'); return (
              <tr key={k}><td>{c}</td><td>{l}</td>{meses.map((m) => <td key={m} className="num">{formatoSoles(tiendaEn(c, l, m), false)}</td>)}</tr>
            ) })}</tbody>
          </table>
        </div>
      </Seccion>

      {u.rol === 'admin' && (
        <section id="nuevo" className="tarjeta p-5">
          <h2 className="mb-4 text-[17px] font-semibold">Nuevo gasto fijo</h2>
          <Formulario accion={guardarGastoFijo} boton="Agregar" reiniciar>
            <CamposGastoFijo categorias={cat.data ?? []} lineas={lin.data ?? []} cuentas={cue.data ?? []} proveedores={pro.data ?? []} />
          </Formulario>
        </section>
      )}
    </div>
  )
}
