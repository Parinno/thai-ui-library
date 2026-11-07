'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { DEVICES, type Device } from '@/lib/device-mode';
import { viewportLabel } from '@/lib/words';

// A segmented control with two options that filters the Screens below it: Desktop or Mobile.
// A radio group, so it is one tab stop and the arrow keys move between the options (Home and End jump
// to the first and last). Choosing an option goes to the same page at that size.
export default function DeviceSwitch({ current, hrefs }: { current: Device; hrefs: Record<Device, string> }) {
  const router = useRouter();
  const [chosen, setChosen] = useState(current);
  const [shownFor, setShownFor] = useState(current);
  const buttons = useRef<Record<string, HTMLButtonElement | null>>({});

  // The address is the truth: when the page arrives at another size (Back, a link), follow it.
  if (shownFor !== current) {
    setShownFor(current);
    setChosen(current);
  }

  function choose(device: Device) {
    setChosen(device);
    buttons.current[device]?.focus();
    router.replace(hrefs[device], { scroll: false });
  }

  function onKeyDown(event: React.KeyboardEvent) {
    const index = DEVICES.indexOf(chosen);
    const last = DEVICES.length - 1;
    const target = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? DEVICES[index === last ? 0 : index + 1]
      : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? DEVICES[index === 0 ? last : index - 1]
      : event.key === 'Home' ? DEVICES[0]
      : event.key === 'End' ? DEVICES[last]
      : null;
    if (!target) return;
    event.preventDefault();
    choose(target);
  }

  return (
    <div role="radiogroup" aria-label="Screen size" className="segmented" onKeyDown={onKeyDown}>
      {DEVICES.map((device) => (
        <button
          key={device}
          ref={(element) => { buttons.current[device] = element; }}
          type="button"
          role="radio"
          aria-checked={device === chosen}
          tabIndex={device === chosen ? 0 : -1}
          onClick={() => choose(device)}
        >
          {viewportLabel[device]}
        </button>
      ))}
    </div>
  );
}
