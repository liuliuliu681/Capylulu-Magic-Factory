declare const __WORKSHOP_ASSETS__: Record<string, string> | undefined;
const assets = __WORKSHOP_ASSETS__;

export function releaseAsset(url: string): string {
  return assets?.[url] ?? url;
}
