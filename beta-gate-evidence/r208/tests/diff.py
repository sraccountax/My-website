import sys
from PIL import Image, ImageChops
d,pg,w,m=sys.argv[1:5]
a=Image.open(f'{d}/{pg}-{w}-{m}.png').convert('RGB');b=Image.open(f'{d}/{pg}-{w}-auto-{m}.png').convert('RGB')
bb=ImageChops.difference(a,b).getbbox()
if not bb: print('identical'); sys.exit()
ca,cb=a.crop(bb),b.crop(bb);W=ca.width*2+8;S=Image.new('RGB',(W,ca.height),(255,0,0));S.paste(ca,(0,0));S.paste(cb,(ca.width+8,0))
if S.width>1400: S=S.resize((1400,int(S.height*1400/S.width)))
S.save(f'{d}/diff-{pg}-{w}-{m}.png');print(bb,S.size)
