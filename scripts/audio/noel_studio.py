"""Record Noel's selected Japanese voice and rebuild her synthesized weapon foley."""
import json
from pathlib import Path
import subprocess

import numpy as np

from studio import MASTERS
from voice_takes import record_selected

here = Path(__file__).resolve().parent

def foley():
    directory=MASTERS/'roster/noel';directory.mkdir(parents=True,exist_ok=True)
    sounds=json.loads((here/'weapon-foley.json').read_text())['noel']
    rng=np.random.default_rng(91)
    for name,(duration,_) in sounds.items():
        rate=48000
        t=np.arange(round(rate*duration))/rate
        def chirp(f,df):
            return np.sin(2*np.pi*(f*t+df*t*t/2))
        pulse=np.exp(-18*t)
        noise=rng.normal(0,.16,len(t))
        if name=='fx_shot': signal=chirp(1800,-3900)*np.exp(-11*t)+noise*pulse
        elif name=='fx_hit': signal=noise*5*pulse+(.5*chirp(683,-320)+.38*chirp(1493,0))*np.exp(-15*t)
        elif name=='fx_swing': signal=(chirp(244,600)+.35*chirp(498,1100))*(.6+.4*chirp(23,48))*np.sin(np.pi*t/duration)
        elif name=='fx_phase': signal=(chirp(840,1900)+chirp(848,-720))*(.7+.3*chirp(25,-20))*np.exp(-5*t)
        else:
            gate=np.maximum(t-.12,0)
            signal=chirp(420,3100)*np.exp(-24*t)+np.where(t>.12,(chirp(320,-300)+noise*3)*np.exp(-6*gate),0)
            signal+=.43*np.roll(signal,int(.021*rate))
        signal*=np.minimum(1,t/.001)*np.minimum(1,(duration-t)/.035)
        pcm=np.float32(.8*signal/max(abs(signal)))
        subprocess.run(['ffmpeg','-v','error','-y','-f','f32le','-ar',str(rate),'-ac','1','-i','-','-b:a','160k',directory/(name+'.mp3')],input=pcm.tobytes(),check=True)

if __name__ == "__main__":
    foley()
    record_selected("noel")
