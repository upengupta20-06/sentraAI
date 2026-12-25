// The placeholders that saved replies can use.
export const PLACEHOLDERS = ["{{name}}", "{{reference}}", "{{agent}}"];

const firstName = (name) => name.trim().split(/\s+/)[0];

export function fillReply(body, { complaint, agent }) {
  return body
    .replaceAll("{{name}}", () => firstName(complaint.customer.name) || "there")
    .replaceAll("{{reference}}", () => complaint.reference)
    .replaceAll("{{agent}}", () => firstName(agent));
}
