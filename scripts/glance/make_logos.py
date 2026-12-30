"""Redraw every NFL, NBA and MLB logo at 16x16 and write them, and the team colors, into worker.js.

Only needed when a team changes its logo or color:  python3 scripts/glance/make_logos.py
Needs Pillow. Each logo is 16x16 RGB on black, base64, keyed "NFL:DET" (ESPN abbreviation).
"""
import base64, colorsys, concurrent.futures, io, json, pathlib, re, urllib.request
from PIL import Image

SPORTS = {"NFL": "football/nfl", "NBA": "basketball/nba", "MLB": "baseball/mlb"}
WORKER = pathlib.Path(__file__).with_name("worker.js")


def get(url):
    with urllib.request.urlopen(url, timeout=30) as r:
        return r.read()


def logo(job):
    key, url = job
    im = Image.open(io.BytesIO(get(url))).convert("RGBA")
    im = im.crop(im.getbbox())
    im.thumbnail((16, 16), Image.LANCZOS)
    out = Image.new("RGB", (16, 16))
    out.paste(im, ((16 - im.width) // 2, (16 - im.height) // 2), im)
    return key, base64.b64encode(out.tobytes()).decode()


def color(main, second):
    """A team color that reads on black: the second one if the main is black or gray, dark ones lightened."""
    rgb = lambda h: [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    c = rgb(main)
    if max(c) - min(c) < .05:
        c = rgb(second)
    hue, light, sat = colorsys.rgb_to_hls(*c)
    while True:
        c = colorsys.hls_to_rgb(hue, light, sat)
        if .299 * c[0] + .587 * c[1] + .114 * c[2] >= .42 or light > .95:
            return "".join(f"{round(v * 255):02x}" for v in c)
        light += .01


colors, league = {}, None
for row in (WORKER.parents[2] / "js/landing/team-colors.js").read_text().splitlines():
    if head := re.match(r"\s+(NFL|NBA|MLB): \{", row):
        league = head[1]
    for team, main, second in re.findall(r"(\w+): '(\w{6}) (\w{6})'", row):
        colors[f"{league}:{team.upper()}"] = color(main, second)

jobs = []
for league, path in SPORTS.items():
    data = json.loads(get(f"https://site.api.espn.com/apis/site/v2/sports/{path}/teams?limit=40"))
    for t in data["sports"][0]["leagues"][0]["teams"]:
        abbr = t["team"]["abbreviation"]
        jobs.append((f"{league}:{abbr}",
                     f"https://a.espncdn.com/i/teamlogos/{league.lower()}/500-dark/{abbr.lower()}.png"))
with concurrent.futures.ThreadPoolExecutor(8) as ex:
    logos = dict(ex.map(logo, jobs))
assert set(colors) == set(logos), set(colors) ^ set(logos)
src = WORKER.read_text()
for name, value in ("LOGOS", logos), ("COLORS", colors):
    line = f"const {name} = " + json.dumps(value, separators=(",", ":")) + ";"
    src, n = re.subn(rf"^const {name} = .*;$", lambda _: line, src, flags=re.M)
    assert n == 1, f"{name} line not found in worker.js"
WORKER.write_text(src)
print(len(logos), "logos and colors written")
