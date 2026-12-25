export function downloadBlob(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  // Revoking immediately can cancel large downloads.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Read a stream into a Blob, reporting bytes received so far. */
export async function streamToBlob(stream, onProgress, type = 'application/octet-stream') {
  const chunks = [];
  let received = 0;
  const reader = stream.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.byteLength;
    onProgress?.(received);
  }
  return new Blob(chunks, { type });
}

/** Stream a File while reporting bytes read so far. */
export function fileStream(file, onProgress) {
  let sent = 0;
  return file.stream().pipeThrough(
    new TransformStream({
      transform(chunk, controller) {
        sent += chunk.byteLength;
        onProgress?.(sent);
        controller.enqueue(chunk);
      },
    })
  );
}
