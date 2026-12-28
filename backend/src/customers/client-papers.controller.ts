import { Body, Controller, Delete, Get, Param, Post, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { IsIn } from 'class-validator';
import { AuthGuard } from '../auth/auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequireCapabilities } from '../common/decorators/require-capabilities.decorator';
import { CapabilitiesGuard } from '../common/guards/capabilities.guard';
import { VAULT_MAX_FILE_SIZE_BYTES } from '../vault/dto/vault-file.dto';
import { CLIENT_PAPERS, type ClientPaper, ClientPapersService } from './client-papers.service';

class AddClientPaperDto {
  @IsIn([...CLIENT_PAPERS])
  type: ClientPaper;
}

@Controller('customers/:customerId/papers')
@UseGuards(AuthGuard, CapabilitiesGuard)
@RequireCapabilities('customer.manage')
export class ClientPapersController {
  constructor(private readonly papers: ClientPapersService) {}

  @Post()
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: VAULT_MAX_FILE_SIZE_BYTES, files: 1 } }))
  add(@CurrentUser() user: { id: string; agencyId: string }, @Param('customerId') customerId: string, @Body() dto: AddClientPaperDto, @UploadedFile() file?: Express.Multer.File) {
    return this.papers.add(user.agencyId, customerId, dto.type, file, user.id);
  }

  @Get(':id/link')
  look(@CurrentUser() user: { id: string; agencyId: string }, @Param('customerId') customerId: string, @Param('id') id: string) {
    return this.papers.look(user.agencyId, customerId, id, user.id);
  }

  @Delete(':id')
  remove(@CurrentUser() user: { id: string; agencyId: string }, @Param('customerId') customerId: string, @Param('id') id: string) {
    return this.papers.remove(user.agencyId, customerId, id, user.id);
  }
}
