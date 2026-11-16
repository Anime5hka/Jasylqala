import asyncio

import httpx
import pytest

from app.config import get_settings
from app.services import plantnet
from tests.conftest import make_test_image_bytes


def _result(score: float, species: str, genus: str | None = None) -> dict:
    sp: dict = {"scientificNameWithoutAuthor": species}
    if genus is not None:
        sp["genus"] = {"scientificNameWithoutAuthor": genus}
    return {"score": score, "species": sp}


def test_map_results_keeps_catalog_species_and_sums_genus():
    payload = {
        "results": [
            _result(0.50, "Ulmus pumila", "Ulmus"),
            _result(0.20, "Ulmus minor", "Ulmus"),
            _result(0.10, "Quercus robur", "Quercus"),
            _result(0.05, "Morus alba"),  # без genus: род берётся из названия
        ]
    }
    res = plantnet.map_results(payload)
    ids = [p.species_id for p in res.predictions]
    assert ids == ["ulmus_pumila", "morus_alba"]
    assert res.predictions[0].probability == pytest.approx(0.70)
    assert res.top_other is None


def test_map_results_reports_top_species_outside_catalog():
    res = plantnet.map_results({"results": [_result(0.9, "Quercus robur", "Quercus")]})
    assert res.predictions == []
    assert res.top_other == "Quercus robur"


def test_map_results_tolerates_garbage():
    assert plantnet.map_results({}).predictions == []
    assert plantnet.map_results({"results": [None, {"score": "x"}, {}]}).predictions == []


def _identify(handler) -> plantnet.PlantNetResult:
    return asyncio.run(
        plantnet.identify(make_test_image_bytes(), "KEY", transport=httpx.MockTransport(handler))
    )


def test_identify_sends_key_and_image():
    seen = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["url"] = str(request.url)
        seen["body"] = request.content
        return httpx.Response(200, json={"results": [_result(0.8, "Populus alba", "Populus")]})

    res = _identify(handler)
    assert "/v2/identify/all" in seen["url"]
    assert "api-key=KEY" in seen["url"]
    assert b'name="images"' in seen["body"] and b'name="organs"' in seen["body"]
    assert res.predictions[0].species_id == "populus_alba"


def test_identify_not_a_plant_returns_empty():
    res = _identify(lambda r: httpx.Response(404, json={"message": "Species not found"}))
    assert res.predictions == []


def test_identify_retries_with_leaf_when_auto_rejected():
    organs = []

    def handler(request: httpx.Request) -> httpx.Response:
        organs.append(b"auto" in request.content)
        if organs[-1]:
            return httpx.Response(400, json={"message": "Invalid organs value"})
        return httpx.Response(200, json={"results": [_result(0.6, "Tamarix ramosissima")]})

    res = _identify(handler)
    assert organs == [True, False]
    assert res.predictions[0].species_id == "tamarix_ramosissima"


def test_identify_other_400_is_not_retried():
    calls = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(1)
        return httpx.Response(400, json={"message": "Image too small"})

    with pytest.raises(plantnet.PlantNetUnavailable):
        _identify(handler)
    assert len(calls) == 1  # второй запрос не тратит лимит


def test_identify_broken_image_raises_unavailable():
    with pytest.raises(plantnet.PlantNetUnavailable):
        asyncio.run(plantnet.identify(b"\xff\xd8\xff not really a jpeg", "KEY"))


def test_endpoint_truncated_photo_falls_back_instead_of_500(client, monkeypatch):
    _with_key(client)
    monkeypatch.setattr(
        plantnet, "prepare_image", lambda b: (_ for _ in ()).throw(OSError("image file is truncated"))
    )
    resp = client.post("/api/predict-species", files={"file": ("t.png", make_test_image_bytes(), "image/png")})
    assert resp.status_code == 200
    assert resp.json()["source"] == "heuristic"


@pytest.mark.parametrize("status", [401, 429, 500])
def test_identify_errors_raise_unavailable(status):
    with pytest.raises(plantnet.PlantNetUnavailable):
        _identify(lambda r: httpx.Response(status, json={}))


def _with_key(client):
    settings = get_settings().model_copy(update={"plantnet_api_key": "KEY", "max_upload_size_mb": 5})
    client.app.dependency_overrides[get_settings] = lambda: settings


def test_endpoint_uses_plantnet_when_key_set(client, monkeypatch):
    _with_key(client)

    async def fake_identify(image_bytes, api_key, project="all"):
        assert api_key == "KEY"
        return plantnet.map_results({"results": [_result(0.9, "Robinia pseudoacacia")]})

    monkeypatch.setattr(plantnet, "identify", fake_identify)
    resp = client.post("/api/predict-species", files={"file": ("t.png", make_test_image_bytes(), "image/png")})
    assert resp.status_code == 200
    data = resp.json()
    assert data["source"] == "plantnet"
    assert data["predictions"][0]["species_id"] == "robinia_pseudoacacia"


def test_endpoint_falls_back_when_plantnet_down(client, monkeypatch):
    _with_key(client)

    async def broken(*args, **kwargs):
        raise plantnet.PlantNetUnavailable("HTTP 429")

    monkeypatch.setattr(plantnet, "identify", broken)
    resp = client.post("/api/predict-species", files={"file": ("t.png", make_test_image_bytes(), "image/png")})
    assert resp.status_code == 200
    data = resp.json()
    assert data["source"] == "heuristic"
    assert len(data["predictions"]) == 3


def test_status_does_not_leak_key(client):
    _with_key(client)
    resp = client.get("/api/predict-species/status")
    assert resp.json() == {"plantnet_configured": True}
