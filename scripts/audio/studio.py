"""Produce original masters through ElevenLabs. Run with one or more track/cue IDs.
A successful generation is cached before mastering. Re-running reuses the paid take.
"""
import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request

ROOT = Path(__file__).resolve().parents[2]
MASTERS = ROOT / ".audio-masters"
API = "https://api.elevenlabs.io/v1/"
MUSIC_DIRECTION = (
    "An original, immaculately produced contemporary Japanese electronic pop record for an aerial "
    "duel game. Full bandwidth, expressive human phrasing and performance dynamics. Begin IN tempo "
    "with the identifying hook and a strong downbeat, move through a contrasting verse and a "
    "harmonically lifting prechorus into a new, memorable eight-bar chorus. Maintain the pulse to "
    "the final bar for an in-game edit. Deep controlled bass, transient-rich real drum layers, "
    "wide double-tracked instruments, clear centre for game effects. Avoid retro gaming, "
    "chiptune, lo-fi, square-wave leads, MIDI demo sounds, dramatic trailer booms and long intros. "
)
# Duration in seconds, instrumental, instrumentation and original melodic/lyric brief.
TRACKS = {
    "menu": (47, False, "Title / blue-hour hangar. 122 BPM, Japanese city-pop meets French-touch house, muted clean rhythm guitar, Rhodes ninths, fretless bass slides, intimate Japanese alto. Original refrain: 「まだ見ぬ空に　灯りをともす」. Poised, warm, an invitation to fly."),
    "solar_kiln": (56, False, "166 BPM Japanese electro-rock single. Live kit with syncopated double kick, palm-muted low guitars on the left answering wide synthesizer chords, modern Japanese female rock vocal, stacked harmonies only at the lift. Original chorus lyric: 「火花を越えて　この空をひらけ」. Let the bass and drums carry the verse. Big open-string chorus."),
    "lunar_velodrome": (56, False, "176 BPM racing Japanese dance-rock. Motoric live drum and bass break, clipped octave bass guitar, bright overdriven guitar and layered synth strings. Energetic Japanese male tenor, small gang backing harmonies on the last phrase. Original refrain: 「月を追い越せ　もう一度」. Huge melodic release, brisk and confident."),
}
# Isolated one-shots. Durations include the natural release before the source is trimmed.
CUES = {
    "energy": (.65, "Precision sci-fi pulse rifle, single tightly focused ion discharge, pneumatic bolt click into a short descending charged-air crack."),
    "crystal": (.70, "A single ice lance fires. Sharp frosted snap at the muzzle, tearing air, two delicate resonant glass partials scattering outward."),
    "petal": (.70, "One blossoming plasma dart. Silky initial gas spit, glassy bright body, a short airy petal-like flutter."),
    "lance": (.75, "Single sci-fi spear gun discharge, dense piston snap with a brass barrel ring, focused descending jet hiss."),
    "vulcan": (.50, "One compact mech autocannon round. Short dry mechanical clack and punchy powder report, absolutely one bullet, very fast decay."),
    "sniper": (1.1, "Single high-energy railgun, instant tight steel crack, sonic rip and a receding turbulent air tail. Precise, authoritative."),
    "rocket": (.86, "Missile leaving launch tube, propellant ignition thump followed by a sweeping motor hiss moving away. Launch only."),
    "funnel": (.78, "Small remote weapon pods deploying, paired servo locks, turbine spooling and a short bright electronic confirmation. No shots."),
    "beam": (1.85, "Heavy continuous beam cannon. Instant electric ignition, then steady textured sustained plasma roar with fluttering high current over a big low hum."),
    "swish": (.55, "Fast long sword swung through empty air, rising close fabric and air displacement, sharply focused blade hiss, no contact."),
    "whip": (.55, "A single thin metal ribbon whip uncoils in a circle and snaps tight at its apex, fluid whip-crack and short air trail."),
    "thrust": (.75, "Massive mechanical spear rush through air, pneumatic shove, fast narrowing air tunnel, metallic forward lunge. No impact."),
    "metal": (.80, "A decisive katana strike landing on armored steel. Hard initial crack, flinty high scrape across the plate and a tight resonant clang."),
    "punch": (.68, "Armored powered fist hits heavy composite plating. Close mechanical crunch layered over a blunt low thump, brief chassis resonance."),
    "heavy": (1.05, "Devastating finishing melee blow into a heavy machine. Single sharp contact, deep chassis buckle and sub slam, scattered hot metal fragment tail."),
    "shot_hit": (.62, "A single plasma round hitting armor. Brittle transient, quick sizzling splash and compact body thump; an immediately readable hit."),
    "armor": (.55, "A projectile glances off reinforced armor. Tight high ricochet, little energy loss in the plate, dry brushed metal tick."),
    "counter": (.85, "Perfect parry and riposte accent. Sword clang meeting spear edge, instantly followed by a pitched metal ring and short heavy recoil."),
    "boost": (.82, "Mecha thruster bursting on. Igniter snaps, turbine rapidly winds under a wide forceful jet of air, the exhaust tapers smoothly."),
    "step": (.50, "Short lateral dash vernier. Focused pneumatic whip past the ear, spool chirp and tight cut-off. Nimble and dry."),
    "jump": (.59, "Short upward vernier jet kick, rising air pressure and aspirated turbine spin, lighter than a full dash."),
    "warp": (.72, "Fast displacement blink, space pinches inward then releases on the far side, sharp reversed air and crystalline electrical snap."),
    "pressure": (1.18, "Spear butt slams the floor and an invisible pressure sphere erupts. Dry metal-on-stone attack at once, deep sub displacement, outward rolling turbulent ring and low vibrating aftershock."),
    "blast": (1.62, "One huge stylized plasma warhead detonation. Bright tearing onset and a broad blast front, heavy body, swirling debris and receding rolling low end."),
    "shock": (.85, "Localized energy shockwave, percussive compressed air burst, widening pressure ring and granular metallic decay."),
    "ko": (1.22, "Mechanical core rupturing on defeat. A decisive explosive crack, collapsing metallic frame and a fading pitched-down turbine."),
    "awaken": (1.0, "Power limiter disengaging. A sharp unlock, a rising harmonic charge and one full-bodied energy release; a clear triumphant ability cue."),
    "respawn": (.85, "A machine rematerializes. Smooth layered field formation, sparkling high confirmation and a single grounded servo click."),
    "form": (1.0, "Compact battle armor assembling around a pilot, crisp staggered panel locks and final power core ignition. Precise mechanical choreography."),
    "guard": (.60, "A spear guard raised into position. Tight ratchet lock, one tempered metallic ring, restrained expectant resonance."),
    "land": (.53, "Lightweight combat suit touches down on a hard deck. Compact heel impact, actuator compression and very short gear rattle."),
    "whip_hit": (.58, "A braided metal whip connects with armor. Instant dry lash crack, bright flecks of steel and a compact heavy contact. One hit."),
    "wall_hit": (.53, "Small energy round hitting concrete cover. A muted dry chip and a few tiny grit particles. No metal ring."),
    "ui_focus": (.50, "One premium arcade menu cursor detent. A subtle tactile glass-and-switch tick, very short, soft, no pitched melody."),
    "ui_select": (.58, "Selection confirmed on a precision cockpit panel. Tactile mechanical latch plus a warm short glass overtone, clear and restrained."),
    "sortie": (.92, "Cockpit launch clearance. Crisp stereo relay closing and a brief rising harmonic turbine swell that resolves cleanly."),
}


def api_key():
    value = os.environ.get("ELEVENLABS_API_KEY")
    if not value and sys.platform == "darwin":
        value = subprocess.check_output(["security","find-generic-password","-a","exvsx",
                                         "-s","exvsx.elevenlabs","-w"], text=True).strip()
    if not value:
        raise SystemExit("Configure ELEVENLABS_API_KEY for the offline production tool.")
    return value


def generate(name, key):
    folder = MASTERS / ("music" if name in TRACKS else "sfx")
    folder.mkdir(exist_ok=True, parents=True)
    target = folder / (name+".mp3")
    if target.exists():
        print(name, "cached", flush=True)
        return
    if name in TRACKS:
        sec, instrumental, brief = TRACKS[name]
        endpoint = "music"
        payload = dict(model_id="music_v2", music_length_ms=sec*1000, force_instrumental=instrumental,
                       prompt=MUSIC_DIRECTION+brief)
    else:
        sec, brief = CUES[name]
        endpoint = "sound-generation"
        payload = dict(model_id="eleven_text_to_sound_v2", duration_seconds=sec,prompt_influence=.52,
                       text=brief+" One isolated original game sound. Close-miked, clear transient, controlled bass, clean tail, no music or dialogue.")
    req = urllib.request.Request(API+endpoint, data=json.dumps(payload).encode(),
                                 headers={"xi-api-key":key, "Content-Type":"application/json"})
    print("Rendering", name, flush=True)
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=300) as response, tempfile.NamedTemporaryFile(dir=folder,delete=False) as raw:
                tmp = Path(raw.name)
                try:
                    shutil.copyfileobj(response,raw)
                    raw.flush()
                    subprocess.run(["ffmpeg","-v","error","-xerror","-i",str(tmp),"-f","null","-"], check=True)
                    tmp.replace(target)
                finally:
                    tmp.unlink(missing_ok=True)
                print(name, "ready", target.stat().st_size, "bytes; credits", response.headers.get("character-cost","unreported"), flush=True)
                return
        except urllib.error.HTTPError as error:
            detail = error.read().decode(errors="replace").replace(key,"[redacted]")[:500]
            if error.code == 429 and attempt < 2:
                time.sleep(min(45, 5*(attempt+1)))
                continue
            raise SystemExit(f"{name} HTTP {error.code}: {detail}") from None


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("items", nargs="+", choices=[*TRACKS,*CUES,"music","sfx"])
    args = parser.parse_args()
    names = []
    for item in args.items:
        names.extend(TRACKS if item == "music" else CUES if item == "sfx" else [item])
    key = api_key()
    for item in dict.fromkeys(names):
        generate(item,key)
