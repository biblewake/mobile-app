/** `journey` (navigation contract 2.0.0): the Journey by Scripture-active days (D-031), a push from Home. */
import React from "react";

import { useAuth } from "@/context/AuthContext";
import { JourneyScreen } from "@/features/journey/JourneyScreen";

export default function JourneyRoute() {
  // Never carry a selected discovery into a different account's Journey.
  const { user } = useAuth();
  return <JourneyScreen key={user?.id} />;
}
