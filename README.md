# Economics

Libro financiero privado en español para escritorio. Consulta el [modelo de datos, la navegación y el roadmap](docs/arquitectura.md).

## Arranque local

Requiere Node 22.17 o compatible y npm. Desde la carpeta del proyecto ejecuta `npm ci` en la primera instalación y después `npm run dev`. Abre la dirección local indicada en la terminal. La interfaz se diseñó para portátiles y monitores de al menos 1.024 píxeles de ancho.

Supabase es el único almacén del libro. La aplicación solicita autenticación en cualquier entorno y bloquea la entrada si falta la configuración. Los ejemplos de la antigua demo no se importan.

- **Registro rápido.** Pulsa N o Nuevo movimiento. Elige gasto, ingreso o traspaso. El importe acepta coma o punto decimal. El concepto es obligatorio. Una categoría nueva estará disponible en futuros registros. En blanco se guarda como «Sin categoría».
- **Mes y navegación.** El selector cambia el periodo y la fecha sugerida para los formularios. Pulsa una tarjeta o categoría para ver el detalle. Abre una fila para editarla. El ojo oculta importes en el panel y las listas. Los editores y las exportaciones siguen mostrando los datos completos.
- **Caja.** El flujo libre suma los pockets operativos. Los pockets de tipo Ahorro se muestran por separado. Los presupuestos se editan por mes y la copia solo rellena las categorías activas vacías. En Configuración → Categorías puedes marcar gastos como deducciones y asignarles un pocket. Si introduces el salario neto, incluye únicamente deducciones que aún no estén descontadas.
- **Categorías.** Crea grupos de ingresos o gastos y añade sus categorías. Cada gasto requiere una categoría con un pocket asociado. Cambiar la asociación se aplica a los gastos nuevos. Si cambias la categoría de un gasto, se usa el pocket de la nueva categoría. Eliminar una categoría o grupo de Configuración conserva los movimientos y presupuestos históricos.
- **Saldos.** Crea una cuenta con el saldo justo antes de iniciar el registro. Un traspaso entre cuentas propias no cambia el patrimonio. Para una compra de activos, marca «Movimiento de capital» en la salida de caja y actualiza la posición en la misma fecha. Son dos apuntes manuales distintos. Al amortizar deuda separa el principal, que es capital, de los intereses, que son gasto.
- **Cartera y deudas.** Registra el valor total en euros de cada posición, sin duplicar bienes entre módulos. En inversiones, introduce también el coste de la parte que conservas. Para cerrar una posición, registra valor cero y coste cero. Borrar la ficha elimina su histórico. Una fecha sin actualización conserva el último valor conocido.
- **Suscripciones.** La primera fecha fija el día de cobro. Si ese día no existe se muestra el último del mes. El calendario no ejecuta pagos ni registra movimientos. Una suscripción eliminada deja de formar parte de las previsiones, sin borrar movimientos.
- **Exportar.** Movimientos exporta el resultado filtrado completo a CSV. Ajustes permite descargar un JSON con el libro. Los archivos son legibles y contienen información sensible. Consérvalos cifrados fuera de la carpeta del proyecto. El JSON es para portabilidad y no sustituye las copias de PostgreSQL. No hay restauración automática en esta fase.

## Activar la persistencia en Supabase

1. Crea un proyecto dedicado. En Authentication, desactiva los nuevos registros y el inicio anónimo. Crea el usuario propietario con correo confirmado y contraseña única desde la administración. Guarda el UUID que aparece en Users. Consulta la [configuración de autenticación](https://supabase.com/docs/guides/auth/general-configuration).
2. Ejecuta en orden y una sola vez [la migración del libro](supabase/migrations/202612130001_agora_ledger.sql), [la de presupuestos](supabase/migrations/202612130002_cash_budgets.sql) y [la de categorías y pockets](supabase/migrations/202612130003_pocket_categories.sql) en el editor SQL. Mantén `ledger_private` fuera de los esquemas expuestos en Data API. Las políticas de acceso están cerradas hasta completar el siguiente paso.
3. En el editor SQL, sustituye el marcador por el UUID real de ese usuario y ejecuta la siguiente asignación una sola vez. No se puede registrar un segundo propietario.

```sql
insert into ledger_private.owner (user_id)
values ('UUID_DEL_PROPIETARIO'::uuid);
```

4. Copia `.env.example` a `.env.local` y configura `VITE_SUPABASE_URL` con la URL HTTPS del proyecto y `VITE_SUPABASE_PUBLISHABLE_KEY` con su clave publicable `sb_publishable_…`. Reinicia el servidor de desarrollo o recompila. Las variables VITE son visibles en el navegador. Nunca incluyas una clave secreta, service_role, contraseñas o cadenas de conexión. Consulta la [guía de claves de Supabase](https://supabase.com/docs/guides/getting-started/api-keys).
5. Inicia sesión. El libro debe estar vacío. Crea un pocket y un grupo con una categoría de gasto, añade un gasto ficticio y recarga para comprobar que la sesión y el movimiento se conservan. Comprueba el cierre de sesión desde Configuración → Ajustes y el rechazo de otro usuario de prueba antes de cargar información real. Elimina los ejemplos desde sus fichas.

La [seguridad por filas de PostgreSQL](https://supabase.com/docs/guides/database/postgres/row-level-security) comprueba el identificador de sesión y la lista privada en cada tabla. La sesión de Supabase se conserva en el navegador de cada origen. Los datos del libro se consultan en Supabase y no se guardan en el almacenamiento del navegador. Ante una edición simultánea o una respuesta de red incierta, usa **Configuración → Ajustes → Actualizar libro** antes de repetir la operación.

## Producción y futuro despliegue en Codex Sites

- Ejecuta `npm test` y `npm run build`. Prueba la salida con `npm run preview`. Los tests usan PostgreSQL embebido en memoria con identidades simuladas. No se conectan al proyecto alojado.
- El resultado es una aplicación estática en `dist/`. Las rutas usan fragmentos de URL, por lo que las recargas no requieren redirecciones en el servidor.
- Antes de publicar, configura las dos variables públicas en el entorno de compilación y recompila. El resultado en `dist/` incluye solo el punto de conexión y la clave publicable de Supabase. Si faltan esas variables, la aplicación bloquea la entrada.
- Registra un Site nuevo de acceso exclusivo para el propietario. Genera `.openai/hosting.json` con el identificador real asignado por Sites y el campo `"static": {"directory": "dist"}`. No hay un Site registrado ni un identificador ficticio en el repositorio. Usa el flujo de publicación privada de Sites. Comprueba que otra identidad y una ventana sin sesión no puedan abrir el sitio. Verifica desde el dominio final la comunicación HTTPS con el proyecto Supabase y repite la prueba de persistencia.
- El control de audiencia de Sites y el acceso a Supabase son independientes. No publiques el sitio para resolver problemas de acceso. Para automatizaciones con credenciales, despliega funciones de servidor separadas con sus propios secretos y permisos.

## Organización

| Ruta | Contenido |
| --- | --- |
| src/domain.ts | Dinero, fechas, cierres, reglas, proyecciones y actualización de registros |
| src/repository.ts | Acceso a Supabase, autenticación y escritura condicional |
| src/Select.tsx | Selector compartido para los desplegables. Ordena por etiqueta en español y mantiene las opciones vacías al principio |
| src/App.tsx | Navegación, periodo, sesión y acciones globales |
| src/Dashboard.tsx y src/charts.tsx | Panel y gráficos interactivos |
| src/Editor.tsx y src/ui.tsx | Formularios y controles compartidos |
| src/Finance.tsx y src/Strategy.tsx | Gestión diaria, patrimonio, análisis y planificación |
| supabase/migrations | Tablas, políticas, permisos, restricciones y consulta del libro |
| tests | Pruebas financieras y de base de datos |

Los gráficos muestrean cortes del periodo para facilitar la lectura. Los indicadores y cierres se calculan con todos los registros disponibles. Los indicadores mensuales comparan el acumulado seleccionado con el mes anterior completo. En esta versión el seguimiento de noticias y referentes consiste en enlaces manuales. Las valoraciones de cartera se introducen a mano.
