#!/usr/bin/env python3
"""Build the distributable versions of the VAYRO site (run from the project folder):
   dist/vayro-site.html      one self-contained file (CSS, JS, fonts, sneakers inline as data: URIs)
   dist/vayro-site.zip       the modular site (index.html, css/, js/, assets/) ready to upload
   dist/artifact-page.html   the same one-file page as a body fragment (no <html>/<head>/<body>) for the Artifact viewer
"""
import base64, json, re, zipfile, pathlib
import build_images                      # tools/build_images.py: build-only re-encode of the full-size sneakers

P = pathlib.Path(__file__).resolve().parent.parent
def read(p): return (P / p).read_text(encoding="utf-8")
def b64(p): return base64.b64encode((P / p).read_bytes()).decode()
def data_uri(p, mime): return f"data:{mime};base64,{b64(p)}"

src = read("index.html")
body = src[src.index("<body>") + len("<body>"): src.index("</body>")]
SCRIPTS = ["js/hero.js", "js/showcase.js", "js/site.js", "js/cart.js", "js/topbar.js", "js/quickview.js", "js/size.js"]
tag = '<script src="js/shop-api.js" defer></script>'   # the single file has no server: the site scripts are inlined below
assert tag in body, tag
body = body.replace(tag, "")

# ---- images: hero = full size; grid = 640 (progressively upgraded to the full one by a tiny script)
keys = ["rose", "noir", "sky", "volt", "sand", "racer", "steel", "blush"]
for k in keys:
    full = "data:image/webp;base64," + base64.b64encode(build_images.hero_bytes(k)).decode()   # visually lossless re-encode (see tools/build_images.py)
    small = data_uri(f"assets/shoes/{k}-640.webp", "image/webp")
    # hero image
    body = body.replace(f'src="assets/shoes/{k}.webp"', f'src="{full}" data-k="{k}"', 1)
    # grid image: src + srcset/sizes -> one small src
    pat = re.compile(rf'src="assets/shoes/{k}-640\.webp" srcset="[^"]*" sizes="[^"]*"')
    assert pat.search(body), k
    body = pat.sub(f'src="{small}" data-k="{k}"', body, count=1)
    # showcase: the pre-blurred sprite of the side sneakers (its sharp image is taken from the hero's by js/showcase.js)
    blur = f'src="assets/shoes/{k}-blur.webp"'
    assert blur in body, blur
    body = body.replace(blur, f'src="{data_uri(f"assets/shoes/{k}-blur.webp", "image/webp")}"')
# every other picture of a sneaker (the sections below the showcase) re-uses data that is already in the file:
# the tag loses its src and is filled at load from the hero's image (full size) or the grid's (640 px)
body = re.sub(r'src="assets/shoes/(\w+)-640\.webp"', r'data-shoe-small="\1"', body)
body = re.sub(r'src="assets/shoes/(\w+)\.webp"', r'data-shoe-full="\1"', body)
assert "assets/shoes" not in body, "unreplaced image reference"

# ---- CSS: fonts inlined, mobile sheet kept behind its media query
fonts = read("assets/fonts/fonts.css")
fonts = re.sub(r'url\("([^"]+\.woff2)"\)', lambda m: f'url("{data_uri("assets/fonts/" + m.group(1), "font/woff2")}")', fonts)
styles = read("css/style.css")
mobile = read("css/mobile.css")
_m = re.search(r'<link rel="stylesheet" href="css/mobile\.css" media="([^"]+)">', src)
assert _m, "the <link> of css/mobile.css in index.html changed: update this pattern"
MEDIA = _m.group(1)                     # the same media query as index.html (one source of truth)
css_block = f"<style>\n{fonts}\n</style>\n<style>\n{styles}\n</style>\n<style media=\"{MEDIA}\">\n{mobile}\n</style>"

# ---- JS
js_blocks = []
for f in SCRIPTS:
    code = read(f)
    assert "</script" not in code, f
    js_blocks.append(f"<script>\n{code}\n</script>")
upgrade = ("(function(){var m={};[].forEach.call(document.querySelectorAll('.hero__shoe-img[data-k]'),function(i){m[i.getAttribute('data-k')]=i.src});"
           "var sm={};[].forEach.call(document.querySelectorAll('.card__img[data-k]'),function(i){var k=i.getAttribute('data-k'),s=m[k];sm[k]=i.src;i.setAttribute('data-small',i.src);if(s&&i.src!==s){i.src=s}});"
           "[].forEach.call(document.querySelectorAll('img[data-shoe-full]'),function(i){var s=m[i.getAttribute('data-shoe-full')];if(s){i.src=s}});"
           "[].forEach.call(document.querySelectorAll('img[data-shoe-small]'),function(i){var s=sm[i.getAttribute('data-shoe-small')];if(s){i.src=s}})})();")
script = f"<script>\n{upgrade}\n</script>\n" + "\n".join(js_blocks)

noscript = '<noscript><style>.hero{height:auto!important}.hero__sticky{position:relative!important}.hero__next,.show{display:none!important}</style></noscript>'
assert noscript in src, "the <noscript> rule in index.html changed: update it here too"
body = body.replace(noscript, "")          # moved to <head> in the full document / kept in the fragment below

favicon = data_uri("assets/logo/favicon.svg", "image/svg+xml")
# ---- <head>: title, description, theme colour, social cards and the JSON-LD Product block are index.html's own
head = src[src.index("<head>"): src.index("</head>")]
TITLE = re.search(r"<title>(.*?)</title>", head).group(1)
META = "\n".join(re.findall(r'<meta (?:name|property)="(?:description|theme-color|og:[\w:]+|twitter:[\w:]+)" content="[^"]*">', head))
LDJSON = re.search(r'<script type="application/ld\+json">.*?</script>', head, re.S)
assert LDJSON, "the JSON-LD Product block in index.html's <head> is missing"
LDJSON = LDJSON.group(0)
# the offers must say what the page says: full price = the carousel's data-price, sale price = the card's data-sale
_ld = json.loads(LDJSON[LDJSON.index(">") + 1: LDJSON.rindex("<")])
_full = dict(re.findall(r'class="show__slide" data-name="(\w+)" data-price="\$(\d+)"', src))
_sale = dict(re.findall(r'<li class="card [^"]*" data-name="(\w+)" data-sale="\$(\d+)"', src))
assert len(_ld["offers"]) == len(_full) == 8, "one JSON-LD offer per colourway"
for _o in _ld["offers"]:
    _n = _o["name"].split()[-1]
    assert float(_o["price"]) == float(_sale.get(_n, _full[_n])), ("JSON-LD price out of date", _n)
    assert (_n in _sale) == ("priceSpecification" in _o), ("JSON-LD strikethrough price out of date", _n)
    if _n in _sale: assert float(_o["priceSpecification"]["price"]) == float(_full[_n]), ("JSON-LD list price out of date", _n)

full = f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{TITLE}</title>
{META}
{LDJSON}
<link rel="icon" href="{favicon}" type="image/svg+xml">
{noscript}
{css_block}
</head>
<body>
{body.strip()}
{script}
</body>
</html>
"""
fragment = f"""<title>{TITLE}</title>
{noscript}
{css_block}
{body.strip()}
{script}
"""
(P / "dist").mkdir(exist_ok=True)
(P / "dist/vayro-site.html").write_text(full, encoding="utf-8")
(P / "dist/artifact-page.html").write_text(fragment, encoding="utf-8")

# ---- zip of the modular site
zp = P / "dist/vayro-site.zip"
with zipfile.ZipFile(zp, "w", zipfile.ZIP_DEFLATED) as z:
    for f in ["index.html", "README.md", "css/style.css", "css/mobile.css"] + SCRIPTS:
        z.write(P / f, f"vayro-site/{f}")
    for d in ["assets/fonts", "assets/logo", "assets/shoes"]:
        for f in sorted((P / d).rglob("*")):
            if f.is_file() and f.name != ".DS_Store":
                z.write(f, f"vayro-site/{f.relative_to(P)}")
for n in ["vayro-site.html", "artifact-page.html", "vayro-site.zip"]:
    print(f"{n:22s} {(P / 'dist' / n).stat().st_size/1024:8.0f} KB")
