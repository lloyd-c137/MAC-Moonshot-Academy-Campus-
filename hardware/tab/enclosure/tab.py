"""MAC TAB 01 • rear-loaded wired e-paper enclosure. CAD units mm, +Y up, +Z front."""
from pathlib import Path
import argparse
import json
import math
import cadquery as cq

# Fit parameters. Reference glass is asymmetric, active area centred at world (0, 0).
W, H, R, DEPTH = 192., 132., 14., 20.2
GLASS_W, GLASS_H, GLASS_T = 170.2, 111.2, 1.2
AA_W, AA_H = 163.2, 97.92
GY = -(GLASS_H / 2 - 3.49 - AA_H / 2)
FLEX_X = -GLASS_W / 2 + 73.03 + 22.04 / 2
REAR = 2.6
ENGRAVE = .24
INSCRIPTION = [("Moonshot Academy Campus", 4.45, -51.0),
               ("Designed by L in Beijing", 3.15, -56.5)]
WORDMARK = INSCRIPTION[0][0]
WORDMARK_Y = -54.95
BOARD_X, BOARD_Y = -47., -25.8  # 54 x 70, conditional placement
USB_X, USB_Z = BOARD_X - 5., 8.35  # offset from photo, revise after measurement
SEAT = DEPTH - 2.6
GLASS_Z = SEAT - .3 - GLASS_T
CARRIER_Z = GLASS_Z - .35 - 1.5
FLEX_SLOT = 30.
REAR_SCREWS = [(x, y) for x in (-89.75, 89.75) for y in (-44., 44.)]
EARS = [(x, y) for x in (-88.85, 88.85) for y in (-28., 28.)]
HOOKS = [(-61., 34.), (61., 34.)]
FIXINGS = [(x, y) for x in (-49., 49.) for y in (-27., 27.)]
LENS_W, LENS_H = W - 11.6, H - 11.6

def rounded(w, h, z, d, r, x=0, y=0):
    part = cq.Workplane("XY").box(w, h, d, centered=(True, True, False))
    if r:
        part = part.edges("|Z").fillet(r)
    return part.translate((x, y, z))

def cyl(x, y, r, z, d):
    return cq.Workplane("XY", origin=(x, y, z)).circle(r).extrude(d)

def at(points, r, z, d):
    return cq.Workplane("XY", origin=(0, 0, z)).pushPoints(points).circle(r).extrude(d)

def side_slot(w, h, depth, y, x=USB_X, z=USB_Z):
    return cq.Workplane("XZ", origin=(x, y, z)).slot2D(w, h).extrude(depth)

def enclosure():
    # Two different rolled radii give a crisp light line on top and a softer rear.
    frame = rounded(W, H, REAR, DEPTH-REAR, R)
    frame = frame.faces(">Z").edges().fillet(1.75).faces("<Z").edges().fillet(2.7)
    frame = frame.cut(rounded(174., 123., -1., SEAT+1., 4.4, y=-.8))
    frame = frame.cut(rounded(AA_W+2.2, AA_H+2.2, SEAT-.1, 5, 2.4))
    frame = frame.cut(rounded(LENS_W+.6, LENS_H+.6, DEPTH-1.2, 2, R-5.5))
    frame = frame.faces(">Z").edges().filter(
        lambda e: e.geomType() == "LINE" and abs(e.Center().y - (LENS_H+.6)/2) < .01
    ).chamfer(.24)
    # Through access to the cable plug, rounded at both ends.
    frame = frame.cut(side_slot(14.4, 7.4, 12, -58))
    frame = frame.cut(rounded(30., 7, 8., SEAT-8, 1.3, FLEX_X, -60.65))
    frame = frame.cut(at(REAR_SCREWS, 1., REAR-.2, 7.8))
    carrier = rounded(172.6, 113.6, CARRIER_Z, 1.5, 3, y=GY)
    for x, y in EARS:
        sign = 1 if x > 0 else -1
        frame = frame.cut(rounded(9.6, 7.8, 0, CARRIER_Z+1.5, 3.4, sign*87.6, y))
        carrier = carrier.union(rounded(9., 7., CARRIER_Z, 1.5, 3.1, sign*87.5, y))
    frame = frame.cut(at(EARS, .82, CARRIER_Z+1.4, 2.85))
    carrier = carrier.cut(at(EARS, 1.13, CARRIER_Z-.1, 2))
    carrier = carrier.cut(rounded(FLEX_SLOT, 12., CARRIER_Z-1, 4, 2, FLEX_X, GY-56.))
    lens = rounded(LENS_W, LENS_H, DEPTH-1, .95, R-5.8).faces(">Z").edges().fillet(.26)
    # Underside mask and adhesive ring are separate, replaceable parts.
    mask = rounded(LENS_W-.2, LENS_H-.2, DEPTH-1.045, .045, R-5.9)
    mask = mask.cut(rounded(AA_W+.8, AA_H+.8, DEPTH-2., 4, 1.2))
    adhesive = rounded(LENS_W-.6, LENS_H-.6, DEPTH-1.2, .155, R-6.1)
    adhesive = adhesive.cut(rounded(AA_W+2.8, AA_H+2.8, DEPTH-2, 4, 2.6))
    # A 0.3 mm soft border above the inactive margin, spacer tape under the glass.
    perimeter = rounded(GLASS_W-.25, GLASS_H-.25, SEAT-.3, .3, 1, y=GY)
    perimeter = perimeter.cut(rounded(AA_W+2.7, AA_H+2.7, SEAT-1, 2, 2.6))
    rear_tape = rounded(GLASS_W-1, GLASS_H-1, GLASS_Z-.35, .35, 1, y=GY)
    rear_tape = rear_tape.cut(rounded(GLASS_W-8, GLASS_H-8, GLASS_Z-1, 2, 1, y=GY))
    rear_tape = rear_tape.cut(rounded(FLEX_SLOT, 12, GLASS_Z-1, 2, 1, FLEX_X, GY-56))
    return frame, carrier, lens, mask, adhesive, perimeter, rear_tape

def front_mark():
    """Silver artwork replaces black ink under the clear cover, at equal thickness."""
    ink = cq.Compound.makeText(WORDMARK, 3.55, .045, font="Arial",
        fontPath="/System/Library/Fonts/Supplemental/Arial.ttf")
    bounds = ink.BoundingBox()
    assert ink.isValid() and 40 < bounds.xlen < 52 and bounds.ylen < 4
    return ink.translate((-bounds.center.x, WORDMARK_Y-bounds.center.y, DEPTH-1.-bounds.zmax))

def back(engrave=True):
    cover = rounded(W-6, H-6, 0, REAR, R-3).faces("<Z").edges().fillet(.85)
    cover = cover.cut(at(REAR_SCREWS, 1.37, -.1, 3)).cut(at(REAR_SCREWS, 2.26, -.1, 1.30))
    # Outside of the rear cover faces -Z. Flip about Y so the cut reads from the wall side.
    for words, em, center_y in (INSCRIPTION if engrave else []):
        letters = cq.Compound.makeText(words, em, ENGRAVE+.12, font="Arial",
            fontPath="/System/Library/Fonts/Supplemental/Arial.ttf")
        bounds = letters.BoundingBox()
        assert 25 < bounds.xlen < 85 and letters.isValid()
        cutter = letters.translate((-bounds.center.x,-bounds.center.y,-bounds.zmin-ENGRAVE))
        cover = cover.cut(cutter.rotate((0,0,0),(0,1,0),180).translate((0,center_y,0)))
    # Mushroom heads enter at y=23 and lock when the enclosure is lowered 11 mm.
    for x, y in HOOKS:
        slot = cyl(x, y-11, 4.6, -1, 5).union(cyl(x, y, 2.5, -1, 5))
        cover = cover.cut(slot.union(rounded(5, 11, -1, 5, 0, x, y-5.5)))
    # Stand-offs for dielectric adhesive strips. No invented PCB drill pattern.
    for x in (BOARD_X-18., BOARD_X+18.):
        cover = cover.union(rounded(7, 48, REAR, 1.8, 1.3, x, BOARD_Y))
    for x in (FLEX_X-7., FLEX_X+7.):
        cover = cover.union(rounded(4.2, 26, REAR, 3.5, 1, x, -26.))
    # Board edge fences keep the board removable without closing over the antenna.
    for x in (BOARD_X-28.5, BOARD_X+28.5):
        for y in (BOARD_Y-22, BOARD_Y+22):
            cover = cover.union(rounded(2, 8, REAR, 3.2, .6, x, y))
    # Concealed cable clearance for the plug body.
    cover = cover.cut(rounded(15, 10, -.2, 4, 2, USB_X, -65.4))
    dock = rounded(144, 90, -3.2, 3.2, 10).faces(">Z").edges().fillet(.5)
    dock = dock.cut(at(FIXINGS, 2.25, -4, 6))
    for x, y in FIXINGS:
        sink = cq.Solid.makeCone(2.25, 4.6, 2.35, cq.Vector(x,y,-2.25))
        dock = dock.cut(sink)
    for x, y in HOOKS:
        dock = dock.union(cyl(x, y, 2.1, 0, 3.05))
        dock = dock.union(cyl(x, y, 4.05, 3.05, 1.8).faces(">Z").edges().fillet(.35))
    return cover, dock

def screw(x, y, r, z, head_h, shaft_r, length):
    head = cyl(x, y, r, z, head_h).faces("<Z").edges().fillet(.22)
    drive = cq.Workplane("XY", origin=(x, y, z-.08)).polygon(6, r*1.04).extrude(.64)
    return head.cut(drive).union(cyl(x, y, shaft_r, z+head_h, length))

def build(folder):
    folder.mkdir(parents=True, exist_ok=True)
    mesh = folder / "mesh"
    mesh.mkdir(exist_ok=True)
    stl = folder / "STL"
    stl.mkdir(exist_ok=True)
    parts, solids = {}, {}
    colors = dict(lettering="b6b8ba",silver="bfc2c7", satin="c3c5c9", polymer="686c71", dark="21252a", mask="16181b", paper="dbdbd2",
                  glass="b9cbd1", copper="ba7038", pcb="203b3a", steel="9a9da4", foam="38393d", gold="c89d51")
    assembly = cq.Assembly(name="TAB_01")
    def add(name, part, finish, printable=False):
        solid = part.val()
        assert len(part.solids().vals()) == 1 and solid.isValid() and solid.Volume() > 0, name
        solids[name] = solid
        rgb = tuple(k/255 for k in bytes.fromhex(colors[finish]))
        assembly.add(part, name=name, color=cq.Color(*rgb, .14 if finish=="glass" else 1.))
        solid.exportStl(str(mesh / (name+".stl")), .018, .075, relative=False)
        bbox = solid.BoundingBox()
        parts[name] = dict(material=finish, rgb=colors[finish], size_mm=[round(v,3) for v in (bbox.xlen,bbox.ylen,bbox.zlen)],
                           volume_mm3=round(solid.Volume(),2), print_part=printable)
        if printable:
            # Front down for the hollow shell, otherwise rear down. Independent STL bed origins.
            on_bed = part.rotate((0,0,0), (1,0,0), 180) if name=="G4_Unibody" else part
            base = min(v.Z for v in on_bed.val().Vertices())
            on_bed.translate((0,0,-base)).val().exportStl(str(stl / (name[3:]+".stl")), .018, .075, relative=False)
        return solid

    frame, carrier, lens, mask, adhesive, gasket, strips = enclosure()
    rear, dock = back()
    add("G4_Unibody",frame,"silver",True)
    add("G1_Back",rear,"satin",True)
    add("G3_Carrier",carrier,"dark",True)
    add("G0_WallDock",dock,"polymer",True)
    add("G5_Lens",lens,"glass")
    lettering = front_mark()
    cut_mask = mask.cut(cq.Workplane(obj=lettering))
    assert abs(mask.val().Volume()-cut_mask.val().Volume()-lettering.Volume()) < .0001
    for i, region in enumerate(sorted(cut_mask.solids().vals(), key=lambda p: -p.Volume())):
        add("G5_InkMask" if not i else f"G5_Counter_{i:02d}",cq.Workplane(obj=region),"mask")
    # One group per ink colour. Each disconnected glyph is a distinct solid.
    for i, glyph in enumerate(lettering.Solids()):
        add(f"G5_Wordmark_{i:02d}",cq.Workplane(obj=glyph),"lettering")
    add("G5_Bond",adhesive,"foam")
    add("G3_Gasket",gasket,"foam")
    add("G3_SupportTape",strips,"foam")
    panel = rounded(GLASS_W, GLASS_H, GLASS_Z, GLASS_T, .35, y=GY)
    add("G3_GDEM075F53",panel,"dark")
    add("G3_Active",rounded(AA_W, AA_H, GLASS_Z+GLASS_T,.01,.1),"paper")
    for i,(x,y) in enumerate(REAR_SCREWS):
        add(f"G1_M2p5_{i}",screw(x,y,2.1,.1,1.1,.97,7.),"steel")
    for i,(x,y) in enumerate(EARS):
        add(f"G3_M2_{i}",screw(x,y,1.78,CARRIER_Z-1.14,1.14,.80,3.7),"steel")

    # Reference component envelopes only, no PCB files, actual data or circuits.
    for i,x in enumerate((BOARD_X-18., BOARD_X+18.)):
        add(f"G2_Pad{i}", rounded(7,48,4.4,.5,1,x,BOARD_Y), "foam")
    pcb = rounded(54,70,4.9,1.6,1.4,BOARD_X,BOARD_Y)
    add("G2_ESP32_L",pcb,"pcb")
    add("G2_Shield",rounded(16,18,6.5,3.1,.65,BOARD_X-11,BOARD_Y+8),"steel")
    add("G2_RF",rounded(7,18,6.5,1.2,.35,BOARD_X-22.5,BOARD_Y+8),"dark")
    add("G2_Header",rounded(3,38,6.5,5.2,.25,BOARD_X+21,BOARD_Y),"dark")
    port = side_slot(9., 3.45, 7.2, BOARD_Y-29.6)
    add("G2_USB_C",port.cut(side_slot(8.15,2.65,5,BOARD_Y-32.1)),"steel")
    add("G2_Tongue",side_slot(6.4,.72,3.9,BOARD_Y-32.1),"dark")
    add("G2_C02",rounded(22,41,6.6,1.6,1,FLEX_X,-29.8),"pcb")
    for i,x in enumerate((FLEX_X-7., FLEX_X+7.)):
        add(f"G2_C02Pad{i}",rounded(4.2,26,6.1,.5,.8,x,-26),"foam")
    socket = rounded(17.,4.,8.2,2.2,.35,FLEX_X,-48.3)
    socket = socket.cut(rounded(13.2,3.9,9.3,.8,0,FLEX_X,-49.1))
    add("G2_FFC24",socket,"dark")
    add("G2_HeaderC02",rounded(18.,3.,8.2,4.,.3,FLEX_X,-10.8),"dark")
    # Show the nominal flex path, not a bend-radius specification. 24 mm developed length.
    bend_r = 3.25
    lead = 1.55
    start = GY - GLASS_H/2 - lead
    z0 = GLASS_Z+.12
    z1 = z0-2*bend_r
    def ribbon(width, path):
        return path.extrude(width).translate((FLEX_X-width/2,0,0))
    out = cq.Workplane("YZ").moveTo(start,z0+.045).threePointArc(
        (start-bend_r-.045,z0-bend_r),(start,z1-.045)).lineTo(start,z1+.045).threePointArc(
        (start-bend_r+.045,z0-bend_r),(start,z0-.045)).close()
    flex = ribbon(22.04,out)
    # The last 6 mm of reinforced tail approaches the socket.
    flex = flex.union(rounded(22.04,lead,z0-.045,.09,0,FLEX_X,start+lead/2))
    ll = 24 - lead - math.pi*bend_r
    flex = flex.union(rounded(22.04,3.4,z1-.045,.09,0,FLEX_X,start+1.7))
    flex = flex.union(rounded(12.5,ll-3.4,z1-.045,.09,0,FLEX_X,start+3.4+(ll-3.4)/2))
    flex = flex.union(rounded(12.5,6,z1-.15,.3,0,FLEX_X,start+ll-3))
    add("G2_Flex",flex,"copper")
    # Check every mechanical part as well as all of the simplified envelopes.
    for i, (name, a) in enumerate(solids.items()):
        for other, b in list(solids.items())[i+1:]:
            ba, bb = a.BoundingBox(), b.BoundingBox()
            if any(min(getattr(ba, d+"max"),getattr(bb, d+"max")) <=
                   max(getattr(ba, d+"min"),getattr(bb, d+"min")) + 1e-6 for d in "xyz"):
                continue
            vol = a.intersect(b).Volume()
            if vol > 1e-5:
                raise ValueError(f"{name} / {other}: interference {vol:.5f} cubic mm")
    # For laser marking: use a blank rear (same mounting features, no cut text).
    blank, _ = back(engrave=False)
    assert blank.val().isValid() and blank.val().Volume() > rear.val().Volume()
    laser = folder / "Laser"
    laser.mkdir(exist_ok=True)
    blank.val().exportStep(str(laser / "Back-blank.step"))
    blank.val().exportStl(str(laser / "Back-blank.stl"), .018, .075, relative=False)
    assembly.export(str(folder/"TAB-01.step"))
    (mesh/"mark.json").write_text(json.dumps(dict(depth=ENGRAVE,lines=INSCRIPTION)))
    (mesh/"parts.json").write_text(json.dumps(parts,indent=2))
    print("Inscription", INSCRIPTION, "depth", ENGRAVE)
    print("Millimetres, W x H x D", W, H, DEPTH, "mounted", DEPTH+3.2)
    print("Parts",len(parts), "printable", [k for k,v in parts.items() if v["print_part"]])

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("output",type=Path)
    build(parser.parse_args().output.resolve())
