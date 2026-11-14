import type { ClientSessionStaticMethods } from "../types/clientSession.type.js";
import {
	CLIENT_SESSION_TTL_MS,
	createRefreshToken,
	hashRefreshToken,
	parseRefreshToken,
} from "../utils/clientSessionTokens.utils.js";

export type ClientRefreshResult =
	| {
			status: "rotated";
			session: {
				_id: string;
				userId: string;
				familyId: string;
			};
			refreshToken: string;
	  }
	| { status: "reused" | "invalid" };

export async function rotateClientRefreshToken(
	clientSessionModel: ClientSessionStaticMethods,
	input: {
		clientId: string;
		refreshToken: string;
		userAgent: string;
		ip: string;
	},
): Promise<ClientRefreshResult> {
	const parsedToken = parseRefreshToken(input.refreshToken);
	if (!parsedToken) return { status: "invalid" };

	const now = new Date();
	const nextRefreshToken = createRefreshToken(parsedToken.familyId);
	const nextExpiresAt = new Date(now.getTime() + CLIENT_SESSION_TTL_MS);
	const rotatedSession = await clientSessionModel
		.findOneAndUpdate(
			{
				clientId: input.clientId,
				familyId: parsedToken.familyId,
				refreshHash: parsedToken.hash,
				expiresAt: { $gt: now },
			},
			{
				$set: {
					refreshHash: hashRefreshToken(nextRefreshToken),
					expiresAt: nextExpiresAt,
					userAgent: input.userAgent.slice(0, 512),
					ip: input.ip.slice(0, 64),
				},
				$push: {
					usedRefreshHashes: { $each: [parsedToken.hash], $slice: -50 },
				},
			},
			{ new: true },
		)
		.select("_id userId familyId");

	if (rotatedSession) {
		return {
			status: "rotated",
			session: {
				_id: rotatedSession._id.toString(),
				userId: rotatedSession.userId.toString(),
				familyId: rotatedSession.familyId,
			},
			refreshToken: nextRefreshToken,
		};
	}

	const knownFamily = await clientSessionModel.findOne({
		clientId: input.clientId,
		familyId: parsedToken.familyId,
		expiresAt: { $gt: now },
	});
	if (!knownFamily) return { status: "invalid" };

	await clientSessionModel.deleteMany({
		clientId: input.clientId,
		familyId: parsedToken.familyId,
	});
	return { status: "reused" };
}
