import importlib.util
import pathlib
import unittest
from unittest import mock
from types import SimpleNamespace
import xml.etree.ElementTree as ET

f=pathlib.Path(__file__).with_name("run-g13-avd.py")
spec=importlib.util.spec_from_file_location("g13",f)
g=importlib.util.module_from_spec(spec)
spec.loader.exec_module(g)

P=g.PKG
V=(786,1704)

def node(label="Ajustes", bound="[1,1][97,97]", package=P, **attrs):
    props={"text":"", "content-desc":label,"bounds":bound,"package":package,"enabled":"true","clickable":"true","focused":"false"}
    props.update(attrs)
    return ET.Element("node",props)

class Test(unittest.TestCase):
    def test_reject_cross_app_and_select_exact(self):
        root=ET.Element("hierarchy")
        root.extend([node(),node(package="com.android.settings"),node("Ajustes de lectura")])
        parsed=g.parse_nodes(ET.tostring(root),P)
        self.assertEqual(len(parsed),2)
        self.assertEqual(len(g.matches(parsed,"Ajustes",V,True)),1)
    def test_root_only_and_empty_label_fail(self):
        root=ET.Element("hierarchy")
        root.append(node(label="",clickable="false"))
        result=g.inspect_labels(g.parse_nodes(ET.tostring(root),P),["Ajustes"],V,320,True)
        self.assertEqual(result["Ajustes"]["matches"],0)
    def test_specific_reader_description_without_generic_prefix(self):
        self.assertTrue(g.matches([node("Abrir libro, El búho de la luna")],"Abrir libro",V,True))
        self.assertFalse(g.matches([node("Ajustes de lectura")],"Ajustes",V,True))
    def test_physical_refused_before_any_adb(self):
        lab=g.Lab(SimpleNamespace(adb="adb",adb_port=5037,serial="R512ABC",revision="a"*40,sha256="b"*64))
        with mock.patch.object(g.subprocess,"check_output") as call:
            with self.assertRaisesRegex(g.EvidenceError,"Physical-device serial refused"):
                lab.preflight()
            call.assert_not_called()
    def test_restoration_exact_and_absent_value(self):
        lab=g.Lab(SimpleNamespace(adb="adb",adb_port=5037,serial="emulator-5554",revision="a"*40,sha256="b"*64))
        lab.original={"accelerometer_rotation":"1","user_rotation":"null","font_scale":"1.15"}
        lab.changed=True
        state={"accelerometer_rotation":"0","user_rotation":"1","font_scale":"2.0"}
        def command(*args,**kwargs):
            action=args[2];key=args[4]
            if action=="delete":state[key]="null"
            if action=="put":state[key]=args[5]
            if action=="get":return state[key]
            return ""
        lab.command=command
        lab.restore()
        self.assertEqual(lab.report["restoration"],"PASS")
        self.assertEqual(state,lab.original)
    def test_duplicate_label_is_ambiguous(self):
        self.assertEqual(g.inspect_labels([node(),node()],["Ajustes"],V,320,True)["Ajustes"]["matches"],2)
    def test_clip_disabled_and_non_clickable_fail(self):
        for n in [node(bound="[0,0][100,2000]"),node(bound="[1,1][0,0]"),node(enabled="false"),node(clickable="false")]:
            self.assertFalse(g.matches([n],"Ajustes",V,True))
    def test_dp_distinct_from_px_and_geometry(self):
        x=g.inspect_labels([node()],["Ajustes"],V,320,True)["Ajustes"]
        self.assertEqual(x["dp"],[48.,48.])
        self.assertFalse(x["below48dp"])
        self.assertTrue(g.inspect_labels([node(bound="[1,1][85,89]")],["Ajustes"],V,320,True)["Ajustes"]["below48dp"])
    def test_stock_requires_actionable_visible_semantics(self):
        self.assertFalse(g.stock_positive([node(label=""),node(clickable="false")]))
        self.assertTrue(g.stock_positive([node(package="com.android.settings")]))
    def test_bounds_parser_and_negative(self):
        self.assertEqual(g.bounds(node()),(1,1,97,97))
        self.assertIsNone(g.bounds(node(bound="bogus")))
        self.assertFalse(g.inside(g.bounds(node(bound="[-1,0][10,10]")),V))
    def test_xml_cap_and_invalid_root(self):
        for raw in (b"<other/>",b"x"*(2*1024*1024+1)):
            with self.assertRaises(g.EvidenceError):g.parse_nodes(raw,P)
    def test_slider_specific_role_and_duplicate(self):
        caption = node("Tamaño de letra", **{"class":"android.widget.TextView"})
        slider = node("Tamaño de letra, 22", **{"class":"android.widget.SeekBar"})
        self.assertEqual(g.range_matches([caption, slider], "Tamaño de letra", V), [slider])
        self.assertEqual(len(g.range_matches([slider, slider], "Tamaño de letra", V)), 2)
        self.assertFalse(g.range_matches([caption, node("Tamaño de letra incorrecto", **{"class":"android.widget.SeekBar"})], "Tamaño de letra", V))
        self.assertEqual(len(g.slider_diagnostics([caption, slider], "Tamaño de letra")), 2)
    def test_book_must_be_fully_above_dock(self):
        nav=[node(name,bound="[0,1540][150,1640]") for name in g.ROOM[1:]]
        overlapping=node("Abrir libro",bound="[28,1452][758,1656]")
        reachable=node("Abrir libro",bound="[28,1300][758,1500]")
        self.assertIsNone(g.reachable_book([overlapping,*nav],V,320))
        self.assertEqual(g.reachable_book([reachable,*nav],V,320),reachable)
        self.assertIsNone(g.reachable_book([reachable,*nav[:-1]],V,320))
    def test_png_header_guards(self):
        import struct
        fake=b"\x89PNG\r\n\x1a\n"+b"\0\0\0\rIHDR"+struct.pack(">II",786,1704)
        self.assertEqual(g.png_size(fake),V)
        with self.assertRaises(g.EvidenceError):g.png_size(b"bad")

if __name__=="__main__":unittest.main()
