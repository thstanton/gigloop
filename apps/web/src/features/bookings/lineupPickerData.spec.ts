import { describe, expect, it } from 'vitest';
import { bandMember } from '@/test/factories';
import type {
  BookingBandChair,
  BookingLineup,
  BookingPackageSummary,
} from '@/types/api';
import { affectedPlayersForPackageChoice, lineupPickerOptions } from './lineupPickerData';

const packages: BookingPackageSummary[] = [
  { id: 'evening', order: 3, label: 'Evening', icon: 'guitar' },
  { id: 'drinks', order: 1, label: 'Drinks', icon: 'guitar' },
  { id: 'breakfast', order: 2, label: 'Wedding breakfast', icon: 'guitar' },
];

const lineups: BookingLineup[] = [
  { id: 'lu-evening', label: '5-piece', packageIds: ['evening'] },
  { id: 'lu-trio', label: 'Trio', packageIds: ['drinks', 'breakfast'] },
  { id: 'lu-parked', label: 'Parked duo', packageIds: [] },
];

const chair = (id: string, lineupId: string, role: string, memberId: string | null): BookingBandChair => ({
  id,
  role,
  order: 1,
  lineupId,
  memberId,
  callTimes: [],
});

describe('lineupPickerData', () => {
  it('lists booking lineups in package order with their other package labels and parts', () => {
    const options = lineupPickerOptions(lineups, packages, [
      chair('ch-keys', 'lu-trio', 'Keys', null),
      chair('ch-bass', 'lu-trio', 'Bass', null),
    ]);

    expect(options).toEqual([
      {
        id: 'lu-trio',
        label: 'Trio',
        packageLabel: 'Drinks',
        roles: 'Keys, Bass',
        alsoPlays: ['Wedding breakfast'],
      },
      {
        id: 'lu-evening',
        label: '5-piece',
        packageLabel: 'Evening',
        roles: 'No parts yet',
        alsoPlays: [],
      },
      {
        id: 'lu-parked',
        label: 'Parked duo',
        packageLabel: null,
        roles: 'No parts yet',
        alsoPlays: [],
      },
    ]);
  });

  it('warns only for players who lose the selected package and identifies who leaves the gig', () => {
    const sharedLineup: BookingLineup = { id: 'lu-shared', label: 'Trio', packageIds: ['evening', 'drinks'] };
    const eveningOnly: BookingLineup = { id: 'lu-evening-only', label: 'Duo', packageIds: ['evening'] };
    const current = [sharedLineup, eveningOnly];
    const ana = bandMember({
      id: 'm-ana',
      contactId: 'c-ana',
      status: 'CONFIRMED',
      contact: { id: 'c-ana', name: 'Ana' },
    });
    const priya = bandMember({
      id: 'm-priya',
      contactId: 'c-priya',
      status: 'INVITED',
      contact: { id: 'c-priya', name: 'Priya' },
    });
    const chairs = [
      chair('ch-ana', sharedLineup.id, 'Keys', ana.id),
      chair('ch-priya', eveningOnly.id, 'Bass', priya.id),
    ];

    expect(
      affectedPlayersForPackageChoice('evening', { kind: 'template', id: 'lt-five' }, current, chairs, [ana, priya], packages),
    ).toEqual([
      {
        id: 'm-ana',
        name: 'Ana',
        confirmed: true,
        remainingPackageLabels: ['Drinks'],
        willLeaveGig: false,
      },
      {
        id: 'm-priya',
        name: 'Priya',
        confirmed: false,
        remainingPackageLabels: [],
        willLeaveGig: true,
      },
    ]);

    expect(
      affectedPlayersForPackageChoice(
        'evening',
        { kind: 'booking-lineup', id: 'lu-shared' },
        current,
        chairs,
        [ana, priya],
        packages,
      ).map((player) => player.name),
    ).toEqual(['Priya']);
  });
});
