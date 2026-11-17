from datetime import datetime
from typing import Literal
from pydantic import BaseModel, ConfigDict, Field, field_validator


ConditionType = Literal["good", "fair", "poor"]
TaskType = Literal["watering", "pruning", "inspection"]
TaskStatusType = Literal["pending", "in_progress", "done"]


class SpeciesOut(BaseModel):
    id: str
    name_ru: str
    name_kk: str
    latin_name: str
    description: str


class SpeciesPrediction(BaseModel):
    species_id: str
    species_name: str
    latin_name: str
    probability: float = Field(..., ge=0.0, le=1.0)


class PredictResponse(BaseModel):
    predictions: list[SpeciesPrediction]
    model_version: str
    # plantnet — настоящее распознавание; heuristic — грубая оценка по цвету, только подсказка
    source: Literal["plantnet", "heuristic"] = "heuristic"
    # Лучший вариант Pl@ntNet, если такого вида нет в справочнике
    top_other: str | None = None


class CareTaskCreate(BaseModel):
    # Тот же client_id уйдёт в офлайн-очередь, если ответ не дошёл, — дубля не будет
    client_id: str | None = Field(default=None, max_length=64)
    task_type: TaskType
    notes: str | None = Field(default=None, max_length=1000)
    photo_before_url: str | None = Field(default=None, max_length=500)


class CareTaskUpdate(BaseModel):
    status: TaskStatusType | None = None
    notes: str | None = Field(default=None, max_length=1000)
    photo_after_url: str | None = Field(default=None, max_length=500)
    # Результат ухода/осмотра: обновляет паспорт дерева при закрытии задачи
    tree_condition: ConditionType | None = None
    tree_height_m: float | None = Field(default=None, gt=0.0, le=100.0)


class CareTaskOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    tree_id: int
    client_id: str | None = None
    task_type: str
    status: str
    notes: str | None
    photo_before_url: str | None
    photo_after_url: str | None
    created_at: datetime
    completed_at: datetime | None


class TreeCreate(BaseModel):
    client_id: str | None = Field(default=None, max_length=64)
    species: str = Field(..., min_length=2, max_length=120)
    height_m: float = Field(..., gt=0.0, le=100.0)
    condition: ConditionType = "good"
    latitude: float = Field(..., ge=-90.0, le=90.0)
    longitude: float = Field(..., ge=-180.0, le=180.0)
    photo_url: str | None = Field(default=None, max_length=500)
    notes: str | None = Field(default=None, max_length=1000)
    is_demo: bool = False
    # Когда дерево внесли на телефоне (офлайн-очередь уходит позже). Нет — время сервера.
    created_at: datetime | None = None

    @field_validator("species")
    @classmethod
    def validate_species(cls, v: str) -> str:
        s = v.strip()
        if len(s) < 2:
            raise ValueError("Название вида не может состоять из пробелов")
        return s

    @field_validator("notes")
    @classmethod
    def clean_notes(cls, v: str | None) -> str | None:
        return v.strip() if v else None


class TreeUpdate(BaseModel):
    """Исправление паспорта. Передаются только изменяемые поля."""

    species: str | None = Field(default=None, min_length=2, max_length=120)
    height_m: float | None = Field(default=None, gt=0.0, le=100.0)
    condition: ConditionType | None = None
    latitude: float | None = Field(default=None, ge=-90.0, le=90.0)
    longitude: float | None = Field(default=None, ge=-180.0, le=180.0)
    photo_url: str | None = Field(default=None, max_length=500)
    notes: str | None = Field(default=None, max_length=1000)


class TreeOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    client_id: str | None
    species: str
    height_m: float
    condition: str
    latitude: float
    longitude: float
    photo_url: str | None
    notes: str | None
    is_demo: bool
    created_at: datetime


class TreeDetailOut(TreeOut):
    tasks: list[CareTaskOut] = []


class GeoJSONGeometry(BaseModel):
    type: Literal["Point"] = "Point"
    coordinates: list[float]


class GeoJSONFeature(BaseModel):
    type: Literal["Feature"] = "Feature"
    id: int
    geometry: GeoJSONGeometry
    properties: TreeOut


class TreeFeatureCollection(BaseModel):
    type: Literal["FeatureCollection"] = "FeatureCollection"
    features: list[GeoJSONFeature]


class OfflineTaskCreate(BaseModel):
    """Задача, поставленная на телефоне без сети.

    Дерево указывается серверным id или client_id (если само дерево тоже ещё
    в очереди и уходит в этом же пакете).
    """

    client_id: str = Field(..., min_length=1, max_length=64)
    tree_id: int | None = None
    tree_client_id: str | None = Field(default=None, max_length=64)
    task_type: TaskType
    notes: str | None = Field(default=None, max_length=1000)
    photo_before_url: str | None = Field(default=None, max_length=500)
    created_at: datetime | None = None


class OfflineTaskUpdate(BaseModel):
    """Закрытие задачи на телефоне без сети. Задача — по id или по client_id."""

    op_id: str = Field(..., min_length=1, max_length=64)
    task_id: int | None = None
    task_client_id: str | None = Field(default=None, max_length=64)
    status: TaskStatusType = "done"
    photo_after_url: str | None = Field(default=None, max_length=500)
    tree_condition: ConditionType | None = None
    tree_height_m: float | None = Field(default=None, gt=0.0, le=100.0)
    completed_at: datetime | None = None


class OfflineSyncRequest(BaseModel):
    trees: list[TreeCreate] = []
    tasks: list[OfflineTaskCreate] = []
    task_updates: list[OfflineTaskUpdate] = []


class OfflineItemResult(BaseModel):
    """Итог по одной записи очереди. rejected — повторять бессмысленно (дерево удалено и т.п.)."""

    client_id: str
    status: Literal["created", "duplicate", "updated", "rejected"]
    id: int | None = None
    detail: str | None = None


class OfflineSyncResponse(BaseModel):
    synced: int
    skipped_duplicates: int
    trees: list[TreeOut]
    task_results: list[OfflineItemResult] = []
    task_update_results: list[OfflineItemResult] = []
