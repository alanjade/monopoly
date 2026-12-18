/** The AdSense publisher id (ca-pub-...), or '' when ads are not set up. Not for the Wi-Fi hosted copy, which is not the registered site. */
export const adsenseClient = (): string => {
  const c = (process.env.NEXT_PUBLIC_ADSENSE_CLIENT ?? '').trim();
  return /^ca-pub-\d{8,20}$/.test(c) && process.env.NEXT_PUBLIC_STATIC_EXPORT !== '1' ? c : '';
};
