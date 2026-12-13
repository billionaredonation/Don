// Packs contain the original WebP bytes. Only the requested tile is decoded.
export function createTilePackReader(maxRetained = 6) {
  const pending = new Map(), ready = new Map();
  const abortError = () => new DOMException('Tile request cancelled', 'AbortError');
  function acquire(url, size) {
    let task = pending.get(url);
    if (task) return task;
    const controller = new AbortController();
    task = {controller, users:0};
    pending.set(url, task);
    task.promise = (async () => {
      try {
        const response = await fetch(url, {signal:controller.signal});
        if (!response.ok) throw new Error('Tile pack HTTP '+response.status);
        const bytes = await response.arrayBuffer();
        if (controller.signal.aborted) throw abortError();
        if (size !== bytes.byteLength) throw new Error('Wrong tile pack size');
        ready.set(url, bytes);
        if (ready.size > maxRetained) ready.delete(ready.keys().next().value);
        return bytes;
      } finally {
        if (pending.get(url) === task) pending.delete(url);
      }
    })();
    return task;
  }
  async function bytesFor(url, size, signal) {
    if (signal?.aborted) throw abortError();
    if (ready.has(url)) {
      const bytes=ready.get(url);
      ready.delete(url); ready.set(url,bytes);
      return bytes;
    }
    const task = acquire(url, size);
    task.users++;
    let onAbort;
    try {
      return await new Promise((resolve,reject) => {
        onAbort = () => reject(abortError());
        signal?.addEventListener('abort',onAbort,{once:true});
        if (signal?.aborted) onAbort();
        task.promise.then(resolve,reject);
      });
    } finally {
      signal?.removeEventListener('abort',onAbort);
      if (--task.users === 0 && pending.get(url) === task) {
        pending.delete(url);
        task.controller.abort();
      }
    }
  }
  return async function readTile(url,size,offset,length,signal) {
    if (![size,offset,length].every(Number.isSafeInteger) || offset<0 || length<12 || offset+length>size) {
      throw new Error('Invalid tile pack index');
    }
    const bytes=await bytesFor(url,size,signal);
    if (signal?.aborted) throw abortError();
    const header=new DataView(bytes,offset,12);
    if (header.getUint32(0)!==0x52494646 || header.getUint32(8)!==0x57454250 ||
        header.getUint32(4,true)!==length-8) throw new Error('Invalid packed WebP');
    const tile=URL.createObjectURL(new Blob([new Uint8Array(bytes,offset,length)],{type:'image/webp'}));
    return {url:tile,release(){URL.revokeObjectURL(tile);}};
  };
}
