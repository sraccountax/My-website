# Contact sheet: desktop light|dark on top, phone light|dark|auto-light|auto-dark below; plus auto-vs-manual pixel check.
import sys
from PIL import Image, ImageChops, ImageDraw
d,page=sys.argv[1],sys.argv[2]; sc=float(sys.argv[3]) if len(sys.argv)>3 else 0.5
def im(k):
    try: return Image.open(f'{d}/{page}-{k}.png').convert('RGB')
    except Exception: return None
for w in ('1440','390'):
    for m in ('light','dark'):
        a,b=im(f'{w}-{m}'),im(f'{w}-auto-{m}')
        if a and b:
            diff=ImageChops.difference(a,b).getbbox()
            print(f'auto-{m} vs {m} @{w}:', 'identical' if not diff else f'differs in {diff}')
top=[im('1440-light'),im('1440-dark')]; bot=[im('390-light'),im('390-dark')]
top=[x.resize((int(x.width*sc),int(x.height*sc))) for x in top if x]; bot=[x.resize((int(x.width*sc*1.1),int(x.height*sc*1.1))) for x in bot if x]
W=max(sum(x.width for x in top),sum(x.width for x in bot))+20; H=(max([x.height for x in top] or [0]))+(max([x.height for x in bot] or [0]))+10
S=Image.new('RGB',(W,H),(128,128,128)); x=0
for t in top: S.paste(t,(x,0)); x+=t.width+10
x=0; y=(max([t.height for t in top] or [0]))+10
for t in bot: S.paste(t,(x,y)); x+=t.width+10
S.save(f'{d}/{page}-sheet.png'); print('sheet',S.size)
