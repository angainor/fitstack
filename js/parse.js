// Format detection and dispatch.

import { parseFit } from './fit.js';
import { parseTcx } from './tcx.js';
import { parseGpx } from './gpx.js';
import { isZip, readZipDirectory, inflateZipEntry } from './zip.js';

function looksLikeXml(bytes) {
  let i = 0;
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) i = 3;
  while (i < bytes.length && (bytes[i] === 0x20 || bytes[i] === 0x09 || bytes[i] === 0x0a || bytes[i] === 0x0d)) {
    i += 1;
  }
  return bytes[i] === 0x3c; // <
}

function looksLikeFit(bytes) {
  return bytes.length > 12
    && bytes[8] === 0x2e && bytes[9] === 0x46
    && bytes[10] === 0x49 && bytes[11] === 0x54;
}

/**
 * Parse one file (or a zip containing several) into raw activity records.
 * @param {ArrayBuffer|Uint8Array} input
 * @param {string} fileName
 * @returns {Promise<Array>} parsed activities, each with `sourceName`
 */
export async function parseFileBuffer(input, fileName = 'activity') {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);

  if (isZip(bytes)) {
    const directory = readZipDirectory(bytes);
    const results = [];
    for (const entry of directory) {
      if (!/\.(fit|tcx|gpx)$/i.test(entry.name)) continue;
      const data = await inflateZipEntry(entry);
      const nested = await parseFileBuffer(data, entry.name);
      for (const activity of nested) {
        activity.sourceName = entry.name.split(/[\\/]/).pop();
        activity.archiveName = fileName;
        results.push(activity);
      }
    }
    if (!results.length) throw new Error('ZIP contains no .fit, .tcx or .gpx files');
    return results;
  }

  if (/\.fit$/i.test(fileName) || looksLikeFit(bytes)) {
    const activity = parseFit(bytes);
    activity.sourceName = fileName;
    return [activity];
  }

  if (/\.(tcx|gpx)$/i.test(fileName) || looksLikeXml(bytes)) {
    const text = new TextDecoder('utf-8').decode(bytes);
    if (/<TrainingCenterDatabase[\s>]/i.test(text)) {
      const activity = parseTcx(text, fileName);
      activity.sourceName = fileName;
      return [activity];
    }
    if (/<gpx[\s>]/i.test(text)) {
      const activity = parseGpx(text, fileName);
      activity.sourceName = fileName;
      return [activity];
    }
    if (/\.tcx$/i.test(fileName)) {
      const activity = parseTcx(text, fileName);
      activity.sourceName = fileName;
      return [activity];
    }
    if (/\.gpx$/i.test(fileName)) {
      const activity = parseGpx(text, fileName);
      activity.sourceName = fileName;
      return [activity];
    }
    throw new Error('Unrecognised XML activity format');
  }

  throw new Error('Unsupported file type (expected .fit, .tcx, .gpx or .zip)');
}
