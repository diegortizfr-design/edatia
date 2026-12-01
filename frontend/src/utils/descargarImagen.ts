/**
 * Prepara una URL para descarga en formato compatible universal (JPG/PNG),
 * evitando que Cloudinary entregue AVIF/WebP por `f_auto` (que Windows Fotos rechaza si se guarda como .jpg).
 */
function normalizarUrlParaDescarga(rawUrl: string): string {
  if (!rawUrl.includes('res.cloudinary.com') || !rawUrl.includes('/upload/')) {
    return rawUrl;
  }
  // Si viene con el optimizador web por defecto de getMediaUrl(), pedir el archivo original
  if (rawUrl.includes('/upload/q_auto,f_auto,c_limit,w_1200/')) {
    return rawUrl.replace('/upload/q_auto,f_auto,c_limit,w_1200/', '/upload/');
  }
  // Si trae otras transformaciones con f_auto (ej. stories 9:16), forzar f_jpg real
  return rawUrl.replace(/([,/])f_auto(?=[,/])/g, '$1f_jpg');
}

/**
 * Convierte un Blob AVIF/WebP a JPEG real en el navegador mediante Canvas
 * para asegurar compatibilidad total con Windows Fotos, WhatsApp y redes sociales.
 */
async function convertirBlobAJpeg(blob: Blob): Promise<Blob | null> {
  if (typeof document === 'undefined' || typeof createImageBitmap !== 'function') {
    return null;
  }
  try {
    const bitmap = await createImageBitmap(blob);
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      bitmap.close();
      return null;
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();

    return await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((res) => resolve(res), 'image/jpeg', 0.94);
    });
  } catch {
    return null;
  }
}

/**
 * Descarga una imagen de forma confiable en formato estándar compatible (JPG/PNG),
 * incluso desde orígenes externos (Cloudinary, CDN).
 */
export async function descargarImagen(url: string, nombreBase = 'producto'): Promise<void> {
  if (!url) {
    throw new Error('URL de imagen inválida');
  }

  const baseLimpia = nombreBase
    .replace(/(\.jpg|\.jpeg|\.png|\.webp|\.gif|\.avif)+$/i, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'producto';

  const downloadUrl = normalizarUrlParaDescarga(url);

  try {
    const resp = await fetch(downloadUrl, { mode: 'cors' });
    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status}`);
    }
    let blob = await resp.blob();
    let mime = (blob.type || '').toLowerCase();

    // Si algún servidor externo entregó AVIF o WebP, convertir a JPEG real para máxima compatibilidad
    if (mime.includes('avif') || mime.includes('webp')) {
      const jpegBlob = await convertirBlobAJpeg(blob);
      if (jpegBlob) {
        blob = jpegBlob;
        mime = 'image/jpeg';
      }
    }

    const ext = mime.includes('png')
      ? 'png'
      : mime.includes('gif')
      ? 'gif'
      : mime.includes('webp')
      ? 'webp'
      : mime.includes('avif')
      ? 'avif'
      : 'jpg';

    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = `${baseLimpia}.${ext}`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 4000);
    return;
  } catch {
    if (downloadUrl.includes('res.cloudinary.com') && downloadUrl.includes('/upload/')) {
      const attachUrl = downloadUrl.includes('/upload/fl_attachment')
        ? downloadUrl
        : downloadUrl.replace('/upload/', `/upload/f_jpg,fl_attachment:${encodeURIComponent(baseLimpia)}/`);
      const link = document.createElement('a');
      link.href = attachUrl;
      link.download = `${baseLimpia}.jpg`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      return;
    }
    window.open(downloadUrl, '_blank', 'noopener,noreferrer');
  }
}
