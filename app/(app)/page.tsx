import { exigirSesion } from '@/lib/sesion'
import { conSesion } from '@/lib/supabase/servidor'
import { formatoFecha, formatoSoles } from '@/lib/formato'

type Saldo = {
  cuenta_id: string; nombre: string; tipo: string; responsable: string | null
  saldo: number; saldo_por_confirmar: boolean; ultimo_movimiento: string | null
}

const TIPO = { banco: 'Banco', caja_local: 'Caja de tienda', caja_chica: 'Caja chica' } as Record<string, string>

// Provisional: muestra los saldos mientras se construye «Resumen del mes» (paso 6).
export default async function Inicio({ searchParams }: PageProps<'/'>) {
  const u = await exigirSesion()
  const { clave } = await searchParams
  const db = await conSesion()
  const { data, error } = await db.from('v_saldos').select('*').order('orden')
  const saldos = (data ?? []) as Saldo[]

  return (
    <div className="flex flex-col gap-6">
      {clave === 'ok' && <p className="aviso-ok">Listo, tu clave quedó guardada.</p>}
      <div>
        <p className="text-sm text-suave">Hola, {u.nombre}</p>
        <h1 className="text-2xl font-semibold md:text-3xl">
          {u.rol === 'caja_chica' ? 'Tu caja chica' : 'Dónde está el dinero hoy'}
        </h1>
      </div>
      {error && <p className="aviso-error">No se pudieron leer los saldos. Recarga la página.</p>}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {saldos.map((s) => (
          <div key={s.cuenta_id} className="tarjeta p-5">
            <p className="text-xs uppercase tracking-wide text-suave">{TIPO[s.tipo]}</p>
            <p className="mt-1 font-medium">{s.nombre}</p>
            <p className={`cifra mt-3 font-titulo text-3xl font-semibold ${Number(s.saldo) < 0 ? 'text-alerta' : 'text-menu'}`}>
              {formatoSoles(s.saldo)}
            </p>
            <p className="mt-2 text-xs text-suave">
              {s.saldo_por_confirmar ? 'Saldo inicial por confirmar · ' : ''}
              {s.tipo === 'caja_chica' ? 'Por rendir · ' : ''}
              {s.ultimo_movimiento ? `Último movimiento ${formatoFecha(s.ultimo_movimiento)}` : 'Sin movimientos todavía'}
            </p>
          </div>
        ))}
      </div>
      <p className="text-sm text-suave">
        Las demás pantallas (marcadas «pronto» en el menú) se irán agregando en los próximos pasos.
      </p>
    </div>
  )
}
