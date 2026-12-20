"""ComfyOS – reading the days of an imported heating schedule (heating_import.parse_days).

    1  ranges with a hyphen or a dash, with or without spaces, are one range ("Mo - Fr" is not three days);
       lists, groups and numbers next to them
    2  unknown days and broken ranges are an error with a text for the user, never a guess

    python tests/core/test_heating_import.py [path-to-comfyos]
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))   # tests/ – shared scaffolding (support)
from support import boot  # noqa: E402

ROOT, tmp = boot.isolate("heating_import")

from app import heating_import  # noqa: E402

parse = heating_import.parse_days

# ------------------------------------------------------------------ 1) ranges, lists, groups
WEEKDAYS = [0, 1, 2, 3, 4]
for spec in ("Mo-Fr", "Mo - Fr", "Mo – Fr", "Mo–Fr", "mo -fr", "Montag - Freitag", "0 - 4"):
    assert parse(spec) == WEEKDAYS, (spec, parse(spec))
assert parse("Mo – Fr, Sa") == [0, 1, 2, 3, 4, 5]
assert parse("Mo - Fr, Sa") == [0, 1, 2, 3, 4, 5]
assert parse("Sa - Mo") == [0, 5, 6]                     # across the end of the week
assert parse("Mo, Mi, Fr") == [0, 2, 4] and parse("Mo und Mi") == [0, 2]
assert parse("Sa So") == [5, 6] and parse("Wochenende") == [5, 6] and parse("Werktage") == WEEKDAYS
assert parse("täglich") == list(range(7)) and parse(3) == [3]
print("1 ranges with hyphen or dash, with or without spaces, are one range; lists, groups and numbers")

# ------------------------------------------------------------------ 2) errors
for spec in ("Mo - Xy", "Funtag", "Mo - ", "9"):
    try:
        parse(spec)
    except heating_import.ImportError_ as exc:
        assert str(exc) and "Traceback" not in str(exc), spec
    else:
        raise AssertionError(f"accepted {spec!r}")
print("2 unknown days and broken ranges are an error for the user")

print("ALL HEATING IMPORT TESTS OK")
