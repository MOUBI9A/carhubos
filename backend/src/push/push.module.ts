import { Global, Module } from '@nestjs/common';
import { PushController } from './push.controller';
import { MorningService } from './morning.service';
import { PushService } from './push.service';

@Global()
@Module({ controllers: [PushController], providers: [PushService, MorningService], exports: [PushService, MorningService] })
export class PushModule {}
