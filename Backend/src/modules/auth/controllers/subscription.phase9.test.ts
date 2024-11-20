import assert from "node:assert/strict";
import crypto from "node:crypto";
import test from "node:test";
import type { Request, Response } from "express";
import type { ClientSession } from "mongoose";
import { buySubscriptionSchema } from "../../../libs/zod/subscription.zodschema.js";
import type { PaymentOrderModel } from "../../../types/mongoModels/paymentOrder.type.js";
import type { SubscriptionStaticMethods } from "../../../types/mongoModels/subscription.type.js";
import type { UserStaticMethods } from "../../../types/mongoModels/user.type.js";

Object.assign(process.env, {
	PORT: "3000",
	BASE_URL: "http://localhost:3000",
	MONGO_URI: "mongodb://localhost/test",
	DB_NAME: "authrix_test",
	CLIENT_MONGO_DB_URI: "mongodb://localhost/test",
	CLIENT_DB_NAME: "authrix_clients_test",
	PG_DB_URI: "postgresql://localhost/test",
	REFRESH_TOKEN_JWT_SECRET: "phase9-test-refresh-secret",
	ACCESS_TOKEN_JWT_SECRET: "phase9-test-access-secret",
	CLIENT_JWT_SECRET: "phase9-test-client-secret",
	TEMPORARY_JWT_SECRET: "phase9-test-temporary-secret",
	NODE_ENV: "test",
	GMAIL_USER_EMAIL: "test@example.com",
	GMAIL_REFRESH_TOKEN: "test-refresh-token",
	GMAIL_CLIENT_ID: "test-client-id",
	GMAIL_CLIENT_SECRET: "test-client-secret",
	TWILIO_ACCOUNT_SID: "test-account-sid",
	TWILIO_AUTH_TOKEN: "test-auth-token",
	TWILIO_PHONE_NUMBER: "+10000000000",
	OTP_SALT: "phase9-test-otp-salt",
	API_BASE_URL: "/api/v1/auth",
	ALLOWED_ORIGINS: "http://localhost:5173",
	CLOUDINARY_URL: "cloudinary://test:test@test",
	RAZORPAY_KEY_ID: "rzp_test_phase9",
	RAZORPAY_KEY_SECRET: "phase9-test-razorpay-key-secret",
	RAZORPAY_WEBHOOK_SECRET: "phase9-test-webhook-secret",
	TOTP_ENC_KEY: Buffer.alloc(32, 2).toString("base64"),
	API_KEY_PEPPER: process.env.API_KEY_PEPPER || "a".repeat(64),
});

const {
	buySubscriptionController,
	razorpayWebhookHandler,
	verifySubscriptionPayment,
} = await import("./subscription.controller.js");
const { razorpayInstance } =
	await import("../../../services/razorpay.service.js");
const { addCalendarMonths, SUBSCRIPTION_PLANS } =
	await import("../../../constants.js");

type TestPaymentOrder = {
	_id: string;
	orderId: string;
	userId: string;
	plan: "Free" | "Basic" | "Pro";
	durationMonths: number;
	amountPaise: number | undefined;
	amountRs?: number;
	status: "Created" | "Paid" | "Failed" | "Expired";
	paymentId: string | null;
	paidAt: Date | null;
};

function responseState() {
	let statusCode = 200;
	let body: unknown;
	const response = {
		status(code: number) {
			statusCode = code;
			return this;
		},
		json(payload: unknown) {
			body = payload;
			return this;
		},
	};
	return {
		response: response as unknown as Response,
		get statusCode() {
			return statusCode;
		},
		get body() {
			return body;
		},
	};
}

function createTransactionSession() {
	return {
		async withTransaction<T>(work: () => Promise<T>) {
			return work();
		},
		async endSession() {},
	} as unknown as ClientSession;
}

function sessionQuery<T>(promise: Promise<T>) {
	const query = promise as Promise<T> & {
		session: (_session: ClientSession) => Promise<T>;
	};
	query.session = () => promise;
	return query;
}

function createPaymentOrderModel(initial: TestPaymentOrder[] = []) {
	const orders = initial;
	let nextId = 1;
	const matches = (order: TestPaymentOrder, filter: Record<string, unknown>) =>
		Object.entries(filter).every(
			([key, value]) => order[key as keyof TestPaymentOrder] === value,
		);

	const model = {
		async create(
			input: Omit<TestPaymentOrder, "_id" | "paymentId" | "paidAt">,
		) {
			const order: TestPaymentOrder = {
				...input,
				_id: `payment-order-${nextId++}`,
				paymentId: null,
				paidAt: null,
			};
			orders.push(order);
			return order;
		},
		async findOne(filter: Record<string, unknown>) {
			return orders.find((order) => matches(order, filter)) ?? null;
		},
		async findOneAndUpdate(
			filter: Record<string, unknown>,
			update: { $set: Partial<TestPaymentOrder> },
		) {
			const order = orders.find((candidate) => matches(candidate, filter));
			if (!order) return null;
			Object.assign(order, update.$set);
			return order;
		},
		async startSession() {
			return createTransactionSession();
		},
		get orders() {
			return orders;
		},
	};
	return model as unknown as PaymentOrderModel & typeof model;
}

function createSubscriptionModel(existing?: Record<string, unknown>) {
	const created: Record<string, unknown>[] = [];
	let existingUpdateCount = 0;
	type SubscriptionMockDocument = Record<string, unknown> & {
		updateOne(update: {
			$set: Record<string, unknown>;
			$push: { transactionHistory: Record<string, unknown> };
		}): Promise<void>;
	};
	const current: SubscriptionMockDocument | null = existing
		? { ...existing, updateOne: async () => {} }
		: null;
	if (current) {
		const currentDocument = current;
		currentDocument.updateOne = async (update) => {
			existingUpdateCount += 1;
			Object.assign(currentDocument, update.$set);
			(currentDocument["transactionHistory"] as unknown[]).push(
				update.$push.transactionHistory,
			);
		};
	}
	const model = {
		findOne() {
			return sessionQuery(Promise.resolve(current));
		},
		async create(input: Record<string, unknown> | Record<string, unknown>[]) {
			const documents = Array.isArray(input) ? input : [input];
			created.push(...documents);
			return documents;
		},
		async startSession() {
			return createTransactionSession();
		},
		async getExistingUpdateCount() {
			return existingUpdateCount;
		},
		async getCreated() {
			return created;
		},
	};
	return {
		model: model as unknown as SubscriptionStaticMethods & typeof model,
		current,
	};
}

function createUserModel(userId: string) {
	const updated: Record<string, unknown>[] = [];
	const model = {
		async findById(id: string) {
			return id === userId ? { _id: id } : null;
		},
		async findByIdAndUpdate(_id: string, update: Record<string, unknown>) {
			updated.push(update);
			return null;
		},
		get updated() {
			return updated;
		},
	};
	return model as unknown as UserStaticMethods & typeof model;
}

async function withRazorpayStubs<T>(
	stubs: {
		createOrder?: (...args: unknown[]) => Promise<unknown>;
		fetchPayment?: (...args: unknown[]) => Promise<unknown>;
	},
	run: () => Promise<T>,
): Promise<T> {
	const orderCreateDescriptor = Object.getOwnPropertyDescriptor(
		razorpayInstance.orders,
		"create",
	);
	const paymentFetchDescriptor = Object.getOwnPropertyDescriptor(
		razorpayInstance.payments,
		"fetch",
	);
	if (stubs.createOrder) {
		Object.defineProperty(razorpayInstance.orders, "create", {
			configurable: true,
			value: stubs.createOrder,
		});
	}
	if (stubs.fetchPayment) {
		Object.defineProperty(razorpayInstance.payments, "fetch", {
			configurable: true,
			value: stubs.fetchPayment,
		});
	}

	try {
		return await run();
	} finally {
		if (orderCreateDescriptor) {
			Object.defineProperty(
				razorpayInstance.orders,
				"create",
				orderCreateDescriptor,
			);
		}
		if (paymentFetchDescriptor) {
			Object.defineProperty(
				razorpayInstance.payments,
				"fetch",
				paymentFetchDescriptor,
			);
		}
	}
}

function signedPaymentRequest(
	userId: string,
	orderId: string,
	paymentId: string,
) {
	const razorpaySignature = crypto
		.createHmac("sha256", process.env.RAZORPAY_KEY_SECRET!)
		.update(`${orderId}|${paymentId}`)
		.digest("hex");
	return {
		userID: userId,
		body: {
			razorpayOrderId: orderId,
			razorpayPaymentId: paymentId,
			razorpaySignature,
		},
	} as unknown as Request;
}

function paymentOrder(
	overrides: Partial<TestPaymentOrder> = {},
): TestPaymentOrder {
	return {
		_id: "payment-order-1",
		orderId: "order_abcdefghijklmn",
		userId: "user-1",
		plan: "Pro",
		durationMonths: 12,
		amountPaise: 1500,
		status: "Created",
		paymentId: null,
		paidAt: null,
		...overrides,
	};
}

test("payment verification consumes an owned order once after Razorpay confirmation", async () => {
	const ownerId = "user-1";
	const order = paymentOrder({ amountPaise: undefined, amountRs: 15 });
	const paymentOrders = createPaymentOrderModel([order]);
	const subscriptions = createSubscriptionModel();
	const users = createUserModel(ownerId);
	let paymentFetchCount = 0;

	await withRazorpayStubs(
		{
			fetchPayment: async () => {
				paymentFetchCount += 1;
				return {
					status: "captured",
					order_id: order.orderId,
					amount: order.amountPaise ?? 1500,
					method: "card",
				};
			},
		},
		async () => {
			const first = responseState();
			await verifySubscriptionPayment(
				signedPaymentRequest(ownerId, order.orderId, "pay_abcdefghijklmn"),
				first.response,
				() => {},
				users,
				subscriptions.model,
				paymentOrders,
			);
			assert.equal(first.statusCode, 200);
			assert.equal(order.status, "Paid");
			assert.equal(order.amountPaise, 1500);
			assert.ok(order.paidAt instanceof Date);
			assert.equal((await subscriptions.model.getCreated()).length, 1);
			assert.equal(users.updated.length, 1);

			const replay = responseState();
			await verifySubscriptionPayment(
				signedPaymentRequest(ownerId, order.orderId, "pay_abcdefghijklmn"),
				replay.response,
				() => {},
				users,
				subscriptions.model,
				paymentOrders,
			);
			assert.equal(replay.statusCode, 409);
			assert.equal(paymentFetchCount, 1);
			assert.equal((await subscriptions.model.getCreated()).length, 1);
		},
	);
});

test("another user cannot claim a pending payment order", async () => {
	const order = paymentOrder();
	const paymentOrders = createPaymentOrderModel([order]);
	const subscriptions = createSubscriptionModel();
	const users = createUserModel("user-2");
	let paymentFetchCount = 0;

	await withRazorpayStubs(
		{
			fetchPayment: async () => {
				paymentFetchCount += 1;
				return {};
			},
		},
		async () => {
			const response = responseState();
			await verifySubscriptionPayment(
				signedPaymentRequest("user-2", order.orderId, "pay_abcdefghijklmn"),
				response.response,
				(error) => {
					if (error) throw error;
				},
				users,
				subscriptions.model,
				paymentOrders,
			);
			assert.equal(response.statusCode, 409);
			assert.equal(order.status, "Created");
			assert.equal(paymentFetchCount, 0);
			assert.equal((await subscriptions.model.getCreated()).length, 0);
		},
	);
});

test("abandoning an upgrade leaves the active subscription unchanged", async () => {
	const currentSubscription = {
		subscriptionType: "Basic",
		subscriptionStatus: "Active",
		subscriptionEndDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
		subscriptionAmount: 5,
		subscriptionDurationMonths: 12,
		paymentStatus: "Completed",
		paymentMethod: "card",
		razorpayOrderId: "order_existing",
		transactionHistory: [],
		comparePlans: (targetPlan: string) => targetPlan === "Pro",
	};
	const subscriptions = createSubscriptionModel(currentSubscription);
	const users = createUserModel("user-1");
	const paymentOrders = createPaymentOrderModel();

	await withRazorpayStubs(
		{
			createOrder: async () => ({ id: "order_abcdefghijklmn" }),
		},
		async () => {
			const response = responseState();
			await buySubscriptionController(
				{
					userID: "user-1",
					body: {
						subscriptionPlanDetails: {
							planName: "Pro",
							price: SUBSCRIPTION_PLANS.Pro.price,
							duration: SUBSCRIPTION_PLANS.Pro.duration,
							autoRenewStatus: true,
						},
					},
				} as unknown as Request,
				response.response,
				(error) => {
					if (error) throw error;
				},
				users,
				subscriptions.model,
				paymentOrders,
			);

			assert.equal(response.statusCode, 200);
			assert.equal(currentSubscription.subscriptionType, "Basic");
			assert.equal(currentSubscription.subscriptionStatus, "Active");
			assert.equal(await subscriptions.model.getExistingUpdateCount(), 0);
			assert.equal(paymentOrders.orders[0]?.status, "Created");
		},
	);
});

test("free-plan duration is selected by the server", async () => {
	assert.equal(
		buySubscriptionSchema.safeParse({
			subscriptionPlanDetails: {
				planName: "Free",
				price: 0,
				duration: 99,
				autoRenewStatus: false,
			},
		}).success,
		true,
	);
	const subscriptions = createSubscriptionModel();
	const users = createUserModel("user-1");
	const response = responseState();

	await buySubscriptionController(
		{
			userID: "user-1",
			body: {
				subscriptionPlanDetails: {
					planName: "Free",
					price: 0,
					duration: 99,
					autoRenewStatus: false,
				},
			},
		} as unknown as Request,
		response.response,
		() => {},
		users,
		subscriptions.model,
		createPaymentOrderModel(),
	);

	assert.equal(response.statusCode, 200);
	assert.equal(
		(await subscriptions.model.getCreated())[0]?.["subscriptionDurationMonths"],
		SUBSCRIPTION_PLANS.Free.duration,
	);
});

test("webhook rejects an invalid signature", async () => {
	const paymentOrders = createPaymentOrderModel([paymentOrder()]);
	const subscriptions = createSubscriptionModel();
	const users = createUserModel("user-1");
	for (const signature of ["0".repeat(64), "z".repeat(64)]) {
		const response = responseState();
		await razorpayWebhookHandler(
			{
				get: (header: string) =>
					header === "x-razorpay-signature" ? signature : undefined,
				body: Buffer.from('{"event":"payment.captured"}'),
			} as unknown as Request,
			response.response,
			(error) => {
				if (error) throw error;
			},
			users,
			subscriptions.model,
			paymentOrders,
		);
		assert.equal(response.statusCode, 401);
	}

	assert.equal(paymentOrders.orders[0]?.status, "Created");
	assert.equal((await subscriptions.model.getCreated()).length, 0);
});

test("captured webhook applies an order once", async () => {
	const order = paymentOrder();
	const paymentOrders = createPaymentOrderModel([order]);
	const subscriptions = createSubscriptionModel();
	const users = createUserModel("user-1");
	const rawBody = Buffer.from(
		JSON.stringify({
			event: "payment.captured",
			payload: {
				payment: {
					entity: {
						id: "pay_abcdefghijklmn",
						order_id: order.orderId,
						amount: order.amountPaise ?? 1500,
						status: "captured",
						method: "upi",
					},
				},
			},
		}),
	);
	const signature = crypto
		.createHmac("sha256", process.env.RAZORPAY_WEBHOOK_SECRET!)
		.update(rawBody)
		.digest("hex");

	for (let attempt = 0; attempt < 2; attempt += 1) {
		const response = responseState();
		await razorpayWebhookHandler(
			{
				get: (header: string) =>
					header === "x-razorpay-signature" ? signature : undefined,
				headers: { "x-razorpay-signature": signature },
				body: rawBody,
			} as unknown as Request,
			response.response,
			(error) => {
				if (error) throw error;
			},
			users,
			subscriptions.model,
			paymentOrders,
		);
		assert.equal(response.statusCode, 200);
	}

	assert.equal(order.status, "Paid");
	assert.equal((await subscriptions.model.getCreated()).length, 1);
});

test("calendar month addition clamps end-of-month dates", () => {
	assert.equal(
		addCalendarMonths(new Date(2026, 0, 31, 12), 1).getTime(),
		new Date(2026, 1, 28, 12).getTime(),
	);
	assert.equal(
		addCalendarMonths(new Date(2026, 0, 31, 12), 2).getTime(),
		new Date(2026, 2, 31, 12).getTime(),
	);
});
