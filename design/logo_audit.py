"""Download candidate logos for review (run by .github/workflows/logo-audit.yml).
For each domain: the copy stored by the app's logo function, Google's 256px favicon, the site's
apple-touch-icon, every <link rel=*icon*> on its home page, manifest icons, and the first inline <svg>."""
import json, os, re, sys, urllib.request
from urllib.parse import urljoin

UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15'
OUT = 'logo-audit'
os.makedirs(OUT, exist_ok=True)
index = []

def get(url, limit=600_000):
    try:
        req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept': '*/*'})
        with urllib.request.urlopen(req, timeout=20) as r:
            return r.geturl(), r.headers.get('content-type', ''), r.read(limit)
    except Exception as e:
        return None, None, None

def save(domain, tag, url):
    final, ctype, body = get(url)
    if body and len(body) > 80 and not (ctype or '').startswith('text/html'):
        name = f'{domain}.{tag}'
        open(os.path.join(OUT, name), 'wb').write(body)
        index.append({'domain': domain, 'file': name, 'url': url, 'type': ctype, 'bytes': len(body)})

for domain in [l.strip() for l in open(sys.argv[1]) if l.strip()]:
    save(domain, 'stored', f'https://pusrdsluaexhodkziwie.supabase.co/storage/v1/object/public/logos/v1/{domain}')
    save(domain, 'gfav256', f'https://t1.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&url=https://{domain}&size=256')
    base, _, html = None, None, None
    for home in (f'https://www.{domain}/', f'https://{domain}/'):
        base, _, html = get(home, 2_000_000)
        if html:
            break
    if not html:
        continue
    html = html.decode('utf-8', 'ignore')
    save(domain, 'touch', urljoin(base, '/apple-touch-icon.png'))
    head = re.split(r'</head>', html, flags=re.I)[0]
    for i, tag in enumerate(re.findall(r'<link\b[^>]*>', head, flags=re.I)[:40]):
        rel = (re.search(r'rel\s*=\s*["\']([^"\']+)', tag, re.I) or [None, ''])[1].lower()
        href = (re.search(r'href\s*=\s*["\']([^"\']+)', tag, re.I) or [None, ''])[1]
        if not href:
            continue
        if 'icon' in rel:
            save(domain, f'link{i}', urljoin(base, href.replace('&amp;', '&')))
        elif rel == 'manifest':
            _, _, m = get(urljoin(base, href))
            try:
                for j, ic in enumerate(json.loads(m or b'{}').get('icons', [])[:6]):
                    save(domain, f'manifest{j}', urljoin(urljoin(base, href), ic.get('src', '')))
            except Exception:
                pass
    svg = re.search(r'<svg\b.*?</svg>', html, flags=re.S | re.I)
    if svg and len(svg.group(0)) < 60_000:
        open(os.path.join(OUT, f'{domain}.inline.svg'), 'w').write(svg.group(0))
        index.append({'domain': domain, 'file': f'{domain}.inline.svg', 'url': base, 'type': 'inline svg'})

json.dump(index, open(os.path.join(OUT, 'index.json'), 'w'), indent=1)
print(len(index), 'files')
