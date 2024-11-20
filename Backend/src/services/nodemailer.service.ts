import nodemailer from "nodemailer";
import { config } from "../configs/app.config.js";
import { handleNodemailerError } from "../utils/nodemailer.utils.js";

// amazonq-ignore-next-line
const transporter = nodemailer.createTransport({
	service: "gmail",
	auth: {
		type: "OAuth2",
		user: config.GMAIL_USER_EMAIL,
		clientId: config.GMAIL_CLIENT_ID,
		clientSecret: config.GMAIL_CLIENT_SECRET,
		refreshToken: config.GMAIL_REFRESH_TOKEN,
	},
});

export async function sendVerificationEmail(
	from: string,
	to: string,
	subject: string,
	html: string,
) {
	try {
		const info = await transporter.sendMail({
			from: from,
			to: to,
			subject: subject,
			html: html,
		});
		if (info.response) {
			return info.messageId;
		}
		throw new Error("Failed to send email - no response from server");
	} catch (err: any) {
		handleNodemailerError(err);
	}
}

export async function sendContactUsEmail(
	visitorEmail: string,
	adminEmail: string,
	name: string,
	html: string,
) {
	try {
		// BE-M2: Use admin email as 'from', visitor email as 'replyTo'
		// Never spoof the 'from' field (causes SPF/DKIM failures and email rejection)
		// Strip CR/LF from subject to prevent header injection
		const sanitizedName = name.replace(/[\r\n]/g, "");
		const subject = `New Contact Us Message from ${sanitizedName}`;

		const info = await transporter.sendMail({
			from: config.GMAIL_USER_EMAIL, // Always use configured email as sender
			to: adminEmail,
			replyTo: visitorEmail, // Reply button will use visitor's email
			subject: subject,
			html: html,
		});
		if (info.response) {
			return info.messageId;
		}
		throw new Error("Failed to send email - no response from server");
	} catch (err: any) {
		handleNodemailerError(err);
	}
}
