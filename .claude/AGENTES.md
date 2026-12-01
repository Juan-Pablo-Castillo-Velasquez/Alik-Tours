# Agentes especializados de Alik Tours

En `.claude/agents/` hay 45 agentes (subagentes de Claude Code) tomados de
[msitarzewski/agency-agents](https://github.com/msitarzewski/agency-agents)
(commit `8ae6164`, licencia MIT, ver abajo). Se eligieron los que sirven a una
agencia de viajes web con FastAPI + React + Playwright; el resto del catálogo
(331 agentes) quedó fuera para no llenar la lista. Cambio respecto al original:
el campo `name` se pasó a formato `minusculas-con-guiones` que pide Claude Code.

Claude Code los carga al abrir una sesión en este repo. Se piden por nombre:
"usa el agente seo-specialist para revisar el inicio".

## Cuál usar para qué

| Tarea en Alik Tours | Agentes |
|---|---|
| Pantallas, componentes, diseño | `frontend-developer`, `ui-designer`, `ux-architect`, `ux-researcher`, `brand-guardian`, `visual-storyteller`, `inclusive-visuals-specialist` |
| API, base de datos, arquitectura | `backend-architect`, `database-optimizer`, `software-architect`, `senior-developer`, `minimal-change-engineer` |
| Pagos (Nequi, PayPal, abonos) | `payments-billing-engineer`, `pricing-analyst` |
| Traducción ES/EN | `i18n-engineer` |
| Pruebas y calidad | `test-automation-engineer`, `api-tester`, `accessibility-auditor`, `performance-benchmarker`, `reality-checker`, `evidence-collector`, `code-reviewer` |
| Seguridad y datos personales (Habeas Data) | `appsec-engineer`, `ai-generated-code-auditor`, `data-privacy-officer`, `legal-compliance-checker` |
| Despliegue (Render, Vercel, CI) | `devops-automator`, `sre`, `git-workflow-master` |
| Marketing y ventas | `seo-specialist`, `content-creator`, `social-media-strategist`, `instagram-curator`, `tiktok-strategist`, `email-strategist`, `growth-hacker`, `ppc-strategist`, `paid-social-strategist` |
| Atención al viajero | `hospitality-guest-services`, `customer-service`, `support-responder` |
| Producto y planeación | `product-manager`, `sprint-prioritizer`, `feedback-synthesizer` |
| Documentación | `technical-writer` |

## Reglas del proyecto que siguen valiendo

Las reglas del repo están por encima de lo que diga cada agente: commits solo a
nombre del autor, todo cambio por rama + PR a `main` con CI en verde, nada de
reseñas o testimonios inventados (el contenido de demostración lleva
"Ejemplo"), textos en español con su traducción en el diccionario del sitio.

## Licencia de los agentes

MIT License — Copyright (c) 2025 AgentLand Contributors.
Se concede permiso, sin cargo, a cualquier persona que obtenga una copia de este
software y de los archivos de documentación asociados, para usarlo sin
restricción, siempre que este aviso de copyright y este aviso de permiso se
incluyan en todas las copias o partes sustanciales. El texto completo en inglés
está en `.claude/agents-LICENSE`.
