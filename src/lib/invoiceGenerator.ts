import {jsPDF} from 'jspdf';
import type {BusinessRecord, SaleItemRecord, SaleRecord} from '../db/offlineDb';

export function buildUpiPaymentUri(params: {
  upiId: string;
  payeeName: string;
  amount: number;
  note?: string;
}): string {
  const pa = params.upiId.trim();
  const pn = params.payeeName.trim() || 'StockSmart Store';
  const am = Math.max(0, params.amount).toFixed(2);
  const tn = params.note?.trim() || 'Store Bill Payment';
  return `upi://pay?pa=${encodeURIComponent(pa)}&pn=${encodeURIComponent(pn)}&am=${encodeURIComponent(am)}&cu=INR&tn=${encodeURIComponent(tn)}`;
}

function normalizeWhatsAppPhone(phone?: string): string {
  if (!phone) return '';
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  if (digits.length >= 11 && digits.length <= 15) return digits;
  return '';
}

export function buildWhatsAppBillLink(params: {
  phone?: string;
  businessName: string;
  gstin?: string;
  upiId?: string;
  sale: SaleRecord;
  items: SaleItemRecord[];
}): string {
  const {sale, items} = params;
  const dateStr = new Date(sale.created_at).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const itemLines = items
    .map((item, idx) => {
      const qtyText = item.display_weight ?? `${item.qty} ${item.unit ?? ''}`.trim();
      return `${idx + 1}. ${item.product_name} (${qtyText}) - ₹${item.line_total.toFixed(2)}`;
    })
    .join('\n');

  const paymentStatusText =
    sale.payment_mode === 'khata'
      ? 'Credit (Posted to Khata / Udhaar)'
      : sale.payment_mode === 'split' && sale.payment_splits?.length
        ? `Split (${sale.payment_splits.map((s) => `${s.mode.toUpperCase()} ₹${s.amount.toFixed(2)}`).join(' + ')})`
        : `Paid via ${sale.payment_mode.toUpperCase()}`;

  const lines: string[] = [
    `*${params.businessName}*`,
    ...(params.gstin ? [`GSTIN: ${params.gstin}`] : []),
    `Invoice: ${sale.invoice_number}`,
    `Date: ${dateStr}`,
    ...(sale.customer_name && sale.customer_name !== 'Walk-in Customer'
      ? [`Customer: ${sale.customer_name}`]
      : []),
    `--------------------`,
    itemLines,
    `--------------------`,
    `Subtotal: ₹${sale.subtotal.toFixed(2)}`,
    ...(sale.discount_amount > 0 ? [`Discount: -₹${sale.discount_amount.toFixed(2)}`] : []),
    ...(sale.gst_amount > 0
      ? [
          `GST (CGST ₹${(sale.cgst_amount ?? sale.gst_amount / 2).toFixed(2)} + SGST ₹${(sale.sgst_amount ?? sale.gst_amount / 2).toFixed(2)}): ₹${sale.gst_amount.toFixed(2)}`,
        ]
      : []),
    `*Grand Total: ₹${sale.total_amount.toFixed(2)}*`,
    `Status: ${paymentStatusText}`,
    ...(sale.payment_mode === 'khata' && params.upiId
      ? [`Pay via UPI: ${params.upiId}`]
      : []),
    `Thank you for shopping with us!`,
  ];

  const encoded = encodeURIComponent(lines.join('\n'));
  const normalizedPhone = normalizeWhatsAppPhone(params.phone ?? sale.customer_phone);
  return normalizedPhone
    ? `https://wa.me/${normalizedPhone}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;
}

export function buildWhatsAppKhataReminderLink(params: {
  phone?: string;
  customerName: string;
  pendingBalance: number;
  businessName: string;
  upiId?: string;
}): string {
  const lines = [
    `Namaste ${params.customerName} ji,`,
    `Friendly reminder from *${params.businessName}*:`,
    `Your pending Khata (Udhaar) balance is *₹${params.pendingBalance.toFixed(2)}*.`,
    ...(params.upiId ? [`You can pay easily via UPI ID: *${params.upiId}*`] : []),
    `Please ignore if already paid. Thank you!`,
  ];

  const encoded = encodeURIComponent(lines.join('\n'));
  const normalizedPhone = normalizeWhatsAppPhone(params.phone);
  return normalizedPhone
    ? `https://wa.me/${normalizedPhone}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;
}

function moneyPdf(val: number): string {
  return `Rs.${val.toFixed(2)}`;
}

/**
 * Generates an offline PDF invoice (Thermal 80mm receipt or A4 GST Tax Invoice) using jsPDF.
 */
export function generateInvoicePdf(params: {
  format: 'thermal80' | 'a4';
  business?: BusinessRecord | null;
  sale: SaleRecord;
  items: SaleItemRecord[];
}): void {
  const {format, business, sale, items} = params;
  const storeName = business?.name || 'StockSmart Retail Store';
  const addressParts = [business?.address, business?.city, business?.state, business?.pincode]
    .filter(Boolean)
    .join(', ');
  const dateStr = new Date(sale.created_at).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const cgst = sale.cgst_amount ?? sale.gst_amount / 2;
  const sgst = sale.sgst_amount ?? sale.gst_amount - cgst;

  if (format === 'thermal80') {
    const estimatedHeight = Math.max(135, 92 + items.length * 10 + (sale.payment_splits?.length ?? 1) * 5);
    const doc = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: [80, estimatedHeight],
    });

    let y = 8;
    const center = 40;
    const left = 4;
    const right = 76;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(storeName.slice(0, 32), center, y, {align: 'center'});
    y += 4.5;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    if (addressParts) {
      const addrLines = doc.splitTextToSize(addressParts, 70) as string[];
      doc.text(addrLines, center, y, {align: 'center'});
      y += addrLines.length * 3.5;
    }
    if (business?.phone) {
      doc.text(`Ph: ${business.phone}`, center, y, {align: 'center'});
      y += 3.5;
    }
    if (business?.gstin) {
      doc.text(`GSTIN: ${business.gstin}`, center, y, {align: 'center'});
      y += 3.8;
    }

    doc.setLineDashPattern([1, 1], 0);
    doc.line(left, y, right, y);
    y += 4;

    doc.setFontSize(7.5);
    doc.text(`Inv: ${sale.invoice_number}`, left, y);
    doc.text(dateStr, right, y, {align: 'right'});
    y += 3.8;
    if (sale.customer_name) {
      doc.text(`Cust: ${sale.customer_name.slice(0, 28)}`, left, y);
      y += 3.8;
    }

    doc.line(left, y, right, y);
    y += 4;

    doc.setFont('helvetica', 'bold');
    doc.text('Item', left, y);
    doc.text('Qty', 45, y, {align: 'right'});
    doc.text('Rate', 59, y, {align: 'right'});
    doc.text('Amt', right, y, {align: 'right'});
    y += 3.5;
    doc.line(left, y, right, y);
    y += 4;

    doc.setFont('helvetica', 'normal');
    for (const item of items) {
      const qtyLabel = item.display_weight ?? String(item.qty);
      const nameStr = item.product_name.length > 22 ? `${item.product_name.slice(0, 21)}..` : item.product_name;
      doc.text(nameStr, left, y);
      doc.text(qtyLabel, 45, y, {align: 'right'});
      doc.text(item.unit_price.toFixed(2), 59, y, {align: 'right'});
      doc.text(item.line_total.toFixed(2), right, y, {align: 'right'});
      y += 4.2;
      if (item.gst_rate > 0 || (item.discount_amount ?? 0) > 0) {
        doc.setFontSize(6.5);
        const subMeta = [
          item.gst_rate > 0 ? `GST ${item.gst_rate}%` : '',
          (item.discount_amount ?? 0) > 0 ? `Disc -${(item.discount_amount ?? 0).toFixed(2)}` : '',
        ]
          .filter(Boolean)
          .join(' | ');
        doc.text(subMeta, left + 1, y);
        doc.setFontSize(7.5);
        y += 3.4;
      }
    }

    doc.line(left, y, right, y);
    y += 4;

    doc.text('Subtotal:', left, y);
    doc.text(moneyPdf(sale.subtotal), right, y, {align: 'right'});
    y += 3.8;

    if (sale.discount_amount > 0) {
      doc.text('Discount:', left, y);
      doc.text(`-${moneyPdf(sale.discount_amount)}`, right, y, {align: 'right'});
      y += 3.8;
    }

    if (sale.gst_amount > 0) {
      doc.text('CGST:', left, y);
      doc.text(moneyPdf(cgst), right, y, {align: 'right'});
      y += 3.6;
      doc.text('SGST:', left, y);
      doc.text(moneyPdf(sgst), right, y, {align: 'right'});
      y += 3.8;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text('TOTAL:', left, y);
    doc.text(moneyPdf(sale.total_amount), right, y, {align: 'right'});
    y += 5;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    const modeSummary =
      sale.payment_mode === 'split' && sale.payment_splits?.length
        ? sale.payment_splits.map((s) => `${s.mode.toUpperCase()}: ${moneyPdf(s.amount)}`).join(', ')
        : `Payment: ${sale.payment_mode.toUpperCase()}`;
    const modeLines = doc.splitTextToSize(modeSummary, 70) as string[];
    doc.text(modeLines, left, y);
    y += modeLines.length * 3.6 + 2;

    if (business?.upi_id) {
      doc.text(`UPI: ${business.upi_id}`, center, y, {align: 'center'});
      y += 4;
    }

    doc.line(left, y, right, y);
    y += 4.5;
    doc.setFont('helvetica', 'bold');
    doc.text('Thank you! Visit Again.', center, y, {align: 'center'});

    doc.save(`${sale.invoice_number}-thermal-80mm.pdf`);
    return;
  }

  // A4 GST Tax Invoice
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const left = 14;
  const right = 196;
  let y = 16;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(15, 23, 42);
  doc.text(storeName, left, y);

  doc.setFontSize(11);
  doc.setTextColor(37, 99, 235);
  doc.text(business?.gstin ? 'TAX INVOICE' : 'RETAIL INVOICE', right, y, {align: 'right'});
  y += 6;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  if (addressParts) {
    doc.text(addressParts, left, y);
    y += 4.5;
  }
  const contactLine = [
    business?.phone ? `Phone: ${business.phone}` : '',
    business?.email ? `Email: ${business.email}` : '',
    business?.gstin ? `GSTIN: ${business.gstin}` : '',
  ]
    .filter(Boolean)
    .join('  |  ');
  if (contactLine) {
    doc.text(contactLine, left, y);
    y += 6;
  }

  doc.setDrawColor(226, 232, 240);
  doc.line(left, y, right, y);
  y += 7;

  // Invoice & Customer Metadata Row
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text('Bill To:', left, y);
  doc.text('Invoice Details:', 125, y);
  y += 5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(sale.customer_name || 'Walk-in Customer', left, y);
  doc.text(`Invoice No: ${sale.invoice_number}`, 125, y);
  y += 4.5;
  if (sale.customer_phone) {
    doc.text(`Mobile: ${sale.customer_phone}`, left, y);
  }
  doc.text(`Date: ${dateStr}`, 125, y);
  y += 4.5;
  doc.text(`Payment Mode: ${sale.payment_mode.toUpperCase()}`, 125, y);
  y += 8;

  // Table Header
  doc.setFillColor(248, 250, 252);
  doc.rect(left, y - 4.5, right - left, 8, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('#', left + 2, y);
  doc.text('Product Description', left + 9, y);
  doc.text('Qty', 110, y, {align: 'right'});
  doc.text('Rate', 132, y, {align: 'right'});
  doc.text('Disc', 148, y, {align: 'right'});
  doc.text('GST %', 166, y, {align: 'right'});
  doc.text('Amount', right - 2, y, {align: 'right'});
  y += 7;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);

  items.forEach((item, index) => {
    if (y > 255) {
      doc.addPage();
      y = 20;
    }
    const qtyLabel = item.display_weight ?? `${item.qty} ${item.unit ?? ''}`.trim();
    doc.text(String(index + 1), left + 2, y);
    const title = item.product_name.length > 42 ? `${item.product_name.slice(0, 41)}..` : item.product_name;
    doc.text(title, left + 9, y);
    doc.text(qtyLabel, 110, y, {align: 'right'});
    doc.text(item.unit_price.toFixed(2), 132, y, {align: 'right'});
    doc.text((item.discount_amount ?? 0).toFixed(2), 148, y, {align: 'right'});
    doc.text(`${item.gst_rate}%`, 166, y, {align: 'right'});
    doc.text(item.line_total.toFixed(2), right - 2, y, {align: 'right'});
    y += 5.5;
    doc.setDrawColor(241, 245, 249);
    doc.line(left, y - 2, right, y - 2);
  });

  y += 4;
  doc.setDrawColor(203, 213, 225);
  doc.line(120, y, right, y);
  y += 6;

  // Totals Block
  const addTotalRow = (label: string, value: string, bold = false) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(bold ? 10.5 : 9);
    doc.text(label, 125, y);
    doc.text(value, right - 2, y, {align: 'right'});
    y += bold ? 6.5 : 5;
  };

  addTotalRow('Gross Subtotal', moneyPdf(sale.subtotal));
  if (sale.discount_amount > 0) {
    addTotalRow('Total Discount', `-${moneyPdf(sale.discount_amount)}`);
  }
  addTotalRow('CGST', moneyPdf(cgst));
  addTotalRow('SGST', moneyPdf(sgst));
  addTotalRow('Grand Total', moneyPdf(sale.total_amount), true);

  if (sale.payment_splits && sale.payment_splits.length > 0) {
    y += 2;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text('Payment Breakdown:', left, y);
    y += 4.5;
    doc.setFont('helvetica', 'normal');
    for (const split of sale.payment_splits) {
      doc.text(`- ${split.mode.toUpperCase()}: ${moneyPdf(split.amount)}`, left + 2, y);
      y += 4.2;
    }
  }

  if (business?.upi_id) {
    y += 3;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(`UPI Payment ID: ${business.upi_id}`, left, y);
  }

  // Footer
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text('Computer-generated invoice via StockSmart AI.', left, 282);
  doc.text(`For ${storeName}`, right, 282, {align: 'right'});

  doc.save(`${sale.invoice_number}-A4-GST.pdf`);
}
