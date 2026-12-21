// Replaced at build time (see vite.config.ts and Webresource/kit/vite.webresource.config.ts) with the
// version in Webresource/version.json, which every web resource build bumps.
declare const __APP_VERSION__: string | undefined;

export const APP_VERSION: string = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '';
