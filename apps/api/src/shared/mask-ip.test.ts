import { describe, expect, it } from "vitest";
import { maskIp } from "./mask-ip.js";

describe("maskIp", () => {
	it.each([
		["170.231.187.42", "170.231.187.x"],
		["::ffff:170.231.187.42", "170.231.187.x"],
		["::FFFF:10.0.0.1", "10.0.0.x"],
		["2001:0db8:85a3:0000:0000:8a2e:0370:7334", "2001:db8:85a3:0::/64"],
		["2001:db8::1", "2001:db8:0:0::/64"],
		["2001:db8:1:2:3::", "2001:db8:1:2::/64"],
		["::1", "0:0:0:0::/64"],
		["lixo", "oculto"],
	])("%s → %s", (ip, masked) => {
		expect(maskIp(ip)).toBe(masked);
	});
});
