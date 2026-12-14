"""Extract the actual inks and recessed faces from STEP for 1:1 marking."""
import sys
from pathlib import Path
import cadquery as cq
from tab import ENGRAVE, INSCRIPTION, W, H, LENS_W, LENS_H, DEPTH, WORDMARK, WORDMARK_Y

out = Path(sys.argv[1]).resolve()
shapes = cq.importers.importStep(str(out / "TAB-01.step")).solids().vals()
assert all(s.isValid() for s in shapes)
print("STEP solids",len(shapes))

def artwork(side, width, height, words, color, faces, x_sign=1):
    # Origin at top left, as viewed from outside the named panel.
    svg = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}mm" height="{height}mm" viewBox="0 0 {width} {height}">',
           f'<title>{side} artwork • 1:1 mm • {words}</title>']
    areas=[]
    for face in faces:
        paths=[]
        for wire in face.Wires():
            pts,_=wire.sample(.002)
            coords = [f"{width/2+x_sign*p.x:.4f},{height/2-p.y:.4f}" for p in pts]
            paths.append("M"+" L".join(coords)+" Z")
        svg.append(f'<path fill="{color}" fill-rule="evenodd" d="' + " ".join(paths) + '"/>')
        areas.append(face.Area())
    print(side, len(areas), "faces", round(sum(areas),3), "mm2")
    assert len(areas) >= len(words.replace(" ", "").replace("/", ""))
    (out / f"{side}-mark.svg").write_text("\n".join(svg+['</svg>']),encoding="utf-8")

rear = next(s for s in shapes if abs(s.BoundingBox().xlen - (W-6)) < .01 and
            abs(s.BoundingBox().ylen - (H-6)) < .01)

def flat_at(face, z):
    box = face.BoundingBox()
    return abs(box.zmin-z) < 1e-4 and box.zlen < 1e-4

artwork("Rear", W-6, H-6, " / ".join(line[0] for line in INSCRIPTION), "#27292c",
        [f for f in rear.Faces() if f.BoundingBox().ymax < -46 and flat_at(f, ENGRAVE)], -1)
# Ink counters share the same depth. Only pull named silver letters from the assembly.
doc = cq.Assembly.load(str(out / "TAB-01.step"))
letters = [obj.obj for name,obj in doc.objects.items() if "G5_Wordmark_" in name and obj.obj is not None]
assert len(letters) == len(WORDMARK.replace(" ", ""))
front = [f for s in letters for f in s.Faces() if flat_at(f, DEPTH-1.)]
assert all(abs(f.Center().y - WORDMARK_Y) < 2 for f in front)
artwork("Front", LENS_W, LENS_H, WORDMARK, "#b6b8ba", front)
