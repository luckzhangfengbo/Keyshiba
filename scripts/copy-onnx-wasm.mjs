/**
 * 把 onnxruntime-web 的 .wasm / .mjs 运行时拷到 public/onnx/，
 * 供 transformers.js 就地加载（避免运行时从国外 CDN 拉 wasm）。
 *
 * 用法：`node scripts/copy-onnx-wasm.mjs`（dev / build 脚本会自动调用）
 */
import { mkdirSync, copyFileSync, existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

function findOnnxRuntimeDist() {
  const direct = path.join(root, 'node_modules', 'onnxruntime-web', 'dist');
  if (existsSync(direct)) return direct;
  // pnpm / 嵌套 node_modules 时兜底找一层
  const nm = path.join(root, 'node_modules', '@huggingface', 'transformers', 'node_modules', 'onnxruntime-web', 'dist');
  if (existsSync(nm)) return nm;
  return null;
}

const dist = findOnnxRuntimeDist();
const dest = path.join(root, 'public', 'onnx');
mkdirSync(dest, { recursive: true });

if (!dist) {
  console.warn('[copy-onnx-wasm] 未找到 onnxruntime-web/dist，跳过（运行时会回落 CDN）');
  process.exit(0);
}

let copied = 0;
for (const file of readdirSync(dist)) {
  if (!file.endsWith('.wasm') && !file.endsWith('.mjs')) continue;
  copyFileSync(path.join(dist, file), path.join(dest, file));
  copied += 1;
}
console.log(`[copy-onnx-wasm] 已拷贝 ${copied} 个文件到 public/onnx/`);
