import { Resvg } from '@cf-wasm/resvg';
import { assertMonoBitmap, packRgbaMono1, type MonoBitmap } from './mono1';
import type { DisplayProfile } from './profiles';

export interface EpaperFontSet {
  /** TTF/OTF buffers supplied by the server environment (for example from private R2). */
  buffers: Uint8Array[];
  family: string;
}

/** Cloudflare-compatible SVG rasterization. Fonts are explicit; Workers must not depend on host fonts. */
export async function rasterizeDisplaySvg(svg: string, profile: DisplayProfile, fonts: EpaperFontSet): Promise<MonoBitmap> {
  if (!fonts.family.trim() || fonts.buffers.length === 0 || fonts.buffers.some((font) => font.length === 0)) {
    throw new Error('An explicit non-empty CJK-capable font set is required for server rendering.');
  }
  const renderer = await Resvg.async(svg, {
    background: '#ffffff',
    font: {
      fontBuffers: fonts.buffers,
      defaultFontFamily: fonts.family,
      sansSerifFamily: fonts.family,
      serifFamily: fonts.family,
    },
  });
  try {
    if (renderer.width !== profile.width || renderer.height !== profile.height) throw new Error('SVG view dimensions do not match the display profile.');
    const rendered = renderer.render();
    try {
      if (rendered.width !== profile.width || rendered.height !== profile.height) throw new Error('Rasterizer output dimensions do not match the display profile.');
      const bitmap = packRgbaMono1(rendered.pixels, profile);
      assertMonoBitmap(bitmap, profile);
      return bitmap;
    } finally {
      rendered.free();
    }
  } finally {
    renderer.free();
  }
}

export async function mono1Sha256(bitmap: MonoBitmap): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new Uint8Array(bitmap.data).buffer);
  return [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}
