"""Original plucked-string cues for Suzune, rendered into the battle SFX atlas."""
import numpy as np


def guitar_cues(rate):
    # MIDI notes in picking order. Consecutive strings on a chord do not attack together.
    phrases = {
        "guitar_pick": ([71], 0),
        "guitar_minor": ([52, 59, 64, 67, 71], .015),
        "guitar_harmonic": ([76, 83], .085),
        "guitar_mute": ([50, 57, 62], .008),
        "guitar_up": ([74, 69, 62], .018),
        "guitar_finish": ([55, 62, 67, 74], .023),
        "guitar_maj7": ([48, 55, 59, 64, 67], .023),
        "guitar_am7": ([45, 52, 55, 60, 64], .024),
        "guitar_dm7": ([50, 57, 60, 65], .022),
        "guitar_g6": ([43, 55, 59, 62, 64], .021),
    }
    rng = np.random.default_rng(45)
    for name, (notes, gap) in phrases.items():
        duration = .24 if name == "guitar_mute" else .82
        time = np.arange(round(rate * duration)) / rate
        track = np.zeros((len(time) + round(rate * gap * (len(notes)-1)), 2))
        for i, midi in enumerate(notes):
            hz = 440 * 2**((midi-69)/12)
            string = np.zeros(len(time))
            # A pluck near the bridge excites upper partials that decay before the fundamental.
            for h in range(1, min(24, int(rate/(2*hz)))):
                strength = np.sin(np.pi*h*.18) / h**1.55
                decay = (16 if name == "guitar_mute" else 3.6) + .87*h
                string += strength * np.sin(2*np.pi*time*hz*h*(1+.000012*h*h)) * np.exp(-decay*time)
            string += .04*rng.normal(size=len(time))*np.exp(-210*time)
            string *= np.minimum(1,time/.003)*np.minimum(1,(duration-time)/.06)
            start = round(rate*gap*i)
            track[start:start+len(time)] += string[:,None] * [1-.045*i,.8+.045*i]
        yield name, (.68*track/np.max(np.abs(track))*32767).astype("<i2")
