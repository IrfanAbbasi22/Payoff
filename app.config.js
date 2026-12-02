/**
 * Extends app.json.
 * - PAYOFF_BASE_URL: path the web build is served from, e.g. "/Payoff" for
 *   https://<user>.github.io/Payoff/ (set by the Pages workflow).
 * - EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID: enables Google sign-in on iOS builds
 *   (its reversed form is registered as a URL scheme). Android needs no extra
 *   config beyond the OAuth client in Google Cloud. See docs/sync-setup.md.
 */
module.exports = ({ config }) => {
  const iosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
  const plugins = [...(config.plugins ?? [])];
  if (iosClientId) {
    const iosUrlScheme = `com.googleusercontent.apps.${iosClientId.replace('.apps.googleusercontent.com', '')}`;
    plugins.push(['@react-native-google-signin/google-signin', { iosUrlScheme }]);
  }
  return {
    ...config,
    plugins,
    experiments: {
      ...config.experiments,
      ...(process.env.PAYOFF_BASE_URL ? { baseUrl: process.env.PAYOFF_BASE_URL } : {}),
    },
  };
};
