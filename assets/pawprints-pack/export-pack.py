"""Run with Blender 4+: blender -b --factory-startup --python export-pack.py"""
import bpy
from pathlib import Path
from math import sin, cos, pi
root=Path(__file__).resolve().parent
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.unit_settings.system='METRIC'
holder=bpy.data.objects.new("Pawprints_Foil_Pack",None)
scene.collection.objects.link(holder)
holder["scale_note"]="72 x 108 mm closed pack; glTF +Y up, +Z front."
holder["artwork_swap"]="Front / Back / Peel_Strip image textures. Match original UV canvases."
def mat(name, color=(1,1,1,1), image=None, metallic=.44, rough=.37):
    m=bpy.data.materials.new(name)
    m.use_nodes=True
    n=m.node_tree.nodes.get("Principled BSDF")
    n.inputs["Base Color"].default_value=color
    n.inputs["Metallic"].default_value=metallic
    n.inputs["Roughness"].default_value=rough
    if image:
        tex=m.node_tree.nodes.new("ShaderNodeTexImage")
        tex.image=bpy.data.images.load(str(root/image),check_existing=True)
        m.node_tree.links.new(tex.outputs["Color"],n.inputs["Base Color"])
    return m
front=mat("Front_Artwork",image="front.png")
back=mat("Back_Artwork",image="back.png")
seal=mat("Peel_Artwork",image="peel.png",metallic=.64,rough=.31)
foil=mat("Crimp_Foil",color=(.60,.37,.16,1),metallic=.79,rough=.32)
edge=mat("Shell_Edge",color=(.085,.14,.103,1),metallic=.64,rough=.34)

def make(name, verts, faces, uv, material, pivot=(0,0,0)):
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata([tuple(a-b for a,b in zip(v,pivot)) for v in verts],[],faces)
    mesh.update()
    assert not mesh.validate(verbose=False), name
    layer=mesh.uv_layers.new(name="Artwork")
    for loop in mesh.loops: layer.data[loop.index].uv=uv[loop.vertex_index]
    for polygon in mesh.polygons: polygon.use_smooth=True
    ob=bpy.data.objects.new(name,mesh)
    scene.collection.objects.link(ob)
    ob.parent=holder
    ob.location=pivot
    mesh.materials.append(material)
    return ob

NX,NZ=43,39
def serr(u):
    return .00022*(1 if round(u*(NX-1))%2 else -1)
def body(u,v,side):
    x=(u-.5)*.072
    z=-.054+.100*v+serr(u)*(1-v)
    # Fine asymmetric wrinkles fade before the art centre. The shell narrows
    # to a near-zero-gauge crimp with raised ribs at the bottom and slit top.
    side_taper=sin(pi*u)**.48
    end_taper=max(0,min(1,v/.14,(1-v)/.10))
    bulge=.00173*side_taper*end_taper
    crimp= .000115*cos(2*pi*u*30)*(max(0,1-v/.087)**.42)
    crease= .00012*sin(28*u+13*v)*((2*u-1)**4)*(sin(pi*v)**2)
    y=side*(.00025+bulge+crimp+crease)
    return x,y,z

def panel(name, side, material):
    verts=[]; tuv=[]; faces=[]
    for j in range(NZ):
        for i in range(NX):
            u=i/(NX-1);v=j/(NZ-1)
            verts.append(body(u,v,side))
            tuv.append((u if side==-1 else 1-u,v))
    for j in range(NZ-1):
        for i in range(NX-1):
            a=j*NX+i
            f=(a,a+1,a+1+NX,a+NX)
            faces.append(f if side==-1 else f[::-1])
    return make(name,verts,faces,tuv,material)
panel("Front",-1,front);panel("Back",1,back)

perimeter=[(i/(NX-1),0) for i in range(NX)]
perimeter += [(1,j/(NZ-1)) for j in range(1,NZ)]
perimeter += [(i/(NX-1),1) for i in range(NX-2,-1,-1)]
perimeter += [(0,j/(NZ-1)) for j in range(NZ-2,0,-1)]
verts=[body(u,v,side) for u,v in perimeter for side in (-1,1)]
n=len(perimeter)
walls=[(2*i,2*((i+1)%n),2*((i+1)%n)+1,2*i+1)[::-1] for i in range(n)]
ob=make("Crimped_Thin_Shell",verts,walls,[(i/n,side) for i in range(n) for side in (0,1)],edge)
# Make the exposed underside of the crimp slightly gold without thick rails.
ob.data.materials.append(foil)
for i in range(NX-1):ob.data.polygons[i].material_index=1

# Thin, ribbed peel strip, independent pivot on lower right; front and back
# each read normally. Each side uses flattened UVs at the perimeter.
def peel_pos(u,v,side):
    x=(u-.5)*.072
    z=.046+.008*v+serr(u)*v
    y=side*(.00016 + .000096*cos(pi*60*u) + .00004*(1-v))
    return x,y,z
piv=(.036,0,.046)
pv=[];pUV=[];pf=[];l=NX*5
for side in (-1,1):
    for j in range(5):
        for i in range(NX):
            u=i/(NX-1);v=j/4
            pv.append(peel_pos(u,v,side));pUV.append((u if side==-1 else 1-u,v))
    offset=0 if side==-1 else l
    for j in range(4):
        for i in range(NX-1):
            a=offset+j*NX+i; f=(a,a+1,a+1+NX,a+NX)
            pf.append(f if side==-1 else f[::-1])
pts=list(range(NX))+[j*NX+NX-1 for j in range(1,5)]+list(range(5*NX-2,4*NX-1,-1))+[j*NX for j in range(3,0,-1)]
for i,k in enumerate(pts):
    nxt=pts[(i+1)%len(pts)]
    pf.append((k,k+l,nxt+l,nxt))
strip=make("Peel_Strip",pv,pf,pUV,seal,piv)
strip["pivot_note"]="Right side of torn seam. Move or rotate independently."
bpy.ops.export_scene.gltf(filepath=str(root/"pawprints-foil-pack.glb"),export_format='GLB',export_extras=True,export_image_format='JPEG',export_jpeg_quality=93)
