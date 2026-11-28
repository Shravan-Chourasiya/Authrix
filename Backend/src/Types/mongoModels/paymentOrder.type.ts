import type { Document, Model } from "mongoose";

export type PaymentOrderStatus = "Created" | "Paid" | "Failed" | "Expired";

export type PaymentOrderType = {
	orderId: string; // Razorpay order_xxx
	userId: string;
	plan: "Free" | "Basic" | "Pro";
	durationMonths: number;
	amountPaise?: number;
	amountRs?: number;
	status: PaymentOrderStatus;
	paymentId: string | null;
	paidAt: Date | null;
	createdAt: Date;
	updatedAt: Date;
};

export interface PaymentOrderDocument extends PaymentOrderType, Document {}

export type PaymentOrderModel = Model<PaymentOrderDocument>;
