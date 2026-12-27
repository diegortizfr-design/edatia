import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AuditoriaErpModule } from '../auditoria-erp/auditoria-erp.module';
import { ContabilidadModule } from '../contabilidad/contabilidad.module';
import { RrhhController } from './rrhh.controller';
import { RrhhService } from './rrhh.service';

@Module({
  imports: [AuthModule, AuditoriaErpModule, ContabilidadModule],
  controllers: [RrhhController],
  providers: [RrhhService],
  exports: [RrhhService],
})
export class RrhhModule {}
