import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { TicketsModule } from '../tickets/tickets.module';
import { CommentsService } from './comments.service';
import { CommentsController } from './comments.controller';
@Module({ imports: [PrismaModule, TicketsModule], controllers: [CommentsController], providers: [CommentsService] })
export class CommentsModule {}
