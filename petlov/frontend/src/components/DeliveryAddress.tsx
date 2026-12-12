import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import { Select } from './Select';

export type DeliveryAddressValue = {
  recipient: string;
  line1: string;
  line2: string;
  city: string;
  region: string;
  postalCode: string;
  countryCode: string;
  phone: string;
};

export function addressFromForm(data: FormData): DeliveryAddressValue {
  return {
    recipient: String(data.get('recipient') || '').trim(),
    line1: String(data.get('line1') || '').trim(),
    line2: String(data.get('line2') || '').trim(),
    city: String(data.get('city') || '').trim(),
    region: String(data.get('region') || '').trim(),
    postalCode: String(data.get('postalCode') || '').trim(),
    countryCode: String(data.get('country') || '').trim(),
    phone: String(data.get('phone') || '').trim(),
  };
}

export function DeliveryAddressFields({ country = 'US', legend = 'Delivery address', initial, lockedCountry, onCountryChange, onLocationChange, deliveryOnly=false }: { country?: string; legend?: string; lockedCountry?:string; deliveryOnly?:boolean; onCountryChange?:(country:string)=>void; onLocationChange?:(field:"city"|"region",value:string)=>void; initial?: Partial<{[K in keyof DeliveryAddressValue]: string | null}> }) {
  const countries = useQuery({ queryKey: ['countries'], queryFn: () => api<{ code: string; name: string; deliveryConfigured?:number }[]>('/countries') });
  const [selectedCountry,setSelectedCountry]=useState(initial?.countryCode||country);
  const postalOptional=['AE','HK','MO','QA','PA','JM','BS','BZ','FJ','GH','IE'].includes(selectedCountry);
  return (
    <fieldset className="delivery-fields">
      <legend>{legend}</legend>
      <label className="field address-country-field">
        <span>Country</span>
        <Select name="country" required flags searchable loading={countries.isLoading} value={selectedCountry} onChange={e=>{setSelectedCountry(e.target.value);onCountryChange?.(e.target.value)}} options={(countries.data || []).map((item) => ({ value: item.code, label: item.name, description:deliveryOnly&&item.deliveryConfigured===0?'Delivery unavailable':undefined, disabled:!!lockedCountry&&item.code!==lockedCountry }))} />
      {lockedCountry&&<small className="address-country-note">Delivery country is fixed to the country used for this order.</small>}
      </label>
      <label className="field"><span>Recipient</span><input name="recipient" defaultValue={initial?.recipient||''} required autoComplete="name" /></label>
      <label className="field"><span>Street address</span><input name="line1" defaultValue={initial?.line1||''} required autoComplete="address-line1" /></label>
      <label className="field"><span>Apartment, suite (optional)</span><input name="line2" defaultValue={initial?.line2||''} autoComplete="address-line2" /></label>
      <label className="field"><span>City</span><input name="city" onChange={e=>onLocationChange?.("city",e.target.value)} defaultValue={initial?.city||''} required autoComplete="address-level2" /></label>
      <label className="field"><span>State or region</span><input name="region" onChange={e=>onLocationChange?.("region",e.target.value)} defaultValue={initial?.region||''} autoComplete="address-level1" /></label>
      <label className="field"><span>Postal code{postalOptional?' (optional)':''}</span><input name="postalCode" defaultValue={initial?.postalCode||''} required={!postalOptional} autoComplete="postal-code" /></label>
      <label className="field"><span>Phone</span><input name="phone" defaultValue={initial?.phone||''} type="tel" autoComplete="tel" placeholder="For the delivery" /></label>
    </fieldset>
  );
}
