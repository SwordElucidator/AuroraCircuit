"""Record or master the Japanese arcade Navi using the shared voice QC pipeline."""
import argparse
from roster_studio import master_mp3
from voice_takes import ROOT, SPECS, target

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action",choices=("voices","master"))
    args = parser.parse_args()
    if args.action == "voices":
        from voice_qc import main
        main(["operator"])
    else:
        master_mp3(ROOT/"assets/audio/operator", [(cue,target("operator",cue),True)
                                                  for cue in SPECS["operator"]["lines"]])
