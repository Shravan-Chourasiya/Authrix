import type { NextFunction, Request, RequestHandler, Response } from "express";
import { standardResponse } from "../../../utils/apiResponse.utils.js";
import type {
	TenantStore,
	TenantStoreResolver,
} from "../types/tenantStore.type.js";

type RequestWithApiOwner = Request & { apiOwnerId?: string };
type TenantStoreHandler = (
	req: Request,
	res: Response,
	next: NextFunction,
	store: TenantStore,
) => unknown;

export function withTenantStore(
	resolveStore: TenantStoreResolver,
	handler: TenantStoreHandler,
): RequestHandler {
	return async (req, res, next) => {
		const clientId = (req as RequestWithApiOwner).apiOwnerId;
		if (!clientId) {
			return res.status(401).json(standardResponse(false, "Invalid API key"));
		}
		try {
			const store = await resolveStore(clientId);
			return await handler(req, res, next, store);
		} catch (error) {
			return next(error);
		}
	};
}
