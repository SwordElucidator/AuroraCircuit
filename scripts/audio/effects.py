"""Build a single lossless cue bank of original layered combat sounds."""
import json
import wave

import numpy as np

from music import OUT, RATE, TAU, band_noise, timebase


class Cue:
    def __init__(self, duration, seed):
        self.t = timebase(duration)
        self.samples = np.zeros(len(self.t))
        self.seed = seed

    def mix(self, signal, delay, gain):
        start = round(delay*RATE)
        size = min(len(signal), len(self.samples)-start)
        self.samples[start:start+size] += gain*signal[:size]

    def sweep(self, lo, hi, dur, gain, delay=0, attack=.003, grit=0, sustain=0):
        t = timebase(dur)
        phase = TAU*np.cumsum(lo*(hi/lo)**(t/dur))/RATE
        carrier = np.sin(phase+grit*np.sin(phase*1.51)*np.exp(-4*t/dur))
        envelope = np.minimum(1,t/attack) * (1-t/dur)**(2.2-1.8*sustain)
        self.mix(carrier*envelope, delay, gain)

    def air(self, lo, hi, dur, gain, delay=0, attack=.002, rough=0):
        t = timebase(dur)
        self.seed += 1
        noise = band_noise(t,lo,hi,self.seed)
        envelope = np.minimum(1,t/attack)*(1-t/dur)**1.7
        texture = 1-rough*(.5+.5*np.sin(TAU*(26*t+19*t*t)))**2
        self.mix(noise*envelope*texture, delay, gain)

    def ring(self, root, dur, gain, delay=0, ratios=(1,1.49,2.57)):
        for i,ratio in enumerate(ratios):
            self.sweep(root*ratio,root*ratio*.975,dur/(1+i*.23),
                       gain/(1+i*.75),delay,attack=.003)


def create(name, seed):
    seconds = {"pressure":1.02,"blast":1.24,"ko":1.04,"beam":1.70,
               "form":.74,"awaken":.85,"respawn":.68,"shock":.67}
    c = Cue(seconds.get(name,.50),seed)
    if name in ("energy","crystal","petal","lance","vulcan","sniper","rocket"):
        root = {"energy":920,"crystal":1630,"petal":808,"lance":510,
                "vulcan":220,"sniper":1480,"rocket":155}[name]
        big = name in ("rocket","sniper")
        c.sweep(root,root*(.15 if big else .39),.15 if not big else .30,.71,grit=.9)
        c.sweep(220 if big else 310,42 if big else 112,.18 if big else .075,.69)
        c.air(1300,8500,.12 if big else .043,.28)
        if name in ("petal","crystal"):
            c.ring(root*1.5,.26,.26,.023,ratios=(1,1.254,1.88))
        if name == "lance":
            c.ring(730,.16,.25,.011)
        if name == "vulcan":
            c.air(430,3200,.06,.58)
        if name == "sniper":
            c.air(260,3300,.22,.44,.025)
            c.sweep(2100,560,.17,.20,.034)
        if name == "rocket":
            c.air(160,4100,.42,.65,.033,attack=.032,rough=.44)
    elif name == "funnel":
        for i in range(3):
            c.sweep(540+i*170,990+i*230,.11,.48,.055*i,grit=.65)
        c.air(990,6000,.21,.18,attack=.024)
    elif name == "beam":
        c.sweep(1380,350,.17,.60,grit=2)
        c.sweep(173,98,1.60,.55,attack=.04,grit=1.7,sustain=.94)
        c.sweep(315,218,1.50,.26,.03,attack=.08,grit=.87,sustain=.9)
        c.air(430,3400,1.63,.48,attack=.035,rough=.75)
        c.air(2600,7900,.21,.50)
    elif name in ("swish","whip","thrust"):
        fast = name == "whip"
        c.air(700,6400,.21,.72,attack=.068)
        c.air(210,2600,.29,.50,.045,attack=.08)
        c.sweep(350,83,.22,.32,.025,attack=.045)
        if fast:
            c.air(2200,11000,.065,.74,.086)
        if name == "thrust":
            c.sweep(182,76,.32,.69,grit=1.4)
    elif name in ("metal","punch","heavy","shot_hit","armor","counter"):
        weight = {"shot_hit":.65,"armor":.47,"metal":.88,"punch":1.05,"counter":1.0,"heavy":1.2}[name]
        c.sweep(170*weight,49,.21*weight,.82,grit=.42)
        c.air(660,6000,.115*weight,.80)
        c.air(170,1500,.23*weight,.48,.015)
        if name in ("metal","armor","counter"):
            c.ring(1380 if name=="armor" else 980,.29,.48,.004)
        if name in ("heavy","counter"):
            c.air(1700,6500,.14,.35,.047)
            c.sweep(98,42,.35,.58,.04)
        if name == "counter":
            c.ring(1560,.28,.34,.075,ratios=(1,1.5))
    elif name in ("boost","step","jump","warp"):
        root = {"boost":118,"step":270,"jump":190,"warp":570}[name]
        dur = {"boost":.43,"step":.15,"jump":.32,"warp":.29}[name]
        c.sweep(root,root*2.75,dur,.48,attack=.021,grit=1.85)
        c.air(210,5100,dur,.80,attack=dur*.18,rough=.45)
        c.air(1300,7500,dur*.35,.23,delay=dur*.47)
        if name=="warp":
            c.sweep(1380,260,.12,.57,.10,grit=1.4)
    elif name in ("pressure","blast","shock","ko"):
        pressure = name=="pressure"
        dur = len(c.t)/RATE
        offset = .066 if pressure else .008
        if pressure:
            # An intake, staff contact, then the wide, descending pulse.
            c.air(340,4200,.082,.58,attack=.068)
            c.ring(540,.32,.42,delay=offset)
        c.sweep(146,39,dur*.72,1.08,offset,grit=.55)
        c.sweep(310,74,dur*.48,.40,offset+.009,grit=1.16)
        c.air(90,1700,dur*.88,.78,offset,attack=.015,rough=.52)
        c.air(1600,7100,.18,.56,offset)
        if pressure:
            c.sweep(81,51,.53,.58,.30,attack=.07)
            c.ring(209,.55,.21,.105,ratios=(1,1.51,2.02))
        if name in ("blast","ko"):
            for i,d in enumerate((.13,.25,.43)):
                c.air(160+i*110,3200-i*360,.38,.58-i*.095,d,attack=.01,rough=.7)
                c.sweep(104-i*11,39,.31,.46,d)
    elif name in ("awaken","respawn","form","guard"):
        tones = {"awaken":[220,330,440,660],"respawn":[392,494,587,784],
                 "form":[147,220,294,440],"guard":[330,495]}[name]
        for i,root in enumerate(tones):
            c.ring(root,.31,.41,i*.068,ratios=(1,2.003))
        c.air(530,4900,.34,.35,attack=.135)
        if name == "form":
            for d in (.02,.23,.41):
                c.air(240,2700,.10,.58,d)
                c.sweep(200,64,.10,.40,d)
    elif name=="land":
        c.sweep(128,53,.12,.61)
        c.air(360,2500,.095,.48)
    else:
        raise ValueError(name)
    out = np.tanh(c.samples*1.35)
    active = np.flatnonzero(np.abs(out)>.001)
    out = out[:min(len(out),active[-1]+1+round(RATE*.006))]
    out[-96:] *= np.linspace(1,0,96)
    return (.91*out / max(.8,np.max(np.abs(out)))*32767).astype("<i2")


if __name__ == "__main__":
    names = ("energy crystal petal lance vulcan sniper rocket funnel beam swish whip thrust "
             "metal punch heavy shot_hit armor counter boost step jump warp pressure blast "
             "shock ko awaken respawn form guard land").split()
    OUT.mkdir(parents=True,exist_ok=True)
    index = {}
    cursor = 0
    with wave.open(str(OUT/"combat.wav"),"wb") as bank:
        bank.setparams((1,2,RATE,0,"NONE","not compressed"))
        for i,name in enumerate(names):
            pcm = create(name,405+i*4)
            index[name] = [cursor/RATE, len(pcm)/RATE]
            bank.writeframes(pcm.tobytes())
            gap = RATE//40
            bank.writeframes(bytes(2*gap))
            cursor += len(pcm)+gap
    (OUT/"combat.json").write_text(json.dumps(index,indent=2)+"\n")
