// Pantalla provisional del paso 1. Se reemplaza por «Resumen del mes» en el paso 6.
export default function Inicio() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center gap-4 p-6">
      <div className="tarjeta p-6">
        <p className="text-sm text-suave">JJ Servicios Liz E.I.R.L.</p>
        <h1 className="mt-1 text-2xl font-semibold text-menu">Lavandería Liz · Finanzas</h1>
        <p className="mt-3 text-suave">
          La base de datos está lista. Lo siguiente es el ingreso con invitación y las pantallas.
        </p>
      </div>
    </main>
  )
}
