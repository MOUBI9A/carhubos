import { Module } from '@nestjs/common';
import { ContactService } from './contact.service';
import { AdminFeedbackController, ContactController, FeedbackController, PageOpenController } from './feedback.controller';
import { FeedbackService } from './feedback.service';

@Module({ providers: [FeedbackService, ContactService], controllers: [FeedbackController, ContactController, PageOpenController, AdminFeedbackController] })
export class FeedbackModule {}
