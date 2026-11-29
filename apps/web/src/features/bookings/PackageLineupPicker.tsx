import { useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  ResponsiveDialog,
  ResponsiveDialogContent,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
} from '@/components/ui/responsive-dialog';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type {
  AffectedPlayer,
  BookingLineupOption,
  LineupTemplateOption,
  PackageLineupChoice,
} from './lineupPickerData';

export type {
  AffectedPlayer,
  BookingLineupOption,
  LineupTemplateOption,
  PackageLineupChoice,
} from './lineupPickerData';

interface PackageLineupPickerProps {
  packageLabel: string;
  currentLineupId: string | null;
  currentLineupLabel: string;
  bookingLineups: BookingLineupOption[];
  lineupTemplates: LineupTemplateOption[];
  lineupTemplatesLoading: boolean;
  affectedPlayersForChoice: (choice: PackageLineupChoice) => AffectedPlayer[];
  onChoose: (choice: PackageLineupChoice) => Promise<unknown>;
  isSaving: boolean;
}

const DECIDE_LATER = '__decide_later__';
const NEW_LINEUP = '__new_lineup__';
const LOADING_LINEUPS = '__loading_lineups__';
const LINEUP_PREFIX = 'booking-lineup:';
const TEMPLATE_PREFIX = 'template:';

function choiceValue(choice: PackageLineupChoice): string {
  if (choice.kind === 'booking-lineup') return `${LINEUP_PREFIX}${choice.id}`;
  if (choice.kind === 'template') return `${TEMPLATE_PREFIX}${choice.id}`;
  if (choice.kind === 'new-lineup') return NEW_LINEUP;
  return DECIDE_LATER;
}

function optionLabel(
  value: string,
  bookingLineups: BookingLineupOption[],
  lineupTemplates: LineupTemplateOption[],
): string {
  if (value === DECIDE_LATER) return 'Decide later';
  if (value === NEW_LINEUP) return 'New lineup';
  const bookingLineup = bookingLineups.find(
    (option) => choiceValue({ kind: 'booking-lineup', id: option.id }) === value,
  );
  if (bookingLineup) return bookingLineup.label;
  const template = lineupTemplates.find(
    (option) => choiceValue({ kind: 'template', id: option.id }) === value,
  );
  return template?.label ?? 'Decide later';
}

function choiceFromValue(value: string): PackageLineupChoice | null {
  if (value === DECIDE_LATER) return { kind: 'decide-later' };
  if (value === NEW_LINEUP) return { kind: 'new-lineup' };
  if (value.startsWith(LINEUP_PREFIX)) return { kind: 'booking-lineup', id: value.slice(LINEUP_PREFIX.length) };
  if (value.startsWith(TEMPLATE_PREFIX)) return { kind: 'template', id: value.slice(TEMPLATE_PREFIX.length) };
  return null;
}

function joinedNames(names: string[]): string {
  if (names.length < 2) return names[0] ?? '';
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

function SwitchWarning({
  packageLabel,
  nextLineup,
  currentLineupLabel,
  affectedPlayers,
  onConfirm,
  onCancel,
  isSaving,
}: {
  packageLabel: string;
  nextLineup: string;
  currentLineupLabel: string;
  affectedPlayers: AffectedPlayer[];
  onConfirm: () => void;
  onCancel: () => void;
  isSaving: boolean;
}) {
  const confirmedWhoStay = affectedPlayers.filter(
    (player) => player.confirmed && player.remainingPackageLabels.length > 0,
  );
  const whoLeave = affectedPlayers.filter((player) => player.willLeaveGig);
  const whoKeepOtherParts = affectedPlayers.filter(
    (player) => !player.willLeaveGig && player.remainingPackageLabels.length === 0,
  );

  return (
    <ResponsiveDialog open onOpenChange={(open) => { if (!open && !isSaving) onCancel(); }}>
      <ResponsiveDialogContent>
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle>Switch {packageLabel} to {nextLineup}?</ResponsiveDialogTitle>
        </ResponsiveDialogHeader>
        <div className="space-y-2 text-base text-foreground">
          {confirmedWhoStay.length > 0 && (
            <p>
              {joinedNames(confirmedWhoStay.map((player) => player.name))}{' '}
              {confirmedWhoStay.length === 1 && confirmedWhoStay[0].name !== 'You' ? 'is' : 'are'} confirmed —{' '}
              {confirmedWhoStay.length === 1 && confirmedWhoStay[0].name === 'You' ? 'you' : 'they'} still play{' '}
              {joinedNames([...new Set(confirmedWhoStay.flatMap((player) => player.remainingPackageLabels))])}.
            </p>
          )}
          {whoLeave.map((player) => (
            <p key={player.id}>{player.name} has no other part, so they come off this gig.</p>
          ))}
          {whoKeepOtherParts.map((player) => (
            <p key={player.id}>{player.name} still has another part on this gig.</p>
          ))}
          {affectedPlayers.length > 0 && (
            <p className="text-sm text-muted">
              {joinedNames(affectedPlayers.map((player) => player.name))} will no longer play {packageLabel}.
            </p>
          )}
        </div>
        <div className="mt-4 flex gap-2">
          <Button variant="outline" onClick={onCancel} disabled={isSaving}>
            Keep {currentLineupLabel}
          </Button>
          <Button onClick={onConfirm} disabled={isSaving}>
            {isSaving ? 'Switching…' : `Switch to ${nextLineup}`}
          </Button>
        </div>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}

export function PackageLineupPicker({
  packageLabel,
  currentLineupId,
  currentLineupLabel,
  bookingLineups,
  lineupTemplates,
  lineupTemplatesLoading,
  affectedPlayersForChoice,
  onChoose,
  isSaving,
}: PackageLineupPickerProps) {
  const [pendingChoice, setPendingChoice] = useState<PackageLineupChoice | null>(null);
  const [pendingValue, setPendingValue] = useState<string | null>(null);
  const [pendingAffectedPlayers, setPendingAffectedPlayers] = useState<AffectedPlayer[]>([]);

  const currentValue = currentLineupId ? `${LINEUP_PREFIX}${currentLineupId}` : DECIDE_LATER;
  const nextLineup = pendingValue
    ? optionLabel(pendingValue, bookingLineups, lineupTemplates)
    : 'Decide later';

  async function commitChoice(choice: PackageLineupChoice): Promise<boolean> {
    try {
      await onChoose(choice);
      return true;
    } catch {
      // The mutation hook surfaces the failure toast; leave the current value unchanged so it can be retried.
      return false;
    }
  }

  function chooseValue(value: string) {
    const choice = choiceFromValue(value);
    if (!choice || value === currentValue) return;
    const affectedPlayers = affectedPlayersForChoice(choice);
    if (affectedPlayers.length > 0) {
      setPendingChoice(choice);
      setPendingValue(value);
      setPendingAffectedPlayers(affectedPlayers);
      return;
    }
    void commitChoice(choice);
  }

  return (
    <>
      <Select value={currentValue} onValueChange={chooseValue} disabled={isSaving}>
        <SelectTrigger aria-label={`Lineup for ${packageLabel}`}>
          <SelectValue>{isSaving ? 'Switching…' : currentLineupLabel}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {bookingLineups.length > 0 && (
            <SelectGroup>
              <SelectLabel>Already on this gig</SelectLabel>
              {bookingLineups.map((lineup) => (
                <SelectItem key={lineup.id} value={`${LINEUP_PREFIX}${lineup.id}`}>
                  <span className="flex flex-col space-y-0.5">
                    <span>
                      {lineup.packageLabel
                        ? `Same as ${lineup.packageLabel} — ${lineup.label}`
                        : `${lineup.label} — not playing anything yet`}
                    </span>
                    <span className="text-sm text-muted">
                      {lineup.roles}{lineup.alsoPlays.length > 0 ? ` · also plays ${joinedNames(lineup.alsoPlays)}` : ''}
                    </span>
                  </span>
                </SelectItem>
              ))}
            </SelectGroup>
          )}
          {(lineupTemplates.length > 0 || lineupTemplatesLoading) && (
            <>
              {bookingLineups.length > 0 && <SelectSeparator />}
              <SelectGroup>
                <SelectLabel>Your lineups</SelectLabel>
                {lineupTemplatesLoading && (
                  <SelectItem disabled value={LOADING_LINEUPS}>Loading your lineups…</SelectItem>
                )}
                {lineupTemplates.map((lineup) => (
                  <SelectItem key={lineup.id} value={`${TEMPLATE_PREFIX}${lineup.id}`}>
                    <span className="flex flex-col space-y-0.5">
                      <span>{lineup.label}</span>
                      <span className="text-sm text-muted">{lineup.roles}</span>
                    </span>
                  </SelectItem>
                ))}
              </SelectGroup>
            </>
          )}
          {(bookingLineups.length > 0 || lineupTemplates.length > 0 || lineupTemplatesLoading) && (
            <SelectSeparator />
          )}
          <SelectItem value={NEW_LINEUP}>+ New lineup for this gig</SelectItem>
          <SelectSeparator />
          <SelectGroup>
            <SelectLabel>Decide later</SelectLabel>
            <SelectItem value={DECIDE_LATER}>
              <span className="flex flex-col space-y-0.5">
                <span>Decide later</span>
                <span className="text-sm text-muted">{packageLabel} has no lineup yet</span>
              </span>
            </SelectItem>
          </SelectGroup>
        </SelectContent>
      </Select>

      {pendingChoice && (
        <SwitchWarning
          packageLabel={packageLabel}
          nextLineup={nextLineup}
          currentLineupLabel={currentLineupLabel}
          affectedPlayers={pendingAffectedPlayers}
          onConfirm={async () => {
            if (await commitChoice(pendingChoice)) {
              setPendingChoice(null);
              setPendingValue(null);
              setPendingAffectedPlayers([]);
            }
          }}
          onCancel={() => {
            setPendingChoice(null);
            setPendingValue(null);
            setPendingAffectedPlayers([]);
          }}
          isSaving={isSaving}
        />
      )}
    </>
  );
}
