import type {
  BookingBandChair,
  BookingBandMember,
  BookingLineup,
  BookingPackageSummary,
} from '@/types/api';
import { lineupName } from './bandParts';

export type PackageLineupChoice =
  | { kind: 'booking-lineup'; id: string }
  | { kind: 'template'; id: string }
  | { kind: 'new-lineup' }
  | { kind: 'decide-later' };

export interface BookingLineupOption {
  id: string;
  label: string;
  packageLabel: string | null;
  roles: string;
  alsoPlays: string[];
}

export interface LineupTemplateOption {
  id: string;
  label: string;
  roles: string;
}

export interface AffectedPlayer {
  id: string;
  name: string;
  confirmed: boolean;
  remainingPackageLabels: string[];
  willLeaveGig: boolean;
}

export function lineupPickerOptions(
  lineups: BookingLineup[],
  packages: BookingPackageSummary[],
  chairs: BookingBandChair[],
): BookingLineupOption[] {
  const orderedPackages = [...packages].sort((a, b) => a.order - b.order);

  return lineups
    .map((lineup) => {
      const linkedPackages = orderedPackages.filter((pkg) => lineup.packageIds.includes(pkg.id));
      const first = linkedPackages[0];
      const roles = chairs
        .filter((chair) => chair.lineupId === lineup.id)
        .sort((a, b) => a.order - b.order)
        .map((chair) => chair.role);

      return {
        packageOrder: first?.order ?? Number.MAX_SAFE_INTEGER,
        option: {
          id: lineup.id,
          label: lineupName(lineup, chairs),
          packageLabel: first?.label ?? null,
          roles: roles.length ? roles.join(', ') : 'No parts yet',
          alsoPlays: linkedPackages.slice(1).map((pkg) => pkg.label),
        },
      };
    })
    .sort((a, b) => a.packageOrder - b.packageOrder || a.option.label.localeCompare(b.option.label))
    .map((entry) => entry.option);
}

function remainingPackageIdsFor(
  memberId: string,
  packageId: string,
  chairs: BookingBandChair[],
  lineups: BookingLineup[],
  displacedIds: Set<string>,
  deletedLineupIds: Set<string>,
): string[] {
  const survivingLineupIds = new Set(
    chairs
      .filter((chair) => chair.memberId === memberId && !deletedLineupIds.has(chair.lineupId))
      .map((chair) => chair.lineupId),
  );
  return lineups
    .filter((lineup) => survivingLineupIds.has(lineup.id))
    .flatMap((lineup) =>
      lineup.packageIds.filter((id) => !(displacedIds.has(lineup.id) && id === packageId)),
    );
}

function affectedPlayerForMember(
  memberId: string,
  packageId: string,
  chairs: BookingBandChair[],
  lineups: BookingLineup[],
  members: BookingBandMember[],
  packages: BookingPackageSummary[],
  displacedIds: Set<string>,
  deletedLineupIds: Set<string>,
): AffectedPlayer | null {
  const member = members.find((candidate) => candidate.id === memberId);
  if (!member) return null;

  const survivingChairs = chairs.filter(
    (chair) => chair.memberId === memberId && !deletedLineupIds.has(chair.lineupId),
  );
  const remainingPackageIds = new Set(
    remainingPackageIdsFor(memberId, packageId, chairs, lineups, displacedIds, deletedLineupIds),
  );
  return {
    id: member.id,
    name: member.isSelf ? 'You' : member.contact.name,
    confirmed: member.status === 'CONFIRMED',
    remainingPackageLabels: packages
      .filter((pkg) => remainingPackageIds.has(pkg.id))
      .sort((a, b) => a.order - b.order)
      .map((pkg) => pkg.label),
    willLeaveGig: survivingChairs.length === 0,
  };
}

export function affectedPlayersForPackageChoice(
  packageId: string,
  choice: PackageLineupChoice,
  lineups: BookingLineup[],
  chairs: BookingBandChair[],
  members: BookingBandMember[],
  packages: BookingPackageSummary[],
): AffectedPlayer[] {
  const selectedLineupId = choice.kind === 'booking-lineup' ? choice.id : null;
  const displacedLineups = lineups.filter(
    (lineup) => lineup.id !== selectedLineupId && lineup.packageIds.includes(packageId),
  );
  if (displacedLineups.length === 0) return [];

  const displacedIds = new Set(displacedLineups.map((lineup) => lineup.id));
  const deletedLineupIds = new Set(
    displacedLineups.filter((lineup) => lineup.packageIds.length === 1).map((lineup) => lineup.id),
  );
  const affectedMemberIds = [
    ...new Set(
      chairs
        .filter((chair) => displacedIds.has(chair.lineupId) && chair.memberId !== null)
        .map((chair) => chair.memberId)
        .filter((memberId): memberId is string => memberId !== null),
    ),
  ];

  return affectedMemberIds
    .map((memberId) =>
      affectedPlayerForMember(
        memberId,
        packageId,
        chairs,
        lineups,
        members,
        packages,
        displacedIds,
        deletedLineupIds,
      ),
    )
    .filter((player): player is AffectedPlayer => player !== null);
}
