import { Menu } from '@/components/menu'
import { menuPara } from '@/lib/menu'
import { exigirSesion } from '@/lib/sesion'
import { NOMBRE_ROL } from '@/lib/tipos'
import { salir } from '../acciones-sesion'

export default async function LayoutApp({ children }: LayoutProps<'/'>) {
  const u = await exigirSesion()
  return (
    <div className="flex flex-1 flex-col md:flex-row">
      <Menu items={menuPara(u.rol)} nombre={u.nombre} rol={NOMBRE_ROL[u.rol]} salir={salir} />
      <main className="mx-auto w-full max-w-6xl flex-1 p-4 md:p-8">{children}</main>
    </div>
  )
}
