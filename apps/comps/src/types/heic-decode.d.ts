declare module 'heic-decode' {
  type Decoded = { width: number; height: number; data: Uint8ClampedArray }
  /** Decodes the primary image of a HEIC file to RGBA pixels (libheif in WASM). */
  export default function decode(o: { buffer: ArrayBufferLike | Uint8Array }): Promise<Decoded>
}
