import test from "node:test";
import assert from "node:assert/strict";
import { codeDigits, codeProblem, linkGuest, validEmail } from "./accountLink.ts";

const guest = { id: "guest", anonymous: true };
function phone({ current = guest, reply, refresh = async () => {} }) {
  const calls = [];
  return {
    calls,
    current: async () => current,
    link: async () => { calls.push("link"); return reply; },
    adopt: async () => { calls.push("adopt"); await refresh(); },
  };
}

test("linking keeps the same user", async () => {
  const p = phone({ reply: { userId: "guest", error: null } });
  assert.equal(await linkGuest(p), "linked");
  assert.deepEqual(p.calls, ["link", "adopt"]);
  const offlineAfter = phone({ reply: { userId: "guest", error: null }, refresh: async () => { throw new Error("offline"); } });
  assert.equal(await linkGuest(offlineAfter), "linked", "the server has linked it; the phone catches up");
});

test("a refused, taken or failed link changes nothing on the phone", async () => {
  const cases = [
    [{ code: "manual_linking_disabled", status: 404 }, "refused"],
    [{ code: "identity_already_exists", status: 422 }, "exists"],
    [{ code: "email_exists", status: 422 }, "exists"],
    [{ status: 0 }, "failed"],
    [{ code: "bad_jwt" }, "failed"],
  ];
  for (const [error, result] of cases) {
    const p = phone({ reply: { userId: null, error } });
    assert.equal(await linkGuest(p), result);
    assert.deepEqual(p.calls, ["link"], "the session is never touched");
  }
});

test("a server that signs in instead of linking can't switch the account silently", async () => {
  const p = phone({ reply: { userId: "someone-else", error: null } });
  assert.equal(await linkGuest(p), "refused");
  assert.deepEqual(p.calls, ["link"]);
});

test("only a guest can be linked", async () => {
  for (const current of [null, { id: "a", anonymous: false }]) {
    const p = phone({ current, reply: { userId: "a", error: null } });
    assert.equal(await linkGuest(p), "failed");
    assert.deepEqual(p.calls, []);
  }
});

test("codes and addresses", () => {
  assert.equal(codeDigits("Your code: 123 456."), "123456");
  assert.equal(codeDigits("1234567"), "123456");
  assert.ok(validEmail(" me@example.org "));
  assert.ok(!validEmail("me@example"));
  assert.equal(codeProblem({ code: "otp_expired" }), "code");
  assert.equal(codeProblem({ code: "otp_disabled" }), "noAccount");
  assert.equal(codeProblem({ code: "over_email_send_rate_limit" }), "wait");
  assert.equal(codeProblem({ status: 500 }), "generic");
});
