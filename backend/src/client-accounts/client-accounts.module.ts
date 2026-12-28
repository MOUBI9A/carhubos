import { Global, Module } from '@nestjs/common';
import { ClientSpaceController, SpaceLinkController } from './client-accounts.controller';
import { ClientAccountsService } from './client-accounts.service';

/** Needs only the database, and many parts write the link: login, requests, reminders, messages. */
@Global()
@Module({ controllers: [SpaceLinkController, ClientSpaceController], providers: [ClientAccountsService], exports: [ClientAccountsService] })
export class ClientAccountsModule {}
