// Garmin Training Center XML (TCX) parser.

import {
  parseXml, child, textOf, findAll, findFirst, numberOf,
} from './xml.js';

function sampleFromTrackpoint(trackpoint) {
  const timeText = textOf(child(trackpoint, 'Time'));
  const t = timeText ? Date.parse(timeText) : NaN;
  if (!Number.isFinite(t)) return null;

  const sample = { t };
  const position = child(trackpoint, 'Position');
  if (position) {
    const lat = numberOf(child(position, 'LatitudeDegrees'));
    const lon = numberOf(child(position, 'LongitudeDegrees'));
    if (lat !== null && lon !== null) {
      sample.lat = lat;
      sample.lon = lon;
    }
  }

  const alt = numberOf(child(trackpoint, 'AltitudeMeters'));
  if (alt !== null) sample.alt = alt;

  const dist = numberOf(child(trackpoint, 'DistanceMeters'));
  if (dist !== null) sample.dist = dist;

  const hrNode = child(trackpoint, 'HeartRateBpm') || child(trackpoint, 'HeartRate');
  if (hrNode) {
    const hr = numberOf(child(hrNode, 'Value')) ?? numberOf(hrNode);
    if (hr !== null) sample.hr = hr;
  }

  const cadence = numberOf(child(trackpoint, 'Cadence'));
  if (cadence !== null) sample.cad = cadence;

  // Garmin puts speed/power/run cadence in Extensions/TPX.
  const speed = numberOf(child(trackpoint, 'Speed')) ?? numberOf(findFirst(trackpoint, 'Speed'));
  if (speed !== null) sample.speed = speed;

  const power = numberOf(findFirst(trackpoint, 'Watts'));
  if (power !== null) sample.power = power;

  const runCadence = numberOf(findFirst(trackpoint, 'RunCadence'));
  if (runCadence !== null && sample.cad === undefined) sample.cad = runCadence;

  const temperature = numberOf(findFirst(trackpoint, 'Temperature'));
  if (temperature !== null) sample.temp = temperature;

  return sample;
}

/**
 * @param {string} text
 * @param {string} fileName
 */
export function parseTcx(text, fileName = 'activity.tcx') {
  const document = parseXml(text);
  const activities = findAll(document, 'Activity');
  if (!activities.length) throw new Error('TCX file contains no <Activity>');

  const samples = [];
  let sport = null;
  let name = null;
  let elapsed = 0;
  let distance = 0;
  let calories = 0;
  let hasTotals = false;

  for (const activity of activities) {
    if (!sport && activity.attrs.Sport) sport = activity.attrs.Sport;
    if (!name) {
      const notes = textOf(child(activity, 'Notes'));
      if (notes) name = notes;
    }

    for (const trackpoint of findAll(activity, 'Trackpoint')) {
      const sample = sampleFromTrackpoint(trackpoint);
      if (sample) samples.push(sample);
    }

    for (const lap of findAll(activity, 'Lap')) {
      const lapTime = numberOf(child(lap, 'TotalTimeSeconds'));
      const lapDistance = numberOf(child(lap, 'DistanceMeters'));
      const lapCalories = numberOf(child(lap, 'Calories'));
      if (lapTime !== null) {
        elapsed += lapTime;
        hasTotals = true;
      }
      if (lapDistance !== null) {
        distance += lapDistance;
        hasTotals = true;
      }
      if (lapCalories !== null) calories += lapCalories;
    }
  }

  return {
    format: 'tcx',
    samples,
    sessions: hasTotals ? [{
      startTime: samples.length ? samples[0].t : null,
      sport,
      elapsed: elapsed || null,
      distance: distance || null,
      calories: calories || null,
    }] : [],
    laps: [],
    name,
    sport,
    fileName,
    warnings: [],
  };
}
