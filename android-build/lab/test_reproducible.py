"""Small controls for the DEX class-definition evidence parser (synthetic, not an APK)."""
import struct
import unittest
from reproducible import dex_defined_classes


def fixture():
    data=bytearray(160)
    data[:8]=b'dex\n035\0'
    struct.pack_into('<I',data,32,len(data))
    struct.pack_into('<II',data,56,1,112)
    struct.pack_into('<II',data,64,1,116)
    struct.pack_into('<II',data,96,1,120)
    struct.pack_into('<I',data,112,152)
    struct.pack_into('<I',data,116,0)
    struct.pack_into('<I',data,120,0)
    data[152:160]=b'\x06LTest;\0'
    return data


class DefinedClassTests(unittest.TestCase):
    def test_defined_not_string_only(self):
        self.assertEqual(dex_defined_classes(fixture()),{b'LTest;'})
        data=fixture();struct.pack_into('<II',data,96,0,0)
        self.assertEqual(dex_defined_classes(data),set())

    def test_wrong_header_size(self):
        data=fixture();struct.pack_into('<I',data,32,999)
        with self.assertRaises(ValueError):dex_defined_classes(data)

    def test_out_of_bounds_table(self):
        data=fixture();struct.pack_into('<II',data,96,2,120)
        with self.assertRaises(ValueError):dex_defined_classes(data)

    def test_wrong_class_type(self):
        data=fixture();struct.pack_into('<I',data,120,1)
        with self.assertRaises(ValueError):dex_defined_classes(data)

    def test_wrong_string_index(self):
        data=fixture();struct.pack_into('<I',data,116,1)
        with self.assertRaises(ValueError):dex_defined_classes(data)

    def test_wrong_string_offset(self):
        data=fixture();struct.pack_into('<I',data,112,111)
        with self.assertRaises(ValueError):dex_defined_classes(data)

    def test_unterminated_descriptor(self):
        data=fixture();data[-1]=ord('X')
        with self.assertRaises(ValueError):dex_defined_classes(data)

    def test_invalid_length(self):
        data=fixture();data[152:157]=b'\x80'*5
        with self.assertRaises(ValueError):dex_defined_classes(data)

if __name__=='__main__': unittest.main()
