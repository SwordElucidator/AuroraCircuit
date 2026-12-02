"""Individual portrait and costume paint for the roster, in 330px contact-sheet coordinates."""
import numpy as np


def paint_signature(c, image, name, coat, bezier, ease, x, y):
    scale=768/330
    x,y=x/scale,y/scale
    r,g,b=image.astype(np.float32).transpose(2,0,1)
    pale=ease(np.minimum.reduce([r,g,b]),128,204)
    metal=ease(r-b,12,45)*ease(g-b,4,28)
    neutral=1-ease(np.maximum.reduce([r,g,b])-np.minimum.reduce([r,g,b]),27,70)
    dark=1-ease(np.maximum.reduce([r,g,b]),62,118)
    rose=ease(r-g,20,45)*ease(r-b,10,35)
    blue=ease(b-r,8,40)
    teal=ease(g-r,8,40)
    violet=ease(b-g,7,28)
    foreground=(g-r<19)|(b-g>3)
    if name=="polearm_z":  # Retain jade foreground against the chart background.
        foreground=(r!=120)|(g!=160)|(b!=130)

    def path(start,segments,color,mask=1,stroke=0):
        points=bezier(start,segments)*scale
        c.path(points,color,round(scale*stroke),mask*foreground)

    def plane(start,control,tip,return_control,color,mask=1):
        path(start,[(*control,*tip),(*return_control,*start)],color,mask)

    def jewel(cx,cy,rx,ry,colors):
        # The stone, girdle, table and two facets share one silhouette.
        top=(cx,cy-ry);left=(cx-rx,cy-.12*ry);right=(cx+rx,cy-.12*ry);bottom=(cx,cy+ry)
        path(top,[right,bottom,left,top],colors[0])
        table=(cx-.12*rx,cy-.15*ry)
        path(top,[right,table,top],colors[1])
        path(top,[table,left,top],colors[2])
        path(left,[table,bottom,left],colors[3])
        path((cx-rx*.45,cy-ry*.42),[(cx-rx*.05,cy-ry*.70),(cx+rx*.10,cy-ry*.57),(cx-rx*.29,cy-ry*.28)],(247,239,221))

    def iris(cx,cy,rx,ry,top,lower):
        xx=(x-cx)/rx; yy=(y-cy)/ry; radial=np.sqrt(xx*xx+yy*yy)
        chroma=np.maximum.reduce([r,g,b])-np.minimum.reduce([r,g,b])
        # The original iris and lashes determine coverage at lid crossings.
        eligible=ease(chroma,10,36)*(1-ease(radial,.83,1.01))
        tone=ease(yy,-.47,.74)[...,None]
        target=np.array(top)+(np.array(lower)-top)*tone
        pupil=1-ease(np.sqrt((xx/.28)**2+((yy+.12)/.45)**2),.70,1.)
        target=target*(1-.66*pupil[...,None])
        c.wash(target,eligible*.76)
        for dx,dy,rad,col in [(-.31,-.38,.15,(252,248,239)),(.37,.43,.073,(204,234,250))]:
            spec=1-ease((xx-dx)**2+(yy-dy)**2,rad**2,(rad+.052)**2)
            c.wash(col,spec*eligible)

    if name=='meridian':
        if not coat:
            # Direction changes at each swept lock. The dark roots sit behind the crossing.
            for start,ctl,tip,back in [
                ((272,21),(224,24,148,41),(92,91),(129,67,205,32)),
                ((217,44),(169,48,109,89),(53,148),(99,111,153,55)),
                ((214,67),(188,82,166,122),(159,163),(153,133,173,83)),
                ((302,51),(281,65,256,67),(232,78),(248,64,273,54))]:
                plane(start,ctl,tip,back,(156,161,187),pale*.88)
            plane((194,52),(159,57,128,72),(91,101),(118,75,160,51),(250,249,255),pale)
        else:
            plane((158,65),(142,79,118,97),(99,121),(125,109,146,90),(71,66,94),dark)
            path((169,77),[(131,101,104,120,97,123)],(125,124,151),dark,.8)
            for cx,cy in [(186,67),(201,78)]:
                t=np.linspace(-2.7,-.28,45);pts=np.column_stack((cx+(12 if cx<190 else 11)*np.cos(t),cy+11*np.sin(t)))
                c.path(pts*scale,(230,224,215),3)
                c.path((pts+[0,2])*scale,(102,107,127),2)
    elif name=='noel':
        if not coat:
            # Give the two cold iris pools a blue depth under the pale fringe.
            for cx in [103,224]:iris(cx,165,19,18,(59,60,112),(159,186,230))
            plane((140,23),(118,50,110,94),(120,129),(111,98,112,54),(166,165,192),neutral*.57)
            plane((178,29),(191,58,202,93),(198,123),(204,87,195,49),(215,217,236),neutral*.8)
            plane((85,56),(70,79,63,104),(61,139),(56,117,58,81),(166,166,193),neutral*.74)
        else:
            for start,ctl,tip,back in [
                ((160,256),(148,253,141,252),(129,250),(142,258,152,262)),
                ((163,255),(171,249,183,247),(188,247),(185,253,173,260)),
                ((165,262),(180,274,184,291),(187,309),(181,294,173,281))]:
                plane(start,ctl,tip,back,(146,146,177),neutral*.85)
            path((146,213),[(152,216,157,221,159,227),(173,217),(156,214)],(167,153,172),neutral,1)
            jewel(154,151,3.1,4.4,[(102,104,135),(147,166,204),(209,219,239),(147,138,175)])
    elif name=='sylvie':
        if not coat:
            # The leaves have a gold ridge and a darker reverse against the rose hair.
            for a,seg in [((57,87),[(83,76,113,100,145,115)]),((178,137),[(191,110,237,92,263,88)]),
                          ((82,83),[(95,68,119,65,130,58)]),((220,78),[(243,76,257,64,265,55)])]:
                path(a,seg,(233,204,145),metal,.9)
            jewel(177,147,6.3,10.2,[(24,101,96),(58,172,149),(154,225,186),(30,124,117)])
            plane((155,34),(130,48,92,89),(72,117),(96,91,134,61),(205,127,139),rose*.62)
            plane((188,34),(220,51,250,86),(261,111),(252,91,222,55),(250,181,174),rose*.80)
        else:
            # Reconstruct the emerald on the collar and cold/warm flanks of the cuirass.
            jewel(169,135,7.6,8.6,[(18,97,94),(49,162,134),(172,224,165),(26,118,100)])
            path((134,168),[(131,157,147,149,156,162),(166,176,157,186,147,181)],(241,213,159),metal,1.25)
            path((180,159),[(197,145,208,162,197,176),(190,183,184,179,180,176)],(242,215,163),metal,1.25)
            path((168,197),[(172,221,179,239,190,254)],(105,80,76),metal,1)
    elif name=='eleanor':
        if not coat:
            for cx in (102,228): iris(cx,164,17,14,(75,43,49),(198,136,71))
            for start,segments in [((257,95),[(270,99,287,88,297,74)]),((260,115),[(270,121,291,110,298,95)])]:
                path(start,segments,(91,60,46),1,3.4)
                path((start[0],start[1]-1),segments,(241,200,121),1,1.4)
            plane((122,23),(112,53,96,82),(92,104),(102,83,125,44),(101,64,63),rose+.40)
            plane((158,42),(163,77,183,110),(194,135),(179,114,159,89),(147,90,78),.71)
            jewel(207,303,6,10,[(35,52,101),(35,111,189),(107,179,216),(30,79,143)])
        else:
            jewel(181,69,3.8,5.4,[(31,41,88),(46,111,179),(121,185,223),(34,78,140)])
            for start,segs in [((132,70),[(135,86,143,103,165,120),(154,109),(160,109)]),
                               ((102,231),[(122,239,141,246,170,253)]),((200,251),[(213,247,224,242,240,235)])]:
                path(start,segs,(231,184,110),1,1.15)
            for yy in (165,189,214):
                jewel(181,yy,4.2,4.1,[(120,78,54),(205,151,82),(252,219,144),(157,101,60)])
    elif name=='suzune':
        if not coat:
            for cx in (101,228):iris(cx,166,18,13,(62,43,41),(183,131,69))
            # Follow the arc over her left eye and curl behind the earring.
            for start,ctl,tip,back,col in [
                ((197,27),(180,66,146,130),(91,149),(133,140,172,91),(116,91,91)),
                ((194,37),(190,80,172,126),(153,144),(170,121,185,76),(200,165,148)),
                ((33,121),(22,177,38,212),(66,236),(42,206,31,162),(117,87,80))]:
                plane(start,ctl,tip,back,col, .78)
            path((264,210),[(272,214,268,227,265,235)],(230,194,136),1,1.1)
        else:
            for start,ctl,tip,back in [((159,60),(145,47,140,50),(137,60),(143,59,148,58)),
                                       ((169,60),(180,50,191,53),(191,59),(181,57,175,62)),
                                       ((166,70),(172,81,183,94),(194,100),(188,89,179,75))]:
                plane(start,ctl,tip,back,(124,86,85),1)
            for px,py in [(143,160),(186,161),(142,182),(187,183)]:
                jewel(px,py,3.4,3.8,[(144,115,103),(211,179,159),(249,228,199),(181,142,119)])
            for start,seg in [((100,90),[(107,113,113,133,108,152)]),((258,87),[(250,115,242,132,242,150)])]:
                path(start,seg,(198,167,151),pale,1.6)
    elif name=='chloe':
        if not coat:
            for cx in (104,228):iris(cx,164,18,18,(32,50,114),(91,172,225))
            # Replace sawtooth flecks with one tapered strip per navy lock.
            for start,ctl,tip,back,col in [
                ((50,96),(65,75,86,66),(111,65),(87,71,67,85),(104,131,169)),
                ((111,68),(134,55,152,48),(165,54),(148,56,132,64),(105,132,168)),
                ((163,57),(187,52,211,55),(230,69),(209,64,185,61),(97,126,165)),
                ((99,81),(90,116,74,145),(59,158),(70,147,82,121),(52,69,113)),
                ((197,78),(202,112,187,146),(175,160),(182,140,194,117),(49,68,114))]:
                plane(start,ctl,tip,back,col,blue)
        else:
            jewel(164,97,5.1,5.4,[(33,59,104),(69,123,175),(163,210,225),(50,92,144)])
            plane((159,96),(152,93,145,91),(141,94),(146,98,151,101),(72,82,125),dark)
            plane((170,98),(177,93,184,93),(188,95),(182,97,177,101),(79,90,137),dark)
            for cy in (137,151,168):
                path((162,cy-1),[(163,cy-3,166,cy-3,167,cy)],(138,149,177),1,1)
            for start,seg in [((117,86),[(112,103,115,115,122,127)]),((206,86),[(215,104,216,117,209,127)])]:
                path(start,seg,(173,185,210),pale,1.4)
    elif name=='dual_k':
        if not coat:
            # Silver fringe sits in front of the teal mass. Keep the clean skin edge untouched.
            for start,ctl,tip,back,col,mask in [
                ((161,42),(123,42,76,63),(30,88),(69,72,103,52),(54,109,134),dark*.86),
                ((137,39),(103,49,66,76),(40,101),(78,74,112,51),(77,180,197),dark),
                ((183,62),(155,72,141,110),(142,141),(146,115,158,84),(144,148,174),pale),
                ((232,58),(247,61,269,84),(277,104),(268,80,254,63),(214,219,233),pale)]:
                plane(start,ctl,tip,back,col,mask)
            for cx in (104,227):iris(cx,162,15,10,(34,67,89),(75,170,188))
        else:
            for start,ctl,tip,back in [((89,87),(103,90,117,100),(130,111),(113,104,102,101)),
                                       ((231,92),(222,97,208,107),(199,115),(218,110,225,105))]:
                plane(start,ctl,tip,back,(85,87,112),dark)
            for cy,cx,hw,hh in [(127,164,10,6),(177,164,30,6),(286,165,13,10)]:
                path((cx-hw,cy+hh),[(cx-hw,cy-hh),(cx+hw,cy-hh),(cx+hw,cy+hh),(cx-hw,cy+hh)],(111,118,137),1,1.8)
                path((cx-hw,cy+hh-2),[(cx-hw,cy-hh),(cx+hw-3,cy-hh)],(215,218,225),1,1)
                path((cx+1,cy),[(cx+hw-2,cy)],(180,185,201),1,1.35)
    elif name=='caster_a':
        if not coat:
            path((0,137),[(37,78,100,44,166,43),(231,41,285,74,330,109)],(149,101,72),metal,1.8)
            path((0,143),[(45,82,102,49,165,49),(232,48,288,82,330,116)],(245,218,159),metal,2.4)
            for cx in (103,227):iris(cx,164,17,13,(57,49,97),(157,147,209))
            for start,ctl,tip,back in [((139,58),(114,65,89,88),(71,115),(91,96,117,75)),
                                       ((189,60),(205,78,225,104),(240,113),(225,96,209,75))]:
                plane(start,ctl,tip,back,(167,160,191),pale)
        else:
            jewel(166,188,9.1,9.8,[(28,100,150),(42,173,218),(159,236,240),(32,129,170)])
            for start,seg in [((132,66),[(147,48,174,45,190,65),(213,91,227,124,237,141)]),
                              ((96,141),[(110,111,119,85,132,66)]),((138,205),[(145,215,150,220,164,223)])]:
                path(start,seg,(240,211,148),metal,1.6)
            plane((125,168),(143,174,156,179),(165,181),(150,181,140,177),(160,152,182),pale)
    elif name=='melody':
        if not coat:
            # The headset crystal is a flat-sided blue star with an offset centre facet.
            path((46,73),[(58,48),(56,73),(75,82),(57,88),(62,104),(46,93),(29,105),(35,87),(18,80)],(48,132,155),1)
            path((46,77),[(57,56),(52,80),(72,82),(49,86)],(154,227,226),1)
            path((49,86),[(62,102),(46,92),(32,101),(40,86)],(77,190,209),1)
            path((40,83),[(46,78),(52,80),(49,86),(43,89)],(224,251,238))
            for cx in (103,224):iris(cx,164,17,14,(30,91,116),(81,213,212))
            plane((140,25),(118,44,93,83),(84,116),(101,90,126,52),(187,166,151),pale)
        else:
            path((187,139),[(180,131,176,138,181,145),(188,152),(198,141),(198,133,191,132,187,139)],(71,173,192))
            path((187,140),[(183,133,179,139,182,143),(187,146),(193,139)],(166,234,227))
            path((188,150),[(192,146),(197,140),(194,147)],(243,194,199),1,1.3)
            plane((161,59),(174,61,189,75),(198,91),(186,83,174,71),(101,122,145),dark)
            path((211,177),[(216,201,238,231,260,256)],(148,181,213),blue,1.3)
    elif name=='mecha_s_human':
        if not coat:
            for cx in (102,227):iris(cx,165,17,14,(72,55,45),(217,170,83))
            for start,ctl,tip,back,col in [((154,24),(126,43,109,90),(105,117),(115,92,130,52),(198,150,118)),
                       ((170,27),(176,68,172,110),(162,140),(169,114,169,66),(248,206,150)),
                       ((214,45),(232,61,243,91),(248,116),(247,88,238,65),(193,146,116))]:
                plane(start,ctl,tip,back,col,.81)
            path((278,69),[(285,49,308,52,309,70),(308,82,289,91,278,81),(267,71,281,61,291,64)],(242,204,115),metal,1.9)
        else:
            for cx,cy,k in [(163,151,1),(195,251,1.16)]:
                for radius in (8,4.5):
                    t=np.linspace(-2.93,1.68,50);points=np.column_stack((cx+radius*k*np.cos(t),cy+radius*k*np.sin(t)))
                    c.path(points*scale,(127,81,50),max(2,round(2.4*scale)))
                    c.path((points-[.35,.85])*scale,(246,201,106),max(1,round(1.15*scale)))
            for start,ctl,tip,back in [((60,147),(74,165,109,181),(134,183),(102,181,76,167)),
                                      ((205,182),(232,178,257,167),(273,151),(261,171,235,186))]:
                plane(start,ctl,tip,back,(145,55,65),rose)
    elif name=='knight_x':
        if not coat:
            for cx in (100,226):iris(cx,164,16,11,(91,31,53),(203,75,104))
            for start,ctl,tip,back,col in [((145,32),(110,48,84,80),(60,116),(87,84,117,57),(169,37,73)),
                                      ((173,26),(162,62,151,103),(154,140),(149,106,153,66),(109,23,53)),
                                      ((206,42),(221,60,247,94),(259,121),(247,99,225,77),(197,53,80))]:
                plane(start,ctl,tip,back,col,rose)
        else:
            plane((71,115),(89,116,103,123),(114,143),(102,133,84,125),(81,80,101),dark)
            path((63,118),[(82,118,96,126,107,143)],(181,160,145),1,1.2)
            for sign in (-1,1):
                cx=165;tx=lambda u:cx+sign*u
                for offset in (0,5,10):
                    path((tx(9),189-offset*.3),[(tx(18),189-offset*.15,tx(33),179-offset,tx(36),170-offset)],(251,214,140),metal,1.15)
                path((tx(6),209),[(tx(16),223),(tx(24),211)],(136,97,66),metal,1.5)
    elif name=='pyro_f':
        if not coat:
            for cx in (101,229):iris(cx,165,17,15,(55,75,110),(157,195,221))
            for start,ctl,tip,back,col in [((146,23),(126,41,109,79),(105,117),(115,83,129,52),(163,177,203)),
                                       ((184,26),(190,62,187,117),(163,146),(181,115,183,74),(175,181,211)),
                                       ((222,35),(243,59,258,90),(261,118),(254,92,234,61),(241,242,248))]:
                plane(start,ctl,tip,back,col,pale)
            for cx in (40,288):
                path((cx-11,81),[(cx-3,77),(cx+1,65),(cx+5,77),(cx+13,82),(cx+3,83),(cx-2,92),(cx-3,84),(cx-11,81)],(139,159,184),neutral,1.25)
        else:
            for start,seg in [((127,191),[(133,217,150,229,169,237)]),((205,191),[(201,213,189,226,173,238)]),
                              ((126,198),[(134,220,149,232,160,235)]),((209,198),[(203,219,187,232,182,234)])]:
                path(start,seg,(199,213,227),1,1.2)
            plane((149,253),(147,271,141,291),(131,308),(143,292,153,269),(107,149,192),blue)
            path((175,247),[(185,244,195,243,204,248)],(211,225,237),1,1.5)
    elif name=='polearm_z':
        if not coat:
            for cx in (102,227):iris(cx,163,15,6.5,(62,66,66),(142,153,124))
            for start,ctl,tip,back,col in [((147,31),(109,40,71,68),(51,101),(78,71,115,47),(77,55,87)),
                                       ((175,29),(164,62,165,91),(173,113),(167,91,172,62),(81,59,93)),
                                       ((212,36),(238,55,259,75),(273,105),(264,78,247,60),(91,65,102))]:
                plane(start,ctl,tip,back,col,dark)
            path((69,247),[(89,258,126,267,149,284)],(241,207,142),metal,1.5)
        else:
            for cx,cy,rx,ry in [(135,268,6.7,9.3),(198,265,5.4,7.4),(199,283,5.8,7.1)]:
                t=np.linspace(0,2*np.pi,56); ring=np.column_stack((cx+rx*np.cos(t),cy+ry*np.sin(t)))
                c.path(ring*scale,(67,125,111),round(3.4*scale))
                c.path(ring[27:51]*scale,(144,216,177),round(2.1*scale))
                path((cx-rx+.5,cy-1),[(cx-rx*.9,cy-ry*.64,cx-rx*.5,cy-ry*.85,cx,cy-ry)],(211,230,193),1,1)
            for cy in (53,72,91):
                path((152,cy),[(162,cy-1),(178,cy)],(249,211,143),metal,1.65)
            for a,seg in [((56,34),[(65,62,73,68,91,78)]),((270,35),[(262,58,254,68,242,75)])]:
                path(a,seg,(236,203,145),metal,1.8)
    else:
        raise ValueError('Missing portrait signature '+name)
