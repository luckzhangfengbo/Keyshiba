import type { CatSkinConfig } from '../catSkins';

export const castIds = ['black', 'siamese', 'ragdoll', 'orange-tabby', 'calico', 'tuxedo'] as const;
export type CastId = (typeof castIds)[number];
export const castContact = .72;
export const castDuration = 5;

/** Dogs use their own 3D shift-change film (no 2D cast artwork exists for them).
 *  2.15s matches the reference four-flap box swap (lift → close → vanish →
 *  reappear → open → rise → flatten). */
export const dogCastIds = ['shiba-inu', 'corgi', 'golden', 'schnauzer'] as const;
export const dogHandoverDuration = 2.15;
export const dogHandoverContact = 1.15;

export function isCastSkin(skin: CatSkinConfig | null | undefined): skin is CatSkinConfig & { id: CastId } {
  return skin?.builtin === true && castIds.some(id => id === skin.id);
}

export function isDogCastSkin(skin: CatSkinConfig | null | undefined): boolean {
  return skin?.builtin === true && dogCastIds.some(id => id === skin.id);
}
