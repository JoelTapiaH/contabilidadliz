import { yo } from '@/lib/sesion'
import { conSesion } from '@/lib/supabase/servidor'
import { armarMesAMes, type Vista } from '@/lib/mes-a-mes'

/** Descarga «Mes a mes» como CSV (Excel lo abre directo; separador «;» y decimales con punto). */
export async function GET(req: Request) {
  if (!(await yo())) return new Response('Sin sesión', { status: 401 })
  const q = new URL(req.url).searchParams.get('vista')
  const vista: Vista = q === 'empresa' || q === 'todo' ? q : 'tiendas'
  const { meses, filas } = await armarMesAMes(await conSesion(), vista)
  const celda = (s: string) => `"${s.replace(/"/g, '""')}"`
  const lineas = [
    ['Sección', 'Indicador', ...meses.map((m) => m.slice(0, 7))].map(celda).join(';'),
    ...filas.map((f) => [celda(f.seccion), celda(f.titulo.trim()), ...f.valores.map((v) => (v === null ? '' : v.toFixed(2)))].join(';')),
  ]
  return new Response('\uFEFF' + lineas.join('\r\n'), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="mes-a-mes-${vista}.csv"`,
    },
  })
}
