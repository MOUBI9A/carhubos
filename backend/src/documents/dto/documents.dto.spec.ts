import { validate } from 'class-validator';
import { CreateCarDocumentDto, RenewCarDocumentDto } from './documents.dto';

const BASE = {
  carId: '11111111-1111-1111-1111-111111111111',
  type: 'INSURANCE',
  expiryDate: '2027-01-01',
};

function createDto(fileUrl?: string): CreateCarDocumentDto {
  const dto = Object.assign(new CreateCarDocumentDto(), BASE);
  if (fileUrl !== undefined) dto.fileUrl = fileUrl;
  return dto;
}

function renewDto(fileUrl?: string): RenewCarDocumentDto {
  const dto = Object.assign(new RenewCarDocumentDto(), { expiryDate: '2027-01-01' });
  if (fileUrl !== undefined) dto.fileUrl = fileUrl;
  return dto;
}

const fileUrlErrors = (errors: Awaited<ReturnType<typeof validate>>) =>
  errors.filter((e) => e.property === 'fileUrl');

describe('documents DTOs — fileUrl scheme guard (stored XSS / XPIA)', () => {
  it.each([
    'javascript:alert(1)',
    'JavaScript:alert(1)',
    'JaVaScRiPt:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:msgbox(1)',
    'file:///etc/passwd',
    'blob:https://example.com/uuid',
  ])('create rejects non-http(s) absolute fileUrl %s', async (bad) => {
    const errors = await validate(createDto(bad));
    expect(fileUrlErrors(errors).length).toBeGreaterThan(0);
  });

  it.each([
    'https://supabase.co/storage/v1/object/public/insurance/x.pdf',
    'http://example.com/x.pdf',
    '/storage/x.pdf',
    'doc.pdf',
    './relative/x.pdf',
  ])('create allows http(s) URL or relative path fileUrl %s', async (good) => {
    const errors = await validate(createDto(good));
    expect(fileUrlErrors(errors)).toHaveLength(0);
  });

  it('create accepts no fileUrl (optional)', async () => {
    const errors = await validate(createDto(undefined));
    expect(fileUrlErrors(errors)).toHaveLength(0);
  });

  it('renew rejects javascript: fileUrl', async () => {
    const errors = await validate(renewDto('javascript:alert(1)'));
    expect(fileUrlErrors(errors).length).toBeGreaterThan(0);
  });

  it('renew allows https fileUrl', async () => {
    const errors = await validate(
      renewDto('https://supabase.co/storage/v1/object/public/insurance/x.pdf'),
    );
    expect(fileUrlErrors(errors)).toHaveLength(0);
  });
});