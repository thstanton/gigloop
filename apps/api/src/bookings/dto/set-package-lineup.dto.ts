import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsOptional,
  IsUUID,
  Validate,
  ValidatorConstraint,
  type ValidationArguments,
  type ValidatorConstraintInterface,
} from 'class-validator';

export const PACKAGE_LINEUP_CHOICES = ['booking-lineup', 'template', 'new-lineup', 'decide-later'] as const;
export type PackageLineupChoiceKind = (typeof PACKAGE_LINEUP_CHOICES)[number];

@ValidatorConstraint({ name: 'packageLineupChoiceFields' })
export class PackageLineupChoiceFieldsConstraint implements ValidatorConstraintInterface {
  validate(kind: PackageLineupChoiceKind, args: ValidationArguments): boolean {
    const dto = args.object as SetPackageLineupDto;
    if (kind === 'booking-lineup') {
      return typeof dto.lineupId === 'string' && dto.lineupTemplateId === undefined;
    }
    if (kind === 'template') {
      return typeof dto.lineupTemplateId === 'string' && dto.lineupId === undefined;
    }
    return dto.lineupId === undefined && dto.lineupTemplateId === undefined;
  }

  defaultMessage(): string {
    return 'Provide only the id required by the selected package lineup choice.';
  }
}

export class SetPackageLineupDto {
  @ApiProperty({ enum: PACKAGE_LINEUP_CHOICES })
  @IsIn(PACKAGE_LINEUP_CHOICES)
  @Validate(PackageLineupChoiceFieldsConstraint)
  kind!: PackageLineupChoiceKind;

  @ApiPropertyOptional({ description: 'Booking-owned Lineup id when kind is booking-lineup.' })
  @IsOptional()
  @IsUUID()
  lineupId?: string;

  @ApiPropertyOptional({ description: 'Saved LineupTemplate id when kind is template.' })
  @IsOptional()
  @IsUUID()
  lineupTemplateId?: string;
}
