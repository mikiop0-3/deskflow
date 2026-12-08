import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { TicketsService } from './tickets.service';
import { TicketsController, CategoriesController } from './tickets.controller';
@Module({ imports: [PrismaModule], providers: [TicketsService], controllers: [TicketsController, CategoriesController], exports: [TicketsService] })
export class TicketsModule {}
