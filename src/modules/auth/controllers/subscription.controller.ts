import type { NextFunction, Request, Response } from "express";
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
import { Model } from "mongoose";
import type {
	SubscriptionDocument,
	SubscriptionStaticMethods,
} from "../../../types/mongoModels/subscription.type.js";
import type {
	UserDocument,
	UserStaticMethods,
} from "../../../types/mongoModels/user.type.js";
import type {
	PaymentOrderDocument,
	PaymentOrderModel,
} from "../../../types/mongoModels/paymentOrder.type.js";
import { logger } from "../../../utils/logger.utils.js";
import type { RequestWithUser } from "../utils/authcontroller.utils.js";

// ─── helpers ────────────────────────────────────────────────────────────────

/** Apply a verified payment to the subscription and user records. */
async function applySubscription(
	userId: string,
	plan: "Free" | "Basic" | "Pro",
	durationMonths: number,
	amountRs: number,
	razorpayOrderId: string,
	razorpayPaymentId: string,
	paymentMethod: string,
	userModel: Model<UserDocument, UserStaticMethods>,
	subscriptionModel: Model<SubscriptionDocument, SubscriptionStaticMethods>,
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

	const existing = await subscriptionModel.findOne({ userId });
	if (existing) {
		await existing.updateOne({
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
		});
	} else {
		await subscriptionModel.create({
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
		});
	}

	await userModel.findByIdAndUpdate(userId, {
		subscriptionType: plan,
		subscriptionExpiryDate: endDate,
	});
}

// ─── free plan ──────────────────────────────────────────────────────────────

const freePlanBuyController = async (
	userId: string,
	durationMonths: number,
	res: Response,
	userModel: Model<UserDocument, UserStaticMethods>,
	subscriptionModel: Model<SubscriptionDocument, SubscriptionStaticMethods>,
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
	await applySubscription(
		userId,
		"Free",
		durationMonths,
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
			standardResponse(true, "Free subscription activated successfully", updated),
		);
};

// ─── buy (create order) ─────────────────────────────────────────────────────

export const buySubscriptionController = async (
	req: RequestWithUser,
	res: Response,
	next: NextFunction,
	userModel: Model<UserDocument, UserStaticMethods>,
	subscriptionModel: Model<SubscriptionDocument, SubscriptionStaticMethods>,
	paymentOrderModel: PaymentOrderModel,
) => {
	try {
		const { subscriptionPlanDetails }: z.infer<typeof buySubscriptionSchema> =
			req.body;

		// AUTH-L4: use req.userID set by middleware, not re-verify the cookie
		const userId = req.userID;
		if (!userId)
			return res.status(401).json(standardResponse(false, "Unauthorized"));

		const userData = await userModel.findById(userId);
		if (!userData)
			return res.status(404).json(standardResponse(false, "User not found"));

		if (subscriptionPlanDetails.planName === "Free") {
			return await freePlanBuyController(
				userId,
				subscriptionPlanDetails.duration,
				res,
				userModel,
				subscriptionModel,
			);
		}

		const expectedPlan = SUBSCRIPTION_PLANS[subscriptionPlanDetails.planName];
		if (!expectedPlan)
			return res
				.status(400)
				.json(standardResponse(false, "Invalid subscription plan"));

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
		if (!razorpayOrder)
			return res
				.status(500)
				.json(standardResponse(false, "Failed to create Razorpay order"));

		await paymentOrderModel.create({
			orderId: razorpayOrder.id,
			userId,
			plan: subscriptionPlanDetails.planName,
			durationMonths: subscriptionPlanDetails.duration,
			amountRs: subscriptionPlanDetails.price,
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
	userModel: Model<UserDocument, UserStaticMethods>,
	subscriptionModel: Model<SubscriptionDocument, SubscriptionStaticMethods>,
	paymentOrderModel: PaymentOrderModel,
) => {
	try {
		const { razorpayOrderId, razorpayPaymentId, razorpaySignature } = req.body;

		if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
			return res
				.status(400)
				.json(standardResponse(false, "Missing required payment verification fields"));
		}

		const ORDER_ID_RE = /^order_[A-Za-z0-9]{14,}$/;
		const PAYMENT_ID_RE = /^pay_[A-Za-z0-9]{14,}$/;
		const SIGNATURE_RE = /^[a-f0-9]{64}$/;

		if (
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
		if (!userId)
			return res.status(401).json(standardResponse(false, "Unauthorized"));

		// PAY-L1: timingSafeEqual is now inside verifyRazorpaySignature
		const isValid = verifyRazorpaySignature(
			razorpayOrderId,
			razorpayPaymentId,
			razorpaySignature,
		);
		if (!isValid)
			return res
				.status(400)
				.json(standardResponse(false, "Invalid payment signature"));

		// PAY-H1 + PAY-H2: atomic gate — only succeeds if status is "Created"
		// AND the order belongs to the caller (userId match).
		const order = await paymentOrderModel.findOneAndUpdate(
			{ orderId: razorpayOrderId, userId, status: "Created" },
			{ $set: { status: "Paid", paymentId: razorpayPaymentId } },
			{ new: true },
		);
		if (!order) {
			// Either already consumed (replay) or belongs to another user
			return res
				.status(400)
				.json(
					standardResponse(
						false,
						"Payment already processed or order not found",
					),
				);
		}

		// Server-side confirmation: fetch the payment from Razorpay and verify
		// amount + status + orderId before applying the subscription.
		let rzpPayment: Record<string, unknown>;
		try {
			rzpPayment = (await razorpayInstance.payments.fetch(razorpayPaymentId)) as unknown as Record<string, unknown>;
		} catch {
			// Roll back the gate so the user can retry
			await paymentOrderModel.findOneAndUpdate(
				{ orderId: razorpayOrderId },
				{ $set: { status: "Created", paymentId: null } },
			);
			return res
				.status(502)
				.json(standardResponse(false, "Could not confirm payment with Razorpay"));
		}

		const expectedPaise = order.amountRs * 100;
		if (
			rzpPayment["status"] !== "captured" ||
			rzpPayment["order_id"] !== razorpayOrderId ||
			rzpPayment["amount"] !== expectedPaise
		) {
			await paymentOrderModel.findOneAndUpdate(
				{ orderId: razorpayOrderId },
				{ $set: { status: "Failed" } },
			);
			return res
				.status(400)
				.json(standardResponse(false, "Payment not captured or amount mismatch"));
		}

		// PAY-L1: take paymentMethod from the Razorpay payment object
		const paymentMethod =
			typeof rzpPayment["method"] === "string" ? rzpPayment["method"] : "upi";

		const user = await userModel.findById(userId);
		if (!user)
			return res.status(404).json(standardResponse(false, "User not found"));

		await applySubscription(
			userId,
			order.plan,
			order.durationMonths,
			order.amountRs,
			razorpayOrderId,
			razorpayPaymentId,
			paymentMethod,
			userModel,
			subscriptionModel,
		);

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
	userModel: Model<UserDocument, UserStaticMethods>,
	subscriptionModel: Model<SubscriptionDocument, SubscriptionStaticMethods>,
	paymentOrderModel: PaymentOrderModel,
) => {
	try {
		const signature = req.headers["x-razorpay-signature"] as string | undefined;
		if (!signature)
			return res
				.status(401)
				.json(standardResponse(false, "Missing webhook signature"));

		// PAY-M2: req.body is a raw Buffer (express.raw applied in the router)
		const rawBody = req.body as Buffer;
		if (!Buffer.isBuffer(rawBody))
			return res.status(400).json(standardResponse(false, "Invalid body"));

		const isValid = verifyRazorpayWebhookSignature(
			rawBody,
			signature,
			config.RAZORPAY_WEBHOOK_SECRET,
		);
		if (!isValid)
			return res
				.status(401)
				.json(standardResponse(false, "Invalid webhook signature"));

		const event = JSON.parse(rawBody.toString("utf8")) as {
			event: string;
			payload?: {
				payment?: {
					entity?: Record<string, unknown>;
				};
			};
		};

		if (event.event === "payment.captured") {
			const entity = event.payload?.payment?.entity;
			if (!entity) return res.status(200).json({ received: true });

			const orderId = entity["order_id"] as string | undefined;
			const paymentId = entity["id"] as string | undefined;
			const amountPaise = entity["amount"] as number | undefined;
			const method =
				typeof entity["method"] === "string" ? entity["method"] : "upi";

			if (!orderId || !paymentId || amountPaise === undefined) {
				return res.status(200).json({ received: true });
			}

			// Idempotent gate — same as verify endpoint
			const order = await paymentOrderModel.findOneAndUpdate(
				{ orderId, status: "Created" },
				{ $set: { status: "Paid", paymentId } },
				{ new: true },
			);
			if (!order) {
				// Already processed — idempotent, return 200
				return res.status(200).json({ received: true });
			}

			if (order.amountRs * 100 !== amountPaise) {
				logger.warn("[webhook] Amount mismatch for order", { orderId });
				await paymentOrderModel.findOneAndUpdate(
					{ orderId },
					{ $set: { status: "Failed" } },
				);
				return res.status(200).json({ received: true });
			}

			await applySubscription(
				order.userId.toString(),
				order.plan,
				order.durationMonths,
				order.amountRs,
				orderId,
				paymentId,
				method,
				userModel,
				subscriptionModel,
			);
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
