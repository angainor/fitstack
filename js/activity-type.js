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

export function activityTypeKey(activity) {
  if (isOpenWaterActivity(activity)) return 'swimming:open-water';
  if (isIndoorCyclingActivity(activity)) return 'cycling:indoor';
  return activity?.sport || 'unknown';
}

export function activityTypeLabel(activity) {
  if (isOpenWaterActivity(activity)) return 'Open water swimming';
  if (isIndoorCyclingActivity(activity)) return 'Indoor cycling';
  return activity?.sportLabel || activity?.sport || 'Unknown';
}
