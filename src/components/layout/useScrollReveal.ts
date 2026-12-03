import type { RefObject } from 'react';
import { useDisclosureEntrance, useEntrance, useViewportEntrance } from '../../animations';

export function useScrollReveal(shell: RefObject<HTMLDivElement | null>, revision: string) {
  useEntrance(shell, '.vz-page-heading .vz-heading-copy > *', revision);
  useDisclosureEntrance(shell, ':scope > .vz-popover-panel, :scope > .vz-sector-picker-panel', revision);
  useViewportEntrance(shell, [
    '.vz-module-stack > *',
    '.vz-page-content > .vz-module-card',
    '.vz-page-content > section > :is(div, article, dl)',
    '.vz-page-content .vit-inbox-pane',
    '.vz-page-content [data-scroll-reveal]',
  ].join(','), revision);
}
