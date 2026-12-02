"""Local, high-resolution costume retouch projected into the original UV islands.

Coordinates describe a square on the 330-unit bind-pose chart. Each square is
rasterized at 768 pixels before filtering or evaluating the material highlights.
"""
import cv2
import numpy as np

# (brush, chart centre, chart width). The head plate and Heart use different projections.
REGIONS = {
    "mecha_s_human": [("rose",163,147,47),("rose_belt",195,251,35)],
    "yura": [("lace_l",116,94,60),("lace_r",214,94,60),("shoulder",165,77,47)],
    "suzune": [("ribbon",166,61,89)],
    "melody": [("star",48,84,112),("heart",188,145,42)],
    "dual_k": [("upper_buckle",164,128,44),("lower_buckle",165,178,75)],
    "eleanor": [("lapel",146,113,92),("hem",171,246,112)],
    "pyro_f": [("sailor",169,216,104)],
    "polearm_z": [("toggle",165,72,73),("jade_l",135,270,30),("jade_r",200,275,41)],
    "meridian": [("rings",192,72,58)],
    "sylvie": [("cuirass",164,183,100)],
}
# Measured temple-lock ends on each fighter's own face chart. Keep the
# eyelashes, lids and the repaired Rin eyebrow outside these small windows.
FRINGE = {
    "rin": [(51,216,51),(273,216,51)],
    "ak_amiya": [(64,213,68),(272,209,56)],
    "chloe": [(55,215,67),(282,213,70)],
    "noel": [(48,210,58),(269,213,64)],
    "knight_x": [(62,203,48),(267,199,47)],
    "caster_a": [(54,201,54),(264,205,60)],
}
for actor, locks in FRINGE.items():
    REGIONS[actor]=[("tips",x,y,w) for x,y,w in locks]
# Picked from the game camera at 28 degrees. Each cubic traces one ragged
# pigment boundary in a 95-unit side chart. Width and offset are in chart
# units. The two neighbouring colours come from the existing lock and skin.
SIDE_LOCKS={
    "ak_amiya":((235.5,152.5),[
        ([(161,239),(187,231),(226,169),(247,133)],10,6),
        ([(179,251),(216,228),(249,180),(279,142)],7,5)]),
    "chloe":((245.5,177.5),[
        ([(39,192),(81,187),(148,160),(200,148)],24,19),
        ([(159,189),(205,179),(252,154),(302,125)],6,4)]),
    "knight_x":((225.5,149.5),[
        ([(196,369),(225,340),(299,314),(336,271)],10,7)]),
}
for actor,((left,top),_) in SIDE_LOCKS.items():
    REGIONS[actor].append(("profile_"+actor,left+47.5,top+47.5,95))
Y,X=np.indices((768,768),dtype=np.float32)
U=(X-383.5)/768
V=(Y-383.5)/768


def ramp(x,lo,hi):
    t=np.clip((x-lo)/(hi-lo),0,1)
    return t*t*(3-2*t)


def gauss(a,sigma):
    return cv2.GaussianBlur(a,(0,0),sigma)


def local_finish(native,current,kind,cx,cy,width,valid):
    src=native.astype(np.float32); prev=current.astype(np.float32)
    xx=cx+width*U; yy=cy+width*V
    # A fabric fold is wider than a scan speck. The first filter takes out
    # isolated specks; the second keeps connected incisions and embroidery.
    median=cv2.medianBlur(native,5)
    smooth=cv2.bilateralFilter(median,9,27,4).astype(np.float32)
    luma=smooth@np.array([.2126,.7152,.0722],np.float32)
    r,g,b=smooth.transpose(2,0,1)
    gold=ramp(r-b,14,61)*ramp(g-b,4,35)
    cyan=ramp(np.minimum(g,b)-r,9,44)
    jade=ramp(g-r,5,29)*ramp(g-b,-8,18)
    white=ramp(np.minimum.reduce((r,g,b)),125,205)
    navy=ramp(b-r,0,18)*(1-ramp(luma,100,175))
    edge=np.minimum(.50-np.abs(U),.50-np.abs(V))
    feather=ramp(edge,.022,.1)*valid
    def oval(x,y,rx,ry):
        return 1-ramp(((xx-x)/rx)**2+((yy-y)/ry)**2,.78,1.0)
    def curved_inlay(start,curves):
        points=[np.asarray(start)]
        for c1,c2,end in curves:
            t=np.linspace(0,1,26)[1:,None]
            cubic=(1-t)**3*points[-1]+3*(1-t)**2*t*np.array(c1)+3*(1-t)*t**2*np.array(c2)+t**3*np.array(end)
            points.extend(cubic)
        pixels=(np.asarray(points)-[cx,cy])*768/width+383.5
        mask=np.zeros(U.shape,np.uint8)
        cv2.fillPoly(mask,[np.int32(np.rint(pixels*16))],255,lineType=cv2.LINE_AA,shift=4)
        return gauss(mask.astype(np.float32)/255,.85)
    def contour_input():
        # Retain the measured shape and soft colour transitions, suppress the
        # single-texel chatter along scanned outlines.
        broad=gauss(smooth,2.8)
        grad=np.hypot(cv2.Sobel(luma,cv2.CV_32F,1,0),cv2.Sobel(luma,cv2.CV_32F,0,1))
        traction=(.12+.47*ramp(gauss(grad,1.8),8,58))[...,None]
        return smooth+(broad-smooth)*traction
    target=contour_input()
    mask=np.ones_like(U)
    relief=luma-gauss(luma,8)
    basin=luma-gauss(luma,25)
    # Raking light on surviving relief, evaluated from the native ridges. It
    # follows a curved petal or thread even when its direction changes.
    height=gauss(luma,3.0)
    nx=cv2.Sobel(height,cv2.CV_32F,1,0,ksize=3,scale=1/8)
    ny=cv2.Sobel(height,cv2.CV_32F,0,1,ksize=3,scale=1/8)
    rake=np.clip(-nx*.85-ny*.62,-8,9)
    def metal(tint,selection,strength=1):
        response=np.clip(.48*relief+.18*basin+1.25*rake,-16,19)
        target[:]+=response[...,None]*np.asarray(tint,np.float32)*selection[...,None]*strength
    if kind in ("rose","rose_belt"):
        bx,by=(163,151) if kind=="rose" else (195,251)
        petals=oval(bx,by,12.8,13.7)
        metal((1.25,1.07,.57),gold*petals,1.4)
        mask=oval(bx,by,16.5,15.6)
        if kind=="rose":
            # The two disjoint ochre marks sit above the knot on white fabric.
            fleck=oval(162.0,135.1,8.2,5.7)*ramp(r-b,15,47)
            inpaint=np.uint8(fleck>.08)*255
            healed=cv2.inpaint(np.uint8(target.clip(0,255)),inpaint,11,cv2.INPAINT_TELEA)
            target+=(healed-target)*fleck[...,None]
            mask=np.maximum.reduce((mask,oval(163,135.1,9.4,6.8),.85*white))
    elif kind.startswith("profile_"):
        _,curves=SIDE_LOCKS[kind.removeprefix("profile_")]
        target=prev.copy()
        mask=np.zeros(U.shape,np.float32)
        sx=(U+.5)*440;sy=(V+.5)*440
        t=np.linspace(0,1,170,dtype=np.float32)[:,None]
        for curve_number,(points,span,offset) in enumerate(curves):
            a,b,c,d=np.array(points,np.float32)
            trace=(1-t)**3*a+3*(1-t)**2*t*b+3*(1-t)*t**2*c+t**3*d
            boundary=np.interp(sx,trace[:,0],trace[:,1]).astype(np.float32)
            edge=sy-boundary
            along=ramp(sx,a[0],a[0]+9)*(1-ramp(sx,d[0]-10,d[0]))
            blend=(1-ramp(abs(edge),span*.55,span))*along
            def side(dy):
                yy=(boundary+dy)*768/440-.5
                colour=cv2.remap(smooth,X,yy,cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)
                inside=cv2.remap(valid.astype(np.float32),X,yy,cv2.INTER_LINEAR)
                return colour,inside
            up,top_ok=side(-offset)
            down,bottom_ok=side(offset)
            mix=ramp(edge,-1.1,1.1)
            if kind=="profile_chloe" and curve_number==0:
                # The blue tuft folds across a peach-painted backing, which
                # includes a second navy sliver. Select the clean flesh side
                # of the crease without copying any of the jagged navy edge.
                below=down.copy()
                for shift in (8,14,21):
                    candidate,eligible=side(offset+shift)
                    warmer=(candidate[:,:,0]-candidate[:,:,2])>(below[:,:,0]-below[:,:,2])
                    below=np.where((warmer & (eligible>.98))[...,None],candidate,below)
                down=below
            fitted=up+(down-up)*mix[...,None]
            blend*=top_ok*bottom_ok
            # The narrow transition follows the taper; both outer surfaces
            # keep their own colour, highlights and fine painted texture.
            target+=(fitted-target)*blend[...,None]
            mask=np.maximum(mask,np.float32(blend>.002))
    elif kind=="tips":
        # Recover coverage between skin and hair using neighbours from their
        # own side. Smooth the coverage field rather than blurring across both.
        # The skin tone is warm for all six casts, including the silver-haired
        # pilots where a brightness threshold would erase most of a lock.
        skin=ramp(r-b,16,53)*ramp(luma,111,171)
        hair=(1-skin)*valid
        skin*=valid
        t=gauss(skin,2.8)/np.maximum(.001,gauss(np.float32(valid),2.8))
        lo=gauss(smooth*hair[...,None],6)/np.maximum(.001,gauss(hair,6))[...,None]
        hi=gauss(smooth*skin[...,None],6)/np.maximum(.001,gauss(skin,6))[...,None]
        aa=ramp(t,.21,.80)
        edge=gauss(np.float32((t>.035)&(t<.965)),1.3)
        clean=lo+(hi-lo)*aa[...,None]
        # Leave highlights and intentional thin strands in the opaque interior.
        target=smooth+np.clip(.34*relief,-4,4)[...,None]
        target+=(clean-target)*(.8*edge)[...,None]
        mask=oval(cx,cy,width*.48,width*.48)*ramp(gauss(np.float32(valid),3),.91,.99)
    elif kind=="ribbon":
        # Preserve the coffee-coloured knot and crochet apertures while taking
        # down coloured grain on both sides of the skin/lace boundary.
        fabric=1-ramp(luma,72,142)
        target+=(np.clip(.23*relief+.8*rake,-8,8)*fabric)[...,None]*[1.04,.89,.90]
        mask=oval(165,64,46,35)
    elif kind in ("lace_l","lace_r","shoulder"):
        # Use the previous fitted embroidery, including its eyelets and hem.
        # Only suppress high-frequency skin/chroma noise inside this patch.
        mask=oval(cx,cy,width*.50,width*.51)
        if kind=="shoulder":mask*=ramp(r-b,0,14)*ramp(luma,125,185)
        else:mask*=.62+.38*white
        if kind.startswith("lace_"):
            coverage=ramp(luma,64,160)
            kernel=cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(9,9))
            covered=cv2.morphologyEx(np.float32(coverage),cv2.MORPH_CLOSE,kernel)
            covered=cv2.morphologyEx(covered,cv2.MORPH_OPEN,kernel)
            envelope=gauss(covered,3.2)
            near=np.float32((envelope>.035)&(envelope<.965))
            # Interpolate the two actual neighbouring materials across the hem;
            # this removes isolated pale texels without painting over eyelets.
            lo=gauss(smooth*(1-coverage)[...,None],8)/np.maximum(.001,gauss(1-coverage,8))[...,None]
            hi=gauss(smooth*coverage[...,None],8)/np.maximum(.001,gauss(coverage,8))[...,None]
            coverage_aa=ramp(envelope,.32,.68)
            hem=lo+(hi-lo)*coverage_aa[...,None]
            target+=(hem-target)*(.88*near)[...,None]
        fine=gauss(luma,1.4)-gauss(luma,5.6)
        target+=np.clip(.46*fine,-5,5)[...,None]
    elif kind in ("upper_buckle","lower_buckle","rings"):
        # Source silver area contains its own changing reflectance and inner
        # wall. Reinforce that ridge without crossing the opening or strap.
        silver=ramp(luma,32,125)*(1-ramp(abs(r-b),24,59))
        metal((.83,.94,1.12),silver,1.15)
        if kind=="rings":
            for x,y,rx,ry in [(189.3,65.0,14.7,13.7),(200.5,77.8,14.4,13.6)]:
                px=(xx-x)/rx;py=(yy-y)/ry
                radius=np.hypot(px,py)
                radial=np.clip((radius-.83)/.15,-1,1)
                side=(-px*.53-py*.85)/np.maximum(.1,radius)
                turned=np.sqrt(1-radial*radial)
                studio=.50+.22*turned+.18*side*radial
                sheen=np.exp(-((radial-.57*side)/.30)**2)*(.53+.46*side)
                metalTint=np.array([38,43,56])+studio[...,None]*[113,117,133]+sheen[...,None]*[77,76,67]
                band=ramp(radius,.61,.73)*(1-ramp(radius,.94,1.05))*gauss(silver,1.6)
                target+=(metalTint-target)*(.57*band)[...,None]
        mask=oval(cx,cy,width*.49,width*(.47 if kind=="rings" else .30))
    elif kind in ("lapel","hem","toggle","cuirass"):
        # Smooth the edge of each individual thread, leave velvet and the
        # negative spaces between adjacent leaves visible.
        # Thread, tooled leather and gold-leaf incisions have genuine fine
        # edges. Reject isolated scanning outliers, retain continuous tool marks.
        local_median=cv2.medianBlur(native,3).astype(np.float32)
        outlier=ramp(np.max(np.abs(src-local_median),axis=2),13,34)
        target=src+(local_median-src)*(.20+.65*outlier)[...,None]
        thread=gauss(target,1.4)-gauss(target,5.8)
        target+=np.clip(.64*thread,-11,11)
        metal((1.15,.96,.61),gold,1.23)
        if kind=="cuirass":
            target+=(np.clip(.22*relief+.53*rake,-8,8)*white)[...,None]
        mask=(.32+.68*gauss(gold,4)) if kind=="hem" else np.ones_like(U)
    elif kind=="sailor":
        # Choose light piping from the original scan and reconstruct its
        # coverage across the dark collar. White runs and navy gaps stay paired.
        ink_luma=gauss(np.float32(median)@np.array([.2126,.7152,.0722],np.float32),1.6)
        kernel=cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(27,27))
        dark=gauss(cv2.erode(ink_luma,kernel),3)
        light=gauss(cv2.dilate(ink_luma,kernel),3)
        contrast=np.maximum(1,light-dark)
        coverage=ramp((ink_luma-dark)/contrast,.20,.81)
        reconstructed=dark+contrast*coverage
        focus=ramp(contrast,27,82)
        target=median.astype(np.float32)+(focus*(reconstructed-ink_luma))[...,None]
        # The piping is ribbed cloth, keep its very small same-side tonal changes.
        target+=np.clip(.26*(ink_luma-gauss(ink_luma,3.2)),-3,3)[...,None]
        mask=oval(169,216,51,39)
    elif kind in ("star","heart","jade_l","jade_r"):
        tint=jade if kind.startswith("jade") else cyan
        stone=oval(cx,cy,width*.465,width*.456)*tint
        # A polished convex surface retains its native engraving. Shape the
        # soft reflection by its own edge distance and leave the bezel intact.
        dist=cv2.distanceTransform(np.uint8(tint>.36),cv2.DIST_L2,5)
        thickness=gauss(dist,3)
        nx=cv2.Sobel(thickness,cv2.CV_32F,1,0,scale=.125)
        ny=cv2.Sobel(thickness,cv2.CV_32F,0,1,scale=.125)
        dome=1-np.exp(-thickness/19)
        fresnel=np.exp(-thickness/7)
        reflection=np.exp(-((ny+.46*nx+.54)/.43)**2)
        spec=(12*reflection+6*fresnel-8*dome+np.clip(.31*relief,-7,7))*stone
        target+=spec[...,None]*([.75,1.02,.80] if kind.startswith("jade") else [.67,1.,1.1])
        if kind.startswith("jade"):
            rings=[(135.1,269.1,11.3,12.5)] if kind=="jade_l" else [(197.5,264.9,8.65,9.7),(200.0,283.0,8.7,9.6)]
            for x,y,rx,ry in rings:
                px=(xx-x)/rx;py=(yy-y)/ry
                radial=np.sqrt(px*px+py*py)
                ridge=(radial-.665)/.33
                dome=np.sqrt(np.maximum(0,1-np.minimum(1,ridge*ridge)))
                turn=(-.66*px-.72*py)/np.maximum(.1,radial)
                light=np.clip(.34+.39*dome+.31*turn*ridge,0,1)
                glint=np.exp(-((ridge-.32*turn)/.33)**2)*np.clip((turn+.26)/1.18,0,1)**2
                stoneColour=np.array([24,82,75])+light[...,None]*[33,72,58]+glint[...,None]*[66,59,42]
                inside=ramp(radial,.27,.43)*(1-ramp(radial,.89,1.06))*gauss(jade,2.5)
                target+=(stoneColour-target)*inside[...,None]*.94
        if kind=="star":
            # Work only on the five cyan tines and cabochon. Their native
            # silhouettes/keylines also separate the overlapping metal flourish.
            region=oval(49,88,52,30)
            body=gauss(cv2.bilateralFilter(median,21,65,14).astype(np.float32),6)
            tine=gauss(cyan,2.2)
            # Preserve the stamped facet ridges, which run along each tine.
            ridges=np.clip(gauss(luma,2.5)-gauss(luma,10),-13,13)
            target+=(body-target)*(.65*region*tine)[...,None]
            target+=(ridges*region*tine)[...,None]*[.70,.82,.86]
            ex=(xx-49.6)/14.9
            ey=(yy-85.1+.15*(xx-49.6))/10.7
            rho=np.sqrt(ex*ex+ey*ey)
            dome=1-ramp(rho,.82,.98)
            highlight=np.exp(-((ex+.40)/.30)**2-((ey+.43)/.19)**2)
            bounce=np.exp(-((ex-.42)/.52)**2-((ey-.48)/.27)**2)
            glow=np.clip(.58-.23*ex-.28*ey-.24*rho,0,1)
            crystal=np.array([36,124,156])+glow[...,None]*[61,92,69]+highlight[...,None]*[107,62,45]+bounce[...,None]*[26,45,41]
            shoulder=np.exp(-((rho-.74)/.080)**2)*(.5+.45*ey)
            crystal+=shoulder[...,None]*[20,36,34]
            target+=(crystal-target)*(dome*.88)[...,None]
        if kind=="heart":
            # Enamel spans the pink core as well as the aquamarine edge.
            # Keep the traced silver rim. Low-frequency tint comes from the
            # original two lobes and changes continuously over their curvature.
            paint=curved_inlay((188.0,141.0),[
                ((185.3,137.8),(182.3,135.4),(179.5,136.2)),
                ((175.9,136.9),(175.4,141.7),(177.4,144.9)),
                ((180.6,149.3),(187.3,153.5),(190.4,156.0)),
                ((191.8,152.1),(199.6,146.5),(199.9,140.0)),
                ((200.7,132.3),(194.6,132.9),(188.0,141.0))])
            hx=(xx-188.1)/12.8;hy=(yy-145)/13.3
            depth=cv2.distanceTransform(np.uint8(paint>.51),cv2.DIST_L2,5)
            bevel=np.exp(-depth/12); centre=1-np.exp(-depth/40)
            blush=np.exp(-((hx-.15)/.62)**2-((hy-.29)/.50)**2)
            caustic=np.exp(-((hy-.53+.30*hx)/.15)**2)*np.exp(-((hx+.03)/.64)**2)
            shine=np.exp(-((hx+.46)/.21)**2-((hy+.48)/.11)**2)
            colour=np.array([44,166,182])+centre[...,None]*[8,38,25]+blush[...,None]*[96,-28,17]+caustic[...,None]*[43,25,23]+shine[...,None]*[106,55,53]
            colour+=bevel[...,None]*np.clip(.50-.49*hx-.30*hy,0,1)[...,None]*[36,47,48]
            target+=(colour-target)*paint[...,None]
        mask=oval(cx,cy,width*.49,width*.49)
    alpha=np.clip(feather*mask,0,1)
    return np.uint8((prev+(target-prev)*alpha[...,None]).clip(0,255)),np.uint8(255*alpha)


def refinish(surface,doc,binary,name,size,original,atlas,occupied):
    charts={}
    for kind,cx,cy,width in REGIONS.get(name,[]):
        profile=kind.startswith("profile_")
        coat=not profile and kind not in ("star","tips")
        key=(coat,28 if profile else 0)
        if key not in charts:charts[key]=surface.chart(doc,binary,name,size,coat=coat,yaw=key[1])[2]
        field=np.full((768,768),-1000,np.float32);coord=np.zeros((768,768,2),np.float32)
        parts=[]
        for tri,xy,z,uv in charts[key]:
            local=(xy/(768/330)-[cx,cy])*(768/width)+383.5
            mins=local[tri].min(axis=1);maxs=local[tri].max(axis=1)
            keep=(mins[:,0]<768)&(mins[:,1]<768)&(maxs[:,0]>0)&(maxs[:,1]>0)
            subset=tri[keep];surface.raster(subset,local,z,uv,field,coord)
            parts.append((subset,local,z,uv))
        src=atlas.copy();current=surface.sample(src,coord)
        native=current if name=="yura" or kind=="tips" or profile else surface.sample(original,coord)
        valid=field>-900
        guide,mix=local_finish(native,current,kind,cx,cy,width,valid)
        priority=np.full(occupied.shape,4,np.float32)
        for tri,xy,z,uv in parts:
            surface.transfer(tri,xy,z,uv,field,guide,current,atlas,priority,occupied,src,mix,True,.62 if kind=="profile_chloe" else .24)
