import json,sys,re,collections
res=[]
for f in sys.argv[1:]: res+=json.load(open(f))
cases={c['file'].split('/')[-1]:c for c in json.load(open('/tmp/ocrlab/cases.json'))}
norm=lambda s:re.sub(r'[^A-Z0-9]','',(s or '').upper())
tot=collections.defaultdict(lambda:[0,0]); byvar=collections.defaultdict(lambda:[0,0]); fails=[]
for r in res:
    c=cases.get(r['file']); 
    if not c: continue
    t=c['truth']; m=c['mode']
    checks={}
    if m=='card':
        if 'num' in t: checks['card.num']=norm(r['num'])==t['num']
        if 'exp' in t: checks['card.exp']=r['exp']==t['exp']
        if 'cvv' in t: checks['card.cvv']=r['cvv']==t['cvv']
        if 'holder' in t: checks['card.holder']=norm(r['holder'])==norm(t['holder'])
        if 'bank' in t: checks['card.bank']=norm(t['bank']) in norm(r['bank']) or norm(r['bank']) in norm(t['bank']) and r['bank']!=''
    elif m=='id':
        checks['id.name']=norm(r['idName'])==norm(t['name'])
        if 'zip' in t: checks['id.zip']=r['idZip']==t['zip']
    else:
        checks['crm.name']=norm(r['cName'])==norm(t['name']); checks['crm.phone']=r['cPhone']==t['phone']
        checks['crm.email']=r['cEmail']==t['email']; checks['crm.zip']=r['cZip']==t['zip']
    for k,ok in checks.items():
        tot[k][0]+=ok; tot[k][1]+=1; byvar[(c['doc'].split('_')[0][:5] if m!='card' else 'card',c['variant'])][0]+=ok; byvar[(c['doc'].split('_')[0][:5] if m!='card' else 'card',c['variant'])][1]+=1
        if not ok: fails.append((r['file'],k,{'card.num':r['num'],'card.exp':r['exp'],'card.cvv':r['cvv'],'card.holder':r['holder'],'card.bank':r['bank'],'id.name':r['idName'],'id.zip':r['idZip'],'crm.name':r['cName'],'crm.phone':r['cPhone'],'crm.email':r['cEmail'],'crm.zip':r['cZip']}[k]))
ok=sum(v[0] for v in tot.values()); n=sum(v[1] for v in tot.values())
print(f'TOTAL {ok}/{n} = {100*ok/n:.1f}%')
for k,v in sorted(tot.items()): print(f'  {k:12s} {v[0]}/{v[1]}')
print('By doc/variant:')
for k,v in sorted(byvar.items()): print(f'  {k[0]:6s} {k[1]:7s} {v[0]}/{v[1]}')
if '-v' in sys.argv[0:1] or True:
    open('/tmp/ocrlab/fails.txt','w').write('\n'.join(map(str,fails)))
