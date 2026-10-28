import { isIP } from "node:net";

export function truncateIpAddress(ip: string): string | undefined {
	if (isIP(ip) === 4) {
		const octets = ip.split(".");
		return `${octets.slice(0, 3).join(".")}.0`;
	}
	if (isIP(ip) !== 6) return undefined;

	const address = ip.split("%", 1)[0]!;
	const [left = "", right = ""] = address.split("::");
	const leftGroups = left ? left.split(":") : [];
	let rightGroups = right ? right.split(":") : [];
	const lastGroup = rightGroups[rightGroups.length - 1];
	if (lastGroup?.includes(".")) {
		const octets = lastGroup.split(".").map(Number);
		const high = ((octets[0]! << 8) | octets[1]!).toString(16);
		const low = ((octets[2]! << 8) | octets[3]!).toString(16);
		rightGroups = [...rightGroups.slice(0, -1), high, low];
	}
	const groups = [
		...leftGroups,
		...Array(8 - leftGroups.length - rightGroups.length).fill("0"),
		...rightGroups,
	];
	return `${groups
		.slice(0, 3)
		.map((group) => Number.parseInt(group, 16).toString(16))
		.join(":")}:0:0:0:0:0`;
}
