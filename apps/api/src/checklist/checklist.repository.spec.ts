import { ChecklistRepository } from './checklist.repository';
import { PrismaService } from '../prisma/prisma.service';
import { BAND_BRIEFED_GOAL_KEY, BAND_CHECKLIST_GOAL_KEY, CHECKLIST_DEFAULTS } from './checklist-defaults';

type MockPrisma = {
  booking: { findMany: jest.Mock };
  bookingChecklistItem: {
    findMany: jest.Mock;
    findFirst: jest.Mock;
    findUnique: jest.Mock;
    updateMany: jest.Mock;
    update: jest.Mock;
    create: jest.Mock;
    createMany: jest.Mock;
  };
  bookingChecklistStep: {
    findFirst: jest.Mock;
    findMany: jest.Mock;
    update: jest.Mock;
    updateMany: jest.Mock;
    deleteMany: jest.Mock;
    createMany: jest.Mock;
  };
  bookingBandMember: { findMany: jest.Mock };
  bookingBandChair: { findMany: jest.Mock };
  $transaction: jest.Mock;
};

function makePrisma(): MockPrisma {
  return {
    booking: { findMany: jest.fn() },
    bookingChecklistItem: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      updateMany: jest.fn(),
      update: jest.fn(),
      create: jest.fn(),
      createMany: jest.fn(),
    },
    bookingChecklistStep: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
      deleteMany: jest.fn(),
      createMany: jest.fn(),
    },
    bookingBandMember: { findMany: jest.fn() },
    bookingBandChair: { findMany: jest.fn() },
    $transaction: jest.fn(),
  };
}

const TODAY = new Date('2025-01-06T00:00:00.000Z');
const REMINDER_LEAD_DAYS = 7;

function makeItem(overrides: Partial<{
  id: string;
  key: string | null;
  label: string;
  state: string;
  dueDate: Date | null;
  requiredForStatus: string | null;
  order: number;
}> = {}) {
  return {
    id: 'item-1',
    key: 'send_quote',
    label: 'Send quote',
    state: 'PENDING',
    dueDate: null,
    requiredForStatus: null,
    order: 0,
    ...overrides,
  };
}

function makeBooking(overrides: Partial<{
  id: string;
  date: Date;
  title: string | null;
  status: string;
  customer: { name: string };
  venue: { name: string } | null;
  checklistItems: ReturnType<typeof makeItem>[];
}> = {}) {
  return {
    id: 'booking-1',
    date: new Date('2025-01-20T19:00:00.000Z'),
    title: 'Wedding',
    status: 'CONFIRMED',
    customer: { name: 'Alice Smith' },
    venue: null,
    checklistItems: [],
    ...overrides,
  };
}

describe('ChecklistRepository — findActionItems', () => {
  let repo: ChecklistRepository;
  let prisma: MockPrisma;

  beforeEach(() => {
    prisma = makePrisma();
    repo = new ChecklistRepository(prisma as unknown as PrismaService);
  });

  it('returns empty array when no bookings have surfaceable items', async () => {
    prisma.booking.findMany.mockResolvedValue([]);

    const result = await repo.findActionItems('u1', TODAY, REMINDER_LEAD_DAYS);

    expect(result).toHaveLength(0);
  });

  it('excludes bookings whose items are not surfaceable (undated, no requiredForStatus)', async () => {
    const booking = makeBooking({ checklistItems: [makeItem({ dueDate: null, requiredForStatus: null })] });
    prisma.booking.findMany.mockResolvedValue([booking]);

    const result = await repo.findActionItems('u1', TODAY, REMINDER_LEAD_DAYS);

    expect(result).toHaveLength(0);
  });

  describe('surfacing rule 1: dated items', () => {
    it('surfaces a dated item whose dueDate is within the lead window', async () => {
      const item = makeItem({ dueDate: new Date('2025-01-10T00:00:00.000Z') }); // today+4
      const booking = makeBooking({ checklistItems: [item] });
      prisma.booking.findMany.mockResolvedValue([booking]);

      const result = await repo.findActionItems('u1', TODAY, REMINDER_LEAD_DAYS);

      expect(result).toHaveLength(1);
      expect(result[0].item.id).toBe('item-1');
    });

    it('does not surface a dated item whose dueDate is beyond the lead window', async () => {
      const item = makeItem({ dueDate: new Date('2025-01-20T00:00:00.000Z') }); // today+14
      const booking = makeBooking({ checklistItems: [item] });
      prisma.booking.findMany.mockResolvedValue([booking]);

      const result = await repo.findActionItems('u1', TODAY, REMINDER_LEAD_DAYS);

      expect(result).toHaveLength(0);
    });

    it('surfaces a dated item whose dueDate equals exactly the cutoff', async () => {
      const item = makeItem({ dueDate: new Date('2025-01-13T00:00:00.000Z') }); // today+7
      const booking = makeBooking({ checklistItems: [item] });
      prisma.booking.findMany.mockResolvedValue([booking]);

      const result = await repo.findActionItems('u1', TODAY, REMINDER_LEAD_DAYS);

      expect(result).toHaveLength(1);
    });
  });

  describe('surfacing rule 2: undated status-gate items', () => {
    it('surfaces an undated status-gate item when it is the only blocker for that status', async () => {
      const item = makeItem({ requiredForStatus: 'CONFIRMED' });
      const booking = makeBooking({ checklistItems: [item] });
      prisma.booking.findMany.mockResolvedValue([booking]);

      const result = await repo.findActionItems('u1', TODAY, REMINDER_LEAD_DAYS);

      expect(result).toHaveLength(1);
      expect(result[0].item.id).toBe('item-1');
    });

    it('does not surface an undated status-gate item when other blockers for the same status exist', async () => {
      const item1 = makeItem({ id: 'item-1', requiredForStatus: 'CONFIRMED' });
      const item2 = makeItem({ id: 'item-2', requiredForStatus: 'CONFIRMED', order: 1 });
      const booking = makeBooking({ checklistItems: [item1, item2] });
      prisma.booking.findMany.mockResolvedValue([booking]);

      const result = await repo.findActionItems('u1', TODAY, REMINDER_LEAD_DAYS);

      expect(result).toHaveLength(0);
    });
  });

  describe('stage gate', () => {
    it('does not surface an item required for a stage the booking has already passed', async () => {
      // deposit (requiredForStatus CONFIRMED), due within window, on a COMPLETE booking
      const item = makeItem({ dueDate: new Date('2025-01-10T00:00:00.000Z'), requiredForStatus: 'CONFIRMED' });
      const booking = makeBooking({ status: 'COMPLETE', checklistItems: [item] });
      prisma.booking.findMany.mockResolvedValue([booking]);

      const result = await repo.findActionItems('u1', TODAY, REMINDER_LEAD_DAYS);

      expect(result).toHaveLength(0);
    });

    it('surfaces the same item while the booking is still at that stage', async () => {
      const item = makeItem({ dueDate: new Date('2025-01-10T00:00:00.000Z'), requiredForStatus: 'CONFIRMED' });
      const booking = makeBooking({ status: 'CONFIRMED', checklistItems: [item] });
      prisma.booking.findMany.mockResolvedValue([booking]);

      const result = await repo.findActionItems('u1', TODAY, REMINDER_LEAD_DAYS);

      expect(result).toHaveLength(1);
    });
  });

  describe('first-item selection', () => {
    it('returns only the first surfaceable item per booking ordered by order', async () => {
      const item1 = makeItem({ id: 'item-1', dueDate: new Date('2025-01-08T00:00:00.000Z'), order: 0 });
      const item2 = makeItem({ id: 'item-2', dueDate: new Date('2025-01-09T00:00:00.000Z'), order: 1 });
      const booking = makeBooking({ checklistItems: [item1, item2] });
      prisma.booking.findMany.mockResolvedValue([booking]);

      const result = await repo.findActionItems('u1', TODAY, REMINDER_LEAD_DAYS);

      expect(result).toHaveLength(1);
      expect(result[0].item.id).toBe('item-1');
    });

    it('skips non-surfaceable items to reach the first surfaceable one', async () => {
      const notSurfaceable = makeItem({ id: 'item-1', dueDate: null, requiredForStatus: null, order: 0 });
      const surfaceable = makeItem({ id: 'item-2', dueDate: new Date('2025-01-08T00:00:00.000Z'), order: 1 });
      const booking = makeBooking({ checklistItems: [notSurfaceable, surfaceable] });
      prisma.booking.findMany.mockResolvedValue([booking]);

      const result = await repo.findActionItems('u1', TODAY, REMINDER_LEAD_DAYS);

      expect(result[0].item.id).toBe('item-2');
    });
  });

  describe('state mapping', () => {
    it('exposes FAILED state directly on the returned item', async () => {
      const item = makeItem({ state: 'FAILED', dueDate: new Date('2025-01-08T00:00:00.000Z') });
      const booking = makeBooking({ checklistItems: [item] });
      prisma.booking.findMany.mockResolvedValue([booking]);

      const result = await repo.findActionItems('u1', TODAY, REMINDER_LEAD_DAYS);

      expect(result[0].item.state).toBe('FAILED');
    });

    it('exposes PENDING state directly on the returned item', async () => {
      const item = makeItem({ state: 'PENDING', dueDate: new Date('2025-01-08T00:00:00.000Z') });
      const booking = makeBooking({ checklistItems: [item] });
      prisma.booking.findMany.mockResolvedValue([booking]);

      const result = await repo.findActionItems('u1', TODAY, REMINDER_LEAD_DAYS);

      expect(result[0].item.state).toBe('PENDING');
    });
  });

  describe('multi-step goal active-step surfacing (ADR-0057)', () => {
    // A contract goal: created + sent, due within window, on a CONFIRMED booking.
    const contractGoal = (steps: Array<{ key: string; state: string; completedBy: string; order: number }>) => ({
      id: 'g-contract',
      key: 'get_contract_signed',
      label: 'Get the contract signed',
      state: 'PENDING',
      dueDate: new Date('2025-01-08T00:00:00.000Z'),
      requiredForStatus: 'CONFIRMED',
      order: 0,
      steps,
    });

    it('omits the goal while its active step awaits the client (CUSTOMER signing)', async () => {
      const goal = contractGoal([
        { key: 'create_contract', state: 'COMPLETE', completedBy: 'USER', order: 1 },
        { key: 'send_contract', state: 'COMPLETE', completedBy: 'USER', order: 2 },
        { key: 'contract_signed', state: 'PENDING', completedBy: 'CUSTOMER', order: 3 },
      ]);
      prisma.booking.findMany.mockResolvedValue([makeBooking({ status: 'CONFIRMED', checklistItems: [goal] })]);

      const result = await repo.findActionItems('u1', TODAY, REMINDER_LEAD_DAYS);

      expect(result).toHaveLength(0);
    });

    it('surfaces the active step (relabelled) while it is the musician’s to act on', async () => {
      const goal = contractGoal([
        { key: 'create_contract', state: 'COMPLETE', completedBy: 'USER', order: 1 },
        { key: 'send_contract', state: 'PENDING', completedBy: 'USER', order: 2 },
        { key: 'contract_signed', state: 'PENDING', completedBy: 'CUSTOMER', order: 3 },
      ]);
      // The step's own label rides through so the dashboard shows the concrete next action.
      goal.steps[1] = { ...goal.steps[1], label: 'Send it to the client' } as never;
      prisma.booking.findMany.mockResolvedValue([makeBooking({ status: 'CONFIRMED', checklistItems: [goal] })]);

      const result = await repo.findActionItems('u1', TODAY, REMINDER_LEAD_DAYS);

      expect(result).toHaveLength(1);
      expect(result[0].item).toMatchObject({ key: 'send_contract', label: 'Send it to the client' });
    });
  });

  it('includes booking metadata alongside the item', async () => {
    const item = makeItem({ dueDate: new Date('2025-01-08T00:00:00.000Z') });
    const booking = makeBooking({
      id: 'b-42',
      date: new Date('2025-01-20T19:00:00.000Z'),
      title: 'The Big Gig',
      customer: { name: 'Jane Doe' },
      venue: { name: 'The Venue' },
      checklistItems: [item],
    });
    prisma.booking.findMany.mockResolvedValue([booking]);

    const result = await repo.findActionItems('u1', TODAY, REMINDER_LEAD_DAYS);

    expect(result[0].booking).toMatchObject({
      id: 'b-42',
      title: 'The Big Gig',
      customer: { name: 'Jane Doe' },
      venue: { name: 'The Venue' },
    });
  });
});

describe('ChecklistRepository — findItemByKey', () => {
  let repo: ChecklistRepository;
  let prisma: MockPrisma;

  beforeEach(() => {
    prisma = makePrisma();
    repo = new ChecklistRepository(prisma as unknown as PrismaService);
  });

  it('looks up an item by booking + key, selecting id and state', async () => {
    prisma.bookingChecklistItem.findFirst.mockResolvedValue({ id: 'ci9', state: 'SKIPPED' });
    const result = await repo.findItemByKey('b1', 'add_venue');
    expect(prisma.bookingChecklistItem.findFirst).toHaveBeenCalledWith({
      where: { bookingId: 'b1', key: 'add_venue' },
      select: { id: true, state: true },
    });
    expect(result).toEqual({ id: 'ci9', state: 'SKIPPED' });
  });
});

describe('ChecklistRepository — seedReminderItem (Module 4)', () => {
  let repo: ChecklistRepository;
  let prisma: MockPrisma;
  const BOOKING_DATE = new Date('2025-06-01T19:00:00.000Z');
  const CREATED_AT = new Date('2025-01-01T00:00:00.000Z');

  beforeEach(() => {
    // Seeding floors due dates at now (#1106); pin the clock at creation so rule dates stand.
    jest.useFakeTimers().setSystemTime(CREATED_AT);
    prisma = makePrisma();
    repo = new ChecklistRepository(prisma as unknown as PrismaService);
    // $transaction(callback) runs the callback with the same mock as the tx client.
    prisma.$transaction.mockImplementation((cb: (tx: MockPrisma) => unknown) => cb(prisma));
  });

  afterEach(() => jest.useRealTimers());

  it('is idempotent — returns the existing item without inserting when the key is present', async () => {
    prisma.bookingChecklistItem.findFirst.mockResolvedValue({ id: 'existing', key: 'add_venue' });

    const result = await repo.seedReminderItem('u1', 'b1', 'add_venue', BOOKING_DATE, CREATED_AT);

    expect(result).toEqual({ id: 'existing', key: 'add_venue' });
    expect(prisma.bookingChecklistItem.create).not.toHaveBeenCalled();
    expect(prisma.bookingChecklistItem.updateMany).not.toHaveBeenCalled();
  });

  it('throws for an unknown reminder key', async () => {
    prisma.bookingChecklistItem.findFirst.mockResolvedValue(null);
    await expect(
      repo.seedReminderItem('u1', 'b1', 'not_a_key', BOOKING_DATE, CREATED_AT),
    ).rejects.toThrow('Unknown reminder key: not_a_key');
  });

  it('inserts in template position and shifts the tail by +1', async () => {
    prisma.bookingChecklistItem.findFirst.mockResolvedValue(null);
    // A booking that only has a later-template goal (invoice_the_balance, order 1).
    prisma.bookingChecklistItem.findMany.mockResolvedValue([
      { key: 'invoice_the_balance', order: 1 },
    ]);
    prisma.bookingChecklistItem.create.mockResolvedValue({ id: 'new', key: 'add_venue', order: 1 });

    await repo.seedReminderItem('u1', 'b1', 'add_venue', BOOKING_DATE, CREATED_AT);

    // add_venue precedes invoice_the_balance in the template → inserted at order 1, tail shifted.
    expect(prisma.bookingChecklistItem.updateMany).toHaveBeenCalledWith({
      where: { bookingId: 'b1', order: { gte: 1 } },
      data: { order: { increment: 1 } },
    });
    const createArg = prisma.bookingChecklistItem.create.mock.calls[0][0];
    expect(createArg.data).toMatchObject({ key: 'add_venue', order: 1, bookingId: 'b1', userId: 'u1' });
  });

  it('seeds a goal PENDING (BLOCKED retired, ADR-0057) and computes its due date from the rule', async () => {
    prisma.bookingChecklistItem.findFirst.mockResolvedValue(null);
    prisma.bookingChecklistItem.findMany.mockResolvedValue([]);
    prisma.bookingChecklistItem.create.mockResolvedValue({ id: 'new' });

    // send_thank_you dependsOn play_the_gig, dueDateRule bookingDate +7. Inter-goal order is now
    // soft status — the dependency never hard-blocks, so the seed starts PENDING, not BLOCKED.
    await repo.seedReminderItem('u1', 'b1', 'send_thank_you', BOOKING_DATE, CREATED_AT);

    const createArg = prisma.bookingChecklistItem.create.mock.calls[0][0];
    expect(createArg.data.state).toBe('PENDING');
    expect(createArg.data.dueDate).toEqual(new Date('2025-06-08T19:00:00.000Z')); // +7 days
  });

  it('on-demand seeds a multi-step goal WITH its canonical steps (toggle-on from the per-concern control, #609)', async () => {
    prisma.bookingChecklistItem.findFirst.mockResolvedValue(null);
    prisma.bookingChecklistItem.findMany.mockResolvedValue([]);
    prisma.bookingChecklistItem.create.mockResolvedValue({ id: 'new', key: 'get_contract_signed' });

    // Turning the "Get the contract signed" goal on (RemindMeAbout) seeds the goal AND its steps —
    // the backend owns step structure, so the goal is never seeded as a bare stepless row.
    await repo.seedReminderItem('u1', 'b1', 'get_contract_signed', BOOKING_DATE, CREATED_AT);

    const createArg = prisma.bookingChecklistItem.create.mock.calls[0][0];
    expect(createArg.data).toMatchObject({ key: 'get_contract_signed', state: 'PENDING' });
    const stepKeys = createArg.data.steps.create.map((s: { key: string }) => s.key);
    expect(stepKeys).toEqual(['set_fee_contract', 'add_email_contract', 'create_contract', 'send_contract', 'contract_signed']);
  });
});

describe('ChecklistRepository — resetItemByKey (void un-stick, ADR-0057 / #608)', () => {
  let repo: ChecklistRepository;
  let prisma: MockPrisma;

  beforeEach(() => {
    prisma = makePrisma();
    repo = new ChecklistRepository(prisma as unknown as PrismaService);
    prisma.$transaction.mockImplementation((ops: unknown[]) => Promise.resolve(ops));
  });

  it('un-sticks a flat goal-level key (un-migrated booking)', async () => {
    prisma.bookingChecklistStep.findFirst.mockResolvedValue(null);

    await repo.resetItemByKey('b1', 'create_balance_invoice');

    expect(prisma.bookingChecklistItem.updateMany).toHaveBeenCalledWith({
      where: { bookingId: 'b1', key: 'create_balance_invoice', state: 'COMPLETE' },
      data: { state: 'PENDING', completedAt: null },
    });
    // No step → no transaction.
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('un-sticks a step + its parent goal so evaluate() can re-roll-up (migrated booking)', async () => {
    // A migrated booking carries create_deposit_invoice as a COMPLETE step of get_deposit_paid.
    prisma.bookingChecklistStep.findFirst.mockResolvedValue({ id: 'step-1', goalId: 'goal-1' });

    await repo.resetItemByKey('b1', 'create_deposit_invoice');

    expect(prisma.bookingChecklistStep.findFirst).toHaveBeenCalledWith({
      where: { key: 'create_deposit_invoice', state: 'COMPLETE', goal: { bookingId: 'b1' } },
      select: { id: true, goalId: true },
    });
    // The step reset and the goal reset land together in one transaction.
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(prisma.bookingChecklistStep.update).toHaveBeenCalledWith({
      where: { id: 'step-1' },
      data: { state: 'PENDING', completedAt: null },
    });
    // Only a COMPLETE goal is un-stuck (a SKIPPED opt-out stays skipped).
    expect(prisma.bookingChecklistItem.updateMany).toHaveBeenCalledWith({
      where: { id: 'goal-1', state: 'COMPLETE' },
      data: { state: 'PENDING', completedAt: null },
    });
    // ADR-0076: and the parent's updatedAt moves UNCONDITIONALLY — the un-stick above matches
    // nothing when the goal was already non-terminal, which would leave the step reset
    // invisible to the client's per-goal response ordering.
    expect(prisma.bookingChecklistItem.updateMany).toHaveBeenCalledWith({
      where: { id: 'goal-1' },
      data: { updatedAt: expect.any(Date) },
    });
  });
});

// ADR-0076 — a goal's `updatedAt` is the version of the goal AND its steps. The client orders
// concurrent checklist responses by it (per goal, newest wins), so a step write whose parent row
// does not move is invisible to that ordering and silently reintroduces #595. Nothing about a
// forgotten parent touch fails to compile or type-check: THIS is the guard.
describe('ChecklistRepository — applyStateUpdates keeps a goal updatedAt versioning its steps (ADR-0076)', () => {
  let repo: ChecklistRepository;
  let prisma: MockPrisma;

  beforeEach(() => {
    prisma = makePrisma();
    repo = new ChecklistRepository(prisma as unknown as PrismaService);
    prisma.$transaction.mockImplementation((ops: unknown[]) => Promise.resolve(ops));
  });

  // A touch is an updateMany whose only payload is a fresh updatedAt.
  function touches() {
    return prisma.bookingChecklistItem.updateMany.mock.calls.filter(
      ([arg]) => arg?.data?.updatedAt instanceof Date,
    );
  }

  it('touches the parent goal when a step moves but the goal roll-up does not', async () => {
    // The reachable case: buildGoalUpdate returns null for an unchanged roll-up, so the goal
    // never reaches goalUpdates even though one of its steps just changed.
    prisma.bookingChecklistStep.findMany.mockResolvedValue([{ goalId: 'goal-1' }]);

    await repo.applyStateUpdates([], [{ id: 'step-1', state: 'COMPLETE' }]);

    expect(prisma.bookingChecklistStep.findMany).toHaveBeenCalledWith({
      where: { id: { in: ['step-1'] } },
      select: { goalId: true },
    });
    expect(touches()).toHaveLength(1);
    expect(touches()[0][0].where).toEqual({ id: { in: ['goal-1'] } });
  });

  it('does not double-write a parent that is already receiving its own state update', async () => {
    prisma.bookingChecklistStep.findMany.mockResolvedValue([{ goalId: 'goal-1' }]);

    await repo.applyStateUpdates(
      [{ id: 'goal-1', state: 'COMPLETE' }],
      [{ id: 'step-1', state: 'COMPLETE' }],
    );

    // goal-1's own update already bumps updatedAt; a second touch would be redundant.
    expect(touches()).toHaveLength(0);
  });

  it('touches each distinct parent once when several steps across several goals move', async () => {
    prisma.bookingChecklistStep.findMany.mockResolvedValue([
      { goalId: 'goal-1' },
      { goalId: 'goal-1' },
      { goalId: 'goal-2' },
    ]);

    await repo.applyStateUpdates(
      [],
      [
        { id: 'step-1', state: 'COMPLETE' },
        { id: 'step-2', state: 'FAILED' },
        { id: 'step-3', state: 'COMPLETE' },
      ],
    );

    expect(touches()).toHaveLength(1);
    expect(touches()[0][0].where).toEqual({ id: { in: ['goal-1', 'goal-2'] } });
  });

  it('makes no parent lookup and no touch when only goals change', async () => {
    await repo.applyStateUpdates([{ id: 'goal-1', state: 'COMPLETE' }], []);

    expect(prisma.bookingChecklistStep.findMany).not.toHaveBeenCalled();
    expect(touches()).toHaveLength(0);
  });

  it('writes nothing at all when there is nothing to update', async () => {
    await repo.applyStateUpdates([], []);

    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.bookingChecklistStep.findMany).not.toHaveBeenCalled();
  });
});

describe('ChecklistRepository — seedChecklistItems (goal⊃step seeding, ADR-0057)', () => {
  let repo: ChecklistRepository;
  let prisma: MockPrisma;
  const BOOKING_DATE = new Date('2025-06-01T19:00:00.000Z');
  const CREATED_AT = new Date('2025-01-01T00:00:00.000Z');

  beforeEach(() => {
    prisma = makePrisma();
    repo = new ChecklistRepository(prisma as unknown as PrismaService);
  });

  it('materialises the contract goal with its canonical create→send→signed steps', async () => {
    prisma.bookingChecklistItem.create.mockResolvedValue({ id: 'g' });

    await repo.seedChecklistItems(
      'u1',
      'b1',
      [{ key: 'get_contract_signed', label: 'Get the contract signed', completedBy: 'USER', requiredForStatus: 'CONFIRMED', autoCompleteRule: null, dependsOn: [], dueDateRule: { basis: 'bookingDate', offsetDays: -60 } }],
      BOOKING_DATE,
      CREATED_AT,
    );

    const createArg = prisma.bookingChecklistItem.create.mock.calls[0][0];
    expect(createArg.data).toMatchObject({ key: 'get_contract_signed', state: 'PENDING', bookingId: 'b1', userId: 'u1' });
    const stepKeys = createArg.data.steps.create.map((s: { key: string }) => s.key);
    expect(stepKeys).toEqual(['set_fee_contract', 'add_email_contract', 'create_contract', 'send_contract', 'contract_signed']);
    const signed = createArg.data.steps.create.find((s: { key: string }) => s.key === 'contract_signed');
    // order 5: two preconditions (#618) precede create → send → signed.
    expect(signed).toMatchObject({ completeMode: 'AWAITED', completedBy: 'CUSTOMER', state: 'PENDING', order: 5 });
    // Backend owns step structure: steps come from canonical defaults, not the payload.
    expect(prisma.bookingChecklistItem.createMany).not.toHaveBeenCalled();
  });

  it('batches stepless goals via createMany while a stepped goal keeps template order', async () => {
    prisma.bookingChecklistItem.create.mockResolvedValue({ id: 'g' });

    await repo.seedChecklistItems(
      'u1',
      'b1',
      [
        { key: 'send_quote', label: 'Send quote', completedBy: 'USER', requiredForStatus: 'PROVISIONAL', autoCompleteRule: { type: 'communicationSent', templateTypes: ['quote'] }, dependsOn: [] },
        { key: 'get_contract_signed', label: 'Get the contract signed', completedBy: 'USER', requiredForStatus: 'CONFIRMED', autoCompleteRule: null, dependsOn: [] },
      ],
      BOOKING_DATE,
      CREATED_AT,
    );

    const batched = prisma.bookingChecklistItem.createMany.mock.calls[0][0].data;
    expect(batched).toEqual([expect.objectContaining({ key: 'send_quote', order: 1 })]);
    const createdGoal = prisma.bookingChecklistItem.create.mock.calls[0][0].data;
    expect(createdGoal).toMatchObject({ key: 'get_contract_signed', order: 2 });
  });

  it('seeds only static steps for the band goal; per-member templates wait for a roster row', async () => {
    const previousFlag = process.env.FEATURE_BAND_MEMBERS;
    process.env.FEATURE_BAND_MEMBERS = 'true';
    try {
      prisma.bookingChecklistItem.create.mockResolvedValue({ id: 'g-band' });
      const goal = CHECKLIST_DEFAULTS.find((item) => item.key === BAND_CHECKLIST_GOAL_KEY)!;
      await repo.seedChecklistItems('u1', 'b1', [goal], BOOKING_DATE, CREATED_AT);

      const created = prisma.bookingChecklistItem.create.mock.calls[0][0].data;
      expect(created.steps.create.map((step: { key: string }) => step.key)).toEqual([
        'choose_a_lineup',
        'fill_every_chair',
      ]);
      expect(prisma.bookingChecklistItem.createMany).not.toHaveBeenCalled();
    } finally {
      if (previousFlag === undefined) delete process.env.FEATURE_BAND_MEMBERS;
      else process.env.FEATURE_BAND_MEMBERS = previousFlag;
    }
  });

  it('persists the defaults selected by the service without applying feature-flag policy', async () => {
    const previousFlag = process.env.FEATURE_BAND_MEMBERS;
    delete process.env.FEATURE_BAND_MEMBERS;
    try {
      const goal = CHECKLIST_DEFAULTS.find((item) => item.key === BAND_CHECKLIST_GOAL_KEY)!;
      await repo.seedChecklistItems('u1', 'b1', [goal], BOOKING_DATE, CREATED_AT);
      expect(prisma.bookingChecklistItem.create).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({ key: BAND_CHECKLIST_GOAL_KEY }),
      }));
      expect(prisma.bookingChecklistItem.createMany).not.toHaveBeenCalled();
    } finally {
      if (previousFlag !== undefined) process.env.FEATURE_BAND_MEMBERS = previousFlag;
    }
  });
});

describe('ChecklistRepository — band checklist persistence (#900)', () => {
  let repo: ChecklistRepository;
  let prisma: MockPrisma;

  beforeEach(() => {
    prisma = makePrisma();
    repo = new ChecklistRepository(prisma as unknown as PrismaService);
    prisma.$transaction.mockImplementation((operations: unknown[]) => Promise.resolve(operations));
  });

  it('loads every band goal and the active roster with tenant scoping (#901)', async () => {
    prisma.bookingChecklistItem.findMany.mockResolvedValue([
      { id: 'g-band', key: BAND_CHECKLIST_GOAL_KEY, userId: 'u1', state: 'PENDING', steps: [] },
      { id: 'g-brief', key: BAND_BRIEFED_GOAL_KEY, userId: 'u1', state: 'PENDING', steps: [] },
    ]);
    prisma.bookingBandMember.findMany.mockResolvedValue([]);
    prisma.bookingBandChair.findMany.mockResolvedValue([]);

    const data = await repo.findBandChecklistStepSyncData('u1', 'b1');

    expect(data?.goals.map((goal) => goal.id)).toEqual(['g-band', 'g-brief']);
    expect(prisma.bookingChecklistItem.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { bookingId: 'b1', userId: 'u1', key: { in: [BAND_CHECKLIST_GOAL_KEY, BAND_BRIEFED_GOAL_KEY] } },
    }));
    expect(prisma.bookingBandMember.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { bookingId: 'b1', userId: 'u1', removedAt: null },
    }));
  });

  it('loads nothing when the booking has no band goal', async () => {
    prisma.bookingChecklistItem.findMany.mockResolvedValue([]);
    prisma.bookingBandMember.findMany.mockResolvedValue([]);
    prisma.bookingBandChair.findMany.mockResolvedValue([]);

    await expect(repo.findBandChecklistStepSyncData('u1', 'b1')).resolves.toBeNull();
  });

  it('re-opens a COMPLETE goal in the same transaction when the plan asks (#901)', async () => {
    const template = CHECKLIST_DEFAULTS.find((item) => item.key === BAND_BRIEFED_GOAL_KEY)!.steps![0];
    await repo.applyBandMemberStepSyncPlan('u1', 'b1', 'g-brief', {
      deleteStepIds: [],
      updateSteps: [],
      createSteps: [{ template, memberId: 'm-sam', label: 'Brief Sam', order: 2 }],
      reopenGoal: true,
    });

    expect(prisma.bookingChecklistItem.updateMany).toHaveBeenCalledWith({
      where: { id: 'g-brief', bookingId: 'b1', userId: 'u1', state: 'COMPLETE' },
      data: { state: 'PENDING', completedAt: null },
    });
  });

  it('persists the service-computed step changes transactionally', async () => {
    const template = CHECKLIST_DEFAULTS.find((item) => item.key === BAND_CHECKLIST_GOAL_KEY)!.steps![3];
    await repo.applyBandMemberStepSyncPlan('u1', 'b1', 'g-band', {
      deleteStepIds: ['stale-step'],
      updateSteps: [{ id: 'step-1', label: 'Invite Dave', order: 3 }],
      createSteps: [{ template, memberId: 'm-dave', label: 'Dave confirms', order: 4 }],
      reopenGoal: false,
    });

    expect(prisma.bookingChecklistItem.updateMany).not.toHaveBeenCalledWith(expect.objectContaining({
      data: { state: 'PENDING', completedAt: null },
    }));

    expect(prisma.bookingChecklistStep.deleteMany).toHaveBeenCalledWith({
      where: { id: 'stale-step', goalId: 'g-band', bookingId: 'b1', userId: 'u1' },
    });
    expect(prisma.bookingChecklistStep.update).toHaveBeenCalledWith({
      where: { id: 'step-1', bookingId: 'b1', userId: 'u1' },
      data: { label: 'Invite Dave', order: 3 },
    });
    expect(prisma.bookingChecklistStep.createMany.mock.calls[0][0].data).toEqual([
      expect.objectContaining({
        goalId: 'g-band', key: 'band_member_confirmed', bandMemberId: 'm-dave',
        label: 'Dave confirms', order: 4, userId: 'u1', bookingId: 'b1',
      }),
    ]);
    expect(prisma.bookingChecklistItem.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'g-band', bookingId: 'b1', userId: 'u1' },
    }));
    expect(prisma.$transaction).toHaveBeenCalled();
  });

  it('loads reset facts by tenant and persists only the supplied reset plan', async () => {
    prisma.bookingChecklistItem.findFirst.mockResolvedValue({ id: 'g-band', userId: 'u1', state: 'COMPLETE', steps: [] });
    const goal = await repo.findBandGoalResetData('u1', 'b1');
    expect(goal).toMatchObject({ id: 'g-band', userId: 'u1', state: 'COMPLETE' });
    expect(prisma.bookingChecklistItem.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { bookingId: 'b1', userId: 'u1', key: BAND_CHECKLIST_GOAL_KEY },
    }));

    await repo.applyBandGoalResetPlan('u1', 'b1', 'g-band', { resetGoal: true, resetStepIds: ['s-lineup', 's-fill', 's-confirm'] });

    expect(prisma.bookingChecklistItem.updateMany).toHaveBeenCalledWith({
      where: { id: 'g-band', bookingId: 'b1', userId: 'u1', state: 'COMPLETE' },
      data: { state: 'PENDING', completedAt: null },
    });
    expect(prisma.bookingChecklistStep.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['s-lineup', 's-fill', 's-confirm'] }, goalId: 'g-band', bookingId: 'b1', userId: 'u1', state: 'COMPLETE' },
      data: { state: 'PENDING', completedAt: null },
    });
    expect(prisma.$transaction).toHaveBeenCalled();
  });
});

describe('ChecklistRepository — due-date floor (#1106)', () => {
  let repo: ChecklistRepository;
  let prisma: MockPrisma;
  const NOW = new Date('2025-02-25T12:00:00.000Z');
  const CREATED_AT = new Date('2025-01-01T12:00:00.000Z');
  const balanceRule = { basis: 'bookingDate', offsetDays: -14 };

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(NOW);
    prisma = makePrisma();
    repo = new ChecklistRepository(prisma as unknown as PrismaService);
    prisma.bookingChecklistItem.update.mockResolvedValue({});
  });

  afterEach(() => jest.useRealTimers());

  const recomputedDueDate = () => prisma.bookingChecklistItem.update.mock.calls[0][0].data.dueDate as Date;

  it('seeds a short-notice goal as due now rather than overdue', async () => {
    prisma.bookingChecklistItem.create.mockResolvedValue({ id: 'g' });

    await repo.seedChecklistItems(
      'u1',
      'b1',
      [{ key: 'get_contract_signed', label: 'Get the contract signed', completedBy: 'USER', requiredForStatus: 'CONFIRMED', autoCompleteRule: null, dependsOn: [], dueDateRule: { basis: 'bookingDate', offsetDays: -60 } }],
      new Date('2025-03-07T12:00:00.000Z'), // gig 10 days out
      NOW,
    );

    expect(prisma.bookingChecklistItem.create.mock.calls[0][0].data.dueDate).toEqual(NOW);
  });

  it('keeps an already-overdue item overdue when the booking date moves later', async () => {
    // Gig 1 Mar → balance due 15 Feb, 10 days overdue. Gig moves to 2 Mar → rule says 16 Feb.
    prisma.bookingChecklistItem.findMany.mockResolvedValue([
      { id: 'i1', dueDateRule: balanceRule, dueDate: new Date('2025-02-15T12:00:00.000Z') },
    ]);

    await repo.recomputeChecklistDueDates('b1', new Date('2025-03-02T12:00:00.000Z'), CREATED_AT);

    expect(recomputedDueDate()).toEqual(new Date('2025-02-16T12:00:00.000Z'));
  });

  it('makes an item pulled into the past by a date change due now', async () => {
    // Gig 1 Apr → balance due 18 Mar. Gig moves to 5 Mar → rule says 19 Feb, already past.
    prisma.bookingChecklistItem.findMany.mockResolvedValue([
      { id: 'i1', dueDateRule: balanceRule, dueDate: new Date('2025-03-18T12:00:00.000Z') },
    ]);

    await repo.recomputeChecklistDueDates('b1', new Date('2025-03-05T12:00:00.000Z'), CREATED_AT);

    expect(recomputedDueDate()).toEqual(NOW);
  });
});
