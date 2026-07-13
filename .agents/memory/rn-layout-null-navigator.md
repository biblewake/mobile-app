---
name: RN layout null navigator trap
description: Returning null (or any early return before <Stack>) from an Expo Router root layout unmounts the Stack — this resets all child component state and breaks router.replace().
---

# Expo Router: the Stack must ALWAYS stay mounted

## The rule
In an Expo Router `_layout.tsx`, the Stack (or Tabs) navigator MUST stay
mounted once it has ever rendered. Two failure modes from unmounting:

1. **Black screen** — `router.replace()` fires but nothing renders the destination.
2. **State reset** — child components (e.g. Paywall with internal `page` state)
   remount fresh, losing navigation position even though the route is the same.

**Why:** Expo Router routes render INSIDE the navigator. No navigator → no render
context. Child `useState` lives in the component tree — unmounting destroys it.

## Safe early return (before first Stack render)
```ts
// SAFE — only fires before AsyncStorage resolves (~100 ms on cold launch)
if (onboardingComplete === null) return null;
```
Safe because no redirect fires and no child state exists yet.

## Unsafe guards (cause black screen or state reset)
```ts
// WRONG — all of these unmount the Stack while active child state exists
if (onboardingComplete === false) return null;
if (isAnonymous) return null;
if (!isSubscribed) return null;
if (subscriptionLoading) return <ActivityIndicator />;  // ← also wrong!
```
Even a spinner returned *before* the Stack unmounts child components.

## Correct pattern: overlay on top of the Stack
```tsx
if (onboardingComplete === null) return null;  // only safe early return

return (
  <View style={{ flex: 1 }}>
    <Stack screenOptions={{ headerShown: false }}>
      {/* screens */}
    </Stack>
    {showSpinner && (
      <View style={{
        position: "absolute", top: 0, left: 0, right: 0, bottom: 0,
        backgroundColor: "#fff", alignItems: "center", justifyContent: "center",
      }}>
        <ActivityIndicator size="large" />
      </View>
    )}
  </View>
);
```

**Why:** Stack stays mounted. Spinner overlays it. Child state (e.g. Paywall
`page`) survives any mid-session loading blip.

## How `subscriptionLoading` can go true mid-session
If Supabase fires a brief null-session event during a token refresh (e.g. after
the Apple IAP sheet is dismissed and `startAutoRefresh()` is called), the
`user` id momentarily becomes null, `queryClient.clear()` wipes the RC cache,
and queries re-enter `pending` state → `subscriptionLoading = true`. With an
early-return spinner this unmounts the Stack → Paywall resets to Page A.
The overlay pattern is immune to this cycle.
