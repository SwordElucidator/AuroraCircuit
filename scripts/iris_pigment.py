"""Iris pigment in the frontal bind chart. Retain the drawn eyelid and specular shapes."""
import cv2
import numpy as np

# Centres and radii follow the visible iris on each scan, including asymmetric
# eyes. Occluded portions of Suzune and Yura are left under their painted fringe.
STUDIES = {
    'sylvie': ([(243,379,33,15),(512,381,27,14)],[19,74,92],[114,222,226],.62),
    'noel': ([(245,388,46,38),(526,389,48,40)],[43,40,86],[140,158,221],.48),
    'pyro_f': ([(248,381,41,26),(529,382,38,26)],[39,69,111],[121,193,220],.88),
    'mecha_s_human': ([(245,385,36,30),(522,384,36,30)],[85,43,31],[244,173,81],.36),
    'eleanor': ([(252,384,40,32),(537,381,38,30)],[82,49,52],[230,160,102],.77),
    'suzune': ([(531,382,35,32)],[65,42,44],[205,148,101],.53),
    'yura': ([(522,392,32,38)],[65,43,86],[202,151,220],.50),
    'melody': ([(239,384,35,30),(521,386,34,33)],[28,81,109],[95,220,228],.44),
    'rin': ([(243,382,39,25),(536,379,38,26)],[28,42,80],[103,164,232],.42)
}


def polish_irises(image, skin, name):
    if name not in STUDIES:
        return image
    shapes,dark,bright,strength=STUDIES[name]
    dark,bright=np.array(dark),np.array(bright)
    yy,xx=np.indices(image.shape[:2],dtype='f4')
    out=image.astype('f4')
    for x,y,rx,ry in shapes:
        u,v=(xx-x)/rx,(yy-y)/ry
        radius=np.hypot(u,v)
        opacity=np.clip((.995-radius)/.18,0,1)*skin*strength
        # Soften the very top of the ellipse under the artist's lash.
        opacity*=np.clip((v+1)/.36,0,1)
        angle=np.arctan2(v,u)
        depth=np.clip(.46+.53*v+.12*radius,0,1)
        depth+=.032*np.sin(18*angle+.65*np.sin(5*angle))*np.clip(radius,0,1)
        depth*=1-.56*np.clip((radius-.78)/.22,0,1)
        pigment=dark+(bright-dark)*depth[...,None]
        pupil=np.clip((.43-np.hypot(1.12*u,.84*(v+.10)))/.115,0,1)
        pigment*=1-.62*pupil[...,None]
        caustic=np.exp(-((radius-.75)/.12)**2)*np.clip(v,0,1)
        pigment+=caustic[...,None]*[22,25,24]
        # Preserve the source painting's bright shapes; Yukino's source sclera
        # is almost white, so use local highlight contrast, not raw brightness.
        lum=cv2.cvtColor(image,cv2.COLOR_RGB2GRAY).astype('f4')
        shine=np.clip((lum-cv2.GaussianBlur(lum,(0,0),5)-10)/32,0,1)
        opacity*=1-.88*shine
        out+=(pigment-out)*opacity[...,None]
    return np.uint8(np.clip(out,0,255))
