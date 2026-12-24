#!/usr/bin/env python3
import base64
import hashlib
import json
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urljoin, urlsplit

ROOT = Path(__file__).resolve().parents[1]
ORIGIN = "https://thrift-trail.example"


class PageParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.references = []
        self.inline_scripts = []
        self.in_script = False
        self.script_content = []

    def handle_starttag(self, tag, attrs):
        attributes = dict(attrs)
        if tag in {"a", "link", "script", "img"}:
            for name in ("href", "src"):
                if attributes.get(name):
                    self.references.append(attributes[name])
        if tag == "script":
            assert not attributes.get("src"), "Scripts must not load from external sources"
            self.in_script = True
            self.script_content = []

    def handle_data(self, data):
        if self.in_script:
            self.script_content.append(data)

    def handle_endtag(self, tag):
        if tag == "script" and self.in_script:
            self.inline_scripts.append("".join(self.script_content))
            self.in_script = False


def validate():
    page = ROOT / "index.html"
    parser = PageParser()
    parser.feed(page.read_text(encoding="utf-8"))

    config = json.loads((ROOT / "staticwebapp.config.json").read_text(encoding="utf-8"))
    headers = config["globalHeaders"]
    required = {
        "Content-Security-Policy",
        "X-Content-Type-Options",
        "X-Frame-Options",
        "Referrer-Policy",
        "Permissions-Policy",
    }
    assert required <= headers.keys(), "Required security headers are missing"
    policy = headers["Content-Security-Policy"]
    for directive in ("default-src 'self'", "object-src 'none'", "frame-ancestors 'none'"):
        assert directive in policy, f"CSP is missing {directive}"
    script_policy = policy.split("script-src ", 1)[1].split(";", 1)[0]
    assert "'unsafe-inline'" not in script_policy and "'unsafe-eval'" not in script_policy
    assert "https://overpass-api.de" in policy
    assert "geolocation=(self)" in headers["Permissions-Policy"]

    assert len(parser.inline_scripts) == 1, "Expected one inline app script"
    digest = base64.b64encode(
        hashlib.sha256(parser.inline_scripts[0].encode("utf-8")).digest()
    ).decode("ascii")
    assert f"'sha256-{digest}'" in script_policy, "CSP hash does not match the app script"

    for reference in parser.references:
        target = urljoin(f"{ORIGIN}/", reference)
        parsed = urlsplit(target)
        if parsed.netloc != urlsplit(ORIGIN).netloc:
            continue
        if parsed.scheme not in {"http", "https"}:
            continue
        file_path = (ROOT / unquote(parsed.path).lstrip("/")).resolve()
        assert file_path.is_relative_to(ROOT), f"Local reference escapes the site root: {reference}"
        if file_path.is_dir():
            file_path /= "index.html"
        assert file_path.is_file(), f"Missing local reference: {reference}"


if __name__ == "__main__":
    validate()
    print("Validated Thrift Trail security headers, CSP, and local references")
