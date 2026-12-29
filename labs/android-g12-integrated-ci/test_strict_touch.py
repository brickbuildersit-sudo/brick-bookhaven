import unittest
from strict_touch import approved_point,parse_touch,latest_pair
class TestStrictTouch(unittest.TestCase):
 def setUp(self):
  self.a='touch=settings music 393 748 150 450 690 1';self.b=self.a[:-1]+'2'
 def p(self,a=None,b=None,s='settings',alias='music',wv=(0,144,786,1640),hit=(260,1000,360,1080)):
  return approved_point(a or self.a,b or self.b,s,alias,wv,hit,(786,1704))
 def test_positive(self):self.assertEqual(self.p(),(300,1044))
 def test_stale(self):self.assertIsNone(self.p(b=self.a))
 def test_moved(self):self.assertIsNone(self.p(b=self.b.replace('150 450','150 451')))
 def test_wrong_panel(self):self.assertIsNone(self.p(s='room'))
 def test_wrong_target(self):self.assertIsNone(self.p(alias='updates'))
 def test_clipped_ax(self):self.assertIsNone(self.p(hit=(260,1000,299,1080)))
 def test_dock(self):self.assertIsNone(self.p(a=self.a.replace('450 690','689 690'),b=self.b.replace('450 690','689 690')))
 def test_wrong_scale(self):self.assertIsNone(self.p(wv=(0,144,786,1550)))
 def test_offscreen(self):self.assertIsNone(self.p(wv=(0,-1,786,1495)))
 def test_unbounded(self):self.assertIsNone(parse_touch(self.a+'secret'))
 def test_huge(self):self.assertIsNone(parse_touch(self.a.replace('393','9999')))
 def test_fresh_complete_frames(self):self.assertEqual(latest_pair(['surface=settings',self.a,'frame=settings 1','surface=settings',self.b,'frame=settings 2'],'settings','music'),(self.a,self.b))
 def test_omitted_current_target(self):self.assertIsNone(latest_pair([self.a,'frame=settings 1',self.b,'frame=settings 2','surface=settings','frame=settings 3'],'settings','music'))
 def test_partial_current_frame(self):self.assertIsNone(latest_pair([self.a,'frame=settings 1',self.b,'frame=settings 2','surface=settings'],'settings','music'))
 def test_duplicate_current_target(self):self.assertIsNone(latest_pair([self.a,'frame=settings 1',self.b,self.b,'frame=settings 2'],'settings','music'))
 def test_wrong_frame_panel(self):self.assertIsNone(latest_pair([self.a,'frame=settings 1',self.b,'frame=room 2'],'settings','music'))
 def test_out_of_order_frame(self):self.assertIsNone(latest_pair([self.b,'frame=settings 2',self.a,'frame=settings 1'],'settings','music'))
if __name__=='__main__':unittest.main()
