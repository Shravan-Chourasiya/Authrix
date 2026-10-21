import mongoose from "mongoose";
import type {
	PaymentOrderDocument,
	PaymentOrderModel,
} from "../../../types/mongoModels/paymentOrder.type.js";

const paymentOrderSchema = new mongoose.Schema(
	{
		orderId: { type: String, required: true, unique: true, index: true },
		userId: {
			type: mongoose.Schema.Types.ObjectId,
			ref: "User",
			required: true,
			index: true,
		},
		plan: { type: String, enum: ["Free", "Basic", "Pro"], required: true },
		durationMonths: { type: Number, required: true },
		amountRs: { type: Number, required: true },
		status: {
			type: String,
			enum: ["Created", "Paid", "Failed", "Expired"],
			default: "Created",
		},
		paymentId: { type: String, default: null },
	},
	{ timestamps: true },
);

export function initPaymentOrderModel(db: mongoose.Connection) {
	return db.model<PaymentOrderDocument, PaymentOrderModel>(
		"PaymentOrder",
		paymentOrderSchema,
	);
}
