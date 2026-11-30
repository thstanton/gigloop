import { useAuth } from '@clerk/react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { DocumentsCard } from '@/features/bookings/DocumentsCard';
import { useBooking } from '@/lib/hooks/useBooking';
import { useBookingChecklist } from '@/lib/hooks/useBookingChecklist';
import { useBookingInvoices } from '@/lib/hooks/useBookingInvoices';
import { useBookingFields } from '@/lib/hooks/useBookingFields';
import { useContractActions } from '@/lib/hooks/useContractActions';
import { useBookingCommunications } from '@/lib/hooks/useBookingCommunications';
import { useBookingDocuments } from '@/lib/hooks/useBookingDocuments';
import { useSeriesBookings } from '@/lib/hooks/useSeriesBookings';
import { useConfigureMusicForm } from '@/lib/hooks/useConfigureMusicForm';
import SeriesInvoiceCard from '@/features/bookings/SeriesInvoiceCard';
import { SeriesEventsCard } from '@/features/bookings/SeriesEventsCard';
import ContractCard from '@/features/bookings/ContractCard';
import InvoiceSection from '@/features/bookings/InvoiceSection';
import ChecklistSection, { clientDisplayName } from '@/features/bookings/ChecklistSection';
import { contractCoverTemplateFor } from '@/lib/invoiceDerivations';
import PersonCard from '@/features/bookings/PersonCard';
import InlineNotes from '@/features/bookings/InlineNotes';
import CommunicationsSection from '@/features/bookings/CommunicationsSection';
import ItineraryCard from '@/features/bookings/ItineraryCard';
import DetailsCard from '@/features/bookings/DetailsCard';
import { PlayersSection } from '@/features/bookings/PlayersSection';
import MusicFormSection from '@/features/bookings/MusicFormSection';
import { InlineVenueAdd } from '@/features/bookings/InlineVenueAdd';
import { BookingVenueMapWidget } from '@/features/bookings/BookingVenueMapWidget';
import { SectionHeader } from '@/components/common/SectionHeader';
import { GhostButton } from '@/components/common/GhostButton';
import { Pencil, Users } from 'lucide-react';
import { apiGet } from '@/lib/api';
import { isEnabled } from '@/lib/featureFlags';
import { EVENT_TYPE_LABELS } from '@/lib/constants';
import type {
  BuiltInTemplateType,
  Invoice,
  MusicFormConfig,
  BookingDetail,
  BookingListItem,
  Communication,
  Document,
} from '@/types/api';

interface BookingDetailDesktopProps {
  bookingId: string;
}

interface DesktopBookingContentData {
  booking: BookingDetail;
  bookingId: string;
  bandData: BookingDetail['band'] | null;
  documents: Document[];
  communications: Communication[];
  seriesBookings: BookingListItem[];
  seriesBookingsLoading: boolean;
  musicFormConfig: MusicFormConfig | null | undefined;
  musicFormConfigLoading: boolean;
  turnOnMusicForm: ReturnType<typeof useConfigureMusicForm>;
  checklist: Pick<
    ReturnType<typeof useBookingChecklist>,
    'checklist' | 'checklistLoading' | 'toggleItem' | 'addItem' | 'isAddingItem'
  >;
  contractActions: ReturnType<typeof useContractActions>;
  fields: ReturnType<typeof useBookingFields>;
  invoices: Invoice[];
  contractShortcutType: ReturnType<typeof contractCoverTemplateFor>;
  backState: Record<string, string>;
}

interface DesktopBookingContentActions {
  navigate: ReturnType<typeof useNavigate>;
  setSearchParams: ReturnType<typeof useSearchParams>[1];
  openCompose: (templateType?: BuiltInTemplateType) => void;
  openEditInvoice: (invoice: Invoice) => void;
}

function DesktopBookingMainColumn({ data, actions }: Readonly<{ data: DesktopBookingContentData; actions: DesktopBookingContentActions }>) {
  const { booking, bookingId, bandData, documents, communications, musicFormConfig, musicFormConfigLoading, fields } = data;
  const { setSearchParams } = actions;
  return (
    <div className="space-y-8">
      <section>
        <SectionHeader
          label="For the day"
          action={bandData ? (
            <GhostButton variant="primary" size="xs" icon={<Users size={13} />} onClick={() => setSearchParams({ sheet: 'band' })}>
              {booking.band.chairs.length > 0 ? `Band (${booking.band.chairs.length})` : 'Add band'}
            </GhostButton>
          ) : undefined}
        />
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <ItineraryCard
              logistics={booking.logistics}
              sets={booking.sets}
              packages={booking.packages}
              bandLineups={bandData?.lineups ?? []}
              bandChairs={bandData?.chairs ?? []}
              bandMembers={bandData?.members ?? []}
              bandPortalVisibility={bandData ? booking.bandPortalVisibility.itinerary : undefined}
            />
            <DetailsCard
              logistics={booking.logistics}
              bandMembersEnabled={bandData !== null}
              bandPortalVisibility={bandData ? booking.bandPortalVisibility.logistics : undefined}
            />
          </div>
          <BookingVenueMapWidget
            bookingId={bookingId}
            contactHref={`/admin/contacts/${booking.venue?.id ?? ''}`}
            bandPortalVisibility={bandData ? booking.bandPortalVisibility.venue : undefined}
          />
          {!booking.venue && <InlineVenueAdd />}
          <MusicFormSection
            booking={booking}
            documents={documents}
            config={musicFormConfig ?? null}
            isLoading={musicFormConfigLoading}
            onTurnOn={() => data.turnOnMusicForm.mutate()}
            isTurningOn={data.turnOnMusicForm.isPending}
            onEdit={() => setSearchParams({ sheet: 'musicTweak' })}
          />
        </div>
      </section>
      <InlineNotes notes={booking.notes} onSave={(notes) => fields.updateNotes(notes)} isSaving={fields.isNotesPending} />
      <CommunicationsSection
        communications={communications}
        bandMembers={bandData?.members ?? []}
        bandCommunicationsEnabled={bandData !== null}
      />
    </div>
  );
}

function DesktopBookingSidebar({ data, actions }: Readonly<{ data: DesktopBookingContentData; actions: DesktopBookingContentActions }>) {
  const { booking, bookingId, bandData, seriesBookings, seriesBookingsLoading, documents, checklist,
    contractActions, contractShortcutType, backState } = data;
  const { navigate, setSearchParams, openCompose, openEditInvoice } = actions;

  return (
    <div className="space-y-6">
      {booking.status !== 'CANCELLED' && (
        <ChecklistSection
          bookingId={bookingId}
          items={checklist.checklist}
          isLoading={checklist.checklistLoading}
          bookingStatus={booking.status}
          onToggle={checklist.toggleItem}
          onAddItem={checklist.addItem}
          isAddingItem={checklist.isAddingItem}
          clientName={clientDisplayName(booking.customer)}
        />
      )}

      <section>
        <SectionHeader
          label="People"
          action={<GhostButton variant="primary" size="xs" icon={<Pencil size={13} />} onClick={() => setSearchParams({ sheet: 'peopleTweak' })}>Edit</GhostButton>}
        />
        <div className="border-t border-border">
          <PersonCard role="Customer" contact={booking.customer} linkState={backState} />
          {booking.bookingAgent && (
            <PersonCard role="Booking agent" contact={booking.bookingAgent} commissionArrangement={booking.bookingAgent.commissionArrangement} linkState={backState} />
          )}
        </div>
      </section>

      {bandData && <PlayersSection bookingId={bookingId} band={bandData} packages={booking.packages} linkState={backState} />}

      {booking.series && (
        <SeriesEventsCard
          bookings={seriesBookings.filter((item) => item.id !== booking.id)}
          isLoading={seriesBookingsLoading}
          onCopyEvent={() => setSearchParams({ sheet: 'copyEvent' })}
          onAddToSeries={() => navigate('/admin/bookings/new', {
            state: {
              seriesId: booking.series?.id,
              customerId: booking.customer.id,
              venueId: booking.venue?.id,
              bookingAgentId: booking.bookingAgent?.id,
            },
          })}
        />
      )}

      {booking.status !== 'CANCELLED' && (
        <ContractCard
          booking={booking}
          documents={documents}
          isCreating={contractActions.isCreatingContract}
          isVoidingContract={contractActions.isVoidingContract}
          isDeletingContract={contractActions.isDeletingContract}
          onCreateContract={() => {
            contractActions.createContract();
            setSearchParams({ sheet: 'contract' });
          }}
          onEdit={() => setSearchParams({ sheet: 'contract' })}
          onPreview={() => setSearchParams({ sheet: 'contract', readOnly: 'true' })}
          onSend={() => openCompose(contractShortcutType)}
          onResend={(templateType) => openCompose(templateType)}
          contractShortcutType={contractShortcutType}
          onVoid={(confirmSignedVoid) => {
            const contractId = booking.activeContract?.id;
            if (contractId) contractActions.voidContract({ contractId, confirmSignedVoid });
          }}
          onDelete={() => {
            const contractId = booking.activeContract?.id;
            if (contractId) contractActions.deleteContract(contractId);
          }}
        />
      )}

      {booking.series ? (
        <SeriesInvoiceCard
          seriesId={booking.series.id}
          seriesLabel={booking.series.label}
          onEdit={openEditInvoice}
          onSend={() => openCompose('series_invoice_cover')}
          onMarkSent={(invoice) => setSearchParams({ sheet: 'markSent', invoiceId: invoice.id })}
        />
      ) : (
        <InvoiceSection bookingId={bookingId} />
      )}
      <DocumentsCard bookingId={bookingId} />
    </div>
  );
}

export function BookingDetailDesktop({ bookingId }: BookingDetailDesktopProps) {
  const navigate = useNavigate();
  const [, setSearchParams] = useSearchParams();
  const { isLoaded } = useAuth();
  const { data: booking } = useBooking(bookingId);
  const { data: communications = [] } = useBookingCommunications(bookingId);
  const { data: documents = [] } = useBookingDocuments(bookingId);
  const { data: seriesBookings = [], isLoading: seriesBookingsLoading } = useSeriesBookings(booking?.series?.id);

  const { data: musicFormConfig, isLoading: musicFormConfigLoading } = useQuery({
    queryKey: ['booking-music-form-config', bookingId],
    queryFn: () => apiGet<MusicFormConfig>(`/bookings/${bookingId}/music-form-config`),
    enabled: isLoaded && !!booking && booking.hasMusicFormConfig,
  });

  const turnOnMusicForm = useConfigureMusicForm(bookingId, booking, () => setSearchParams({ sheet: 'musicTweak' }));
  const contractActions = useContractActions(bookingId);
  const fields = useBookingFields(bookingId);
  const { checklist, checklistLoading, toggleItem, addItem, isAddingItem } = useBookingChecklist(bookingId, booking, isLoaded);
  const { data: invoices = [] } = useBookingInvoices(bookingId);
  const bandMembersEnabled = isEnabled('VITE_FEATURE_BAND_MEMBERS');
  // The Band card's "has a multi-person lineup" signal (ADR-0073 §6) — deliberately kept off the
  // booking response, so it's derived here from the same query the Band sheet already uses.

  if (!booking) return null;

  const bandData = bandMembersEnabled ? booking.band : null;
  const title = booking.title ?? EVENT_TYPE_LABELS[booking.eventType];
  const backState = { from: `/admin/bookings/${bookingId}`, label: title };
  // #756: key off the deposit invoice, not a checklist item. Post-ADR-0057 `checklist` is goals-only
  // (`deposit_received` is a nested step key, never a goal key), so the old `checklist.some(key ===
  // 'deposit_received')` was always false and the combined email was never offered.
  const contractShortcutType = contractCoverTemplateFor(invoices);

  function openCompose(templateType?: BuiltInTemplateType) {
    setSearchParams(templateType ? { sheet: 'compose', templateType } : { sheet: 'compose' });
  }

  function openEditInvoice(invoice: Invoice) {
    setSearchParams({ sheet: 'invoice', invoiceId: invoice.id });
  }

  const data: DesktopBookingContentData = {
    booking,
    bookingId,
    bandData,
    documents,
    communications,
    seriesBookings,
    seriesBookingsLoading,
    musicFormConfig,
    musicFormConfigLoading,
    turnOnMusicForm,
    checklist: { checklist, checklistLoading, toggleItem, addItem, isAddingItem },
    contractActions,
    fields,
    invoices,
    contractShortcutType,
    backState,
  };
  const actions: DesktopBookingContentActions = { navigate, setSearchParams, openCompose, openEditInvoice };

  return (
    <div className="grid grid-cols-[3fr_2fr] gap-8 items-start mt-6">
      <DesktopBookingMainColumn data={data} actions={actions} />
      <DesktopBookingSidebar data={data} actions={actions} />
    </div>
  );
}
