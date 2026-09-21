import test from "node:test";
import assert from "node:assert/strict";
import {
  createSerializedRevenueCatQueue,
  requireVerifiedRevenueCatIdentity,
  synchronizeRevenueCatIdentity,
} from "./revenuecatIdentity.ts";

function createClient({
  appUserId = "old-user",
  anonymous = false,
  logInResultId = null,
} = {}) {
  const calls = [];
  let currentUserId = appUserId;
  let isAnonymous = anonymous;
  return {
    calls,
    client: {
      async logIn(userId) {
        calls.push(["logIn", userId]);
        currentUserId = logInResultId ?? userId;
        isAnonymous = false;
        return { customerInfo: { owner: currentUserId } };
      },
      async logOut() {
        calls.push(["logOut"]);
        currentUserId = "generated-anonymous-id";
        isAnonymous = true;
        return { owner: currentUserId };
      },
      async getCustomerInfo() {
        calls.push(["getCustomerInfo"]);
        return { owner: currentUserId };
      },
      async getAppUserID() {
        calls.push(["getAppUserID"]);
        return currentUserId;
      },
      async isAnonymous() {
        calls.push(["isAnonymous"]);
        return isAnonymous;
      },
    },
  };
}

test("synchronizes and verifies a signed-in RevenueCat identity", async () => {
  const { client, calls } = createClient();
  const result = await synchronizeRevenueCatIdentity(client, "new-user");

  assert.equal(result.identityKey, "new-user");
  assert.deepEqual(result.customerInfo, { owner: "new-user" });
  assert.deepEqual(calls, [["logIn", "new-user"], ["getAppUserID"]]);
});

test("rejects mismatched native identity without returning CustomerInfo", async () => {
  const { client } = createClient({ logInResultId: "old-user" });

  await assert.rejects(
    synchronizeRevenueCatIdentity(client, "new-user"),
    /did not match/,
  );
});

test("logs out an identified SDK user before returning anonymous data", async () => {
  const { client, calls } = createClient();
  const result = await synchronizeRevenueCatIdentity(client, null);

  assert.equal(result.identityKey, "anonymous");
  assert.deepEqual(result.customerInfo, { owner: "generated-anonymous-id" });
  assert.deepEqual(calls, [["isAnonymous"], ["logOut"], ["isAnonymous"]]);
});

test("billing actions reject syncing, failed, and stale identities", () => {
  for (const identityStatus of ["syncing", "failed"]) {
    assert.throws(
      () =>
        requireVerifiedRevenueCatIdentity({
          identityStatus,
          activeIdentityKey: null,
          desiredUserId: "new-user",
        }),
      /not verified/,
    );
  }

  assert.throws(
    () =>
      requireVerifiedRevenueCatIdentity({
        identityStatus: "ready",
        activeIdentityKey: "old-user",
        desiredUserId: "new-user",
      }),
    /not verified/,
  );
});

test("billing actions allow only the verified current identity", () => {
  assert.equal(
    requireVerifiedRevenueCatIdentity({
      identityStatus: "ready",
      activeIdentityKey: "new-user",
      desiredUserId: "new-user",
    }),
    "new-user",
  );
});

test("account changes wait for an in-flight native billing operation", async () => {
  const enqueue = createSerializedRevenueCatQueue();
  const calls = [];
  let finishBilling;
  let signalBillingStarted;
  const billingGate = new Promise((resolve) => {
    finishBilling = resolve;
  });
  const billingStarted = new Promise((resolve) => {
    signalBillingStarted = resolve;
  });

  const billing = enqueue(async () => {
    calls.push("billing-start");
    signalBillingStarted();
    await billingGate;
    calls.push("billing-finish");
  });
  const identityChange = enqueue(async () => {
    calls.push("identity-change");
  });

  await billingStarted;
  assert.deepEqual(calls, ["billing-start"]);
  finishBilling();
  await Promise.all([billing, identityChange]);
  assert.deepEqual(calls, [
    "billing-start",
    "billing-finish",
    "identity-change",
  ]);
});

test("failed native operations do not block the next identity change", async () => {
  const enqueue = createSerializedRevenueCatQueue();
  await assert.rejects(
    enqueue(async () => {
      throw new Error("purchase failed");
    }),
    /purchase failed/,
  );
  await enqueue(async () => "identity-updated");
});
