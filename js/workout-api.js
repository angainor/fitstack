// Facade over the workout store. The store uses the local server API when it
// is available and browser localStorage otherwise, so callers do not need to
// know whether the app was opened from file:// or served by tools/serve.py.

import { getWorkoutStore } from './workout-store.js';

export async function fetchWorkoutTemplates() {
  const store = await getWorkoutStore();
  return store.listTemplates();
}

export async function fetchWorkoutAttachments() {
  const store = await getWorkoutStore();
  return store.getAttachments();
}

export async function loadWorkoutData() {
  const store = await getWorkoutStore();
  const [templates, attachments] = await Promise.all([
    store.listTemplates(),
    store.getAttachments(),
  ]);
  return { templates, attachments };
}

export async function saveWorkoutTemplate(template) {
  const store = await getWorkoutStore();
  return store.saveTemplate(template);
}

export async function deleteWorkoutTemplate(slug) {
  const store = await getWorkoutStore();
  return store.deleteTemplate(slug);
}

export async function saveWorkoutAttachment(activityKey, slug) {
  const store = await getWorkoutStore();
  return store.saveAttachment(activityKey, slug);
}

export async function getWorkoutStoreKind() {
  const store = await getWorkoutStore();
  return store.kind;
}

export async function exportWorkoutData() {
  const store = await getWorkoutStore();
  return store.exportData();
}

export async function importWorkoutData(payload) {
  const store = await getWorkoutStore();
  return store.importData(payload);
}
