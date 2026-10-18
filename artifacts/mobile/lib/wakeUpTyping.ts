export const WAKE_UP_PHRASES = [
  "I am fearfully and wonderfully made",
  "God's mercies are new every morning",
  "I walk by faith",
  "The Lord is my light",
  "I am more than a conqueror",
  "God has plans to prosper me",
  "I am rooted in God's love",
  "No weapon formed against me shall prosper",
  "I am called by God",
  "The joy of the Lord is my strength",
  "I am covered by the blood of Jesus",
  "God has not given me a spirit of fear",
  "I am a new creation",
  "The Lord orders my steps",
  "I am seated with Christ",
  "God is fighting for me",
  "I am God's righteousness",
  "The Lord is my rock",
  "I am chosen and dearly loved",
  "Greater is He in me",
  "God's word guides my steps",
  "I am an overcomer",
  "God's peace guards my heart",
  "I am favored by God",
  "This is the Lord's day",
  "God is in control",
  "I am blessed going in and out",
  "The Holy Spirit lives in me",
  "I am called according to God's purpose",
  "God's grace is sufficient for me",
] as const;

export function getRandomWakeUpPhrase(
  random: () => number = Math.random,
): string {
  const randomIndex = Math.floor(random() * WAKE_UP_PHRASES.length);
  const index = Math.max(
    0,
    Math.min(WAKE_UP_PHRASES.length - 1, randomIndex),
  );
  return WAKE_UP_PHRASES[index];
}
