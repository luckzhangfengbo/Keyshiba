import type { CatSkinConfig } from '../catSkins';

export const castIds = ['black', 'siamese', 'ragdoll', 'orange-tabby', 'calico', 'tuxedo'] as const;
export type CastId = (typeof castIds)[number];
export const castContact = .72;
export const castDuration = 5;

/** Dogs use their own 3D shift-change film (no 2D cast artwork exists for them). */
export const dogCastIds = ['shiba-inu', 'corgi', 'golden', 'schnauzer'] as const;
export const dogHandoverDuration = 4.2;
export const dogHandoverContact = 1.15;

export function isCastSkin(skin: CatSkinConfig | null | undefined): skin is CatSkinConfig & { id: CastId } {
  return skin?.builtin === true && castIds.some(id => id === skin.id);
}

export function isDogCastSkin(skin: CatSkinConfig | null | undefined): boolean {
  return skin?.builtin === true && dogCastIds.some(id => id === skin.id);
}
