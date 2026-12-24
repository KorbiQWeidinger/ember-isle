import sys;from rend import *
S=start((64,64));name=sys.argv[1];others=[] if name in('body','band') else ['body','band','coat','trousers','bootL','bootR']
if name in('body','band'):others=['body','band']
def g(n):z=np.load(n+('_w2' if n=='coat' else '_w')+'.npz');return z['P'],z['F'],z['UV']
for n in others:
    if n==name:continue
    P,F,UV=g(n)
    if n=='body' and name!='band':c=P[F].mean(1);k=(c[:,1]>.975)|((np.abs(c[:,0])>.285)&(c[:,1]<.69));F,UV=F[k],UV[k]
    add(n,P,F,UV,n+'_color.png')
P,F,UV=g(name);t=add(name,P,F,UV,name+'_color.png');size=Image.open(name+'_color.png').size[0]//2;im=bpy.data.images.new('ao',size,size);im.colorspace_settings.name='Non-Color'
m=t.data.materials[0];nd=m.node_tree.nodes.new('ShaderNodeTexImage');nd.image=im;m.node_tree.nodes.active=nd;S.world.light_settings.distance=.16;S.cycles.samples=24;S.render.bake.margin=8
for o in S.objects:o.select_set(False)
t.select_set(True);bpy.context.view_layer.objects.active=t;bpy.ops.object.bake(type='AO');im.filepath_raw=os.path.abspath(name+'_ao.png');im.file_format='PNG';im.save()
