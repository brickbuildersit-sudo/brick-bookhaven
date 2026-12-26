"""Reject unsafe, duplicated and unstaged APK member names before inspecting data."""
import pathlib
import stat
import unicodedata

def verify_zip_assets(archive, stage):
    names=set()
    aliases=set()
    entries={}
    for info in archive.infolist():
        name=info.filename
        raw=info.orig_filename
        parts=name.rstrip('/').split('/')
        if (not name or raw!=name or '\\' in name or name.startswith('/') or
                any(p in ('', '.', '..') or ':' in p for p in parts)):
            raise ValueError('Invalid ZIP member name')
        alias=unicodedata.normalize('NFC',name.rstrip('/')).casefold()
        if name in names or alias in aliases:
            raise ValueError('Duplicate/aliased ZIP member: '+name)
        if stat.S_ISLNK(info.external_attr>>16):
            raise ValueError('ZIP symlink: '+name)
        names.add(name);aliases.add(alias)
        if not info.is_dir():entries[name]=info
    # Files may not also be directory prefixes.
    for name in entries:
        path=pathlib.PurePosixPath(name)
        if any(str(parent) in entries for parent in path.parents):
            raise ValueError('ZIP file/directory collision: '+name)
    stage=pathlib.Path(stage)
    staged=set()
    for file in stage.rglob('*'):
        if file.is_symlink():raise ValueError('Staged symlink')
        if file.is_file():staged.add('assets/'+file.relative_to(stage).as_posix())
    actual={n for n in entries if n.startswith('assets/')}
    if actual!=staged:
        raise ValueError('APK asset inventory mismatch: missing=%d unexpected=%d' %(len(staged-actual),len(actual-staged)))
    return names
