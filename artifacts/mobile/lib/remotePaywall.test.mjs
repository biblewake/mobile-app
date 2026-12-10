import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { selectHardPaywallOffering, runOnDemandRemotePaywall, runRemotePaywallTransaction } from "./remotePaywall.ts";
import { createSerializedRevenueCatQueue } from "./revenuecatIdentity.ts";

test("hard paywall selects default even when current points elsewhere", () => {
  const target = { identifier: "default", availablePackages: [{ identifier: "$rc_monthly" }] };
  const other = { identifier: "experiment", availablePackages: [{}] };
  assert.equal(selectHardPaywallOffering({ current: other, all: { default: target, experiment: other } }), target);
});

test("missing or empty default offering fails closed without substituting current", () => {
  assert.equal(selectHardPaywallOffering(null), null);
  assert.equal(selectHardPaywallOffering({ current: { availablePackages: [{}] }, all: {} }), null);
  assert.equal(selectHardPaywallOffering({ all: { default: { availablePackages: [] } } }), null);
});

test("remote package list is not restricted to the old yearly/weekly toggle", () => {
  const target = { identifier: "default", availablePackages: [{ identifier: "$rc_monthly" }, { identifier: "custom" }] };
  assert.deepEqual(selectHardPaywallOffering({ all: { default: target } }).availablePackages, target.availablePackages);
});

test("native paywall uses remote options, protected presentation, and no unlock on dismissal", () => {
  const screen = fs.readFileSync(new URL("../app/paywall.tsx", import.meta.url), "utf8");
  assert.match(screen, /offering: selectedOffering,\s*displayCloseButton: false/);
  assert.match(screen, /await present.current/);
  assert.match(screen, /activeIdentity.current === billingIdentityKey/);
  assert.doesNotMatch(screen, /router\.|PaywallBottom|\$rc_annual|\$rc_weekly/);
  assert.match(screen, /result === "CANCELLED"/);
});

test("Settings offers a dismissible RevenueCat upgrade paywall to non-subscribers", () => {
  const settings = fs.readFileSync(new URL("../app/(tabs)/me/settings/index.tsx", import.meta.url), "utf8");
  assert.match(settings, /label="Upgrade to Premium"/);
  assert.match(settings, /!isSubscribed && !subscriptionLoading/);
  assert.doesNotMatch(settings, /if \(!canPresentPaywall\)/);
  assert.match(settings, /presentRemotePaywall\(\(offering\) =>\s*ui\.presentPaywall\(\{\s*offering,\s*displayCloseButton:\s*true/);
  assert.match(settings, /result === "ERROR" \|\| result === "NOT_PRESENTED"/);
});

function setup(result = "PURCHASED", info = { entitlements: { active: { premium: {} } } }) {
  const calls = [];
  let listener;
  const options = {
    client: {
      addCustomerInfoUpdateListener(value) { listener = value; calls.push("listen"); },
      removeCustomerInfoUpdateListener(value) { assert.equal(value, listener); calls.push("remove"); },
      async getCustomerInfo() { calls.push("fetch"); return info; },
    },
    async present() { listener(info); return result; },
    async verifyIdentity() { calls.push("verify"); },
    async saveCustomerInfo(value) { calls.push(["save", value]); },
    entitlement: "premium",
  };
  return { calls, options, info };
}

test("explicit upgrade prepares billing and identity before loading and presenting default", async () => {
  const { calls, options } = setup("CANCELLED");
  const order = [];
  const offering = { identifier: "default", availablePackages: [{}] };
  const result = await runOnDemandRemotePaywall({
    ...options,
    initialize: async () => { order.push("initialize"); return options.client; },
    prepareIdentity: async () => { order.push("identity"); },
    getOffering: async () => { order.push("offering"); return offering; },
    present: async (selected) => {
      assert.equal(selected, offering);
      order.push("present");
      return options.present();
    },
  });
  assert.equal(result, "CANCELLED");
  assert.deepEqual(order, ["initialize", "identity", "offering", "present"]);
  assert.ok(!calls.some(Array.isArray));
});

test("failed initialization never synchronizes identity or opens the paywall", async () => {
  const { options } = setup();
  await assert.rejects(runOnDemandRemotePaywall({
    ...options,
    initialize: async () => { throw new Error("initialization failed"); },
    prepareIdentity: async () => assert.fail("must not synchronize"),
    getOffering: async () => assert.fail("must not load offerings"),
    present: async () => assert.fail("must not present"),
  }), /initialization failed/);
});

test("missing default offering gives a configuration error without presenting", async () => {
  const { options } = setup();
  await assert.rejects(runOnDemandRemotePaywall({
    ...options,
    initialize: async () => options.client,
    prepareIdentity: async () => {},
    getOffering: async () => null,
    present: async () => assert.fail("must not present"),
  }), /default RevenueCat offering/);
});

for (const stage of ["identity", "offerings"]) {
  test(`${stage} network failure reaches the upgrade action without presenting`, async () => {
    const { options } = setup();
    await assert.rejects(runOnDemandRemotePaywall({
      ...options,
      initialize: async () => options.client,
      prepareIdentity: async () => {
        if (stage === "identity") throw new Error("Unable to connect for account synchronization");
      },
      getOffering: async () => { throw new Error("Unable to connect for offerings"); },
      present: async () => assert.fail("must not present"),
    }), /Unable to connect/);
  });
}

test("an account switch while loading offerings prevents presentation", async () => {
  const { calls, options } = setup();
  let switched = false;
  await assert.rejects(runOnDemandRemotePaywall({
    ...options,
    initialize: async () => options.client,
    prepareIdentity: async () => {},
    getOffering: async () => {
      switched = true;
      return { identifier: "default", availablePackages: [{}] };
    },
    verifyIdentity: async () => { if (switched) throw new Error("account changed"); },
    present: async () => assert.fail("must not present"),
  }), /account changed/);
  assert.ok(!calls.some(Array.isArray));
});

test("only a verified purchase or restore updates the account's displayed subscription", () => {
  const provider = fs.readFileSync(new URL("./revenuecat.tsx", import.meta.url), "utf8");
  assert.match(provider, /if \(result === "PURCHASED" \|\| result === "RESTORED"\) \{[\s\S]*?setVerifiedPaywallIdentityKey\(desiredIdentityKey\)/);
  assert.match(provider, /setVerifiedPaywallIdentityKey\(null\);\s*\}, \[desiredUserId\]/);
  // Behind the access switch (lib/access.ts): dormant while everything is free.
  assert.match(provider, /const billingEnabled = isBillingActive\(\) && shouldCheckSubscription\(/);
});

for (const result of ["PURCHASED", "RESTORED"]) {
  test(`${result} seeds authoritative native result without a receipt refetch`, async () => {
    const { calls, options, info } = setup(result);
    assert.equal(await runRemotePaywallTransaction(options), result);
    assert.ok(calls.some((call) => Array.isArray(call) && call[1] === info));
    assert.ok(!calls.includes("fetch"));
    assert.equal(calls.at(-1), "remove");
  });
}

for (const result of ["CANCELLED", "ERROR", "NOT_PRESENTED"]) {
  test(`${result} never grants access or seeds CustomerInfo`, async () => {
    const { calls, options } = setup(result);
    assert.equal(await runRemotePaywallTransaction(options), result);
    assert.ok(!calls.some(Array.isArray));
    assert.equal(calls.at(-1), "remove");
  });
}

test("restore without premium remains locked", async () => {
  const { options } = setup("RESTORED", { entitlements: { active: {} } });
  await assert.rejects(runRemotePaywallTransaction(options), /No active Bible Wake subscription/);
});

test("an account switch during the native paywall rejects the old result", async () => {
  const { calls, options } = setup();
  let switched = false;
  options.present = async () => { switched = true; return "PURCHASED"; };
  options.verifyIdentity = async () => { if (switched) throw new Error("account changed"); };
  await assert.rejects(runRemotePaywallTransaction(options), /account changed/);
  assert.ok(!calls.some(Array.isArray));
  assert.equal(calls.at(-1), "remove");
});

test("Android account synchronization waits until native paywall settles", async () => {
  const queue = createSerializedRevenueCatQueue();
  const { calls, options } = setup("CANCELLED");
  let finish;
  options.present = () => new Promise((resolve) => { finish = resolve; });
  const presentation = queue(() => runRemotePaywallTransaction(options));
  await new Promise((resolve) => setImmediate(resolve));
  const identitySwitch = queue(async () => { calls.push("switch-account"); });
  assert.ok(!calls.includes("switch-account"));
  finish("CANCELLED");
  await Promise.all([presentation, identitySwitch]);
  assert.ok(calls.indexOf("remove") < calls.indexOf("switch-account"));
});

test("a failed native presentation removes its listener", async () => {
  const { calls, options } = setup();
  options.present = async () => { throw new Error("native unavailable"); };
  await assert.rejects(runRemotePaywallTransaction(options), /native unavailable/);
  assert.equal(calls.at(-1), "remove");
});
