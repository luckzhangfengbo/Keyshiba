/**
 * 本地猫照检测的模型源配置。
 *
 * 模型：OpenAI CLIP ViT-B/32（MIT 许可），transformers.js ONNX 量化版，纯 WASM 推理。
 * 视觉塔 int8 约 85MB，浏览器 Cache Storage 缓存后离线可用；文本塔嵌入在构建期预计算，
 * 运行时不下载（clipTextEmbeddings.ts）。
 *
 * 托管源按顺序尝试：先魔搭（国内快），失败回落 Hugging Face。
 * 若有自建 CDN/OSS，把地址加到 HOSTS 最前面即可。
 */

const HOSTS = [
  { remoteHost: 'https://www.modelscope.cn', remotePathTemplate: 'models/{model}/resolve/master/' },
  { remoteHost: 'https://huggingface.co', remotePathTemplate: '{model}/resolve/{revision}/' },
] as const;

export const CAT_DETECT_MODEL_ID = 'Xenova/clip-vit-base-patch32';
export const CAT_DETECT_MODEL_REVISION = 'main';

/** ONNX Runtime 的 .wasm 就地拷贝在 public/onnx/（scripts/copy-onnx-wasm.mjs）。 */
export function onnxWasmPaths(): string {
  // Vite 在 Worker 里也注入 import.meta.env；BASE_URL 兼容 web 部署的子路径与桌面版根路径。
  const base = (import.meta.env?.BASE_URL as string | undefined) ?? '/';
  return `${base}onnx/`;
}

type TransformersEnv = {
  remoteHost?: string;
  remotePathTemplate?: string;
  allowLocalModels?: boolean;
  backends?: { onnx?: { wasm?: { wasmPaths?: string; numThreads?: number } } };
};

/** 让 transformers.js 从第 index 个托管源拉模型（0 = 魔搭，1 = HF）。 */
export function applyModelHost(transformersEnv: TransformersEnv, index: number): void {
  const host = HOSTS[Math.max(0, Math.min(HOSTS.length - 1, index))];
  transformersEnv.remoteHost = host.remoteHost;
  transformersEnv.remotePathTemplate = host.remotePathTemplate;
  transformersEnv.allowLocalModels = false;
  transformersEnv.backends = {
    onnx: {
      wasm: {
        wasmPaths: onnxWasmPaths(),
        numThreads: 1, // 不依赖 SharedArrayBuffer（页面未做跨域隔离也能跑）
      },
    },
  };
}

export const HOST_COUNT = HOSTS.length;
