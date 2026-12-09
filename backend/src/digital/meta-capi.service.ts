import { Injectable, Logger } from '@nestjs/common';
import * as crypto from 'crypto';

export interface MetaCapiItem {
  id: string;
  quantity: number;
  item_price: number;
}

export interface MetaCapiPurchasePayload {
  orderNumero: string;
  total: number;
  storeUrl: string;
  eventSourceUrl?: string;
  items: MetaCapiItem[];
  cliente: {
    nombre?: string | null;
    telefono?: string | null;
    email?: string | null;
    ciudad?: string | null;
  };
  fbp?: string;
  fbc?: string;
  clientIp?: string;
  clientUserAgent?: string;
}

@Injectable()
export class MetaCapiService {
  private readonly logger = new Logger(MetaCapiService.name);
  private readonly graphVersion = 'v21.0';

  private resolverConfig(slug: string): {
    accessToken: string;
    pixelId: string;
    testEventCode?: string;
  } | null {
    const slugKey = String(slug || '')
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '_');

    const accessToken =
      process.env[`META_CAPI_TOKEN_${slugKey}`]?.trim() ||
      process.env.META_CAPI_TOKEN?.trim() ||
      '';

    const pixelId =
      process.env[`META_PIXEL_ID_${slugKey}`]?.trim() ||
      process.env.META_PIXEL_ID?.trim() ||
      (slug === 'distribuidorababyworld' ? '1530333682271437' : '');

    if (!accessToken || !pixelId) return null;

    const testEventCode = process.env.META_CAPI_TEST_EVENT_CODE?.trim() || undefined;
    return { accessToken, pixelId, testEventCode };
  }

  isEnabled(slug: string): boolean {
    return Boolean(this.resolverConfig(slug));
  }

  private hashSha256(val: string): string {
    return crypto
      .createHash('sha256')
      .update(val.trim().toLowerCase())
      .digest('hex');
  }

  private normalizarTelefonoCol(raw?: string | null): string | null {
    const digits = String(raw || '').replace(/\D/g, '');
    if (!digits) return null;
    if (digits.length === 10 && digits.startsWith('3')) {
      return `57${digits}`;
    }
    if (digits.length >= 10 && digits.length <= 15) {
      return digits;
    }
    return null;
  }

  private limpiarTexto(raw?: string | null): string {
    return String(raw || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
      .toLowerCase();
  }

  private esEmailReal(raw?: string | null): string | null {
    const email = String(raw || '').trim().toLowerCase();
    if (!email || !email.includes('@')) return null;
    if (email.endsWith('@cliente.babyworld.com')) return null;
    return email;
  }

  /**
   * Envía el evento Purchase de forma asíncrona (fire-and-forget) a Meta Conversions API
   * con el mismo event_id ("purchase_<numero>") usado por el Pixel del navegador para deduplicación.
   */
  sendPurchaseAsync(slug: string, payload: MetaCapiPurchasePayload): void {
    const cfg = this.resolverConfig(slug);
    if (!cfg) return;

    void this.sendPurchase(slug, cfg, payload).catch((err) => {
      this.logger.warn(
        `Error enviando Purchase CAPI (${slug} · ${payload.orderNumero}): ${err?.message || err}`,
      );
    });
  }

  private async sendPurchase(
    slug: string,
    cfg: { accessToken: string; pixelId: string; testEventCode?: string },
    payload: MetaCapiPurchasePayload,
  ): Promise<void> {
    const userData: Record<string, any> = {
      country: [this.hashSha256('co')],
    };

    const tel = this.normalizarTelefonoCol(payload.cliente.telefono);
    if (tel) userData.ph = [this.hashSha256(tel)];

    const email = this.esEmailReal(payload.cliente.email);
    if (email) userData.em = [this.hashSha256(email)];

    const nombreLimpiar = this.limpiarTexto(payload.cliente.nombre);
    if (nombreLimpiar) {
      const partes = nombreLimpiar.split(/\s+/).filter(Boolean);
      if (partes[0]) userData.fn = [this.hashSha256(partes[0])];
      if (partes.length > 1) {
        userData.ln = [this.hashSha256(partes[partes.length - 1])];
      }
    }

    const ciudad = this.limpiarTexto(payload.cliente.ciudad);
    if (ciudad) userData.ct = [this.hashSha256(ciudad)];

    if (payload.clientIp) userData.client_ip_address = payload.clientIp;
    if (payload.clientUserAgent) userData.client_user_agent = payload.clientUserAgent;
    if (payload.fbp) userData.fbp = payload.fbp;
    if (payload.fbc) userData.fbc = payload.fbc;

    const items = payload.items.filter((i) => i.id && i.quantity > 0);
    const numItems = items.reduce((s, i) => s + Math.max(1, Math.round(i.quantity)), 0);

    const body: Record<string, any> = {
      data: [
        {
          event_name: 'Purchase',
          event_time: Math.floor(Date.now() / 1000),
          event_id: `purchase_${payload.orderNumero}`,
          action_source: 'website',
          event_source_url: payload.eventSourceUrl || payload.storeUrl,
          user_data: userData,
          custom_data: {
            currency: 'COP',
            value: Number(Number(payload.total || 0).toFixed(2)),
            order_id: payload.orderNumero,
            content_type: 'product',
            content_ids: items.map((i) => i.id),
            contents: items.map((i) => ({
              id: i.id,
              quantity: Math.max(1, Math.round(i.quantity)),
              item_price: Number(Number(i.item_price || 0).toFixed(2)),
            })),
            num_items: numItems,
          },
        },
      ],
    };

    if (cfg.testEventCode) {
      body.test_event_code = cfg.testEventCode;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);

    try {
      const url = `https://graph.facebook.com/${this.graphVersion}/${encodeURIComponent(
        cfg.pixelId,
      )}/events?access_token=${encodeURIComponent(cfg.accessToken)}`;

      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      const resJson: any = await res.json().catch(() => ({}));
      if (!res.ok) {
        this.logger.warn(
          `Meta CAPI rechazó Purchase ${payload.orderNumero} (${slug}) HTTP ${res.status}: ${
            resJson?.error?.message || 'Error desconocido'
          }`,
        );
        return;
      }

      this.logger.log(
        `Meta CAPI Purchase enviado (${slug} · ${payload.orderNumero}): events_received=${
          resJson?.events_received ?? 1
        }`,
      );
    } finally {
      clearTimeout(timer);
    }
  }
}
