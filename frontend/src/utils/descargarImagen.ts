/**
 * Descarga una imagen de forma confiable incluso desde orígenes externos (Cloudinary, CDN).
 * Si CORS impide leer el blob, usa fl_attachment de Cloudinary o abre la imagen en pestaña nueva.
 */
export async function descargarImagen(url: string, nombreBase = 'producto'): Promise<void> {
  if (!url) {
    throw new Error('URL de imagen inválida');
  }

  const baseLimpia = nombreBase
    .replace(/(\.jpg|\.jpeg|\.png|\.webp|\.gif)+$/i, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'producto';

  try {
    const resp = await fetch(url, { mode: 'cors' });
    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status}`);
    }
    const blob = await resp.blob();
    const mime = (blob.type || '').toLowerCase();
    const ext = mime.includes('png')
      ? 'png'
      : mime.includes('webp')
      ? 'webp'
      : mime.includes('gif')
      ? 'gif'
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
    if (url.includes('res.cloudinary.com') && url.includes('/upload/')) {
      const attachUrl = url.includes('/upload/fl_attachment')
        ? url
        : url.replace('/upload/', `/upload/fl_attachment:${encodeURIComponent(baseLimpia)}/`);
      const link = document.createElement('a');
      link.href = attachUrl;
      link.download = `${baseLimpia}.jpg`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      return;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}

