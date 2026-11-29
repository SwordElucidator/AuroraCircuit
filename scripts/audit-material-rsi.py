"""Compare identical display-space samples on locked 1600 x 900 lossless frames."""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

root = Path(__file__).resolve().parents[1] / "media/rsi-material"
candidate = root / sys.argv[1]
# Polygons are annotated on a 720 x 405 proof. They cover visible surfaces and
# stay off background, eyelids, the hood and emissive chassis lenses.
regions = {
    "selene-hair": ("hair", [[(330,161),(356,138),(373,132),(405,155),(422,178),(417,188),(381,193),(350,180),(325,181)]]),
    "yura": ("hair", [[(298,92),(321,66),(349,69),(384,81),(409,112),(411,141),(371,145),(350,179),(317,161),(297,134)]]),
    "melody": ("hair", [[(350,92),(373,78),(403,88),(431,115),(443,155),(427,184),(394,179),(355,165),(324,174),(327,138)]]),
    "angel": ("ceramic", [[(332,69),(352,64),(371,72),(382,91),(384,110),(370,106),(357,87),(335,82)],
                          [(313,166),(328,153),(366,155),(400,170),(401,190),(384,198),(357,181),(321,181),(296,191)],
                          [(471,117),(491,66),(526,20),(507,79),(478,139)],
                          [(230,48),(252,70),(273,119),(269,136),(243,116)]]),
    "rin": ("cheek", [[(329,225),(348,221),(383,225),(397,218),(398,234),(373,260),(355,262),(334,244)]]),
    "yura-cheek": ("cheek", [[(349,220),(368,214),(392,203),(408,206),(402,228),(376,247),(358,239)]]),
    "melody-cheek": ("cheek", [[(329,200),(350,203),(373,215),(372,233),(354,239),(335,229)]]),
    "selene-hair-gem": ("crystal", [[(344,328),(359,320),(380,328),(366,341),(357,343)]]),
    "rin-iris": ("iris", [[(306,198),(313,195),(327,199),(328,207),(319,210),(309,207)],
                           [(394,197),(404,194),(412,195),(411,205),(400,208),(393,204)]]),
    "kaiden": ("jacket", [[(275,132),(316,127),(320,148),(299,155),(299,187),(283,193),(265,180)],
                           [(415,129),(442,128),(456,148),(465,174),(496,221),(482,239),(453,202),(436,184),(420,179)],
                           [(313,249),(394,244),(395,315),(316,316)],
                           [(324,163),(397,163),(395,231),(323,231)]]),
    "kaiden-trim": ("circuit", [[(278,150),(323,142),(309,185),(316,255),(308,295),(272,380),(250,389),(284,287)],
                                 [(420,145),(459,125),(461,157),(516,247),(509,262),(493,251),(447,186)]]),
}
D65 = np.array([.95047, 1., 1.08883])
xyz = np.array([[.4124564,.3575761,.1804375],[.2126729,.7151522,.072175],[.0193339,.119192,.9503041]])


def linear(rgb):
    x = rgb / 255.
    return np.where(x <= .04045, x/12.92, ((x+.055)/1.055)**2.4)


def lab(rgb):
    xyz_d65 = linear(rgb) @ xyz.T / D65
    delta = 6/29
    f = np.where(xyz_d65 > delta**3, np.cbrt(xyz_d65), xyz_d65/(3*delta**2)+4/29)
    return np.column_stack((116*f[:,1]-16, 500*(f[:,0]-f[:,1]), 200*(f[:,1]-f[:,2])))


def roi_stats(key, kind, polys):
    key = {"selene-hair-gem":"selene-hair"}.get(key,key)
    shot = key if (root / "before" / (key+".png")).exists() else key.split("-")[0]
    arrays = [np.asarray(Image.open(folder / (shot+".png")).convert("RGB"), dtype=float)
              for folder in [root / "before", candidate]]
    h,w = arrays[0].shape[:2]
    mask = Image.new("1", (w,h))
    for poly in polys:
        ImageDraw.Draw(mask).polygon([(round(x*w/720),round(y*h/405)) for x,y in poly],fill=1)
    pixels = np.asarray(mask)
    if kind == "circuit":
        r,g,b = arrays[0].transpose(2,0,1)
        pixels = pixels & (g-r>36) & (b-r>32) & (g>105)
    before,after = [a[pixels] for a in arrays]
    def measure(rgb):
        y = linear(rgb) @ xyz[1]
        lo,hi = np.percentile(y,[10,90])
        return {"all250_pct":100*np.mean(rgb.min(axis=1)>=250), "any250_pct":100*np.mean(rgb.max(axis=1)>=250),
                "luma_p10":lo, "luma_p90":hi, "luma_median":np.median(y), "luma_mean":y.mean(),
                "michelson_10_90":(hi-lo)/(hi+lo)}
    delta = lab(after)-lab(before)
    return {"kind":kind, "pixels":len(before), "before":measure(before), "after":measure(after),
            "mean_da":delta[:,1].mean(),"mean_db":delta[:,2].mean(),
            "p95_dE76":np.percentile(np.linalg.norm(delta,axis=1),95),
            "max_rgb_delta":np.abs(after-before).max()}


def check_frames():
    def frames(folder):
        rows = json.loads((folder / "frames.json").read_text())
        if (candidate/"extra-frames.json").exists():
            rows.extend(json.loads((folder/"extra-frames.json").read_text()))
        return {(r["name"],r["legacy"]):r for r in rows}
    old,new = frames(root/"before"),frames(candidate)
    assert old.keys()==new.keys(), "capture set changed"
    for k,r in old.items():
        for field in ["camera","sun","pose","actor","action","lights","tick","size"]:
            assert r[field]==new[k][field], (k,field)
        assert new[k]["draws"]==r["draws"], (k,"draw count")
        for field in ["glError","failed"]:
            assert new[k][field]==0, (k,field)


if __name__ == "__main__":
    check_frames()
    if candidate.name=="final":
        eight = root/"gl1-eight"
        linked = json.loads((eight/"frames.json").read_text())
        equivalence = {}
        for r in linked:
            if r["attributeLimit"]!=8:
                continue
            assert not r["webgl2"] and r["maxGarmentAttributes"]<=8 and r["glError"]==r["failed"]==0
            name = "rin-hit8" if r["hurt"] else r["name"]
            reference = eight/"rin-hit16.png" if r["hurt"] else candidate/(name+"-gl1.png")
            def rgb8(path):
                return np.asarray(Image.open(path).convert("RGB"),dtype=np.int16)
            delta = np.abs(rgb8(reference)-rgb8(eight/(name+".png"))).max(axis=2)
            equivalence[name] = {"pixels_changed":int(np.sum(delta>0)), "max_rgb":int(delta.max()),
                                 "pixels_over_2":int(np.sum(delta>2))}
        (eight/"pixel-equivalence.json").write_text(json.dumps(equivalence,indent=2)+"\n")
        control = root / "point-control"
        ref = {r["name"]:r for r in json.loads((candidate/"frames.json").read_text()) if not r["legacy"]}
        response = {}
        for r in json.loads((control/"frames.json").read_text()):
            name = r["name"]
            for field in ["camera","sun","pose","actor","lights","tick","size","draws"]:
                assert r[field]==ref[name][field], (name,field)
            def pixels(folder):
                return np.asarray(Image.open(folder/(name+".png")).convert("RGB"),dtype=np.int16)
            delta = (pixels(candidate)-pixels(control)).max(axis=2)
            response[name] = {"pixels_over_2":int(np.sum(delta>2)), "max_channel_gain":int(delta.max())}
        (candidate/"combat-specular.json").write_text(json.dumps(response,indent=2)+"\n")
    results = {k:roi_stats(k,*v) for k,v in regions.items()}
    (candidate / "surface-metrics.json").write_text(json.dumps(results,indent=2)+"\n")
    for key,r in results.items():
        print(key,r["pixels"],*(round(r[k]["luma_mean"],4) for k in ["before","after"]),
              round(r["mean_da"],3),round(r["mean_db"],3),round(r["p95_dE76"],3))
