"""Bake Suzune's face and fringe in their common bind frame; alpha stores visible depth."""
import argparse
import io
from pathlib import Path

import cv2
import numpy as np
from PIL import Image
from portrait_plate import WIDTH, HEIGHT, LEFT, TOP, DENSITY, read_glb, project, embed, smooth


def crown_and_temples(rgb, depth):
    """Follow the part and the two temple fans on the wider, frontal bind chart."""
    # Coordinates below are the half-size proof of this chart. Exclude the
    # forward loop of the cowlick when repairing the underlying crown surface.
    y, x = (np.indices(depth.shape, dtype='f4') + .5) / 2
    cap = smooth(-1.48, -1.3, depth) * (1-smooth(186, 227, rgb[...,0]))
    cap *= 1 - smooth(340, 402, y) * smooth(176, 228, x) * (1-smooth(520, 567, x))
    flat = cv2.bilateralFilter(rgb.astype('f4'), 13, 22, 6)
    # Reconstruct the scuffed root from the pigment immediately on either
    # side of the whorl. Retain the crown's large-scale illumination and curl.
    spine = 390 + 5*np.sin((y-151)/23) - .105*(y-151)
    # Blend two-dimensional neighbourhood colour into the damaged patch.
    # The soft shoulder of the mask keeps the undamaged lock modelling.
    radius = np.hypot((x-spine)/40,(y-185)/51)
    repair = (1-smooth(.62,1.16,radius))*smooth(135,151,y)
    weight = smooth(.68,1.16,radius)*cap
    def diffuse(plane):
        return cv2.GaussianBlur(plane,(0,0),32)
    total = diffuse(weight)
    root = diffuse(flat*weight[...,None])/np.maximum(total,.0001)[...,None]
    dz = cv2.dilate(depth,np.ones((5,5),'u1')) - cv2.erode(depth,np.ones((5,5),'u1'))
    repair *= 1-smooth(.12,.42,dz)
    out = rgb + (root-rgb)*(repair*cap*.95)[...,None]

    # Each path describes the centre of a lock's shaded roll. The companion
    # highlight is offset to the lit side and softer than the tapered crease.
    locks = [
        ((383,119),(371,101),(354,85),(332,81),1.45),
        ((385,120),(391,102),(406,84),(430,79),1.30),
        ((391,135),(361,116),(327,112),(293,124),1.00),
        ((399,139),(426,112),(462,110),(508,121),1.25),
        ((389,142),(395,152),(388,169),(383,176),.92),
        ((389,150),(368,138),(336,150),(295,178),1.35),
        ((394,150),(413,129),(443,128),(478,137),1.24),
        ((389,157),(365,155),(339,182),(316,215),1.42),
        ((393,156),(416,138),(453,149),(479,170),1.28),
        ((389,164),(369,170),(352,203),(337,232),1.04),
        ((391,164),(414,153),(448,178),(467,203),1.10),
        ((387,170),(371,183),(363,206),(351,236),.79),
        ((389,173),(412,171),(434,197),(450,222),.94),
        ((385,177),(377,187),(367,213),(364,239),.70),
        ((389,180),(406,183),(418,201),(430,225),.64),
        ((384,182),(380,199),(374,216),(368,225),.62),
        ((389,184),(394,192),(404,205),(414,231),.66),
        ((346,134),(292,133),(220,181),(179,238),1.00),
        ((279,160),(230,175),(166,237),(134,291),1.35),
        ((229,181),(181,208),(138,257),(116,305),.95),
        ((188,216),(156,246),(143,296),(125,337),1.25),
        ((158,254),(130,292),(129,339),(120,367),1.00),
        ((157,315),(146,351),(158,398),(181,432),1.15),
        ((182,353),(165,388),(183,437),(216,457),.76),
        ((461,137),(509,130),(561,164),(595,202),1.45),
        ((488,145),(544,154),(595,202),(623,246),1.10),
        ((507,159),(550,177),(577,209),(588,252),.91),
        ((549,180),(592,202),(629,253),(639,279),1.14),
        ((603,327),(615,343),(634,348),(653,334),1.00),
        ((565,330),(580,349),(600,353),(620,348),.80),
    ]
    # The small cat clip and the hanging earring retain their enamel/metal.
    cap *= 1 - (1-smooth(.88,1.15,np.hypot((x-600)/42,(y-299)/32)))
    dark = np.zeros(depth.shape,'f4')
    glint = np.zeros_like(dark)
    ribbon = np.zeros_like(dark)
    t = np.linspace(0,1,129)[:,None]
    for a,b,c,d,width in locks:
        a,b,c,d = np.asarray([a,b,c,d],dtype='f4')
        path = (1-t)**3*a + 3*(1-t)**2*t*b + 3*(1-t)*t*t*c + t**3*d
        tangent = np.gradient(path,axis=0)
        normal = np.column_stack((-tangent[:,1],tangent[:,0]))/np.maximum(.001,np.linalg.norm(tangent,axis=1)[:,None])
        if normal[len(normal)//2,1] < 0:
            normal *= -1
        taper = np.sin(t*np.pi)**.75
        for plane, offset, span in ((dark,0,.72),(glint,-1.7,1.),(ribbon,-3.7,2.35)):
            curve = path+normal*offset*width
            stroke = normal*taper*span*width
            poly = np.vstack((curve+stroke,(curve-stroke)[::-1]))
            cv2.fillPoly(plane,[np.rint((poly*2-.5)*16).astype('i4')],1.,shift=4)
    relief = (cv2.GaussianBlur(ribbon,(0,0),3.6)*6
              + cv2.GaussianBlur(glint,(0,0),1.25)*12
              - cv2.GaussianBlur(dark,(0,0),.96)*22)
    return out + (relief*cap)[...,None]*[1,.83,.70]


def pigment(rgb, depth):
    """Paint in landmark coordinates so curved lashes and strands cross UV islands."""
    yy, xx = (np.indices(depth.shape, dtype='f4') + .5) / DENSITY - .5
    yy += TOP
    xx += LEFT
    base = rgb.astype('f4')
    clean = cv2.bilateralFilter(cv2.medianBlur(rgb, 3), 9, 18, 4).astype('f4')
    hair = smooth(.30, .68, depth) * (1 - smooth(194, 232, base[..., 0]))
    out = base + (clean - base) * (.25 + .63 * hair)[..., None]

    # Taper both ends. The broad companion glint lies across the recessed fibre.
    curves = [
        ((331,4),(277,52),(226,157),(129,227)),
        ((380,12),(321,84),(292,194),(172,277)),
        ((406,27),(373,119),(312,246),(222,306)),
        ((426,29),(416,138),(366,269),(282,318)),
        ((448,53),(431,178),(396,314),(306,369)),
        ((469,95),(459,219),(434,332),(355,380)),
        ((522,47),(578,83),(609,166),(613,244)),
        ((541,62),(613,140),(632,241),(631,307)),
        ((498,153),(526,221),(566,284),(602,318)),
        ((161,53),(112,92),(72,167),(62,217)),
        ((170,269),(111,308),(85,376),(122,427)),
        ((125,317),(107,371),(138,436),(197,460)),
    ]
    line = np.zeros(depth.shape, 'f4')
    light = np.zeros_like(line)
    t = np.linspace(0, 1, 150)[:, None]
    for a,b,c,d in curves:
        a,b,c,d = np.array([a,b,c,d], dtype='f4')
        points = (1-t)**3*a + 3*(1-t)**2*t*b + 3*(1-t)*t*t*c + t**3*d
        tangent = np.gradient(points, axis=0)
        normal = np.column_stack((-tangent[:,1], tangent[:,0])) / np.maximum(.001, np.linalg.norm(tangent,axis=1)[:,None])
        width = np.sin(t*np.pi)**.75
        for target, shift, thickness in ((line,0,.8),(light,1.9,1.15)):
            center = points + normal*shift
            outline = np.vstack((center + normal*width*thickness,(center - normal*width*thickness)[::-1]))
            cv2.fillPoly(target,[np.rint((outline-[LEFT,TOP]+.5)*DENSITY*16-8).astype('i4')],1.,shift=4)
    fibre = (cv2.GaussianBlur(light,(0,0),.75)*11 - cv2.GaussianBlur(line,(0,0),.60)*15)*hair
    out += fibre[...,None] * np.array([1,.89,.78])
    # The two irises are asymmetrical and the left iris is partly behind a lock.
    for cx, cy, rx, ry, glints in (
        (240,383,46,30,[(222,375,6.2,4.9),(244,371,7.4,4.0),(251,400,3.1,2.7)]),
        (529,383,46,31,[(519,375,6.2,5.1),(530,371,6.0,3.6),(547,400,3.2,2.6)]),
    ):
        u,v = (xx-cx)/rx,(yy-cy)/ry
        radius = np.hypot(u,v)
        angle = np.arctan2(v,u)
        weight = (1-smooth(.90,1.01,radius)) * (1-smooth(.19,.34,depth)) * smooth(-.98,-.77,v)
        fall = smooth(-.65,.93,v)
        filament = (np.cos(23*angle + 1.1*np.sin(4*angle))*.5+.5)**4
        amber = np.array([63,37,33]) + fall[...,None]*[138,106,58]
        amber += (filament*smooth(.32,.65,radius)*(1-smooth(.86,1.,radius))*(.45+.55*fall))[...,None]*[24,20,12]
        limbus = smooth(.78,.99,radius)
        amber *= (1-.36*limbus[...,None])
        pupil = 1-smooth(.82,1.03,np.hypot(u/.34,(v+.13)/.46))
        amber += (np.array([42,25,27])-amber)*pupil[...,None]
        caustic = np.exp(-((radius-.72)/.074)**2)*smooth(.13,.72,v)
        amber += caustic[...,None]*[27,26,16]
        for i,(x,y,w,h) in enumerate(glints):
            glint = 1-smooth(.70,1.08,np.hypot((xx-x)/w,(yy-y)/h))
            color = [254,248,235] if i<2 else [230,247,240]
            amber += (color-amber)*glint[...,None]
        out += (amber-out)*(.93*weight[...,None])
    out = crown_and_temples(out, depth)
    return np.clip(out,0,255).astype('u1')


def hair_and_face_only(height, width):
    # The expanded projection also sees the cat clip, earring and shirt collar.
    # Keep their original material, including the atlas border, in both tiers.
    y,x=(np.indices((height,width),dtype='f4')+.5)/2
    clip=np.hypot((x-600)/47,(y-299)/37)<1
    earring=(y>390) & (np.abs(x-(576-.073*(y-390)))<14)
    collar=(y>536) & (np.abs(x-384)>50) | (y>548)
    return ~(clip | earring | collar)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('model', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('--embed', type=Path, metavar='PLATE', help='Attach a baked plate to this tier of the model')
    args = parser.parse_args()
    if args.embed:
        embed(args.model, args.embed, args.output)
        return
    doc, data = read_glb(args.model)
    view = doc['bufferViews'][doc['images'][0]['bufferView']]
    start = view.get('byteOffset', 0)
    source = np.array(Image.open(io.BytesIO(data[start:start+view['byteLength']])).convert('RGB'))
    rgb, depth = project(doc, data, source)
    rgb = pigment(rgb, depth)
    valid = (depth > -1.5) & (depth < 2.5)
    alpha = np.where(valid, 1 + 254 * np.clip((depth + 1.5) / 4, 0, 1), 0)
    # Neutral padding compresses well. The shader fades out before the edge.
    yy, xx = np.indices(depth.shape)
    valid &= hair_and_face_only(HEIGHT,WIDTH)
    valid &= (xx > 8) & (xx < WIDTH-8) & (yy > 8) & (yy < HEIGHT-8)
    rgb[~valid] = 0
    alpha[~valid] = 0
    Image.fromarray(np.dstack((rgb, np.rint(alpha).astype('u1')))).save(args.output)


if __name__ == '__main__':
    main()
