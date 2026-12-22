from PIL import Image,ImageDraw,ImageFont
F=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',34);R='/mnt/project-files/hero-new/'
o=Image.new('RGB',(3328,60+1100+60+1380),'#1c1b1a');d=ImageDraw.Draw(o)
a=Image.open(R+'work/head/front.png').convert('RGB').crop((190,20,1440,1270)).resize((1100,1100),3)
b=Image.open('k3.png').convert('RGB');c=Image.open('k1.png').convert('RGB')
for i,(p,t) in enumerate(((a,'Your picture'),(b,'Before'),(c.crop((0,0,1100,1100)),'Now, in the game\'s light'))):o.paste(p,(i*1112,60));d.text((i*1112+16,30),t,font=F,fill='#eee',anchor='lm')
p=Image.open(R+'work/clean-front.png').convert('RGB');p=p.resize((round(p.width*1380/p.height),1380),3);g=Image.open('k2.png').convert('RGB')
P=[p.crop((20,0,p.width-20,1380))]+[g.crop((1500*i+350,60,1500*i+1150,1440)) for i in(0,1,2)];x=0
for i in P:o.paste(i,(x,1220));x+=i.width+12
d.text((16,1190),'Whole figure',font=F,fill='#eee',anchor='lm');print(x)
o=o.crop((0,0,max(x-12,0),o.height));o=o.resize((o.width*3//4,o.height*3//4),3);o.save(R+'new-head.jpg',quality=90)
