// Slim welcome banner shown at the very top of the site on a visitor's first visit.
// To change the message: edit the text below. To turn it off: set `enabled` to false.
export const AD_SPLASH = {
  enabled: true,
  title: "Sell on MAK MART",
  text: "Reach all of Makerere. It is free to start.",
  button: "Join",
  to: "/vendor/signup",
  // Bump this to show the banner again to people who already closed it.
  version: "banner-1",
  // Routes where the banner is never shown.
  skipPrefixes: ["/admin", "/vendor", "/provider", "/dashboard"],
};