/** Memorize (`tabs.memorize`, was Learn): the current unit as a path of passages (BW-G2-07, D-029). */
import React from "react";

import { useCurrentBundle } from "@/features/learn/content";
import { MemorizePath } from "@/features/memorize/MemorizePath";

export default function MemorizeScreen() {
  return <MemorizePath bundle={useCurrentBundle()} />;
}
