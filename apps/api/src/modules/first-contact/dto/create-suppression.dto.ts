import {
  IsIn,
  IsOptional,
  IsString,
  Length,
  MaxLength,
} from 'class-validator';

/**
 * One manual global suppression. The service normalizes the value and rejects a
 * public mailbox-provider domain; the semantic layer can add opt-out entries but
 * cannot remove them.
 */
export class CreateSuppressionDto {
  @IsIn(['EMAIL', 'DOMAIN'])
  scope!: 'EMAIL' | 'DOMAIN';

  @IsString()
  @Length(3, 320)
  value!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}
