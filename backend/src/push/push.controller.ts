import { Body, Controller, Delete, Get, HttpCode, Post, UseGuards } from '@nestjs/common';
import { IsIn, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { AuthGuard } from '../auth/auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { PushService } from './push.service';

const KEY = /^[\w-]{16,200}$/;

class DeviceDto {
  @IsString() @MaxLength(1000) endpoint!: string;
  @Matches(KEY) p256dh!: string;
  @Matches(KEY) auth!: string;
  @IsOptional() @IsIn(['fr', 'ar', 'en']) locale?: string;
}
class EndpointDto {
  @IsString() @MaxLength(1000) endpoint!: string;
}

/** Alerts on the phone or the computer of the person who is logged in. */
@Controller('push')
@UseGuards(AuthGuard)
export class PushController {
  constructor(private readonly push: PushService) {}

  @Get('key')
  async key() {
    return { key: await this.push.publicKey() };
  }

  @Post('devices')
  add(@CurrentUser() user: { id: string }, @Body() dto: DeviceDto) {
    return this.push.add(user.id, dto);
  }

  @Delete('devices')
  remove(@CurrentUser() user: { id: string }, @Body() dto: EndpointDto) {
    return this.push.remove(user.id, dto.endpoint);
  }

  @Post('test')
  @HttpCode(200)
  async test(@CurrentUser() user: { id: string }) {
    return { sent: await this.push.send([user.id], { type: 'TEST', title: 'CarHub', body: '' }) };
  }
}
