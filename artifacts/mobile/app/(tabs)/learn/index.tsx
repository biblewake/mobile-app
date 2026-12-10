/** Learn (`tabs.learn`): the current unit as a path of passages (BW-G2-07). */
import React from "react";

import { useCurrentBundle } from "@/features/learn/content";
import { UnitPath } from "@/features/learn/UnitPath";

export default function LearnScreen() {
  return <UnitPath bundle={useCurrentBundle()} />;
}
