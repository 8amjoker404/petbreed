function distanceKm(lat1, lon1, lat2, lon2) {
  const toRad = (value) => (Number(value) * Math.PI) / 180;
  const dLat = toRad(Number(lat2) - Number(lat1));
  const dLon = toRad(Number(lon2) - Number(lon1));
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  const km = Math.round(6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
  return Math.max(1, km);
}

function scaled(amount, rate, unit) {
  const raw = BigInt(amount) * BigInt(rate);
  const value = raw / BigInt(unit);
  if (value === 0n && raw > 0n) return 1n;
  return value;
}

function parcelCharge(grams, km, centsPer100g, centsPer100km) {
  return scaled(grams, centsPer100g, 100) + scaled(km, centsPer100km, 100);
}

function domesticZone(km) {
  const miles = Number(km) / 1.609344;
  for (const [maxMiles, zone] of [[50, 1], [150, 2], [300, 3], [600, 4], [1000, 5], [1400, 6], [1800, 7]]) {
    if (miles <= maxMiles) return zone;
  }
  return 8;
}

module.exports = { distanceKm, parcelCharge, domesticZone };
