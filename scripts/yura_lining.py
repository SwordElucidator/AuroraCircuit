"""Rebuild the front of Yura's blouse hidden by her sleeve in the source scan."""
import io
import numpy as np
from PIL import Image


def sew_lining(doc, binary, chart):
    # Front profile measured on the intact half in the rest pose. The edges
    # turn into the side seams and under the skirt instead of floating above it.
    rows=np.array([
        # chart y, centre x, half-width in the chart, depth in metres, side falloff
        (229,418,95,.080,.055),
        (247,418,122,.112,.065),(268,416,131,.145,.066),
        (303,413,136,.172,.072),(350,410,135,.183,.089),
        (399,405,125,.185,.083),(423,404,122,.188,.076),
        (460,401,121,.190,.074),(491,400,123,.194,.070),(515,400,126,.182,.061)
    ])
    ys=np.linspace(rows[0,0],rows[-1,0],39)
    coords=[];uv=[];joints=[];weights=[];indices=[]
    cols=31
    for j,y in enumerate(ys):
        center,width,z,curve=[np.interp(y,rows[:,0],rows[:,k]) for k in range(1,5)]
        for i,t in enumerate(np.linspace(-1,1,cols)):
            x=center+t*width
            coords.append([(x-384)/1050,1.67-y/1050,z-curve*t*t])
            uv.append([x/768,y/768])
            # Follow the same two spine sections that support the existing bodice.
            lower=np.clip((y-330)/145,0,1)
            joints.append([2,1,0,0])
            a=round(255*(1-lower));weights.append([a,255-a,0,0])
            if i and j:
                k=j*cols+i
                indices.extend((k-cols-1,k-1,k-cols,k-1,k,k-cols))
    points=np.array(coords).reshape(len(ys),cols,3)
    normals=np.cross(np.gradient(points,axis=0),np.gradient(points,axis=1))
    normals/=np.maximum(1e-8,np.linalg.norm(normals,axis=2,keepdims=True))

    # Reuse the original corset lacing and the unobstructed half of the bow.
    # The interior behind the hand is unpainted in the master. Continue its
    # gathered cloth, collar piping and ribbon onto that exposed surface.
    yy,xx=np.indices((768,768))
    center=np.interp(yy,rows[:,0],rows[:,1])
    side=xx-center
    fold=3*np.cos(side*.14+(yy-300)*.014)+2*np.sin(side*.25-(yy-300)*.015)
    cloth=np.clip(np.array([244,235,246])+fold[...,None],0,255)
    collar=255*np.ones_like(cloth)
    skin=np.array([252,230,231])-3*np.cos(side*.035)[...,None]
    seam=261+6*np.cos(side*.019)
    dyed=np.where((yy<seam)[...,None],skin,cloth)
    ruffle=(yy>=seam-3)&(yy<seam+11+2*np.cos(side*.38))
    dyed=np.where(ruffle[...,None],.91*cloth+.09*collar,dyed)
    line=np.exp(-((yy-seam)/1.5)**2)
    dyed=dyed*(1-.11*line[...,None])
    reflected=np.rint(center+abs(side)).astype(int).clip(0,767)
    source=chart[yy,reflected].astype('f4')
    # The silk knot, tails and waist are taken from the existing costume paint.
    ribbon=(abs(side)<51)&(yy>260)&(yy<409)
    ink=np.clip((175-source.max(2))/75,0,1)*ribbon
    dyed=dyed*(1-ink[...,None])+source*ink[...,None]
    waist=(yy>420+3*np.cos(side*.029))
    band=chart[yy,np.clip(np.rint(403+np.minimum(abs(side),72)).astype(int),0,767)]
    dyed=np.where(waist[...,None],band,dyed)
    img=Image.fromarray(np.clip(dyed,0,255).astype('u1'))
    encoded=io.BytesIO();img.crop((224,164,562,527)).save(encoded,'PNG')
    uv=(np.array(uv)*768-[224,164])/[338,363]

    def view(data):
        nonlocal binary
        off=len(binary)
        binary+=data+bytes((-len(data))%4)
        doc['bufferViews'].append({'buffer':0,'byteOffset':off,'byteLength':len(data)})
        return len(doc['bufferViews'])-1

    def accessor(values,dtype,component,shape,normalized=False,bounds=False):
        arr=np.asarray(values,dtype=dtype)
        entry={'bufferView':view(arr.tobytes()),'componentType':component,'count':len(arr),'type':shape}
        if normalized: entry['normalized']=True
        if bounds: entry.update(min=arr.min(0).tolist(),max=arr.max(0).tolist())
        doc['accessors'].append(entry)
        return len(doc['accessors'])-1

    doc['images'].append({'mimeType':'image/png','bufferView':view(encoded.getvalue())})
    doc['textures'].append({'source':len(doc['images'])-1,'sampler':doc['textures'][0].get('sampler',0)})
    doc['materials'].append({'name':'Lavender bodice lining','pbrMetallicRoughness':{
        'baseColorTexture':{'index':len(doc['textures'])-1},'metallicFactor':0,'roughnessFactor':.92}})
    attrs={'POSITION':accessor(coords,'<f4',5126,'VEC3',bounds=True),
           'NORMAL':accessor(normals.reshape(-1,3),'<f4',5126,'VEC3'),
           'TEXCOORD_0':accessor(uv,'<f4',5126,'VEC2'),
           'JOINTS_0':accessor(joints,'u1',5121,'VEC4'),
           'WEIGHTS_0':accessor(weights,'u1',5121,'VEC4',normalized=True)}
    doc['meshes'][0]['primitives'].append({'attributes':attrs,'indices':accessor(indices,'<u2',5123,'SCALAR'),
                                          'material':len(doc['materials'])-1})
    return binary
