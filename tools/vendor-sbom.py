#!/usr/bin/env python3
"""CycloneDX public-runtime inventory; preserves unresolved coverage explicitly."""
import argparse,json,pathlib,urllib.parse,importlib.util
ROOT=pathlib.Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('vendor_restore',ROOT/'tools/restore-public-vendor.py')
v=importlib.util.module_from_spec(spec);spec.loader.exec_module(v)
def main():
    p=argparse.ArgumentParser();p.add_argument('--vendor',type=pathlib.Path,required=True);p.add_argument('--output',type=pathlib.Path,required=True);args=p.parse_args()
    lock=json.loads(v.LOCK.read_text());v.verify_tree(args.vendor,lock)
    items=[];deps=[];refs={}
    for c in lock['components']:
        name=c['name'];version=c['version'];ref='pkg:npm/'+urllib.parse.quote(name,safe='/')+'@'+version
        refs[name]=ref
        component={'type':'library','bom-ref':ref,'name':name,'version':version,'purl':ref,
                   'licenses':[{'license':{'name':c['license']}}],
                   'hashes':[{'alg':'SHA-512','content':__import__('base64').b64decode(c['integrity'].removeprefix('sha512-')).hex()}],
                   'properties':[{'name':'bookhaven:hash-scope','value':'npm package tarball, not installed file'}]}
        items.append(component)
    # Retain nested supply-chain evidence and references from the exact verified archive.
    nested=json.loads((args.vendor/'libarchive-r49/sbom.cdx.json').read_text())
    nested_root=nested['metadata']['component'];items.append(nested_root);items.extend(nested['components']);deps.extend(nested['dependencies'])
    deps.append({'ref':refs['@wasm-zoo/libarchive'],'dependsOn':[nested_root['bom-ref']]})
    # Public source relationships are explicit; no binary equivalence inferred
    # from a source gitlink. Unknown versions remain unknown and omit PURL.
    provenance=json.loads((ROOT/'docs/PUBLIC-LINKED-PROVENANCE.json').read_text())
    children={}
    for row in provenance['linked']:
        parent=row['parent'];name=row['name'];version=row['version']
        ref='bookhaven:linked:'+parent+':'+name
        component={'type':'library','bom-ref':ref,'name':name,
                   'licenses':[{'license':{'name':row['license']}}],
                   'externalReferences':[{'type':('distribution' if row.get('npm') else 'vcs') if row['source'].startswith('https://') else 'documentation','url':row['source']}],
                   'properties':[{'name':'bookhaven:provenance-status','value':row['status']}]}
        # Relative license paths belong in an evidence property, not a URI.
        if not row['source'].startswith('https://'):
            component.pop('externalReferences')
            component['properties'].append({'name':'bookhaven:license-file','value':row['source']})
        if version:component['version']=version
        if row.get('revision'):component['properties'].append({'name':'bookhaven:source-revision','value':row['revision']})
        if row.get('note'):component['properties'].append({'name':'bookhaven:scope-note','value':row['note']})
        if row.get('npm'):
            component['purl']='pkg:npm/'+urllib.parse.quote(name,safe='/')+'@'+version
            algo,encoded=row['integrity'].split('-',1)
            if algo=='sha512':
                component['hashes']=[{'alg':'SHA-512','content':__import__('base64').b64decode(encoded).hex()}]
        items.append(component)
        children.setdefault(parent,[]).append(ref)
    for parent,child_refs in children.items():deps.append({'ref':refs[parent],'dependsOn':child_refs})
    # Source-declared licenses for nested native dependencies: text is retained
    # in the exact @wasm-zoo package. Do not collapse the two zlib versions.
    for c in items:
        if c.get('bom-ref')=='external:libarchive:browser-full:0:zlib':
            c['licenses']=[{'license':{'id':'Zlib'}}]
        if c.get('bom-ref')=='external:libarchive:browser-full:1:bzip2':
            c['licenses']=[{'license':{'name':'bzip2 license (bundled notice)'}}]
    # Adapted PageFlip is independently confirmed byte-identical with tracked module.
    items.append({'type':'library','bom-ref':'bookhaven:page-flip-adapted','name':'BookHaven PageFlip adaptation','version':'2.0.7+bookhaven','hashes':[{'alg':'SHA-256','content':lock['pageFlipPatch']['adaptedSha256']}],'licenses':[{'license':{'id':'MIT'}}]})
    deps.append({'ref':'bookhaven:page-flip-adapted','dependsOn':[refs['page-flip']]})
    rootref='bookhaven:public-runtime'
    deps.append({'ref':rootref,'dependsOn':list(refs.values())+['bookhaven:page-flip-adapted']})
    bom={'bomFormat':'CycloneDX','specVersion':'1.6','version':1,
         'metadata':{'component':{'type':'application','bom-ref':rootref,'name':'BookHaven public reconstructed runtime'},
           'properties':[{'name':'bookhaven:coverage','value':'PARTIAL: public runtime bytes and linked source provenance; unknown binary linkage/versions and private APK not assessed'},
           {'name':'bookhaven:cve-assessment','value':'NOT_RUN: component inventory is not a CVE scan'}]},
         'components':items,'dependencies':deps}
    args.output.write_text(json.dumps(bom,indent=2)+'\n')
    print(f'PASS inventory: {len(items)} component rows; coverage PARTIAL; CVE NOT_RUN')
if __name__=='__main__':main()
