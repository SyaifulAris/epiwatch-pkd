"""MOH epidemiological calendar: Sunday–Saturday weeks; ME 1 is the week containing 4 January.
Verified against JKN/MOH publications (ME 53/2025 = 28.12.2025–03.01.2026; ME 1/2026 = 04.01.2026–10.01.2026).
"""
from datetime import date, datetime, timedelta, timezone

KL = timezone(timedelta(hours=8))
OVERRIDES: dict[int, date] = {}


def week1_start(year: int) -> date:
    if year in OVERRIDES:
        return OVERRIDES[year]
    jan4 = date(year, 1, 4)
    return jan4 - timedelta(days=(jan4.weekday() + 1) % 7)


def epi_week(d: date | str) -> dict:
    if isinstance(d, str):
        d = date.fromisoformat(d)
    year = d.year
    if d < week1_start(year):
        year -= 1
    elif d >= week1_start(year + 1):
        year += 1
    week = (d - week1_start(year)).days // 7 + 1
    start = week1_start(year) + timedelta(days=7 * (week - 1))
    return {"year": year, "week": week, "start": start.isoformat(), "end": (start + timedelta(days=6)).isoformat()}


def epi_week_range(year: int, week: int) -> tuple[str, str]:
    s = week1_start(year) + timedelta(days=7 * (week - 1))
    return s.isoformat(), (s + timedelta(days=6)).isoformat()


def weeks_in_year(year: int) -> int:
    return (week1_start(year + 1) - week1_start(year)).days // 7


def to_dt(x) -> datetime | None:
    if x is None:
        return None
    if isinstance(x, datetime):
        return x if x.tzinfo else x.replace(tzinfo=timezone.utc)
    return datetime.fromisoformat(str(x).replace("Z", "+00:00"))


def kl_date(x) -> str | None:
    dt = to_dt(x)
    return dt.astimezone(KL).date().isoformat() if dt else None


def kl_now() -> datetime:
    return datetime.now(KL)


def add_days(d: str, n: int) -> str:
    return (date.fromisoformat(d) + timedelta(days=n)).isoformat()


def days_between(a: str, b: str) -> int:
    return (date.fromisoformat(b) - date.fromisoformat(a)).days


def kl_at(d: str, hhmm: str) -> datetime:
    h, m = hhmm.split(":")
    return datetime.fromisoformat(d).replace(hour=int(h), minute=int(m), tzinfo=KL)


def fmt_date(d: str | None) -> str:
    return f"{d[8:10]}/{d[5:7]}/{d[0:4]}" if d else "—"


def fmt_dt(x) -> str:
    dt = to_dt(x)
    return dt.astimezone(KL).strftime("%d/%m/%Y %H:%M") if dt else "—"


def hour_label(x) -> str:
    return to_dt(x).astimezone(KL).strftime("%H%MH")


def period_range(key: str, today: str, frm: str | None = None, to: str | None = None) -> tuple[str, str]:
    if key == "today":
        return today, today
    if key == "yesterday":
        y = add_days(today, -1)
        return y, y
    if key in ("7d", "14d", "30d"):
        return add_days(today, -(int(key[:-1]) - 1)), today
    if key == "this_week":
        return epi_week(today)["start"], today
    if key == "prev_week":
        w = epi_week(add_days(epi_week(today)["start"], -1))
        return w["start"], w["end"]
    if key == "this_month":
        return today[:8] + "01", today
    if key == "ytd":
        return week1_start(epi_week(today)["year"]).isoformat(), today
    if key == "custom":
        return frm or add_days(today, -29), to or today
    return "1900-01-01", "2999-12-31"


DAYS_MS = ["Isnin", "Selasa", "Rabu", "Khamis", "Jumaat", "Sabtu", "Ahad"]


def day_name(d: str) -> str:
    return DAYS_MS[date.fromisoformat(d).weekday()]
