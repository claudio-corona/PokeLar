#!/usr/bin/env python3
"""Acquire EXISTING FRLG images locally, never render or publish game artwork.
Downloads are candidates only; inspect before copying to private-assets/maps.
Requires requests, beautifulsoup4 and Pillow. No database or application access.
"""
import argparse, csv, hashlib, io, json, re, time
from pathlib import Path
from urllib.parse import urljoin, urlsplit, unquote
import requests
from bs4 import BeautifulSoup
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
DOMAINS = ('bulbagarden.net', 'vgmaps.de', 'vgmaps.com', 'spriters-resource.com', 'vg-resource.com')
LIMIT = 48 * 1024 * 1024

def require(ok, message):
    if not ok:
        raise ValueError(message)

def sha(data):
    return hashlib.sha256(data).hexdigest()

def norm(text):
    return ' '.join(text.split()).casefold()

def trusted(url):
    p = urlsplit(url)
    host = p.hostname or ''
    return p.scheme == 'https' and not p.username and not p.password and p.port in (None, 443) and any(host == d or host.endswith('.' + d) for d in DOMAINS)

def safe_path(root, relative):
    p = (root / relative).resolve()
    require(p.is_relative_to(root.resolve()), 'Path outside working directory')
    return p

def atomic(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + '.tmp')
    tmp.write_bytes(data)
    tmp.replace(path)

def load(path):
    return json.loads(path.read_text(encoding='utf-8'))

class Sources:
    def __init__(self):
        self.session = requests.Session()
        self.session.headers['User-Agent'] = 'Pokelar-Kanto/1.0 (local map reference acquisition)'
        self.pages = {}

    def get(self, url):
        for _ in range(6):
            require(trusted(url), 'Unsupported source URL: ' + url)
            time.sleep(0.7)
            with self.session.get(url, timeout=(12, 45), stream=True, allow_redirects=False) as response:
                if response.status_code in (301, 302, 303, 307, 308):
                    url = urljoin(url, response.headers['Location'])
                    continue
                response.raise_for_status()
                require(int(response.headers.get('Content-Length', 0)) <= LIMIT, 'Source too large')
                parts, size = [], 0
                for chunk in response.iter_content(65536):
                    size += len(chunk)
                    require(size <= LIMIT, 'Source too large')
                    parts.append(chunk)
                return url, b''.join(parts)
        raise ValueError('Too many redirects')

    def page(self, url):
        if url not in self.pages:
            final, body = self.get(url)
            self.pages[url] = (final, BeautifulSoup(body, 'html.parser'))
        return self.pages[url]

    def unique_href(self, base, elements):
        urls = set()
        for a in elements:
            href = a.get('href')
            if href:
                u = urljoin(base, href)
                if trusted(u):
                    urls.add(u)
        require(len(urls) == 1, 'Expected one source link, found ' + str(len(urls)))
        return urls.pop()

    def find_index_entry(self, url, title, provider):
        base, soup = self.page(url)
        matches = []
        for a in soup.select('a[href]'):
            label = a.get_text(' ', strip=True)
            labels = [label, a.get('title', '')]
            if provider == 'VGMaps':
                labels = [re.split(r'Creator(?:s)?:', x, maxsplit=1, flags=re.I)[0].strip() for x in labels]
                if not ('maps/view' in a['href'] or 'm=' in a['href']):
                    continue
            else:
                if '/asset/' not in a['href']:
                    continue
                labels += [i.get('alt', '') for i in a.select('img[alt]')]
            if any(norm(x) == norm(title) for x in labels):
                matches.append(a)
        return self.unique_href(base, matches)

    def image_url(self, source):
        provider = source['provider']
        page = source['pageUrl']
        if provider == 'Bulbagarden Archives':
            base, soup = self.page(page)
            return self.unique_href(base, soup.select('#file a[href], .fullImageLink a[href]'))
        if provider == 'VGMaps':
            page = self.find_index_entry(page, source['entryTitle'], provider)
            base, soup = self.page(page)
            return self.unique_href(base, [a for a in soup.select('a[href]') if norm(a.get_text(' ', strip=True)) == 'download' or a.has_attr('download')])
        if provider == 'The Spriters Resource':
            if '/asset/' not in page:
                page = self.find_index_entry(page, source['entryTitle'], provider)
            base, soup = self.page(page)
            # Prefer explicit image download links. Never take a thumbnail by its name alone.
            links = []
            for a in soup.select('a[href]'):
                href = a['href']
                label = norm(a.get_text(' ', strip=True))
                if (a.has_attr('download') or 'download' in label) and re.search(r'\.(png|webp|jpe?g)(?:$|\?)', href, re.I):
                    links.append(a)
            if links:
                return self.unique_href(base, links)
            images = set()
            for im in soup.select('img[src][alt]'):
                u = urljoin(base, im['src'])
                if norm(im['alt']) == norm(source['entryTitle']) and trusted(u) and not re.search(r'thumb|icon|preview', urlsplit(u).path, re.I) and re.search(r'\.(png|webp|jpe?g)$', urlsplit(u).path, re.I):
                    images.add(u)
            require(len(images) == 1, 'Full sheet URL not unambiguous: ' + page)
            return images.pop()
        raise ValueError('Unknown provider')

def key(source):
    return sha(json.dumps([source['provider'], source['pageUrl'], source.get('filename'), source.get('entryTitle')], ensure_ascii=False).encode())[:24]

def validate_bytes(data):
    with Image.open(io.BytesIO(data)) as im:
        require(im.format in ('PNG', 'WEBP', 'JPEG'), 'Unsupported image format')
        require(not getattr(im, 'is_animated', False), 'Animated image must be reviewed manually')
        require(im.width * im.height <= 65_000_000, 'Image exceeds pixel limit')
        result = im.format, [im.width, im.height]
        im.verify()
    return result

def download(sources, source, directory):
    k = key(source)
    record_path = directory / (k + '.json')
    if record_path.is_file():
        record = load(record_path)
        path = safe_path(directory, record['file'])
        if path.is_file() and sha(path.read_bytes()) == record['sha256']:
            return record
    u = sources.image_url(source)
    final, data = sources.get(u)
    fmt, size = validate_bytes(data)
    ext = {'PNG': '.png', 'WEBP': '.webp', 'JPEG': '.jpg'}[fmt]
    file = k + ext
    atomic(directory / file, data)
    record = {'key': k, 'source': source, 'imageUrl': final, 'file': file, 'format': fmt, 'size': size, 'sha256': sha(data)}
    atomic(record_path, json.dumps(record, ensure_ascii=False, indent=2).encode())
    return record

def candidate_draft(root, row, record):
    if record['size'] != row['expectedSize']:
        return None
    if record['source']['kind'] not in ('single_map', 'shared_layout_candidate'):
        return None
    path = safe_path(root, 'private-assets/source-images/' + record['file'])
    out = safe_path(root, 'private-assets/map-candidates/' + row['sourceMap'] + '.png')
    out.parent.mkdir(parents=True, exist_ok=True)
    with Image.open(path) as im:
        im.load()
        # Preserve pixels and dimensions; format conversion only, no resize.
        im.save(out, format='PNG')
    return str(out.relative_to(root))

def apply_review(root, catalog, review_path):
    """Only explicit reviewed source selection may enter the canonical map folder."""
    reviews = load(review_path)
    rows = {r['mapId']: r for r in catalog['rows']}
    require(isinstance(reviews, list), 'Review must be a list')
    seen = set()
    for review in reviews:
        map_id = review['mapId']
        require(map_id in rows and map_id not in seen, 'Unknown or repeated map ID')
        seen.add(map_id)
        row = rows[map_id]
        require(review.get('geometryVerified') is True and review.get('visualReviewed') is True and review.get('rightsConfirmed') is True, 'Missing review checks for ' + map_id)
        require(bool(review.get('sourceUrl')) and trusted(review['sourceUrl']) and bool(review.get('coordinateEvidence')) and bool(review.get('reviewer')), 'Missing provenance/alignment evidence')
        path = safe_path(root / 'private-assets/source-images', review['sourceFile'])
        raw = path.read_bytes()
        require(sha(raw) == review['sourceSha256'], 'Source changed since review')
        validate_bytes(raw)
        out = safe_path(root, row['localPath'])
        require(not out.exists(), 'Refusing to overwrite canonical image: ' + map_id)
        with Image.open(io.BytesIO(raw)) as im:
            crop = review.get('crop')
            if crop is not None:
                require(isinstance(crop, list) and len(crop) == 4 and all(type(v) is int for v in crop), 'Invalid crop')
                l,t,r,b = crop
                require(0 <= l < r <= im.width and 0 <= t < b <= im.height, 'Crop outside image')
                im = im.crop(crop)
            require(list(im.size) == row['expectedSize'], 'Canonical dimensions mismatch: ' + map_id)
            buf = io.BytesIO()
            im.save(buf, format='PNG')
        provenance = dict(review, outputSha256=sha(buf.getvalue()), expectedSize=row['expectedSize'])
        atomic(out, buf.getvalue())
        atomic(out.with_suffix('.review.json'), json.dumps(provenance, ensure_ascii=False, indent=2).encode())
        print('REVIEWED', map_id)

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', type=Path, default=ROOT)
    parser.add_argument('--only', nargs='+', help='Exact sourceMap identifiers')
    parser.add_argument('--all-candidates', action='store_true', help='Also fetch alternatives and full sheets')
    parser.add_argument('--download', action='store_true', help='Retrieve only assets you are authorized to use')
    parser.add_argument('--apply-review', type=Path, help='Local approved review JSON; no network needed')
    args = parser.parse_args()
    root = args.root.resolve()
    catalog = load(root / 'data/image_catalog.json')
    all_rows = catalog['rows']
    wanted = set(args.only or [r['sourceMap'] for r in all_rows])
    require(wanted <= {r['sourceMap'] for r in all_rows}, 'Unknown map')
    if args.apply_review:
        apply_review(root, catalog, args.apply_review)
        return 0
    rows = [r for r in all_rows if r['sourceMap'] in wanted]
    if not args.download:
        print(json.dumps({'maps': len(rows), 'status': catalog['counts'], 'downloadRequested': False}, indent=2))
        return 0
    directory = root / 'private-assets/source-images'
    directory.mkdir(parents=True, exist_ok=True)
    sources = Sources()
    cache, results = {}, []
    for row in rows:
        preferred = row['preferredCandidate']
        candidates = ([preferred] if preferred else []) + [c for c in row['candidates'] if c != preferred]
        candidates = [c for c in candidates if c['kind'] not in ('reference_only', 'group_reference_only', 'variant_search_lead')]
        attempts, selected = [], None
        for c in candidates:
            k = key(c)
            if k not in cache:
                try:
                    cache[k] = {'ok': True, 'record': download(sources, c, directory)}
                except Exception as exc:
                    cache[k] = {'ok': False, 'error': str(exc)}
            attempt = dict(cache[k], source=c)
            attempts.append(attempt)
            if attempt['ok']:
                record = dict(attempt['record'], source=c)
                if selected is None or (selected['size'] != row['expectedSize'] and record['size'] == row['expectedSize']):
                    selected = record
                if not args.all_candidates and record['size'] == row['expectedSize'] and c['kind'] in ('single_map', 'shared_layout_candidate'):
                    break
        draft = candidate_draft(root, row, selected) if selected else None
        results.append({'mapId': row['mapId'], 'sourceMap': row['sourceMap'], 'expectedSize': row['expectedSize'], 'catalogStatus': row['status'], 'selected': selected, 'draft': draft, 'readyForImport': False, 'attempts': attempts})
        print(row['sourceMap'], 'draft' if draft else 'source retrieved; alignment required' if selected else 'unresolved')
    out = root / 'private-assets/download-report.json'
    atomic(out, json.dumps({'maps': results, 'readyForImport': False}, ensure_ascii=False, indent=2).encode())
    print('Retrieved candidates:', sum(r['selected'] is not None for r in results), '/', len(rows), '; exact-size drafts:', sum(r['draft'] is not None for r in results))
    return 0 if all(r['selected'] for r in results) else 1

if __name__ == '__main__':
    raise SystemExit(main())
