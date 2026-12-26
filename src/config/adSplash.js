// Full-screen ad shown when someone opens the site.
// To swap the ad: replace public/ads/campaign-ad.jpg (or point `image` elsewhere).
// To turn it off: set `enabled` to false.
export const AD_SPLASH = {
  enabled: true,
  image: "/ads/campaign-ad.jpg",
  alt: "Post your candidacy on MAK MART. Guild President, GRCs, College Representatives and Hall Chairpersons can post. makmart.online",
  // Bump this to show a new ad to people who already closed the old one.
  version: "campaign-1",
  // Routes where the ad is never shown.
  skipPrefixes: ["/admin"],
};
