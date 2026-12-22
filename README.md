# Lavandería Liz · Finanzas

Programa interno de JJ Servicios Liz E.I.R.L. para controlar lo que entra, lo que sale, dónde está el dinero, quién debe rendir, quién nos debe y qué hay que pagar.

La especificación completa está en [docs/LAVANDERIA_LIZ_APP.md](docs/LAVANDERIA_LIZ_APP.md).

## Stack

Next.js 16 (App Router, TypeScript, Tailwind v4) · Supabase (Postgres con RLS, Auth, Storage) · Vercel (hosting y cron).

## Arrancar en tu computadora

```bash
pnpm install
cp .env.example .env.local   # y completa las claves de Supabase
pnpm dev                     # http://localhost:3000
```

## Base de datos

Las migraciones están en `supabase/migrations/` y se aplican en orden:

| Archivo | Qué crea |
|---|---|
| `…01_base.sql` | Catálogos, cuentas, perfiles, clientes y proveedores |
| `…02_operaciones.sql` | Cierres, salidas de caja, facturas, gastos fijos, pagos, movimientos, arqueos, bitácora del correo e histórico |
| `…03_auditoria.sql` | Quién hizo y quién editó cada registro, el historial de cambios, la prohibición de borrar y las reglas de anulación |
| `…04_vistas.sql` | `v_saldos`, `v_facturas`, `v_mes_a_mes`, `v_mes_gastos_categoria`, `v_mes_empresa` y `v_movimientos_cuenta` |
| `…05_rls.sql` | Permisos por rol (admin, caja_chica, lectura) y buckets de Storage |
| `…06_datos_iniciales.sql` | Líneas, categorías, cuentas con saldos al 01/12/2026, clientes, proveedores, gastos fijos e histórico jul–set |

Para aplicarlas al proyecto de Supabase:

```bash
pnpm exec supabase login
pnpm exec supabase link --project-ref <ref-del-proyecto>
pnpm db:push
```

Para correr las pruebas de permisos (no dejan datos, todo se deshace al final):

```bash
DB_URL="postgresql://…" pnpm db:test
```

### Reglas que impone la base (no dependen de la app)

- **Nada se borra.** Movimientos, facturas, pagos, arqueos, cuentas, clientes, proveedores, cierres, salidas e historial no aceptan `DELETE`, ni siquiera con la clave del servidor.
- **Anular** un movimiento exige un motivo y guarda quién y cuándo. Lo anulado ya no se puede modificar ni desanular, y deja de contar en los saldos.
- **Cada edición** queda guardada en `historial_cambios`, con la fila de antes y la de después.
- **Caja chica:**
  - solo ve su cuenta y sus movimientos;
  - solo registra egresos de su caja;
  - corrige lo suyo hasta 24 horas después;
  - no puede anular.
- **Cierre reenviado:** se actualiza el mismo cierre. Sus movimientos anteriores se **anulan** con el motivo «reemplazado por reenvío» y se generan los nuevos. Las salidas anteriores quedan con `vigente = false`.

## Planes gratuitos: lo que hay que saber

- **Supabase Free:**
  - no hace respaldos, por eso hay un cron semanal que exporta las tablas a CSV;
  - el proyecto se pausa tras 7 días sin uso, lo que no pasa mientras el cron diario lea los correos.
- **Vercel Hobby:**
  - el cron corre una vez al día, como lo necesitamos, pero la hora exacta puede variar dentro de la hora programada;
  - los términos de Vercel dicen que Hobby es solo para uso no comercial, así que antes de usarlo en serio con la empresa conviene pasar a Pro.
