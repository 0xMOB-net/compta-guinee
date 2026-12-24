"""Refuse mutable tests on the production project or unconfirmed URLs."""
import os, re
from pathlib import Path
from urllib.parse import urlparse
ROOT = Path(__file__).resolve().parents[1]
def staging_only():
    expected = os.getenv("MADINA_QA_SUPABASE_URL", "").rstrip("/")
    site = os.getenv("MADINA_QA_SITE_URL", "").rstrip("/")
    config = (ROOT / "src/config.js").read_text()
    actual = re.search(r'CG_URL\s*=\s*"([^"]+)"', config)
    actual = actual.group(1).rstrip("/") if actual else ""
    if (os.getenv("MADINA_QA_ALLOW_MUTATIONS") != "1" or not expected or actual != expected
        or "lklrhwjddilrpfxilwcx" in expected or not urlparse(expected).hostname
        or not site or "0xmob-net.github.io" in site.lower()):
        raise SystemExit("Tests d'écriture refusés : configurez une base et un site de test distincts, puis confirmez MADINA_QA_ALLOW_MUTATIONS=1.")
    return site + "/"
