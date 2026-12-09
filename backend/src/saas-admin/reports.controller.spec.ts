import { ReportsController } from './reports.controller';

/**
 * P1-05 tenant-isolation negative coverage for ReportsController.
 *
 * `GET /reports/contract/:bookingId` resolves the booking under the caller's
 * agency (`booking.findFirst({ id: bookingId, agencyId: user.agencyId })`) and
 * returns 404 when it does not belong to the caller. A staff member of agency A
 * must not be able to download a contract PDF for a booking owned by agency B.
 * `GET /reports/fleet-audit` is an unimplemented stub (NotImplementedException).
 */
describe('ReportsController — tenant scoping (P1-05)', () => {
  function make(booking: any) {
    const prisma = { booking: { findFirst: jest.fn().mockResolvedValue(booking) } };
    const pdfEngine = { generateContract: jest.fn().mockResolvedValue(Buffer.from('pdf')) };
    const controller = new ReportsController(pdfEngine as any, prisma as any);
    return { controller, prisma, pdfEngine };
  }

  function resMock() {
    const res: any = {
      statusCode: 200,
      status: jest.fn(function (this: any, c: number) { this.statusCode = c; return this; }),
      send: jest.fn(),
      set: jest.fn(),
      end: jest.fn(),
    };
    return res;
  }

  it('cross-tenant: a bookingId owned by another agency 404s and no PDF is generated', async () => {
    // agency-a's scope does not contain booking-of-agency-b -> findFirst null
    const { controller, prisma, pdfEngine } = make(null);
    const res = resMock();

    await controller.downloadContract({ agencyId: 'agency-a' }, 'booking-of-agency-b', res);

    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.send).toHaveBeenCalledWith('Booking not found');
    // The lookup is bounded to agency-a (not just the bare id), so the
    // agency-b booking can never be resolved.
    expect(prisma.booking.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'booking-of-agency-b', agencyId: 'agency-a' },
      }),
    );
    // No PDF generated on the rejected path.
    expect(pdfEngine.generateContract).not.toHaveBeenCalled();
  });

  it('own-agency booking: generates and downloads the PDF scoped to the caller', async () => {
    const { controller, prisma, pdfEngine } = make({
      id: 'booking-1',
      agencyId: 'agency-a',
      status: 'CONFIRMED',
    });
    const res = resMock();

    await controller.downloadContract({ agencyId: 'agency-a' }, 'booking-1', res);

    expect(pdfEngine.generateContract).toHaveBeenCalledTimes(1);
    expect(res.set).toHaveBeenCalledWith(
      expect.objectContaining({ 'Content-Type': 'application/pdf' }),
    );
    expect(res.end).toHaveBeenCalledWith(Buffer.from('pdf'));
    expect(prisma.booking.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'booking-1', agencyId: 'agency-a' },
      }),
    );
  });
});