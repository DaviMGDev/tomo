import { getTransport } from './api';

export function getAssetUrl(rootKey: string, relPath: string, rev?: string): string {
  return getTransport().getAssetUrl(rootKey, relPath, rev);
}
