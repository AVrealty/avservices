export const escapeEmail = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (character) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]!,
  );

export type EmailContent = {
  title: string;
  description: string;
  actionLabel?: string;
  url?: string;
  code?: string;
  facts?: Array<{ label: string; value: string }>;
  footer?: string;
};

export function emailTemplate(content: EmailContent) {
  const e = escapeEmail;
  const footer =
    content.footer ??
    "Sign in to AV Services to view the full details. This is an automated service notification.";
  const facts = content.facts ?? [];
  return {
    text: [
      content.title,
      content.description,
      content.code,
      ...facts.map((fact) => `${fact.label}: ${fact.value}`),
      content.url ? `${content.actionLabel ?? "View details"}: ${content.url}` : undefined,
      footer,
    ]
      .filter(Boolean)
      .join("\n\n"),
    html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${e(content.title)}</title></head>
<body style="margin:0;padding:0;background:#edf1f7;font-family:Arial,Helvetica,sans-serif;color:#12243c">
<div style="display:none;max-height:0;overflow:hidden">${e(content.description)}</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#edf1f7"><tr><td align="center" style="padding:32px 12px">
<table role="presentation" width="600" cellspacing="0" cellpadding="0" style="width:100%;max-width:600px;border-collapse:separate;background:#ffffff;border:1px solid #dce3ed;border-radius:14px;overflow:hidden">
<tr><td style="padding:27px 30px;background:#12243c;border-bottom:5px solid #c82035;color:#ffffff"><span style="font-size:25px;font-weight:bold">AV<span style="color:#ff5369">.</span> Services</span><div style="margin-top:7px;color:#ccd8ea;font-size:12px;letter-spacing:1px">YOUR HOME. OUR COMMITMENT.</div></td></tr>
<tr><td style="padding:32px 30px"><h1 style="margin:0 0 16px;font-size:25px;line-height:1.3;color:#12243c">${e(content.title)}</h1><p style="margin:0 0 24px;font-size:16px;line-height:1.7;color:#52647b;white-space:pre-line">${e(content.description)}</p>
${content.code ? `<div style="padding:22px 12px;margin-bottom:24px;background:#fff0f2;border:1px solid #ffd3da;border-radius:8px;text-align:center;font-size:28px;font-weight:bold;letter-spacing:3px;color:#a7192a;overflow-wrap:anywhere">${e(content.code)}</div>` : ""}
${facts.length ? `<table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:26px;border:1px solid #e1e7ef;border-radius:8px;background:#f7f9fc">${facts.map((fact) => `<tr><th scope="row" style="padding:13px 15px;text-align:left;vertical-align:top;font-size:13px;color:#64748b;font-weight:normal;width:38%;border-bottom:1px solid #e1e7ef">${e(fact.label)}</th><td style="padding:13px 15px;text-align:left;font-size:14px;font-weight:bold;color:#12243c;border-bottom:1px solid #e1e7ef;overflow-wrap:anywhere">${e(fact.value)}</td></tr>`).join("")}</table>` : ""}
${content.url ? `<table role="presentation" cellpadding="0" cellspacing="0"><tr><td bgcolor="#c82035" style="border-radius:7px;text-align:center"><a href="${e(content.url)}" style="display:inline-block;padding:16px 24px;border:1px solid #c82035;border-radius:7px;font-size:15px;font-weight:bold;color:#ffffff;text-decoration:none">${e(content.actionLabel ?? "View details")}</a></td></tr></table><p style="margin:20px 0 0;font-size:12px;line-height:1.6;color:#64748b">Button not working? <a href="${e(content.url)}" style="color:#a7192a;text-decoration:underline">Open this link</a>.</p>` : ""}
</td></tr><tr><td style="padding:22px 30px;background:#f7f9fc;border-top:1px solid #e1e7ef;font-size:12px;line-height:1.7;color:#64748b">${e(footer)}<br><strong style="color:#12243c">AV Services</strong> &middot; American Veterans Realty Group</td></tr>
</table></td></tr></table></body></html>`,
  };
}
