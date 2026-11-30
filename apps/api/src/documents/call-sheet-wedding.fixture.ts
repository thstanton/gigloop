import type { CallSheetPdfData } from './call-sheet-document';

// Artboard 7's wedding scenario: solo ceremony, one Trio across Drinks and Wedding breakfast,
// and a 5-piece evening with two unconfirmed players.
export const callSheetWeddingFixture: CallSheetPdfData = {
  branding: {
    businessName: 'Hartley Music',
    musicianName: 'Alex Hartley',
    email: 'alex@example.com',
    phone: '+44 7700 900123',
    logoUrl: null,
    brandColour: '#1a1a1a',
  },
  bookingTitle: 'The Hartley Wedding',
  bookingDate: '2026-11-14T00:00:00.000Z',
  venueName: 'The Old Barn',
  venueAddress: {
    line1: '1 Barn Lane',
    line2: null,
    city: 'Hartley',
    county: 'Somerset',
    postcode: 'HT1 1AA',
    country: 'United Kingdom',
  },
  segments: [
    { id: 'ceremony', label: 'Ceremony', icon: 'music', order: 0 },
    { id: 'drinks', label: 'Drinks', icon: 'music', order: 1 },
    { id: 'breakfast', label: 'Wedding breakfast', icon: 'music', order: 2 },
    { id: 'evening', label: 'Evening', icon: 'music', order: 3 },
  ],
  sets: [
    { order: 0, label: 'Ceremony', startTime: '14:00', duration: 30, packageId: 'ceremony' },
    { order: 1, label: 'Drinks reception', startTime: '15:00', duration: 90, packageId: 'drinks' },
    { order: 2, label: 'Wedding breakfast', startTime: '17:00', duration: 90, packageId: 'breakfast' },
    { order: 3, label: 'Evening reception', startTime: '20:00', duration: 180, packageId: 'evening' },
  ],
  lineups: [
    { id: 'solo', label: 'Solo', packageLabels: ['Ceremony'], chairIds: ['part-piano'] },
    {
      id: 'trio',
      label: 'Trio',
      packageLabels: ['Drinks', 'Wedding breakfast'],
      chairIds: ['part-keys', 'part-bass', 'part-sax'],
    },
    {
      id: 'five-piece',
      label: '5-piece',
      packageLabels: ['Evening'],
      chairIds: ['part-vocals', 'part-keys-evening', 'part-bass-evening', 'part-guitar', 'part-drums'],
    },
  ],
  chairs: [
    { id: 'part-piano', role: 'Piano', memberName: 'Alex Hartley', callTimes: [{ segmentId: 'ceremony', segmentLabel: 'Ceremony', startTime: '14:00' }] },
    { id: 'part-keys', role: 'Keys', memberName: 'Morgan Lee', callTimes: [{ segmentId: 'drinks', segmentLabel: 'Drinks', startTime: '15:00' }, { segmentId: 'breakfast', segmentLabel: 'Wedding breakfast', startTime: '17:00' }] },
    { id: 'part-bass', role: 'Bass', memberName: 'Jamie Park', callTimes: [{ segmentId: 'drinks', segmentLabel: 'Drinks', startTime: '15:00' }, { segmentId: 'breakfast', segmentLabel: 'Wedding breakfast', startTime: '17:00' }] },
    { id: 'part-sax', role: 'Sax', memberName: 'Taylor Reed', callTimes: [{ segmentId: 'drinks', segmentLabel: 'Drinks', startTime: '15:00' }, { segmentId: 'breakfast', segmentLabel: 'Wedding breakfast', startTime: '17:00' }] },
    { id: 'part-vocals', role: 'Vocals', memberName: 'Morgan Lee', callTimes: [{ segmentId: 'evening', segmentLabel: 'Evening', startTime: '20:00' }] },
    { id: 'part-keys-evening', role: 'Keys', memberName: 'Jamie Park', callTimes: [{ segmentId: 'evening', segmentLabel: 'Evening', startTime: '20:00' }] },
    { id: 'part-bass-evening', role: 'Bass', memberName: 'Taylor Reed', callTimes: [{ segmentId: 'evening', segmentLabel: 'Evening', startTime: '20:00' }] },
    { id: 'part-guitar', role: 'Guitar', memberName: null, callTimes: [{ segmentId: 'evening', segmentLabel: 'Evening', startTime: '20:00' }] },
    { id: 'part-drums', role: 'Drums', memberName: null, callTimes: [{ segmentId: 'evening', segmentLabel: 'Evening', startTime: '20:00' }] },
  ],
  dayAnchors: [
    { label: 'Arrive', startTime: '12:00' },
    { label: 'Soundcheck', startTime: '13:00' },
    { label: 'Finish', startTime: '23:00' },
  ],
  generatedAt: '14 Nov 2026, 10:00',
};
