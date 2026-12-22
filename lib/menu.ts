import type { Rol } from '@/lib/tipos'

export type ItemMenu = { href: string; texto: string; listo: boolean; roles: Rol[] }

const TODOS: Rol[] = ['admin', 'lectura']

// «listo» marca las pantallas ya construidas; las demás se ven en el menú como «pronto».
export const MENU: ItemMenu[] = [
  { href: '/', texto: 'Resumen del mes', listo: true, roles: TODOS },
  { href: '/', texto: 'Mi caja chica', listo: true, roles: ['caja_chica'] },
  { href: '/mes-a-mes', texto: 'Mes a mes', listo: false, roles: TODOS },
  { href: '/registrar', texto: 'Registrar', listo: false, roles: ['admin', 'caja_chica'] },
  { href: '/cajas', texto: 'Cajas y cajas chicas', listo: false, roles: TODOS },
  { href: '/cobros', texto: 'Cobros a clientes', listo: false, roles: TODOS },
  { href: '/pagos', texto: 'Pagos por hacer', listo: false, roles: TODOS },
  { href: '/gastos-fijos', texto: 'Gastos fijos', listo: false, roles: TODOS },
  { href: '/cierres', texto: 'Cierres de tiendas', listo: false, roles: TODOS },
  { href: '/usuarios', texto: 'Usuarios', listo: true, roles: ['admin'] },
]

export const menuPara = (rol: Rol) => MENU.filter((i) => i.roles.includes(rol))
