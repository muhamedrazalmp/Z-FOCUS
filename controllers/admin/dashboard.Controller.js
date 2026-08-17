import Order from "../../models/Order.js";
import { STATUS_CODES, STATUS_MESSAGES } from "../../utils/statusCodes.js";
import handleError from "../../utils/handleError.js";
import PDFDocument from 'pdfkit';
import ExcelJS from 'exceljs';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import Product from "../../models/products.js";
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const getDashboard = async (req, res) => {
  try {

    const filter = req.query.filter || 'monthly';
    const now = new Date();

    let grouping = {};
    let sortOrder = {};
    let matchStage = {};

    if (filter === 'yearly') {
      grouping = { year: { $year: "$createdAt" } };
      sortOrder = { "_id.year": 1 };

      const fiveYearsAgo = new Date(now.getFullYear() - 4, 0, 1); // last 5 years incl. current
      matchStage = { createdAt: { $gte: fiveYearsAgo } };

    } else if (filter === 'daily') {
      grouping = {
        year: { $year: "$createdAt" },
        month: { $month: "$createdAt" },
        day: { $dayOfMonth: "$createdAt" }
      };
      sortOrder = { "_id.year": 1, "_id.month": 1, "_id.day": 1 };

      const thirtyDaysAgo = new Date(now);
      thirtyDaysAgo.setDate(now.getDate() - 30);
      thirtyDaysAgo.setHours(0, 0, 0, 0);
      matchStage = { createdAt: { $gte: thirtyDaysAgo } };

    } else { // monthly
      grouping = {
        year: { $year: "$createdAt" },
        month: { $month: "$createdAt" }
      };
      sortOrder = { "_id.year": 1, "_id.month": 1 };

      const startOfYear = new Date(now.getFullYear(), 0, 1);
      matchStage = { createdAt: { $gte: startOfYear } };
    }

    const sales = await Order.aggregate([
      { $match: matchStage },              // ✅ was missing entirely
      { $group: { _id: grouping, revenue: { $sum: "$totalAmount" } } },
      { $sort: sortOrder }
    ]);

    const chartLabels = sales.map(s => {

      if (filter === 'yearly')
        return `${s._id.year}`;

      if (filter === 'daily')
        return `${s._id.day}/${s._id.month}/${s._id.year}`;

      return `${s._id.month}/${s._id.year}`;

    });

    const chartData = sales.map(s => s.revenue);

    const topProducts = await Order.aggregate([
      { $unwind: "$items" },
      {
        $group: {
          _id: "$items.product",
          totalSold: {
            $sum: "$items.quantity"
          }
        }
      },
      { $sort: { totalSold: -1 } },
      { $limit: 10 },
      {
        $lookup: {
          from: "products",
          localField: "_id",
          foreignField: "_id",
          as: "product"
        }
      },
      { $unwind: "$product" },
      {
        $project: {
          name: "$product.name",
          totalSold: 1
        }
      }
    ]);

    const topCategories = await Order.aggregate([
      { $unwind: "$items" },

      {
        $lookup: {
          from: "products",
          localField: "items.product",
          foreignField: "_id",
          as: "product"
        }
      },

      { $unwind: "$product" },

      {
        $lookup: {
          from: "categories",
          localField: "product.category",
          foreignField: "_id",
          as: "category"
        }
      },

      { $unwind: "$category" },

      {
        $group: {
          _id: "$category._id",
          name: {
            $first: "$category.name"
          },
          count: {
            $sum: 1
          }
        }
      },

      {
        $sort: {
          count: -1
        }
      },

      {
        $limit: 10
      }

    ]);

    const topBrands = await Order.aggregate([
      { $unwind: "$items" },

      {
        $lookup: {
          from: "products",
          localField: "items.product",
          foreignField: "_id",
          as: "product"
        }
      },
      { $unwind: "$product" },

      {
        $lookup: {
          from: "brands",
          localField: "product.brand",
          foreignField: "_id",
          as: "brand"
        }
      },
     
      { $unwind: { path: "$brand", preserveNullAndEmptyArrays: true } },

      {
        $group: {
          _id: "$brand._id",
          name: { $first: "$brand.name" },
          revenue: {
            $sum: {
              $multiply: ["$items.quantity", "$items.price"]
            }
          }
        }
      },

      { $sort: { revenue: -1 } },
      { $limit: 10 },

      {
        $project: {
          name: 1,
          revenue: 1,
          _id: 0
        }
      }
    ]);

    const cleanedBrands = topBrands.map(b => ({
      name: b.name || "Unknown",
      revenue: b.revenue || 0
    }));


    return res.render("admin/dashboard", {

      chartLabels,

      chartData,

      topProducts,

      topCategories,

      topBrands: cleanedBrands,

      currentFilter: filter,

      currentRoute: "/admin/dashboard"

    });

  } catch (err) {

    handleError(res, err, {

      statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,

      message: "GET ADMIN DASHBOARD FAILED"

    });

  }
};

export const getSalesReport = async (req, res) => {
  try {
    const { range, startDate, endDate } = req.query;

    const page = parseInt(req.query.page) || 1;
    const limit = 7;
    const skip = (page - 1) * limit;

    let filter = {};

    const now = new Date();
    let start, end;

    if (range === "daily") {
      start = new Date(now.setHours(0, 0, 0, 0));
      end = new Date();
    }

    if (range === "weekly") {
      const day = now.getDay();
      start = new Date(now);
      start.setDate(now.getDate() - day);
      start.setHours(0, 0, 0, 0);
      end = new Date();
    }

    if (range === "yearly") {
      start = new Date(now.getFullYear(), 0, 1);
      end = new Date();
    }

    if (startDate && endDate) {
      start = new Date(startDate);
      end = new Date(endDate);
    }

    if (start && end) {
      filter.createdAt = {
        $gte: start,
        $lte: end
      };
    }

    const orders = await Order.find(filter)
      .populate("user", "username email")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    let totalOrders = await Order.countDocuments(filter);
    let totalAmount = 0;
    let totalDiscount = 0;

    orders.forEach((order) => {
      totalAmount += order.totalAmount || 0;
      totalDiscount += order.couponDiscount || 0;
    });

    const stats = {
      totalOrders,
      totalAmount,
      totalDiscount
    };

    const totalPages = Math.ceil(totalOrders / limit);

    return res.render("admin/salesReport", {
      orders,
      stats,
      range: range || "",
      startDate: startDate || "",
      endDate: endDate || "",
      totalPages,
      currentPage: page,
      currentRoute: "/admin/salesReport"
    });

  } catch (err) {

    handleError(res, err, {
      statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
      message: "GET SALES REPORT FAILED"
    });

  }
};

function buildSalesReportFilter({ range, startDate, endDate }) {
  const now = new Date();
  let start, end;
 
  if (range === "daily") {
    start = new Date(now.setHours(0, 0, 0, 0));
    end = new Date();
  }
 
  if (range === "weekly") {
    const day = now.getDay();
    start = new Date(now);
    start.setDate(now.getDate() - day);
    start.setHours(0, 0, 0, 0);
    end = new Date();
  }
 
  if (range === "yearly") {
    start = new Date(now.getFullYear(), 0, 1);
    end = new Date();
  }
 
  if (startDate && endDate) {
    start = new Date(startDate);
    end = new Date(endDate);
  }
 
  const filter = {};
  if (start && end) {
    filter.createdAt = { $gte: start, $lte: end };
  }
  return filter;
}
 
function getDateRangeLabel({ range, startDate, endDate }) {
  if (startDate && endDate) {
    const s = new Date(startDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
    const e = new Date(endDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
    return `${s} - ${e}`;
  }
  if (range === 'daily') return 'Today';
  if (range === 'weekly') return 'This Week';
  if (range === 'yearly') return 'This Year';
  return 'All Time';
}

export const exportSalesReportExcel = async (req, res) => {
  try {
    const { range, startDate, endDate } = req.query;
    const filter = buildSalesReportFilter({ range, startDate, endDate });
 
    const orders = await Order.find(filter)
      .populate("user", "username email")
      .sort({ createdAt: -1 });
 
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Z-Focus Admin';
    workbook.created = new Date();
 
    const sheet = workbook.addWorksheet('Sales Report');
 
    // ---- title banner (kept from your version) ----
    sheet.mergeCells('A1:G1');
    sheet.getCell('A1').value = 'Z-Focus — Sales Report';
    sheet.getCell('A1').font = { size: 16, bold: true, color: { argb: 'FFD4AF37' } };
    sheet.getCell('A1').alignment = { horizontal: 'center' };
 
    sheet.mergeCells('A2:G2');
    sheet.getCell('A2').value =
      `Date Range: ${getDateRangeLabel({ range, startDate, endDate })}   |   Generated: ${new Date().toLocaleString('en-IN')}   |   Records: ${orders.length}`;
    sheet.getCell('A2').font = { size: 11, italic: true, color: { argb: 'FF555555' } };
    sheet.getCell('A2').alignment = { horizontal: 'center' };
 
    sheet.addRow([]); // row 3 spacer
 
    // ---- header row (row 4) — same dark-fill/gold-text style as dashboard ----
    const headerRow = sheet.addRow([
      'Date', 'Order ID', 'Customer', 'Customer Email',
      'Amount (₹)', 'Coupon Discount (₹)', 'Final Amount (₹)'
    ]);
    headerRow.font = { bold: true, color: { argb: 'FFD4AF37' } };
    headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1a1a1a' } };
    headerRow.eachCell((cell) => {
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFD4AF37' } },
        left: { style: 'thin', color: { argb: 'FFD4AF37' } },
        bottom: { style: 'thin', color: { argb: 'FFD4AF37' } },
        right: { style: 'thin', color: { argb: 'FFD4AF37' } }
      };
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
    });
 
    sheet.autoFilter = { from: 'A4', to: 'G4' };
    sheet.views = [{ state: 'frozen', ySplit: 4 }];
 
    // ---- column widths (set directly, since headers are already written) ----
    sheet.getColumn(1).width = 16; // Date
    sheet.getColumn(2).width = 18; // Order ID
    sheet.getColumn(3).width = 22; // Customer
    sheet.getColumn(4).width = 26; // Email
    sheet.getColumn(5).width = 16; // Amount
    sheet.getColumn(6).width = 20; // Discount
    sheet.getColumn(7).width = 18; // Final
 
    // ---- data rows ----
    let totalAmountSum = 0;
    let totalDiscountSum = 0;
    let totalFinalSum = 0;
 
    orders.forEach((order) => {
      const amount = order.totalAmount || 0;
      const discount = order.couponDiscount || 0;
      const final = amount - discount;
 
      totalAmountSum += amount;
      totalDiscountSum += discount;
      totalFinalSum += final;
 
      const row = sheet.addRow([
        new Date(order.createdAt),
        order.orderId || 'N/A',
        order.user ? (order.user.username || 'No username') : 'Deleted User',
        order.user ? (order.user.email || '') : '',
        amount,
        discount,
        final
      ]);
 
      row.getCell(1).numFmt = 'dd/mm/yyyy';
      row.getCell(5).numFmt = '₹#,##0.00';
      row.getCell(6).numFmt = '₹#,##0.00';
      row.getCell(7).numFmt = '₹#,##0.00';
 
      row.eachCell((cell) => {
        cell.border = {
          top: { style: 'thin', color: { argb: 'FF333333' } },
          left: { style: 'thin', color: { argb: 'FF333333' } },
          bottom: { style: 'thin', color: { argb: 'FF333333' } },
          right: { style: 'thin', color: { argb: 'FF333333' } }
        };
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
      });
    });
 
    // ---- summary row ----
    sheet.addRow([]);
    const summaryRow = sheet.addRow([
      'TOTAL', '', '', '',
      totalAmountSum, totalDiscountSum, totalFinalSum
    ]);
    summaryRow.font = { bold: true, color: { argb: 'FFD4AF37' } };
    summaryRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1a1a1a' } };
    summaryRow.getCell(5).numFmt = '₹#,##0.00';
    summaryRow.getCell(6).numFmt = '₹#,##0.00';
    summaryRow.getCell(7).numFmt = '₹#,##0.00';
    summaryRow.eachCell((cell) => {
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFD4AF37' } },
        left: { style: 'thin', color: { argb: 'FFD4AF37' } },
        bottom: { style: 'thin', color: { argb: 'FFD4AF37' } },
        right: { style: 'thin', color: { argb: 'FFD4AF37' } }
      };
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
    });
 
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename=sales-report-${new Date().toISOString().split('T')[0]}.xlsx`
    );
 
    await workbook.xlsx.write(res);
    res.end();
 
  } catch (err) {
    console.error('Excel Export Error:', err);
    res.status(STATUS_CODES.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: 'Failed to export Excel file'
    });
  }
};

function drawStatsCards(doc, { totalOrders, totalAmountSum, totalDiscountSum, totalFinalSum }, x, y) {
  const cardWidth = 180;
  const cardHeight = 50;
  const gap = 15;
 
  const cards = [
    { label: 'TOTAL ORDERS', value: String(totalOrders), color: '#D4AF37' },
    { label: 'TOTAL REVENUE', value: `Rs. ${totalAmountSum.toFixed(2)}`, color: '#D4AF37' },
    { label: 'TOTAL DISCOUNT', value: `- Rs. ${totalDiscountSum.toFixed(2)}`, color: '#dc3545' },
    { label: 'NET REVENUE', value: `Rs. ${totalFinalSum.toFixed(2)}`, color: '#22c55e' }
  ];
 
  cards.forEach((card, i) => {
    const cx = x + i * (cardWidth + gap);
    doc.rect(cx, y, cardWidth, cardHeight).fillOpacity(0.08).fill('#D4AF37').fillOpacity(1);
    doc.rect(cx, y, cardWidth, cardHeight).strokeOpacity(0.3).stroke('#D4AF37').strokeOpacity(1);
 
    doc.fontSize(9).fillColor('#666666').font('Helvetica')
      .text(card.label, cx + 10, y + 8, { width: cardWidth - 20 });
 
    doc.fontSize(16).fillColor(card.color).font('Helvetica-Bold')
      .text(card.value, cx + 10, y + 22, { width: cardWidth - 20 });
  });
 
  doc.fillColor('#000000').font('Helvetica').fontSize(10);
  return y + cardHeight + 25;
}

function drawTable(doc, { title, columns, rows, startY }) {
  const marginLeft = doc.page.margins.left;
  const marginBottom = doc.page.margins.bottom;
  const pageHeight = doc.page.height;
  const rowHeight = 22;
  const headerHeight = 24;

  let y = startY;

  // ---- table title ----
  if (title) {
    doc.font('Helvetica-Bold').fontSize(12).fillColor('#D4AF37')
      .text(title, marginLeft, y);
    y += 20;
  }

  const drawHeader = (yPos) => {
    let x = marginLeft;
    const headerRowTop = yPos;

    doc.rect(marginLeft, headerRowTop, columns.reduce((sum, c) => sum + c.width, 0), headerHeight)
      .fill('#1a1a1a');

    columns.forEach(col => {
      doc.font('Helvetica-Bold').fontSize(9).fillColor('#D4AF37')
        .text(col.header, x + 5, headerRowTop + 7, { width: col.width - 10, align: 'left' });
      x += col.width;
    });

    // border around header
    x = marginLeft;
    columns.forEach(col => {
      doc.rect(x, headerRowTop, col.width, headerHeight).strokeColor('#D4AF37').stroke();
      x += col.width;
    });

    return headerRowTop + headerHeight;
  };

  y = drawHeader(y);

  rows.forEach((row, i) => {
    // page-break check
    if (y + rowHeight > pageHeight - marginBottom) {
      doc.addPage();
      y = doc.page.margins.top;
      y = drawHeader(y);
    }

    let x = marginLeft;
    const rowTop = y;
    const bgColor = i % 2 === 0 ? '#ffffff' : '#f7f7f7';

    doc.rect(marginLeft, rowTop, columns.reduce((sum, c) => sum + c.width, 0), rowHeight)
      .fill(bgColor);

    columns.forEach(col => {
      doc.font('Helvetica').fontSize(8).fillColor('#222222')
        .text(String(row[col.key] ?? ''), x + 5, rowTop + 6, {
          width: col.width - 10,
          align: 'left',
          ellipsis: true
        });
      x += col.width;
    });

    // cell borders
    x = marginLeft;
    columns.forEach(col => {
      doc.rect(x, rowTop, col.width, rowHeight).strokeColor('#dddddd').stroke();
      x += col.width;
    });

    y += rowHeight;
  });

  doc.fillColor('#000000');
  return y;
}

export const exportSalesReportPDF = async (req, res) => {
  try {
    const { range, startDate, endDate } = req.query;
    const filter = buildSalesReportFilter({ range, startDate, endDate });
 
    const orders = await Order.find(filter)
      .populate("user", "username email")
      .sort({ createdAt: -1 });
 
    let totalAmountSum = 0;
    let totalDiscountSum = 0;
    let totalFinalSum = 0;
 
    orders.forEach((order) => {
      const amount = order.totalAmount || 0;
      const discount = order.couponDiscount || 0;
      totalAmountSum += amount;
      totalDiscountSum += discount;
      totalFinalSum += amount - discount;
    });
 
    const doc = new PDFDocument({ layout: 'landscape', margin: 30, size: 'A4', bufferPages: true });
 
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename=sales-report-${new Date().toISOString().split('T')[0]}.pdf`
    );
    doc.pipe(res);
 
    // ---- header, same look as exportDashboardPDF ----
    doc.font('Helvetica-Bold').fontSize(18).fillColor('#D4AF37')
      .text('Z-FOCUS', { align: 'center' });
    doc.moveDown(0.1);
    doc.font('Helvetica-Bold').fontSize(14).fillColor('#000000')
      .text('Sales Report', { align: 'center' });
    doc.moveDown(0.3);
    doc.font('Helvetica').fontSize(10).fillColor('#555555')
      .text(
        `Date Range: ${getDateRangeLabel({ range, startDate, endDate })}   |   Generated: ${new Date().toLocaleString('en-IN')}   |   Records: ${orders.length}`,
        { align: 'center' }
      );
    doc.moveDown(1);
    doc.fillColor('#000000');
 
    // ---- stat cards ----
    const statsY = drawStatsCards(
      doc,
      { totalOrders: orders.length, totalAmountSum, totalDiscountSum, totalFinalSum },
      doc.page.margins.left,
      doc.y
    );
 
    // ---- table via the same reusable helper the dashboard uses ----
    const columns = [
      { key: 'date', header: 'Date', width: 90 },
      { key: 'orderId', header: 'Order ID', width: 110 },
      { key: 'customer', header: 'Customer', width: 150 },
      { key: 'email', header: 'Email', width: 180 },
      { key: 'amount', header: 'Amount (Rs.)', width: 110 },
      { key: 'discount', header: 'Discount (Rs.)', width: 110 },
      { key: 'final', header: 'Final (Rs.)', width: 100 }
    ];
 
    const rows = orders.map(order => {
      const amount = order.totalAmount || 0;
      const discount = order.couponDiscount || 0;
      return {
        date: new Date(order.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }),
        orderId: order.orderId || 'N/A',
        customer: order.user ? (order.user.username || 'No username') : 'Deleted User',
        email: order.user ? (order.user.email || '') : '',
        amount: amount.toFixed(2),
        discount: discount.toFixed(2),
        final: (amount - discount).toFixed(2)
      };
    });
 
    if (rows.length === 0) {
      doc.fontSize(11).fillColor('#999999')
        .text('No data available for the selected date range.', doc.page.margins.left, statsY, { align: 'center' });
    } else {
      drawTable(doc, {
        title: 'Order Details',
        columns,
        rows,
        startY: statsY
      });
    }
 
    doc.end();
 
  } catch (err) {
    console.error('PDF Export Error:', err);
    res.status(STATUS_CODES.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: 'Failed to export PDF file: ' + err.message
    });
  }
};