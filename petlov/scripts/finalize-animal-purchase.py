from pathlib import Path
p=Path("/Users/mahjesty/Projects/petlov/frontend/src/pages/CatalogPages.tsx")
s=p.read_text()
needle="  const related = useQuery({ queryKey: ['related', id], queryFn: () => api<ListingCardData[]>(`/listings/${id}/related`) });"
insert=needle+"""
  const reservations = useQuery({
    queryKey: ['my-reservations', account?.id],
    enabled: Boolean(account),
    queryFn: () => api<{ listingId: string; status: string }[]>('/me/reservations'),
  });"""
s=s.replace(needle,insert,1)
s=s.replace("  const purchasable = animal.purpose === 'sale' && ['published', 'reserved'].includes(animal.status || '');","  const reservedByMe = (reservations.data || []).some((reservation) => reservation.listingId === id && reservation.status === 'active');\n  const purchasable = animal.purpose === 'sale' && (animal.status === 'published' || (animal.status === 'reserved' && reservedByMe));",1)
s=s.replace("  \\nif (!detail.data && breedDetail.data) {","\\n  if (!detail.data && breedDetail.data) {",1)
p.write_text(s)