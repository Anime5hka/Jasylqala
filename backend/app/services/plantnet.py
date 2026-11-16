"""Определение вида по фото через Pl@ntNet API (https://my.plantnet.org).

Ключ хранится только на сервере (PLANTNET_API_KEY). Pl@ntNet знает тысячи видов;
из его ответа оставляем только виды справочника Jasylqala. Сопоставление идёт по роду:
в справочнике каждый род встречается один раз, а Pl@ntNet часто путает близкие виды
одного рода (Ulmus pumila / Ulmus minor), так что баллы рода складываются.
"""

from __future__ import annotations

import asyncio
import io
import logging
from dataclasses import dataclass

import httpx
from PIL import Image, ImageOps

from app.schemas import SpeciesPrediction
from app.species_data import SPECIES_CATALOG, SpeciesInfo

logger = logging.getLogger(__name__)
# Pl@ntNet принимает ключ только в адресе (?api-key=), а httpx на уровне INFO пишет адрес
# каждого запроса в лог. Глушим, чтобы ключ не попал в логи Render.
logging.getLogger("httpx").setLevel(logging.WARNING)
logging.getLogger("httpcore").setLevel(logging.WARNING)

PLANTNET_URL = "https://my-api.plantnet.org/v2/identify/{project}"
MODEL_VERSION = "plantnet-v2"
# Короче таймаута фронтенда даже с учётом просыпания Render
REQUEST_TIMEOUT_S = 12.0
MAX_SIDE_PX = 1600

_BY_GENUS: dict[str, SpeciesInfo] = {
    s.latin_name.split()[0].lower(): s for s in SPECIES_CATALOG
}


class PlantNetUnavailable(Exception):
    """Pl@ntNet не ответил или вернул ошибку — нужен запасной вариант."""


@dataclass
class PlantNetResult:
    predictions: list[SpeciesPrediction]
    # Лучший вариант Pl@ntNet, если его нет в справочнике (подсказка «похоже на другой вид»)
    top_other: str | None


def prepare_image(image_bytes: bytes) -> bytes:
    """Уменьшает фото с телефона и поворачивает по EXIF: меньше трафика и быстрее ответ."""
    with Image.open(io.BytesIO(image_bytes)) as img:
        img = ImageOps.exif_transpose(img).convert("RGB")
        img.thumbnail((MAX_SIDE_PX, MAX_SIDE_PX))
        out = io.BytesIO()
        img.save(out, format="JPEG", quality=85)
    return out.getvalue()


def _name(obj: object) -> str:
    if isinstance(obj, dict):
        return str(obj.get("scientificNameWithoutAuthor") or obj.get("scientificName") or "")
    return ""


def map_results(payload: dict) -> PlantNetResult:
    """Ответ Pl@ntNet → до трёх видов справочника с вероятностями."""
    scores: dict[str, float] = {}
    top_other: str | None = None

    for i, item in enumerate(payload.get("results") or []):
        if not isinstance(item, dict):
            continue
        try:
            score = float(item.get("score") or 0.0)
        except (TypeError, ValueError):
            continue
        species = item.get("species") or {}
        species_name = _name(species)
        genus = _name(species.get("genus")) if isinstance(species, dict) else ""
        if not genus and species_name:
            genus = species_name.split()[0]

        match = _BY_GENUS.get(genus.lower())
        if match:
            scores[match.id] = scores.get(match.id, 0.0) + score
        elif i == 0 and species_name:
            top_other = species_name

    by_id = {s.id: s for s in SPECIES_CATALOG}
    ranked = sorted(scores.items(), key=lambda kv: -kv[1])[:3]
    predictions = [
        SpeciesPrediction(
            species_id=sid,
            species_name=by_id[sid].name_ru,
            latin_name=by_id[sid].latin_name,
            probability=round(min(score, 1.0), 4),
        )
        for sid, score in ranked
        if score > 0
    ]
    return PlantNetResult(predictions=predictions, top_other=top_other)


async def identify(
    image_bytes: bytes,
    api_key: str,
    project: str = "all",
    transport: httpx.AsyncBaseTransport | None = None,
) -> PlantNetResult:
    try:
        # Pillow грузит процессор — уводим из event loop, чтобы не тормозить другие запросы
        jpeg = await asyncio.to_thread(prepare_image, image_bytes)
    except Exception as exc:  # битое/обрезанное фото, странный EXIF, слишком большое
        raise PlantNetUnavailable(f"не удалось подготовить фото: {type(exc).__name__}") from exc

    url = PLANTNET_URL.format(project=project)
    params = {"api-key": api_key, "include-related-images": "false"}

    async with httpx.AsyncClient(timeout=REQUEST_TIMEOUT_S, transport=transport) as client:
        resp = None
        # organs=auto: Pl@ntNet сам определяет, лист это, кора или дерево целиком.
        # Повтор с "leaf" — только если сервер отверг именно параметр organs.
        for organ in ("auto", "leaf"):
            try:
                resp = await client.post(
                    url,
                    params=params,
                    files={"images": ("tree.jpg", jpeg, "image/jpeg")},
                    data={"organs": organ},
                )
            except httpx.HTTPError as exc:
                raise PlantNetUnavailable(f"нет связи: {type(exc).__name__}") from exc
            if not (resp.status_code == 400 and "organ" in resp.text.lower()):
                break

    assert resp is not None
    if resp.status_code == 404:
        # Pl@ntNet не нашёл растение на фото
        return PlantNetResult(predictions=[], top_other=None)
    if resp.status_code != 200:
        logger.warning("Pl@ntNet ответил %s: %s", resp.status_code, resp.text[:300])
        raise PlantNetUnavailable(f"HTTP {resp.status_code}")
    try:
        return map_results(resp.json())
    except ValueError as exc:
        raise PlantNetUnavailable("ответ не JSON") from exc
