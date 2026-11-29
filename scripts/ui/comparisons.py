"""Pair matching game captures by screen, without cropping their native aspect ratio."""
from pathlib import Path
import argparse
from PIL import Image, ImageDraw, ImageFont, ImageOps

ROOT = Path(__file__).resolve().parents[2] / 'media/rsi-ui'
GROUPS = {
    'menus': ['home','format','fighter-selene','fighter-lily','opponent-2v2','difficulty','stage',
              'versus-2v2','result-victory','settings','move-sheet','music','online','private-room','lobby'],
    'battle': ['sortie','hud-1v1','hud-2v2-tactics','burst-cutin','finish-overlay','pause','split-2p','split-4p'],
    'mobile': ['touch-portrait','touch-landscape'],
}


def pair(group, stage):
    names = GROUPS[group]
    width = 720 if group != 'mobile' else 560
    sheets = []
    font = ImageFont.load_default(size=18)
    for name in names:
        shots = [Image.open(ROOT / s / (name + '.jpg')).convert('RGB') for s in ['before', stage]]
        height = min(680, round(width * shots[0].height / shots[0].width))
        row = Image.new('RGB', (width*2+18, height+39), '#131c27')
        draw = ImageDraw.Draw(row)
        for side, shot in enumerate(shots):
            x = side*(width+6)+6
            resized = ImageOps.contain(shot, (width,height), Image.Resampling.LANCZOS)
            row.paste(resized,(x+(width-resized.width)//2,34))
            draw.text((x+4,7), name.replace('-',' ').upper() + '   /   ' + ['BEFORE', stage.upper()][side],
                      font=font, fill=['#a9b6c4','#8ff1ec'][side])
        sheets.append(row)
    sheet = Image.new('RGB', (sheets[0].width,sum(row.height for row in sheets)))
    y = 0
    for row in sheets:
        sheet.paste(row,(0,y))
        y += row.height
    prefix = 'comparison-r1-' if stage=='round1' else 'comparison-'
    sheet.save(ROOT / (prefix+group+'.webp'), quality=88, method=5)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('stage',choices=['round1','final'])
    stage = parser.parse_args().stage
    for group in GROUPS:
        pair(group,stage)
