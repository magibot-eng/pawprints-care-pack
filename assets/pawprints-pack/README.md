# Pawprints reusable foil pack

An original, neutral Pawprints wrapper for re-skinning. No charity logo or third-party animal photos. `pawprints-foil-pack.glb` is an ordinary self-contained glTF 2.0 binary with embedded metallic-roughness materials and artwork. It can be pulled directly from Git and imported into Blender, Unity (glTF importer), Godot, or Three.js. No runtime dependency on this directory's scripts or on our web app.

| Part | Role | Artwork |
|---|---|---|
| `Front` | Curved front foil panel | `front.png` / `front.svg` |
| `Back` | Curved reverse panel with readable, non-mirrored art | `back.png` / `back.svg` |
| `Crimped_Thin_Shell` | Side weld and lower foil crimp | `Shell_Edge` and `Crimp_Foil` materials |
| `Peel_Strip` | Ribbed top seal, independently transformable | `peel.png` / `peel.svg` |

World size is approximately **72 × 108 mm**, up to **4 mm** deep in the pouch center, thin at the edges. glTF convention is **+Y up, +Z front**. The animated tear is not baked into the GLB. `Peel_Strip` has its own pivot at the right edge of the tear seam so a game can animate it away without moving the body; apply the desired tear animation in your engine.

## Recolor or swap the print

- **Recolor/copy:** edit `theme.json`, then run `python3 make-art.py` in this folder. Python uses only its standard library; SVG-to-PNG rasterization calls Inkscape. Use `--svg-only` if you prefer editing/rasterizing the vectors independently. This generator overwrites the four supplied SVG/PNG pairs.
- **New artwork:** use `uv-template.png` over your composition, then hide guides and export RGB `front.png` and `back.png` at **1024×1536**. Each face is an independent full rectangular UV island and reads normally from its own outside view. Keep type inside the dashed guide and leave bleed through the lower crimp. The peel's separate canvas is **1024×128**. Do not run the template generator after replacing the PNGs unless you want to reset them.
- **Blender:** Import **glTF 2.0** → select the part → Shading → choose a new image in its `Image Texture` node; export GLB. Color-band edge materials can be adjusted separately.
- **Three.js:** load with `GLTFLoader`. Replace the selected mesh material's color `map`; set a replacement TextureLoader image to `texture.colorSpace = THREE.SRGBColorSpace` and `texture.flipY = false`, then set `material.needsUpdate = true`. Clone the material first if recoloring only one instance.

## Rebuild and verify

```sh
python3 make-art.py
blender -b --factory-startup --python-exit-code 1 --python export-pack.py
blender -b --factory-startup --python-exit-code 1 --python verify-pack.py
```

For a visual proof from the actual exported mesh, add `-- --render` to the verification command. In a game viewport, use a studio environment/area light so metallic foil has something to reflect; unlit or flat-texture view will make it look like paper. Embedded GLB textures use high-quality JPEG for transfer size; the editable PNGs are lossless.
