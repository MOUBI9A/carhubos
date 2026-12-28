import { Global, Module } from '@nestjs/common';
import { PublicPhotosService } from './public-photos.service';

@Global()
@Module({ providers: [PublicPhotosService], exports: [PublicPhotosService] })
export class MediaModule {}
