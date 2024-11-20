import type { NextFunction, Request, Response } from "express";
import type { ClientSession } from "mongoose";
import * as z from "zod";
import type { buySubscriptionSchema } from "../../../libs/zod/subscription.zodschema.js";
import { config } from "../../../configs/app.config.js";
import {
	createRazorpayOrder,
	verifyRazorpaySignature,
	verifyRazorpayWebhookSignature,
	razorpayInstance,
} from "../../../services/razorpay.service.js";
import {
	SUBSCRIPTION_PLANS,
	SUBSCRIPTION_CONSTANTS,
	addCalendarMonths,
} from "../../../constants.js";
import { standardResponse } from "../../../utils/apiResponse.utils.js";
import type {
	SubscriptionDocument as _SubscriptionDocument,
	SubscriptionStaticMethods,
} from "../../../types/mongoModels/subscription.type.js";
import type {
	UserDocument as _UserDocument,
	UserStaticMethods,
} from "../../../types/mongoModels/user.type.js";
import type {
	PaymentOrderDocument,
	PaymentOrderModel,
} from "../../../types/mongoModels/paymentOrder.type.js";
import { logger } from "../../../utils/logger.utils.js";
import type { RequestWithUser } from "../utils/authcontroller.utils.js";

// ─── helpers ────────────────────────────────────────────────────────────────

function getOrderAmountPaise(
	order: Pick<PaymentOrderDocument, "amountPaise" | "amountRs">,
): number | null {
	if (
		typeof order.amountPaise === "number" &&
		Number.isSafeInteger(order.amountPaise) &&
		order.amountPaise >= 0
	) {
		return order.amountPaise;
	}
	if (
		typeof order.amountRs === "number" &&
		Number.isFinite(order.amountRs) &&
		order.amountRs >= 0
	) {
		// Created orders from the earlier schema stored the amount in rupees.
		return Math.round(order.amountRs * 100);
	}
	return null;
}

/** Apply a verified payment to the subscription and user records. */
async function applySubscription(
	userId: string,
	plan: "Free" | "Basic" | "Pro",
	durationMonths: number,
	amountRs: number,
	razorpayOrderId: string,
	razorpayPaymentId: string,
	paymentMethod: string,
	userModel: UserStaticMethods,
	subscriptionModel: SubscriptionStaticMethods,
	session: ClientSession,
): Promise<void> {
	const endDate = addCalendarMonths(new Date(), durationMonths);
	const txEntry = {
		razorpayOrderId,
		razorpayPaymentId,
		amount: amountRs,
		date: new Date(),
		paymentMethod,
		paymentStatus: "Completed" as const,
	};

	const existing = await subscriptionModel.findOne({ userId }).session(session);
	if (existing) {
		await existing.updateOne(
			{
				$set: {
					subscriptionType: plan,
					subscriptionStatus: "Active",
					subscriptionEndDate: endDate,
					subscriptionAmount: amountRs,
					subscriptionDurationMonths: durationMonths,
					paymentStatus: "Completed",
					paymentMethod,
					lastSubscribedAt: new Date(),
					razorpayOrderId,
				},
				$push: { transactionHistory: txEntry },
			},
			{ session },
		);
	} else {
		await subscriptionModel.create(
			[
				{
					userId,
					subscriptionType: plan,
					subscriptionStatus: "Active",
					subscriptionEndDate: endDate,
					subscriptionAmount: amountRs,
					subscriptionDurationMonths: durationMonths,
					autoRenew: false,
					paymentStatus: "Completed",
					paymentMethod,
					lastSubscribedAt: new Date(),
					razorpayOrderId,
					transactionHistory: [txEntry],
				},
			],
			{ session },
		);
	}

	await userModel.findByIdAndUpdate(
		userId,
		{
			subscriptionType: plan,
			subscriptionExpiryDate: endDate,
		},
		{ session },
	);
}

async function applySubscriptionTransaction(
	userId: string,
	plan: "Free" | "Basic" | "Pro",
	durationMonths: number,
	amountRs: number,
	razorpayOrderId: string,
	razorpayPaymentId: string,
	paymentMethod: string,
	userModel: UserStaticMethods,
	subscriptionModel: SubscriptionStaticMethods,
): Promise<void> {
	const session = await subscriptionModel.startSession();
	try {
		await session.withTransaction(() =>
			applySubscription(
				userId,
				plan,
				durationMonths,
				amountRs,
				razorpayOrderId,
				razorpayPaymentId,
				paymentMethod,
				userModel,
				subscriptionModel,
				session,
			),
		);
	} finally {
		await session.endSession();
	}
}

async function applyVerifiedPayment(
	input: {
		orderId: string;
		userId: string;
		paymentId: string;
		plan: "Free" | "Basic" | "Pro";
		durationMonths: number;
		amountPaise: number;
		paymentMethod: string;
	},
	userModel: UserStaticMethods,
	subscriptionModel: SubscriptionStaticMethods,
	paymentOrderModel: PaymentOrderModel,
): Promise<PaymentOrderDocument | null> {
	const session = await paymentOrderModel.startSession();
	let paidOrder: PaymentOrderDocument | null = null;
	try {
		await session.withTransaction(async () => {
			paidOrder = await paymentOrderModel.findOneAndUpdate(
				{ orderId: input.orderId, userId: input.userId, status: "Created" },
				{
					$set: {
						status: "Paid",
						paymentId: input.paymentId,
						amountPaise: input.amountPaise,
						paidAt: new Date(),
					},
				},
				{ new: true, session },
			);
			if (!paidOrder) return;

			await applySubscription(
				input.userId,
				input.plan,
				input.durationMonths,
				input.amountPaise / 100,
				input.orderId,
				input.paymentId,
				input.paymentMethod,
				userModel,
				subscriptionModel,
				session,
			);
		});
		return paidOrder;
	} finally {
		await session.endSession();
	}
}

// ─── free plan ──────────────────────────────────────────────────────────────

const freePlanBuyController = async (
	userId: string,
	res: Response,
	userModel: UserStaticMethods,
	subscriptionModel: SubscriptionStaticMethods,
) => {
	const existing = await subscriptionModel.findOne({ userId });
	if (
		existing?.subscriptionStatus === "Active" &&
		new Date() < existing.subscriptionEndDate
	) {
		const msg =
			existing.subscriptionType === "Free"
				? "You already have an active Free subscription"
				: "You already have an active paid subscription. Cannot downgrade to Free while active.";
		return res.status(400).json(standardResponse(false, msg));
	}

	const freeOrderId = `free_${userId}_${Date.now()}`;
	// Duration for free plan is always server-decided (12 months)
	await applySubscriptionTransaction(
		userId,
		"Free",
		SUBSCRIPTION_PLANS.Free.duration,
		0,
		freeOrderId,
		"",
		"free",
		userModel,
		subscriptionModel,
	);

	const updated = await subscriptionModel.findOne({ userId });
	return res
		.status(200)
		.json(
			standardResponse(
				true,
				"Free subscription activated successfully",
				updated,
			),
		);
};

// ─── buy (create order) ─────────────────────────────────────────────────────

export const buySubscriptionController = async (
	req: RequestWithUser,
	res: Response,
	next: NextFunction,
	userModel: UserStaticMethods,
	subscriptionModel: SubscriptionStaticMethods,
	paymentOrderModel: PaymentOrderModel,
) => {
	try {
		const { subscriptionPlanDetails }: z.infer<typeof buySubscriptionSchema> =
			req.body;

		// AUTH-L4: use req.userID set by middleware, not re-verify the cookie
		const userId = req.userID;
		if (!userId) {
			return res.status(401).json(standardResponse(false, "Unauthorized"));
		}

		const userData = await userModel.findById(userId);
		if (!userData) {
			return res.status(404).json(standardResponse(false, "User not found"));
		}

		if (subscriptionPlanDetails.planName === "Free") {
			return await freePlanBuyController(
				userId,
				res,
				userModel,
				subscriptionModel,
			);
		}

		const expectedPlan = SUBSCRIPTION_PLANS[subscriptionPlanDetails.planName];
		if (!expectedPlan) {
			return res
				.status(400)
				.json(standardResponse(false, "Invalid subscription plan"));
		}

		// Zod already validates price/duration; double-check server-side
		if (
			subscriptionPlanDetails.price !== expectedPlan.price ||
			subscriptionPlanDetails.duration !== expectedPlan.duration
		) {
			return res
				.status(400)
				.json(
					standardResponse(
						false,
						"Price or duration does not match the selected plan",
					),
				);
		}

		const existing = await subscriptionModel.findOne({ userId });
		const isActive =
			existing?.subscriptionStatus === "Active" &&
			new Date() < existing.subscriptionEndDate;
		const isUpgrade = existing?.comparePlans(subscriptionPlanDetails.planName);
		const isSamePlan =
			existing?.subscriptionType === subscriptionPlanDetails.planName;

		if (isActive && !isUpgrade) {
			return res
				.status(400)
				.json(
					standardResponse(
						false,
						isSamePlan
							? "You already have an active subscription for this plan"
							: "Cannot downgrade while subscription is active",
					),
				);
		}

		// PAY-M1: create a PaymentOrder record — do NOT touch the live subscription
		const razorpayOrder = await createRazorpayOrder(
			subscriptionPlanDetails.price,
			SUBSCRIPTION_CONSTANTS.CURRENCY,
			`receipt_${userId}_${Date.now()}`,
		);
		if (!razorpayOrder) {
			return res
				.status(500)
				.json(standardResponse(false, "Failed to create Razorpay order"));
		}

		await paymentOrderModel.create({
			orderId: razorpayOrder.id,
			userId,
			plan: subscriptionPlanDetails.planName,
			durationMonths: subscriptionPlanDetails.duration,
			amountPaise: expectedPlan.price * 100,
			status: "Created",
		});

		return res
			.status(200)
			.json(
				standardResponse(true, "Order created successfully", { razorpayOrder }),
			);
	} catch (error) {
		next(error);
	}
};

// ─── verify payment ─────────────────────────────────────────────────────────

export const verifySubscriptionPayment = async (
	req: RequestWithUser,
	res: Response,
	next: NextFunction,
	userModel: UserStaticMethods,
	subscriptionModel: SubscriptionStaticMethods,
	paymentOrderModel: PaymentOrderModel,
) => {
	try {
		const body: unknown = req.body;
		if (!body || typeof body !== "object" || Array.isArray(body)) {
			return res
				.status(400)
				.json(
					standardResponse(
						false,
						"Missing required payment verification fields",
					),
				);
		}
		const { razorpayOrderId, razorpayPaymentId, razorpaySignature } = body as {
			razorpayOrderId?: unknown;
			razorpayPaymentId?: unknown;
			razorpaySignature?: unknown;
		};

		const ORDER_ID_RE = /^order_[A-Za-z0-9]{14,}$/;
		const PAYMENT_ID_RE = /^pay_[A-Za-z0-9]{14,}$/;
		const SIGNATURE_RE = /^[a-f0-9]{64}$/;

		if (
			typeof razorpayOrderId !== "string" ||
			typeof razorpayPaymentId !== "string" ||
			typeof razorpaySignature !== "string" ||
			!ORDER_ID_RE.test(razorpayOrderId) ||
			!PAYMENT_ID_RE.test(razorpayPaymentId) ||
			!SIGNATURE_RE.test(razorpaySignature)
		) {
			return res
				.status(400)
				.json(standardResponse(false, "Invalid payment field format"));
		}

		// AUTH-L4: use req.userID set by middleware
		const userId = req.userID;
		if (!userId) {
			return res.status(401).json(standardResponse(false, "Unauthorized"));
		}

		// PAY-L1: timingSafeEqual is now inside verifyRazorpaySignature
		const isValid = verifyRazorpaySignature(
			razorpayOrderId,
			razorpayPaymentId,
			razorpaySignature,
		);
		if (!isValid) {
			return res
				.status(400)
				.json(standardResponse(false, "Invalid payment signature"));
		}

		// Check ownership before asking Razorpay for the payment details.
		const pendingOrder = await paymentOrderModel.findOne({
			orderId: razorpayOrderId,
			userId,
			status: "Created",
		});
		if (!pendingOrder) {
			return res
				.status(409)
				.json(
					standardResponse(
						false,
						"Payment already processed or order not found",
					),
				);
		}
		const expectedAmountPaise = getOrderAmountPaise(pendingOrder);
		if (expectedAmountPaise === null) {
			logger.error("[payments] Pending order has an invalid amount", {
				orderId: razorpayOrderId,
			});
			return res
				.status(409)
				.json(standardResponse(false, "Payment order cannot be verified"));
		}

		// Server-side confirmation: fetch the payment from Razorpay and verify
		// amount + status + orderId before applying the subscription.
		let rzpPayment: Record<string, unknown>;
		try {
			rzpPayment = (await razorpayInstance.payments.fetch(
				razorpayPaymentId,
			)) as unknown as Record<string, unknown>;
		} catch (error) {
			logger.warn("[payments] Razorpay payment lookup failed", {
				orderId: razorpayOrderId,
				error,
			});
			return res
				.status(502)
				.json(
					standardResponse(false, "Could not confirm payment with Razorpay"),
				);
		}

		if (
			(rzpPayment["status"] !== "captured" &&
				rzpPayment["status"] !== "authorized") ||
			rzpPayment["order_id"] !== razorpayOrderId ||
			rzpPayment["amount"] !== expectedAmountPaise ||
			typeof rzpPayment["method"] !== "string"
		) {
			return res
				.status(400)
				.json(
					standardResponse(false, "Payment details do not match the order"),
				);
		}

		const user = await userModel.findById(userId);
		if (!user) {
			return res.status(404).json(standardResponse(false, "User not found"));
		}

		// Consume the order and update both subscription records atomically.
		const paymentMethod = rzpPayment["method"];
		const order = await applyVerifiedPayment(
			{
				orderId: razorpayOrderId,
				userId,
				paymentId: razorpayPaymentId,
				plan: pendingOrder.plan,
				durationMonths: pendingOrder.durationMonths,
				amountPaise: expectedAmountPaise,
				paymentMethod,
			},
			userModel,
			subscriptionModel,
			paymentOrderModel,
		);
		if (!order) {
			return res
				.status(409)
				.json(standardResponse(false, "Payment already processed"));
		}

		return res.json(standardResponse(true, "Payment verified successfully"));
	} catch (error) {
		next(error);
	}
};

// ─── webhook ────────────────────────────────────────────────────────────────

export const razorpayWebhookHandler = async (
	req: Request,
	res: Response,
	next: NextFunction,
	userModel: UserStaticMethods,
	subscriptionModel: SubscriptionStaticMethods,
	paymentOrderModel: PaymentOrderModel,
) => {
	try {
		const signature = req.get("x-razorpay-signature");
		if (!signature) {
			return res
				.status(401)
				.json(standardResponse(false, "Missing webhook signature"));
		}

		// PAY-M2: req.body is a raw Buffer (express.raw applied in the router)
		const rawBody = req.body as Buffer;
		if (!Buffer.isBuffer(rawBody)) {
			return res.status(400).json(standardResponse(false, "Invalid body"));
		}

		const isValid = verifyRazorpayWebhookSignature(
			rawBody,
			signature,
			config.RAZORPAY_WEBHOOK_SECRET,
		);
		if (!isValid) {
			return res
				.status(401)
				.json(standardResponse(false, "Invalid webhook signature"));
		}

		let event: {
			event: string;
			payload?: { payment?: { entity?: Record<string, unknown> } };
		};
		try {
			event = JSON.parse(rawBody.toString("utf8")) as {
				event: string;
				payload?: {
					payment?: {
						entity?: Record<string, unknown>;
					};
				};
			};
		} catch {
			return res
				.status(400)
				.json(standardResponse(false, "Invalid webhook payload"));
		}
		if (
			!event ||
			typeof event !== "object" ||
			typeof event.event !== "string"
		) {
			return res
				.status(400)
				.json(standardResponse(false, "Invalid webhook payload"));
		}

		if (event.event === "payment.captured") {
			const entity = event.payload?.payment?.entity;
			if (!entity) return res.status(200).json({ received: true });

			const orderId = entity["order_id"] as string | undefined;
			const paymentId = entity["id"] as string | undefined;
			const amountPaise = entity["amount"] as number | undefined;
			const method = entity["method"];

			if (
				!orderId ||
				!paymentId ||
				amountPaise === undefined ||
				entity["status"] !== "captured" ||
				typeof method !== "string"
			) {
				return res.status(200).json({ received: true });
			}

			const pendingOrder = await paymentOrderModel.findOne({
				orderId,
				status: "Created",
			});
			if (!pendingOrder) return res.status(200).json({ received: true });

			const expectedAmountPaise = getOrderAmountPaise(pendingOrder);
			if (expectedAmountPaise === null || expectedAmountPaise !== amountPaise) {
				logger.warn("[webhook] Amount mismatch for order", { orderId });
				await paymentOrderModel.findOneAndUpdate(
					{ _id: pendingOrder._id, status: "Created" },
					{ $set: { status: "Failed" } },
				);
				return res.status(200).json({ received: true });
			}

			// The verification endpoint and webhook share the same transaction gate.
			const order = await applyVerifiedPayment(
				{
					orderId,
					userId: pendingOrder.userId.toString(),
					paymentId,
					plan: pendingOrder.plan,
					durationMonths: pendingOrder.durationMonths,
					amountPaise: expectedAmountPaise,
					paymentMethod: method,
				},
				userModel,
				subscriptionModel,
				paymentOrderModel,
			);
			if (!order) {
				// Already processed — idempotent, return 200
				return res.status(200).json({ received: true });
			}
		} else if (event.event === "payment.failed") {
			const entity = event.payload?.payment?.entity;
			const orderId = entity?.["order_id"] as string | undefined;
			if (orderId) {
				await paymentOrderModel.findOneAndUpdate(
					{ orderId, status: "Created" },
					{ $set: { status: "Failed" } },
				);
			}
		}

		return res.status(200).json({ received: true });
	} catch (error) {
		next(error);
	}
};
