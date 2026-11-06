from fastapi.testclient import TestClient


def test_plan_is_isolated_and_survives_metadata_save(client: TestClient, admin_token: str):
    headers = {"Authorization": f"Bearer {admin_token}"}
    tid = client.post('/api/editor/travels', json={'name': 'Plan test', 'startDate': '2027-01-01', 'endDate': '2027-01-02'}, headers=headers).json()['id']
    plan = {'days': [{'id': 'day1', 'date': '2027-01-01', 'time': '10:00', 'place': 'Tokio', 'description': 'Muzeum'}], 'notes': 'Zarezerwować bilety'}
    assert client.put(f'/api/editor/travels/{tid}/plan', json=plan, headers=headers).status_code == 200
    travel = client.get(f'/api/travels/{tid}', headers=headers).json()
    assert travel['name'] == 'Plan test'
    assert travel['plan'] == plan
    assert client.get(f'/api/travels/{tid}/expense-items', headers=headers).json() == []
    assert client.put(f'/api/editor/travels/{tid}', json={'name': 'Nowa nazwa', 'plan': {'days': [], 'notes': 'stary formularz'}}, headers=headers).status_code == 200
    assert client.get(f'/api/travels/{tid}', headers=headers).json()['plan'] == plan
    assert client.put(f'/api/editor/travels/{tid}/plan', json={'days': [], 'notes': ''}, headers=headers).status_code == 200
    assert client.get(f'/api/travels/{tid}', headers=headers).json()['plan'] == {'days': [], 'notes': ''}


def test_plan_rejects_invalid_data_and_unknown_travel(client: TestClient, admin_token: str):
    headers = {"Authorization": f"Bearer {admin_token}"}
    assert client.put('/api/editor/travels/missing/plan', json={'days': [], 'notes': ''}, headers=headers).status_code == 404
    assert client.put('/api/editor/travels/missing/plan', json={'days': [{'description': []}]}, headers=headers).status_code == 422
    assert client.put('/api/editor/travels/missing/plan', json={'days': []}).status_code in (401, 403)


def test_plan_sheets_are_validated_and_preserved(client: TestClient, admin_token: str):
    headers = {"Authorization": f"Bearer {admin_token}"}
    tid = client.post('/api/editor/travels', json={'name': 'Arkusz', 'startDate': '2025-07-24', 'endDate': '2025-07-26'}, headers=headers).json()['id']
    sheet = {
        'id': 's1', 'title': 'Rozpiska', 'kind': 'table', 'source': 'html',
        'view': {'headerRow': True, 'headerCol': True, 'colors': True, 'merge': False, 'transpose': False, 'density': 'compact', 'wrap': True},
        'cells': [[{'v': 'Dzień', 'b': True}, {'v': '24.07.2025', 'cs': 2}, {'v': '', 'x': 1}],
                  [{'v': 'Linia', 'bg': '#1d2a3a', 'href': 'javascript:alert(1)'}, {'v': 'AirAsia', 'href': 'https://airasia.com'}, {'v': '', 'img': 'file:///etc/passwd'}]],
    }
    text_sheet = {'id': 's2', 'title': 'Terminarz', 'kind': 'text', 'text': '17.07 Kraków −1¦🚆→ Wenecja', 'view': {}}
    plan = {'days': [], 'notes': '', 'sheets': [sheet, text_sheet]}
    assert client.put(f'/api/editor/travels/{tid}/plan', json=plan, headers=headers).status_code == 200
    saved = client.get(f'/api/travels/{tid}', headers=headers).json()['plan']['sheets']
    assert saved[0]['cells'][0][1]['cs'] == 2 and saved[0]['cells'][0][2]['x'] == 1
    assert 'href' not in saved[0]['cells'][1][0] and saved[0]['cells'][1][1]['href'] == 'https://airasia.com'
    assert 'img' not in saved[0]['cells'][1][2]
    assert saved[0]['view']['density'] == 'compact'
    assert saved[1]['text'] == text_sheet['text'] and saved[1]['view']['headerRow'] is True
    # Clients that do not know about sheets keep them intact.
    assert client.put(f'/api/editor/travels/{tid}/plan', json={'days': [], 'notes': 'x'}, headers=headers).status_code == 200
    assert len(client.get(f'/api/travels/{tid}', headers=headers).json()['plan']['sheets']) == 2
    bad = {'days': [], 'notes': '', 'sheets': [{'id': 'b', 'kind': 'table', 'cells': [[{'v': 5}]]}]}
    assert client.put(f'/api/editor/travels/{tid}/plan', json=bad, headers=headers).status_code == 422
    assert client.put(f'/api/editor/travels/{tid}/plan', json={'days': [], 'notes': '', 'sheets': [{'kind': 'chart'}]}, headers=headers).status_code == 422
