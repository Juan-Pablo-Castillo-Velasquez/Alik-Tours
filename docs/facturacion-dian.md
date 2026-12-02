# Facturación electrónica DIAN — centro de facturación de Alik Tours

Estado: **listo para un proveedor tecnológico, operando con un proveedor SIMULADO**.
Los documentos del proveedor simulado dicen siempre **"Documento de prueba — sin validez ante la DIAN"**
(API, panel, perfil del cliente y PDF) y **nunca llevan CUFE/CUDE ni QR**.

Investigación hecha el 1 de diciembre de 2026. Esto no es asesoría tributaria: todo lo marcado
**Validar con el contador** debe revisarlo el contador de la agencia antes de pasar a producción.

## 1. Hechos verificados (con fuente)

| Tema | Lo verificado | Fuente |
|---|---|---|
| Norma vigente | La Resolución DIAN 000042 de 2020 fue derogada por el art. 70 de la **Resolución 000165 de 2023**, que hoy reglamenta el sistema de facturación electrónica. | [Res. 042/2020 (nota de derogatoria)](https://cancilleria.gov.co/sites/default/files/Normograma/docs/resolucion_dian_0042_2020.htm), [Res. 165/2023](https://normograma.mintic.gov.co/docs/pdf/resolucion_dian_0165_2023.pdf) |
| Requisitos de la factura (Res. 165/2023, art. 11) | Denominación "factura electrónica de venta"; nombre/razón social y NIT del vendedor; identificación del adquirente; número consecutivo con prefijo, fecha y vigencia de la autorización; fecha y hora de generación y de expedición; detalle de líneas; valor total; forma de pago (contado/crédito) y medio de pago; discriminación del IVA e impuestos; firma digital; CUFE; URL de la DIAN dentro del QR de la representación gráfica; datos del fabricante del software y del proveedor tecnológico. | [Res. 165/2023](https://normograma.mintic.gov.co/docs/pdf/resolucion_dian_0165_2023.pdf) |
| Consumidor final | Si el adquirente no da sus datos, se puede usar "consumidor final" con el número **222222222222** (art. 11 num. 3.3). | Res. 165/2023 |
| Prefijo | Hasta **4 caracteres alfanuméricos** (art. 11 num. 4; art. 43: obligatorio al menos cuando hay más de un establecimiento o punto que factura). | Res. 165/2023 |
| Numeración | La autorización incluye número, fecha, vigencia, rangos y prefijos (art. 44); vigencia **máxima de dos (2) años** (art. 48); se debe pedir una nueva autorización antes de que se agote la vigente (arts. 44 y 50); habilitación de rango cuando la vigencia no alcanza, con 15 días hábiles de antelación (art. 45). | Res. 165/2023 |
| CUFE / CUDE | CUFE: identificador único de la factura con validación previa (art. 1 num. 8). CUDE: identificador de notas crédito/débito y demás documentos derivados (art. 1 num. 9). | Res. 165/2023 |
| Algoritmo del CUFE | "El CUFE debe ser calculado con SHA384" (lo calcula el software habilitado / proveedor; aquí no se calcula). | [DIAN — preguntas frecuentes](https://micrositios.dian.gov.co/sistema-de-facturacion-electronica/?p=289) |
| Notas crédito y débito (art. 36) | Denominación expresa; referencian **prefijo, número, CUFE y fecha** de la factura; llevan CUDE; **la nota crédito es el mecanismo de anulación** de la factura; se entregan al adquirente por el mismo medio que la factura. | Res. 165/2023 |
| Numeración de notas | La DIAN **no autoriza numeración** para las notas (serie propia del facturador). | DIAN — preguntas frecuentes |
| Representación gráfica (art. 35) | Debe contener como mínimo los requisitos del art. 11, incluido el QR según el anexo técnico, y permitir leer, copiar, descargar e imprimir. | Res. 165/2023 |
| Expedición | La factura se entiende expedida cuando se valida y se entrega al adquirente (art. 11). | Res. 165/2023 |
| Consumo del consecutivo | El número solo se consume cuando la factura es validada exitosamente. | DIAN — preguntas frecuentes |
| Art. 617 E.T. | Requisitos generales de la factura de venta (denominación, NIT de vendedor y adquirente con IVA discriminado, numeración consecutiva, fecha, descripción, valor total, calidad de retenedor). | [Actualícese — art. 617 E.T.](https://actualicese.com/estatutotributario/617-2/) |
| Exención turística a no residentes | Art. 481 lit. d) E.T. y art. 1.3.1.11.1 DUR 1625/2016: exentos los servicios turísticos prestados a residentes en el exterior y utilizados en Colombia, **originados en paquetes vendidos por agencias operadoras u hoteles inscritos en el RNT**; el beneficiario debe acreditar su condición de no residente y el prestador llevar registro detallado. La DIAN la interpreta de forma restrictiva y ha dicho que no se extiende por interpretación a supuestos no enumerados (p. ej. servicios ofrecidos a agencias de viajes). | [Oficio DIAN 14767 de 2025](https://normograma.dian.gov.co/dian/compilacion/docs/oficio_dian_14767_2025.htm), [Oficio DIAN 25140 de 2019](https://normograma.dian.gov.co/dian/compilacion/docs/oficio_dian_25140_2019.htm) |
| Tarifa administrativa de tiquetes | La tarifa del 5 % de la Ley 2068 de 2020 para tiquetes aéreos, servicios conexos y tarifa administrativa rigió **hasta el 31 de diciembre de 2022**; otros servicios con comisión o tarifa siguen gravados (art. 420 lit. c E.T.). | [Oficio DIAN 901984 de 2021](https://normograma.dian.gov.co/dian/compilacion/docs/oficio_dian_901984_2021.htm) |
| Protección de datos | Ley 1581 de 2012 (régimen general de protección de datos personales). | [Función Pública — Ley 1581 de 2012](https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=49981) |
| DV del NIT | Módulo 11 con pesos 3, 7, 13, … 71; comprobado contra NIT reales publicados (DIAN 800197268-4, Bancolombia 890903938-8, Ecopetrol 899999068-1, Davivienda 860034313-7). | Pruebas en `backend/tests/api/test_facturacion_api.py` |

## 2. Dudas — Validar con el contador

- **Base gravable de la agencia en intermediación**: no se encontró doctrina DIAN verificada que diga, para agencias de viajes, si el IVA va solo sobre la comisión y cómo se facturan los "ingresos recibidos para terceros". El sistema soporta los dos modelos (`venta_directa` / `intermediacion`), pero la elección y el porcentaje de comisión los decide el contador.
- **Tarifas por concepto** (hotel, paquete, vuelo, servicio, comisión): el sistema usa 19 % por defecto y permite cambiarlas; no se asume ninguna exclusión/exención sin validar (tiquetes aéreos, transporte, alojamiento a no residentes).
- **Exención a no residentes** (art. 481 lit. d): solo aplica a agencias **operadoras** u hoteles con RNT; el sistema no la aplica automáticamente (habría que capturar la prueba de no residencia).
- **Precios con IVA incluido**: el sistema toma el valor pagado como total con IVA incluido y separa base e IVA. Confirmar que así se publican las tarifas (los Términos lo tienen como pendiente).
- **Tipo de documento del cliente**: el registro de clientes no guarda el tipo de documento; se asume CC salvo que el admin facture a otro adquirente.
- **Responsabilidades fiscales** (casilla 53 del RUT), CIIU y régimen: copiar del RUT de la agencia.
- **URL del QR**: debe entregarla el proveedor (anexo técnico). No se inventa: el sistema solo la muestra si el proveedor la devuelve junto con un CUFE real.

## 3. Qué se construyó

- **Modelos y migración** `b4f1c8e2a7d9` (sobre `a9c4e2f6b1d7`, cabeza única): `config_facturacion` (una fila, `id_agencia` nulo) y `facturas_electronicas` (factura / nota_crédito / nota_débito, estados borrador · emitida · aceptada · rechazada · anulada, `UNIQUE(prefijo, consecutivo)`, `clave_idempotencia` única, snapshots de emisor/adquirente/resolución/líneas, totales `Numeric(14,2)` en pesos enteros).
- **Numeración** (`app/services/facturacion/numeracion.py`): `SELECT … FOR UPDATE` sobre la configuración; rechaza fuera de rango, antes de la vigencia o vencida; alertas con < 10 % del rango o < 30 días; notas con serie propia (NC/ND).
- **Proveedor** (`proveedores.py`): interfaz `ProveedorFacturacion` (`emitir`, `consultar_estado`, `nota_credito`) + `ProveedorSimulado`. Para conectar uno real: implementar la interfaz y registrarlo en `PROVEEDORES`.
- **Eventos** (`oyentes.py`): pago aprobado → factura (idempotente por pago; si falta configuración queda en **borrador** visible al admin, sin tumbar el pago, dentro de un SAVEPOINT); pago reversado → nota crédito (o anulación si nunca se expidió). `cambiar_estado_pago` emite `pago_aprobado` al pasar a `pagado`.
- **API** `/api/facturacion`: admin (`config` GET/PUT con validación de NIT-DV, fechas y rangos; `documentos` con filtros; detalle; `pendientes-de-facturar`; `emitir` manual por pago o reserva, opcionalmente a otro adquirente; `nota-credito`; `reintentar`). Cliente: `mias` y `mias/{id}` (solo emitidas/aceptadas/anuladas propias).
- **Frontend**: módulo admin "Facturación" (Finanzas), representación gráfica PDF con jsPDF cargado bajo demanda (marca de agua de prueba, QR/enlace solo con CUFE real), pestaña "Comprobantes" del cliente con facturas electrónicas separadas de los comprobantes de pago, página `/politica-de-facturacion`, Términos actualizados (versión `2026-12-01-borrador`).
- El "comprobante FAC-000123" sigue siendo el **Comprobante de pago** (ya no dice "factura" en el panel ni en el PDF).

## 4. Lo que la agencia debe completar antes de producción

1. Contratar un **proveedor tecnológico habilitado** (o habilitarse con la solución gratuita/software propio), hacer el set de pruebas y escribir su conector.
2. En el panel → Facturación → Emisor y resolución: razón social, NIT y DV, tipo de persona, responsabilidad de IVA, responsabilidades fiscales, CIIU, dirección, municipio (código DANE), departamento, correo de facturación.
3. Resolución de numeración: número, fecha, prefijo, rango y vigencia tal como los autoriza la DIAN.
4. Con el contador: modelo de ingreso, comisión y tarifas de IVA por concepto.
5. Facturar desde "Pagos sin factura" los pagos aprobados antes de activar el módulo (si corresponde).
