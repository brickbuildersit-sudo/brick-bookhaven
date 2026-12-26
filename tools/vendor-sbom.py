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
    # Versions of linked items must not be invented. These are identified by the exact
    # package's bundled licenses, but the package does not pin their individual versions.
    unresolved={
        'pdfjs-dist':['Foxit standard fonts','Liberation Sans','Adobe CMaps','ICC profile data','JBIG2','OpenJPEG','qcms','QuickJS'],
        'tesseract.js':['buffer','ieee754','regenerator-runtime','zlib.js','bundled npm dependency graph'],
        'tesseract.js-core':['Tesseract C++ core','Leptonica','Emscripten runtime'],
        '@tesseract.js-data/spa':['upstream 4.0.0_best_int model lineage'],
        '@tesseract.js-data/eng':['upstream 4.0.0_best_int model lineage'],
    }
    for parent,children in unresolved.items():
        child_refs=[]
        for child in children:
            ref='bookhaven:unresolved:'+parent+':'+child
            items.append({'type':'library','bom-ref':ref,'name':child,'properties':[{'name':'bookhaven:version-status','value':'UNKNOWN'}]});child_refs.append(ref)
        deps.append({'ref':refs[parent],'dependsOn':child_refs})
    # Adapted PageFlip is independently confirmed byte-identical with tracked module.
    items.append({'type':'library','bom-ref':'bookhaven:page-flip-adapted','name':'BookHaven PageFlip adaptation','version':'2.0.7+bookhaven','hashes':[{'alg':'SHA-256','content':lock['pageFlipPatch']['adaptedSha256']}],'licenses':[{'license':{'id':'MIT'}}]})
    deps.append({'ref':'bookhaven:page-flip-adapted','dependsOn':[refs['page-flip']]})
    rootref='bookhaven:public-runtime'
    deps.append({'ref':rootref,'dependsOn':list(refs.values())+['bookhaven:page-flip-adapted']})
    bom={'bomFormat':'CycloneDX','specVersion':'1.6','version':1,
         'metadata':{'component':{'type':'application','bom-ref':rootref,'name':'BookHaven public reconstructed runtime'},
           'properties':[{'name':'bookhaven:coverage','value':'PARTIAL: exact public restore; unresolved linked versions; private asset/font pack and actual APK not assessed'},
           {'name':'bookhaven:cve-assessment','value':'NOT_RUN: component inventory is not a CVE scan'}]},
         'components':items,'dependencies':deps}
    args.output.write_text(json.dumps(bom,indent=2)+'\n')
    print(f'PASS inventory: {len(items)} component rows; coverage PARTIAL; CVE NOT_RUN')
if __name__=='__main__':main()
