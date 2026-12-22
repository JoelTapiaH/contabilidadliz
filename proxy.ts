import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

// Renueva la sesión en cada visita y manda a «Entrar» a quien no inició sesión.
export async function proxy(req: NextRequest) {
  let res = NextResponse.next({ request: req })
  const db = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll: (lista) => {
        lista.forEach(({ name, value }) => req.cookies.set(name, value))
        res = NextResponse.next({ request: req })
        lista.forEach(({ name, value, options }) => res.cookies.set(name, value, options))
      },
    },
  })
  const { data: { user } } = await db.auth.getUser()
  const publica = req.nextUrl.pathname.startsWith('/entrar')
  if (!user && !publica) return NextResponse.redirect(new URL('/entrar', req.url))
  return res
}

export const config = {
  // Todo menos archivos estáticos y las rutas de cron (esas se protegen con CRON_SECRET).
  matcher: ['/((?!_next/static|_next/image|favicon.ico|api/cron|.*\\.(?:svg|png|jpg|jpeg|webp|ico)$).*)'],
}
