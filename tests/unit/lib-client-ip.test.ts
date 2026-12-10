import { describe, expect, it } from "vitest";
import { clientIpFromForwardedFor, hashClientIp } from "@/server/lib/client-ip";

describe("clientIpFromForwardedFor", () => {
  it("trusts exactly the configured number of proxy hops", () => {
    expect(clientIpFromForwardedFor("1.1.1.1", 1)).toBe("1.1.1.1");
    // A client-sent fake entry on the left is ignored.
    expect(clientIpFromForwardedFor("6.6.6.6, 1.1.1.1", 1)).toBe("1.1.1.1");
    expect(clientIpFromForwardedFor("6.6.6.6, 1.1.1.1, 10.0.0.1", 2)).toBe("1.1.1.1");
    expect(clientIpFromForwardedFor("1.1.1.1", 2)).toBeNull();
    expect(clientIpFromForwardedFor(null, 1)).toBeNull();
    expect(clientIpFromForwardedFor("6.6.6.6, 1.1.1.1", 0)).toBe("1.1.1.1");
  });

  it("hashes with the salt", () => {
    expect(hashClientIp("1.1.1.1", "salt-a")).not.toBe(hashClientIp("1.1.1.1", "salt-b"));
    expect(hashClientIp("1.1.1.1", "salt-a")).toMatch(/^[0-9a-f]{64}$/);
  });
});
