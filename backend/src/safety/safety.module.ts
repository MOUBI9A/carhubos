import { Global, Module } from '@nestjs/common';
import { BackupService } from './backup.service';
import { ErrorsService } from './errors.service';
import { SafetyController, ScreenProblemsController } from './safety.controller';

/** What keeps CarHub alive: the copy of every night and the alarm. */
@Global()
@Module({
  controllers: [SafetyController, ScreenProblemsController],
  providers: [ErrorsService, BackupService],
  exports: [ErrorsService, BackupService],
})
export class SafetyModule {}
