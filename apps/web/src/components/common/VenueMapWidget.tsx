import { type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Link } from 'react-router-dom';
import { Car, KeyRound, MapPin, RefreshCw, Speaker } from 'lucide-react';
import { Card } from '@/components/common/Card';
import { EmptyState } from '@/components/common/EmptyState';
import { IconButton } from '@/components/common/IconButton';
import { InlineHint } from '@/components/common/InlineHint';
import { SubLabel } from '@/components/common/SubLabel';

// Google's map tiles are drawn outside our CSS, so they follow the document's `dark` class only if
// told to at construction. Observing the class (rather than useAppearance) keeps this widget
// presentational and works in Storybook, where the toolbar toggles the class directly.
function subscribeToDarkClass(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  return () => observer.disconnect();
}
const isDarkClassOn = () => document.documentElement.classList.contains('dark');

export interface VenueMapWidgetProps {
  venue: {
    name: string;
    email: string | null;
    phone: string | null;
    addressLine1: string | null;
    addressLine2: string | null;
    city: string | null;
    postcode: string | null;
    latitude: number | null;
    longitude: number | null;
    parkingInfo: string | null;
    accessInfo: string | null;
    equipmentAvailable: string | null;
  };
  /** Show venue name + contact details header. Hide on contact page where these are shown elsewhere. */
  showHeader?: boolean;
  /** Show the address row. Defaults to true; callers may render a richer address in their own section. */
  showAddress?: boolean;
  /** Omit the map panel entirely when the venue has no coordinates. */
  hideMapWhenNoCoordinates?: boolean;
  /** Card title (e.g. "Venue") — shown in the Card header above the content. */
  cardTitle?: string;
  /** Card action rendered alongside the card title (e.g. an Edit button). */
  cardAction?: React.ReactNode;
  travelTime?: { minutes: number; distanceMetres: number } | null;
  isLoadingTravelTime?: boolean;
  onRefreshTravelTime?: () => void;
  /**
   * The venue is geocoded but the musician has no Travel Base (ADR-0082), so
   * travel time can't be computed. When true, the travel-time slot prompts them
   * to add it instead of showing the generic "unavailable" text.
   */
  travelBaseMissing?: boolean;
  contactHref?: string;
}

const MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string;
const MAPS_MAP_ID = import.meta.env.VITE_GOOGLE_MAPS_MAP_ID as string;
const SCRIPT_ID = 'google-maps-script';
const CALLBACK = '__gmapsReady';

let mapsPromise: Promise<void> | null = null;

function loadMaps(): Promise<void> {
  if (mapsPromise) return mapsPromise;
  mapsPromise = new Promise<void>((resolve, reject) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const win = window as any;
    const importMaps = () =>
      win.google.maps.importLibrary('maps').then(resolve).catch(reject);
    if (win.google?.maps?.importLibrary) { importMaps(); return; }
    if (document.getElementById(SCRIPT_ID)) {
      const prev = win[CALLBACK];
      win[CALLBACK] = () => { prev?.(); importMaps(); };
      return;
    }
    win[CALLBACK] = importMaps;
    const script = document.createElement('script');
    script.id = SCRIPT_ID;
    script.src = `https://maps.googleapis.com/maps/api/js?key=${MAPS_API_KEY}&loading=async&callback=${CALLBACK}`;
    script.async = true;
    script.defer = true;
    script.onerror = () => { mapsPromise = null; reject(new Error('Maps failed')); };
    document.head.appendChild(script);
  });
  return mapsPromise;
}

// ─── Travel-time status (pure, unit-tested) ──────────────────────────────────
// The four mutually-exclusive states the travel-time slot can be in. 'known' carries the
// pre-formatted "~N min · D km driving" label so the render stays a dumb lookup, and the
// refresh button derives its visibility from the kind (it's hidden for 'loading' and
// 'add-travel-base' — refreshing can't help while loading or with no base location).
export type TravelTimeStatus =
  | { kind: 'loading' }
  | { kind: 'known'; label: string }
  | { kind: 'add-travel-base' }
  | { kind: 'unavailable' };

export function resolveTravelTimeStatus(input: {
  isLoadingTravelTime: boolean;
  travelTime: { minutes: number; distanceMetres: number } | null | undefined;
  travelBaseMissing: boolean;
}): TravelTimeStatus {
  if (input.isLoadingTravelTime) return { kind: 'loading' };
  if (input.travelTime) {
    const distanceKm = (input.travelTime.distanceMetres / 1000).toFixed(1);
    return { kind: 'known', label: `~${input.travelTime.minutes} min · ${distanceKm} km driving` };
  }
  if (input.travelBaseMissing) return { kind: 'add-travel-base' };
  return { kind: 'unavailable' };
}

export function travelTimeRefreshVisible(status: TravelTimeStatus): boolean {
  return status.kind === 'known' || status.kind === 'unavailable';
}

function TravelTimeStatusText({ status }: { status: TravelTimeStatus }): ReactNode {
  switch (status.kind) {
    case 'loading':
      return <RefreshCw size={14} className="animate-spin text-muted" />;
    case 'known':
      return <span className="text-sm text-foreground">{status.label}</span>;
    case 'add-travel-base':
      return <InlineHint actionLabel="Add your Travel Base to see travel time" href="/admin/settings" />;
    case 'unavailable':
      return <span className="text-sm text-muted">Travel time unavailable</span>;
  }
}

// ─── Map content status (pure, unit-tested) ──────────────────────────────────
export type MapStatus = 'no-coords' | 'failed' | 'map';

export function resolveMapStatus(input: { hasCoords: boolean; mapFailed: boolean }): MapStatus {
  if (!input.hasCoords) return 'no-coords';
  if (input.mapFailed) return 'failed';
  return 'map';
}

function MapContent({ status, mapDivRef }: { status: MapStatus; mapDivRef: React.RefObject<HTMLDivElement> }): ReactNode {
  switch (status) {
    case 'no-coords':
      return (
        <EmptyState
          icon={<MapPin size={24} />}
          heading="No map yet"
          description="Add a full address to see the venue on a map."
          className="h-full py-4"
        />
      );
    case 'failed':
      return (
        <div className="h-full flex items-center justify-center text-sm text-muted p-4 text-center">
          Map unavailable
        </div>
      );
    case 'map':
      return <div ref={mapDivRef} className="h-full w-full" />;
  }
}

function useVenueMap(
  mapDivRef: React.RefObject<HTMLDivElement>,
  latitude: number | null,
  longitude: number | null,
) {
  const [mapFailed, setMapFailed] = useState(false);
  const isDark = useSyncExternalStore(subscribeToDarkClass, isDarkClassOn, () => false);

  useEffect(() => {
    if (latitude === null || longitude === null || !mapDivRef.current) return;
    const mapDiv = mapDivRef.current;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let marker: any;

    loadMaps()
      .then(async () => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const win = window as any;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const { AdvancedMarkerElement } = await win.google.maps.importLibrary('marker') as any;
        const map = new win.google.maps.Map(mapDiv, {
          center: { lat: latitude, lng: longitude },
          zoom: 14,
          mapId: MAPS_MAP_ID,
          // Takes effect on vector maps (a raster Map ID ignores it); fixed at construction, so a
          // change of appearance re-runs this effect and rebuilds the map.
          colorScheme: isDark ? 'DARK' : 'LIGHT',
          disableDefaultUI: true,
          gestureHandling: 'cooperative',
        });
        marker = new AdvancedMarkerElement({
          position: { lat: latitude, lng: longitude },
          map,
        });
      })
      .catch(() => setMapFailed(true));

    return () => {
      if (marker) marker.map = null;
      mapDiv.replaceChildren();
    };
  }, [latitude, longitude, isDark, mapDivRef]);

  return { mapFailed };
}

function VenueHeader({
  venue,
  contactHref,
}: {
  venue: VenueMapWidgetProps['venue'];
  contactHref?: string;
}): ReactNode {
  const name = contactHref ? (
    <Link to={contactHref} className="font-medium hover:underline">
      {venue.name}
    </Link>
  ) : (
    <span className="font-medium">{venue.name}</span>
  );

  return (
    <div>
      {name}
      {(venue.email || venue.phone) && (
        <p className="text-sm text-muted mt-0.5">
          {venue.email && (
            <a href={`mailto:${venue.email}`} className="hover:text-primary transition-colors">
              {venue.email}
            </a>
          )}
          {venue.email && venue.phone && ' · '}
          {venue.phone && (
            <a href={`tel:${venue.phone}`} className="hover:text-primary transition-colors">
              {venue.phone}
            </a>
          )}
        </p>
      )}
    </div>
  );
}

function VenueAddress({
  formattedAddress,
  travelStatus,
  onRefreshTravelTime,
}: {
  formattedAddress: string;
  travelStatus: TravelTimeStatus;
  onRefreshTravelTime?: () => void;
}): ReactNode {
  const mapsSearchUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(formattedAddress)}`;

  return (
    <div className="space-y-1">
      <SubLabel>Address</SubLabel>
      <a
        href={mapsSearchUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="flex items-start gap-1.5 text-sm text-foreground hover:underline mt-1"
      >
        <MapPin size={14} className="text-muted flex-shrink-0 mt-0.5" />
        <span>{formattedAddress}</span>
      </a>
      {onRefreshTravelTime !== undefined && (
        <div className="flex items-center gap-2 pt-1">
          <TravelTimeStatusText status={travelStatus} />
          {travelTimeRefreshVisible(travelStatus) && (
            <IconButton label="Refresh travel time" onClick={onRefreshTravelTime}>
              <RefreshCw size={14} />
            </IconButton>
          )}
        </div>
      )}
    </div>
  );
}

function VenueDetailRow({
  icon,
  label,
  value,
}: {
  icon: ReactNode;
  label: string;
  value: string;
}): ReactNode {
  return (
    <div>
      <div className="flex items-center gap-1.5 text-sm font-medium text-foreground mb-0.5">
        {icon}
        {label}
      </div>
      <p className="text-sm text-foreground">{value}</p>
    </div>
  );
}

function getVenueDetails(
  venue: VenueMapWidgetProps['venue'],
): { icon: ReactNode; label: string; value: string }[] {
  const details = [
    { icon: <Car size={14} />, label: 'Parking', value: venue.parkingInfo },
    { icon: <KeyRound size={14} />, label: 'Access', value: venue.accessInfo },
    { icon: <Speaker size={14} />, label: 'Equipment', value: venue.equipmentAvailable },
  ];
  type VenueDetail = (typeof details)[number] & { value: string };
  return details.filter((detail): detail is VenueDetail => Boolean(detail.value));
}

export function VenueMapWidget({
  venue,
  showHeader = true,
  showAddress = true,
  hideMapWhenNoCoordinates = false,
  cardTitle,
  cardAction,
  travelTime,
  isLoadingTravelTime = false,
  onRefreshTravelTime,
  travelBaseMissing = false,
  contactHref,
}: VenueMapWidgetProps) {
  const mapDivRef = useRef<HTMLDivElement>(null);
  const { mapFailed } = useVenueMap(mapDivRef, venue.latitude, venue.longitude);
  const hasCoords = venue.latitude !== null && venue.longitude !== null;
  const formattedAddress = [venue.addressLine1, venue.addressLine2, venue.city, venue.postcode]
    .filter(Boolean)
    .join(', ');
  const venueDetails = getVenueDetails(venue);
  const travelStatus = resolveTravelTimeStatus({ isLoadingTravelTime, travelTime, travelBaseMissing });
  const mapStatus = resolveMapStatus({ hasCoords, mapFailed });
  const showMap = hasCoords || !hideMapWhenNoCoordinates;

  return (
    <Card title={cardTitle} action={cardAction}>
      <div className="flex flex-col md:flex-row gap-4">
        <div className="flex-1 space-y-4 min-w-0">
          {showHeader && <VenueHeader venue={venue} contactHref={contactHref} />}

          {showAddress && formattedAddress && (
            <VenueAddress
              formattedAddress={formattedAddress}
              travelStatus={travelStatus}
              onRefreshTravelTime={onRefreshTravelTime}
            />
          )}

          {venueDetails.length > 0 && (
            <div className="space-y-3">
              <SubLabel>Venue details</SubLabel>
              {venueDetails.map((detail) => (
                <VenueDetailRow
                  key={detail.label}
                  icon={detail.icon}
                  label={detail.label}
                  value={detail.value}
                />
              ))}
            </div>
          )}
        </div>

        {showMap && (
          <div
            role="region"
            aria-label={`Map of ${venue.name}`}
            className={`md:w-64 h-48 rounded-md overflow-hidden flex-shrink-0 ${hasCoords ? 'bg-accent' : 'bg-surface border border-border'}`}
          >
            <MapContent status={mapStatus} mapDivRef={mapDivRef} />
          </div>
        )}
      </div>
    </Card>
  );
}
