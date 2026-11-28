// services/razorpay.service.ts
import Razorpay from "razorpay";
import { config } from "../configs/app.config.js";
import crypto from "crypto";

export const razorpayInstance = new Razorpay({
	key_id: config.RAZORPAY_KEY_ID,
	key_secret: config.RAZORPAY_KEY_SECRET,
});

export async function createRazorpayOrder(
	amountRs: number,
	currency: string = "INR",
	receipt: string,
) {
	const options = {
		amount: amountRs * 100, // Convert to paise
		currency,
		receipt,
	};
	return await razorpayInstance.orders.create(options);
}

export function verifyRazorpaySignature(
	orderId: string,
	paymentId: string,
	signature: string,
): boolean {
	const text = `${orderId}|${paymentId}`;
	const generated = crypto
		.createHmac("sha256", config.RAZORPAY_KEY_SECRET)
		.update(text)
		.digest("hex");
	if (generated.length !== signature.length) return false;
	return crypto.timingSafeEqual(
		Buffer.from(generated, "hex"),
		Buffer.from(signature, "hex"),
	);
}

export function verifyRazorpayWebhookSignature(
	rawBody: Buffer,
	signature: string,
	webhookSecret: string,
): boolean {
	if (!/^[a-f0-9]{64}$/i.test(signature)) return false;
	const generated = crypto
		.createHmac("sha256", webhookSecret)
		.update(rawBody)
		.digest("hex");
	if (generated.length !== signature.length) return false;
	return crypto.timingSafeEqual(
		Buffer.from(generated, "hex"),
		Buffer.from(signature.toLowerCase(), "hex"),
	);
}
