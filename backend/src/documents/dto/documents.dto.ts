import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  registerDecorator,
  ValidationArguments,
  ValidationOptions,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';

/**
 * Rejects script-executable / non-http(s) URLs in a `fileUrl` field.
 *
 * Why: `fileUrl` is stored on a CarDocument and rendered/opened by the
 * frontend via `window.open(fileUrl)` / `<a href={fileUrl}>`. Without a scheme
 * check a tenant user with `fleet.manage` could persist `javascript:...`
 * (or `data:`/`vbscript:`/`file:`) and get it to execute in another
 * same-tenant user's browser when they click View/Download — a stored
 * XSS/XPIA (drive-by) vector. Allow absolute http(s) URLs and safe relative
 * paths; reject any other absolute scheme.
 */
@ValidatorConstraint({ name: 'isSafeFileUrl', async: false })
export class IsSafeFileUrlConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    if (value === null || value === undefined || value === '') return true;
    if (typeof value !== 'string') return false;
    try {
      const u = new URL(value);
      return u.protocol === 'http:' || u.protocol === 'https:';
    } catch {
      // Relative path (e.g. "/storage/…", "doc.pdf") — not scheme-executable.
      return true;
    }
  }

  defaultMessage(args: ValidationArguments): string {
    return `${args.property} must be an http(s) URL or a relative path (not javascript:/data:/file:/etc.)`;
  }
}

export function IsSafeFileUrl(validationOptions?: ValidationOptions) {
  return (object: object, propertyName: string): void =>
    registerDecorator({
      target: object.constructor,
      propertyName,
      options: validationOptions,
      validator: IsSafeFileUrlConstraint,
    });
}

export class CreateCarDocumentDto {
  @IsUUID(undefined, { message: 'A valid vehicle must be provided' })
  @IsNotEmpty()
  carId: string;

  @IsString()
  @IsNotEmpty()
  @IsIn(['INSURANCE', 'CARTE_GRISE', 'TECHNICAL_INSPECTION', 'VIGNETTE'], {
    message:
      'type must be one of INSURANCE, CARTE_GRISE, TECHNICAL_INSPECTION, VIGNETTE',
  })
  type: string;

  @IsDateString({}, { message: 'expiryDate must be a valid ISO date' })
  @IsNotEmpty()
  expiryDate: string;

  @IsOptional()
  @IsDateString({}, { message: 'issueDate must be a valid ISO date' })
  issueDate?: string;

  @IsOptional()
  @IsSafeFileUrl()
  @IsString()
  fileUrl?: string;

  @IsOptional()
  @IsBoolean()
  isMandatory?: boolean;

  // Real, Supabase-backed attachment (Vault entity-linking) — an id from a
  // prior POST /vault/files upload. Ownership of the referenced VaultFile is
  // re-verified against the caller's own agencyId in the service (never
  // trust that a caller-supplied id belongs to them just because it parses).
  @IsOptional()
  @IsString()
  vaultFileId?: string;
}

export class RenewCarDocumentDto {
  @IsDateString({}, { message: 'expiryDate must be a valid ISO date' })
  @IsNotEmpty()
  expiryDate: string;

  @IsOptional()
  @IsDateString({}, { message: 'issueDate must be a valid ISO date' })
  issueDate?: string;

  @IsOptional()
  @IsSafeFileUrl()
  @IsString()
  fileUrl?: string;

  @IsOptional()
  @IsString()
  vaultFileId?: string;
}