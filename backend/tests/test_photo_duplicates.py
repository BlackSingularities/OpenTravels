import base64

from fastapi.testclient import TestClient

# Distinct from the 1x1 PNG other test files use — sharing bytes with another
# test's fixture would make an unrelated leftover photo look like a duplicate.
_PNG_A = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAMAAAADCAIAAADZSiLoAAAAF0lEQVR4nGPkEpFjYGBgYGBgYoABBAsABvQAQoRo9FQAAAAASUVORK5CYII="
)
# Different dimensions → reliably a different compressed byte size than _PNG_A
# (same-size flat-color PNGs can compress to identical lengths regardless of
# color, so pixel content alone isn't a safe way to force a size difference).
_PNG_B = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAkAAAAJCAIAAABv85FHAAAAFElEQVR4nGM8MS2FAQdgwiUxTOQAwb8B1IfPwcgAAAAASUVORK5CYII="
)


def _create_travel(client: TestClient, headers: dict[str, str]) -> str:
    r = client.post("/api/editor/travels", json={"name": "Duplicate detection"}, headers=headers)
    assert r.status_code == 200
    return r.json()["id"]


def test_reuploading_the_same_file_is_flagged_as_a_duplicate(client: TestClient, admin_token: str):
    headers = {"Authorization": f"Bearer {admin_token}"}
    travel_id = _create_travel(client, headers)

    first = client.post(
        "/api/editor/photos/upload",
        headers=headers,
        files={"file": ("a.png", _PNG_A, "image/png")},
        data={"travel_id": travel_id},
    )
    assert first.status_code == 200
    assert "duplicateOfId" not in first.json()
    first_id = first.json()["id"]

    second = client.post(
        "/api/editor/photos/upload",
        headers=headers,
        files={"file": ("a-copy.png", _PNG_A, "image/png")},
        data={"travel_id": travel_id},
    )
    assert second.status_code == 200
    assert second.json()["duplicateOfId"] == first_id


def test_different_files_are_not_flagged(client: TestClient, admin_token: str):
    headers = {"Authorization": f"Bearer {admin_token}"}
    travel_id = _create_travel(client, headers)

    client.post(
        "/api/editor/photos/upload",
        headers=headers,
        files={"file": ("a.png", _PNG_A, "image/png")},
        data={"travel_id": travel_id},
    )
    r = client.post(
        "/api/editor/photos/upload",
        headers=headers,
        files={"file": ("b.png", _PNG_B, "image/png")},
        data={"travel_id": travel_id},
    )
    assert r.status_code == 200
    assert "duplicateOfId" not in r.json()
