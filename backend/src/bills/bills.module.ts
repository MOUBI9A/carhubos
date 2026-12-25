import { Module } from '@nestjs/common';
import { BillsController, PublicBillsController } from './bills.controller';
import { BillsService } from './bills.service';

@Module({ providers: [BillsService], controllers: [BillsController, PublicBillsController] })
export class BillsModule {}
