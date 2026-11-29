"""Import resources from ../anime-fighters. Use --fighters-only [fighter] to rebuild playable skins."""
import io
import importlib
import json
import re
import shutil
import struct
import sys
import subprocess
import tempfile
import os
from pathlib import Path
from urllib.parse import unquote
from PIL import Image
from refine_skin import refine_skin, trim_lily_head_markers
from refit_yukino import refit_yukino
from separate_shoes import separate_shoes

src = Path(sys.argv[1]).resolve()
project = Path(__file__).resolve().parents[1]
out = Path(os.environ.get('FIGHTER_IMPORT_ROOT', project / 'assets'))
out.mkdir(exist_ok=True)
def value(s):
    s=s.split(' #')[0].strip()
    if s.startswith(('Color(', 'Vector2(', 'Vector3(', 'Transform3D(')):
        return list(map(float,s[s.index('(')+1:-1].split(',')))
    if s.startswith(('ExtResource','SubResource')): return re.search(r'"([^"]+)"',s)[1]
    if s.startswith('^'): return s[2:-1]
    return json.loads(s.replace('&"', '"'))
def props(text):
    result={}
    for k,v in re.findall(r'^(\w+) = (.+)$',text,re.M):
        if k not in ('script','weapon_frame_events'): result[k]=value(v)
        else:
            if k=='weapon_frame_events': result[k]=json.loads(v.replace('&"','"'))
    return result
def resource(path): return props(path.read_text().split('[resource]')[-1])
def scaled_image(data,limit,opaque):
    im=Image.open(io.BytesIO(data))
    im.thumbnail((limit,limit),Image.Resampling.LANCZOS)
    buf=io.BytesIO()
    if not opaque and 'A' in im.mode and im.getchannel('A').getextrema()[0]<248:
        im.save(buf,'PNG');return buf.getvalue(),'image/png'
    im.convert('RGB').save(buf,'JPEG',quality=91,subsampling=0,optimize=True);return buf.getvalue(),'image/jpeg'
def pack(path,output,limit=2048,force=False):
    if output.exists() and not force:return
    output.parent.mkdir(parents=True,exist_ok=True)
    if path.suffix=='.glb':
        raw=path.read_bytes();n=struct.unpack_from('<I',raw,12)[0];doc=json.loads(raw[20:20+n]);blob=bytearray(raw[28+n:]);buffers=[blob]
        if output.parent.name == 'fighters':
            print(output.stem, 'surface points refined:', refine_skin(doc,blob,output.stem),flush=True)
            if output.stem == 'mecha_s_human':
                trim_lily_head_markers(doc,blob)
            if output.stem == 'pyro_f':
                blob = refit_yukino(doc, blob)
            if output.stem in ('mecha_s_human','pyro_f'):
                blob, contacts = separate_shoes(doc,blob)
                buffers = [blob]
                print(output.stem, 'shared shoe edges separated:', contacts, flush=True)
    else:
        doc=json.loads(path.read_text());buffers=[(path.parent/unquote(b['uri'])).read_bytes() for b in doc['buffers']]
    opaque=all(m.get('alphaMode','OPAQUE')=='OPAQUE' for m in doc.get('materials',[]))
    binout=bytearray()
    def append(chunk):
        binout.extend(b'\0'*(-len(binout)%4));start=len(binout);binout.extend(chunk)
        return {'buffer':0,'byteOffset':start,'byteLength':len(chunk)}
    views=doc.get('bufferViews',[]);images={im['bufferView']:im for im in doc.get('images',[]) if 'bufferView' in im}
    for i,v in enumerate(views):
        a=v.get('byteOffset',0);data=buffers[v['buffer']][a:a+v['byteLength']]
        if i in images and output.parent.name != 'fighters':
            data,images[i]['mimeType']=scaled_image(data,limit,opaque)
        v.update(append(data))
    for im in doc.get('images',[]):
        if 'uri' in im:
            data=(path.parent/unquote(im.pop('uri'))).read_bytes()
            if output.parent.name == 'fighters':
                im['mimeType']=Image.MIME[Image.open(io.BytesIO(data)).format]
            else:
                data,im['mimeType']=scaled_image(data,limit,opaque)
            im['bufferView']=len(views);views.append(append(data))
    doc['buffers']=[{'byteLength':len(binout)}];doc['bufferViews']=views
    j=json.dumps(doc,separators=(',',':')).encode();j+=b' '*(-len(j)%4);binout+=b'\0'*(-len(binout)%4)
    with tempfile.TemporaryDirectory(dir=output.parent) as work:
        raw_output=Path(work)/'source.glb'
        packed=Path(work)/'packed.glb'
        raw_output.write_bytes(struct.pack('<4sIIII',b'glTF',2,28+len(j)+len(binout),len(j),0x4e4f534a)+j+struct.pack('<II',len(binout),0x004e4942)+binout)
        packer = project / 'node_modules/.bin/gltfpack'
        # Keep the silhouette and skinning around small joints at close combat distance.
        reduction = [] if output.parent.name == 'fighters' else ['-si','0.45']
        subprocess.run([str(packer), '-i', str(raw_output), '-o', str(packed), *reduction, '-sp', '-kn', '-noq', '-ac'], check=True)
        packed.replace(output)
def image_file(source,dest,size):
    im=Image.open(source);im.thumbnail((size,size));dest.parent.mkdir(parents=True,exist_ok=True);im.save(dest,quality=88)
roster={}
# The web roster has its own COST-tier durability balance.
fighter_hp = {
    'caster_a': 1680, 'dual_k': 1490, 'polearm_z': 1880,
    'mecha_s': 1930, 'knight_x': 1970, 'pyro_f': 1580,
}
fighters = list(fighter_hp)
native_sources={
    'polearm_z': 'Meshy_AI_Embersteel_Warden_20260503_texture_fbx.zip',
    'mecha_s_human': 'Meshy_AI_Crimson_Rose_20260504_texture_fbx.zip',
    'pyro_f': 'Meshy_AI_Winterblade_20260503_texture_fbx.zip',
}

def pack_fighter(model, force):
    source=src/'assets/models/characters'/(model+'.glb')
    output=out/'fighters'/(model+'.glb')
    if output.exists() and not force:
        return
    if model not in native_sources:
        pack(source,output,force=force)
        return
    # These donors use a different surface parameterization from the 4K masters.
    # Register the FBX and its own UVs together before applying the skin fixes.
    directory=Path(os.environ.get('MESHY_SOURCE_DIR',Path.home()/'Downloads'))
    archive=directory/native_sources[model]
    if not archive.is_file():
        raise FileNotFoundError(f'{archive}: set MESHY_SOURCE_DIR to the directory containing the source ZIPs')
    with tempfile.TemporaryDirectory() as work:
        registered=Path(work)/(model+'.glb')
        importlib.import_module('restore-fbx-surface').register(archive,source,registered)
        pack(registered,output,force=force)

if '--fighters-only' in sys.argv:
    selected = sys.argv[sys.argv.index('--fighters-only') + 1:]
    if any(cid not in fighters for cid in selected):
        sys.exit('Unknown fighter: ' + ', '.join(selected))
    fighters = selected or fighters
for cid in fighters:
    model=cid if cid!='mecha_s' else 'mecha_s_human'
    pack_fighter(model,force='--fighters-only' in sys.argv)
if '--fighters-only' in sys.argv:
    sys.exit(0)
for cid in fighters:
    folder=src/'scenes/characters'/cid
    char=resource(folder/(cid+'_def.tres'))
    char['hp_max'] = fighter_hp[cid]
    for k in list(char):
        if 'move_' in k and not 'speed' in k:del char[k]
    char['moves']={};char['mecha']={}
    for path in sorted((folder/'moves').rglob('*.tres')):
        target=char['mecha'] if path.parent.name=='mecha' else char['moves']
        target[path.stem]=resource(path)
    roster[cid]=char
    image_file(src/'assets/ui/keyart'/(cid+'.png'),out/'art'/(cid+'.webp'),1200)
    model=cid if cid!='mecha_s' else 'mecha_s_human'
    image_file(src/'assets/portraits'/(model+'.png'),out/'title'/(cid+'.webp'),1600)
    image_file(src/'assets/portraits'/(model+'.png'),out/'portraits'/(cid+'.webp'),400)
defaults={}
for k,v in re.findall(r'@export var (\w+): [\w\[\]]+ = (.+)',(src/'src/combat_core/move_definition.gd').read_text()):
    defaults[k]=value(v)
for name in ('flare_01','muzzle_05','slash_02','magic_03','scratch_01','light_02'):
    image_file(src/'assets/vfx/textures/kenney'/(name+'.png'),out/'vfx'/(name+'.webp'),256)
image_file(src/'assets/vfx/textures/nano_banana/yin_yang_slash.png',out/'vfx/yin_yang.webp',512)
(out/'credits').mkdir(exist_ok=True)
shutil.copyfile(src/'assets/vfx/textures/ATTRIBUTION.md',out/'credits/VFX.md')
(out/'game-data.json').write_text(json.dumps({'roster':roster,'defaults':defaults},ensure_ascii=False,indent=1))
print('Imported',len(roster),'fighters,',sum(len(f['moves'])+len(f['mecha']) for f in roster.values()),'move definitions.')
