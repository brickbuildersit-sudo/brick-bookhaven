import struct,unittest
from native_bootstrap import room_controls,png_receipt
PKG='org.brick.bookhaven.g14perfbase'
def node(label,package=PKG,bounds='[20,20][120,80]',enabled='true',clickable='true',child=''):
 return f'<node package="{package}" text="{label}" bounds="{bounds}" enabled="{enabled}" clickable="{clickable}">{child}</node>'
def tree(*n):return '<hierarchy>'+''.join(n)+'</hierarchy>'
class Tests(unittest.TestCase):
 def test_complete(self):
  r=room_controls(tree(node('Sala'),node('Biblioteca'),node('Ajustes')),PKG);self.assertEqual(r['status'],'ROOM_CONTROLS_UNIQUE')
 def test_clickable_parent(self):
  raw=tree(node('',bounds='[10,10][150,100]',child=node('Sala',clickable='false')),node('Biblioteca'),node('Ajustes'))
  self.assertEqual(room_controls(raw,PKG)['counts']['Sala'],1)
 def test_wrong_or_duplicate(self):
  for bad in (node('Sala',package='foreign'),node('Sala',bounds='[-1,0][120,80]'),node('Sala',enabled='false'),node('Sala',clickable='false'),node('Sala',bounds='[0,0][786,1704]'),node('Sala')+node('Sala')):
   with self.subTest(bad=bad):self.assertEqual(room_controls(tree(bad,node('Biblioteca'),node('Ajustes')),PKG)['status'],'ROOM_CONTROLS_INCOMPLETE')
 def test_unknown_xml(self):
  with self.assertRaises(Exception):room_controls('not XML',PKG)
 def test_png_guard(self):
  raw=b'\x89PNG\r\n\x1a\n'+b'\x00\x00\x00\rIHDR'+struct.pack('>II',786,1704)+b'\x00'*16
  r=png_receipt(raw);self.assertEqual((r['width'],r['height']),(786,1704));self.assertEqual(len(r['sha256']),64)
  for bad in (b'invalid',raw[:20],raw[:16]+struct.pack('>II',1,1)+raw[24:]):
   with self.assertRaises(ValueError):png_receipt(bad)
if __name__=='__main__':unittest.main()
