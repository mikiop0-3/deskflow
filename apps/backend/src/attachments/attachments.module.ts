import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { TicketsModule } from '../tickets/tickets.module';
import { AttachmentsController } from './attachments.controller';
import { AttachmentsService } from './attachments.service';
import { ObjectStorage } from './object-storage.service';

@Module({
  imports: [PrismaModule, TicketsModule],
  controllers: [AttachmentsController],
  providers: [AttachmentsService, ObjectStorage],
})
export class AttachmentsModule {}
