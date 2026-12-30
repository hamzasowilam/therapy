"""A quiet room in Cairo: olive limewash wall, low sun through a turned-wood screen, an empty armchair."""
import bpy, math, sys, random
from mathutils import Vector
shot, out, W, H, spp = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4]), int(sys.argv[5])
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene; random.seed(4)
def lin(h): 
    c=[int(h[i:i+2],16)/255 for i in (0,2,4)]; return [*[(x/12.92 if x<=.04045 else ((x+.055)/1.055)**2.4) for x in c],1]
def mat(name, col, rough=.8, noise=0, scale=3, bump=0, bscale=60, col2=None, sheen=0, trans=0, stretch=None):
    m=bpy.data.materials.new(name); m.use_nodes=True; n=m.node_tree.nodes; l=m.node_tree.links; b=n.get('Principled BSDF')
    b.inputs['Base Color'].default_value=lin(col); b.inputs['Roughness'].default_value=rough
    if sheen: b.inputs['Sheen Weight'].default_value=sheen; b.inputs['Sheen Roughness'].default_value=.5
    if trans: b.inputs['Transmission Weight'].default_value=trans; b.inputs['IOR'].default_value=1.45
    tc=n.new('ShaderNodeTexCoord'); mp=n.new('ShaderNodeMapping'); l.new(tc.outputs['Object'],mp.inputs[0])
    if stretch: mp.inputs['Scale'].default_value=stretch
    if col2:
        t=n.new('ShaderNodeTexNoise'); t.inputs['Scale'].default_value=scale; t.inputs['Detail'].default_value=9; t.inputs['Roughness'].default_value=.62; l.new(mp.outputs[0],t.inputs[0])
        r=n.new('ShaderNodeValToRGB'); r.color_ramp.elements[0].position=.34; r.color_ramp.elements[1].position=.68; r.color_ramp.elements[0].color=lin(col); r.color_ramp.elements[1].color=lin(col2)
        l.new(t.outputs[0],r.inputs[0]); l.new(r.outputs[0],b.inputs['Base Color'])
    if bump:
        t=n.new('ShaderNodeTexNoise'); t.inputs['Scale'].default_value=bscale; t.inputs['Detail'].default_value=6; l.new(mp.outputs[0],t.inputs[0])
        q=n.new('ShaderNodeBump'); q.inputs['Strength'].default_value=bump; q.inputs['Distance'].default_value=.02; l.new(t.outputs[0],q.inputs['Height']); l.new(q.outputs[0],b.inputs['Normal'])
    return m
wall=mat('wall','5d6353',.95,col2='6f7463',scale=1.6,bump=.35,bscale=7)
floor=mat('floor','a8917d',.55,col2='c4b19d',scale=2.4,bump=.12,bscale=25)
linen=mat('linen','d9cdbf',.95,col2='e6dccf',scale=30,bump=.5,bscale=260,sheen=.35)
wood=mat('wood','4a2c1c',.45,col2='6b4229',scale=6,bump=.1,bscale=30,stretch=(1,1,9))
clay=mat('clay','7d4a36',.85,col2='915b45',scale=5,bump=.3,bscale=40)
leaf=mat('leaf','5d6a4a',.6,col2='7c8763',scale=12)
glass=mat('glass','ffffff',.02,trans=1); tea=mat('tea','7a2a0c',.05,trans=.85)
brass=mat('brass','b08a4e',.3)
def put(o,m,smooth=True):
    o.data.materials.append(m)
    if smooth:
        for p in o.data.polygons: p.use_smooth=True
    return o
def box(size,loc,m,r=.02,rot=(0,0,0),puff=0,seg=5):
    bpy.ops.mesh.primitive_cube_add(size=1,location=loc,rotation=rot); o=bpy.context.object; o.scale=size; bpy.ops.object.transform_apply(location=False,rotation=False)
    if puff:
        s=o.modifiers.new('s','SUBSURF'); s.subdivision_type='SIMPLE'; s.levels=s.render_levels=5
        c=o.modifiers.new('c','CAST'); c.factor=puff; c.cast_type='CUBOID' if 0 else 'SPHERE'; c.size=max(size)*.62; c.use_radius_as_size=False
    b=o.modifiers.new('b','BEVEL'); b.width=r; b.segments=seg; b.limit_method='ANGLE'
    return put(o,m)
def cushion(size,loc,m,rot=(0,0,0),r=.09,wr=.012,seed=0):
    """Rounded block, faces pushed out, slight cloth folds."""
    import bmesh
    sx,sy,sz=[s/2 for s in size]; me=bpy.data.meshes.new('c'); bm=bmesh.new(); bmesh.ops.create_cube(bm,size=2); bmesh.ops.subdivide_edges(bm,edges=bm.edges,cuts=40,use_grid_fill=True)
    for v in bm.verts:
        p=Vector((v.co.x*sx,v.co.y*sy,v.co.z*sz)); q=Vector((max(-sx+r,min(sx-r,p.x)),max(-sy+r,min(sy-r,p.y)),max(-sz+r*.8,min(sz-r*.8,p.z)))); d=p-q
        # map cube corner region to a rounded corner
        if d.length>0: d=d.normalized()*r*(1 if abs(v.co.z)<1 else .9)
        x,y,z=v.co; bulge=(1-x*x)*(1-y*y)*(1 if abs(z)>.98 else 0)*.035*(1 if z>0 else -1)
        v.co=q+d+Vector((0,0,bulge))
    bm.to_mesh(me); bm.free(); o=bpy.data.objects.new('c',me); sc.collection.objects.link(o); o.location=loc; o.rotation_euler=rot
    t=bpy.data.textures.new('w','CLOUDS'); t.noise_scale=.22; t.noise_depth=2
    dm=o.modifiers.new('d','DISPLACE'); dm.texture=t; dm.strength=wr*2.4; dm.mid_level=.5
    s=o.modifiers.new('s','SUBSURF'); s.levels=s.render_levels=1
    return put(o,m)
def lathe(profile,loc,m,thick=0):
    n=64; vs=[];fs=[]
    for i in range(n):
        a=2*math.pi*i/n
        vs+= [(r*math.cos(a),r*math.sin(a),z) for r,z in profile]
    k=len(profile)
    for i in range(n):
        for j in range(k-1): a,b=i*k+j,((i+1)%n)*k+j; fs.append((a,b,b+1,a+1))
    me=bpy.data.meshes.new('l'); me.from_pydata(vs,[],fs); o=bpy.data.objects.new('l',me); sc.collection.objects.link(o); o.location=loc
    if thick: q=o.modifiers.new('t','SOLIDIFY'); q.thickness=thick
    s=o.modifiers.new('s','SUBSURF'); s.levels=s.render_levels=2
    return put(o,m)
def armchair(loc,turn):
    root=bpy.data.objects.new('chair',None); sc.collection.objects.link(root)
    parts=[cushion((.80,.80,.17),(0,0,.31),linen,r=.045,wr=.006), cushion((.64,.68,.17),(0,-.05,.475),linen,r=.06),
           cushion((.92,.19,.66),(0,.37,.60),linen,rot=(-.20,0,0),r=.075), cushion((.13,.80,.40),(-.43,-.03,.42),linen,r=.055,wr=.007), cushion((.13,.80,.40),(.43,-.03,.42),linen,r=.055,wr=.007)]
    parts.append(cushion((.44,.13,.34),(.05,.19,.71),clay_l,rot=(-.34,.10,.06),r=.055,wr=.012))
    for x in(-.38,.38):
        for y in(-.34,.34): parts.append(lathe([(0,0),(.014,0),(.022,.25),(0,.25)],(x,y,0),wood))
    for p in parts: p.parent=root
    root.location=loc; root.rotation_euler=(0,0,turn)
clay_l=mat('cl','774a38',.95,col2='885945',scale=30,bump=.5,bscale=260,sheen=.3)
def branch(base,h,lean,n,seed):
    rnd=random.Random(seed); cu=bpy.data.curves.new('b','CURVE'); cu.dimensions='3D'; cu.bevel_depth=.0035; sp=cu.splines.new('BEZIER'); sp.bezier_points.add(3); P=[]
    for i,p in enumerate(sp.bezier_points):
        t=i/3; q=Vector((lean[0]*t*t+rnd.uniform(-.02,.02),lean[1]*t*t+rnd.uniform(-.02,.02),h*t)); p.co=q; p.handle_left_type=p.handle_right_type='AUTO'; P.append(q)
    o=bpy.data.objects.new('b',cu); sc.collection.objects.link(o); o.location=base; cu.materials.append(wood)
    vs=[(0,0,0),(.011,.025,.004),(.012,.05,.006),(0,.085,0),(-.012,.05,.006),(-.011,.025,.004)]
    me=bpy.data.meshes.new('lf'); me.from_pydata(vs,[],[(0,1,2,3),(0,3,4,5)]); me.materials.append(leaf)
    for i in range(n):
        t=.25+.75*i/n; k=min(2,int(t*3)); f=t*3-k; q=P[k].lerp(P[k+1],f); l=bpy.data.objects.new('lf',me); sc.collection.objects.link(l)
        l.location=Vector(base)+q; l.rotation_euler=(rnd.uniform(.1,.9),rnd.uniform(-.6,.6),(i%2)*math.pi+rnd.uniform(-.7,.7)); s=rnd.uniform(.8,1.35); l.scale=(s,s,s)
def screen(x,y0,y1,z0,z1,step,m):
    """Turned-wood screen: beads on a grid joined by thin rods, in the plane x = const."""
    bpy.ops.mesh.primitive_uv_sphere_add(segments=12,ring_count=8,radius=step*.29); s=bpy.context.object; put(s,m); big=s.data; s.hide_render=True
    bpy.ops.mesh.primitive_uv_sphere_add(segments=10,ring_count=6,radius=step*.15); s=bpy.context.object; put(s,m); small=s.data; s.hide_render=True
    ny,nz=int((y1-y0)/step),int((z1-z0)/step)
    for i in range(ny+1):
        for j in range(nz+1):
            o=bpy.data.objects.new('p',big); sc.collection.objects.link(o); o.location=(x,y0+i*step,z0+j*step)
            for dy,dz in((.5,0),(0,.5)):
                o=bpy.data.objects.new('p',small); sc.collection.objects.link(o); o.location=(x,y0+(i+dy)*step,z0+(j+dz)*step)
    for i in range(ny+1): box((.012,.012,z1-z0),(x,y0+i*step,(z0+z1)/2),m,r=.004,seg=1)
    for j in range(nz+1): box((.012,y1-y0,.012),(x,(y0+y1)/2,z0+j*step),m,r=.004,seg=1)
# shell
box((14,.2,6),(0,1.5,3),wall,r=.001); box((14,12,.2),(0,-4,-.1),floor,r=.001)
box((14,.03,.12),(0,1.385,.06),wall,r=.006)
def tiles():
    for i in range(-12,13): box((.006,8,.004),(i*.55,-2.6,.0005),grout,r=.001,seg=1)
    for j in range(0,14): box((14,.006,.004),(0,1.35-j*.55,.0005),grout,r=.001,seg=1)
grout=mat('grout','7d6857',.9); tiles()
# window wall on the left (off camera) and its opening
X=-3.1
def windowwall(y0,y1,z0,z1):
    box((.25,14,z0),(X,-4,z0/2),wall,r=.01); box((.25,14,6-z1),(X,-4,(6+z1)/2),wall,r=.01); box((14,14,.2),(3.6,-4,6.1),wall,r=.01)
    box((.25,y0+11,z1-z0),(X,(y0-11)/2,(z0+z1)/2),wall,r=.01); box((.25,3-y1,z1-z0),(X,(y1+3)/2,(z0+z1)/2),wall,r=.01)
def sun(elev,azim,power,size=.6,col=(1,.76,.52)):
    d=Vector((math.cos(elev)*math.cos(azim),math.cos(elev)*math.sin(azim),-math.sin(elev))); L=bpy.data.lights.new('sun','SUN'); L.energy=power; L.angle=math.radians(size); L.color=col
    o=bpy.data.objects.new('sun',L); sc.collection.objects.link(o); o.rotation_euler=d.to_track_quat('-Z','Y').to_euler()
def area(loc,to,size,power,col):
    L=bpy.data.lights.new('a','AREA'); L.energy=power; L.size=size; L.color=col; o=bpy.data.objects.new('a',L); sc.collection.objects.link(o); o.location=loc; o.rotation_euler=(Vector(to)-Vector(loc)).to_track_quat('-Z','Y').to_euler()
w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(.75,.85,1,1); w.node_tree.nodes['Background'].inputs[1].default_value=.35
def cam(loc,to,lens,shift=(0,0),f=None):
    c=bpy.data.cameras.new('c'); c.lens=lens; c.shift_x,c.shift_y=shift; o=bpy.data.objects.new('c',c); sc.collection.objects.link(o); o.location=loc; o.rotation_euler=(Vector(to)-Vector(loc)).to_track_quat('-Z','Y').to_euler(); sc.camera=o
    if f: c.dof.use_dof=True; c.dof.focus_distance=(Vector(to)-Vector(loc)).length; c.dof.aperture_fstop=f
def sidetable(x,y):
    lathe([(0,.50),(.20,.50),(.21,.51),(.21,.525),(.20,.535),(0,.535)],(x,y,0),wood); lathe([(0,0),(.13,0),(.13,.012),(.018,.03),(.016,.50),(0,.50)],(x,y,0),wood)
def glassoftea(x,y,z):
    lathe([(0,.004),(.022,.004),(.026,.03),(.024,.05),(.031,.085)],(x,y,z),glass,.0018); lathe([(0,.006),(.021,.006),(.0245,.03),(.0225,.05),(.027,.07),(0,.07)],(x,y,z),tea)
    lathe([(0,0),(.04,.002),(.052,.010)],(x,y,z),brass,.002)
jug=[(0,0),(.07,0),(.115,.06),(.135,.14),(.115,.23),(.055,.30),(.042,.34),(.058,.38)]
if shot=='hero':
    windowwall(-1.6,.55,.75,2.75); screen(X,-1.6,.55,.75,2.75,.155,wood)
    armchair((.05,.62,0),math.radians(14)); sidetable(.95,.72); glassoftea(.90,.64,.535)
    lathe(jug,(1.62,.95,0),clay,.006)
    for k,(h,le) in enumerate([(.62,(.16,-.05)),(.52,(-.15,.03)),(.72,(.02,.05))]): branch((1.62,.95,.33),h,le,30,k+3)
    sun(math.radians(24),math.radians(33),7.5); area((2.8,-3.8,3.4),(0,.8,.8),3.4,150,(1,.93,.84)); 
    cam((0,-5.6,1.15),(0,1.4,1.15),44 if W>H else 50,(.02,.035) if W>H else (.03,.13))
elif shot=='two':
    windowwall(-1.6,.55,.75,2.75); screen(X,-1.6,.55,.75,2.75,.155,wood)
    armchair((-.85,.35,0),math.radians(48)); armchair((.85,.35,0),math.radians(-48)); sidetable(0,.62); glassoftea(-.07,.58,.535); glassoftea(.08,.6,.535)
    sun(math.radians(24),math.radians(33),7.5); area((2.8,-3.8,3.4),(0,.8,.8),3.4,140,(1,.93,.84)); cam((0,-4.2,1.25),(0,.6,.72),46)
elif shot=='jug':
    windowwall(-1.6,.55,.75,2.75); screen(X,-1.6,.55,.75,2.75,.155,wood); sidetable(.1,.85); lathe(jug,(.1,.85,.535),clay,.006)
    for k,(h,le) in enumerate([(.55,(.2,-.05)),(.46,(-.18,.03)),(.62,(.02,.05))]): branch((.1,.85,.865),h,le,30,k+3)
    sun(math.radians(22),math.radians(33),8); area((2.8,-3.8,3.4),(0,.8,.8),3.4,130,(1,.93,.84)); cam((.05,-2.2,1.12),(.05,.85,1.02),58,f=4)
elif shot=='light':
    windowwall(-1.9,.75,.4,3.0); screen(X,-1.9,.75,.4,3.0,.155,wood); sun(math.radians(20),math.radians(35),8); area((2.8,-3.8,3.4),(0,.8,.8),3.4,120,(1,.93,.84)); cam((.5,-3.2,1.5),(-.1,1.4,1.4),50)
r=sc.render; r.engine='CYCLES'; c=sc.cycles; c.samples=spp; c.use_adaptive_sampling=True; c.adaptive_threshold=.03; c.use_denoising=True; c.denoiser='OPENIMAGEDENOISE'; c.max_bounces=8; c.caustics_refractive=False; c.caustics_reflective=False
r.resolution_x=W; r.resolution_y=H; r.filepath=out; r.image_settings.file_format='PNG'; sc.view_settings.view_transform='AgX'; sc.view_settings.look='AgX - Medium High Contrast'; sc.view_settings.exposure=float(sys.argv[6]) if len(sys.argv)>6 else 0
bpy.ops.render.render(write_still=True)
