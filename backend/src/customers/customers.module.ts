import { Module } from '@nestjs/common';
import { VaultModule } from '../vault/vault.module';
import { ClientPapersController } from './client-papers.controller';
import { ClientPapersService } from './client-papers.service';
import { CustomersService } from './customers.service';
import { CustomersController } from './customers.controller';

@Module({
  imports: [VaultModule],
  providers: [CustomersService, ClientPapersService],
  controllers: [CustomersController, ClientPapersController],
})
export class CustomersModule {}
