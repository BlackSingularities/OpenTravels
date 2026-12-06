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


def test_plan_blocks_are_validated_and_mirrored_to_legacy_fields(client: TestClient, admin_token: str):
    headers = {"Authorization": f"Bearer {admin_token}"}
    tid = client.post('/api/editor/travels', json={'name': 'Bloki', 'startDate': '2027-05-01', 'endDate': '2027-05-04'}, headers=headers).json()['id']
    blocks = [
        {'id': 'b1', 'type': 'text', 'md': '## Cel\nAlpy pociągiem'},
        {'id': 'b2', 'type': 'days', 'title': 'Rozpiska', 'rows': [{'id': 'r1', 'date': '2027-05-02', 'time': '', 'place': 'Wiedeń', 'description': 'Muzeum'}]},
        {'id': 'b3', 'type': 'checklist', 'title': 'Przygotowania', 'items': [{'id': 'i1', 'text': 'Paszport', 'done': True}]},
        {'id': 'b4', 'type': 'map', 'title': 'Trasa', 'people': 3, 'currency': 'EUR',
         'places': [{'id': 'p1', 'name': 'Wiedeń', 'lat': 48.2, 'lon': 16.37}, {'id': 'p2', 'name': 'Salzburg', 'lat': 47.8, 'lon': 13.04, 'kind': 'stay', 'nights': 2}],
         'legs': [{'id': 'l1', 'from': 'p1', 'to': 'p2', 'options': [{'mode': 'train', 'price': 39.9, 'priceBasis': 'person', 'chosen': True, 'link': 'javascript:x'}]}]},
    ]
    assert client.put(f'/api/editor/travels/{tid}/plan', json={'blocks': blocks}, headers=headers).status_code == 200
    plan = client.get(f'/api/travels/{tid}', headers=headers).json()['plan']
    assert [b['type'] for b in plan['blocks']] == ['text', 'days', 'checklist', 'map']
    assert plan['days'][0]['place'] == 'Wiedeń'
    assert 'Paszport' in plan['notes'] and 'Wiedeń → Salzburg' in plan['notes']
    opt = plan['blocks'][3]['legs'][0]['options'][0]
    assert opt['chosen'] is True and 'link' not in opt
    bad_leg = [{'id': 'm', 'type': 'map', 'places': [], 'legs': [{'from': 'x', 'to': 'y', 'options': []}]}]
    assert client.put(f'/api/editor/travels/{tid}/plan', json={'blocks': bad_leg}, headers=headers).status_code == 422
    assert client.put(f'/api/editor/travels/{tid}/plan', json={'blocks': [{'type': 'nope'}]}, headers=headers).status_code == 422


def test_plan_ai_map_geocodes_places_and_keeps_one_choice(monkeypatch, client: TestClient, admin_token: str):
    from app.services import travel_plan_service as svc
    headers = {"Authorization": f"Bearer {admin_token}"}
    tid = client.post('/api/editor/travels', json={'name': 'AI mapa', 'startDate': '2027-05-01', 'endDate': '2027-05-04', 'participants': ['A', 'B']}, headers=headers).json()['id']
    fake = {'title': 'Austria', 'currency': 'eur', 'places': [{'name': 'Wiedeń', 'query': 'Vienna'}, {'name': 'Hallstatt', 'query': 'Hallstatt', 'kind': 'stay'}],
            'legs': [{'from': 0, 'to': 1, 'options': [{'mode': 'train', 'price': 40, 'chosen': True}, {'mode': 'bus', 'price': 25, 'chosen': True, 'estimated': True}]}, {'from': 0, 'to': 9}]}
    monkeypatch.setattr(svc, '_ai', lambda *a, **k: fake)
    from app.services import geocoding_service as geo
    monkeypatch.setattr(geo.geocoding_service, 'search', lambda q, limit=5: [{'lat': 48.2, 'lon': 16.3, 'display_name': q}])
    res = client.post(f'/api/editor/travels/{tid}/plan/ai/map', json={'text': 'Wiedeń → Hallstatt pociągiem 40 €'}, headers=headers)
    assert res.status_code == 200, res.text
    block = res.json()
    assert block['type'] == 'map' and block['currency'] == 'EUR' and block['people'] == 2
    assert all('lat' in p for p in block['places'])
    assert len(block['legs']) == 1 and sum(1 for o in block['legs'][0]['options'] if o.get('chosen')) == 1
