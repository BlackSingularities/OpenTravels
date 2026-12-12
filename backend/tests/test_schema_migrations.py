import sqlite3

import pytest

from app.schema_migrations import Migration, MigrationError, backup_database, current_version, migrate


def _db(tmp_path):
    path = tmp_path / "data" / "app.db"
    path.parent.mkdir()
    conn = sqlite3.connect(path)
    conn.execute("CREATE TABLE things (id INTEGER PRIMARY KEY, name TEXT)")
    conn.execute("INSERT INTO things (name) VALUES ('a')")
    conn.commit()
    conn.close()
    return path


def _rows(path, sql="SELECT name FROM things ORDER BY id"):
    conn = sqlite3.connect(path)
    try:
        return [r[0] for r in conn.execute(sql)]
    finally:
        conn.close()


def _add(name):
    return lambda conn: conn.execute("INSERT INTO things (name) VALUES (?)", (name,))


def _boom(conn):
    conn.execute("DELETE FROM things")
    raise ValueError("boom")


def test_runs_each_migration_once_and_backs_up_first(tmp_path):
    path = _db(tmp_path)
    steps = [Migration(2, "two", _add("c")), Migration(1, "one", _add("b"))]
    assert migrate(path, migrations=steps) == [1, 2]
    assert migrate(path, migrations=steps) == []
    assert _rows(path) == ["a", "b", "c"]
    backups = list((path.parent / "backups").glob("*.db"))
    assert len(backups) == 1 and _rows(backups[0]) == ["a"]


def test_failed_migration_rolls_back_and_keeps_earlier_steps(tmp_path):
    path = _db(tmp_path)
    with pytest.raises(MigrationError, match="Migracja 2"):
        migrate(path, migrations=[Migration(1, "one", _add("b")), Migration(2, "bad", _boom)])
    assert _rows(path) == ["a", "b"]
    conn = sqlite3.connect(path)
    assert current_version(conn) == 1
    conn.close()


def test_refuses_a_database_from_a_newer_version(tmp_path):
    path = _db(tmp_path)
    migrate(path, migrations=[Migration(1, "one", _add("b")), Migration(2, "two", _add("c"))])
    with pytest.raises(MigrationError, match="nowszą"):
        migrate(path, migrations=[Migration(1, "one", _add("b"))])


def test_fresh_database_needs_no_backup(tmp_path):
    path = _db(tmp_path)
    migrate(path, fresh=True, migrations=[Migration(1, "one", _add("b"))])
    assert not (path.parent / "backups").exists()


def test_old_backups_are_pruned(tmp_path):
    path = _db(tmp_path)
    for _ in range(8):
        backup_database(path, "before-v1")
    assert len(list((path.parent / "backups").glob("*.db"))) == 5
