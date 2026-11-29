import { decrypt } from '../common/crypto';

// The allow-list of UserProfile fields a client-facing document may print (ADR-0082). Business
// Address and Travel Base are two different concepts on the same model — a future Travel Base
// field must be deliberately added here before it can reach an invoice; it cannot arrive just by
// being added to UserProfile. See #1015.
export interface Letterhead {
  address: string | null;
  vatNumber: string | null;
  vatRate: number | null;
  bankDetails: string | null;
}

type LetterheadProfile = {
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  postcode: string | null;
  vatNumber: string | null;
  vatRate: number;
  bankDetails: string | null;
} | null;

export interface PostalAddress {
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  county?: string | null;
  postcode: string | null;
  country?: string | null;
}

// One formatter for every printed postal address: non-empty lines in order, the county before the
// postcode, and the country only when it isn't the GB default (#1096). A country on its own is not
// an address — a Contact's `country` defaults to GB, so it is set even when nothing else is.
export function formatAddress(address: PostalAddress | null): string | null {
  if (!address) return null;
  const lines = [address.addressLine1, address.addressLine2, address.city, address.county, address.postcode].filter(Boolean);
  if (lines.length === 0) return null;
  if (address.country && address.country !== 'GB') lines.push(address.country);
  return lines.join('\n');
}

export function buildLetterhead(profile: LetterheadProfile): Letterhead {
  return {
    // The letterhead prints only these four fields (ADR-0082) — profile county/country stay off it.
    address: profile
      ? formatAddress({
          addressLine1: profile.addressLine1,
          addressLine2: profile.addressLine2,
          city: profile.city,
          postcode: profile.postcode,
        })
      : null,
    vatNumber: profile?.vatNumber ?? null,
    vatRate: profile?.vatNumber ? (profile.vatRate ?? 20) : null,
    bankDetails: profile?.bankDetails ? decrypt(profile.bankDetails) : null,
  };
}
