/** Lee una variable de entorno y avisa claro si falta. */
export function env(nombre: string): string {
  const v = process.env[nombre]
  if (!v) throw new Error(`Falta la variable de entorno ${nombre}. Revisa .env.local (o Vercel).`)
  return v
}
