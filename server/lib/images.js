// Receipt photo handling (NFR-10). The file type is detected from its bytes (not the
// browser-supplied MIME type), then every metadata block that can hold location or
// device data (EXIF, XMP, IPTC, comments, text chunks) is removed before saving.

export function detectImageType(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpeg';
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  return null;
}

// JPEG: keep image data segments, drop APP1-APP15 (EXIF/XMP/IPTC...) and COM.
function stripJpeg(buf) {
  const parts = [buf.subarray(0, 2)]; // SOI
  let i = 2;
  while (i < buf.length) {
    if (buf[i] !== 0xff) throw new Error('Corrupt JPEG');
    const marker = buf[i + 1];
    if (marker === 0xd9) { parts.push(buf.subarray(i, i + 2)); break; } // EOI
    if (marker === 0xda) { parts.push(buf.subarray(i)); break; }          // start of scan: rest is image data
    if (marker >= 0xd0 && marker <= 0xd7) { parts.push(buf.subarray(i, i + 2)); i += 2; continue; }
    const len = buf.readUInt16BE(i + 2);
    const segment = buf.subarray(i, i + 2 + len);
    const isMetadata = (marker >= 0xe1 && marker <= 0xef) || marker === 0xfe;
    if (!isMetadata) parts.push(segment);
    i += 2 + len;
  }
  return Buffer.concat(parts);
}

// PNG: keep only chunks needed to display the image.
const PNG_KEEP = new Set(['IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS', 'gAMA', 'cHRM', 'sRGB', 'iCCP', 'sBIT', 'pHYs', 'bKGD']);
function stripPng(buf) {
  const parts = [buf.subarray(0, 8)];
  let i = 8;
  while (i < buf.length) {
    const len = buf.readUInt32BE(i);
    const type = buf.toString('ascii', i + 4, i + 8);
    const end = i + 12 + len;
    if (PNG_KEEP.has(type)) parts.push(buf.subarray(i, end));
    i = end;
    if (type === 'IEND') break;
  }
  return Buffer.concat(parts);
}

// WebP: drop EXIF and XMP chunks and clear their flags in the VP8X header.
function stripWebp(buf) {
  const chunks = [];
  let i = 12;
  while (i + 8 <= buf.length) {
    const type = buf.toString('ascii', i, i + 4);
    const len = buf.readUInt32LE(i + 4);
    const end = i + 8 + len + (len % 2);
    if (type !== 'EXIF' && type !== 'XMP ') {
      const chunk = Buffer.from(buf.subarray(i, end));
      if (type === 'VP8X') chunk[8] &= ~(0x08 | 0x04); // EXIF flag, XMP flag
      chunks.push(chunk);
    }
    i = end;
  }
  const body = Buffer.concat(chunks);
  const header = Buffer.alloc(12);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(body.length + 4, 4);
  header.write('WEBP', 8, 'ascii');
  return Buffer.concat([header, body]);
}

export function stripImageMetadata(buf) {
  const type = detectImageType(buf);
  if (!type) throw new Error('Unsupported image type');
  const data = type === 'jpeg' ? stripJpeg(buf) : type === 'png' ? stripPng(buf) : stripWebp(buf);
  return { type, data, ext: type === 'jpeg' ? 'jpg' : type };
}
