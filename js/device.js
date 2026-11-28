const GARMIN_PRODUCTS = {
  3113: 'Forerunner 945',
};

const OTHER_MANUFACTURERS = {
  13: 'Dynastream OEM',
  15: 'Dynastream',
  89: 'Tacx',
  263: 'Favero',
};

export function deviceLabel(fileId) {
  if (!fileId) return '—';
  const product = GARMIN_PRODUCTS[fileId.product];
  if (product) return product;
  if (fileId.manufacturer === 1) {
    return fileId.product ? `Device ${fileId.product}` : '—';
  }
  const manufacturer = OTHER_MANUFACTURERS[fileId.manufacturer];
  if (manufacturer) {
    return fileId.product ? `${manufacturer} ${fileId.product}` : manufacturer;
  }
  return 'Unknown device';
}
