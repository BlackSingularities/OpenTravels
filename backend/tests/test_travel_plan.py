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
