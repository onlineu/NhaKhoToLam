import random

import pytest

import db
import routing
import suggest
from lambda_function import lambda_handler
from sorting import heap_sort, interpolation_search, linear_search, merge_sort

ADMIN = {"username": "boss", "groups": ["admin"]}
STAFF = {"username": "jake", "groups": ["staff"]}


def call(action, payload=None, user=STAFF):
    return lambda_handler({"action": action, "device_id": "DEV-3000", "user": user, "payload": payload or {}}, None)


def test_more_sorts_match_builtin():
    for _ in range(40):
        data = [random.randint(-500, 500) for _ in range(random.randint(0, 200))]
        assert merge_sort(data) == sorted(data) and heap_sort(data) == sorted(data)


def test_merge_sort_is_stable():
    data = [(1, "b"), (0, "x"), (1, "a"), (0, "y")]
    assert merge_sort(data, key=lambda p: p[0]) == [(0, "x"), (0, "y"), (1, "b"), (1, "a")]


def test_searches_agree():
    ids = sorted(random.sample(range(1, 5000), 300))
    for t in random.sample(ids, 30) + [0, 5001, 4999]:
        want = ids.index(t) if t in ids else -1
        assert interpolation_search(ids, t) == want and linear_search(ids, t) == want
    assert interpolation_search([], 1) == -1 and interpolation_search([7], 7) == 0


def test_route_algorithms_agree_and_greedy_is_not_better():
    pts = [(21.0 + random.random() / 10, 105.8 + random.random() / 10) for _ in range(8)]
    d = routing.haversine_matrix(pts)
    for trip in (True, False):
        bf, hk, nn = (routing.solve(a, d, trip) for a in ("brute_force", "held_karp", "nearest_neighbour"))
        assert abs(bf["distance_m"] - hk["distance_m"]) < 0.5
        assert nn["distance_m"] >= bf["distance_m"] - 0.5
        assert sorted(bf["order"]) == sorted(hk["order"]) == list(range(8)) and bf["order"][0] == 0
        assert bf["checked"] == 5040


def test_route_limits():
    d = routing.haversine_matrix([(21.0, 105.8 + i / 100) for i in range(11)])
    with pytest.raises(routing.RouteError):
        routing.solve("brute_force", d)
    assert routing.solve("held_karp", d)["order"][0] == 0


def test_plan_route_action_and_validation(aws):
    pts = [{"lat": 21.03, "lng": 105.85}, {"lat": 21.04, "lng": 105.80}, {"lat": 21.00, "lng": 105.82}]
    r = call("plan_route", {"algorithm": "brute_force", "points": pts})
    assert r["ok"] and r["data"]["distance_source"] == "straight-line" and r["data"]["checked"] == 2
    m = [[0, 10, 20], [10, 0, 5], [20, 5, 0]]
    assert call("plan_route", {"algorithm": "held_karp", "points": pts, "matrix": m})["data"]["distance_source"] == "road"
    for bad in ({"algorithm": "x", "points": pts}, {"algorithm": "held_karp", "points": pts[:1]},
                {"algorithm": "held_karp", "points": pts + [{"lat": 200, "lng": 1}]},
                {"algorithm": "held_karp", "points": pts, "matrix": [[0]]}):
        assert call("plan_route", bad)["status"] == 400


def test_suggestions_trie(aws):
    for i, n in enumerate(("Life Jacket", "Pallet jack", "Safety vest", "Jackfruit Box", "Life Jacket"), 1):
        db.put_item(i, n, "", "A1", "t")
    suggest.invalidate()
    got = lambda q: call("suggest_names", {"q": q})["data"]["suggestions"]
    assert got("j") == ["Jackfruit Box", "Life Jacket", "Pallet jack"]
    assert got("LIF") == ["Life Jacket"] and got("life jac") == ["Life Jacket"] and got("zzz") == []
    db.put_item(9, "Jersey", "", "A1", "t"); suggest.invalidate()
    assert "Jersey" in got("j")


def test_benchmark_is_admin_only_and_uses_real_ids(aws):
    for i in range(1, 60):
        db.put_item(i * 7, f"Item {i}", "", "A1", "t")
    assert call("run_benchmark")["status"] == 403
    r = call("run_benchmark", user=ADMIN)["data"]
    assert r["n"] == 59 and len(r["sorts"]) == 5 and len(r["searches"]) == 5 and r["read_ms"] >= 0
    assert all(s["ms"] is not None for s in r["sorts"]) and all("total_ms" in s for s in r["searches"])


def test_auto_id_recovers_when_items_were_loaded_with_their_own_ids(aws):
    for i in range(1, 501):
        db.put_item(i, f"Bulk {i}", "", "A1", "t")
    r = call("store_item", {"name": "New", "location": "A1"})
    assert r["ok"] and r["data"]["item"]["item_id"] == 501
    assert call("store_item", {"name": "Next", "location": "A1"})["data"]["item"]["item_id"] == 502


def test_auto_id_uses_free_ids_first_then_jumps_past_the_highest(aws):
    for i in (10, 5000, 123456):
        db.put_item(i, f"Item {i}", "", "A1", "t")
    got = [call("store_item", {"name": f"n{k}", "location": "A1"})["data"]["item"]["item_id"] for k in range(10)]
    assert got == [1, 2, 3, 4, 5, 6, 7, 8, 9, 123457]


def test_route_benchmark_admin_only_and_algorithms_agree(aws):
    assert call("run_route_benchmark")["status"] == 403
    sizes = call("run_route_benchmark", user=ADMIN)["data"]["sizes"]
    assert [s["stops"] for s in sizes] == [4, 6, 8, 9, 10, 12]
    for s in sizes:
        by = {r["algorithm"]: r for r in s["results"]}
        assert by["held_karp"]["gap_pct"] == 0 and by["nearest_neighbour"]["gap_pct"] >= 0
        if s["stops"] <= 9:
            assert abs(by["brute_force"]["distance_m"] - by["held_karp"]["distance_m"]) < 0.5
        else:
            assert by["brute_force"]["skipped"]


def test_counter_pulls_back_after_deleting_the_newest_item(aws):
    new = lambda n="x": call("store_item", {"name": n, "location": "A1"})["data"]["item"]["item_id"]
    gone = lambda i: call("delete_item", {"item_id": i}, user=ADMIN)["ok"]
    assert [new(), new(), new()] == [1, 2, 3]
    assert gone(3) and new() == 3                 # newest deleted: its number is used again
    assert gone(3) and gone(2) and new() == 2     # two in a row: the counter keeps pulling back (item 1 is left)
    assert gone(1) and new() == 3                 # items 2 left, older item deleted: the gap at 1 stays, no clash
    assert gone(3) and gone(2) and new() == 1     # everything deleted: numbering starts again at 1


def test_a_manual_high_id_does_not_stop_the_counter_pulling_back(aws):
    new = lambda: call("store_item", {"name": "x", "location": "A1"})["data"]["item"]["item_id"]
    new(); new()
    call("store_item", {"name": "big", "location": "A1", "item_id": 9030})
    assert call("delete_item", {"item_id": 2}, user=ADMIN)["ok"]
    assert new() == 2


def test_delete_still_succeeds_if_the_counter_cannot_be_adjusted(aws, monkeypatch):
    call("store_item", {"name": "x", "location": "A1"})
    monkeypatch.setattr(db, "pull_counter_back", lambda ids: 1 / 0)
    assert call("delete_item", {"item_id": 1}, user=ADMIN)["ok"]
    assert call("find_item", {"item_id": 1})["error"]["code"] == "ITEM_NOT_FOUND"


def test_review_policy_lets_unknown_devices_in_and_never_locks(aws, monkeypatch):
    import security
    monkeypatch.setenv("DEVICE_POLICY", "review")
    ask = lambda dev: lambda_handler({"action": "list_items", "device_id": dev, "user": STAFF, "payload": {}}, None)
    assert ask("NEW-LAPTOP")["ok"] and not db.lockdown_active()
    db.set_lockdown("left over from an earlier test")           # a leftover flag must not lock reviewers out
    assert ask("ANOTHER-PC")["ok"]
    for n in range(8):                                          # repeated failed logins never lock either
        r = lambda_handler({"action": "report_failed_login", "username": "marker"}, None)
        assert r["ok"] and r["data"]["failed_attempts"] == n + 1


def test_enforce_policy_still_locks_when_selected_or_unset(aws, monkeypatch):
    for value in ("enforce", "something else", None):
        db.reset_cache()
        if value is None: monkeypatch.delenv("DEVICE_POLICY", raising=False)
        else: monkeypatch.setenv("DEVICE_POLICY", value)
        r = lambda_handler({"action": "list_items", "device_id": "NEW-LAPTOP", "user": STAFF, "payload": {}}, None)
        assert r["status"] == 423 and db.lockdown_active()
        db.table("WHITELIST_TABLE").put_item(Item={"device_id": "LOCKDOWN", "active": False})   # clear for the next round