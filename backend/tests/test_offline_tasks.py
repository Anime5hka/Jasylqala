"""Задачи на уход из офлайн-очереди телефона."""

from datetime import datetime, timedelta, timezone

from sqlalchemy import create_engine, inspect, text

from app.database import init_db

TREE = {
    "species": "Карагач (Вяз приземистый)",
    "height_m": 5,
    "condition": "poor",
    "latitude": 43.6515,
    "longitude": 51.1580,
}


def _tree(client, **over) -> dict:
    resp = client.post("/api/trees", json={**TREE, **over})
    assert resp.status_code == 201
    return resp.json()


def test_offline_task_create_and_close_are_idempotent(client):
    tree = _tree(client)
    batch = {
        "tasks": [
            {
                "client_id": "task-1",
                "tree_id": tree["id"],
                "task_type": "watering",
                "notes": "полив 20 л",
                "created_at": "2026-11-10T08:30:00Z",
            }
        ],
        "task_updates": [
            {
                "op_id": "close-1",
                "task_client_id": "task-1",
                "tree_condition": "good",
                "completed_at": "2026-11-10T09:00:00Z",
            }
        ],
    }
    first = client.post("/api/offline-sync", json=batch).json()
    assert [r["status"] for r in first["task_results"]] == ["created"]
    assert [r["status"] for r in first["task_update_results"]] == ["updated"]

    # Связь оборвалась после ответа — телефон шлёт тот же пакет ещё раз
    second = client.post("/api/offline-sync", json=batch).json()
    assert second["task_results"][0]["status"] == "duplicate"
    assert second["task_results"][0]["id"] == first["task_results"][0]["id"]

    detail = client.get(f"/api/trees/{tree['id']}").json()
    assert detail["condition"] == "good"
    assert len(detail["tasks"]) == 1
    task = detail["tasks"][0]
    assert task["client_id"] == "task-1"
    assert task["status"] == "done"
    # Время с телефона, а не время отправки
    assert task["created_at"].startswith("2026-11-10T08:30")
    assert task["completed_at"].startswith("2026-11-10T09:00")
    # Смена состояния записана в журнал один раз, несмотря на повтор
    assert task["notes"].count("Состояние:") == 1


def test_online_task_then_queued_retry_does_not_duplicate(client):
    """Ответ на создание задачи не дошёл, телефон положил её в очередь с тем же client_id."""
    tree = _tree(client)
    first = client.post(
        f"/api/trees/{tree['id']}/tasks", json={"client_id": "task-x", "task_type": "watering"}
    ).json()
    again = client.post(
        f"/api/trees/{tree['id']}/tasks", json={"client_id": "task-x", "task_type": "watering"}
    ).json()
    assert again["id"] == first["id"]
    queued = client.post(
        "/api/offline-sync",
        json={"tasks": [{"client_id": "task-x", "tree_id": tree["id"], "task_type": "watering"}]},
    ).json()
    assert queued["task_results"][0] == {**queued["task_results"][0], "status": "duplicate", "id": first["id"]}
    assert len(client.get(f"/api/trees/{tree['id']}").json()["tasks"]) == 1


def test_task_for_tree_from_same_batch(client):
    """Дерево и задача к нему внесены без сети и уходят одним пакетом."""
    resp = client.post(
        "/api/offline-sync",
        json={
            "trees": [{**TREE, "client_id": "tree-new"}],
            "tasks": [
                {"client_id": "task-new", "tree_client_id": "tree-new", "task_type": "inspection"}
            ],
        },
    ).json()
    assert resp["synced"] == 1
    assert resp["task_results"][0]["status"] == "created"
    tree_id = resp["trees"][0]["id"]
    assert client.get(f"/api/trees/{tree_id}").json()["tasks"][0]["task_type"] == "inspection"


def test_bad_task_does_not_block_rest_of_queue(client):
    tree = _tree(client)
    gone = _tree(client)
    assert client.delete(f"/api/trees/{gone['id']}").status_code == 204

    resp = client.post(
        "/api/offline-sync",
        json={
            "tasks": [
                {"client_id": "t-gone", "tree_id": gone["id"], "task_type": "watering"},
                {"client_id": "t-missing", "tree_id": 99999, "task_type": "watering"},
                {"client_id": "t-ok", "tree_id": tree["id"], "task_type": "pruning"},
            ],
            "task_updates": [{"op_id": "u-missing", "task_id": 99999}],
        },
    )
    assert resp.status_code == 200
    data = resp.json()
    assert [r["status"] for r in data["task_results"]] == ["rejected", "rejected", "created"]
    assert data["task_update_results"][0]["status"] == "rejected"
    assert len(client.get(f"/api/trees/{tree['id']}").json()["tasks"]) == 1


def test_future_phone_time_is_replaced_with_server_time(client):
    future = (datetime.now(timezone.utc) + timedelta(days=30)).isoformat()
    resp = client.post(
        "/api/offline-sync",
        json={"trees": [{**TREE, "client_id": "tree-future", "created_at": future}]},
    ).json()
    created = datetime.fromisoformat(resp["trees"][0]["created_at"].replace("Z", "+00:00"))
    if created.tzinfo is None:
        created = created.replace(tzinfo=timezone.utc)
    assert created < datetime.now(timezone.utc) + timedelta(minutes=1)


def test_offline_tree_keeps_phone_time(client):
    resp = client.post(
        "/api/offline-sync",
        json={"trees": [{**TREE, "client_id": "tree-old", "created_at": "2026-11-09T07:15:00Z"}]},
    ).json()
    assert resp["trees"][0]["created_at"].startswith("2026-11-09T07:15")


def test_list_tasks_open_filter_and_hides_deleted_trees(client):
    tree = _tree(client)
    gone = _tree(client)
    t1 = client.post(f"/api/trees/{tree['id']}/tasks", json={"task_type": "watering"}).json()
    client.post(f"/api/trees/{tree['id']}/tasks", json={"task_type": "pruning"})
    client.post(f"/api/trees/{gone['id']}/tasks", json={"task_type": "watering"})
    client.patch(f"/api/tasks/{t1['id']}", json={"status": "done"})
    client.delete(f"/api/trees/{gone['id']}")

    # В базе есть и задачи демо-деревьев — смотрим только на свои два дерева
    mine = {tree["id"], gone["id"]}
    all_tasks = [t for t in client.get("/api/tasks").json() if t["tree_id"] in mine]
    assert {t["tree_id"] for t in all_tasks} == {tree["id"]}
    assert len(all_tasks) == 2
    open_tasks = [t for t in client.get("/api/tasks?status=open").json() if t["tree_id"] in mine]
    assert [t["task_type"] for t in open_tasks] == ["pruning"]
    assert all(t["status"] != "done" for t in client.get("/api/tasks?status=open").json())


def test_offline_bundle_includes_tasks(client):
    tree = _tree(client)
    client.post(f"/api/trees/{tree['id']}/tasks", json={"task_type": "watering"})
    bundle = client.get("/api/offline-bundle").json()
    assert any(t["tree_id"] == tree["id"] for t in bundle["tasks"])


def test_init_db_adds_task_client_id_to_existing_table(tmp_path):
    """На Render таблица задач уже есть без client_id — колонка добавляется при старте."""
    engine = create_engine(f"sqlite:///{tmp_path / 'old.db'}")
    with engine.begin() as conn:
        conn.execute(
            text(
                "CREATE TABLE care_tasks (id INTEGER PRIMARY KEY, tree_id INTEGER NOT NULL, "
                "task_type VARCHAR(32) NOT NULL, status VARCHAR(24) NOT NULL, notes TEXT, "
                "photo_before_url VARCHAR(500), photo_after_url VARCHAR(500), "
                "created_at DATETIME NOT NULL, completed_at DATETIME)"
            )
        )
    init_db(engine)
    init_db(engine)
    assert "client_id" in {c["name"] for c in inspect(engine).get_columns("care_tasks")}
    engine.dispose()
