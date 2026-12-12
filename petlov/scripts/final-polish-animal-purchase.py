from pathlib import Path
p=Path("/Users/mahjesty/Projects/petlov/frontend/src/pages/CatalogPages.tsx")
s=p.read_text()
s=s.replace("queryKey: ['pay-methods', account?.countryCode],", "queryKey: ['pay-methods', account?.countryCode, listing.data?.currency],", 1)
s=s.replace("enabled: Boolean(account),\n    queryFn: () => api<{ code: string; name: string; kind: string; availability: string; message: string | null; assets: string[] }[]>(`/payments/methods?country=${account?.countryCode || 'US'}&currency=USD&category=animal`),", "enabled: Boolean(account && listing.data),\n    queryFn: () => api<{ code: string; name: string; kind: string; availability: string; message: string | null; assets: string[] }[]>(`/payments/methods?country=${account?.countryCode || 'US'}&currency=${listing.data?.currency || 'USD'}&category=animal`),", 1)
s=s.replace("<textarea name={item.code + '-evidence'} placeholder=\"Add a short note…\" />", "<textarea name={item.code + '-evidence'} placeholder=\"Add a short note…\" required />", 1)
p.write_text(s)