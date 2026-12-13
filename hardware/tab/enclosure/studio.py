"""Studio, GLB and exploded view from tab.py meshes. No campus data required."""
from pathlib import Path
import sys, json, math
from PIL import Image, ImageDraw, ImageFont
import bpy, bmesh
from mathutils import Vector
import qrcode

folder = Path(sys.argv[1]).resolve()
mesh = folder / "mesh"
parts = json.loads((mesh/"parts.json").read_text())
mode = sys.argv[2] if len(sys.argv)>2 else 'all'

def display():
    # Synthetic typography sample on the actual 800:480 surface.
    s = 3
    paper, ink = "#efefe9", "#171816"
    panel = Image.new('RGB', (800*s,480*s), paper)
    draw = ImageDraw.Draw(panel)
    def label(x,y,string,size,weight=0,align="lm",color=ink,cn=False):
        path = "/System/Library/Fonts/" + ("Hiragino Sans GB.ttc" if cn else "HelveticaNeue.ttc")
        f = ImageFont.truetype(path,round(size*s),index=(2 if weight else 0) if cn else weight)
        draw.text((x*s,y*s),string,font=f,fill=color,anchor=align)
    def rule(y,x=31,x2=769,w=1):
        draw.line((x*s,y*s,x2*s,y*s),ink,width=round(s*w))
    label(28,77,"M104",103,1)
    label(768,47,"一小步空间",30,1,"rm",cn=True)
    label(768,93,"MON    09.14",20,1,"rm")
    rule(146,w=2)
    label(33,180,"NOW",15,1)
    label(768,180,"10:20   —   11:40",19,1,"rm")
    label(28,244,"设计工作坊",51,1,cn=True)
    label(32,300,"Design Workshop",25)
    # The graphic is a visual sample; QR points to the site root only.
    qr = qrcode.QRCode(box_size=10,border=0)
    qr.add_data("https://mac.moonshotacademy.space/")
    qr.make(fit=True)
    modules=qr.get_matrix()
    unit=12
    for j,row in enumerate(modules):
        for i,dot in enumerate(row):
            if dot:
                x,y=768*s-(len(row)-i)*unit,211*s+j*unit
                draw.rectangle((x,y,x+unit-1,y+unit-1),ink)
    rule(348)
    label(33,380,"NEXT",15,1)
    label(768,380,"13:00   —   14:20",19,1,"rm")
    label(31,425,"创意编程",28,1,cn=True)
    label(768,425,"Creative Coding",20,0,"rm")
    panel.save(mesh/"sample.png")

def rgb(hex_color):
    def linear(v):
        v /= 255.
        return v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4
    return tuple(linear(c) for c in bytes.fromhex(hex_color))+(1.,)

def make_material(name, color, metal=0., rough=.45):
    m=bpy.data.materials.new(name)
    m.use_nodes=True
    p=m.node_tree.nodes.get("Principled BSDF")
    m.diffuse_color=p.inputs["Base Color"].default_value=rgb(color)
    p.inputs["Metallic"].default_value=metal
    p.inputs["Roughness"].default_value=rough
    return m

def aim(obj, point, up=(0,1,0)):
    direction=Vector(point)-obj.location
    side=direction.cross(Vector(up)).normalized()
    vertical=side.cross(direction).normalized()
    from mathutils import Matrix
    obj.rotation_euler=Matrix((side,vertical,-direction.normalized())).transposed().to_euler()

def light(name, xyz, size, power, tint=(1.,1.,1.)):
    data=bpy.data.lights.new(name,'AREA')
    data.shape='RECTANGLE'
    data.energy=power
    data.size,data.size_y=size
    data.color=tint
    o=bpy.data.objects.new(name,data)
    scene.collection.objects.link(o)
    o.location=xyz
    aim(o,(0,0,0))
    return o

def add_part(name, spec):
    bpy.ops.wm.stl_import(filepath=str(mesh/(name+".stl")),global_scale=.001,use_facet_normal=False)
    obj=bpy.context.object
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    obj.name=name
    obj.data.name=name
    # CAD top +Z becomes vertical +Y when exported back from Blender to glTF.
    # Keep the CAD frame in the studio scene, use a parent for the GLB transform.
    mat=materials[spec["material"]]
    obj.data.materials.append(mat)
    bm=bmesh.new()
    bm.from_mesh(obj.data)
    for edge in bm.edges:
        if edge.is_manifold:
            edge.smooth=edge.calc_face_angle(0)<math.radians(32)
    for face in bm.faces:
        face.smooth=True
    bm.to_mesh(obj.data)
    bm.free()
    if name=="G1_Back":
        # Dark infill on the actual recessed faces. No floating text decal.
        mark=json.loads((mesh/"mark.json").read_text())
        obj.data.materials.append(make_material("Etch","52555a",.12,.52))
        faces=[p for p in obj.data.polygons if p.normal.z < -.99 and
               abs(p.center.z*1000-mark["depth"]) < .001 and p.center.y < -.046]
        assert len(faces)>100, "Inscription faces missing"
        for f in faces:
            f.material_index=1
    if name=="G3_Active":
        uv=obj.data.uv_layers.new(name='Print')
        for f in obj.data.polygons:
            for loop in f.loop_indices:
                co=obj.data.vertices[obj.data.loops[loop].vertex_index].co
                uv.data[loop].uv=(co.x/.1632+.5,co.y/.09792+.5)
    obj.select_set(False)
    return obj

def export():
    bpy.ops.object.select_all(action='DESELECT')
    for o in objects:
        o.select_set(True)
        o.rotation_euler.x=math.pi/2
        o.location.y,o.location.z=-o.location.z,o.location.y
    bpy.ops.export_scene.gltf(filepath=str(folder/"TAB-01.glb"),export_format='GLB',
        use_selection=True,export_yup=True,export_texcoords=True,export_normals=True,
        export_animations=False,export_materials="EXPORT",export_cameras=False,export_lights=False)
    for o in objects:
        o.rotation_euler.x=0
        o.location.y,o.location.z=o.location.z,-o.location.y
        o.select_set(False)

display()
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.unit_settings.system='METRIC'
scene.unit_settings.length_unit='MILLIMETERS'
bpy.context.preferences.filepaths.save_version=0
scene.render.engine='CYCLES'
scene.render.threads_mode="FIXED"
scene.render.threads=4
scene.cycles.samples=12
scene.cycles.max_bounces=5
scene.cycles.transparent_max_bounces=8
scene.cycles.use_denoising=True
scene.cycles.use_adaptive_sampling=True
scene.cycles.adaptive_threshold=.04
scene.cycles.seed=42
scene.render.image_settings.file_format='PNG'
scene.render.resolution_percentage=100
scene.view_settings.view_transform='AgX'
scene.view_settings.look='AgX - Medium High Contrast'
scene.view_settings.exposure=-.25
world=bpy.data.worlds.new('Studio white')
scene.world=world
world.use_nodes=True
bg=world.node_tree.nodes['Background']
bg.inputs['Color'].default_value=(.70,.72,.76,1)
bg.inputs['Strength'].default_value=.38

materials={}
for k,v in parts.items():
    m=v['material']
    if m not in materials:
        materials[m]=make_material(m,v['rgb'],*dict(
            lettering=(.16,.48),satin=(.38,.44),silver=(.82,.31),polymer=(.15,.42),steel=(.8,.28),mask=(.08,.27),
            glass=(0.,.21),dark=(.05,.38),copper=(.6,.38),paper=(0.,.82)).get(m,(0,.52)))
m=materials['paper']
n=m.node_tree.nodes.new("ShaderNodeTexImage")
n.image=bpy.data.images.load(str(mesh/'sample.png'))
n.image.pack()
m.node_tree.links.new(n.outputs[0],m.node_tree.nodes['Principled BSDF'].inputs["Base Color"])
m.node_tree.nodes['Principled BSDF'].inputs['Specular IOR Level'].default_value=.12
mat=materials["glass"]
mat.node_tree.nodes['Principled BSDF'].inputs['Alpha'].default_value=.055
mat.surface_render_method='BLENDED'
mat.use_transparency_overlap=False
objects=[add_part(name,spec) for name,spec in parts.items()]
assert any(name.startswith('G5_Wordmark_') for name in parts), 'Regenerate tab.py first'
if mode in ('all','glb'):
    export()
if mode=='glb':
    sys.exit(0)

# Studio glass shader provides a single restrained reflection at grazing angles.
nodes=mat.node_tree.nodes
links=mat.node_tree.links
principled=nodes['Principled BSDF']
principled.inputs['Alpha'].default_value=1
principled.inputs['Base Color'].default_value=(.25,.27,.30,1.)
principled.inputs['Metallic'].default_value=1
principled.inputs['Roughness'].default_value=.20
mix=nodes.new('ShaderNodeMixShader')
links.new(nodes.new('ShaderNodeBsdfTransparent').outputs[0],mix.inputs[1])
links.new(principled.outputs[0],mix.inputs[2])
links.new(mix.outputs[0],nodes['Material Output'].inputs[0])
mix.inputs[0].default_value=.012
materials["mask"].node_tree.nodes["Principled BSDF"].inputs["Specular IOR Level"].default_value=.115

bpy.ops.mesh.primitive_plane_add(size=30,location=(0,0,-.00323))
plane=bpy.context.object
plane.name="Backdrop"
plane.data.materials.append(make_material("Porcelain","e3e5e8",0,.72))
cam=bpy.data.objects.new('Studio Camera',bpy.data.cameras.new('Product'))
scene.collection.objects.link(cam)
scene.camera=cam
cam.data.clip_start=.001
cam.data.clip_end=100
cam.data.lens=65
cam.data.type='PERSP'
light('West',(-.20,.19,.36),(.32,.28),2.65,(1,.976,.93))
light('East strip',(.36,.10,.075),(.12,.44),.70,(.88,.94,1))
light('North',(.04,.36,.20),(.52,.07),1.8)
light('Soft strip',(-.29,-.33,.12),(.37,.08),.57,(.96,.98,1))
light('Front edge',(.07,-.25,-.055),(.23,.095),.40)

def frame(name,xyz,target,span,wh,samples=12):
    cam.location=xyz
    aim(cam,target)
    if name in ("draft","TAB-01"):
        cam.rotation_euler.rotate_axis("Z",.28)
    cam.data.type='ORTHO' if span else 'PERSP'
    if span:
        cam.data.ortho_scale=span
    scene.render.resolution_x, scene.render.resolution_y=wh
    scene.cycles.samples=samples
    scene.render.filepath=str(folder/(name+'.png'))
    bpy.ops.render.render(write_still=True)

if mode=='draft':
    frame('draft',(.204,-.15,.428),(0,.001,.009),None,(1100,810),4)
if mode in ('all','frontmark'):
    frame('Front-mark',(.016,-.132,.375),(0,-.053,.019),.085,(1500,530),8)
if mode in ('all','hero'):
    frame('TAB-01',(.219,-.175,.406),(0,.001,.009),None,(1700,1250),8)
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=str(folder/'TAB-01.blend'),compress=True)
if mode in ('all','rear','close'):
    for o in objects:
        o.rotation_euler.y=math.pi
        o.location.z=.017-o.location.z
        o.hide_render=o.name.startswith('G0_')
    if mode in ('all','rear'):
        frame('Rear',(-.09,-.135,.43),(0,-.001,.01),.238,(1520,1100),6)
    if mode in ('all','close'):
        frame('Inscription',(-.025,-.164,.36),(0,-.048,.017),.116,(1450,640),6)
if mode in ('all','exploded'):
    for o in objects:
        o.hide_render=False
        o.rotation_euler.y=0
        o.location.z=int(o.name[1])*.058
        o.location.x=o.location.y=0
    frame('Assembly',(.68,-.24,.48),(0.,0.,.154),.446,(1700,1000),6)
