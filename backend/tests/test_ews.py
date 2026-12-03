import time

from app.rule_templates import demo_rules, production_rules
from app.services.derive import iso
from app.services.ews import detect_signals, farrington, merge_alerts

NOW = time.time()


def v(i, disease="HFMD", hours_ago=1.0, **o):
    t = NOW - hours_ago * 3600
    c = dict(id=f"c{i}", disease=disease, registration_status="registered", investigation_status="not_started", closed=False, received_at=iso(t),
             notified_at=iso(t), case_classification="probable", facility="F", locality="L1", mukim="M1", institution=None, lat=None, lng=None,
             coord_source=None, dq_flags=["pending_geocode"], probable_duplicate_of=None)
    c.update(o)
    return c


def test_institution_cluster_alerts_once_and_updates_with_new_cases():
    rules = demo_rules()
    cs = [v(i, institution="Taska X", hours_ago=5 + 10 * i) for i in range(3)]
    sig = detect_signals(cs, rules, NOW)
    assert any(s["method"] == "rule_cluster" and s["disease"] == "HFMD" for s in sig)
    alerts, created, _ = merge_alerts([], sig, iso(NOW))
    assert len(created) == 1
    cs.append(v(9, institution="Taska X", hours_ago=1))
    alerts2, created2, updated2 = merge_alerts(alerts, detect_signals(cs, rules, NOW), iso(NOW))
    assert not created2 and updated2[0]["case_count"] == 4 and updated2[0]["new_cases_since_review"] == 1


def test_below_threshold_does_not_alert():
    assert not [s for s in detect_signals([v(1, institution="T"), v(2, institution="T")], demo_rules(), NOW) if s["method"] == "rule_cluster"]


def test_single_high_priority_case_is_critical():
    sig = detect_signals([v(1, disease="MEASLES")], demo_rules(), NOW)
    assert sig and sig[0]["severity"] == "critical" and sig[0]["method"] == "rule_single"


def test_dismissed_cluster_not_realerted_without_new_cases():
    rules = demo_rules()
    cs = [v(i, institution="Taska Y", hours_ago=2 + i) for i in range(3)]
    alerts, created, _ = merge_alerts([], detect_signals(cs, rules, NOW), iso(NOW))
    alerts[0]["status"] = "dismissed"
    _, created2, _ = merge_alerts(alerts, detect_signals(cs, rules, NOW), iso(NOW))
    assert not created2


def test_poisson_detects_increase_above_baseline():
    rules = demo_rules()
    history = [v(100 + w, disease="DENGUE", hours_ago=24 * (7 * w + 3), mukim="Labis") for w in range(1, 10)]
    surge = [v(200 + i, disease="DENGUE", hours_ago=10 + 12 * i, mukim="Labis") for i in range(9)]
    sig = [s for s in detect_signals(history + surge, rules, NOW) if s["method"] == "statistical"]
    assert sig and sig[0]["mukim"] == "Labis"


def test_spatial_dbscan_excludes_approximate_centroids():
    rules = demo_rules()
    precise = dict(coord_source="address_geocode", dq_flags=[])
    cs = [v(1, disease="LEPTO", lat=2.5, lng=102.8, **precise), v(2, disease="LEPTO", lat=2.502, lng=102.801, **precise)]
    assert [s for s in detect_signals(cs, rules, NOW) if s["method"] == "spatial"]
    cs[1].update(coord_source="locality_centroid")
    assert not [s for s in detect_signals(cs, rules, NOW) if s["method"] == "spatial"]


def test_draft_rules_never_alert():
    cs = [v(1, disease="MEASLES")] + [v(i, institution="T", hours_ago=i) for i in range(2, 8)]
    assert detect_signals(cs, production_rules(), NOW) == []


def test_farrington_threshold_above_expected():
    hist = [(-float(i), 2 + (i % 3)) for i in range(1, 22)]
    mu, upper = farrington(hist, 0.0, 0.01)
    assert upper > mu > 0
