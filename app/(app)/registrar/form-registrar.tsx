'use client'
import { useState } from 'react'
import { Campo, Formulario } from '@/components/formulario'
import { clienteNavegador } from '@/lib/supabase/navegador'
import { formatoSoles } from '@/lib/formato'
import { registrarMovimiento } from '../acciones'

type Cuenta = { cuenta_id: string; nombre: string; tipo: string; saldo: number }
type Opcion = { codigo: string; nombre: string; tipo?: string }
type Item = { id: string; nombre: string }
type Factura = { id: string; numero: string; cliente_id: string; saldo: number }
type Tipo = 'ingreso' | 'gasto' | 'entrega'

const COMPROBANTES = [
  ['boleta', 'Boleta'], ['factura', 'Factura'], ['ticket', 'Ticket'], ['recibo_honorarios', 'Recibo por honorarios'],
  ['recibo_simple', 'Recibo simple'], ['sin_comprobante', 'Sin comprobante'],
]
const MEDIOS = [['efectivo', 'Efectivo'], ['transferencia', 'Transferencia'], ['yape_plin', 'Yape / Plin'], ['tarjeta', 'Tarjeta'], ['dolares', 'Dólares'], ['cheque', 'Cheque']]

export function FormRegistrar(p: {
  rol: string; cajaPropia: string | null; usuario: string; cuentas: Cuenta[]; categorias: Opcion[]; lineas: Opcion[]
  clientes: Item[]; facturas: Factura[]; proveedores: Item[]; hoy: string
  inicial: { tipo?: string; origen?: string; destino?: string; cliente?: string; factura?: string }
}) {
  const soloGasto = p.rol === 'caja_chica'
  const facturaInicial = p.facturas.find((f) => f.id === p.inicial.factura)
  const [tipo, setTipo] = useState<Tipo>(soloGasto ? 'gasto' : ((p.inicial.tipo as Tipo) ?? (facturaInicial ? 'ingreso' : 'gasto')))
  const [cuenta, setCuenta] = useState(p.cajaPropia ?? p.inicial.origen ?? '')
  const [cliente, setCliente] = useState(p.inicial.cliente ?? facturaInicial?.cliente_id ?? '')
  const [factura, setFactura] = useState(facturaInicial?.id ?? '')
  const [comprobante, setComprobante] = useState('boleta')
  const [foto, setFoto] = useState<string>('')
  const [subiendo, setSubiendo] = useState(false)
  const [errorFoto, setErrorFoto] = useState('')

  const tipoBd = tipo === 'gasto' ? 'egreso' : tipo === 'entrega' ? 'traspaso' : 'ingreso'
  const categorias = p.categorias.filter((c) => c.tipo === tipoBd)
  const facturasCliente = p.facturas.filter((f) => f.cliente_id === cliente)
  const saldo = p.cuentas.find((c) => c.cuenta_id === cuenta)

  async function subirFoto(archivo: File | undefined) {
    if (!archivo) return
    setErrorFoto(''); setSubiendo(true)
    const ext = (archivo.name.split('.').pop() || 'jpg').toLowerCase()
    const ruta = `${p.usuario}/${p.hoy}-${crypto.randomUUID().slice(0, 8)}.${ext}`
    const { error } = await clienteNavegador().storage.from('comprobantes').upload(ruta, archivo, { contentType: archivo.type })
    setSubiendo(false)
    if (error) { setErrorFoto('No se pudo subir la foto. Prueba otra vez.'); return }
    setFoto(ruta)
  }

  return (
    <Formulario accion={registrarMovimiento} boton={subiendo ? 'Subiendo foto…' : 'Guardar'} reiniciar className="flex flex-col gap-3">
      <input type="hidden" name="tipo" value={tipo} />
      <input type="hidden" name="foto" value={foto} />
      {!soloGasto && (
        <div role="group" aria-label="Tipo" className="grid grid-cols-3 overflow-hidden rounded-[10px] border border-linea bg-white">
          {(['ingreso', 'gasto', 'entrega'] as Tipo[]).map((t, i) => (
            <button key={t} type="button" aria-pressed={tipo === t} onClick={() => setTipo(t)}
              className={`min-h-11 text-sm font-semibold capitalize ${i ? 'border-l border-linea' : ''} ${tipo === t ? 'bg-acento text-white' : 'bg-white'}`}>
              {t}
            </button>
          ))}
        </div>
      )}
      <Campo etiqueta="Monto">
        <input className="entrada min-h-14 font-titulo text-2xl font-semibold" name="monto" inputMode="decimal" placeholder="S/ 0.00" required autoComplete="off" />
      </Campo>
      <div className="grid grid-cols-2 gap-2.5">
        <Campo etiqueta="Fecha">
          <input className="entrada" type="date" name="fecha" defaultValue={p.hoy} max={p.hoy} required />
        </Campo>
        {tipo !== 'entrega' && (
          <Campo etiqueta="Medio">
            <select className="entrada" name="medio" defaultValue={tipo === 'ingreso' ? 'transferencia' : 'efectivo'}>
              {MEDIOS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
            </select>
          </Campo>
        )}
      </div>
      {!soloGasto && (
        <Campo etiqueta={tipo === 'ingreso' ? 'Entra a' : 'Sale de'}>
          <select className="entrada" name="cuenta" value={cuenta} onChange={(e) => setCuenta(e.target.value)} required>
            <option value="">Elige la cuenta</option>
            {p.cuentas.map((c) => <option key={c.cuenta_id} value={c.cuenta_id}>{c.nombre}</option>)}
          </select>
        </Campo>
      )}
      {tipo === 'entrega' && (
        <Campo etiqueta="Entra a">
          <select className="entrada" name="destino" defaultValue={p.inicial.destino ?? ''} required>
            <option value="">Elige la cuenta</option>
            {p.cuentas.filter((c) => c.cuenta_id !== cuenta).map((c) => <option key={c.cuenta_id} value={c.cuenta_id}>{c.nombre}</option>)}
          </select>
        </Campo>
      )}
      {tipo === 'ingreso' && (
        <>
          <Campo etiqueta="Cliente">
            <select className="entrada" name="cliente" value={cliente} onChange={(e) => { setCliente(e.target.value); setFactura('') }}>
              <option value="">Sin cliente</option>
              {p.clientes.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
            </select>
          </Campo>
          {facturasCliente.length > 0 && (
            <Campo etiqueta="Aplicar a factura" ayuda="Este cliente tiene facturas pendientes.">
              <select className="entrada" name="factura" value={factura} onChange={(e) => setFactura(e.target.value)}>
                <option value="">No aplicar</option>
                {facturasCliente.map((f) => <option key={f.id} value={f.id}>{f.numero} · saldo {formatoSoles(f.saldo)}</option>)}
              </select>
            </Campo>
          )}
        </>
      )}
      {!(tipo === 'ingreso' && factura) && (
        <div className="grid grid-cols-2 gap-2.5">
          <Campo etiqueta="Categoría">
            <select className="entrada" name="categoria" required key={tipo}
              defaultValue={tipo === 'entrega' ? (p.inicial.destino ? 'entrega_caja_chica' : p.inicial.origen ? 'rendicion_caja_chica' : '') : ''}>
              <option value="">Elige</option>
              {categorias.map((c) => <option key={c.codigo} value={c.codigo}>{c.nombre}</option>)}
            </select>
          </Campo>
          {tipo !== 'entrega' && (
            <Campo etiqueta="Local o línea">
              <select className="entrada" name="linea" defaultValue="">
                <option value="">General</option>
                {p.lineas.map((l) => <option key={l.codigo} value={l.codigo}>{l.nombre}</option>)}
              </select>
            </Campo>
          )}
        </div>
      )}
      {tipo === 'gasto' && p.proveedores.length > 0 && (
        <Campo etiqueta="Proveedor (opcional)">
          <select className="entrada" name="proveedor" defaultValue="">
            <option value="">—</option>
            {p.proveedores.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}
          </select>
        </Campo>
      )}
      {tipo !== 'entrega' && (
        <div className="grid grid-cols-2 gap-2.5">
          <Campo etiqueta="Comprobante">
            <select className="entrada" name="comprobante" value={comprobante} onChange={(e) => setComprobante(e.target.value)}>
              {COMPROBANTES.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
            </select>
          </Campo>
          <Campo etiqueta="N°">
            <input className="entrada" name="comprobante_numero" disabled={comprobante === 'sin_comprobante'} placeholder="B001-4521" autoComplete="off" />
          </Campo>
        </div>
      )}
      {tipo !== 'entrega' && (
        <label className="flex min-h-20 cursor-pointer flex-col items-center justify-center rounded-[10px] border-[1.5px] border-dashed border-[#9FB3B6] bg-white px-3 text-center text-sm text-suave">
          {foto ? '✓ Foto del comprobante lista (toca para cambiarla)' : subiendo ? 'Subiendo…' : 'Foto del comprobante (toca para tomarla o elegirla)'}
          <input type="file" accept="image/*,application/pdf" capture="environment" className="sr-only" onChange={(e) => subirFoto(e.target.files?.[0])} />
        </label>
      )}
      {errorFoto && <p className="aviso-error">{errorFoto}</p>}
      <Campo etiqueta="Detalle">
        <input className="entrada" name="detalle" placeholder="Qué se compró o por qué" autoComplete="off" />
      </Campo>
      {saldo && (
        <p className="text-center text-[13px] text-suave">
          {saldo.tipo === 'caja_chica' ? 'Por rendir en ' : 'Saldo de '}{saldo.nombre}: <b className="text-texto">{formatoSoles(saldo.saldo)}</b>
        </p>
      )}
    </Formulario>
  )
}
