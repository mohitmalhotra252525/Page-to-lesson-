import sharp from 'sharp';
import { LIMITS } from './contract.js';

export class SafeError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const formats = new Set(['jpeg','png','webp']);
const fileTypes = new Set(['image/jpeg','image/png','image/webp','application/octet-stream','']);
const inputOptions = { limitInputPixels: LIMITS.pixels, failOn: 'warning' };

export async function prepareImage(file, page, { allowSmallWithVision = false } = {}) {
  if (!fileTypes.has(file.type)) throw new SafeError(415, `Photo ${page}: please choose a JPG, PNG or WebP image.`);
  if (!file.size || file.size > LIMITS.bytes) throw new SafeError(413, `Photo ${page}: use an image smaller than or equal to 8 MB.`);
  try {
    const input = Buffer.from(await file.arrayBuffer());
    const image = sharp(input, inputOptions);
    const meta = await image.metadata();
    if (!formats.has(meta.format) || (meta.pages ?? 1) !== 1 || (meta.width * meta.height > LIMITS.pixels)) {
      throw new SafeError(415, `Photo ${page}: choose a still JPG, PNG or WebP photo under 32 megapixels.`);
    }
    if (file.type.startsWith('image/') && file.type !== `image/${meta.format}`) {
      throw new SafeError(415, `Photo ${page}: the file contents don’t match its image type. Try saving it again as JPG, PNG or WebP.`);
    }
    const { width, height } = meta.autoOrient ?? meta;
    const cleaned = image.rotate().flatten({ background: '#ffffff' });
    const { data, info } = await cleaned.clone().resize({ width: 850, height: 850, fit: 'inside', withoutEnlargement: true }).greyscale().raw().toBuffer({ resolveWithObject: true });
    const issues = [];
    const add = (code, severity, detail) => issues.push({ code, severity, detail, region: { page, location: 'whole photo' } });
    const shortEdge = Math.min(width, height), longEdge = Math.max(width, height);
    const belowLocalMinimum = shortEdge < 320 || longEdge < 450;
    // Small crops can still have crisp, large lettering. With vision available,
    // let the reader check actual content unless the image is thumbnail-sized.
    const canReview = allowSmallWithVision && shortEdge >= 96 && longEdge >= 160;
    const smallImageReview = canReview && shortEdge < 600;
    if (belowLocalMinimum && !canReview) add('low_resolution', 'unreadable', `This photo is too small to read (${width} × ${height} pixels). Upload the original image or take a closer photo.`);
    else if (shortEdge < 600) add('low_resolution', 'partial', 'The small details may be hard to see. Try uploading the original image or moving a little closer.');
    const hist = new Uint32Array(256);
    for (const val of data) hist[val]++;
    const percentile = (p) => { let sum = 0; for (let i = 0; i < hist.length; i++) { sum += hist[i]; if (sum >= p * data.length) return i; } return 255; };
    const high = percentile(.93), low = percentile(.01);
    if (high < 72) add('dark', 'unreadable', 'This photo is too dark to read. Try again in brighter light.');
    else if (high < 132 && percentile(.5) < 94) add('dark', 'partial', 'This page looks quite dark. Try taking the photo in brighter light.');
    if (high >= 72 && high - low < 19) add('low_contrast', 'unreadable', 'I can’t make out enough detail. Check that the whole page is in the frame without glare.');
    else if (high - low > 25) {
      let edges = 0, count = 0, sum = 0;
      const w = info.width;
      for (let y = 1; y < info.height - 1; y++) for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        if (Math.abs(data[i-1] - data[i+1]) + Math.abs(data[i-w] - data[i+w]) > 7) {
          edges++;
          const lap = 4*data[i] - data[i-1] - data[i+1] - data[i-w] - data[i+w];
          sum += lap*lap;
        }
        count++;
      }
      if (edges > count * .0005 && sum / edges < 47) add('blur', 'partial', 'The page looks fuzzy. Hold still and tap the page to focus before taking the photo.');
    }
    const buffer = await cleaned.resize({ width: 2000, height: 2000, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 87 }).toBuffer();
    return { page, buffer, width, height, smallImageReview, exifNormalized: (meta.orientation ?? 1) !== 1, issues };
  } catch (error) {
    if (error instanceof SafeError) throw error;
    throw new SafeError(415, `Photo ${page} couldn’t be opened. Choose a different JPG, PNG or WebP image under 32 megapixels.`);
  }
}
