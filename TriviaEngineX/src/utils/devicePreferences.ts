interface DeviceProfile {
  deviceMemory?: number;
  hardwareConcurrency?: number;
  connection?: { saveData?: boolean; effectiveType?: string };
}
export function isLowResourceDevice(profile: DeviceProfile = navigator as DeviceProfile): boolean {
  return Boolean((profile.deviceMemory && profile.deviceMemory <= 2) || (profile.hardwareConcurrency && profile.hardwareConcurrency <= 2) || profile.connection?.saveData || /^(slow-2g|2g|3g)$/.test(profile.connection?.effectiveType ?? ''));
}
export function loadOptionalFonts() {
  if (isLowResourceDevice()) return;
  const link = document.getElementById('web-fonts') as HTMLLinkElement | null;
  if (!link?.dataset.href || link.hasAttribute('href')) return;
  link.addEventListener('load', () => { link.media = 'all'; }, { once:true });
  link.href = link.dataset.href;
}
