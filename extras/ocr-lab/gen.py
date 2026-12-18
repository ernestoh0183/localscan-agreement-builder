# Synthetic OCR test set generator (all data invented).
import json, math, random, os
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageEnhance
random.seed(7)
OUT='/tmp/ocrlab/gen'
F='/usr/share/fonts/truetype/'
def font(name,size): return ImageFont.truetype(F+name,size)
MONO_B='dejavu/DejaVuSansMono-Bold.ttf'; MONO='dejavu/DejaVuSansMono.ttf'
SANS='dejavu/DejaVuSans.ttf'; SANS_B='dejavu/DejaVuSans-Bold.ttf'
FREE_B='freefont/FreeSansBold.ttf'; FREE='freefont/FreeSans.ttf'
def luhn_complete(prefix,length):
    digs=[int(c) for c in prefix]
    while len(digs)<length-1: digs.append(random.randint(0,9))
    s=0
    for i,d in enumerate(reversed(digs)):
        if i%2==0:
            d*=2
            if d>9:d-=9
        s+=d
    return ''.join(map(str,digs))+str((10-s%10)%10)
def grp(n):
    if len(n)==15: return f"{n[:4]} {n[4:10]} {n[10:]}"
    return ' '.join(n[i:i+4] for i in range(0,len(n),4))

def gradient(w,h,c1,c2):
    im=Image.new('RGB',(w,h)); d=ImageDraw.Draw(im)
    for x in range(w):
        t=x/w; d.line([(x,0),(x,h)],fill=tuple(int(c1[i]*(1-t)+c2[i]*t) for i in range(3)))
    return im
def texture(im,amount=18):
    px=im.load(); w,h=im.size
    for _ in range(w*h//6):
        x=random.randrange(w); y=random.randrange(h); r,g,b=px[x,y]; k=random.randint(-amount,amount)
        px[x,y]=(max(0,min(255,r+k)),max(0,min(255,g+k)),max(0,min(255,b+k)))
    return im

CARD_STYLES=[
 dict(name='navy', bg=((10,25,70),(30,60,140)), ink=(235,235,240), sub=(200,200,210)),
 dict(name='black', bg=((15,15,18),(55,55,60)), ink=(215,215,215), sub=(170,170,170)),
 dict(name='red', bg=((150,10,20),(220,40,50)), ink=(255,255,255), sub=(255,220,220)),
 dict(name='silver', bg=((205,208,212),(165,170,178)), ink=(25,25,30), sub=(60,60,70)),
 dict(name='white', bg=((250,250,250),(225,235,245)), ink=(20,30,60), sub=(70,80,100)),
 dict(name='teal', bg=((0,110,120),(0,170,160)), ink=(250,250,250), sub=(220,240,240)),
]
BANKS=['WELLS FARGO','BANK OF AMERICA','CAPITAL ONE','CHASE','NAVY FEDERAL','TD BANK','PNC BANK','DISCOVER']
FIRST=['CARLOS','MARIA','JOSE','ANA','LUIS','SOFIA','PEDRO','ELENA','JORGE','LAURA','MIGUEL','ROSA']
LAST=['GARCIA','RAMIREZ','TORRES','FLORES','RIVERA','MORALES','ORTIZ','CASTILLO','VARGAS','MENDOZA','RUIZ','SALAZAR']
def person():
    return random.choice(FIRST), random.choice(LAST)+random.choice(['',' '+random.choice(LAST)])

W,H=1012,638  # ~ card at 300dpi
def card_front(st,bank,pan,exp,holder,net):
    im=gradient(W,H,*st['bg']); im=texture(im); d=ImageDraw.Draw(im)
    d.text((60,50),bank,font=font(SANS_B,54),fill=st['ink'])
    d.rounded_rectangle((90,230,220,330),18,fill=(200,170,90))  # chip
    d.text((70,385),grp(pan),font=font(MONO_B,74 if len(pan)==16 else 66),fill=st['ink'])
    d.text((300,485),'VALID',font=font(SANS,20),fill=st['sub']); d.text((300,507),'THRU',font=font(SANS,20),fill=st['sub'])
    d.text((370,486),exp,font=font(MONO_B,44),fill=st['ink'])
    d.text((70,555),holder,font=font(MONO_B,44),fill=st['ink'])
    d.text((W-260,540),net,font=font(FREE_B,64),fill=st['ink'])
    return im
def card_back(st,bank,cvv,phone,pan=None,exp=None,label='CVV'):
    im=Image.new('RGB',(W,H),(245,245,245)) if st['name'] in('silver','white') else gradient(W,H,*st['bg'])
    im=texture(im); d=ImageDraw.Draw(im)
    d.rectangle((0,60,W,180),fill=(20,20,20))  # magstripe
    d.rectangle((60,230,700,310),fill=(235,232,220))
    for x in range(60,700,14): d.line([(x,230),(x+40,310)],fill=(210,205,190),width=3)
    ink=st['ink'] if st['name'] not in('silver','white') else (20,20,20)
    if pan:
        d.text((60,340),grp(pan),font=font(MONO_B,52),fill=ink)
        d.text((60,420),'EXP '+exp,font=font(MONO_B,40),fill=ink)
        d.text((420,420),label+' '+cvv,font=font(MONO_B,40),fill=ink)
    else:
        if st['name']=='black':
            # last4 + CVV printed on the signature strip itself
            d.text((470,248),'4321 '+cvv,font=font('dejavu/DejaVuSansMono-Oblique.ttf',40),fill=(20,20,20))
        else:
            d.rectangle((712,236,872,304),fill=(255,255,255))
            d.text((730,245),cvv,font=font('dejavu/DejaVuSansMono-BoldOblique.ttf',44),fill=(20,20,20))
            d.text((730,320),label,font=font(SANS,22),fill=ink)
    d.text((60,520),'Customer Service 1-800-555-0'+str(random.randint(100,999)),font=font(SANS,26),fill=ink)
    d.text((60,560),'This card is issued by '+bank.title()+' pursuant to a license.',font=font(SANS,24),fill=ink)
    return im

def id_us(first,last,street,city,st,zp):
    im=Image.new('RGB',(W,H),(236,240,232)); d=ImageDraw.Draw(im)
    for y in range(0,H,9): d.line([(0,y),(W,y+40)],fill=(220,228,235),width=2)
    d.rectangle((0,0,W,90),fill=(30,70,140)); d.text((30,18),'DRIVER\'S LICENSE  ·  SAMPLE STATE',font=font(SANS_B,44),fill=(255,255,255))
    d.rectangle((40,130,300,470),fill=(170,180,190))
    d.text((340,120),'4d DLN  S-'+''.join(str(random.randint(0,9)) for _ in range(9)),font=font(SANS_B,30),fill=(20,20,20))
    d.text((340,170),'1',font=font(SANS,22),fill=(170,20,20)); d.text((370,165),last,font=font(SANS_B,38),fill=(10,10,10))
    d.text((340,220),'2',font=font(SANS,22),fill=(170,20,20)); d.text((370,215),first,font=font(SANS_B,38),fill=(10,10,10))
    d.text((340,275),'8',font=font(SANS,22),fill=(170,20,20)); d.text((370,270),street,font=font(SANS,32),fill=(10,10,10))
    d.text((370,310),f'{city}, {st} {zp}',font=font(SANS,32),fill=(10,10,10))
    d.text((340,370),'3 DOB 04/12/1988   4b EXP 04/12/2031',font=font(SANS,28),fill=(10,10,10))
    d.text((340,420),'15 SEX M   16 HGT 5\'-09"   18 EYES BRO',font=font(SANS,24),fill=(10,10,10))
    return im

def mrz_cd(s):
    w=[7,3,1]; tot=0
    for i,c in enumerate(s):
        v=int(c) if c.isdigit() else (ord(c)-55 if c.isalpha() else 0)
        tot+=v*w[i%3]
    return str(tot%10)
def passport(first,last,ctry):
    W2,H2=1250,880
    im=Image.new('RGB',(W2,H2),(240,236,225)); d=ImageDraw.Draw(im)
    for y in range(0,H2,7): d.line([(0,y),(W2,y)],fill=(230,224,212))
    d.text((40,30),'PASAPORTE / PASSPORT',font=font(SANS_B,40),fill=(40,40,90))
    d.rectangle((40,110,330,500),fill=(180,180,185))
    y=110
    for lab,val in [('Apellidos / Surname',last),('Nombres / Given names',first),('Nacionalidad / Nationality',ctry),('Fecha de nacimiento / Date of birth','12 MAR 1990'),('Pasaporte No. / Passport No.','X1234567')]:
        d.text((370,y),lab,font=font(SANS,22),fill=(90,60,60)); d.text((370,y+26),val,font=font(SANS_B,32),fill=(10,10,10)); y+=78
    l1=('P<'+ctry+last.replace(' ','<')+'<<'+first.replace(' ','<')).ljust(44,'<')[:44]
    num='X1234567<'; dob='900312'; exp='320311'
    l2=num+mrz_cd(num)+ctry+dob+mrz_cd(dob)+'M'+exp+mrz_cd(exp)+'<'*14+mrz_cd('<'*14)
    comp=num+mrz_cd(num)+dob+mrz_cd(dob)+exp+mrz_cd(exp)+'<'*14+mrz_cd('<'*14)
    l2=l2+mrz_cd(comp); l2=l2[:44]
    mf=font(MONO,38)
    d.text((40,700),l1,font=mf,fill=(15,15,15)); d.text((40,770),l2,font=mf,fill=(15,15,15))
    return im
def td1(first,last):
    im=Image.new('RGB',(W,H),(232,238,244)); d=ImageDraw.Draw(im)
    d.text((30,20),'EMPLOYMENT AUTHORIZATION CARD',font=font(SANS_B,36),fill=(30,50,100))
    d.text((330,100),'Surname',font=font(SANS,20),fill=(120,40,40)); d.text((330,124),last,font=font(SANS_B,32),fill=(0,0,0))
    d.text((330,175),'Given Name',font=font(SANS,20),fill=(120,40,40)); d.text((330,199),first,font=font(SANS_B,32),fill=(0,0,0))
    d.rectangle((30,100,300,400),fill=(180,185,190))
    mf=font(MONO,34)
    l1='IAUSA0000000001SRC0000000000<<'[:30]
    l2='9003121M3203116VEN<<<<<<<<<<<4'
    l3=(last.replace(' ','<')+'<<'+first.replace(' ','<')).ljust(30,'<')[:30]
    for i,l in enumerate([l1,l2,l3]): d.text((30,450+i*55),l,font=mf,fill=(10,10,10))
    return im
def consular(first,last1,last2,street,city,st,zp):
    im=Image.new('RGB',(W,H),(245,240,230)); d=ImageDraw.Draw(im)
    for x in range(0,W,12): d.line([(x,0),(x+60,H)],fill=(232,225,210))
    d.text((30,20),'MATRICULA CONSULAR',font=font(SANS_B,40),fill=(20,90,50))
    d.rectangle((30,100,290,420),fill=(185,185,185))
    y=100
    for lab,val in [('PRIMER APELLIDO',last1),('SEGUNDO APELLIDO',last2),('NOMBRES',first)]:
        d.text((320,y),lab,font=font(SANS,20),fill=(90,90,90)); d.text((320,y+24),val,font=font(SANS_B,34),fill=(0,0,0)); y+=80
    d.text((320,y),'DOMICILIO',font=font(SANS,20),fill=(90,90,90)); d.text((320,y+24),f'{street} {city} {st} {zp}',font=font(SANS,28),fill=(0,0,0))
    return im
def crm(first,last,phone,email,street,city,st,zp,dark=False,scale=1):
    w,h=270*scale,170*scale
    bg=(32,34,38) if dark else (255,255,255)
    im=Image.new('RGB',(w,h),bg); d=ImageDraw.Draw(im)
    blue=(90,160,240) if dark else (40,110,200); gray=(200,200,200) if dark else (90,90,90)
    d.text((8*scale,6*scale),f'{first.title()} {last.title()}',font=font(FREE,int(15*scale)),fill=blue)
    d.text((8*scale,30*scale),f'{phone}  |  ${random.randint(18,60)},{random.randint(100,999)} /mo'.replace(',','',0),font=font(FREE,int(12*scale)),fill=gray)
    d.text((8*scale,50*scale),email,font=font(FREE,int(12*scale)),fill=blue)
    d.text((8*scale,70*scale),f'{street}, {city}, {st} {zp}',font=font(FREE,int(11*scale)),fill=gray)
    d.text((24*scale,96*scale),'Pre-Qual',font=font(FREE,int(12*scale)),fill=blue)
    d.text((24*scale,120*scale),'Credit Report',font=font(FREE,int(12*scale)),fill=blue)
    d.text((8*scale,146*scale),'Income Report',font=font(FREE,int(12*scale)),fill=blue)
    return im

# ---- degradations ----
def v_clean(im): return im
def v_lowres(im):
    w,h=im.size; return im.resize((int(w*0.42),int(h*0.42)),Image.BILINEAR)
def v_rot(deg): return lambda im: im.rotate(deg,expand=True)
def v_photo(im):
    w,h=im.size
    canvas=Image.new('RGB',(int(w*1.35),int(h*1.45)),(120,95,70)); canvas=texture(canvas,30)
    tilt=im.rotate(random.uniform(-6,6),expand=True,fillcolor=(120,95,70))
    canvas.paste(tilt,((canvas.size[0]-tilt.size[0])//2,(canvas.size[1]-tilt.size[1])//2))
    # uneven lighting + glare
    ov=Image.new('L',canvas.size,0); od=ImageDraw.Draw(ov)
    gx,gy=random.randint(canvas.size[0]//3,canvas.size[0]*2//3),random.randint(canvas.size[1]//4,canvas.size[1]//2)
    od.ellipse((gx-160,gy-70,gx+160,gy+70),fill=170); ov=ov.filter(ImageFilter.GaussianBlur(45))
    canvas=Image.composite(Image.new('RGB',canvas.size,(255,255,250)),canvas,ov)
    canvas=ImageEnhance.Brightness(canvas).enhance(random.uniform(0.8,0.95))
    canvas=canvas.filter(ImageFilter.GaussianBlur(1.3))
    canvas=canvas.resize((int(canvas.size[0]*0.8),int(canvas.size[1]*0.8)))
    return canvas
def v_blurjpeg(im): return im.filter(ImageFilter.GaussianBlur(1.8))

VARIANTS={'clean':v_clean,'lowres':v_lowres,'rot90':v_rot(90),'rot180':v_rot(180),'photo':v_photo,'blur':v_blurjpeg}
cases=[]
def save(im,name,mode,truth,variants):
    for vn in variants:
        out=VARIANTS[vn](im.copy()).convert('RGB')
        fn=f'{OUT}/{name}_{vn}.jpg'; out.save(fn,quality=55 if vn in('photo','blur') else 88)
        cases.append(dict(file=fn,mode=mode,truth=truth,variant=vn,doc=name))

ALLV=['clean','lowres','rot90','rot180','photo','blur']
nets=[('4',16,'VISA'),('51',16,'mastercard'),('37',15,'AMEX'),('6011',16,'DISCOVER'),('4',16,'VISA'),('55',16,'mastercard')]
for i,st in enumerate(CARD_STYLES):
    pre,ln,net=nets[i]; pan=luhn_complete(pre,ln); exp=f'{random.randint(1,12):02d}/{random.randint(27,32)}'
    f,l=person(); holder=f+' '+l; bank=BANKS[i]
    cvv=''.join(str(random.randint(0,9)) for _ in range(4 if ln==15 else 3))
    save(card_front(st,bank,pan,exp,holder,net),f'card{i}_{st["name"]}_front','card',dict(num=pan,exp=exp,holder=holder,bank=bank),ALLV)
    if i in (0,3,4):
        save(card_back(st,bank,cvv,'',pan,exp,label=['CVV','SECURITY CODE','CVC'][i%3]) ,f'card{i}_{st["name"]}_back_full','card',dict(num=pan,exp=exp,cvv=cvv),['clean','lowres','rot180','photo'])
    else:
        save(card_back(st,bank,cvv,''),f'card{i}_{st["name"]}_back','card',dict(cvv=cvv),['clean','rot180','photo'])
for i in range(3):
    f,l=person(); zp=f'{random.randint(60601,61930)}'
    save(id_us(f,l,f'{random.randint(10,9999)} {random.choice(["OAK","ELM","PINE","MAPLE"])} {random.choice(["ST","AVE","RD","DR"])}',random.choice(['SPRINGFIELD','RIVERTON','CENTERVILLE']),'IL',zp),f'idus{i}','id',dict(name=f+' '+l,zip=zp),ALLV)
for i,c in enumerate(['VEN','HND','SLV']):
    f,l=person(); f=f+' '+random.choice(FIRST)
    save(passport(f,l,c),f'passport{i}','id',dict(name=f+' '+l),ALLV)
f,l=person(); save(td1(f,l),'ead0','id',dict(name=f+' '+l),ALLV)
f=random.choice(FIRST); l1,l2=random.choice(LAST),random.choice(LAST); zp='75201'
save(consular(f,l1,l2,'500 MAIN ST','DALLAS','TX',zp),'consular0','id',dict(name=f+' '+l1+' '+l2,zip=zp),ALLV)
for i,(dark,sc) in enumerate([(False,1),(False,2),(True,1),(False,1)]):
    f,l=person(); zp=f'{random.randint(60601,61930)}'
    ph=f'({random.randint(201,989)}) {random.randint(201,989)}-{random.randint(1000,9999)}'
    em=(f[0]+l.split()[0]).lower()+str(random.randint(10,99))+'@example.com'
    save(crm(f,l,ph,em,f'{random.randint(10,999)} North Test Avenue','Springfield','IL',zp,dark,sc),f'crm{i}','client',dict(name=(f+' '+l).title(),phone=ph,email=em,zip=zp),['clean'] if i<3 else ['clean','lowres','photo'])
json.dump(cases,open('/tmp/ocrlab/cases.json','w'),indent=0)
print(len(cases))
