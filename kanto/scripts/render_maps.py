#!/usr/bin/env python3
"""Render static FRLG backgrounds from an authorized LOCAL pret checkout.
No network, no ROM execution, no application writes. Original art stays outside Git.
"""
import argparse, hashlib, json, re, struct, subprocess
from pathlib import Path
from functools import lru_cache
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
PRIMARY = 640
TILE = 16

def read_json(path):
    return json.loads(path.read_text(encoding='utf-8'))

def palette(path):
    lines=path.read_text().splitlines()
    if len(lines)<19 or lines[0].strip()!='JASC-PAL' or int(lines[2])!=16:
        raise ValueError(f'Invalid palette: {path}')
    colors=[tuple(map(int, row.split())) for row in lines[3:19]]
    if any(len(c)!=3 or any(v<0 or v>255 for v in c) for c in colors):
        raise ValueError(f'Invalid RGB values: {path}')
    return colors

def words(path):
    raw=path.read_bytes()
    if len(raw)%2: raise ValueError(f'Odd-length binary: {path}')
    return struct.unpack('<'+'H'*(len(raw)//2),raw)

def within(root, rel):
    p=(root/rel).resolve()
    if not p.is_relative_to(root.resolve()): raise ValueError('Path outside source')
    return p

class Renderer:
    def __init__(self, source):
        self.source=source.resolve()
        headers=(self.source/'src/data/tilesets/metatiles.h').read_text()
        self.dirs={f'gTileset_{n}':str(Path(p).parent) for n,p in re.findall(r'gMetatiles_(\w+)\[\]\s*=\s*INCBIN_U16\("([^"]+/metatiles\.bin)"\)',headers)}
        if not self.dirs: raise ValueError('Tileset header not recognized')
        self.warnings=set()

    @lru_cache(maxsize=64)
    def load(self,name):
        directory=within(self.source,self.dirs[name])
        # FRLG headers.h: SilphCo reuses Condominiums tiles and palettes, with its own metatiles.
        graphics=within(self.source,self.dirs['gTileset_Condominiums']) if name=='gTileset_SilphCo' else directory
        im=Image.open(graphics/'tiles.png')
        if im.mode!='P' or im.width%8 or im.height%8:
            raise ValueError(f'Invalid indexed tileset {name}: {im.mode} {im.size}')
        if max(im.getdata(),default=0)>15: raise ValueError(f'Palette index >15 in {name}')
        tiles=[tuple(im.crop((x,y,x+8,y+8)).getdata()) for y in range(0,im.height,8) for x in range(0,im.width,8)]
        raw=words(directory/'metatiles.bin')
        if len(raw)%8: raise ValueError(f'Invalid metatile refs: {name}')
        meta=[raw[i:i+8] for i in range(0,len(raw),8)]
        pals=[palette(graphics/'palettes'/f'{i:02}.pal') for i in range(16)]
        return tiles,meta,pals

    @lru_cache(maxsize=32768)
    def metatile(self,p,s,idx):
        pt,pm,pp=self.load(p); st,sm,sp=self.load(s)
        metas=pm if idx<PRIMARY else sm; j=idx if idx<PRIMARY else idx-PRIMARY
        if j>=len(metas): raise ValueError(f'Undefined metatile {idx} in {p}/{s}')
        pals=pp[:7]+sp[7:]
        # Static backdrop plus the two 4-quadrant layers. No actor, warp, or overlay sprites.
        canvas=Image.new('RGBA',(16,16),(*pals[0][0],255))
        for k,ref in enumerate(metas[j]):
            ti=ref&1023; pal=(ref>>12)&15; bank=pt if ti<PRIMARY else st; n=ti if ti<PRIMARY else ti-PRIMARY
            if n>=len(bank):
                self.warnings.add(f'{p}/{s}: static tile {ti} missing (possibly animated)')
                continue
            tile=Image.new('RGBA',(8,8)); px=bank[n]
            tile.putdata([(*pals[pal][i],0 if i==0 else 255) for i in px])
            if ref&1024: tile=tile.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
            if ref&2048: tile=tile.transpose(Image.Transpose.FLIP_TOP_BOTTOM)
            canvas.alpha_composite(tile,((k%2)*8,((k%4)//2)*8))
        return canvas

    def render(self,m):
        p,s=m['tilesets']; w,h=m['widthTiles'],m['heightTiles']
        if not (isinstance(w,int) and isinstance(h,int) and w>0 and h>0 and w*h<=100000): raise ValueError('Map size invalid')
        blocks=words(within(self.source,m['layoutFile']))
        if len(blocks)!=w*h: raise ValueError(f'Layout size mismatch: {m["sourceMap"]}')
        im=Image.new('RGBA',(w*TILE,h*TILE))
        for n,b in enumerate(blocks): im.paste(self.metatile(p,s,b&1023),((n%w)*TILE,(n//w)*TILE))
        return im.convert('RGB')


def verify_checkout(source, expected_commit):
    """Refuse a different or modified checkout; never silently accept transcoded binaries."""
    try:
        actual=subprocess.check_output(['git','-C',str(source),'rev-parse','HEAD'],text=True).strip()
        if actual!=expected_commit:
            raise ValueError(f'Source commit mismatch: {actual}; expected {expected_commit}')
        paths=['data/maps','data/layouts','data/tilesets','src/data/tilesets']
        # Check both staged and unstaged modifications to tracked source inputs.
        diff=subprocess.run(['git','-C',str(source),'diff','--quiet','HEAD','--',*paths])
        if diff.returncode!=0:
            raise ValueError('Tracked source inputs changed; use a clean pinned checkout')
    except (OSError,subprocess.CalledProcessError) as e:
        raise ValueError('A local Git checkout of the pinned source is required') from e

def check_layout_binary(source, m):
    path=within(source,m['layoutFile'])
    expected=2*m['widthTiles']*m['heightTiles']
    actual=path.stat().st_size
    if actual!=expected:
        raise ValueError(f'Layout binary size mismatch: {m["sourceMap"]}: {actual} bytes, expected {expected}. Do not use a text-transcoded download.')

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source',required=True,type=Path,help='Local pinned pret/pokefirered checkout containing authorized source assets')
    parser.add_argument('--root',type=Path,default=ROOT)
    parser.add_argument('--only',nargs='*',help='Optional exact source-map names (smoke test)')
    parser.add_argument('--overwrite',action='store_true')
    parser.add_argument('--preflight',action='store_true',help='Check pinned checkout, map metadata, binary sizes and tilesets without writing images')
    args=parser.parse_args(); root=args.root.resolve(); src=args.source.resolve()
    maps=read_json(root/'data/maps.json'); wanted=set(args.only or [m['sourceMap'] for m in maps])
    if not wanted or wanted-{m['sourceMap'] for m in maps}: parser.error('Unknown map name')
    manifest=read_json(root/'data/manifest.json')
    verify_checkout(src,manifest['source']['commit'])
    # Check all selected inputs before writing any images.
    layouts={x['id']:x for x in read_json(src/'data/layouts/layouts.json')['layouts']}
    for m in maps:
        if m['sourceMap'] not in wanted: continue
        raw=(src/'data/maps'/m['sourceMap']/'map.json').read_bytes()
        gitsha=hashlib.sha1(b'blob '+str(len(raw)).encode()+b'\0'+raw).hexdigest()
        if gitsha!=m['sourceBlob']: raise ValueError(f'Source version mismatch: {m["sourceMap"]}; use {manifest["source"]["commit"]}')
        l=layouts[m['layoutId']]
        if (l['width'],l['height'],l['blockdata_filepath'],[l['primary_tileset'],l['secondary_tileset']])!=(m['widthTiles'],m['heightTiles'],m['layoutFile'],m['tilesets']): raise ValueError('Layout metadata mismatch')
        check_layout_binary(src,m)
    r=Renderer(src)
    if args.preflight:
        for name in sorted({s for m in maps if m['sourceMap'] in wanted for s in m['tilesets']}):
            r.load(name)
        print(f'Preflight OK: {len(wanted)} map layouts; checkout and tileset inputs validated. No images written.')
        return 0
    results=[]; failures=[]
    for m in maps:
        if m['sourceMap'] not in wanted: continue
        path=within(root,m['imagePath'])
        try:
            if path.exists() and not args.overwrite: raise FileExistsError('Existing image; use --overwrite explicitly')
            im=r.render(m)
            if im.size!=(m['widthPx'],m['heightPx']): raise ValueError('Image size mismatch')
            path.parent.mkdir(parents=True,exist_ok=True); tmp=path.with_suffix('.tmp.png'); im.save(tmp); tmp.replace(path)
            results.append({'mapId':m['id'],'path':m['imagePath'],'sha256':hashlib.sha256(path.read_bytes()).hexdigest(),'width':im.width,'height':im.height})
            print('OK',m['sourceMap'],im.size)
        except Exception as e:
            failures.append({'mapId':m['id'],'reason':str(e)}); print('FAIL',m['sourceMap'],e)
    report=root/'private-assets/render-report.json'; report.parent.mkdir(parents=True,exist_ok=True)
    report.write_text(json.dumps({'rendered':results,'failures':failures,'warnings':sorted(r.warnings),'sourceCommit':manifest['source']['commit']},indent=2),encoding='utf-8')
    print(f'{len(results)} rendered; {len(failures)} failed; {len(r.warnings)} static-tile warnings. Review images before import.')
    return 1 if failures else 0

if __name__=='__main__': raise SystemExit(main())
