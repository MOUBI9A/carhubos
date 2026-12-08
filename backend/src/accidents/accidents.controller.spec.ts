import 'reflect-metadata';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { CAPABILITIES_KEY } from '../common/decorators/require-capabilities.decorator';
import { AuthGuard } from '../auth/auth.guard';
import { CapabilitiesGuard } from '../common/guards/capabilities.guard';
import { AccidentsController } from './accidents.controller';

/**
 * Controller gate for the accident-dossier PDF export (PR #13 slice).
 * Mirrors the Guardian PDF controller spec: capability metadata is the gate
 * (read-level `fleet.view`, consistent with accidents findOne/findAll), and
 * bytes are only sent after the tenant-scoped service resolves — a 404 from
 * the service propagates with no headers sent.
 */
describe('AccidentsController.getReport — capability gate + download headers', () => {
  it('protects the dossier PDF with auth + fleet.view capability', () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, AccidentsController)).toEqual([
      AuthGuard,
      CapabilitiesGuard,
    ]);
    const handler = Object.getOwnPropertyDescriptor(
      AccidentsController.prototype,
      'getReport',
    )!.value;
    expect(Reflect.getMetadata(CAPABILITIES_KEY, handler)).toEqual([
      'fleet.view',
    ]);
  });

  it('streams a private downloadable PDF scoped to the JWT agency', async () => {
    const pdfBuffer = Buffer.from('%PDF-1.7');
    const service: any = {
      generateReportPdf: jest.fn().mockResolvedValue(pdfBuffer),
    };
    const response: any = { setHeader: jest.fn(), send: jest.fn() };

    await new AccidentsController(service).getReport(
      { agencyId: 'jwt-agency' },
      'abcdef1234567890',
      response,
    );

    expect(service.generateReportPdf).toHaveBeenCalledWith(
      'jwt-agency',
      'abcdef1234567890',
    );
    expect(response.setHeader).toHaveBeenCalledWith(
      'Content-Type',
      'application/pdf',
    );
    expect(response.setHeader).toHaveBeenCalledWith(
      'Content-Disposition',
      'attachment; filename="accident-abcdef12.pdf"',
    );
    expect(response.setHeader).toHaveBeenCalledWith(
      'Cache-Control',
      'private, no-store',
    );
    expect(response.send).toHaveBeenCalledWith(pdfBuffer);
  });

  it('does not send PDF bytes when the scoped service 404s', async () => {
    const service: any = {
      generateReportPdf: jest
        .fn()
        .mockRejectedValue(new Error('Accident not found')),
    };
    const response: any = { setHeader: jest.fn(), send: jest.fn() };

    await expect(
      new AccidentsController(service).getReport(
        { agencyId: 'jwt-agency' },
        'foreign-id',
        response,
      ),
    ).rejects.toThrow('Accident not found');
    expect(response.send).not.toHaveBeenCalled();
    expect(response.setHeader).not.toHaveBeenCalled();
  });
});
