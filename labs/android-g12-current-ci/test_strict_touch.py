import unittest
from strict_touch import approved_point,parse_touch,latest_pair,parse_gesture,latest_gesture,approved_gesture,scroll_progress,verified_swipe_origin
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
class TestScroll(unittest.TestCase):
 def setUp(self):
  self.a='gesture=settings 393 748 13 660 250 690 7 90 386 680 0 250 1';self.b=self.a[:-1]+'2';self.wv=(0,144,786,1640);self.sheet=(14,324,772,1504);self.view=(786,1704)
 def g(self,pair=None,sheet=None):return approved_gesture(pair or [self.a,self.b],self.wv,sheet or self.sheet,self.view)
 def test_safe(self):self.assertEqual(self.g(),(26,1464,644,0))
 def test_foreign_sheet(self):self.assertIsNone(self.g(sheet=(14,400,772,1504)))
 def test_dock_overlap(self):self.assertIsNone(parse_gesture(self.a.replace('680 0','691 0')))
 def test_ambiguous_frame(self):self.assertIsNone(latest_gesture([self.a,'frame=settings 1',self.b,self.b,'frame=settings 2']))
 def test_missing_latest(self):self.assertIsNone(latest_gesture([self.a,'frame=settings 1',self.b,'frame=settings 2','frame=settings 3']))
 def test_geometry_change(self):self.assertIsNone(self.g(pair=[self.a,self.b.replace('13 660','14 660')]))
 def test_progress(self):self.assertTrue(scroll_progress(['sheet_scroll=100 1','frame=settings 1','sheet_scroll=108 2','frame=settings 2'],0))
 def test_no_progress(self):self.assertFalse(scroll_progress(['sheet_scroll=0 1','frame=settings 1','sheet_scroll=0 2','frame=settings 2'],0))
 def test_backwards(self):self.assertFalse(scroll_progress(['sheet_scroll=100 1','frame=settings 1','sheet_scroll=80 2','frame=settings 2'],0))
 def test_wrong_panel(self):self.assertFalse(scroll_progress(['sheet_scroll=100 1','frame=settings 1','sheet_scroll=108 2','frame=room 2'],0))
class TestOrigin(unittest.TestCase):
 def test_exact(self):self.assertTrue(verified_swipe_origin(['gesture_origin=sheet 13 660'],['pointer=sheet_scroll'],(13,660)))
 def test_wrong_point(self):self.assertFalse(verified_swipe_origin(['gesture_origin=sheet 25 660'],['pointer=sheet_scroll'],(13,660)))
 def test_wrong_path(self):self.assertFalse(verified_swipe_origin(['gesture_origin=outside 13 660'],['pointer=sheet_scroll'],(13,660)))
 def test_duplicate(self):self.assertFalse(verified_swipe_origin(['gesture_origin=sheet 13 660']*2,['pointer=sheet_scroll'],(13,660)))
 def test_unexpected_alias(self):self.assertFalse(verified_swipe_origin(['gesture_origin=sheet 13 660'],['pointer=other'],(13,660)))
if __name__=='__main__':unittest.main()
