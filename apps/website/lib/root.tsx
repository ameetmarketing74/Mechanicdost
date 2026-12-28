import type { Metadata, Viewport } from 'next';
import { isLive, SITE } from './site';

export const rootMetadata: Metadata = { metadataBase: new URL(SITE.url), robots: isLive ? undefined : { index: false, follow: false } };
export const rootViewport: Viewport = { themeColor: '#07573A' };
