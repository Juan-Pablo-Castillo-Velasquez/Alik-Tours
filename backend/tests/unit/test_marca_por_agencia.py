"""La identidad recordada en memoria es por agencia: un correo de una
agencia nunca sale con la marca de otra."""

from app.core.agencia import usar_agencia
from app.services import marca


def test_marca_recordada_no_se_mezcla_entre_agencias(monkeypatch):
    monkeypatch.setattr(marca, "get_cached", lambda _clave: None)
    marca.olvidar_para_tests()
    with usar_agencia(1):
        marca.recordar({"nombre_comercial": "Agencia Uno"})
    with usar_agencia(2):
        marca.recordar({"nombre_comercial": "Agencia Dos"})
    with usar_agencia(1):
        assert marca.obtener_marca().nombre == "Agencia Uno"
    with usar_agencia(2):
        assert marca.obtener_marca().nombre == "Agencia Dos"
    with usar_agencia(3):
        assert marca.obtener_marca().nombre == marca.marca_por_defecto().nombre
    marca.olvidar_para_tests()
