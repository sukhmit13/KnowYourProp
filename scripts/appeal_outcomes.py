# How past appeals ended, by how many of the ten nearest similar homes were assessed lower.
# Uses the same matching rules as server/appealComps.ts. Free County data, no names read.
# One run covers one Chicago township (70 to 77) and one tax year:  python3 scripts/appeal_outcomes.py 77 2025 <folder>
# Each row written: office, homes lower, gap, result, size of the cut, two buildings. The totals go in shared/appealOutcomes.ts.
import json,math,sys,urllib.request,urllib.parse,collections,statistics as st
from concurrent.futures import ThreadPoolExecutor
B='https://datacatalog.cookcountyil.gov/resource/'
def q(d,sel,where,off=0,lim=50000):
    for t in range(3):
        try: return json.load(urllib.request.urlopen(B+d+'.json?'+urllib.parse.urlencode({'$select':sel,'$where':where,'$limit':lim,'$offset':off,'$order':'pin'}),timeout=80))
        except Exception as e: err=e
    raise err
F=lambda v:float(v or 0)
tw,Y=sys.argv[1],int(sys.argv[2])
with ThreadPoolExecutor(8) as ex:
    fp=[ex.submit(q,'pabr-t5kh','pin,lat,lon,nbhd_code,class',f"year=2026 AND township_code='{tw}' AND class between '202' and '295'",o) for o in range(0,250000,50000)]
    fc=[ex.submit(q,'x54s-btds','pin,char_bldg_sf,char_yrblt,pin_num_cards,tieback_proration_rate',f"year={Y} AND township_code='{tw}'",o) for o in range(0,250000,50000)]
    fv=[ex.submit(q,'uzyt-m557','pin,class,mailed_bldg,mailed_tot,certified_bldg,certified_tot',f"year={Y} AND township_code='{tw}' AND class between '202' and '295'",o) for o in range(0,250000,50000)]
    fb=ex.submit(q,'7pny-nedm','pin,result,assessor_totalvalue,bor_totalvalue',f"tax_year={Y} AND township_code='{tw}' AND class between '202' and '295'")
    fa=ex.submit(q,'y282-6ig3','pin,change,mailed_tot,certified_tot',f"year={Y} AND township_code='{tw}' AND class between '202' and '295'")
    P=[r for f in fp for r in f.result()];C=[r for f in fc for r in f.result()];V={r['pin']:r for f in fv for r in f.result()}
    try: Bd=fb.result()
    except Exception as e: Bd=[];print('board',e)
    try: A=fa.result()
    except Exception as e: A=[];print('assr',e)
print(tw,len(P),len(C),len(V),len(Bd),len(A))
ok={'202','203','204','205','206','207','208','209','210','211','212','234','278','295'}
cc=collections.defaultdict(list)
for c in C: cc[c['pin']].append(c)
size={};two=set()
for p,l in cc.items():
    if len(l)>2 or any((F(c.get('tieback_proration_rate')) or 1)<.999 or F(c.get('pin_num_cards'))>len(l) or not F(c.get('char_bldg_sf')) for c in l): continue
    big=max(l,key=lambda c:F(c['char_bldg_sf'])); size[p]=(sum(F(c['char_bldg_sf']) for c in l),F(big.get('char_yrblt')))
    if len(l)==2: two.add(p)
G=collections.defaultdict(list)
for p in P:
    if p['pin'] in size and p['pin'] in V and p.get('lat') and p['class'] in ok: G[(p['nbhd_code'],p['class'])].append((p['pin'],float(p['lat'])*69,float(p['lon'])*69*math.cos(math.radians(41.9))))
loc={h[0]:(k,h) for k,l in G.items() for h in l}
def count(pin,stage):
    if pin not in loc: return
    k,me=loc[pin]; s,y=size[pin]; b=F(V[pin].get(stage+'_bldg'))
    if not b or not y: return
    own=b*10/s; c=[]
    for h in G[k]:
        if h[0]==pin or (h[0] in two and pin not in two): continue
        m=math.hypot(h[1]-me[1],h[2]-me[2])
        if m>.5: continue
        s2,y2=size[h[0]]
        if .85*s<=s2<=1.15*s and y2 and abs(y2-y)<=40:
            v=F(V[h[0]].get(stage+'_bldg'))
            if v: c.append((m,abs(y2-y),v*10/s2))
    for mi,ag in((.25,15),(.25,40),(.5,40)):
        t=sorted(x for x in c if x[0]<=mi and x[1]<=ag)
        if len(t)>=10: break
    t=t[:10]
    if len(t)<10: return
    return sum(round(x[2])<round(own) for x in t),own/st.median(x[2] for x in t)-1
out=[]
for r in A:
    x=count(r['pin'],'mailed')
    if x: 
        a,b=F(r.get('mailed_tot')),F(r.get('certified_tot')); out.append(('assessor',*x,'cut' if 0<b<a else 'up' if b>a else 'same',(1-b/a) if a and b else 0,r['pin'] in two))
for r in Bd:
    x=count(r['pin'],'certified')
    if x:
        a,b=F(r.get('assessor_totalvalue')),F(r.get('bor_totalvalue')); out.append(('board',*x,'cut' if 0<b<a else 'up' if b>a else 'same',(1-b/a) if a and b else 0,r['pin'] in two))
json.dump(out,open(f'{sys.argv[3]}/{Y}_{tw}.json','w')); print(collections.Counter((o[0],o[3]) for o in out))
