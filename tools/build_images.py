"""Build-only re-encoding of the eight full-size sneakers for dist/vayro-site.html (used by tools/build_site.py).

The pictures in assets/shoes/ are NEVER modified: only the copy inlined into the one-file build is re-encoded.

What: assets/shoes/<k>.webp (1546 x 840, lossy VP8 + lossless alpha) is decoded and encoded again as lossy WebP
(method 6, alpha lossless) at the LOWEST quality that is still visually lossless against the original:
    - PSNR >= 40 dB on the RGB the visitor sees, computed only over the sneaker (pixels with alpha > 0 in either
      image), with the picture composited over black, over the page colour #f6f6f6 and over white; the worst of
      the three counts;
    - the alpha channel is bit-identical (the cut-out's edge does not move by one level);
    - the result is smaller than the original by at least MIN_GAIN, otherwise the original bytes are kept.
Qualities are tried from Q_FROM upwards (file size grows with quality, so the first that passes is the smallest).

Cache: tools/build-cache/hero/<k>.webp + tools/build-cache/hero/manifest.json (source sha256, settings, chosen
quality, PSNR, sizes). The cache is committed, so `python3 tools/build_site.py` gives the same bytes on a machine
without Pillow. A source picture that changed (sha256 differs) is re-encoded when Pillow is importable; without
Pillow its original bytes go into the build and the build prints a note.
"""
import hashlib, io, json, math, pathlib

P = pathlib.Path(__file__).resolve().parent.parent
CACHE = P / "tools" / "build-cache" / "hero"
PSNR_MIN = 40.0
Q_FROM, Q_TO = 76, 90
MIN_GAIN = 0.01                      # keep the original unless the re-encode saves at least 1 %
SETTINGS = {"codec": "webp-lossy", "method": 6, "alpha_quality": 100, "psnr_min": PSNR_MIN,
            "psnr_on": "rgb over black / #f6f6f6 / white, alpha>0 pixels, worst of three", "q": [Q_FROM, Q_TO]}
BACKGROUNDS = [(0, 0, 0), (246, 246, 246), (255, 255, 255)]


def _sha(b):
    return hashlib.sha256(b).hexdigest()


def _load_manifest():
    try:
        return json.loads((CACHE / "manifest.json").read_text(encoding="utf-8"))
    except Exception:
        return {}


def measure(orig_bytes, new_bytes):
    """(worst PSNR in dB over the three backgrounds, alpha identical?) of new vs orig. Needs Pillow only."""
    from PIL import Image, ImageChops, ImageStat
    a = Image.open(io.BytesIO(orig_bytes)).convert("RGBA")
    b = Image.open(io.BytesIO(new_bytes)).convert("RGBA")
    aa, ba = a.getchannel("A"), b.getchannel("A")
    alpha_same = ImageChops.difference(aa, ba).getbbox() is None
    mask = ImageChops.lighter(aa, ba).point(lambda v: 255 if v else 0)
    worst = math.inf
    for bg in BACKGROUNDS:
        ground = Image.new("RGBA", a.size, bg + (255,))
        ca = Image.alpha_composite(ground, a).convert("RGB")
        cb = Image.alpha_composite(ground, b).convert("RGB")
        st = ImageStat.Stat(ImageChops.difference(ca, cb), mask)
        n = st.count[0]
        mse = sum(st.sum2) / (3 * n) if n else 0.0
        psnr = 99.0 if mse == 0 else 10 * math.log10(255.0 ** 2 / mse)
        worst = min(worst, psnr)
    return worst, alpha_same


def encode(orig_bytes, log=print):
    """Return (bytes, info) for the smallest visually lossless re-encode, or the original bytes if none is smaller."""
    from PIL import Image, features
    im = Image.open(io.BytesIO(orig_bytes))
    im.load()
    im = im.convert("RGBA")
    best = None
    for q in range(Q_FROM, Q_TO + 1):
        buf = io.BytesIO()
        im.save(buf, "WEBP", quality=q, method=SETTINGS["method"], alpha_quality=SETTINGS["alpha_quality"])
        b = buf.getvalue()
        if len(b) >= len(orig_bytes) * (1 - MIN_GAIN):
            break                                                     # already as large as the original: stop
        psnr, alpha_same = measure(orig_bytes, b)
        if psnr >= PSNR_MIN and alpha_same:
            best = (b, {"quality": q, "psnr_db": round(psnr, 2), "alpha_identical": True})
            break
    if best is None:
        return orig_bytes, {"quality": None, "psnr_db": 99.0, "alpha_identical": True, "kept_original": True}
    best[1]["libwebp"] = features.version("webp")
    return best


def hero_bytes(key, log=print):
    """Bytes to inline for assets/shoes/<key>.webp in the one-file build (cached re-encode, or the original)."""
    src = (P / "assets" / "shoes" / f"{key}.webp").read_bytes()
    sha = _sha(src)
    man = _load_manifest()
    ent = man.get(key)
    f = CACHE / f"{key}.webp"
    if ent and ent.get("source_sha256") == sha and ent.get("settings") == SETTINGS:
        if ent.get("kept_original"):
            return src
        if f.is_file() and _sha(f.read_bytes()) == ent.get("sha256"):
            return f.read_bytes()
    try:
        import PIL  # noqa: F401
    except Exception:
        log(f"  note: {key}.webp changed and Pillow is not installed: the original picture goes into the build")
        return src
    out, info = encode(src, log)
    CACHE.mkdir(parents=True, exist_ok=True)
    if info.get("kept_original"):
        if f.exists():
            f.unlink()
    else:
        f.write_bytes(out)
    man = _load_manifest()
    man[key] = dict(info, source_sha256=sha, source_bytes=len(src), bytes=len(out), sha256=_sha(out), settings=SETTINGS)
    (CACHE / "manifest.json").write_text(json.dumps(man, indent=1, sort_keys=True) + "\n", encoding="utf-8")
    q = info.get("quality")
    log(f"  re-encoded {key}.webp: {len(src)} -> {len(out)} bytes" + (f" (q{q}, {info['psnr_db']} dB, alpha identical)" if q else " (kept the original)"))
    return out
