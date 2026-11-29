import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { BandAtom } from './BandAtom';
import { useBandMutations } from './useBandMutations';
import { useLineupTemplates } from '@/lib/hooks/useLineupTemplates';
import { useRoleVocabulary } from '@/lib/hooks/useRoleVocabulary';
import type {
  BookingBandChair,
  BookingBandMember,
  BookingLineup,
  BookingPackageSummary,
  Contact,
  PerformanceSet,
} from '@/types/api';

// Band members v1 (#879, ADR-0072 §6 / #885), rebuilt by #1059 on ADR-0084 §2. Opened from the
// booking via ?sheet=band — the "change something" surface: who fills which part of the day, one
// block per package.

interface Props {
  bookingId: string;
  lineups: BookingLineup[];
  chairs: BookingBandChair[];
  members: BookingBandMember[];
  packages: BookingPackageSummary[];
  sets: PerformanceSet[];
  venue: Contact | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function BandSheet({ bookingId, lineups, chairs, members = [], packages, sets, venue, open, onOpenChange }: Props) {
  const { data: lineupTemplates = [], isLoading: lineupTemplatesLoading } = useLineupTemplates(open);
  const instrumentVocabulary = useRoleVocabulary(open);

  const {
    applyLineup,
    setPackageLineup,
    updateChair,
    orderParts,
    removeLineup,
    addChair,
    removeChair,
    assignChair,
  } = useBandMutations(bookingId);

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent side="right" className="flex w-full flex-col overflow-y-auto sm:max-w-lg">
          <SheetHeader>
            <SheetTitle>Band</SheetTitle>
            <SheetDescription>Who plays each part of the day</SheetDescription>
          </SheetHeader>

          <div className="mt-4">
            <BandAtom
              lineups={lineups}
              chairs={chairs}
              members={members}
              packages={packages}
              sets={sets}
              venue={venue}
              instrumentVocabulary={instrumentVocabulary}
              lineupTemplates={lineupTemplates}
              lineupTemplatesLoading={lineupTemplatesLoading}
              onSetPackageLineup={(packageId, choice) => setPackageLineup.mutateAsync({ packageId, choice })}
              isSettingPackageLineup={setPackageLineup.isPending}
              onApplyLineup={(lineupTemplateId, packageIds) => applyLineup.mutate({ lineupTemplateId, packageIds })}
              isApplyingLineup={applyLineup.isPending}
              onRenamePart={(chairId, role) => updateChair.mutateAsync({ chairId, updates: { role } })}
              renamingChairId={updateChair.isPending ? (updateChair.variables?.chairId ?? null) : null}
              onOrderParts={(lineupId, orderedPartIds) => orderParts.mutateAsync({ lineupId, orderedPartIds })}
              orderingLineupId={orderParts.isPending ? (orderParts.variables?.lineupId ?? null) : null}
              onRemoveLineup={(lineupId) => removeLineup.mutate(lineupId)}
              removingLineupId={removeLineup.isPending ? (removeLineup.variables ?? null) : null}
              onAddChair={(role, lineupId) => addChair.mutate({ role, lineupId })}
              isAddingChair={addChair.isPending}
              onRemoveChair={(chairId) => removeChair.mutate(chairId)}
              onAssignChair={(chairId, contactId) => assignChair.mutate({ chairId, contactId })}
              assigningChairId={assignChair.isPending ? (assignChair.variables?.chairId ?? null) : null}
            />
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
