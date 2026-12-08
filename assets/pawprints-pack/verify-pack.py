"""Import the shipped GLB into a clean Blender scene and verify its geometry/texture wiring."""
import bpy
from pathlib import Path
from mathutils import Vector
import math
import sys
root=Path(__file__).resolve().parent
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(root/"pawprints-foil-pack.glb"))
bpy.context.view_layer.update()
objects={o.name:o for o in bpy.context.scene.objects if o.type=='MESH'}
assert set(objects)=={"Front","Back","Peel_Strip","Crimped_Thin_Shell"},objects.keys()
for name,obj in objects.items():
    assert len(obj.data.polygons)>10 and obj.data.uv_layers.active, name
    assert all(math.isfinite(c) for vert in obj.data.vertices for c in vert.co),name
    assert all(p.area>0 for p in obj.data.polygons),name
for name in ("Front","Back","Peel_Strip"):
    [m]=objects[name].data.materials
    [image]=[node.image for node in m.node_tree.nodes if node.type=="TEX_IMAGE"]
    assert len(image.pixels)>0, name # force packed image decode
    assert image.has_data and image.size[0]==1024, name
    assert image.size[1]==(128 if name=="Peel_Strip" else 1536), name
points=[obj.matrix_world@v.co for obj in objects.values() for v in obj.data.vertices]
bounds=[max(p[i] for p in points)-min(p[i] for p in points) for i in range(3)]
assert .0719<bounds[0]<.0721 and .108<bounds[2]<.109 and .0035<bounds[1]<.0042,bounds
strip=objects["Peel_Strip"]
assert (strip.matrix_world.translation-Vector((.036,0,.046))).length<.00001
print("PASS: real Blender re-import, 4 named mesh parts, 3 embedded artwork textures, finite positive faces, peel pivot, dimensions (mm)",[round(x*1000,2) for x in bounds])
if "--render" in sys.argv:
    s=bpy.context.scene
    s.render.engine="CYCLES";s.cycles.samples=64;s.cycles.use_denoising=False
    s.world=bpy.data.worlds.new("Studio")
    s.world.use_nodes=True;s.world.node_tree.nodes.get("Background").inputs[0].default_value=(.25,.32,.29,1)
    s.world.node_tree.nodes.get("Background").inputs[1].default_value=.25
    def area(n,loc,power,wide,color):
        d=bpy.data.lights.new(n,'AREA');d.energy=power;d.shape='DISK';d.size=wide;d.color=color
        o=bpy.data.objects.new(n,d);s.collection.objects.link(o);o.location=loc
        o.rotation_euler=(-o.location).to_track_quat('-Z','Y').to_euler()
    area("Key",(.10,-.16,.17),2.4,.11,(1,.91,.73))
    area("Rim",(-.15,.035,.10),1.7,.10,(.73,.91,1))
    area("Fill",(-.12,-.15,-.10),.6,.20,(.83,1,.88))
    camdata=bpy.data.cameras.new("Camera");camdata.type='ORTHO';camdata.ortho_scale=.143
    cam=bpy.data.objects.new("Camera",camdata);s.collection.objects.link(cam)
    cam.location=(.126,-.42,.11);cam.rotation_euler=(-cam.location).to_track_quat('-Z','Y').to_euler()
    s.camera=cam;s.render.resolution_x=640;s.render.resolution_y=800;s.render.resolution_percentage=100
    s.render.filepath=str(root/"preview.png")
    bpy.ops.render.render(write_still=True)
