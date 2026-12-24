import bpy,os,sys,numpy as np,time,xatlas
name,target,size=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]);t0=time.time()
z=np.load(name+'_hi.npz');P,F,UV=z['P'],z['F'],z['UV']
bpy.ops.wm.read_factory_settings(use_empty=True);S=bpy.context.scene
def mesh(n,P,F,uv=None):
    m=bpy.data.meshes.new(n);m.vertices.add(len(P));m.vertices.foreach_set('co',P.astype('f4').ravel())
    m.loops.add(len(F)*3);m.loops.foreach_set('vertex_index',F.astype('i4').ravel());m.polygons.add(len(F));m.polygons.foreach_set('loop_start',np.arange(0,len(F)*3,3,dtype='i4'))
    if uv is not None: m.uv_layers.new(name='uv').data.foreach_set('uv',uv.astype('f4').ravel())
    m.update();m.shade_smooth();o=bpy.data.objects.new(n,m);S.collection.objects.link(o);return o
uvb=UV.copy();uvb[...,1]=1-uvb[...,1]
hi=mesh('hi',P,F,uvb);lo=mesh('lo',P,F)
bpy.context.view_layer.objects.active=lo;lo.select_set(True)
d=lo.modifiers.new('d','DECIMATE');d.ratio=target/len(F)
d.use_collapse_triangulate=True;bpy.ops.object.modifier_apply(modifier='d')
m=lo.data;m.calc_loop_triangles();lp=np.empty(len(m.vertices)*3,'f4');m.vertices.foreach_get('co',lp);lp=lp.reshape(-1,3);lf=np.empty(len(m.loop_triangles)*3,'i4');m.loop_triangles.foreach_get('vertices',lf);lf=lf.reshape(-1,3)
print(name,'low',len(lf),round(time.time()-t0));bpy.data.objects.remove(lo)
at=xatlas.Atlas();at.add_mesh(lp,lf.astype('u4'));co=xatlas.ChartOptions();co.max_iterations=2;po=xatlas.PackOptions();po.padding=max(3,size//340);po.resolution=size;po.bruteForce=False;at.generate(co,po);vm,ix,uv=at[0]
print('charts',at.chart_count,'use',at.utilization,round(time.time()-t0))
lo=mesh('lo',lp,lf,uv[ix]);np.savez(name+'_lo.npz',P=lp,F=lf,UV=uv[ix])
def mat(n,im=None,cs='sRGB',normal=False):
    a=bpy.data.materials.new(n);a.use_nodes=True;nt=a.node_tree;b=nt.nodes['Principled BSDF']
    if im:
        x=nt.nodes.new('ShaderNodeTexImage');x.image=bpy.data.images.load(im);x.image.colorspace_settings.name=cs
        if normal: q=nt.nodes.new('ShaderNodeNormalMap');nt.links.new(x.outputs[0],q.inputs['Color']);nt.links.new(q.outputs[0],b.inputs['Normal'])
        else: e=nt.nodes.new('ShaderNodeEmission');nt.links.new(x.outputs[0],e.inputs[0]);nt.links.new(e.outputs[0],nt.nodes['Material Output'].inputs[0])
    return a
T=[os.path.abspath(name.rstrip('0123456789')+f'_{k}.png') for k in('color','orm','normal')]
S.render.engine='CYCLES';S.cycles.samples=1;S.cycles.device='CPU';S.cycles.use_denoising=False
S.render.threads_mode='FIXED';S.render.threads=2;bk=S.render.bake;bk.use_selected_to_active=True;bk.margin=8;diag=np.linalg.norm(P.max(0)-P.min(0));bk.cage_extrusion=diag*.006;bk.max_ray_distance=diag*.015
lm=bpy.data.materials.new('lo');lm.use_nodes=True;lo.data.materials.append(lm);node=lm.node_tree.nodes.new('ShaderNodeTexImage');lm.node_tree.nodes.active=node
hi.data.materials.append(None)
for o in S.objects:o.select_set(False)
hi.select_set(True);lo.select_set(True);bpy.context.view_layer.objects.active=lo
for kind,tex,cs in [('color',T[0],'sRGB'),('orm',T[1],'Non-Color'),('normal',T[2],'Non-Color')]:
    hi.data.materials[0]=mat(kind,tex,cs,kind=='normal')
    im=bpy.data.images.new(kind,size,size);im.colorspace_settings.name=cs;node.image=im
    S.cycles.samples=4
    bpy.ops.object.bake(type='NORMAL' if kind=='normal' else 'EMIT')
    im.filepath_raw=f'{os.getcwd()}/{name}_{kind}.png';im.file_format='PNG';im.save();print(name,kind,round(time.time()-t0),flush=True)
