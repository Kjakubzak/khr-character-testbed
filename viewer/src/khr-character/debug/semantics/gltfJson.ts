const GLB_MAGIC = 0x46546c67;
const JSON_CHUNK = 0x4e4f534a;

/** The glTF JSON of a .glb (first chunk) or a .gltf text file. Throws when neither parses. */
export function parseGltfJson(bytes: Uint8Array): Record<string, any> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.byteLength >= 20 && view.getUint32(0, true) === GLB_MAGIC) {
    const length = view.getUint32(12, true);
    if (view.getUint32(16, true) !== JSON_CHUNK || 20 + length > bytes.byteLength) throw new Error('GLB has no JSON chunk.');
    return JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + length)));
  }
  return JSON.parse(new TextDecoder().decode(bytes));
}
