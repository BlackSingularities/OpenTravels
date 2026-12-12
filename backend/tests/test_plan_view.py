from fastapi.testclient import TestClient

from app.services import plan_view_service as view_svc


def _travel(client, headers):
    tid = client.post('/api/editor/travels', json={
        'name': 'Neapol', 'startDate': '2027-01-23', 'endDate': '2027-01-25', 'participants': ['Adam', 'Ada'],
    }, headers=headers).json()['id']
    client.post(f'/api/editor/travels/{tid}/accommodations', json={
        'name': 'Il Panaro', 'city': 'Neapol', 'coordinates': [40.85, 14.26], 'checkIn': '2027-01-23T15:00', 'checkOut': '2027-01-25T10:00',
    }, headers=headers)
    return tid


VIEW = {
    'party': [{'name': 'Adam'}, {'name': 'Ada', 'age': 12}],
    'modules': {
        'overview': {'title': 'Neapol', 'lede': 'Krótko', 'highlights': ['Capri']},
        'days': [{'date': '2027-01-24', 'title': 'Capri', 'items': [
            {'id': 'walk1', 'time': '08:15', 'kind': 'transport', 'mode': 'walk', 'title': 'Pieszo do portu', 'duration': 20,
             'from': {'name': 'Il Panaro', 'lat': 40.85, 'lon': 14.26}, 'to': {'name': 'Calata Massa', 'lat': 40.838, 'lon': 14.256}},
            {'id': 'sight1', 'time': '11:00', 'kind': 'sight', 'title': 'Ogrody Augusta', 'price': 2.5, 'currency': 'EUR',
             'place': {'name': 'Giardini di Augusto', 'lat': 40.547, 'lon': 14.243}},
            {'id': 'bad', 'time': '25:99', 'kind': 'nonsense', 'title': 'x', 'mode': 'rocket', 'path': [[1, 2]]},
        ]}],
        'bookings': {'items': [{'title': 'Prom', 'status': 'done'}]},
        'tips': {'items': [{'tone': 'warn', 'text': 'Ostatni prom 18:00'}]},
    },
}


def test_view_is_validated_saved_and_survives_metadata_save(client: TestClient, admin_token: str):
    h = {'Authorization': f'Bearer {admin_token}'}
    tid = _travel(client, h)
    assert client.put(f'/api/editor/travels/{tid}/plan-view', json={'modules': {'bookings': {'items': [{'title': ''}]}}}, headers=h).status_code == 422
    saved = client.put(f'/api/editor/travels/{tid}/plan-view', json={**VIEW, 'modules': {**VIEW['modules'], 'bookings': {'items': [{'title': 'Prom', 'status': 'done'}]}}}, headers=h).json()
    bad = saved['modules']['days'][0]['items'][2]
    assert bad['kind'] == 'note' and 'time' not in bad and 'mode' not in bad and 'path' not in bad
    assert client.put(f'/api/editor/travels/{tid}', json={'name': 'Neapol 2027', 'startDate': '2027-01-23', 'endDate': '2027-01-25', 'participants': ['Adam', 'Ada']}, headers=h).status_code == 200
    got = client.get(f'/api/travels/{tid}/plan-view', headers=h).json()
    assert got['view']['modules']['overview']['title'] == 'Neapol'
    assert got['facts']['people'] == 2 and got['facts']['children'] == [{'name': 'Ada', 'age': 12}]
    assert got['facts']['stays'][0]['name'] == 'Il Panaro'
    assert got['facts']['travel']['days'] == ['2027-01-23', '2027-01-24', '2027-01-25']


def test_execute_moves_items_into_real_data(client: TestClient, admin_token: str):
    h = {'Authorization': f'Bearer {admin_token}'}
    tid = _travel(client, h)
    client.put(f'/api/editor/travels/{tid}/plan-view', json=VIEW, headers=h)
    dry = client.post(f'/api/editor/travels/{tid}/plan-view/items/walk1/execute', json={'dryRun': True}, headers=h).json()
    assert dry['kind'] == 'otherTransport' and dry['record']['type'] == 'walk'
    assert dry['record']['departureTime'] == '2027-01-24T08:15' and dry['record']['arrivalTime'] == '2027-01-24T08:35'
    res = client.post(f'/api/editor/travels/{tid}/plan-view/items/walk1/execute', json={}, headers=h).json()
    assert res['recordRef']['kind'] == 'otherTransport'
    transports = client.get(f'/api/travels/{tid}/transport', headers=h).json()
    assert any(t.get('to') == 'Calata Massa' for t in transports['other'])
    # activity with the edited price: 2 people × 2.5 → overridden to 4
    res = client.post(f'/api/editor/travels/{tid}/plan-view/items/sight1/execute', json={'record': {'price': 4}}, headers=h).json()
    acts = client.get(f'/api/travels/{tid}/expense-items', headers=h).json()
    assert [a['price'] for a in acts if a['name'] == 'Ogrody Augusta'] == [4]
    item = res['view']['modules']['days'][0]['items'][1]
    assert item['status'] == 'done' and item['recordRef']['kind'] == 'activity'
    back = client.post(f'/api/editor/travels/{tid}/plan-view/items/sight1/status', json={'status': 'planned'}, headers=h).json()
    assert 'recordRef' not in back['modules']['days'][0]['items'][1]
    assert client.post(f'/api/editor/travels/{tid}/plan-view/items/nope/execute', json={}, headers=h).status_code == 404


def test_generate_day_keeps_done_items_and_only_touches_that_day(client: TestClient, admin_token: str, monkeypatch):
    h = {'Authorization': f'Bearer {admin_token}'}
    tid = _travel(client, h)
    view = {**VIEW, 'modules': {**VIEW['modules'], 'days': VIEW['modules']['days'] + [{'date': '2027-01-25', 'title': 'Wylot', 'items': []}]}}
    view['modules']['days'][0]['items'][0]['status'] = 'done'
    client.put(f'/api/editor/travels/{tid}/plan-view', json=view, headers=h)
    client.put(f'/api/editor/travels/{tid}/plan', json={'blocks': [{'id': 'b', 'type': 'text', 'md': 'Capri promem'}]}, headers=h)
    calls = []

    def fake_ai(system, prompt, user_id, images=None, op=''):
        calls.append(prompt)
        return {'title': 'Capri nowe', 'items': [
            {'time': '08:15', 'kind': 'transport', 'title': 'Pieszo do portu'},
            {'time': '09:00', 'kind': 'transport', 'mode': 'ferry', 'title': 'Prom na Capri', 'to': {'name': 'Marina Grande', 'query': 'Marina Grande, Capri'}},
        ]}, 'test-model'

    monkeypatch.setattr(view_svc, '_ai', fake_ai)
    monkeypatch.setattr(view_svc, '_default_geocode', lambda: (lambda q: {'lat': 40.556, 'lon': 14.237}))
    res = client.post(f'/api/editor/travels/{tid}/plan-view/generate', json={'scope': 'day:2027-01-24'}, headers=h)
    assert res.status_code == 200, res.text
    days = {d['date']: d for d in res.json()['modules']['days']}
    assert days['2027-01-24']['title'] == 'Capri nowe'
    titles = [i['title'] for i in days['2027-01-24']['items']]
    assert titles == ['Pieszo do portu', 'Prom na Capri']  # the done walk survives, no duplicate
    assert days['2027-01-24']['items'][0]['status'] == 'done'
    assert days['2027-01-24']['items'][1]['to']['lat'] == 40.556 and 'query' not in days['2027-01-24']['items'][1]['to']
    assert days['2027-01-25']['title'] == 'Wylot'
    assert len(calls) == 1 and 'Il Panaro' in calls[0] and '"age":12' in calls[0]
    undone = client.post(f'/api/editor/travels/{tid}/plan-view/undo', headers=h).json()
    assert undone['modules']['days'][0]['title'] == 'Capri'


def test_image_block_in_scratchpad(client: TestClient, admin_token: str):
    h = {'Authorization': f'Bearer {admin_token}'}
    tid = _travel(client, h)
    blocks = [{'id': 'i', 'type': 'image', 'title': 'Trasa do portu', 'images': [
        {'url': '/api/images/uploads/1/plan/a.png', 'caption': 'Pieszo 20 min'}, {'url': 'javascript:x'}]}]
    assert client.put(f'/api/editor/travels/{tid}/plan', json={'blocks': blocks}, headers=h).status_code == 200
    plan = client.get(f'/api/travels/{tid}', headers=h).json()['plan']
    imgs = plan['blocks'][0]['images']
    assert len(imgs) == 1 and 'sig=' in imgs[0]['url']
    from app.services.travel_plan_service import plan_as_text
    assert 'Pieszo 20 min' in plan_as_text(plan['blocks'])


def test_generated_text_has_no_em_dashes():
    from app.services.openrouter_client import extract_json
    from app.services.text_style import plain_dashes

    assert plain_dashes("Monreale — katedra") == "Monreale, katedra"
    assert plain_dashes("17—23 stycznia") == "17–23 stycznia"
    assert plain_dashes("— punkt\n— drugi") == "- punkt\n- drugi"
    assert plain_dashes("Przyjazd ok. 23:30 – poproś o kod") == "Przyjazd ok. 23:30, poproś o kod"
    assert plain_dashes("03–04.08, 10–15 min") == "03–04.08, 10–15 min"
    out = extract_json('{"title": "Capri — rejs", "items": [{"note": "Prom — 9:00 — Marina Grande."}]}')
    assert "—" not in str(out)
    assert out["items"][0]["note"] == "Prom, 9:00, Marina Grande."


def test_booking_deadline_hangs_on_the_visit_day():
    from app.services.plan_view_service import _clean_booking, _FRAME_PROMPT

    b = _clean_booking({"title": "Bilet", "forDate": "2027-01-23", "buyDaysBefore": 14, "opensDaysBefore": 60, "due": "2026-12-20"})
    assert b["due"] == "2027-01-09" and b["opens"] == "2026-11-24"
    late = _clean_booking({"title": "Bilet", "forDate": "2027-01-23", "due": "2027-02-01"})
    assert late["due"] == "2027-01-23"
    assert "buyDaysBefore" in _FRAME_PROMPT and '"due"' not in _FRAME_PROMPT
