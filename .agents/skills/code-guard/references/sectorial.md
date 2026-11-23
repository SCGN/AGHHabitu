# Normativa sectorial y de producto (lente P)

Solo si el sector esta confirmado en el context-map o por el usuario. Controles tecnicos, no asesoramiento juridico.

## P5. Normativa sectorial y de producto (aplica solo si el contexto del proyecto lo indica)
Pregunta o deduce del `context-map` el sector; si no esta claro, NOTA.
- Pagos: PCI DSS 4.0.1 (no almacenar PAN/CVV, tokenizacion, segmentacion). Servicios de pago: PSD2/SCA.
- Finanzas UE: DORA (UE 2022/2554: resiliencia TIC, gestion de incidentes, terceros TIC). Infraestructura esencial/importante: NIS2 (Directiva 2022/2555) y su transposicion nacional.
- Sector publico español: ENS (RD 311/2022), RD 1112/2018 (accesibilidad), interoperabilidad (ENI).
- Producto con elementos digitales en la UE: Cyber Resilience Act (UE 2024/2847): seguridad por defecto, gestion de vulnerabilidades, actualizaciones de seguridad, SBOM; notificacion de vulnerabilidades explotadas y de incidentes graves desde 11/09/2026 y requisitos completos desde 11/12/2027.
- IA: Reglamento de IA (UE 2024/1689): transparencia, supervision humana y clasificacion de riesgo si el producto incorpora IA.
- Salud: HIPAA (EE. UU.), MDR/IVD y IEC 62304 si es software sanitario; ley de autonomia del paciente y ENS en España.
- Facturacion/fiscal (España): Veri*factu (RD 1007/2023): integridad, trazabilidad e inalterabilidad de registros de facturacion; TicketBAI en territorios forales.
- Gestion/estandares de referencia: ISO/IEC 27001 y 27701, ISO/IEC 25010 (calidad), SOC 2.
- BLOQUEA solo si el sector esta confirmado y se incumple un requisito tecnico duro; en otro caso AVISA o NOTA.
