import PDFDocument from "pdfkit";
import type { PaymentsService } from "./payments.service.js";

type Invoice = Awaited<ReturnType<PaymentsService["invoice"]>>;

export async function paymentInvoicePdf(invoice: Invoice): Promise<Buffer> {
  const doc = new PDFDocument({
    size: "A4",
    margins: { top: 44, bottom: 64, left: 44, right: 44 },
    bufferPages: true,
    info: { Title: `Paid invoice - ${invoice.reference}`, Author: "AV Services" },
  });
  const chunks: Buffer[] = [];
  const output = new Promise<Buffer>((resolve, reject) => {
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
  const left = 44;
  const width = doc.page.width - left * 2;
  const right = left + width;
  const navy = "#12243c";
  const muted = "#64748b";
  const red = "#c82035";
  const money = (cents: number) =>
    new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: invoice.currency,
    }).format(cents / 100);
  const text = (
    value: string,
    x: number,
    y: number,
    textWidth: number,
    size = 10,
    bold = false,
    color = navy,
    align: "left" | "right" = "left",
  ) => {
    doc
      .font(bold ? "Helvetica-Bold" : "Helvetica")
      .fontSize(size)
      .fillColor(color);
    doc.text(value, x, y, { width: textWidth, align, lineGap: 2 });
  };
  const line = (y: number) => {
    doc.moveTo(left, y).lineTo(right, y).lineWidth(0.5).strokeColor("#dce3eb").stroke();
  };
  const newPage = () => {
    doc.addPage();
    text("AV Services", left, 40, 240, 14, true, red);
    text(`${invoice.reference} / continued`, right - 220, 42, 220, 9, false, muted, "right");
    line(67);
    doc.y = 84;
  };

  doc.rect(left, 42, 32, 4).fill(red);
  text("AV Services", left, 58, 260, 24, true, navy);
  text("SERVICE PAYMENT RECEIPT", left, 91, 270, 8, true, muted);
  text("INVOICE", right - 180, 55, 180, 25, true, navy, "right");
  text(invoice.reference, right - 180, 88, 180, 12, true, muted, "right");
  doc.roundedRect(right - 105, 112, 105, 23, 5).fill("#eaf6ee");
  text("PAID IN FULL", right - 94, 119, 83, 9, true, "#166534", "right");
  line(153);

  const date = invoice.paidAt
    ? new Intl.DateTimeFormat("en-US", {
        dateStyle: "long",
        timeZone: "America/Chicago",
      }).format(invoice.paidAt)
    : "Not recorded";
  text("PAYMENT DATE", left, 174, 230, 8, true, muted);
  text(`${date} (Central Time)`, left, 190, 245, 10);
  text("PAYMENT METHOD", left + 280, 174, width - 280, 8, true, muted);
  text(
    invoice.method === "cash" ? "Cash - confirmed by staff" : "Online payment",
    left + 280,
    190,
    width - 280,
    10,
  );
  text(invoice.serviceName, left, 234, width, 15, true);
  text(invoice.scope, left, doc.y + 8, width, 10, false, muted);
  let y = doc.y + 28;

  // Fixed columns keep quantities and amounts aligned when descriptions wrap.
  const columns = [width - 230, 48, 88, 94];
  const positions = [left, left + columns[0], left + columns[0] + 48, right - 94];
  const tableHeader = () => {
    doc.rect(left, y, width, 32).fill(navy);
    ["DESCRIPTION", "QTY", "UNIT PRICE", "AMOUNT"].forEach((label, index) => {
      text(
        label,
        positions[index] + 12,
        y + 11,
        columns[index] - 24,
        8,
        true,
        "#ffffff",
        index ? "right" : "left",
      );
    });
    y += 32;
  };
  if (y > doc.page.height - 150) {
    newPage();
    y = doc.y;
  }
  tableHeader();
  invoice.items.forEach((item, index) => {
    doc.font("Helvetica").fontSize(10);
    const values = [
      item.description,
      String(item.quantity),
      money(item.unitPriceCents),
      money(item.quantity * item.unitPriceCents),
    ];
    const height = Math.max(
      42,
      ...values.map(
        (value, column) =>
          doc.heightOfString(value, { width: columns[column] - 24, lineGap: 2 }) + 24,
      ),
    );
    if (y + height > doc.page.height - 80) {
      newPage();
      y = doc.y;
      tableHeader();
    }
    doc.rect(left, y, width, height).fill(index % 2 ? "#f2f5f9" : "#fafbfd");
    values.forEach((value, column) => {
      text(
        value,
        positions[column] + 12,
        y + 12,
        columns[column] - 24,
        10,
        false,
        navy,
        column ? "right" : "left",
      );
    });
    y += height;
    line(y);
  });

  y += 22;
  if (y + 110 > doc.page.height - 64) {
    newPage();
    y = doc.y;
  }
  const totalX = right - 258;
  doc.roundedRect(totalX, y, 258, 86, 6).fill("#f2f5f9");
  text("Total paid", totalX + 16, y + 17, 92, 11, true);
  text(money(invoice.amountCents), totalX + 108, y + 13, 134, 19, true, navy, "right");
  doc
    .moveTo(totalX + 16, y + 47)
    .lineTo(right - 16, y + 47)
    .strokeColor("#dce3eb")
    .stroke();
  text("Balance due", totalX + 16, y + 60, 110, 10, false, muted);
  text(money(0), totalX + 128, y + 60, 114, 11, true, "#166534", "right");

  const pages = doc.bufferedPageRange();
  for (let page = pages.start; page < pages.start + pages.count; page++) {
    doc.switchToPage(page);
    const footerY = doc.page.height - 46;
    line(footerY - 10);
    // Footer is outside the content margin; disabling wrapping avoids a new page.
    doc.font("Helvetica").fontSize(7).fillColor(muted);
    doc.text(`Payment reference: ${invoice.id}`, left, footerY, { lineBreak: false });
    doc.text(`${page + 1} / ${pages.count}`, right - 28, footerY, { lineBreak: false });
  }
  doc.end();
  return output;
}
