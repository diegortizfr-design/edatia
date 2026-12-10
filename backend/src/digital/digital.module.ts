import { Module } from '@nestjs/common';
import { DigitalService } from './digital.service';
import { DigitalController } from './digital.controller';
import { DigitalPublicController } from './digital-public.controller';
import { PrismaModule } from '../prisma/prisma.module';
import { ManagerAuthModule } from '../manager-auth/manager-auth.module';
import { MercadoPagoService } from './mercadopago.service';
import { OrderWebhookService } from './order-webhook.service';
import { MetaCapiService } from './meta-capi.service';
import { AnaliticaService } from './analitica.service';
import { CarritoAbandonadoService } from './carrito-abandonado.service';
import { IaProductosController } from './ia-productos/ia-productos.controller';
import { IaAdminController } from './ia-productos/ia-admin.controller';
import { IaProductosService } from './ia-productos/ia-productos.service';
import { GeminiService } from './ia-productos/gemini.service';
import { IaCuotaService } from './ia-productos/ia-cuota.service';
import { ImagenEstandarService } from './ia-productos/imagen-estandar.service';
import { AliadosService } from './aliados.service';
import { AliadosPublicController } from './aliados-public.controller';
import { AliadosAdminController } from './aliados-admin.controller';

@Module({
  imports: [PrismaModule, ManagerAuthModule],
  controllers: [
    DigitalController,
    DigitalPublicController,
    IaProductosController,
    IaAdminController,
    AliadosPublicController,
    AliadosAdminController,
  ],
  providers: [
    DigitalService,
    MercadoPagoService,
    OrderWebhookService,
    MetaCapiService,
    AnaliticaService,
    CarritoAbandonadoService,
    IaProductosService,
    GeminiService,
    IaCuotaService,
    ImagenEstandarService,
    AliadosService,
  ],
  exports: [DigitalService, IaProductosService, IaCuotaService, AliadosService, CarritoAbandonadoService],
})
export class DigitalModule {}
