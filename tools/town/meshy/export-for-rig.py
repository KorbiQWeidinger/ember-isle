import bpy
for s in ("ferenc",):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=f"/tmp/meshy/out/{s}.glb")
    for o in [o for o in bpy.data.objects if o.type=='MESH']:
        for x in bpy.data.objects: x.select_set(x is o)
        n=o.name.split('_')[0]
        bpy.ops.export_scene.gltf(filepath=f"/tmp/meshy/rig/{n}.glb",use_selection=True,export_format="GLB",export_image_format="JPEG",export_animations=False)
        print(n,o.dimensions[:])
