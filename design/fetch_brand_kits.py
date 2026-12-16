"""Fetch official logo files for the three vendors from their own press/media pages (run by logo-audit.yml).
Saves any logo-looking .svg/.png/.zip linked from those pages (zips are unpacked) into logo-audit/kits/."""
import io, os, re, urllib.request, zipfile
from urllib.parse import urljoin

UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15'
OUT = 'logo-audit/kits'
os.makedirs(OUT, exist_ok=True)
DIRECT = {
    'proofpoint': ['https://www.proofpoint.com/sites/default/files/logos/proofpoint-logo-color.svg'],
}
PAGES = {
    'proofpoint': ['https://www.proofpoint.com/us/newsroom/media-kit'],
    'paloalto': ['https://www.paloaltonetworks.com/company/press-kit', 'https://www.paloaltonetworks.com/'],
    'withsecure': ['https://www.withsecure.com/en/whats-new/media-library', 'https://www.withsecure.com/en'],
}

def get(url, limit=20_000_000):
    try:
        req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept': '*/*'})
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.geturl(), r.read(limit)
    except Exception as e:
        print('fail', url, e)
        return None, None

def keep(vendor, name, data):
    safe = re.sub(r'[^A-Za-z0-9._-]+', '_', name)[-80:]
    open(os.path.join(OUT, f'{vendor}__{safe}'), 'wb').write(data)
    print('saved', vendor, safe, len(data))

for vendor, urls in DIRECT.items():
    for u in urls:
        _, b = get(u)
        if b: keep(vendor, u.rsplit('/', 1)[-1], b)

for vendor, pages in PAGES.items():
    for page in pages:
        base, html = get(page, 3_000_000)
        if not html:
            continue
        html = html.decode('utf-8', 'ignore')
        # inline <svg> blocks that look like a logo (header logo)
        for i, svg in enumerate(re.findall(r'<svg\b[^>]*>.*?</svg>', html, flags=re.S | re.I)[:30]):
            if re.search(r'logo|palo|proofpoint|withsecure', svg[:400], re.I) and len(svg) < 80_000:
                keep(vendor, f'inline{i}.svg', svg.encode())
        links = set(re.findall(r'''(?:href|src)=["']([^"']+\.(?:svg|png|zip)(?:\?[^"']*)?)["']''', html, flags=re.I))
        for href in sorted(links):
            if not re.search(r'logo|brand|press|media', href, re.I):
                continue
            u = urljoin(base, href.replace('&amp;', '&'))
            _, b = get(u)
            if not b:
                continue
            if u.lower().split('?')[0].endswith('.zip'):
                try:
                    z = zipfile.ZipFile(io.BytesIO(b))
                    for n in z.namelist():
                        if re.search(r'\.(svg|png)$', n, re.I) and z.getinfo(n).file_size < 3_000_000:
                            keep(vendor, 'zip_' + n.replace('/', '_'), z.read(n))
                except Exception as e:
                    print('bad zip', u, e)
            else:
                keep(vendor, u.split('?')[0].rsplit('/', 1)[-1], b)
