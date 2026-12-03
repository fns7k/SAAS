import type { RefObject } from 'react';
import {
  useDisclosureEntrance, useEntrance, usePanelScrollMotion, usePanelTransition, useViewportEntrance,
} from '../../animations';

const panelRevealTargets = [
  '.vz-page-content > .vz-module-stack > *',
  '.vz-page-content > .vz-module-card',
  '.vz-page-content > section > :is(div, article, dl, form)',
  '.vz-page-content > section > :is(div, article, dl, form) > :is(article, div, dl, form)',
  '.vz-page-content .vz-module-card',
  '.vz-page-content .vz-module-empty',
  '.vz-page-content .vz-table-scroll',
  '.vz-page-content .vz-connection',
  '.vz-page-content .vit-inbox-pane',
  '.vz-page-content [data-scroll-reveal]',
].join(',');

export function useScrollReveal(shell: RefObject<HTMLDivElement | null>, revision: string) {
  usePanelTransition(shell, revision);
  usePanelScrollMotion(shell, revision);
  useEntrance(shell, '.vz-page-heading .vz-heading-copy > *', revision);
  useDisclosureEntrance(shell, ':scope > .vz-popover-panel, :scope > .vz-sector-picker-panel, :scope > form', revision);
  useViewportEntrance(shell, panelRevealTargets, revision);
}
