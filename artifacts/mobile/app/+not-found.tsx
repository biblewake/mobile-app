import { Redirect } from "expo-router";

/** An unknown route opens Home (navigation contract §5): never an error screen. */
export default function NotFoundScreen() {
  return <Redirect href="/" />;
}
