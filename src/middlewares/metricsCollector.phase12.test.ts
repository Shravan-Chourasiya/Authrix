import assert from "node:assert/strict";
import test from "node:test";
import { truncateIpAddress } from "../utils/ipPrivacy.utils.js";

test("metrics IP truncation masks IPv4 host bits and IPv6's last 80 bits", () => {
	assert.equal(truncateIpAddress("192.0.2.147"), "192.0.2.0");
	assert.equal(
		truncateIpAddress("2001:db8:abcd:1234:5678:9abc:def0:1234"),
		"2001:db8:abcd:0:0:0:0:0",
	);
	assert.equal(truncateIpAddress("2001:db8::1"), "2001:db8:0:0:0:0:0:0");
	assert.equal(truncateIpAddress("not-an-ip"), undefined);
});
