import { PNG } from 'pngjs';

// Only the RGBA8 DataTexture path in GLTFExporter needs a canvas here.
// The browser viewer continues to use its native canvas and bitmap APIs.
class RgbaImage {
  constructor(data, width, height) {
    if (!Number.isSafeInteger(width) || width <= 0 || !Number.isSafeInteger(height) || height <= 0 ||
        !ArrayBuffer.isView(data) || data.BYTES_PER_ELEMENT !== 1 || data.length !== width * height * 4) {
      throw new Error('Expected four bytes per RGBA pixel and positive integer image dimensions.');
    }
    this.data = data;
    this.width = width;
    this.height = height;
  }
}

class PngBlob extends Blob {
  constructor(bytes) {
    super([bytes], { type: 'image/png' });
    this.encoded = bytes;
  }

  // GLTFExporter appends image bufferViews in FileReader completion order.
  // Resolve in one microtask per image, independent of compressed byte length.
  async arrayBuffer() {
    const {buffer, byteOffset, byteLength} = this.encoded;
    return buffer.slice(byteOffset, byteOffset + byteLength);
  }
}

class TextureCanvas {
  constructor(width, height) {
    this.width = width;
    this.height = height;
  }

  getContext(kind) {
    if (kind !== '2d') return null;
    return { putImageData: (image, x, y) => {
      if (x !== 0 || y !== 0 || image.width !== this.width || image.height !== this.height) {
        throw new Error('The Node texture exporter requires full-size RGBA pixels at (0, 0).');
      }
      this.image = new RgbaImage(image.data, image.width, image.height);
    } };
  }

  async convertToBlob({type}) {
    if (type !== 'image/png' || !this.image) throw new Error('Expected a populated PNG texture canvas.');
    return new PngBlob(PNG.sync.write(this.image, {colorType: 6, inputColorType: 6, bitDepth: 8}));
  }
}

globalThis.OffscreenCanvas ??= TextureCanvas;
globalThis.ImageData ??= RgbaImage;
globalThis.self ??= globalThis;
globalThis.createImageBitmap ??= async (blob, options = {}) => {
  if (blob.type !== 'image/png' || options.imageOrientation === 'flipY' || options.premultiplyAlpha === 'premultiply') {
    throw new Error('The Node texture reader expects an unflipped PNG with straight alpha.');
  }
  const bytes = Buffer.from(await blob.arrayBuffer());
  // GLTFExporter includes up to three alignment bytes in an image bufferView.
  // A PNG ends in the IEND chunk's fixed CRC, whose final byte is 0x82.
  let end = bytes.length;
  while (bytes.length - end < 3 && bytes[end - 1] === 0) end--;
  const decoded = PNG.sync.read(bytes.subarray(0, end), {checkCRC: true});
  return new RgbaImage(decoded.data, decoded.width, decoded.height);
};
