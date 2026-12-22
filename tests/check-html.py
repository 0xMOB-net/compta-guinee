"""Check rendered markup for mismatched tags, duplicate IDs and invalid nested controls."""
from html.parser import HTMLParser
from pathlib import Path
import tempfile, subprocess, os
VOID=set("area base br col embed hr img input link meta param source track wbr".split())
class Check(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.stack=[];self.ids=set();self.errors=[]
    def handle_starttag(self,tag,attrs):
        attrs=dict(attrs)
        ident=attrs.get("id")
        if ident:
            if ident in self.ids:self.errors.append(f"ID dupliqué : {ident}")
            self.ids.add(ident)
        if tag in {"a","button","form"} and tag in self.stack:
            self.errors.append(f"Imbrication invalide : {tag}")
        if tag not in VOID:self.stack.append(tag)
    def handle_endtag(self,tag):
        if tag in VOID:return
        if not self.stack or self.stack[-1]!=tag:
            self.errors.append(f"Fermeture {tag} ; attendu {self.stack[-1] if self.stack else 'aucun'}")
        else:self.stack.pop()
    def handle_startendtag(self,tag,attrs):
        self.handle_starttag(tag,attrs)
        if tag not in VOID:self.handle_endtag(tag)
root=Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory() as output:
    subprocess.run(["node",str(root/"tests/check-model.cjs")],env={**os.environ,"QA_HTML_DIR":output},check=True)
    for path in [root/"index.html",*sorted(Path(output).glob("*.html"))]:
        parser=Check();parser.feed(path.read_text())
        if parser.stack: parser.errors.append("Balises non fermées : "+str(parser.stack))
        if parser.errors: raise SystemExit(f"{path.name}: {parser.errors}")
        print("PASS HTML",path.name)
