import { Injectable, Logger, BadRequestException } from '@nestjs/common';
import * as sharpNamespace from 'sharp';

const sharp = ((sharpNamespace as any).default || sharpNamespace) as typeof sharpNamespace;

/**
 * Normaliza y estandariza las imágenes del catálogo:
 *  - Formato cuadrado 1:1 (1200x1200 px).
 *  - Producto centrado y completo (sin recortes); relleno con el color de fondo detectado,
 *    blanco, o la misma foto desenfocada si tiene fondo real (ver componer()).
 *  - Sin superposición de logos (diseño limpio y profesional).
 */

const LADO = 1200;
const MARGEN_UTIL = 1080; // 90% de 1200 px para encuadre en primer plano uniforme sin márgenes vacíos excesivos
const MAX_ENTRADA = 1280;
const MARGEN_LOGO = 36;
const LOGO_MAX_ANCHO = 200;
const LOGO_MAX_ALTO = 140;
const JPEG_ENTRADA = { quality: 84, mozjpeg: true } as const;
const JPEG_CATALOGO = { quality: 86, mozjpeg: true } as const;

export type PosicionLogo =
  | 'auto'
  | 'arriba-derecha'
  | 'arriba-izquierda'
  | 'abajo-derecha'
  | 'abajo-izquierda';

export type EsquinaLogo = Exclude<PosicionLogo, 'auto'>;

export interface OpcionesLogo {
  logoBuffer: Buffer;
  posicion?: PosicionLogo;
}

interface Rgb {
  r: number;
  g: number;
  b: number;
}

@Injectable()
export class ImagenEstandarService {
  private readonly logger = new Logger(ImagenEstandarService.name);

  /**
   * Detecta si un buffer corresponde a formato HEIC/HEIF de Apple/iPhone
   */
  private esHeic(buffer: Buffer): boolean {
    if (!buffer || buffer.length < 12) return false;
    const ftyp = buffer.toString('ascii', 4, 8);
    if (ftyp !== 'ftyp') return false;
    const brand = buffer.toString('ascii', 8, 12).toLowerCase();
    return [
      'heic', 'heix', 'hevc', 'hevx',
      'mif1', 'msf1', 'heim', 'heis',
      'hevm', 'hevs',
    ].includes(brand);
  }

  /**
   * Convierte un buffer HEIC a JPEG de alta fidelidad
   */
  private async convertirHeicAJpeg(buffer: Buffer): Promise<Buffer> {
    const heicConvert = require('heic-convert');
    const jpegRaw = await heicConvert({
      buffer,
      format: 'JPEG',
      quality: 0.95,
    });
    return Buffer.from(jpegRaw);
  }

  /** Corrige orientación EXIF, decodifica HEIC de iPhone, limita tamaño y convierte a JPEG antes de enviar a la IA. */
  async normalizarEntrada(buffer: Buffer): Promise<Buffer> {
    let bufferProcesar = buffer;

    if (this.esHeic(bufferProcesar)) {
      try {
        this.logger.log('Foto en formato HEIC (iPhone) detectada. Convirtiendo a JPEG automáticamente...');
        bufferProcesar = await this.convertirHeicAJpeg(bufferProcesar);
      } catch (e: any) {
        this.logger.warn(`No se pudo convertir HEIC preventivamente: ${e?.message}. Se intentará con sharp.`);
      }
    }

    try {
      return await sharp(bufferProcesar)
        .rotate()
        .resize(MAX_ENTRADA, MAX_ENTRADA, { fit: 'inside', withoutEnlargement: true })
        .flatten({ background: '#ffffff' })
        .jpeg(JPEG_ENTRADA)
        .toBuffer();
    } catch (err: any) {
      // Si falló por HEIC no detectado inicialmente por los primeros 12 bytes
      const esErrorHeif = /heif|heic|plugin|compression format|bad seek/i.test(err?.message || '');
      if (esErrorHeif) {
        try {
          this.logger.log('Reintentando conversión con heic-convert tras error de libvips...');
          const jpeg = await this.convertirHeicAJpeg(buffer);
          return await sharp(jpeg)
            .rotate()
            .resize(MAX_ENTRADA, MAX_ENTRADA, { fit: 'inside', withoutEnlargement: true })
            .flatten({ background: '#ffffff' })
            .jpeg(JPEG_ENTRADA)
            .toBuffer();
        } catch (errFallback: any) {
          this.logger.error('Fallo conversión de respaldo con heic-convert:', errFallback?.stack || errFallback?.message);
        }
      }

      this.logger.error('Error al procesar imagen en normalizarEntrada:', err?.stack || err?.message || err);
      throw new BadRequestException('No se pudo leer una de las imágenes. Asegúrate de que sea una foto válida.');
    }
  }

  /**
   * Estandariza la imagen a un lienzo cuadrado 1200x1200 con el producto centrado y completo.
   *  - Fondo uniforme y claro (fotos de catálogo/estudio): se rellena con ese mismo color.
   *  - Fondo no uniforme (fotos tomadas en tienda, degradados): se rellena con una versión
   *    desenfocada de la misma foto, evitando franjas blancas artificiales.
   * Opcionalmente superpone el logo de la empresa en la mejor esquina libre o en una fija.
   */
  async componer(
    buffer: Buffer,
    opcionesLogo?: OpcionesLogo,
  ): Promise<{ imagen: Buffer; esquinaLogo?: EsquinaLogo }> {
    const imagenBase = await this.componerLienzoBase(buffer);
    if (!opcionesLogo?.logoBuffer || opcionesLogo.logoBuffer.length === 0) {
      return { imagen: imagenBase };
    }
    return this.aplicarLogo(
      imagenBase,
      opcionesLogo.logoBuffer,
      opcionesLogo.posicion || 'auto',
    );
  }

  private async componerLienzoBase(buffer: Buffer): Promise<Buffer> {
    try {
      const fondo = await this.detectarFondo(buffer);

      if (fondo) {
        // 1. Recortar márgenes vacíos de fondo para encuadrar el producto al 90% (primer plano)
        try {
          const basePlana = await sharp(buffer)
            .rotate()
            .flatten({ background: fondo })
            .toBuffer();

          const recortada = await sharp(basePlana)
            .trim({ background: fondo, threshold: 12 })
            .toBuffer({ resolveWithObject: true });

          // Si el recorte detectó el producto con dimensiones válidas (>= 100 px):
          if (recortada.info.width >= 100 && recortada.info.height >= 100) {
            const productoEscalado = await sharp(recortada.data)
              .resize(MARGEN_UTIL, MARGEN_UTIL, {
                fit: 'inside',
                withoutEnlargement: false,
              })
              .toBuffer();

            const canvas = await sharp({
              create: {
                width: LADO,
                height: LADO,
                channels: 3,
                background: fondo,
              },
            })
              .jpeg()
              .toBuffer();

            return await sharp(canvas)
              .composite([{ input: productoEscalado, gravity: 'center' }])
              .jpeg(JPEG_CATALOGO)
              .toBuffer();
          }
        } catch {
          // Fallback a resize directo si trim no aplica
        }

        return await sharp(buffer)
          .rotate()
          .flatten({ background: fondo })
          .resize(LADO, LADO, {
            fit: 'contain',
            background: fondo,
          })
          .jpeg(JPEG_CATALOGO)
          .toBuffer();
      }

      const base = await sharp(buffer).rotate().flatten({ background: '#ffffff' }).toBuffer();
      const desenfocado = await sharp(base)
        .resize(LADO, LADO, { fit: 'cover' })
        .blur(45)
        .modulate({ brightness: 1.08, saturation: 0.85 })
        .toBuffer();
      const frente = await sharp(base)
        .resize(LADO, LADO, { fit: 'inside' })
        .toBuffer();

      return await sharp(desenfocado)
        .composite([{ input: frente, gravity: 'center' }])
        .jpeg(JPEG_CATALOGO)
        .toBuffer();
    } catch (err: any) {
      this.logger.error('Error al estandarizar imagen:', err?.stack || err?.message || err);
      throw new BadRequestException('Error al procesar la imagen estándar.');
    }
  }

  private async aplicarLogo(
    imagenBase: Buffer,
    logoBuffer: Buffer,
    posicion: PosicionLogo,
  ): Promise<{ imagen: Buffer; esquinaLogo: EsquinaLogo }> {
    let preparado = await sharp(logoBuffer).rotate().toBuffer();
    try {
      preparado = await sharp(preparado).trim({ threshold: 10 }).toBuffer();
    } catch {
      // Si el recorte falla (p. ej. logo uniforme), conserva dimensiones originales
    }

    const { data: logoPng, info } = await sharp(preparado)
      .resize({
        width: LOGO_MAX_ANCHO,
        height: LOGO_MAX_ALTO,
        fit: 'inside',
        withoutEnlargement: false,
      })
      .png()
      .toBuffer({ resolveWithObject: true });

    const logoW = Math.max(1, info.width || LOGO_MAX_ANCHO);
    const logoH = Math.max(1, info.height || LOGO_MAX_ALTO);

    const esquinaLogo: EsquinaLogo =
      posicion === 'auto'
        ? await this.elegirMejorEsquina(imagenBase, logoW, logoH, MARGEN_LOGO)
        : posicion;

    const coords: Record<EsquinaLogo, { left: number; top: number }> = {
      'arriba-izquierda': { left: MARGEN_LOGO, top: MARGEN_LOGO },
      'arriba-derecha': { left: Math.max(0, LADO - MARGEN_LOGO - logoW), top: MARGEN_LOGO },
      'abajo-izquierda': { left: MARGEN_LOGO, top: Math.max(0, LADO - MARGEN_LOGO - logoH) },
      'abajo-derecha': {
        left: Math.max(0, LADO - MARGEN_LOGO - logoW),
        top: Math.max(0, LADO - MARGEN_LOGO - logoH),
      },
    };

    const { left, top } = coords[esquinaLogo];
    const imagen = await sharp(imagenBase)
      .composite([{ input: logoPng, left, top }])
      .jpeg(JPEG_CATALOGO)
      .toBuffer();

    return { imagen, esquinaLogo };
  }

  /**
   * Evalúa las 4 esquinas del lienzo 1200x1200 sobre una grilla 64x64 y elige
   * la esquina con fondo más limpio/uniforme para no tapar el producto.
   */
  private async elegirMejorEsquina(
    imagenBase: Buffer,
    logoW: number,
    logoH: number,
    margen: number,
  ): Promise<EsquinaLogo> {
    const orden: EsquinaLogo[] = [
      'arriba-derecha',
      'arriba-izquierda',
      'abajo-derecha',
      'abajo-izquierda',
    ];
    try {
      const N = 64;
      const raw = await sharp(imagenBase)
        .resize(N, N, { fit: 'fill' })
        .removeAlpha()
        .raw()
        .toBuffer();

      const scale = N / LADO;
      const box = (x0Px: number, y0Px: number) => {
        const x1 = Math.max(0, Math.min(N - 1, Math.floor(x0Px * scale)));
        const y1 = Math.max(0, Math.min(N - 1, Math.floor(y0Px * scale)));
        const x2 = Math.max(x1 + 1, Math.min(N, Math.ceil((x0Px + logoW) * scale)));
        const y2 = Math.max(y1 + 1, Math.min(N, Math.ceil((y0Px + logoH) * scale)));

        let count = 0;
        let sumDist = 0;
        let sumR = 0;
        let sumG = 0;
        let sumB = 0;
        const pixels: Rgb[] = [];

        for (let y = y1; y < y2; y++) {
          for (let x = x1; x < x2; x++) {
            const idx = (y * N + x) * 3;
            const r = raw[idx];
            const g = raw[idx + 1];
            const b = raw[idx + 2];
            pixels.push({ r, g, b });
            sumR += r;
            sumG += g;
            sumB += b;
            sumDist += (255 - r) + (255 - g) + (255 - b);
            count++;
          }
        }
        if (count === 0) return Number.MAX_SAFE_INTEGER;
        const mR = sumR / count;
        const mG = sumG / count;
        const mB = sumB / count;
        let variance = 0;
        for (const p of pixels) {
          variance += Math.abs(p.r - mR) + Math.abs(p.g - mG) + Math.abs(p.b - mB);
        }
        return (variance / count) * 2 + (sumDist / count);
      };

      const regiones: Record<EsquinaLogo, number> = {
        'arriba-derecha': box(LADO - margen - logoW, margen),
        'arriba-izquierda': box(margen, margen),
        'abajo-derecha': box(LADO - margen - logoW, LADO - margen - logoH),
        'abajo-izquierda': box(margen, LADO - margen - logoH),
      };

      let mejor: EsquinaLogo = 'arriba-derecha';
      let mejorScore = Number.MAX_SAFE_INTEGER;
      for (const esq of orden) {
        if (regiones[esq] < mejorScore) {
          mejorScore = regiones[esq];
          mejor = esq;
        }
      }
      return mejor;
    } catch {
      return 'arriba-derecha';
    }
  }

  /**
   * Color de fondo predominante analizando las esquinas. Si las esquinas no son uniformes
   * pero la mayoría del contorno es claro, usa blanco. Devuelve null cuando es una foto con
   * fondo real (tienda, degradados): en ese caso se usa relleno desenfocado.
   */
  private async detectarFondo(buffer: Buffer): Promise<Rgb | null> {
    try {
      const N = 32;
      const raw = await sharp(buffer)
        .rotate()
        .flatten({ background: '#ffffff' })
        .resize(N, N, { fit: 'fill' })
        .removeAlpha()
        .raw()
        .toBuffer();

      const px = (x: number, y: number): Rgb => {
        const i = (y * N + x) * 3;
        return { r: raw[i], g: raw[i + 1], b: raw[i + 2] };
      };

      const muestras = [
        px(0, 0),
        px(N - 1, 0),
        px(0, N - 1),
        px(N - 1, N - 1),
        px(1, 1),
        px(N - 2, 1),
        px(1, N - 2),
        px(N - 2, N - 2),
      ];

      const prom: Rgb = {
        r: Math.round(muestras.reduce((s, m) => s + m.r, 0) / muestras.length),
        g: Math.round(muestras.reduce((s, m) => s + m.g, 0) / muestras.length),
        b: Math.round(muestras.reduce((s, m) => s + m.b, 0) / muestras.length),
      };

      const uniforme = muestras.every(
        (m) =>
          Math.abs(m.r - prom.r) +
            Math.abs(m.g - prom.g) +
            Math.abs(m.b - prom.b) <
          30,
      );
      const claro = Math.min(prom.r, prom.g, prom.b) > 200;

      if (uniforme && claro) return prom;

      // Producto que toca los bordes sobre fondo blanco (p. ej. catálogo recortado):
      // si la mayoría del contorno es claro, se rellena con blanco en vez de desenfocar.
      let claros = 0;
      let total = 0;
      for (let i = 0; i < N; i++) {
        for (const m of [px(i, 0), px(i, N - 1), px(0, i), px(N - 1, i)]) {
          total++;
          if (Math.min(m.r, m.g, m.b) > 215) claros++;
        }
      }
      if (claros / total >= 0.5) return { r: 255, g: 255, b: 255 };

      return null;
    } catch {
      return { r: 255, g: 255, b: 255 };
    }
  }
}
