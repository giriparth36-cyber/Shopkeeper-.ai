export type CoreTabId = 'pos' | 'scan' | 'stock' | 'khata' | 'profit';
export type ProTabId = 'batches' | 'purchases' | 'suppliers' | 'expenses' | 'gst' | 'team' | 'audit';
export type AppTabId = CoreTabId | ProTabId | 'settings';

export const CORE_TAB_IDS: CoreTabId[] = ['pos', 'scan', 'stock', 'khata', 'profit'];

export const PRO_TAB_IDS: ProTabId[] = [
  'batches',
  'purchases',
  'suppliers',
  'expenses',
  'gst',
  'team',
  'audit',
];

export function isProTab(tab: AppTabId): tab is ProTabId {
  return (PRO_TAB_IDS as string[]).includes(tab);
}
