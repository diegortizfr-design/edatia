import { Injectable, Logger } from '@nestjs/common';

export type OrderWebhookEvent =
  | 'PEDIDO_WEB_CREADO'
  | 'PAGO_MERCADOPAGO_APROBADO'
  | 'PAGO_MERCADOPAGO_REVISAR'
  | 'CARRITO_ABANDONADO'
  | 'PRUEBA_WEBHOOK';

export interface OrderWebhookItem {
  productoId: number | null;
  descripcion: string;
  cantidad: number;
  precioUnitario: number;
  total: number;
}

export interface OrderWebhookPayload {
  evento: OrderWebhookEvent;
  timestamp: string;
  tienda: {
    empresaId: number;
    slug: string;
    nombre: string;
    whatsappVentas: string | null;
    url: string | null;
  };
  pedido: {
    id: number;
    numero: string;
    estado: string;
    condicionesPago: string | null;
    metodoPago: string;
    subtotal: number;
    impuesto: number;
    envio: number;
    totalProductos: number;
    totalConEnvio: number;
    notas: string | null;
    erpUrl: string;
  };
  cliente: {
    nombre: string;
    telefono: string | null;
    whatsappClienteUrl: string | null;
    email: string | null;
    ciudad: string | null;
    direccion: string | null;
  };
  items: OrderWebhookItem[];
  pago?: {
    proveedor: string;
    pagoId?: number | string;
    estado?: string;
    montoPagado?: number;
    metodo?: string | null;
  };
  aliado?: {
    nombre: string;
    codigoReferido: string;
  } | null;
  mensajeWhatsApp: string;
}

export type OrderWebhookInput = Omit<OrderWebhookPayload, 'timestamp' | 'mensajeWhatsApp'>;

const TITULO_EVENTO: Record<OrderWebhookEvent, string> = {
  PEDIDO_WEB_CREADO: '🛍️ *NUEVO PEDIDO WEB*',
  PAGO_MERCADOPAGO_APROBADO: '💳 *PAGO APROBADO (MERCADO PAGO)*',
  PAGO_MERCADOPAGO_REVISAR: '⚠️ *REVISAR PAGO MERCADO PAGO*',
  CARRITO_ABANDONADO: '🛒 *CARRITO ABANDONADO (POSIBLE VENTA)*',
  PRUEBA_WEBHOOK: '🧪 *PRUEBA DE ALERTA WHATSAPP (EDATIA)*',
};

/**
 * Emisor de webhooks hacia n8n para alertar pedidos web y pagos aprobados por WhatsApp.
 * Las URLs y secretos se leen únicamente desde variables de entorno para evitar SSRF:
 *   N8N_PEDIDOS_WEBHOOK_URL_<SLUG>  (opcional por tienda)
 *   N8N_PEDIDOS_WEBHOOK_URL         (global)
 *   N8N_PEDIDOS_WEBHOOK_SECRET_<SLUG> / N8N_PEDIDOS_WEBHOOK_SECRET (opcional)
 */
@Injectable()
export class OrderWebhookService {
  private readonly logger = new Logger(OrderWebhookService.name);

  private envKey(slug: string): string {
    return slug.toUpperCase().replace(/[^A-Z0-9]/g, '_');
  }

  private formatCOP(v: number): string {
    return new Intl.NumberFormat('es-CO', {
      style: 'currency',
      currency: 'COP',
      maximumFractionDigits: 0,
    }).format(Math.round(Number(v) || 0));
  }

  getWebhookUrl(slug?: string | null): string | null {
    const specific = slug
      ? process.env[`N8N_PEDIDOS_WEBHOOK_URL_${this.envKey(slug)}`]
      : undefined;
    const raw = (specific || process.env.N8N_PEDIDOS_WEBHOOK_URL || '').trim();
    if (!raw || (!raw.startsWith('https://') && !raw.startsWith('http://'))) {
      return null;
    }
    return raw;
  }

  private getWebhookSecret(slug?: string | null): string | null {
    const specific = slug
      ? process.env[`N8N_PEDIDOS_WEBHOOK_SECRET_${this.envKey(slug)}`]
      : undefined;
    const raw = (specific || process.env.N8N_PEDIDOS_WEBHOOK_SECRET || '').trim();
    return raw || null;
  }

  isEnabled(slug?: string | null): boolean {
    return !!this.getWebhookUrl(slug);
  }

  buildWhatsAppClientUrl(telefono?: string | null): string | null {
    const digits = String(telefono ?? '').replace(/\D/g, '');
    if (digits.length < 7) return null;
    const normalized = digits.length === 10 ? `57${digits}` : digits;
    return `https://wa.me/${normalized}`;
  }

  buildMensajeWhatsApp(data: OrderWebhookInput): string {
    if (data.evento === 'CARRITO_ABANDONADO') {
      const lines: string[] = [
        TITULO_EVENTO.CARRITO_ABANDONADO,
        `*Tienda:* ${data.tienda.nombre}`,
        `*Estado:* ${data.pedido.estado}`,
        '',
        `*Cliente:* ${data.cliente.nombre}`,
      ];
      if (data.cliente.telefono) {
        lines.push(`*Teléfono:* ${data.cliente.telefono}`);
      }
      const ubicacion = [data.cliente.ciudad, data.cliente.direccion].filter(Boolean).join(' · ');
      if (ubicacion) {
        lines.push(`*Ubicación:* ${ubicacion}`);
      }
      if (data.items.length > 0) {
        lines.push('');
        lines.push('*Dejó en su bolsa:*');
        for (const it of data.items.slice(0, 10)) {
          lines.push(`• ${it.cantidad}× ${it.descripcion} (${this.formatCOP(it.total)})`);
        }
        if (data.items.length > 10) {
          lines.push(`• ... y ${data.items.length - 10} producto(s) más`);
        }
      }
      lines.push('');
      lines.push(`*Total estimado:* ${this.formatCOP(data.pedido.totalConEnvio)}`);
      if (data.aliado) {
        lines.push(`*Aliado:* ${data.aliado.nombre} (${data.aliado.codigoReferido})`);
      }
      if (data.cliente.whatsappClienteUrl) {
        lines.push('');
        lines.push(`💬 *Escribirle al cliente (mensaje listo):*\n${data.cliente.whatsappClienteUrl}`);
      }
      lines.push('');
      lines.push(`👉 *Ver en ERP:* ${data.pedido.erpUrl}`);
      return lines.join('\n');
    }

    const lines: string[] = [
      TITULO_EVENTO[data.evento],
      `*Tienda:* ${data.tienda.nombre}`,
      `*Pedido:* #${data.pedido.numero} (${data.pedido.estado})`,
      `*Método:* ${data.pedido.metodoPago}`,
    ];

    if (data.pago?.pagoId) {
      const montoTxt =
        data.pago.montoPagado !== undefined ? this.formatCOP(data.pago.montoPagado) : '';
      const medioTxt = data.pago.metodo ? ` · ${data.pago.metodo}` : '';
      lines.push(`*Pago MP:* #${data.pago.pagoId} ${montoTxt}${medioTxt}`.trim());
    }

    lines.push('');
    lines.push(`*Cliente:* ${data.cliente.nombre}`);
    if (data.cliente.telefono) {
      const chatLink = data.cliente.whatsappClienteUrl ? ` (${data.cliente.whatsappClienteUrl})` : '';
      lines.push(`*Teléfono:* ${data.cliente.telefono}${chatLink}`);
    }
    const ubicacion = [data.cliente.ciudad, data.cliente.direccion].filter(Boolean).join(' · ');
    if (ubicacion) {
      lines.push(`*Entrega:* ${ubicacion}`);
    }

    if (data.items.length > 0) {
      lines.push('');
      lines.push('*Productos:*');
      for (const it of data.items.slice(0, 10)) {
        lines.push(`• ${it.cantidad}× ${it.descripcion} (${this.formatCOP(it.total)})`);
      }
      if (data.items.length > 10) {
        lines.push(`• ... y ${data.items.length - 10} producto(s) más`);
      }
    }

    lines.push('');
    lines.push(`*Productos:* ${this.formatCOP(data.pedido.totalProductos)}`);
    lines.push(
      `*Envío:* ${data.pedido.envio > 0 ? this.formatCOP(data.pedido.envio) : 'Gratis / Al cobro'}`,
    );
    lines.push(`*TOTAL:* ${this.formatCOP(data.pedido.totalConEnvio)}`);

    if (data.aliado) {
      lines.push(`*Aliado:* ${data.aliado.nombre} (${data.aliado.codigoReferido})`);
    }

    lines.push('');
    lines.push(`👉 *Ver en ERP:* ${data.pedido.erpUrl}`);

    return lines.join('\n');
  }

  private async postWithTimeout(
    url: string,
    payload: OrderWebhookPayload,
    secret: string | null,
  ): Promise<{ ok: boolean; status: number; error?: string; data?: any }> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'X-Edatia-Event': payload.evento,
      };
      if (secret) {
        headers['X-Edatia-Webhook-Secret'] = secret;
      }

      const res = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      let data: any = undefined;
      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        try {
          data = await res.json();
        } catch {
          data = undefined;
        }
      }

      return {
        ok: res.ok,
        status: res.status,
        error: res.ok ? undefined : `HTTP ${res.status}`,
        data,
      };
    } catch (err: any) {
      return {
        ok: false,
        status: 0,
        error: err?.name === 'AbortError' ? 'Timeout (12s) conectando a n8n' : (err?.message || 'Error de red'),
      };
    } finally {
      clearTimeout(timer);
    }
  }

  async send(
    slug: string | null | undefined,
    input: OrderWebhookInput,
  ): Promise<{ sent: boolean; configured: boolean; status?: number; error?: string; data?: any }> {
    const url = this.getWebhookUrl(slug);
    if (!url) {
      this.logger.debug(`Webhook n8n no configurado para tienda=${slug ?? 'global'}; evento=${input.evento} omitido.`);
      return { sent: false, configured: false };
    }

    const secret = this.getWebhookSecret(slug);
    const payload: OrderWebhookPayload = {
      ...input,
      timestamp: new Date().toISOString(),
      mensajeWhatsApp: this.buildMensajeWhatsApp(input),
    };

    let attempt = await this.postWithTimeout(url, payload, secret);
    if (!attempt.ok && (attempt.status === 0 || attempt.status >= 500)) {
      await new Promise((resolve) => setTimeout(resolve, 800));
      attempt = await this.postWithTimeout(url, payload, secret);
    }

    if (attempt.ok) {
      const reportedSent =
        typeof attempt.data?.sentCount === 'number' ? attempt.data.sentCount > 0 : true;
      if (reportedSent) {
        this.logger.log(`Webhook n8n enviado (${input.evento}) pedido=${input.pedido.numero} status=${attempt.status}`);
      } else {
        this.logger.warn(
          `Webhook n8n procesado sin entregas WhatsApp (${input.evento}) pedido=${input.pedido.numero}: ${attempt.data?.message || 'Sin detalles'}`,
        );
      }
      return {
        sent: reportedSent,
        configured: true,
        status: attempt.status,
        data: attempt.data,
        error: reportedSent ? undefined : (attempt.data?.message || 'Meta no aceptó ningún envío'),
      };
    }

    this.logger.warn(
      `Fallo enviando webhook n8n (${input.evento}) pedido=${input.pedido.numero}: ${attempt.error}`,
    );
    return {
      sent: false,
      configured: true,
      status: attempt.status || undefined,
      error: attempt.error,
      data: attempt.data,
    };
  }

  notifyAsync(slug: string | null | undefined, input: OrderWebhookInput): void {
    void this.send(slug, input).catch((err) => {
      this.logger.warn(`Error inesperado en notifyAsync (${input.evento}): ${err?.message}`);
    });
  }
}
