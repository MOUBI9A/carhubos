import { Module } from '@nestjs/common';
import { ContractsController, PublicContractsController } from './contracts.controller';
import { ContractsService } from './contracts.service';

@Module({
  providers: [ContractsService],
  controllers: [ContractsController, PublicContractsController],
  exports: [ContractsService],
})
export class ContractsModule {}
