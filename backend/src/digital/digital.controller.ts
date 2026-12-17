import { Controller, Get, Post, Body, Patch, Param, Query, ParseIntPipe, UseGuards, Request, Res } from '@nestjs/common';
import { Response } from 'express';
import { DigitalService } from './digital.service';
import { AnaliticaService } from './analitica.service';
import { CarritoAbandonadoService } from './carrito-abandonado.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

@Controller('digital')
@UseGuards(JwtAuthGuard)
export class DigitalController {
  constructor(
    private readonly digitalService: DigitalService,
    private readonly analiticaService: AnaliticaService,
    private readonly carritoAbandonadoService: CarritoAbandonadoService,
  ) {}

  @Get('analitica')
  getAnalitica(@Request() req: any, @Query('dias') dias?: string) {
    const raw = (dias || '').trim().toLowerCase();
    const diasParam =
      raw === 'todo' || raw === 'all' || raw === '0'
        ? 'todo'
        : raw === 'ayer'
          ? 'ayer'
          : raw === 'hoy'
            ? 1
            : raw
              ? Number(raw)
              : undefined;
    return this.analiticaService.getEstadisticas(req.user.empresaId, diasParam);
  }

  @Get('config')
  getConfig(@Request() req: any) {
    return this.digitalService.getConfig(req.user.empresaId);
  }

  @Patch('config')
  updateConfig(@Request() req: any, @Body() body: any) {
    return this.digitalService.updateConfig(req.user.empresaId, body);
  }

  @Get('reglas-precios')
  getReglasPrecios(@Request() req: any) {
    return this.digitalService.getReglasPrecios(req.user.empresaId);
  }

  @Patch('reglas-precios')
  updateReglasPrecios(@Request() req: any, @Body() body: any) {
    return this.digitalService.updateReglasPrecios(req.user.empresaId, body);
  }

  @Get('precios-preview')
  getPreciosPreview(@Request() req: any) {
    return this.digitalService.getPreciosPreview(req.user.empresaId);
  }

  @Get('productos')
  getProductos(@Request() req: any, @Query('publicado') publicado?: string) {
    return this.digitalService.getProductosWeb(
      req.user.empresaId,
      publicado !== undefined ? { publicado: publicado === 'true' } : undefined,
    );
  }

  @Get('productos/:id/videos/:index/descargar')
  descargarVideoProducto(
    @Request() req: any,
    @Param('id', ParseIntPipe) id: number,
    @Param('index', ParseIntPipe) index: number,
    @Res() res: Response,
  ) {
    return this.digitalService.descargarVideoProducto(req.user.empresaId, id, index, res);
  }

  @Patch('productos/:id/toggle')
  toggleProducto(
    @Request() req: any,
    @Param('id') id: string,
    @Body('publicado') publicado: boolean,
  ) {
    return this.digitalService.toggleProductoWeb(req.user.empresaId, +id, publicado);
  }

  @Get('pedidos')
  getPedidosWeb(
    @Request() req: any,
    @Query('estado') estado?: string,
    @Query('q') q?: string,
  ) {
    return this.digitalService.getDashboardPedidos(req.user.empresaId, { estado, q });
  }

  @Post('pedidos/probar-webhook')
  probarWebhookPedidos(@Request() req: any) {
    return this.digitalService.probarWebhookPedidos(req.user.empresaId);
  }

  @Post('pedidos/whatsapp')
  crearPedidoWhatsApp(@Request() req: any, @Body() body: any) {
    return this.digitalService.crearPedidoManualWhatsApp(req.user.empresaId, body);
  }

  @Patch('pedidos/:id/estado')
  cambiarEstadoPedidoWeb(
    @Request() req: any,
    @Param('id', ParseIntPipe) id: number,
    @Body('estado') estado: string,
  ) {
    return this.digitalService.cambiarEstadoPedidoWeb(req.user.empresaId, id, estado);
  }

  @Get('carritos-abandonados')
  getCarritosAbandonados(
    @Request() req: any,
    @Query('estado') estado?: string,
    @Query('q') q?: string,
  ) {
    return this.carritoAbandonadoService.listarCarritos(req.user.empresaId, { estado, q });
  }

  @Patch('carritos-abandonados/:id/estado')
  cambiarEstadoCarritoAbandonado(
    @Request() req: any,
    @Param('id', ParseIntPipe) id: number,
    @Body('estado') estado: string,
  ) {
    return this.carritoAbandonadoService.cambiarEstado(req.user.empresaId, id, estado);
  }

  @Post('carritos-abandonados/:id/convertir-pedido')
  convertirCarritoEnPedido(
    @Request() req: any,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: any,
  ) {
    return this.digitalService.convertirCarritoEnPedido(req.user.empresaId, id, body);
  }
}
