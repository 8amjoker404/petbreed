import os,json,re,time,urllib.request,urllib.parse,urllib.error,sys
from pathlib import Path
ROOT=Path('/Users/mahjesty/Projects/petlov')
OUT=ROOT/'frontend/public/media/catalogue'
OUT.mkdir(parents=True,exist_ok=True)
UA='PetlovCatalogue/1.0 (real animal reference photographs; attribution retained)'
def request(url,timeout=30):
    req=urllib.request.Request(url,headers={'User-Agent':UA,'Accept':'image/avif,image/webp,image/apng,image/*,*/*;q=0.8'})
    return urllib.request.urlopen(req,timeout=timeout)
def clean(s):
    s=re.sub(r'<[^>]*>',' ',str(s or ''))
    return re.sub(r'\\s+',' ',s).strip()
def candidates(term):
    q=urllib.parse.urlencode({'action':'query','generator':'search','gsrsearch':'filetype:bitmap '+term,'gsrnamespace':6,'gsrlimit':10,'prop':'imageinfo','iiprop':'url|extmetadata','iiurlwidth':900,'format':'json'})
    try: data=json.load(request('https://commons.wikimedia.org/w/api.php?'+q))
    except Exception as e: print('SEARCH FAIL',term,e,flush=True); return []
    pages=sorted(data.get('query',{}).get('pages',{}).values(),key=lambda p:p.get('index',999))
    out=[]
    for p in pages:
        info=(p.get('imageinfo') or [{}])[0]; m=info.get('extmetadata') or {}
        lic=clean((m.get('LicenseShortName') or {}).get('value'))
        licurl=(m.get('LicenseUrl') or {}).get('value','')
        okay=bool(re.search(r'CC0|Public domain|CC BY(?:-SA)?(?: |$)',lic,re.I)) and ('public domain' in lic.lower() or 'cc0' in lic.lower() or 'creativecommons.org/licenses/by' in licurl.lower())
        desc=clean((m.get('ImageDescription') or {}).get('value'))
        if not okay or not info.get('thumburl') or re.search(r'ai[- ]generated|midjourney|stable diffusion',desc+' '+p.get('title',''),re.I): continue
        out.append({'title':p['title'].removeprefix('File:'),'url':info['thumburl'],'license':lic,'licenseUrl':licurl,'artist':clean((m.get('Artist') or m.get('Credit') or {}).get('value')) or 'Wikimedia Commons contributor','description':desc,'source':info.get('descriptionurl','https://commons.wikimedia.org/wiki/'+urllib.parse.quote(p['title'].replace(' ','_')))})
    return out
def save(term,filename):
    for attempt in range(3):
        for item in candidates(term):
            ext='.png' if '.png' in item['url'].lower() else '.jpg'
            target=OUT/(filename+ext)
            try:
                time.sleep(1.4)
                with request(item['url']) as resp,open(target,'wb') as f:
                    data=resp.read()
                    if len(data)<5000: raise ValueError('small image')
                    f.write(data)
                item['src']='/media/catalogue/'+target.name
                return item
            except Exception as e:
                print('IMAGE RETRY',term,str(e),flush=True); time.sleep(5)
        time.sleep(3)
    print('NO LICENSED IMAGE FOUND:',term,flush=True)
    return None
rows=json.load(open('/tmp/petlov-taxonomy.json'))
species={}
breeds={}
for r in rows:
    slug=r.get('species_slug')
    if not slug: continue
    species.setdefault(slug,{'slug':slug,'name':r['common_name'],'category':r['category_slug']})
    if r.get('breed_slug'):
        breeds.setdefault(slug+'/'+r['breed_slug'],{'slug':r['breed_slug'],'name':r['breed_name'],'species':slug,'category':r['category_slug']})
manifest={'generatedAt':time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime()),'source':'Wikimedia Commons','policy':'Only CC0, Public Domain, CC BY and CC BY-SA licensed photographs are included. Photographer and license attribution are retained for every file.','categories':{},'species':{},'breeds':{}}
tasks=[('species',k,v) for k,v in species.items()]+[('breed',k,v) for k,v in breeds.items()]
for i,(kind,key,item) in enumerate(tasks,1):
    safe=re.sub(r'[^a-z0-9-]','-',key.lower().replace('/','-'))
    image=save(item['name'],safe+'-1')
    if image:
        if kind=='species': manifest['species'][key]=[image]
        else: manifest['breeds'][key]=[image]
    else:
        if kind=='species': manifest['species'][key]=[]
        else: manifest['breeds'][key]=[]
    if i%10==0: print('SYNC',i,'/',len(tasks),'species',len(species),'breeds',len(breeds),flush=True)
for key,item in species.items():
    manifest['categories'].setdefault(item['category'],[]).append({'slug':key,'name':item['name'],'images':manifest['species'].get(key,[])})
with open(OUT/'catalogue.json','w') as f: json.dump(manifest,f,indent=2)
print('DONE',json.dumps({'species':len(species),'breeds':len(breeds),'speciesWithPhoto':sum(bool(v) for v in manifest['species'].values()),'breedsWithPhoto':sum(bool(v) for v in manifest['breeds'].values()),'directory':str(OUT)}),flush=True)
