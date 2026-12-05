"""Plantillas para crear páginas rápido desde el panel ("Sitio web").

Todo el contenido de muestra lleva la palabra "Ejemplo" para que nadie lo
publique por error como si fuera real. Nunca se incluyen testimonios,
reseñas ni clientes inventados: el bloque de testimonios va vacío y con
`permiso_confirmado=False` (no se publica hasta que el admin lo confirme).
Cada sección se valida con el mismo esquema que el editor (ver
app/schemas/sitio_schema.py), así una plantilla nunca guarda datos inválidos.
"""

PLANTILLAS: dict[str, list[dict]] = {
    "en_blanco": [],
    "sobre_nosotros": [
        {
            "tipo": "hero",
            "datos": {
                "titulo": "Ejemplo: Somos tu agencia de viajes",
                "subtitulo": "Ejemplo: cuenta en una frase qué hace distinta a tu agencia.",
                "boton_texto": "Ver paquetes",
                "boton_url": "/packages",
            },
            "estilo": {"fondo": "marca", "variante": "dividido", "espaciado": "amplio"},
        },
        {
            "tipo": "texto_enriquecido",
            "datos": {
                "titulo": "Nuestra historia",
                "contenido": (
                    "Ejemplo: escribe aquí cómo nació la agencia, desde cuándo trabaja y qué la mueve.\n\n"
                    "- **Ejemplo:** un dato real de la agencia\n- **Ejemplo:** otro dato real"
                ),
            },
        },
        {
            "tipo": "tarjetas",
            "datos": {
                "titulo": "Por qué viajar con nosotros",
                "items": [
                    {
                        "titulo": "Ejemplo: Asesoría personal",
                        "texto": "Ejemplo: describe el beneficio.",
                        "icono": "usuarios",
                    },
                    {"titulo": "Ejemplo: Pagos seguros", "texto": "Ejemplo: describe el beneficio.", "icono": "escudo"},
                    {
                        "titulo": "Ejemplo: Acompañamiento",
                        "texto": "Ejemplo: describe el beneficio.",
                        "icono": "telefono",
                    },
                ],
            },
            "estilo": {"variante": "3", "fondo": "claro"},
        },
        {
            "tipo": "testimonios",
            "datos": {"titulo": "Lo que dicen nuestros viajeros", "items": [], "permiso_confirmado": False},
        },
        {
            "tipo": "llamado_accion",
            "datos": {
                "titulo": "¿Planeamos tu próximo viaje?",
                "texto": "Ejemplo: invita a escribir a la agencia.",
                "boton_texto": "Escríbenos",
                "boton_url": "/contact",
            },
        },
    ],
    "destino": [
        {
            "tipo": "hero",
            "datos": {
                "titulo": "Ejemplo: Descubre Cartagena",
                "subtitulo": "Ejemplo: una frase que invite a conocer el destino.",
                "boton_texto": "Ver paquetes",
                "boton_url": "/packages",
            },
            "estilo": {"variante": "fondo", "fondo": "oscuro", "espaciado": "amplio", "alineacion": "centro"},
        },
        {
            "tipo": "texto_enriquecido",
            "datos": {
                "titulo": "Sobre el destino",
                "contenido": "Ejemplo: clima, mejor época para viajar y qué no te puedes perder.",
            },
        },
        {"tipo": "galeria", "datos": {"titulo": "Ejemplo: Fotos del destino", "imagenes": []}},
        {
            "tipo": "destacados",
            "datos": {
                "titulo": "Paquetes a este destino",
                "fuente": "paquetes",
                "modo": "filtro",
                "destino": "",
                "limite": 6,
            },
        },
        {"tipo": "mapa", "datos": {"titulo": "Cómo llegar", "url": ""}},
        {
            "tipo": "preguntas",
            "datos": {
                "titulo": "Preguntas sobre el destino",
                "items": [
                    {
                        "pregunta": "Ejemplo: ¿Qué documentos necesito?",
                        "respuesta": "Ejemplo: escribe la respuesta real.",
                    }
                ],
            },
        },
    ],
    "promocion": [
        {
            "tipo": "hero",
            "datos": {
                "titulo": "Ejemplo: Temporada de descuentos",
                "subtitulo": "Ejemplo: condiciones y fechas de la promoción.",
                "boton_texto": "Reservar ahora",
                "boton_url": "/packages",
            },
            "estilo": {"fondo": "marca", "variante": "dividido"},
        },
        {
            "tipo": "destacados",
            "datos": {"titulo": "Paquetes en promoción", "fuente": "paquetes", "modo": "recientes", "limite": 6},
            "estilo": {"variante": "3"},
        },
        {
            "tipo": "texto_enriquecido",
            "datos": {
                "titulo": "Condiciones",
                "contenido": "Ejemplo: vigencia, cupos y restricciones reales de la promoción.",
            },
            "estilo": {"espaciado": "compacto"},
        },
        {
            "tipo": "llamado_accion",
            "datos": {"titulo": "Ejemplo: ¡Cupos limitados!", "boton_texto": "Escríbenos", "boton_url": "/contact"},
        },
    ],
    "contacto": [
        {
            "tipo": "texto_enriquecido",
            "datos": {
                "titulo": "Hablemos",
                "contenido": "Ejemplo: horario de atención y canales de contacto reales de la agencia.",
            },
        },
        {
            "tipo": "contacto",
            "datos": {
                "titulo": "Escríbenos",
                "texto": "Te respondemos lo antes posible.",
                "boton_texto": "Enviar mensaje",
            },
        },
        {"tipo": "mapa", "datos": {"titulo": "Visítanos", "url": ""}},
    ],
    "preguntas": [
        {
            "tipo": "preguntas",
            "datos": {
                "titulo": "Preguntas frecuentes",
                "items": [
                    {"pregunta": "Ejemplo: ¿Cómo reservo?", "respuesta": "Ejemplo: escribe la respuesta real."},
                    {
                        "pregunta": "Ejemplo: ¿Puedo pagar por cuotas?",
                        "respuesta": "Ejemplo: escribe la respuesta real.",
                    },
                ],
            },
        },
        {
            "tipo": "llamado_accion",
            "datos": {
                "titulo": "¿No encontraste tu respuesta?",
                "boton_texto": "Escríbenos",
                "boton_url": "/contact",
            },
        },
    ],
}
