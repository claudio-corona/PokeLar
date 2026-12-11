import sys,tempfile,struct,unittest
from pathlib import Path
from PIL import Image
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
from render_maps import Renderer,within,words,palette
from validate_pack import pos

class RendererTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.root=Path(self.tmp.name)
        h=self.root/'src/data/tilesets';h.mkdir(parents=True)
        (h/'metatiles.h').write_text('const u16 gMetatiles_Primary[] = INCBIN_U16("data/tilesets/primary/p/metatiles.bin");\nconst u16 gMetatiles_Secondary[] = INCBIN_U16("data/tilesets/secondary/s/metatiles.bin");')
        for folder,color in [('primary/p',(220,0,0)),('secondary/s',(0,220,0))]:
            path=self.root/'data/tilesets'/folder;(path/'palettes').mkdir(parents=True)
            im=Image.new('P',(16,8));im.putpalette([0,0,0,255,255,255]+[0]*762)
            im.putdata([1 if x<8 else (1 if x==8 and y==0 else 0) for y in range(8) for x in range(16)]);im.save(path/'tiles.png')
            refs=[0]*4+[1]*4 if folder.startswith('primary') else [640|(7<<12)]*4+[641|1024|2048|(7<<12)]*4
            (path/'metatiles.bin').write_bytes(struct.pack('<8H',*refs))
            for i in range(16):
                values=[(0,0,0),color]+[(0,0,0)]*14
                (path/'palettes'/f'{i:02}.pal').write_text('JASC-PAL\n0100\n16\n'+'\n'.join(' '.join(map(str,c)) for c in values)+'\n')
        (self.root/'map.bin').write_bytes(struct.pack('<2H',0|0x400,640))
        self.r=Renderer(self.root);self.map={'tilesets':['gTileset_Primary','gTileset_Secondary'],'widthTiles':2,'heightTiles':1,'layoutFile':'map.bin','sourceMap':'test'}
    def tearDown(self): self.tmp.cleanup()
    def test_primary_secondary_and_mask(self):
        im=self.r.render(self.map);self.assertEqual(im.size,(32,16));self.assertEqual(im.getpixel((3,4)),(220,0,0));self.assertEqual(im.getpixel((20,4)),(0,220,0))
    def test_invalid_length(self):
        (self.root/'map.bin').write_bytes(b'\x00');self.assertRaises(ValueError,self.r.render,self.map)
    def test_undefined_metatile(self):
        (self.root/'map.bin').write_bytes(struct.pack('<2H',123,640));self.assertRaises(ValueError,self.r.render,self.map)
    def test_path_guard(self): self.assertRaises(ValueError,within,self.root,'../escape')
    def test_positions(self):
        self.assertTrue(pos({'x':0,'y':1}));self.assertFalse(pos({'x':-0.1,'y':1}));self.assertFalse(pos({'x':float('nan'),'y':0}));self.assertFalse(pos({'x':True,'y':0}));self.assertFalse(pos(None))
if __name__=='__main__':unittest.main()
