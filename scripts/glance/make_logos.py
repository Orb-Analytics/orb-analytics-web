"""Redraw every NFL, NBA and MLB logo at 16x16 and write them into worker.js.

Only needed when a team changes its logo:  python3 scripts/glance/make_logos.py
Needs Pillow. Each logo is 16x16 RGB on black, base64, keyed "NFL:DET" (ESPN abbreviation).
"""
import base64, concurrent.futures, io, json, pathlib, re, urllib.request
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


jobs = []
for league, path in SPORTS.items():
    data = json.loads(get(f"https://site.api.espn.com/apis/site/v2/sports/{path}/teams?limit=40"))
    for t in data["sports"][0]["leagues"][0]["teams"]:
        abbr = t["team"]["abbreviation"]
        jobs.append((f"{league}:{abbr}",
                     f"https://a.espncdn.com/i/teamlogos/{league.lower()}/500-dark/{abbr.lower()}.png"))
with concurrent.futures.ThreadPoolExecutor(8) as ex:
    logos = dict(ex.map(logo, jobs))
src = WORKER.read_text()
line = "const LOGOS = " + json.dumps(logos, separators=(",", ":")) + ";"
src, n = re.subn(r"^const LOGOS = .*;$", lambda _: line, src, flags=re.M)
assert n == 1, "LOGOS line not found in worker.js"
WORKER.write_text(src)
print(len(logos), "logos written")
