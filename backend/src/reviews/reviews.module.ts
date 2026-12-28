import { Module } from '@nestjs/common';
import { AdminReviewsController, PublicReviewsController, ReviewsController } from './reviews.controller';
import { ReviewsService } from './reviews.service';

@Module({ providers: [ReviewsService], controllers: [ReviewsController, PublicReviewsController, AdminReviewsController], exports: [ReviewsService] })
export class ReviewsModule {}
