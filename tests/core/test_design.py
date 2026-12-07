"""ComfyOS – design system: the stylesheet and the scripts keep to the tokens and scales. Static check.

The rules are in dev/docs/design.md; this test keeps the interface from drifting away from them again.

    1  Colours: below `:root` no hex value and no rgb()/rgba() but a veil of pure black or white
    2  Scales: radii, font sizes, font weights and the durations of transitions come from the tokens
    3  States: one focus ring, a block for `prefers-reduced-motion`, no toggle dressed as the primary button
    4  Scripts: no static inline style, colour values only where a colour is data

    python tests/core/test_design.py [path-to-comfyos]
"""
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))   # tests/ – shared scaffolding (support)
from support import boot  # noqa: E402

ROOT, tmp = boot.isolate("design")

STATIC = ROOT / "backend" / "app" / "static"
PLUGIN_STATIC = sorted((ROOT / "public" / "plugins").glob("*/static"))
JS_FILES = sorted((STATIC / "js").glob("*.js")) + [f for d in PLUGIN_STATIC for f in sorted(d.rglob("*.js"))]


def without_comments(text: str) -> str:
    """Remove comments /* … */, the number of lines stays (for messages)."""
    return re.sub(r"/\*.*?\*/", lambda m: "\n" * m.group(0).count("\n"), text, flags=re.S)


def places(text: str, pattern: str, allowed=lambda m: False) -> list[str]:
    """Lines of `text` where `pattern` matches and `allowed` does not excuse it, as "line: match"."""
    return [f"{text.count(chr(10), 0, m.start()) + 1}: {m.group(0).strip()[:90]}"
            for m in re.finditer(pattern, text) if not allowed(m)]


def refuse(found: list[str], what: str) -> None:
    """Fail with the list of places if there is one."""
    assert not found, what + ":\n  " + "\n  ".join(found[:40])


css = without_comments((STATIC / "app.css").read_text(encoding="utf-8"))
end_of_root = css.index("\n}\n") + 3
assert css.lstrip().startswith(":root"), "app.css starts with the tokens in :root"
root = css[:end_of_root]
rules = "\n" * root.count("\n") + css[end_of_root:]   # the rules below :root, line numbers kept

# 1) Colours are tokens
refuse(places(rules, r"#[0-9a-fA-F]{3,8}\b"), "app.css: hex colour outside :root – use or add a token (dev/docs/design.md 2.1)")
veil = re.compile(r"rgba?\(\s*(0,\s*0,\s*0|255,\s*255,\s*255)\s*[,)]")
refuse(places(rules, r"rgba?\([^)]*\)", lambda m: bool(veil.match(m.group(0)))),
       "app.css: rgb()/rgba() outside :root that is not a veil of black or white – use or add a token")
for token in ("--accent-fill", "--on-accent", "--ok-soft", "--warn-soft", "--bad-soft", "--glass", "--scrim", "--r-md", "--shadow-1", "--t-fast"):
    assert re.search(re.escape(token) + r"\s*:", root), f":root lacks the token {token}"
print("1 colours: no literal colour below :root")

# 2) Scales
RADIUS_OK = re.compile(r"^(var\(--r[\w-]*\)|0|inherit|50%|30%|999px|[1-6]px)$")
bad = places(rules, r"border(?:-(?:top|bottom)-(?:left|right))?-radius:\s*([^;}]+)",
             lambda m: all(RADIUS_OK.match(part) for part in m.group(1).split()))
refuse(bad, "app.css: radius off the scale – var(--r-xs/sm/md), var(--r), var(--r-tile/lg/sheet), 999px, 50 % (design.md 2.4)")
SIZES = {"11px", "12px", "13px", "14px", "15px", "16px", "17px", "20px", "22px", "26px", "30px"}
refuse(places(rules, r"font-size:\s*([\d.]+(?:px|rem))(?=\s*[;}])", lambda m: m.group(1) in SIZES),
       f"app.css: font size off the scale {sorted(SIZES, key=lambda s: int(s[:-2]))} (design.md 2.2)")
refuse(places(rules, r"font-weight:\s*(\d+)", lambda m: m.group(1) in ("400", "600", "700")),
       "app.css: font weight other than 400, 600, 700")
refuse(places(rules, r"transition:[^;}]*?(?<![\w.-])\d*\.?\d+m?s\b"),
       "app.css: a transition with a literal duration – var(--t-press/fast/move/value/ambient) (design.md 2.7)")
print("2 scales: radii, font sizes, weights and durations from the tokens")

# 3) States
rings = re.findall(r"outline:\s*2px solid", rules)
assert re.search(r"(?m)^:focus-visible \{ outline: 2px solid var\(--accent-text\)", rules) and len(rings) <= 2, \
    "one focus ring for the whole app (`:focus-visible` at the top of app.css) – a component only moves it with outline-offset"
assert "@media (prefers-reduced-motion: reduce)" in rules and "animation-duration: .01ms !important" in rules, \
    "the block for prefers-reduced-motion at the end of app.css is gone"
toggles = []
for file in JS_FILES:
    text = without_comments(file.read_text(encoding="utf-8"))
    toggles += [f"{file.relative_to(ROOT).as_posix()}:{p}" for p in places(text, r"classList\.toggle\(\s*['\"]primary['\"]")]
toggles = [t for t in toggles if "core.js" not in t]   # "Anordnen" becomes "Fertig": there the button is the main action
refuse(toggles, "a toggle shows `on`, never `primary` (design.md, section 3)")
print("3 states: one focus ring, less motion on request, no toggle as primary button")

# 4) Scripts: inline styles only for computed values; colour values only where a colour is data
DYNAMIC = re.compile(r"[$'+`]")
COLOUR_DATA = {"core.js", "lights.js", "settings.js", "weather_fx.js", "flow.js"}   # accent, lamp and scene colours, canvas masks
inline, colours = [], []
for file in JS_FILES:
    text = without_comments(file.read_text(encoding="utf-8"))
    name = file.relative_to(ROOT).as_posix()
    inline += [f"{name}:{p}" for p in places(text, r"style=\"([^\"]*)\"",
                                               lambda m: bool(DYNAMIC.search(m.group(1))) or "stop-color" in m.group(1))]
    if file.name not in COLOUR_DATA or "plugins" in name:
        colours += [f"{name}:{p}" for p in places(text, r"['\"`:\s]#[0-9a-fA-F]{6}\b")]
refuse(inline, "static inline style in a script – use a class (utilities at the end of app.css; design.md 2.3)")
refuse(colours, "colour value in a script – use a CSS variable")
print(f"4 scripts: {len(JS_FILES)} files without static inline styles and stray colours")

print("OK test_design")
