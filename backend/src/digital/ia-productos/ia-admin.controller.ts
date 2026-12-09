import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ManagerJwtAuthGuard } from '../../manager-auth/manager-jwt-auth.guard';
import { ManagerRolesGuard } from '../../manager-auth/roles.guard';
import { ManagerRoles } from '../../manager-auth/roles.decorator';
import { IaCuotaService } from './ia-cuota.service';
import { ActualizarCuotaIaDto } from './dto/ia-cuota.dto';

@Controller('manager/ia')
@UseGuards(ManagerJwtAuthGuard, ManagerRolesGuard)
@ManagerRoles('ADMIN')
export class IaAdminController {
  constructor(private readonly iaCuota: IaCuotaService) {}

  /**
   * Lista el consumo mensual y cupos disponibles de IA para todas las empresas.
   */
  @Get('consumo')
  async listarConsumo(@Query('mes') mes?: string) {
    return this.iaCuota.listarConsumoEmpresas(mes);
  }

  /**
   * Ajusta cupos mensuales, pausa/reactiva la IA o abona paquetes extra de créditos a una empresa.
   */
  @Patch('cuotas/:empresaId')
  async actualizarCuota(
    @Param('empresaId', ParseIntPipe) empresaId: number,
    @Body() dto: ActualizarCuotaIaDto,
  ) {
    return this.iaCuota.actualizarCuotaEmpresa(empresaId, dto);
  }
}
