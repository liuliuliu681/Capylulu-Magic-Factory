import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { StartupProgress, StartupTask } from './StartupProgress';

/** These GLBs embed their textures. Resolve only after Three has parsed and decoded them. */
export async function fetchWorkshopModel(
  url: string, signal?: AbortSignal, report?: (fraction: number) => void, loader = new GLTFLoader()
): Promise<GLTF> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  if (response.headers.get('content-type')?.startsWith('text/html')) throw new Error('Expected a GLB but received HTML');
  const bytes = response.headers.has('content-encoding') ? 0 : Number(response.headers.get('content-length'));
  let loaded = 0;
  const body = bytes > 0 && report && response.body ? new Response(response.body.pipeThrough(new TransformStream({
    transform(chunk: Uint8Array, controller) {
      loaded += chunk.byteLength;
      report(loaded / bytes);
      controller.enqueue(chunk);
    }
  }))) : response;
  const data = await body.arrayBuffer();
  signal?.throwIfAborted();
  const path = new URL('.', response.url || new URL(url, document.baseURI)).href;
  return loader.parseAsync(data, path);
}

export function loadStartupModel<T>(
  startup: StartupProgress, task: StartupTask, url: string, assemble: (gltf: GLTF) => T | Promise<T>, loader?: GLTFLoader
): Promise<T> {
  const loading = startup.run(task, url, async (report) => {
    const gltf = await fetchWorkshopModel(url, startup.signal, report, loader);
    startup.signal.throwIfAborted();
    return assemble(gltf);
  });
  // A later constructor can fail before the app reaches its shared Promise.all.
  void loading.catch(() => {});
  return loading;
}
