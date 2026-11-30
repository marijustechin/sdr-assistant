import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  Max,
  Min,
} from 'class-validator';

/**
 * Start or schedule one first-contact execution.
 *
 * `scheduledAt` is an ISO 8601 UTC instant when the mode is `SCHEDULED`; the web
 * form converts the Europe/Vilnius wall-clock input before sending it. The
 * service validates the interval, the future instant and the mandatory coverage
 * acknowledgement again.
 */
export class StartFirstContactDto {
  @IsIn(['NOW', 'SCHEDULED'])
  mode!: 'NOW' | 'SCHEDULED';

  @IsOptional()
  @IsDateString()
  scheduledAt?: string;

  @IsInt()
  @Min(1)
  @Max(120)
  intervalMinutes!: number;

  @IsBoolean()
  acknowledgeCoverage!: boolean;
}
