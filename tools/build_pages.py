"""Assemble static pages from src/ into the repo root.

Each src/pages/<name>.html starts with a front-matter block:
    ---
    title: Page title
    key: nav key (home|screener|scan|risk|alerts|watchlist|academy|more)
    desc: meta description
    rail: true|false      (right column; default false)
    scripts: js/a.js js/b.js
    ---
followed by the <main> markup (and an <aside class="rail"> when rail is true).

Usage: python3 tools/build_pages.py
"""
import glob
import json
import os
import re

SITE = os.environ.get("SITE_URL", "https://eyesscreener.vercel.app").rstrip("/")
OG_IMAGE = SITE + "/assets/brand/og-image.png"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "src")


def read(path):
    with open(os.path.join(SRC, path), encoding="utf-8") as f:
        return f.read()


def parse(text):
    m = re.match(r"---\n(.*?)\n---\n", text, re.S)
    meta = {}
    for line in m.group(1).splitlines():
        k, v = line.split(":", 1)
        meta[k.strip()] = v.strip()
    return meta, text[m.end():]


def main():
    sprite = read("partials/sprite.html").replace("  </svg>\n", read("partials/sprite-extra.html") + "  </svg>\n")
    sitemap = []
    header, sidebar, bottom = (read(f"partials/{n}.html") for n in ("header", "sidebar", "bottom"))
    for path in sorted(glob.glob(os.path.join(SRC, "pages", "*.html"))):
        name = os.path.basename(path)
        meta, body = parse(open(path, encoding="utf-8").read())
        key = meta["key"]
        nav = lambda html: re.sub(
            r'<a href="([^"]*)"((?: class="[^"]*")?) data-key="%s"' % key,
            lambda m: '<a href="%s" class="%s active" aria-current="page" data-key="%s"' % (
                m.group(1), re.sub(r'class="|"', "", m.group(2)).strip(), key),
            html)
        path = "/" if name == "index.html" else "/" + name[:-5]
        url = SITE + path
        noindex = meta.get("robots") == "noindex"
        if not noindex:
            sitemap.append((url, "1.0" if path == "/" else "0.8" if path in ("/investigator", "/risk-radar", "/home") else "0.6"))
        robots = '<meta name="robots" content="noindex, nofollow" />' if noindex else '<meta name="robots" content="index, follow, max-image-preview:large" />'
        ld = ""
        if path == "/":
            ld = "<script type=\"application/ld+json\">" + json.dumps({"@context": "https://schema.org", "@graph": [
                {"@type": "WebSite", "@id": SITE + "/#site", "url": SITE + "/", "name": "Dex Eyes", "description": meta["desc"], "inLanguage": "en",
                 "potentialAction": {"@type": "SearchAction", "target": {"@type": "EntryPoint", "urlTemplate": SITE + "/investigator?q={search_term_string}"}, "query-input": "required name=search_term_string"}},
                {"@type": "Organization", "@id": SITE + "/#org", "name": "Dex Eyes", "url": SITE + "/", "logo": SITE + "/assets/brand/icon-1024.png", "image": OG_IMAGE},
                {"@type": "WebApplication", "name": "Dex Eyes", "url": SITE + "/", "applicationCategory": "FinanceApplication", "operatingSystem": "Any", "image": OG_IMAGE,
                 "description": meta["desc"], "offers": {"@type": "Offer", "price": "0", "priceCurrency": "USD"}}]}) + "</script>\n  "
        seo = f"""{robots}
  {"" if name == "token.html" else f'<link rel="canonical" href="{url}" />'}
  <meta property="og:type" content="website" />
  {"" if name == "token.html" else f'<meta property="og:url" content="{url}" />'}
  <meta property="og:locale" content="en_US" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta property="og:image:alt" content="Dex Eyes: See Everything. Invest Wisely." />
  <meta name="twitter:title" content="{meta["title"]}" />
  <meta name="twitter:description" content="{meta["desc"]}" />
  <meta name="twitter:image" content="{OG_IMAGE}" />
  <meta name="application-name" content="Dex Eyes" />
  <meta name="apple-mobile-web-app-title" content="Dex Eyes" />
  {ld}"""
        if meta.get("layout") == "bare":
            bare_scripts = "".join('  <script src="%s"></script>\n' % sc for sc in meta.get("scripts", "").split())
            bare = f"""<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <title>{meta["title"]}</title>
  <meta name="robots" content="noindex, nofollow, noarchive" />
  <meta name="referrer" content="no-referrer" />
  <link rel="icon" type="image/png" href="/assets/brand/favicon.png" />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Poppins:wght@700;800&display=swap" rel="stylesheet" />
  <link rel="stylesheet" href="/css/styles.css" />
  <link rel="stylesheet" href="/css/pages.css" />
  <link rel="stylesheet" href="/css/dex.css" />
  <link rel="stylesheet" href="/css/admin.css" />
  <link rel="stylesheet" href="/css/ui.css" />
  <script>
    window.__dexTheme = function () {{
      var t = null; try {{ t = localStorage.getItem('dex-theme2'); }} catch (e) {{}}
      if (t !== 'dark' && t !== 'light') {{ var m = /(?:^|; )dex_theme=(dark|light)/.exec(document.cookie); t = m && m[1]; }}
      return t || 'light';
    }};
    document.documentElement.dataset.theme = window.__dexTheme();
  </script>
</head>
<body class="admin-bare" data-page="admin">
  {sprite}
  {body.strip()}
{bare_scripts}</body>
</html>
"""
            bare = bare.replace('src="assets/', 'src="/assets/')
            with open(os.path.join(ROOT, name), "w", encoding="utf-8") as f:
                f.write(bare)
            print("wrote", name, "(standalone)")
            continue
        scripts = "".join('  <script src="%s"></script>\n' % s for s in meta.get("scripts", "").split())
        out = f"""<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <title>{meta["title"]}</title>
  <meta name="description" content="{meta["desc"]}" />
  <meta name="theme-color" content="#ffffff" />
  {seo}<meta property="og:site_name" content="Dex Eyes" />
  <meta property="og:title" content="{meta["title"]}" />
  <meta property="og:description" content="{meta["desc"]}" />
  <meta property="og:image" content="{OG_IMAGE}" />
  <meta name="twitter:card" content="summary_large_image" />
  <link rel="icon" type="image/png" href="/assets/brand/favicon.png" />
  <link rel="apple-touch-icon" href="/assets/brand/apple-touch-icon.png" />
  <link rel="manifest" href="/manifest.webmanifest" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Poppins:wght@700;800&display=swap" rel="stylesheet" />
  <link rel="stylesheet" href="/css/styles.css" />
  <link rel="stylesheet" href="/css/pages.css" />
  <link rel="stylesheet" href="/css/dex.css" />
  <link rel="stylesheet" href="/css/ui.css" />
  <script>
    window.__dexTheme = function () {{
      var t = null; try {{ t = localStorage.getItem('dex-theme2'); }} catch (e) {{}}
      if (t !== 'dark' && t !== 'light') {{ var m = /(?:^|; )dex_theme=(dark|light)/.exec(document.cookie); t = m && m[1]; }}
      return t || 'light';
    }};
    document.documentElement.dataset.theme = window.__dexTheme();
  </script>
</head>
<body data-page="{key}">
  <!-- Icon sprite -->
  {sprite}
  {header}  <div class="layout{'' if meta.get('rail') == 'true' else ' no-rail'}">
    {nav(sidebar)}
    {body.strip()}
  </div>

  {nav(bottom)}
  <script src="/js/dex.js"></script>
{scripts}</body>
</html>
"""
        out = out.replace('src="assets/', 'src="/assets/')
        dest = os.path.join(ROOT, name)
        with open(dest, "w", encoding="utf-8") as f:
            f.write(out)
        print("wrote", name)

    write_site_files(sitemap)


def write_site_files(sitemap):
    cfg = open(os.path.join(ROOT, "lib", "config.js"), encoding="utf-8").read()
    toks = re.findall(r"chain: '(\w+)', address: '(0x[0-9a-fA-F]{40})'", cfg)
    seen = set()
    for chain, addr in toks:
        u = f"{SITE}/token?chain={chain}&amp;address={addr.lower()}"
        if u not in seen:
            seen.add(u)
            sitemap.append((u, "0.7"))
    today = __import__("datetime").date.today().isoformat()
    xml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    for u, pr in sitemap:
        xml += f"  <url><loc>{u}</loc><lastmod>{today}</lastmod><changefreq>{'hourly' if pr == '1.0' else 'daily' if pr in ('0.8', '0.7') else 'weekly'}</changefreq><priority>{pr}</priority></url>\n"
    xml += "</urlset>\n"
    open(os.path.join(ROOT, "sitemap.xml"), "w", encoding="utf-8").write(xml)
    robots = f"""User-agent: *
Allow: /
Disallow: /api/
Allow: /api/logo/
Allow: /api/icon/
Allow: /api/img
Disallow: /account
Disallow: /admin
Disallow: /settings

Sitemap: {SITE}/sitemap.xml
"""
    open(os.path.join(ROOT, "robots.txt"), "w", encoding="utf-8").write(robots)
    print("wrote sitemap.xml (%d urls), robots.txt" % len(sitemap))


if __name__ == "__main__":
    main()
