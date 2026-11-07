// The gallery shows one device at a time, so like is compared with like. Mobile is the default and
// needs nothing in the address; Desktop is `?device=desktop`, carried by every link inside the gallery.
// Plain functions with no library access, so client components can use them too.
export type Device = 'desktop' | 'mobile';

export const DEFAULT_DEVICE: Device = 'mobile';
export const DEVICES: Device[] = ['mobile', 'desktop'];

type SearchParams = Record<string, string | string[] | undefined> | URLSearchParams;

function read(params: SearchParams, name: string) {
  if (params instanceof URLSearchParams) return params.get(name) ?? undefined;
  const value = params[name];
  return Array.isArray(value) ? value[0] : value;
}

// The device the address names, or undefined when it names none (or something else).
export function namedDevice(params: SearchParams): Device | undefined {
  const device = read(params, 'device');
  return device === 'desktop' || device === 'mobile' ? device : undefined;
}

export function readDevice(params: SearchParams): Device {
  return namedDevice(params) ?? DEFAULT_DEVICE;
}

export function otherDevice(device: Device): Device {
  return device === 'mobile' ? 'desktop' : 'mobile';
}

// Puts the device into a query string: nothing for the default, `device=desktop` otherwise.
export function setDevice(params: URLSearchParams, device: Device) {
  if (device === DEFAULT_DEVICE) params.delete('device');
  else params.set('device', device);
  return params;
}

// A path with the device added, keeping any query and #anchor it already has.
export function withDevice(href: string, device: Device) {
  const [beforeHash, hash] = href.split('#');
  const [path, search = ''] = beforeHash.split('?');
  const query = setDevice(new URLSearchParams(search), device).toString();
  return `${path}${query ? `?${query}` : ''}${hash !== undefined ? `#${hash}` : ''}`;
}
