# Economics · Diseño de la primera versión

Un libro personal en euros para escritorio. El usuario elige un mes, registra un movimiento y ve su efecto en caja, ahorro y patrimonio. El panel siempre permite volver al mes actual. Las categorías son texto libre reutilizable, sin taxonomía obligatoria.

## Decisiones de arquitectura

- Aplicación React con TypeScript y Vite. Rutas por fragmento para conservar la navegación al recargar en un alojamiento estático. CSS y fuente Inter servidos desde el propio despliegue. Los gráficos SVG se calculan sobre el mismo libro que las tablas.
- La capa de dominio trabaja en céntimos enteros y días civiles de Madrid. Un traspaso entre pockets es una sola fila. Los totales y cierres se calculan al leer y se actualizan con las correcciones retroactivas.
- Supabase Auth con correo y contraseña de un usuario creado por el propietario. PostgreSQL aplica RLS y una lista de acceso de un solo UUID fuera del esquema público. La aplicación usa la clave publicable. Sin registro abierto, tokens de administración, estadísticas externas ni almacenamiento persistente del libro real en el navegador.
- Lectura inicial de un corte consistente del libro mediante una función SQL con permisos del invocador. Escrituras por registro con versión para evitar sobrescrituras silenciosas. La primera versión carga el libro personal completo. Cuando su volumen lo justifique, migrar a consultas por periodo y saldos de apertura calculados en SQL.
- Supabase es el único almacén del libro en desarrollo y producción. La aplicación bloquea la entrada si faltan las variables de conexión. La sesión de Supabase se restaura desde el navegador y los datos cargados permanecen en memoria.
- Futuro Codex Sites de audiencia privada con salida estática dist. La autenticación de Sites protege la entrada. Supabase verifica por separado el permiso de acceder al libro aunque alguien conozca la URL de la API. Las futuras tareas con secretos residirán en funciones de servidor.

## Navegación y datos

| Área | Registros y comportamiento |
| --- | --- |
| Dashboard | Mes seleccionado, evolución histórica, distribución de gastos, actividad y vencimientos |
| Caja y Pockets | accounts con fecha y saldo de apertura. movements con fecha, tipo, importe, categoría, pocket y destino opcional. Los gastos toman el pocket asociado a su categoría al registrarse |
| Suscripciones | subscriptions con importe, intervalo en meses, primer vencimiento, cuenta y domiciliación. Calendario informativo sin crear cargos ficticios |
| Activos y pasivos | positions con clase, nombre e historial fechado. Último valor conocido a cada cierre. Las deudas se registran en positivo |
| Patrimonio | Suma de cuentas, bienes y cartera menos deudas. Comparación de cierres y descomposición |
| Inversiones | Posiciones con tipo de activo, símbolo, riesgo declarado, coste y valor por fecha. Peso y plusvalía latente simple |
| Inteligencia financiera | Reglas descriptivas sobre gasto, concentración, recurrencia y capacidad de ahorro |
| Planificación | goals con objetivo, avance y fecha. Simulador independiente de aportaciones y crecimiento compuesto |
| Mercado y perspectivas | sources para guardar fuentes de mercado y referentes. Seguimiento del último valor introducido, sin atribuir actualidad a los datos manuales |
| Configuración | Ajustes de acceso, exportación y privacidad. Grupos y categorías propias con asociación a pockets |

Cada tabla tiene identificador, propietario y versión. El historial de cada posición se guarda junto a su ficha en un arreglo JSONB validado, sin fechas duplicadas. Así cada actualización de valoración y coste es atómica. Para importaciones de alta frecuencia se extraerá a una tabla con clave por posición y fecha.

## Roadmap

1. **Base funcional.** Registro rápido, traspasos, búsqueda, corrección de datos, seguimiento mensual, cartera manual, proyecciones y exportación. Validar permisos con dos identidades y conservar copias antes de entrar en uso real.
2. **Puesta en servicio.** Aprovisionar Supabase, confirmar acceso exclusivo, revisar las categorías del propietario y desplegar en Sites privado. Probar restauración y caducidad de sesión antes de importar el histórico.
3. **Automatización de bajo coste.** Importador CSV con previsualización, mapeo por banco y huella contra duplicados. Reglas de categorización optativas. Conciliar cobros recurrentes por importe, fecha y cuenta antes de confirmar. Alertas de desviaciones en el propio panel.
4. **Cartera y fuentes.** Definir instrumentos, divisas, mercados y referentes. Empezar por RSS autorizados. Para cotizaciones e información financiera se necesita proveedor, licencia, límites y zona horaria. Usar funciones de servidor, programación periódica y claves privadas. Guardar origen, fecha, enlace y símbolo, deduplicar y señalar datos caducados. Separar noticias, opiniones y recomendaciones atribuidas. Añadir operaciones, dividendos, comisiones y flujos antes de calcular TWR, XIRR o volatilidad.
5. **Integraciones condicionadas.** Conexión bancaria de solo lectura mediante proveedor autorizado, consentimiento renovable y conciliación idempotente. Viabilidad condicionada a cobertura y coste por entidad. Después, interfaz móvil y widget iOS con credenciales revocables y cifras ocultas en pantalla bloqueada.

La domiciliación refleja un acuerdo existente con el proveedor. La aplicación no inicia pagos ni ejecuta órdenes. Las simulaciones son hipótesis introducidas por el usuario, sin impuestos, inflación o garantías de rendimiento.
