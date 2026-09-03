# Pekri Finanzas

App de finanzas personales. React 18 + TypeScript + Vite 5 + Supabase. Se usa principalmente desde el celular.

## Comandos

```bash
npm run dev          # servidor de desarrollo
npm run build        # tsc + vite build (correr antes de commitear)
```

El deploy a GitHub Pages es automático al pushear a `main` (GitHub Actions).

## Estructura

```
src/
├── App.tsx              estado global, auth, carga y persistencia contra Supabase
├── constants.ts         CATEGORIES, MONTHS, themes, TWEAK_DEFAULTS (tokens de diseño)
├── types.ts             tipos compartidos
├── utils.ts             fmt(), parseTxDate() y helpers de formato
├── components/          una vista por tab + ui.tsx con los primitivos compartidos
├── hooks/               useAuth, useBiometricLock, useLocalStorageState, usePullToRefresh…
└── lib/                 supabase.ts, dolarRates.ts, servicesData.ts
```

## Convenciones

**Estilos**
- Solo estilos **inline**. No hay Tailwind ni CSS modules — no agregarlos.
- Los colores, radios y tipografías salen de `constants.ts` (`themes`, `TWEAK_DEFAULTS`) y llegan a los componentes por props (`t`, `accent`, `radius`).
- Todo componente que pinte fondo o texto debe usar el theme (`t.card`, `t.text`, `t.textSecondary`, `t.border`), nunca un color hardcodeado: la app tiene temas claro, oscuro y warm.
- Mobile-first, ancho máximo ~560px.

**Formato de números y moneda**
- Formato es-AR: **decimales con coma**, miles con punto. Nunca punto decimal.
- Usar `fmt(amount, currency)` de `utils.ts` para mostrar montos.
- Inputs numéricos: `type="text"` + `inputMode="decimal"`, nunca `type="number"` (en iOS no deja escribir la coma). Parsear con `s.replace(/\./g, '').replace(',', '.')`.
- Los inputs necesitan `font-size: 16px` o iOS hace zoom al enfocarlos.

**Datos y persistencia**
- Persistencia optimista: actualizar el estado local y después `queueMicrotask(() => onPersist(next))`.
- Las categorías del usuario viven en Supabase (`user_categories`) y se cachean en localStorage. `normalizeCategories()` en `App.tsx` sincroniza siempre el color desde `CATEGORIES` para que los cambios de paleta se propaguen.
- Las fechas de transacción se guardan al mediodía local (`YYYY-MM-DDT12:00:00`) para evitar corrimientos de día por zona horaria.

**Componentes compartidos** (`components/ui.tsx`)
- `Icon`, `Spinner`, `SkeletonCard`, `Toast`, `DonutChart`, `BarChart`, `ServicesMonthBarChart`, `PctBadge`.
- Antes de crear un primitivo nuevo, revisar si ya existe ahí.

## Modelo de datos

- **`transactions`**: `type` (`expense`/`income`), `category`, `amount`, `currency` (`ARS`/`USD`), `description`, `date`, `extraordinary`.
  - `description` codifica la subcategoría como primer segmento: `"Subcategoría · detalle"`.
  - `extraordinary` separa gasto puntual del recurrente; se muestra desglosado en el balance y con un toggle en la lista de movimientos y en la distribución del resumen.
- **`user_categories`**, **`user_services`**, **`user_savings`**: un row por usuario con un JSON del snapshot completo.
- **`budgets`**: presupuesto por categoría (`category`, `amount`).

## Git

- Commitear y pushear **solo cuando el usuario lo pide explícitamente**.
- Correr `npm run build` (o al menos `npx tsc --noEmit`) antes de commitear.
