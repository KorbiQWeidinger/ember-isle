"""Lists parts whose faces point inwards (invisible in the game, which draws front faces only).

  python3 check_faces.py out
"""
import os, sys
import bpy, bmesh

bpy.ops.wm.open_mainfile(filepath=os.path.join(os.path.abspath(sys.argv[1]), "cottage.blend"))
bad = 0
for ob in bpy.data.objects:
    if ob.type != "MESH" or ob.name.endswith(("cards", "window")):
        continue
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    seen, parts = set(), 0
    for f in bm.faces:
        if f in seen:
            continue
        stack, isle = [f], []
        seen.add(f)
        while stack:
            q = stack.pop()
            isle.append(q)
            for e in q.edges:
                for o in e.link_faces:
                    if o not in seen:
                        seen.add(o)
                        stack.append(o)
        if any(len(e.link_faces) != 2 for q in isle for e in q.edges):
            continue            # open sheets have no inside
        parts += 1
        c = isle[0].calc_center_median()
        vol = sum((q.calc_center_median() - c).dot(q.normal) * q.calc_area() for q in isle) / 3
        if vol < 0:
            bad += 1
            print("inside out:", ob.name, [round(x, 2) for x in c])
    print(ob.name, parts, "closed parts")
sys.exit(1 if bad else 0)
