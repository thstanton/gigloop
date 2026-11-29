// A working Google Places mock for specs and stories that drive VenuePlaceSearch's suggestion path.
//
// Install it before the component mounts: `loadPlaces()` caches its first result for the module's
// lifetime, so a file whose earlier test saw the failing `google-maps-stub` cannot switch to this
// mock part-way through. Free of vitest so stories can import it too.

export interface MockAddressComponent {
  types: string[];
  longText: string;
  shortText: string;
}

export interface MockPlace {
  displayName: string;
  /** The resolved Place's types (populated by fetchFields), e.g. ['establishment'] or ['premise']. */
  types: string[];
  addressComponents: MockAddressComponent[];
  id?: string;
  lat?: number;
  lng?: number;
}

export interface MockSuggestion {
  /** The suggestion row's label, as Google renders it. */
  label: string;
  place: MockPlace;
}

/** A London street address (line 1 parses to "10 Main Street"). */
export function streetAddressComponents(): MockAddressComponent[] {
  return [
    { types: ['street_number'], longText: '10', shortText: '10' },
    { types: ['route'], longText: 'Main Street', shortText: 'Main St' },
    { types: ['postal_town'], longText: 'London', shortText: 'London' },
    { types: ['postal_code'], longText: 'EC1A 1BB', shortText: 'EC1A 1BB' },
    { types: ['country'], longText: 'United Kingdom', shortText: 'GB' },
    { types: ['administrative_area_level_2'], longText: 'Greater London', shortText: 'Greater London' },
  ];
}

/** A private house Google types as a plain street address — the #1095 case (line 1 "12 Church Lane"). */
export function churchLaneSuggestion(): MockSuggestion {
  return {
    label: '12 Church Lane, Bath',
    place: {
      displayName: '12 Church Ln, Bath',
      types: ['street_address'],
      addressComponents: [
        { types: ['street_number'], longText: '12', shortText: '12' },
        { types: ['route'], longText: 'Church Lane', shortText: 'Church Ln' },
        { types: ['postal_town'], longText: 'Bath', shortText: 'Bath' },
        { types: ['postal_code'], longText: 'BA1 1AA', shortText: 'BA1 1AA' },
      ],
    },
  };
}

function toSuggestion({ label, place }: MockSuggestion) {
  const resolved = {
    displayName: place.displayName,
    types: place.types,
    addressComponents: place.addressComponents,
    id: place.id ?? `${label}-id`,
    location: { lat: () => place.lat ?? 51.5, lng: () => place.lng ?? -0.1 },
    fetchFields: () => Promise.resolve(),
  };
  return { placePrediction: { text: { toString: () => label }, toPlace: () => resolved } };
}

/** Install a Places library on `window.google` that offers `suggestions` for any input. */
export function installPlacesMock(suggestions: MockSuggestion[] = []): void {
  const places = {
    AutocompleteSuggestion: {
      fetchAutocompleteSuggestions: () =>
        Promise.resolve({ suggestions: suggestions.map(toSuggestion) }),
    },
    AutocompleteSessionToken: function MockSessionToken() {},
  };
  const win = window as unknown as { google?: unknown };
  win.google = {
    maps: {
      importLibrary: (library: string) => Promise.resolve(library === 'places' ? places : {}),
    },
  };
}

export function uninstallPlacesMock(): void {
  (window as unknown as { google?: unknown }).google = undefined;
}
