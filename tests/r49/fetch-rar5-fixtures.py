"""Fetch only published upstream synthetic test archives, never user content."""
import binascii,hashlib,pathlib,sys,urllib.request
out=pathlib.Path(sys.argv[1]);out.mkdir(parents=True,exist_ok=True)
root='https://raw.githubusercontent.com/libarchive/libarchive/68acf70c1fb6e490e45bbd0c29590945c29a069d/libarchive/test/'
expected={'compressed': '68f9d7e2662cd5bc5607ba9c6bf1edbf121cf3b08011a7d8643091791750a7c8', 'multiple_files_solid': '0aa2c652c06304dedd93019663c1d52d5e85055d5fdb8045bfcc4345b90b4a0f', 'symlink': 'a7336968564786ea5ff106fff2f6ef8dfd8ad5ecca86fbd1db3d63ba42bcd29a', 'encrypted_filenames': 'b2b98004c9cbf4f2a4000380ad47a16dea99f2d50835b1602c40d724eb82c300', 'unicode': '062c77fb1d47efbd5a468609a9c283ecb0b4cae43b0f6778935c41a975cedee9'}
for kind,sha in expected.items():
 name=f'test_read_format_rar5_{kind}.rar'
 raw=urllib.request.urlopen(root+name+'.uu',timeout=20).read()
 data=b''.join(binascii.a2b_uu(l) for l in raw.splitlines()[1:] if l not in (b'end',b'`',b' '))
 assert hashlib.sha256(data).hexdigest()==sha
 (out/name).write_bytes(data)
