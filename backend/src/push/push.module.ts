import { Global, Module } from '@nestjs/common';
import { RefusalLogsModule } from '../refusal-logs/refusal-logs.module';
import { PushController } from './push.controller';
import { MorningService } from './morning.service';
import { PushService } from './push.service';

@Global()
@Module({ imports: [RefusalLogsModule], controllers: [PushController], providers: [PushService, MorningService], exports: [PushService, MorningService] })
export class PushModule {}
