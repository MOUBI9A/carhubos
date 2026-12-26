import { Module } from '@nestjs/common';
import { AdminFeedbackController, FeedbackController, PageOpenController } from './feedback.controller';
import { FeedbackService } from './feedback.service';

@Module({ providers: [FeedbackService], controllers: [FeedbackController, PageOpenController, AdminFeedbackController] })
export class FeedbackModule {}
