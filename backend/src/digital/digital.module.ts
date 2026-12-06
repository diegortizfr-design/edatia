import { Module } from '@nestjs/common';
import { DigitalService } from './digital.service';
import { DigitalController } from './digital.controller';
import { DigitalPublicController } from './digital-public.controller';
import { PrismaModule } from '../prisma/prisma.module';
import { MercadoPagoService } from './mercadopago.service';
import { OrderWebhookService } from './order-webhook.service';
import { AnaliticaService } from './analitica.service';
import { IaProductosController } from './ia-productos/ia-productos.controller';
import { IaProductosService } from './ia-productos/ia-productos.service';
import { GeminiService } from './ia-productos/gemini.service';
import { ImagenEstandarService } from './ia-productos/imagen-estandar.service';
import { AliadosService } from './aliados.service';
import { AliadosPublicController } from './aliados-public.controller';
import { AliadosAdminController } from './aliados-admin.controller';

@Module({
  imports: [PrismaModule],
  controllers: [
    DigitalController,
    DigitalPublicController,
    IaProductosController,
    AliadosPublicController,
    AliadosAdminController,
  ],
  providers: [
    DigitalService,
    MercadoPagoService,
    OrderWebhookService,
    AnaliticaService,
    IaProductosService,
    GeminiService,
    ImagenEstandarService,
    AliadosService,
  ],
  exports: [DigitalService, IaProductosService, AliadosService],
})
export class DigitalModule {}
