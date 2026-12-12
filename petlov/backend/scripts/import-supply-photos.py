import urllib.request,urllib.parse,json,pathlib,hashlib,time,re
root=pathlib.Path(__file__).resolve().parents[2]/'frontend/public/media/supplies'
root.mkdir(parents=True,exist_ok=True)
names={'litter':'Modkat Cat Litter Box White by Modko.jpg','carrier':'Dogtainers Pet Transport Clipper Cat Cage Plastic Travel Crate Labelled.jpg','lead':'PPD-Leash-PinkGreenStripes.jpg','bed':'Washable Dog Beds (248152059).jpg','hutch':'Bigger hutch.jpg','filter':'Fluval FX6 Canister Filter.jpg','dog-food':'Before and after the run, dogs get kibble soaked in hot water. (8ad5eba1-1dd8-b71c-07ac-69812134ef6e).jpg','litter-refill':'Fresh cat litter.JPG','leash':'Long-leash-for-dogs.jpg'}
manifest={}
headers={'User-Agent':'PetlovCatalogue/1.0 (local development; Wikimedia attribution)'}
def get(url):return urllib.request.urlopen(urllib.request.Request(url,headers=headers),timeout=20)
try:
 p={'action':'query','titles':'|'.join('File:'+v for v in names.values()),'prop':'imageinfo','iiprop':'url|extmetadata','format':'json'}
 pages=json.load(get('https://commons.wikimedia.org/w/api.php?'+urllib.parse.urlencode(p)))['query']['pages']
 for page in pages.values():
  key=next((k for k,v in names.items() if 'File:'+v==page['title']),None)
  if not key or not page.get('imageinfo'):continue
  info=page['imageinfo'][0]; m=info['extmetadata'];license=m.get('LicenseShortName',{}).get('value','')
  if not re.match(r'^(CC BY|CC0|Public domain)',license):continue
  try:
   data=get(info['url']).read(18000000)
   if not data.startswith(b'\xff\xd8'):continue
   (root/(key+'.jpg')).write_bytes(data)
   manifest[key]={'src':'/media/supplies/'+key+'.jpg','source':info['descriptionurl'],'license':license,'licenseUrl':m.get('LicenseUrl',{}).get('value',''),'author':re.sub('<[^>]+>','',m.get('Artist',{}).get('value',''))}
   print(key,len(data),flush=True)
  except Exception as e:print(key,str(e),flush=True)
  time.sleep(.5)
except Exception as e:print(e,flush=True)
(root/'credits.json').write_text(json.dumps(manifest,indent=2))
