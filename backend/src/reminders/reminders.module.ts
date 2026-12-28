import { Global, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { RemindersService } from './reminders.service';

@Global()
@Module({
  imports: [ConfigModule],
  providers: [RemindersService],
  exports: [RemindersService],
})
export class RemindersModule {}
