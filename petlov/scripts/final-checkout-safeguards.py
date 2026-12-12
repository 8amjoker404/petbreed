from pathlib import Path
p=Path("/Users/mahjesty/Projects/petlov/frontend/src/pages/CatalogPages.tsx")
s=p.read_text()
old="""      const items = (care.data?.groups.essential || []).map((item) => ({
        code: item.code,
        decision: String(form.get(`${item.code}-decision`) || 'already_owned'),
        sku: String(form.get(`${item.code}-sku`) || ''),
        evidenceNote: String(form.get(`${item.code}-evidence`) || ''),
      }));"""
new="""      const items = (care.data?.groups.essential || []).map((item) => ({
        code: item.code,
        decision: String(form.get(`${item.code}-decision`) || ''),
        sku: String(form.get(`${item.code}-sku`) || ''),
        evidenceNote: String(form.get(`${item.code}-evidence`) || ''),
      }));
      for (const item of care.data?.groups.essential || []) {
        const choice = items.find((entry) => entry.code === item.code);
        if (!choice?.decision) throw new Error(`Please confirm the ${item.title.toLowerCase()} requirement.`);
        if (item.evidenceRequired && choice.decision === 'already_owned' && !choice.evidenceNote.trim()) {
          throw new Error(`Please describe the ${item.title.toLowerCase()} you already have.`);
        }
      }"""
if old not in s: raise SystemExit("care decision block not found")
s=s.replace(old,new,1)
old="""      const asset = selected.kind === 'crypto' ? String(form.get('asset') || 'BTC') : '';
      return api<{ payment: { id: string } }>('/checkout', {
        method: 'POST',
        body: JSON.stringify({
          listingId: id,
          carePackageId: pack.id,
          methodCode,
          ...(asset ? { assetCode: asset, networkCode: asset === 'ETH' || asset === 'USDC' ? 'ethereum' : 'bitcoin' } : {}),
        }),
      });"""
new="""      const asset = selected.kind === 'crypto' ? String(form.get('asset') || selected.assets[0] || '') : '';
      try {
        return await api<{ payment: { id: string } }>('/checkout', {
          method: 'POST',
          body: JSON.stringify({
            listingId: id,
            carePackageId: pack.id,
            methodCode,
            ...(asset ? { assetCode: asset, networkCode: asset === 'ETH' || asset === 'USDC' ? 'ethereum' : 'bitcoin' } : {}),
          }),
        });
      } catch (reason) {
        await api(`/listings/${id}/release`, { method: 'POST' }).catch(() => undefined);
        throw reason;
      }"""
if old not in s: raise SystemExit("checkout call block not found")
s=s.replace(old,new,1)
s=s.replace("name={item.code + '-evidence'} placeholder=\"Add a short note…\" required", "name={item.code + '-evidence'} placeholder=\"Add a short note…\"")
p.write_text(s)