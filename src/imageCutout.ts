/**
 * 图片去白底：从四边泛洪，只吃掉与外界相连的近白像素。
 *
 * 和「按亮度阈值一刀切」不同，猫眼睛里的白色高光、衣服上的白斑只要不与背景连通就会保留。
 * 自制饰品与传猫照共用这一份实现。
 */

export const WHITE_CUT = 236;

export function cutWhiteBackground(data: ImageData, threshold = WHITE_CUT): void {
  const { width, height } = data;
  const pixels = data.data;
  const stack: number[] = [];
  const seen = new Uint8Array(width * height);

  const isWhite = (index: number): boolean => {
    const offset = index * 4;
    if (pixels[offset + 3] === 0) return true;
    const r = pixels[offset];
    const g = pixels[offset + 1];
    const b = pixels[offset + 2];
    if (Math.min(r, g, b) < threshold) return false;
    return Math.max(r, g, b) - Math.min(r, g, b) < 18;
  };

  const push = (index: number): void => {
    if (index < 0 || index >= width * height || seen[index]) return;
    if (!isWhite(index)) return;
    seen[index] = 1;
    stack.push(index);
  };

  for (let x = 0; x < width; x += 1) {
    push(x);
    push((height - 1) * width + x);
  }
  for (let y = 0; y < height; y += 1) {
    push(y * width);
    push(y * width + width - 1);
  }

  while (stack.length) {
    const index = stack.pop() as number;
    const offset = index * 4;
    pixels[offset + 3] = 0;
    const x = index % width;
    const y = (index - x) / width;
    if (x > 0) push(index - 1);
    if (x < width - 1) push(index + 1);
    if (y > 0) push(index - width);
    if (y < height - 1) push(index + width);
  }
}
