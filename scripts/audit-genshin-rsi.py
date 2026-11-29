"""Check shot registration, coverage streams, wardrobe classifications and release contents."""
import base64
import gzip
import hashlib
import io
import json
import re
from pathlib import Path
import struct
import tarfile
import zlib
import numpy as np
from PIL import Image
from refine_skin import attribute

root = Path(__file__).resolve().parents[1]
gallery = root/'media/rsi-genshin'


def model(path):
    return model_bytes(path.read_bytes())


def model_bytes(b):
    size,=struct.unpack_from('<I',b,12)
    return json.loads(b[20:20+size]),b[28+size:]


def image_data(doc, binary, index):
    view=doc['bufferViews'][doc['images'][index]['bufferView']]
    start=view.get('byteOffset',0)
    return binary[start:start+view['byteLength']]


def sha(data):
    return hashlib.sha256(data).hexdigest()


def registered(folder, baseline):
    rows=json.loads((folder/'frames.json').read_text())
    wanted={r['name']:r for r in baseline if not r['legacy']}
    results=[]
    for r in rows:
        if r['legacy']: continue
        ref=wanted[r['name']]
        for field in ('stage','tick','action','size','id','lights'):
            assert r[field]==ref[field],(r['name'],field)
        delta=max(float(np.abs(np.array(r[k])-ref[k]).max()) for k in ('pose','camera','actor','sun'))
        assert delta<1e-6,(r['name'],delta)
        assert r['glError']==r['failed']==0
        results.append({'shot':r['name'],'maxRegistrationDelta':delta,'drawDifference':r['draws']-ref['draws']})
    assert {r['shot'] for r in results}==set(wanted)
    return results


def source_assets():
    with tarfile.open(root/'.rsi-backups/pre-genshin-human-atlases.tar.gz') as masters:
        models={Path(entry.name).stem:masters.extractfile(entry).read() for entry in masters if entry.isfile() and not Path(entry.name).name.startswith('._')}
    with tarfile.open(gallery/'before/material-source.tar.gz') as capture:
        wardrobe={Path(e.name).stem:gzip.decompress(capture.extractfile(e).read()) for e in capture if e.name.endswith('.weave') and not Path(e.name).name.startswith('._')}
    return models,wardrobe


def verify():
    baseline=json.loads((gallery/'before/frames.json').read_text())
    registration={p:registered(gallery/p,baseline) for p in ['round-1','round-2','round-3','round-4','round-5','final']}
    registration['submitted']=registered(gallery/'final/submitted',json.loads((gallery/'before/submitted/frames.json').read_text()))
    html=(root/'Aurora Circuit.html').read_bytes()
    legacy=b'<script id="payload" type="application/json">'
    if legacy in html:
        pack=json.loads(html.split(legacy,1)[1].split(b'</script>',1)[0])
    else:
        pack={m[1].decode():m[2] for m in re.finditer(rb'<script type="application/octet-stream" data-packed="([^"]+)">([^<]+)</script>',html)}
    models,old_wardrobe=source_assets()
    assets=[]
    for path in sorted((root/'assets/fighters').glob('*.lod')):
        stem=path.stem
        d,b=model(path.with_suffix('.glb'))
        release,rb=model(root/'dist/assets/fighters'/f'{stem}.glb')
        orig,ob=model_bytes(models[stem])
        assert orig['skins']==d['skins'] and orig['nodes']==d['nodes']
        previous=old_wardrobe[stem]
        assert previous.startswith(b'WRB2')
        old_at=8
        fields=[]
        for suffix in ('.weave','.lod','.glb',*(['.near'] if stem=='yura' else [])):
            key='assets/fighters/'+stem+suffix
            deployed=(root/'dist'/key).read_bytes()
            assert gzip.decompress(base64.b64decode(pack[key]))==deployed,key
            if suffix!='.glb': assert (root/key).read_bytes()==deployed,key
            fields.append([key,sha(deployed)])
        for i in range(len(d['images'])):
            assert image_data(d,b,i)==image_data(release,rb,i)
        wardrobe=gzip.decompress(path.with_suffix('.weave').read_bytes())
        was_metal=0
        assert wardrobe[:4]==b'WRB2'
        at=8
        neutral=metal=authored=vertices=0
        for m,mesh in enumerate(d['meshes']):
            for j,p in enumerate(mesh['primitives']):
                pm,pj,n=struct.unpack_from('<HHI',wardrobe,at)
                a=p['attributes']
                assert (pm,pj,n)==(m,j,d['accessors'][a['POSITION']]['count'])
                weights=np.frombuffer(wardrobe,dtype='u1',count=4*n,offset=at+8).reshape(n,4)
                at+=8+4*n
                mask=p.get('extras',{}).get('complexionV1')
                if mask:
                    decoded=np.frombuffer(zlib.decompress(base64.b64decode(mask)),dtype='u1')
                    assert len(decoded)==n
                    authored+=np.count_nonzero(decoded>1)
                rp=release['meshes'][m]['primitives'][j]
                assert rp.get('extras',{}).get('complexionV1')==mask
                if j<len(orig['meshes'][m]['primitives']):
                    op=orig['meshes'][m]['primitives'][j]
                    for key,index in op['attributes'].items():
                        assert np.array_equal(attribute(d,b,a[key]),attribute(orig,ob,index)),(stem,key,'geometry')
                    assert np.array_equal(attribute(d,b,p['indices']),attribute(orig,ob,op['indices'])),(stem,'indices')
                    assert struct.unpack_from('<HHI',previous,old_at)==(m,j,n)
                    old_weights=np.frombuffer(previous,dtype='u1',count=n*4,offset=old_at+8).reshape(n,4)
                    old_at+=8+n*4
                else:
                    assert stem=='yura' and j==1
                    old_weights=None
                for key in a:
                    assert np.array_equal(attribute(d,b,a[key]),attribute(release,rb,rp['attributes'][key])),(stem,key)
                tex=d['materials'][p['material']]['pbrMetallicRoughness']['baseColorTexture']['index']
                arr=np.asarray(Image.open(io.BytesIO(image_data(d,b,d['textures'][tex]['source']))).convert('RGB'))
                uv=attribute(d,b,a['TEXCOORD_0']).astype('f8')%1
                xy=(uv*np.array(arr.shape[1::-1])).astype(int)
                rgb=arr[xy[:,1],xy[:,0]].astype(int)
                bright=(rgb.min(1)>160)&(np.ptp(rgb,axis=1)<18)
                if old_weights is not None:
                    oa=np.asarray(Image.open(io.BytesIO(image_data(orig,ob,d['textures'][tex]['source']))).convert('RGB'))
                    org_rgb=oa[xy[:,1],xy[:,0]].astype(int)
                    pale=(org_rgb.min(1)>160)&(np.ptp(org_rgb,axis=1)<18)
                    was_metal+=int(np.count_nonzero(pale&(old_weights[:,0]>0)))
                neutral+=int(bright.sum());metal+=int(np.count_nonzero(bright&(weights[:,0]>0)))
                vertices+=n
        assert old_at==struct.unpack_from('<I',previous,4)[0]
        assert authored>0 and at==struct.unpack_from('<I',wardrobe,4)[0]
        if stem!='dual_k': assert metal==0,stem
        assets.append(dict(id=stem,vertices=vertices,paintedSkinVertices=int(authored),
                           neutralBrightVertices=neutral,neutralBrightWithMetal=metal,previousNeutralBrightWithMetal=was_metal,release=fields))
    iron='assets/fighters/iron_angel.glb'
    assert gzip.decompress(base64.b64decode(pack[iron]))==(root/'dist'/iron).read_bytes()
    out={'shots':registration,'assets':assets,'ironAngel':sha((root/'dist'/iron).read_bytes()),
         'offline':sha((root/'Aurora Circuit.html').read_bytes()),'bundle':sha((root/'dist/web/main.js').read_bytes())}
    (gallery/'verification/assets-and-registration.json').write_text(json.dumps(out,indent=2)+'\n')


if __name__=='__main__': verify()
