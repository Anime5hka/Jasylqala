"""Пилотный квартал Актау.

Кейс: «Пилот — 1 квартал, 300 деревьев». Для пилота выбран 10 микрорайон —
жилой квартал в центре города с большой зелёной зоной.

Граница взята из OpenStreetMap (way 327567974, place=neighbourhood «10 шағын аудан»,
© участники OpenStreetMap, ODbL). Если пилот решено проводить в другом квартале —
замените полигон здесь и во frontend/src/pilot.ts (файлы должны совпадать).
"""

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.models import CareTask, Tree

PILOT_ID = "aktau-mkr-10"
PILOT_NAME = "10 микрорайон"
PILOT_TARGET_TREES = 300

# [lon, lat], замкнутое кольцо (первая точка = последняя), WGS84
PILOT_POLYGON: list[list[float]] = [
    [51.152945, 43.652411],
    [51.15304, 43.652449],
    [51.153191, 43.652462],
    [51.155625, 43.652638],
    [51.15737, 43.652752],
    [51.158357, 43.652899],
    [51.159355, 43.653221],
    [51.161321, 43.654207],
    [51.162862, 43.652771],
    [51.163838, 43.653311],
    [51.166467, 43.650598],
    [51.166446, 43.650229],
    [51.166411, 43.650052],
    [51.166301, 43.649935],
    [51.165857, 43.649678],
    [51.164033, 43.648728],
    [51.163594, 43.648603],
    [51.163151, 43.648506],
    [51.162497, 43.648471],
    [51.162229, 43.648466],
    [51.161848, 43.648461],
    [51.160523, 43.648441],
    [51.158829, 43.648462],
    [51.158488, 43.648445],
    [51.158152, 43.648377],
    [51.157791, 43.648234],
    [51.157309, 43.647986],
    [51.157211, 43.647936],
    [51.157137, 43.647915],
    [51.157064, 43.647917],
    [51.156963, 43.647955],
    [51.156765, 43.648148],
    [51.156735, 43.648221],
    [51.156038, 43.648936],
    [51.155874, 43.649034],
    [51.154879, 43.65006],
    [51.153295, 43.651622],
    [51.152836, 43.65209],
    [51.152801, 43.652184],
    [51.152792, 43.652256],
    [51.152831, 43.652325],
    [51.152945, 43.652411],
]


def point_in_pilot(lat: float, lon: float) -> bool:
    """Ray casting: работает без PostGIS (SQLite, тесты, офлайн-логика)."""
    inside = False
    ring = PILOT_POLYGON
    for i in range(len(ring) - 1):
        x1, y1 = ring[i]
        x2, y2 = ring[i + 1]
        if (y1 > lat) != (y2 > lat):
            x_cross = x1 + (lat - y1) * (x2 - x1) / (y2 - y1)
            if lon < x_cross:
                inside = not inside
    return inside


def _polygon_wkt() -> str:
    return "POLYGON((" + ", ".join(f"{lon} {lat}" for lon, lat in PILOT_POLYGON) + "))"


def pilot_tree_ids(db: Session) -> list[int]:
    if db.bind is not None and db.bind.dialect.name == "postgresql":
        rows = db.execute(
            text(
                "SELECT id FROM trees "
                "WHERE deleted_at IS NULL "
                "AND ST_Contains(ST_GeomFromText(:wkt, 4326), geom)"
            ),
            {"wkt": _polygon_wkt()},
        )
        return [r[0] for r in rows]
    return [
        tree_id
        for tree_id, lat, lon in db.query(Tree.id, Tree.latitude, Tree.longitude).filter(
            Tree.deleted_at.is_(None)
        )
        if point_in_pilot(lat, lon)
    ]


def pilot_summary(db: Session) -> dict:
    ids = pilot_tree_ids(db)
    trees = db.query(Tree).filter(Tree.id.in_(ids)).all() if ids else []

    by_species: dict[str, int] = {}
    by_condition = {"good": 0, "fair": 0, "poor": 0}
    real = 0
    for t in trees:
        by_species[t.species] = by_species.get(t.species, 0) + 1
        by_condition[t.condition] = by_condition.get(t.condition, 0) + 1
        if not t.is_demo:
            real += 1

    open_tasks = (
        db.query(CareTask)
        .filter(CareTask.tree_id.in_(ids), CareTask.status != "done")
        .count()
        if ids
        else 0
    )

    return {
        "id": PILOT_ID,
        "name": PILOT_NAME,
        "target_trees": PILOT_TARGET_TREES,
        "trees_total": len(trees),
        "trees_real": real,
        "progress": round(min(real / PILOT_TARGET_TREES, 1.0), 4),
        "by_species": dict(sorted(by_species.items(), key=lambda kv: -kv[1])),
        "by_condition": by_condition,
        "open_tasks": open_tasks,
        "boundary": {
            "type": "Feature",
            "properties": {"id": PILOT_ID, "name": PILOT_NAME},
            "geometry": {"type": "Polygon", "coordinates": [PILOT_POLYGON]},
        },
    }
