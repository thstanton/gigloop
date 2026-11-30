import { CalendarDays, MapPin, AlertTriangle, Mail, Phone, Download } from 'lucide-react';
import { PortalLayout } from '../../layouts/PortalLayout';
import { usePortalTheme } from './usePortalTheme';
import { BandResponseBar, type BandResponseValue } from './BandResponseBar';
import { PreviewBanner } from '../../pages/portal/PreviewBanner';
import { lineupSizeName } from '../bookings/bandParts';
import { VenueMapWidget } from '@/components/common/VenueMapWidget';
import { Card } from '@/components/common/Card';
import { LabelValue } from '@/components/common/LabelValue';
import { SubLabel } from '@/components/common/SubLabel';
import { Button } from '@/components/ui/button';
import { LOGISTICS_FIELD_LABELS } from '@/lib/constants';
import { getBandCalendarUrl, getBandCallSheetUrl } from '@/lib/portalApi';
import type {
  BandPortalData,
  BandPortalRosterChair,
  BandPortalRosterLineup,
  BandPortalRosterView,
  BandPortalSelfView,
} from '@/types/api';

function logisticsLabel(entry: BandPortalRosterView['logistics'][number]): string {
  return entry.label ?? (LOGISTICS_FIELD_LABELS as Record<string, string>)[entry.key] ?? entry.key;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

function formatVenueAddress(address: BandPortalRosterView['venueAddress']): string | null {
  if (!address) return null;
  return [address.line1, address.line2, address.city, address.county, address.postcode, address.country]
    .filter((part): part is string => !!part)
    .join(', ');
}

const TIMELINE_ANCHORS = [
  { key: 'arrivalTime', label: 'Arrive', priority: 0 },
  { key: 'soundCheckTime', label: 'Soundcheck', priority: 2 },
  { key: 'finishTime', label: 'Finish', priority: 3 },
] as const;

function timeInMinutes(time: string | null): number | null {
  if (!time) return null;
  const match = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

function joinWithAnd(values: string[]): string {
  const unique = [...new Set(values.filter(Boolean))];
  if (unique.length <= 1) return unique[0] ?? '';
  if (unique.length === 2) return `${unique[0]} and ${unique[1]}`;
  return `${unique.slice(0, -1).join(', ')} and ${unique[unique.length - 1]}`;
}

function formatFee(fee: string): string {
  const amount = Number(fee);
  return Number.isFinite(amount)
    ? new Intl.NumberFormat('en-GB', { maximumFractionDigits: 2 }).format(amount)
    : fee;
}

// GigIdentity and the cancelled banner sit directly on the branded PortalLayout background (not
// inside a Card), so — unlike the body sections below — they need `usePortalTheme`'s text classes
// rather than the admin app's light-mode `text-foreground`/`text-muted`, which would render
// dark-on-dark under a BOLD theme's `#2a2a2a` shell.
function GigIdentity({
  branding,
  roster,
  theme,
}: {
  roster: BandPortalRosterView;
  branding: BandPortalData['branding'];
  theme: ReturnType<typeof usePortalTheme>;
}) {
  return (
    <div className="mb-6 space-y-2">
      <p className={`text-base ${theme.mutedText}`}>{branding.businessName} invites you to play</p>
      <h1 className={`text-xl font-semibold ${theme.primaryText}`}>{roster.bookingTitle ?? 'Gig details'}</h1>
      <p className={`flex items-center gap-2 text-base ${theme.mutedText}`}>
        <CalendarDays className="h-4 w-4 flex-shrink-0" />
        {formatDate(roster.bookingDate)}
      </p>
    </div>
  );
}

function mapsSearchUrl(roster: BandPortalRosterView): string | null {
  const hasCoordinates = roster.venueLatitude !== null && roster.venueLongitude !== null;
  const query = hasCoordinates
    ? `${roster.venueLatitude},${roster.venueLongitude}`
    : formatVenueAddress(roster.venueAddress);
  return query ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}` : null;
}

function Where({ roster }: { roster: BandPortalRosterView }) {
  if (!roster.venueName && !roster.venueAddress && !roster.venueParkingInfo && !roster.venueAccessInfo) return null;

  const mapsUrl = mapsSearchUrl(roster);
  const addressLine = formatVenueAddress(roster.venueAddress);
  const hasCoordinates = roster.venueLatitude !== null && roster.venueLongitude !== null;
  const hasMapOrDetails = hasCoordinates || Boolean(roster.venueParkingInfo || roster.venueAccessInfo);
  return (
    <section className="mb-4 space-y-3">
      <div>
        <SubLabel>Where</SubLabel>
        {roster.venueName && <p className="mt-1 text-base font-semibold text-foreground">{roster.venueName}</p>}
        {addressLine && <p className="mt-0.5 text-base text-muted">{addressLine}</p>}
      </div>
      {hasMapOrDetails && (
        <VenueMapWidget
          venue={{
            name: roster.venueName ?? '',
            email: null,
            phone: null,
            addressLine1: roster.venueAddress?.line1 ?? null,
            addressLine2: roster.venueAddress?.line2 ?? null,
            city: roster.venueAddress?.city ?? null,
            postcode: roster.venueAddress?.postcode ?? null,
            latitude: roster.venueLatitude,
            longitude: roster.venueLongitude,
            parkingInfo: roster.venueParkingInfo,
            accessInfo: roster.venueAccessInfo,
            equipmentAvailable: null,
          }}
          showHeader={false}
          showAddress={false}
          hideMapWhenNoCoordinates
        />
      )}
      {mapsUrl && (
        <Button asChild className="w-full">
          <a href={mapsUrl} target="_blank" rel="noopener noreferrer">
            <MapPin aria-hidden="true" />
            Open in Maps
          </a>
        </Button>
      )}
    </section>
  );
}

// The call sheet download (#893, ADR-0073 §4) — generated on demand, current by construction, so
// a plain link is enough: no fetch-then-blob dance, no loading state to track.
function CallSheetLink({ token, theme }: { token: string; theme: ReturnType<typeof usePortalTheme> }) {
  return (
    <a
      href={getBandCallSheetUrl(token)}
      target="_blank"
      rel="noopener noreferrer"
      className={`inline-flex items-center gap-2 text-base font-medium ${theme.primaryText}`}
    >
      <Download className="h-4 w-4" />
      Call sheet
    </a>
  );
}

function CalendarDownloadLink({ token, theme }: { token: string; theme: ReturnType<typeof usePortalTheme> }) {
  return (
    <a
      href={getBandCalendarUrl(token)}
      className={`inline-flex items-center gap-2 text-base font-medium ${theme.primaryText}`}
    >
      <CalendarDays className="h-4 w-4" />
      Add to calendar
    </a>
  );
}

function RunningOrder({ roster }: { roster: BandPortalRosterView }) {
  const setItems = roster.sets.map((set) => ({
    type: 'set' as const,
    set,
    packageLabel: roster.segments.find((segment) => segment.id === set.packageId)?.label ?? null,
    minutes: timeInMinutes(set.startTime),
    priority: 1,
  }));
  const anchorItems = TIMELINE_ANCHORS.flatMap((anchor) => {
    const value = roster.logistics.find((entry) => entry.key === anchor.key)?.value;
    return value
      ? [
          {
            type: 'anchor' as const,
            key: anchor.key,
            label: anchor.label,
            value,
            minutes: timeInMinutes(value),
            priority: anchor.priority,
          },
        ]
      : [];
  });
  const items = [...setItems, ...anchorItems].sort((a, b) => {
    if (a.minutes !== null && b.minutes !== null) return a.minutes - b.minutes || a.priority - b.priority;
    if (a.minutes !== null) return -1;
    if (b.minutes !== null) return 1;
    return a.priority - b.priority;
  });

  if (items.length === 0) return null;

  return (
    <Card title="Running order" className="mb-4">
      <div className="divide-y divide-border -mx-4">
        {items.map((item, index) => {
          if (item.type === 'anchor') {
            return (
              <div key={`anchor-${item.key}`} className="flex items-center justify-between px-4 py-3 text-base">
                <span className="text-foreground">{item.label}</span>
                <span className="text-muted">{item.value}</span>
              </div>
            );
          }
          const previous = items[index - 1];
          const startsPackageRun =
            item.packageLabel !== null &&
            (previous?.type !== 'set' || previous.set.packageId !== item.set.packageId);
          return (
            <div key={`set-${item.set.order}`} className="px-4 py-3">
              {startsPackageRun && (
                <p className="text-base font-medium text-foreground mb-1">{item.packageLabel}</p>
              )}
              <div className="flex items-center justify-between text-base">
                <span className="text-foreground">{item.set.label ?? `Set ${item.set.order + 1}`}</span>
                {item.set.startTime && <span className="text-muted">{item.set.startTime}</span>}
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

function ChairRow({ chair, isOwn }: { chair: BandPortalRosterChair; isOwn: boolean }) {
  const isTbc = !isOwn && !chair.memberName;
  const displayName = isOwn ? 'You' : chair.memberName || 'tbc';

  return (
    <div
      className={`flex items-start justify-between gap-4 px-4 py-3 ${isOwn ? 'bg-primary/5' : ''}`}
      data-testid={isOwn ? 'own-chair-row' : undefined}
    >
      <div className="min-w-0">
        <p className="text-base">
          <span className="text-muted">{chair.role}</span>
          <span className="text-muted"> · </span>
          <span className={isTbc ? 'italic text-muted' : 'text-foreground'}>{displayName}</span>
        </p>
      </div>
      {chair.callTimes.length > 0 && (
        <div className="text-right text-base text-muted flex-shrink-0">
          {chair.callTimes.map((ct) => (
            <div key={`${ct.segmentId ?? 'whole-day'}`}>{ct.startTime}</div>
          ))}
        </div>
      )}
    </div>
  );
}

function Roster({ roster, self }: { roster: BandPortalRosterView; self: BandPortalSelfView }) {
  if (roster.chairs.length === 0) return null;
  const chairById = new Map(roster.chairs.map((chair) => [chair.id, chair] as const));
  return (
    <Card title="Who's playing" className="mb-4">
      {roster.lineups.map((lineup) => (
        <RosterLineup
          key={lineup.id}
          lineup={lineup}
          chairById={chairById}
          ownChairIds={self.ownChairIds}
        />
      ))}
      <p className="mt-3 text-base italic text-muted">Names appear once each player has confirmed.</p>
    </Card>
  );
}

function RosterLineup({
  lineup,
  chairById,
  ownChairIds,
}: {
  lineup: BandPortalRosterLineup;
  chairById: Map<string, BandPortalRosterChair>;
  ownChairIds: string[];
}) {
  const chairs = lineup.chairIds
    .map((chairId) => chairById.get(chairId))
    .filter((chair): chair is BandPortalRosterChair => chair !== undefined);
  if (chairs.length === 0) return null;

  const packageHeading = lineup.packageLabels.length > 0 ? lineup.packageLabels.join(' & ') : 'The gig';
  const name = lineup.label ?? lineupSizeName(chairs.length);

  return (
    <section className="mb-3 last:mb-0">
      <h3 className="mb-1 px-4 text-base font-medium text-foreground">
        {packageHeading} · {name}
      </h3>
      <div className="divide-y divide-border -mx-4">
        {chairs.map((chair) => (
          <ChairRow key={chair.id} chair={chair} isOwn={ownChairIds.includes(chair.id)} />
        ))}
      </div>
    </section>
  );
}

function SelfPanel({
  roster,
  self,
  token,
  theme,
}: {
  roster: BandPortalRosterView;
  self: BandPortalSelfView;
  token: string;
  theme: ReturnType<typeof usePortalTheme>;
}) {
  if (self.parts.length === 0) return null;
  const roles = joinWithAnd(self.parts.map((part) => part.role));
  const packageLabels = joinWithAnd(self.parts.flatMap((part) => part.packageLabels));
  const packages = packageLabels || (roster.segments.length === 0 ? 'The gig' : '');
  const finish = roster.logistics.find((entry) => entry.key === 'finishTime')?.value;
  const timing = [
    self.firstPlayingTime ? `First playing at ${self.firstPlayingTime}` : null,
    finish ? `finish ${finish}` : null,
  ].filter((value): value is string => value !== null);

  return (
    <Card className="border-primary mb-4">
      <div className="space-y-3">
        <p className="text-base font-semibold text-foreground">You're down to play</p>
        <p className="text-base text-foreground">
          {roles}
          {packages ? ` — ${packages}` : ''}
        </p>
        {timing.length > 0 && <p className="text-base text-muted">{timing.join(' · ')}</p>}
        {self.sessionFee !== null && (
          <p className="text-base text-foreground">Your fee: £{formatFee(self.sessionFee)}</p>
        )}
        <CallSheetLink token={token} theme={theme} />
        <CalendarDownloadLink token={token} theme={theme} />
      </div>
    </Card>
  );
}

function Logistics({ roster }: { roster: BandPortalRosterView }) {
  const details = roster.logistics.filter(
    (entry) => !TIMELINE_ANCHORS.some((anchor) => anchor.key === entry.key),
  );
  if (details.length === 0) return null;
  return (
    <Card title="On the day" className="mb-4">
      {details.map((entry) => (
        <LabelValue key={entry.key} label={logisticsLabel(entry)}>
          {entry.value}
        </LabelValue>
      ))}
    </Card>
  );
}

function OrganiserContact({ branding }: { branding: BandPortalData['branding'] }) {
  if (!branding.email && !branding.phone) return null;
  return (
    <Card title="Get in touch">
      <p className="font-medium text-foreground mb-2">{branding.displayName ?? branding.businessName}</p>
      {branding.email && (
        <a href={`mailto:${branding.email}`} className="flex items-center gap-2 text-base text-muted hover:text-foreground">
          <Mail className="h-3.5 w-3.5 flex-shrink-0" />
          {branding.email}
        </a>
      )}
      {branding.phone && (
        <a href={`tel:${branding.phone}`} className="flex items-center gap-2 text-base text-muted hover:text-foreground mt-1">
          <Phone className="h-3.5 w-3.5 flex-shrink-0" />
          {branding.phone}
        </a>
      )}
    </Card>
  );
}

function CancelledBanner({ theme }: { theme: ReturnType<typeof usePortalTheme> }) {
  return (
    <div
      className={`flex items-start gap-3 rounded-lg p-4 text-base ${
        theme.bold ? 'bg-white/15' : 'bg-amber-50 border-l-2 border-amber-300'
      }`}
    >
      <AlertTriangle className={`mt-0.5 h-4 w-4 flex-shrink-0 ${theme.bold ? 'text-white/75' : 'text-amber-500'}`} />
      <span className={theme.bold ? 'text-white/75' : 'text-amber-900'}>This gig has been cancelled.</span>
    </div>
  );
}

// The dep's own name never appears directly on `self`; it's read back off a confirmed roster row
// referenced by `ownChairIds`, the same source the "You" label uses. If the viewer has not confirmed,
// the name is withheld and the admin preview uses its generic "your player" fallback.
function ownMemberName(roster: BandPortalRosterView, self: BandPortalSelfView): string {
  const ownChair = roster.chairs.find((chair) => self.ownChairIds.includes(chair.id));
  return ownChair?.memberName ?? '';
}

interface BandGigSheetProps {
  data: BandPortalData;
  token: string;
  onConfirm: () => void;
  onDecline: () => void;
  pendingResponse: BandResponseValue | null;
  /** #980 — admin preview mode, mirroring the client portal's `?preview=admin` (CONTEXT.md "Portal
   *  preview mode"). `previewFrom` is only read when `isPreview` is true. */
  isPreview?: boolean;
  previewFrom?: string;
}

export function BandGigSheet({
  data,
  token,
  onConfirm,
  onDecline,
  pendingResponse,
  isPreview = false,
  previewFrom = '/admin/bookings',
}: BandGigSheetProps) {
  // Keeps the hero/greeting text consistent with the client portal's own brand-driven palette
  // (ADR-0073's "do not fork the client portal's shell"); the body Cards below deliberately use the
  // app's standard Card/LabelValue primitives instead — a gig sheet reads as a working
  // document, not a marketing surface.
  const theme = usePortalTheme(data.branding.portalTheme);

  return (
    <>
      {isPreview && !data.cancelled && (
        <PreviewBanner
          customerName={ownMemberName(data.roster, data.self) || 'your player'}
          backHref={previewFrom}
        />
      )}
      <PortalLayout profile={data.branding} wide>
        {data.cancelled ? (
          <CancelledBanner theme={theme} />
        ) : (
          <>
            {/* pb-24 reserves room for the fixed response bar below, so it never covers the last card. */}
            <div className="md:grid md:grid-cols-[1fr_280px] md:gap-8 md:items-start pb-24">
              <div>
                <GigIdentity roster={data.roster} branding={data.branding} theme={theme} />
                <Where roster={data.roster} />
                <SelfPanel roster={data.roster} self={data.self} token={token} theme={theme} />
                <RunningOrder roster={data.roster} />
                <Roster roster={data.roster} self={data.self} />
                <Logistics roster={data.roster} />
              </div>
              <div className="mt-8 md:mt-0 md:sticky md:top-8">
                <OrganiserContact branding={data.branding} />
              </div>
            </div>
            <BandResponseBar
              responseMessage={data.self.responseMessage}
              canRespond={data.self.canRespond}
              onConfirm={onConfirm}
              onDecline={onDecline}
              pendingResponse={pendingResponse}
              isPreview={isPreview}
            />
          </>
        )}
      </PortalLayout>
    </>
  );
}
