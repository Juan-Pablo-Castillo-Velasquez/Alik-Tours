"""Marca de la agencia en todo el backend (frente "marca completa").

- Logo y favicon por archivo: tipos válidos e inválidos, tamaño, solo admin.
- Correos y avisos firmados con el nombre que el admin guarda en "Sitio web",
  nunca con "Alik Tours" fijo.
"""

import asyncio

import pytest

from app.core import image_storage
from app.core.mail import send_welcome_email
from app.services import marca

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
JPG = b"\xff\xd8\xff\xe0" + b"\x00" * 64
WEBP = b"RIFF\x00\x00\x00\x00WEBPVP8 " + b"\x00" * 64
SVG = b'<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'

IDENTIDAD_DEMO = {
    "nombre_comercial": "Agencia Demo",
    "razon_social": "Agencia Demo S.A.S.",
    "nit": "900123456-7",
    "eslogan": "Viajes de prueba",
    "email_contacto": "hola@agenciademo.com",
}


@pytest.fixture
def admin(crear_usuario):
    _, h = crear_usuario(roles=("admin",), con_cliente=False)
    return h


@pytest.fixture
def carpeta_uploads(tmp_path, monkeypatch):
    """Las subidas van a una carpeta temporal, nunca a app/static/uploads."""
    monkeypatch.setattr(image_storage, "CLOUDINARY_CONFIGURADO", False)
    monkeypatch.setattr(image_storage, "_directorio_local", lambda carpeta: str(tmp_path / carpeta))
    return tmp_path / "sitio"


def _subir(client, headers, tipo="logo", contenido=PNG, nombre="logo.png", mime="image/png"):
    return client.post(f"/api/admin/sitio/imagen/{tipo}", files={"archivo": (nombre, contenido, mime)}, headers=headers)


class TestSubidaImagenSitio:
    @pytest.mark.parametrize(
        ("contenido", "nombre", "mime", "extension"),
        [
            (PNG, "a.png", "image/png", "png"),
            (JPG, "a.jpg", "image/jpeg", "jpg"),
            (WEBP, "a.webp", "image/webp", "webp"),
        ],
    )
    def test_tipos_validos_quedan_guardados_y_publicados(
        self, client, admin, carpeta_uploads, contenido, nombre, mime, extension
    ):
        r = _subir(client, admin, contenido=contenido, nombre=nombre, mime=mime)
        assert r.status_code == 200, r.text
        url = r.json()["logo_url"]
        assert url.startswith("/uploads/sitio/") and url.endswith(f".{extension}")
        assert (carpeta_uploads / url.rsplit("/", 1)[-1]).read_bytes() == contenido
        assert client.get("/api/sitio").json()["logo_url"] == url

    def test_favicon(self, client, admin, carpeta_uploads):
        r = _subir(client, admin, tipo="favicon")
        assert r.status_code == 200
        assert r.json()["favicon_url"].startswith("/uploads/sitio/")
        assert r.json()["logo_url"] != r.json()["favicon_url"]

    def test_svg_se_rechaza(self, client, admin, carpeta_uploads):
        r = _subir(client, admin, contenido=SVG, nombre="logo.svg", mime="image/svg+xml")
        assert r.status_code == 422
        assert "SVG" in r.json()["detail"]
        assert not carpeta_uploads.exists()

    def test_contenido_que_no_coincide_con_el_tipo_se_rechaza(self, client, admin, carpeta_uploads):
        # Un SVG (o cualquier otro archivo) renombrado a .png
        assert _subir(client, admin, contenido=SVG, nombre="logo.png", mime="image/png").status_code == 422
        assert _subir(client, admin, contenido=PNG, nombre="logo.jpg", mime="image/jpeg").status_code == 422
        assert not carpeta_uploads.exists()

    def test_mas_de_un_mb_se_rechaza(self, client, admin, carpeta_uploads):
        grande = PNG + b"\x00" * (1024 * 1024)
        r = _subir(client, admin, contenido=grande)
        assert r.status_code == 422
        assert "1MB" in r.json()["detail"]
        assert not carpeta_uploads.exists()

    def test_solo_admin(self, client, crear_usuario, carpeta_uploads):
        _, h_cliente = crear_usuario()
        _, h_empleado = crear_usuario(roles=("empleado",), con_cliente=False)
        assert _subir(client, h_cliente).status_code == 403
        assert _subir(client, h_empleado).status_code == 403
        assert _subir(client, {}).status_code in (401, 403)
        assert client.delete("/api/admin/sitio/imagen/logo", headers=h_cliente).status_code == 403

    def test_tipo_desconocido(self, client, admin, carpeta_uploads):
        assert _subir(client, admin, tipo="portada").status_code == 404
        assert client.delete("/api/admin/sitio/imagen/portada", headers=admin).status_code == 404

    def test_reemplazar_borra_el_archivo_anterior(self, client, admin, carpeta_uploads):
        primero = _subir(client, admin).json()["logo_url"]
        segundo = _subir(client, admin, contenido=JPG, nombre="b.jpg", mime="image/jpeg").json()["logo_url"]
        assert primero != segundo
        assert not (carpeta_uploads / primero.rsplit("/", 1)[-1]).exists()
        assert (carpeta_uploads / segundo.rsplit("/", 1)[-1]).exists()

    def test_quitar_deja_el_campo_vacio_y_borra_el_archivo(self, client, admin, carpeta_uploads):
        url = _subir(client, admin).json()["logo_url"]
        r = client.delete("/api/admin/sitio/imagen/logo", headers=admin)
        assert r.status_code == 200
        assert r.json()["logo_url"] is None
        assert not (carpeta_uploads / url.rsplit("/", 1)[-1]).exists()
        assert client.get("/api/sitio").json()["logo_url"] is None

    def test_cambiar_la_url_a_mano_borra_la_subida_vieja(self, client, admin, carpeta_uploads):
        url = _subir(client, admin).json()["logo_url"]
        datos = {"nombre_comercial": "Agencia Demo", "logo_url": "/logo.png"}
        assert client.put("/api/admin/sitio", json=datos, headers=admin).status_code == 200
        assert not (carpeta_uploads / url.rsplit("/", 1)[-1]).exists()

    def test_url_publica_del_frontend_nunca_se_borra(self, monkeypatch):
        borradas = []
        monkeypatch.setattr("app.routes.sitio_route.borrar_imagen", lambda url, **_: borradas.append(url))
        from app.routes.sitio_route import _borrar_imagen_sitio

        _borrar_imagen_sitio("/logo-alik-tours-160.png")
        _borrar_imagen_sitio(None)
        _borrar_imagen_sitio("/uploads/sitio/x.png")
        assert borradas == ["/uploads/sitio/x.png"]


class TestMarcaEnElBackend:
    def test_correo_usa_el_nombre_y_logo_del_sitio(self, client, admin, buzon, monkeypatch):
        monkeypatch.setenv("FRONTEND_URL", "https://agenciademo.test")
        datos = {**IDENTIDAD_DEMO, "logo_url": "/logo-demo.png"}
        assert client.put("/api/admin/sitio", json=datos, headers=admin).status_code == 200
        assert asyncio.run(send_welcome_email("cliente@correo.test", "Ana"))
        correo = buzon[-1]
        from email.header import decode_header, make_header

        assert "Agencia Demo" in str(make_header(decode_header(correo["Subject"])))
        partes = {
            p.get_content_type(): p.get_payload(decode=True).decode()
            for p in correo.walk()
            if p.get_payload(decode=True)
        }
        for contenido in partes.values():
            assert "Agencia Demo" in contenido
            assert "Alik" not in contenido
        assert 'src="https://agenciademo.test/logo-demo.png"' in partes["text/html"]
        assert "Viajes de prueba" in partes["text/html"]

    def test_correo_sin_logo_publicable_muestra_la_inicial(self, client, admin, buzon, monkeypatch):
        monkeypatch.delenv("FRONTEND_URL", raising=False)
        datos = {**IDENTIDAD_DEMO, "logo_url": "/uploads/sitio/x.png"}
        client.put("/api/admin/sitio", json=datos, headers=admin)
        asyncio.run(send_welcome_email("cliente@correo.test", "Ana"))
        html = next(
            p.get_payload(decode=True).decode() for p in buzon[-1].walk() if p.get_content_type() == "text/html"
        )
        assert "<img" not in html
        assert ">A</td>" in html

    def test_nombre_escapado_en_html(self, client, admin, buzon):
        datos = {**IDENTIDAD_DEMO, "nombre_comercial": "Viajes & Co"}
        client.put("/api/admin/sitio", json=datos, headers=admin)
        asyncio.run(send_welcome_email("cliente@correo.test", "Ana"))
        html = next(
            p.get_payload(decode=True).decode() for p in buzon[-1].walk() if p.get_content_type() == "text/html"
        )
        assert "Viajes &amp; Co" in html

    def test_por_defecto_sin_fila_ni_cache(self, db):
        assert marca.obtener_marca().nombre == "Alik Tours"
        assert marca.obtener_marca(db).nombre == "Alik Tours"
        assert marca.obtener_marca().equipo == "Equipo Alik Tours"

    def test_lee_la_cache_publica(self, client, admin):
        client.put("/api/admin/sitio", json=IDENTIDAD_DEMO, headers=admin)
        marca.olvidar_para_tests()
        client.get("/api/sitio")  # llena la caché
        marca.olvidar_para_tests()
        assert marca.obtener_marca().nombre == "Agencia Demo"

    def test_error_al_leer_la_base_no_rompe(self):
        class Rota:
            def query(self, *a, **k):
                raise RuntimeError("sin base")

        assert marca.obtener_marca(Rota()).nombre == "Alik Tours"

    def test_url_absoluta(self, monkeypatch):
        from app.core.config import settings

        monkeypatch.setenv("FRONTEND_URL", "https://front.test/")
        monkeypatch.setattr(settings, "BACKEND_PUBLIC_URL", "https://api.test")
        assert marca.url_absoluta(None) is None
        assert marca.url_absoluta("https://cdn.test/l.png") == "https://cdn.test/l.png"
        assert marca.url_absoluta("/logo.png") == "https://front.test/logo.png"
        assert marca.url_absoluta("/uploads/sitio/l.png") == "https://api.test/uploads/sitio/l.png"
        assert marca.url_absoluta("javascript:alert(1)") is None
        monkeypatch.setattr(settings, "BACKEND_PUBLIC_URL", "")
        assert marca.url_absoluta("/uploads/sitio/l.png") is None

    def test_firma_del_equipo_en_pqr_y_comunidad(self, client, admin):
        from app.routes.comunidad_route import nombre_equipo
        from app.services.pqr_service import nombre_usuario

        client.put("/api/admin/sitio", json=IDENTIDAD_DEMO, headers=admin)
        assert nombre_usuario(None) == "Equipo Agencia Demo"
        assert nombre_equipo() == "Agencia Demo · Equipo"
