// OAuth client IDs are public identifiers. The web client secret stays in Supabase.
module.exports = ({ config }) => {
  const webClientId =
    process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim() ||
    "584114038158-rn8kr1kcv51p7babvrdfuvmlubuvecur.apps.googleusercontent.com";
  const iosClientId =
    process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID?.trim() ||
    "584114038158-7gaa2kfsg12327au7vcih3bikcal9hnt.apps.googleusercontent.com";
  const match = iosClientId?.match(/^([a-z0-9-]+)\.apps\.googleusercontent\.com$/i);
  if (!match) return config;

  return {
    ...config,
    extra: { ...config.extra, nativeGoogle: { webClientId, iosClientId } },
    plugins: [
      ...(config.plugins ?? []),
      [
        "@react-native-google-signin/google-signin",
        {
          iosUrlScheme: `com.googleusercontent.apps.${match[1]}`,
        },
      ],
    ],
  };
};
