import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Delete,
  Param,
  Body,
  Query,
  ParseIntPipe,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { GetUser, JwtPayload } from '../common/decorators/get-user.decorator';
import { RrhhService } from './rrhh.service';
import {
  UpdateParametroNominaDto,
  CreateConceptoNominaDto,
  UpdateConceptoNominaDto,
  CreateEmpleadoDto,
  UpdateEmpleadoDto,
  CreateNovedadNominaDto,
  CreatePrestamoEmpleadoDto,
  UpdatePrestamoEmpleadoDto,
  CreateNominaPeriodoDto,
  AprobarNominaDto,
  PagarNominaDto,
  AnularNominaDto,
  CreatePrestacionDto,
  PagarPrestacionDto,
} from './dto/rrhh.dto';

@UseGuards(JwtAuthGuard)
@Controller('rrhh')
export class RrhhController {
  constructor(private readonly rrhh: RrhhService) {}

  // ── Dashboard ──────────────────────────────────────────────────────────────
  @Get('dashboard')
  getDashboard(@GetUser() user: JwtPayload) {
    return this.rrhh.getDashboard(user.empresaId!);
  }

  // ── Parámetros Legales ─────────────────────────────────────────────────────
  @Get('parametros')
  getParametros(
    @GetUser() user: JwtPayload,
    @Query('anio') anio?: string,
  ) {
    return this.rrhh.getParametros(user.empresaId!, anio ? Number(anio) : undefined);
  }

  @Put('parametros/:anio')
  updateParametro(
    @GetUser() user: JwtPayload,
    @Param('anio', ParseIntPipe) anio: number,
    @Body() dto: UpdateParametroNominaDto,
  ) {
    return this.rrhh.updateParametro(user.empresaId!, anio, dto, user.sub);
  }

  // ── Conceptos de Nómina ────────────────────────────────────────────────────
  @Get('conceptos')
  getConceptos(
    @GetUser() user: JwtPayload,
    @Query('tipo') tipo?: string,
  ) {
    return this.rrhh.getConceptos(user.empresaId!, tipo);
  }

  @Post('conceptos')
  createConcepto(
    @GetUser() user: JwtPayload,
    @Body() dto: CreateConceptoNominaDto,
  ) {
    return this.rrhh.createConcepto(user.empresaId!, dto);
  }

  @Patch('conceptos/:id')
  updateConcepto(
    @GetUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateConceptoNominaDto,
  ) {
    return this.rrhh.updateConcepto(user.empresaId!, id, dto);
  }

  // ── Empleados y Terceros ───────────────────────────────────────────────────
  @Get('terceros-disponibles')
  getTercerosDisponibles(
    @GetUser() user: JwtPayload,
    @Query('search') search?: string,
  ) {
    return this.rrhh.getTercerosDisponibles(user.empresaId!, search);
  }

  @Get('empleados')
  getEmpleados(
    @GetUser() user: JwtPayload,
    @Query('estado') estado?: string,
    @Query('search') search?: string,
    @Query('sucursalId') sucursalId?: string,
  ) {
    return this.rrhh.getEmpleados(user.empresaId!, {
      estado,
      search,
      sucursalId: sucursalId ? Number(sucursalId) : undefined,
    });
  }

  @Get('empleados/:id')
  getEmpleadoById(
    @GetUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.rrhh.getEmpleadoById(user.empresaId!, id);
  }

  @Post('empleados')
  createEmpleado(
    @GetUser() user: JwtPayload,
    @Body() dto: CreateEmpleadoDto,
  ) {
    return this.rrhh.createEmpleado(user.empresaId!, dto, user.sub);
  }

  @Patch('empleados/:id')
  updateEmpleado(
    @GetUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateEmpleadoDto,
  ) {
    return this.rrhh.updateEmpleado(user.empresaId!, id, dto, user.sub);
  }

  @Delete('empleados/:id')
  deleteEmpleado(
    @GetUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.rrhh.deleteEmpleado(user.empresaId!, id, user.sub);
  }

  // ── Novedades y Préstamos ──────────────────────────────────────────────────
  @Get('novedades')
  getNovedades(
    @GetUser() user: JwtPayload,
    @Query('estado') estado?: string,
    @Query('empleadoId') empleadoId?: string,
    @Query('periodoId') periodoId?: string,
  ) {
    return this.rrhh.getNovedades(user.empresaId!, {
      estado,
      empleadoId: empleadoId ? Number(empleadoId) : undefined,
      periodoId: periodoId ? Number(periodoId) : undefined,
    });
  }

  @Post('novedades')
  createNovedad(
    @GetUser() user: JwtPayload,
    @Body() dto: CreateNovedadNominaDto,
  ) {
    return this.rrhh.createNovedad(user.empresaId!, dto, user.sub);
  }

  @Delete('novedades/:id')
  deleteNovedad(
    @GetUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.rrhh.deleteNovedad(user.empresaId!, id);
  }

  @Get('prestamos')
  getPrestamos(
    @GetUser() user: JwtPayload,
    @Query('estado') estado?: string,
    @Query('empleadoId') empleadoId?: string,
  ) {
    return this.rrhh.getPrestamos(user.empresaId!, {
      estado,
      empleadoId: empleadoId ? Number(empleadoId) : undefined,
    });
  }

  @Post('prestamos')
  createPrestamo(
    @GetUser() user: JwtPayload,
    @Body() dto: CreatePrestamoEmpleadoDto,
  ) {
    return this.rrhh.createPrestamo(user.empresaId!, dto, user.sub);
  }

  @Patch('prestamos/:id')
  updatePrestamo(
    @GetUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdatePrestamoEmpleadoDto,
  ) {
    return this.rrhh.updatePrestamo(user.empresaId!, id, dto);
  }

  // ── Períodos de Nómina ─────────────────────────────────────────────────────
  @Get('nominas')
  getNominas(
    @GetUser() user: JwtPayload,
    @Query('anio') anio?: string,
    @Query('estado') estado?: string,
  ) {
    return this.rrhh.getNominas(user.empresaId!, {
      anio: anio ? Number(anio) : undefined,
      estado,
    });
  }

  @Get('nominas/:id')
  getNominaById(
    @GetUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.rrhh.getNominaById(user.empresaId!, id);
  }

  @Post('nominas')
  createNominaPeriodo(
    @GetUser() user: JwtPayload,
    @Body() dto: CreateNominaPeriodoDto,
  ) {
    return this.rrhh.createNominaPeriodo(user.empresaId!, dto, user.sub);
  }

  @Post('nominas/:id/recalcular')
  recalcularNominaPeriodo(
    @GetUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.rrhh.recalcularNominaPeriodo(user.empresaId!, id);
  }

  @Post('nominas/:id/aprobar')
  aprobarNominaPeriodo(
    @GetUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: AprobarNominaDto,
  ) {
    return this.rrhh.aprobarNominaPeriodo(user.empresaId!, id, dto, user.sub);
  }

  @Post('nominas/:id/pagar')
  pagarNominaPeriodo(
    @GetUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: PagarNominaDto,
  ) {
    return this.rrhh.pagarNominaPeriodo(user.empresaId!, id, dto, user.sub);
  }

  @Post('nominas/:id/anular')
  anularNominaPeriodo(
    @GetUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: AnularNominaDto,
  ) {
    return this.rrhh.anularNominaPeriodo(user.empresaId!, id, dto, user.sub);
  }

  // ── Prestaciones Sociales y Liquidación de Contrato ────────────────────────
  @Get('prestaciones')
  getPrestaciones(
    @GetUser() user: JwtPayload,
    @Query('tipo') tipo?: string,
  ) {
    return this.rrhh.getPrestaciones(user.empresaId!, tipo);
  }

  @Post('prestaciones/preview')
  calcularPrestacionPreview(
    @GetUser() user: JwtPayload,
    @Body() dto: CreatePrestacionDto,
  ) {
    return this.rrhh.calcularPrestacionPreview(user.empresaId!, dto);
  }

  @Post('prestaciones')
  createPrestacion(
    @GetUser() user: JwtPayload,
    @Body() dto: CreatePrestacionDto,
  ) {
    return this.rrhh.createPrestacion(user.empresaId!, dto, user.sub);
  }

  @Post('prestaciones/:id/pagar')
  pagarPrestacion(
    @GetUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: PagarPrestacionDto,
  ) {
    return this.rrhh.pagarPrestacion(user.empresaId!, id, dto, user.sub);
  }

  @Post('prestaciones/:id/anular')
  anularPrestacion(
    @GetUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.rrhh.anularPrestacion(user.empresaId!, id);
  }
}
