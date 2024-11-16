/**
 * Escape HTML special characters to prevent XSS injection.
 * Used for contact form email generation and any other HTML output.
 */
export function escapeHtml(text: string): string {
	const map: Record<string, string> = {
		"&": "&amp;",
		"<": "&lt;",
		">": "&gt;",
		'"': "&quot;",
		"'": "&#39;",
	};
	return text.replace(/[&<>"']/g, (char) => map[char] || char);
}

/**
 * Remove CR/LF characters to prevent email header injection.
 * Used for email subjects and other header fields.
 */
export function sanitizeEmailHeader(text: string): string {
	return text.replace(/[\r\n]/g, "");
}
