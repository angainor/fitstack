import { sportLabel, titleCaseWords } from './model.js';

export function isMultisportActivity(activity) {
  if (activity?.sport) return activity.sport === 'multisport';
  const sports = new Set(
    (activity?.segments || [])
      .filter((segment) => !segment.isTransition)
      .map((segment) => segment.sport)
      .filter(Boolean),
  );
  return sports.size > 1;
}

export function isOpenWaterActivity(activity) {
  if (activity?.sport !== 'swimming') return false;
  const subSport = activity.session?.subSport
    ?? activity.summary?.session?.subSport;
  if (Number(subSport) === 18) return true;
  return Boolean(
    activity.summary?.swimSummary?.isOpenWater
    || activity.swimSummary?.isOpenWater,
  );
}

export function isIndoorCyclingActivity(activity) {
  if (activity?.sport === 'indoor_cycling') return true;
  if (activity?.sport !== 'cycling') return false;
  const subSport = activity.session?.subSport
    ?? activity.summary?.session?.subSport;
  return Number(subSport) === 5 || Number(subSport) === 6;
}

export function isTrailRunningActivity(activity) {
  if (activity?.sport === 'trail_running') return true;
  if (activity?.sport !== 'running') return false;
  const subSport = activity.session?.subSport
    ?? activity.summary?.session?.subSport;
  return Number(subSport) === 3;
}

export function activityTypeKey(activity) {
  if (isMultisportActivity(activity)) return 'multisport';
  if (isOpenWaterActivity(activity)) return 'swimming:open-water';
  if (isIndoorCyclingActivity(activity)) return 'cycling:indoor';
  if (isTrailRunningActivity(activity)) return 'running:trail';
  return activity?.sport || 'unknown';
}

export function activityTypeLabel(activity) {
  if (isMultisportActivity(activity)) return 'Multisport';
  if (isOpenWaterActivity(activity)) return 'Open Water Swimming';
  if (isIndoorCyclingActivity(activity)) return 'Indoor Cycling';
  if (isTrailRunningActivity(activity)) return 'Trail Running';
  if (activity?.sportLabel) return titleCaseWords(activity.sportLabel);
  return activity?.sport ? sportLabel(activity.sport) : 'Unknown';
}

const GENERIC_SPORT_TYPE = /^sport[ _]\d+$/i;

export function isGenericActivityType(activity) {
  return GENERIC_SPORT_TYPE.test(activityTypeKey(activity))
    || GENERIC_SPORT_TYPE.test(activityTypeLabel(activity));
}
