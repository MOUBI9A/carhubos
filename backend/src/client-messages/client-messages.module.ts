import { Module } from '@nestjs/common';
import { ClientMessagesController } from './client-messages.controller';
import { ClientMessagesService } from './client-messages.service';

@Module({ controllers: [ClientMessagesController], providers: [ClientMessagesService] })
export class ClientMessagesModule {}
