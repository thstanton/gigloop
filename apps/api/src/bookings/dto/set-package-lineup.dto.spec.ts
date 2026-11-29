import { validate } from 'class-validator';
import { SetPackageLineupDto } from './set-package-lineup.dto';

describe('SetPackageLineupDto', () => {
  it('accepts a booking-owned lineup choice with only lineupId', async () => {
    const dto = Object.assign(new SetPackageLineupDto(), {
      kind: 'booking-lineup',
      lineupId: 'cf76b8c6-2dc4-4d99-9dab-6153d893390c',
    });

    expect(await validate(dto)).toHaveLength(0);
  });

  it('rejects a booking-owned lineup choice without its lineup id', async () => {
    const dto = Object.assign(new SetPackageLineupDto(), { kind: 'booking-lineup' });

    expect(await validate(dto)).not.toHaveLength(0);
  });

  it('rejects a choice that supplies ids for two different sources', async () => {
    const dto = Object.assign(new SetPackageLineupDto(), {
      kind: 'booking-lineup',
      lineupId: 'cf76b8c6-2dc4-4d99-9dab-6153d893390c',
      lineupTemplateId: 'a2fca655-81e4-4a85-9abb-840ad4a4b2b2',
    });

    expect(await validate(dto)).not.toHaveLength(0);
  });

  it('accepts a saved template choice with only lineupTemplateId', async () => {
    const dto = Object.assign(new SetPackageLineupDto(), {
      kind: 'template',
      lineupTemplateId: 'a2fca655-81e4-4a85-9abb-840ad4a4b2b2',
    });

    expect(await validate(dto)).toHaveLength(0);
  });

  it('accepts a new blank lineup choice without ids', async () => {
    const dto = Object.assign(new SetPackageLineupDto(), { kind: 'new-lineup' });

    expect(await validate(dto)).toHaveLength(0);
  });

  it('accepts a decide-later choice without ids', async () => {
    const dto = Object.assign(new SetPackageLineupDto(), { kind: 'decide-later' });

    expect(await validate(dto)).toHaveLength(0);
  });
});
