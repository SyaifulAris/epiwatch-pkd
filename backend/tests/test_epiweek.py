from app.epiweek import epi_week, period_range, weeks_in_year


def test_moh_calendar_matches_published_weeks():
    assert epi_week("2025-12-21") == {"year": 2025, "week": 52, "start": "2025-12-21", "end": "2025-12-27"}
    assert (epi_week("2026-01-01")["year"], epi_week("2026-01-01")["week"]) == (2025, 53)
    assert epi_week("2026-01-04") == {"year": 2026, "week": 1, "start": "2026-01-04", "end": "2026-01-10"}
    assert epi_week("2026-02-07")["week"] == 5
    assert epi_week("2026-12-03")["week"] == 48
    assert weeks_in_year(2025) == 53 and weeks_in_year(2026) == 52


def test_epidemiological_year_transition():
    # 2 Jan 2026 belongs to ME 53/2025, so "year to date" starts at ME 1/2025 (29 Dec 2024)
    assert period_range("ytd", "2026-01-02") == ("2024-12-29", "2026-01-02")
    assert period_range("prev_week", "2026-01-05") == ("2025-12-28", "2026-01-03")
