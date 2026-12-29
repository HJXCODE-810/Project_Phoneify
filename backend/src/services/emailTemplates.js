// Email HTML Templates for Phoneify
const { orderDeviceName } = require('../utils/orderDeviceName');
const escapeEmailHtml = value => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');

const getEmailHeader = () => `
  <div style="background-color: #047857; background-image: linear-gradient(135deg, #10b981 0%, #059669 100%); padding: 30px 20px; text-align: center;">
    <h1 style="color: white; margin: 0; font-size: 32px; font-weight: bold;">📱 Phoneify</h1>
    <p style="color: rgba(255,255,255,0.9); margin: 10px 0 0 0; font-size: 14px;">Your Trusted Phone Marketplace</p>
  </div>
`;

const getSupportContactDetailsHtml = () => {
  const lines = [];
  if (process.env.SUPPORT_EMAIL) {
    lines.push(`<p style="color: #6b7280; margin: 5px 0; font-size: 14px;">Email: <a href="mailto:${process.env.SUPPORT_EMAIL}" style="color: #10b981; text-decoration: none;">${process.env.SUPPORT_EMAIL}</a></p>`);
  }
  if (process.env.SUPPORT_PHONE) {
    lines.push(`<p style="color: #6b7280; margin: 5px 0; font-size: 14px;">Phone: <a href="tel:${process.env.SUPPORT_PHONE}" style="color: #10b981; text-decoration: none;">${process.env.SUPPORT_PHONE}</a></p>`);
  }
  return lines.length ? lines.join('\n') : '<p style="color: #6b7280; margin: 5px 0; font-size: 14px;">Contact Phoneify support for help.</p>';
};

const getSupportEmailHtmlLink = () => process.env.SUPPORT_EMAIL
  ? `<a href="mailto:${process.env.SUPPORT_EMAIL}" style="color: #10b981;">${process.env.SUPPORT_EMAIL}</a>`
  : 'Phoneify support';

const getEmailFooter = () => `
  <div style="background-color: #f9fafb; padding: 30px 20px; text-align: center; margin-top: 40px;">
    <div style="margin-bottom: 20px;">
      <h3 style="color: #1f2937; margin: 0 0 10px 0; font-size: 18px;">Contact Us</h3>
      ${getSupportContactDetailsHtml()}
    </div>
    <div style="border-top: 1px solid #e5e7eb; padding-top: 20px;">
      <p style="color: #9ca3af; margin: 0; font-size: 12px;">
        © ${new Date().getFullYear()} Phoneify. All rights reserved.
      </p>
      <p style="color: #9ca3af; margin: 10px 0 0 0; font-size: 12px;">
        Making tech sustainable ♻️
      </p>
    </div>
  </div>
`;

const getEmailWrapper = (content) => `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Phoneify</title>
</head>
<body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; background-color: #f3f4f6;">
  <div style="max-width: 660px; margin: 0 auto; background-color: white; box-shadow: 0 4px 6px rgba(0,0,0,0.1);">
    ${getEmailHeader()}
    <div style="padding: 40px 30px;">
      ${content}
    </div>
    ${getEmailFooter()}
  </div>
</body>
</html>
`;

function getDeliveryUpdateHtml({ deviceName, dateLabel, tentativeTime, executiveName }) {
  const scheduled = Boolean(tentativeTime);
  let dashboardUrl = 'https://g-s-delhi.vercel.app/dashboard';
  try {
    const configured = new URL('/dashboard', process.env.FRONTEND_URL || dashboardUrl);
    if (configured.protocol === 'https:' || configured.protocol === 'http:') dashboardUrl = configured.href;
  } catch { /* Keep the existing dashboard link if configuration is invalid. */ }
  return getEmailWrapper(`
    <h2 style="color:#1f2937;font-size:24px;margin:0 0 12px;">${scheduled ? 'Your tentative delivery is scheduled' : 'Your delivery executive is assigned'}</h2>
    <p style="color:#4b5563;font-size:16px;line-height:1.6;">${scheduled ? 'Your executive will coordinate your delivery. Here are your tentative arrival details.' : 'Your executive will confirm a tentative arrival day and time within your delivery window.'}</p>
    <div style="background-color:#ecfdf5;border-left:4px solid #059669;border-radius:12px;padding:24px;margin:24px 0;">
      <p style="color:#065f46;font-weight:700;margin:0 0 12px;font-size:20px;">${escapeEmailHtml(deviceName)}</p>
      <p style="color:#374151;margin:0 0 6px;font-size:14px;">${scheduled ? 'Tentative delivery day' : 'Delivery due by'}</p>
      <p style="color:#111827;font-weight:700;margin:0 0 12px;font-size:18px;">${escapeEmailHtml(dateLabel)}</p>
      ${scheduled ? `<p style="color:#374151;margin:0;font-size:14px;">Tentative time: <strong>${escapeEmailHtml(tentativeTime)} IST</strong></p>` : ''}
      ${executiveName ? `<p style="color:#374151;margin:12px 0 0;font-size:14px;">Executive: <strong>${escapeEmailHtml(executiveName)}</strong></p>` : ''}
    </div>
    <p style="color:#4b5563;font-size:14px;line-height:1.6;">You can see the latest delivery details in your Phoneify dashboard.</p>
    <a href="${escapeEmailHtml(dashboardUrl)}" style="display:inline-block;background-color:#047857;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:600;">View your orders</a>
  `);
}

// OTP Email Template
function getOtpEmailHtml(code, expiryMinutes = 5) {
  const content = `
    <div style="text-align: center;">
      <h2 style="color: #1f2937; font-size: 24px; margin: 0 0 20px 0;">Your Login Code</h2>
      <p style="color: #6b7280; font-size: 16px; margin: 0 0 30px 0;">
        Use this code to complete your login to Phoneify:
      </p>
      <div style="background: linear-gradient(135deg, #10b981 0%, #059669 100%); border-radius: 12px; padding: 30px; margin: 0 0 30px 0;">
        <p style="color: white; font-size: 40px; font-weight: bold; margin: 0; letter-spacing: 8px; font-family: 'Courier New', monospace;">
          ${code}
        </p>
      </div>
      <p style="color: #9ca3af; font-size: 14px; margin: 0 0 10px 0;">
        ⏱️ This code expires in <strong>${expiryMinutes} minutes</strong>
      </p>
      <p style="color: #9ca3af; font-size: 14px; margin: 0;">
        If you didn't request this code, please ignore this email.
      </p>
    </div>
  `;
  return getEmailWrapper(content);
}

// Order Confirmation Email Template
function getOrderConfirmationHtml(order) {
  const { phoneId, deliveryAddress, status } = order;
  
  const content = `
    <div>
      <h2 style="color: #1f2937; font-size: 24px; margin: 0 0 10px 0;">🎉 Order Confirmed!</h2>
      <p style="color: #6b7280; font-size: 16px; margin: 0 0 30px 0;">
        Thank you for your purchase. Your order has been successfully placed.
      </p>
      
      <div style="background-color: #f9fafb; border-radius: 12px; padding: 25px; margin: 0 0 30px 0; border-left: 4px solid #10b981;">
        <h3 style="color: #1f2937; font-size: 16px; margin: 0 0 15px 0;">📦 Order Details</h3>
        <table style="width: 100%; border-collapse: collapse;">
          <tr>
            <td style="padding: 8px 0; color: #6b7280; font-size: 14px;">Status:</td>
            <td style="padding: 8px 0;">
              <span style="background-color: #fef3c7; color: #92400e; padding: 4px 12px; border-radius: 12px; font-size: 12px; font-weight: 600;">
                ${status.toUpperCase()}
              </span>
            </td>
          </tr>
        </table>
      </div>

      <div style="background-color: #ecfdf5; border-radius: 12px; padding: 25px; margin: 0 0 30px 0;">
        <h3 style="color: #1f2937; font-size: 16px; margin: 0 0 15px 0;">📱 Phone Details</h3>
        <table style="width: 100%; border-collapse: collapse;">
          <tr>
            <td style="padding: 8px 0; color: #6b7280; font-size: 14px; width: 40%;">Model:</td>
            <td style="padding: 8px 0; color: #1f2937; font-size: 14px; font-weight: 600;">${phoneId.model}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; color: #6b7280; font-size: 14px;">Storage:</td>
            <td style="padding: 8px 0; color: #1f2937; font-size: 14px;">${phoneId.storage}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; color: #6b7280; font-size: 14px;">Condition:</td>
            <td style="padding: 8px 0; color: #1f2937; font-size: 14px;">${phoneId.condition}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; color: #6b7280; font-size: 14px;">Price:</td>
            <td style="padding: 8px 0; color: #10b981; font-size: 18px; font-weight: bold;">₹${phoneId.price.toLocaleString()}</td>
          </tr>
        </table>
      </div>

      <div style="background-color: #f9fafb; border-radius: 12px; padding: 25px; margin: 0 0 30px 0;">
        <h3 style="color: #1f2937; font-size: 16px; margin: 0 0 15px 0;">🏠 Delivery Address</h3>
        <p style="color: #6b7280; font-size: 14px; margin: 0; line-height: 1.6;">
          ${deliveryAddress}
        </p>
      </div>

      <div style="background: linear-gradient(135deg, #dbeafe 0%, #bfdbfe 100%); border-radius: 12px; padding: 20px; margin: 0 0 20px 0;">
        <p style="color: #1e40af; font-size: 14px; margin: 0; text-align: center;">
          <strong>What's Next?</strong><br>
          We'll assign an executive shortly who will contact you for delivery arrangements.
        </p>
      </div>

      <p style="color: #6b7280; font-size: 14px; margin: 0 0 10px 0;">
        You can track your order status anytime in your dashboard.
      </p>
      <p style="color: #1f2937; font-size: 14px; margin: 0;">
        Thank you for choosing Phoneify! 🙏
      </p>
    </div>
  `;
  return getEmailWrapper(content);
}

// Order Cancellation Email Template
function getOrderCancellationHtml(order) {
  const isTradeIn = order.isTradeIn;
  
  // Get order details based on type
  let orderDetails = '';
  if (isTradeIn && order.tradeInDetails) {
    orderDetails = `
      <p style="color: #6b7280; font-size: 14px; margin: 0 0 8px 0;">
        <strong>Type:</strong> Trade-in Request
      </p>
      <p style="color: #6b7280; font-size: 14px; margin: 0 0 8px 0;">
        <strong>Device:</strong> ${order.tradeInDetails.model} (${order.tradeInDetails.storage})
      </p>
      <p style="color: #6b7280; font-size: 14px; margin: 0;">
        <strong>Offer Price:</strong> ₹${order.tradeInDetails.calculatedPrice?.toLocaleString() || 'N/A'}
      </p>
    `;
  } else if (order.phoneId) {
    orderDetails = `
      <p style="color: #6b7280; font-size: 14px; margin: 0 0 8px 0;">
        <strong>Type:</strong> Purchase Order
      </p>
      <p style="color: #6b7280; font-size: 14px; margin: 0 0 8px 0;">
        <strong>Phone:</strong> ${order.phoneId.model} (${order.phoneId.storage})
      </p>
      <p style="color: #6b7280; font-size: 14px; margin: 0 0 8px 0;">
        <strong>Condition:</strong> ${order.phoneId.condition}
      </p>
      <p style="color: #6b7280; font-size: 14px; margin: 0;">
        <strong>Price:</strong> ₹${order.phoneId.price.toLocaleString()}
      </p>
    `;
  } else {
    orderDetails = `
      <p style="color: #6b7280; font-size: 14px; margin: 0;">
        <strong>Order Type:</strong> ${isTradeIn ? 'Trade-in Request' : 'Purchase Order'}
      </p>
    `;
  }
  
  const content = `
    <div style="text-align: center;">
      <table style="margin: 0 auto 20px; width: 80px; height: 80px;">
        <tr>
          <td style="background-color: #fee2e2; width: 80px; height: 80px; border-radius: 50%; text-align: center; vertical-align: middle;">
            <span style="font-size: 40px; line-height: 80px;">❌</span>
          </td>
        </tr>
      </table>
      <h2 style="color: #1f2937; font-size: 24px; margin: 0 0 10px 0;">${isTradeIn ? 'Trade-in Request' : 'Order'} Cancelled</h2>
      <p style="color: #6b7280; font-size: 16px; margin: 0 0 30px 0;">
        Your ${isTradeIn ? 'trade-in request' : 'order'} for <strong>${escapeEmailHtml(orderDeviceName(order))}</strong> has been cancelled successfully.
      </p>
      
      <div style="background-color: #f9fafb; border-radius: 12px; padding: 25px; margin: 0 0 30px 0; text-align: left;">
        <h3 style="color: #1f2937; font-size: 16px; margin: 0 0 15px 0;">Cancelled ${isTradeIn ? 'Request' : 'Order'} Details</h3>
        ${orderDetails}
      </div>

      <p style="color: #6b7280; font-size: 14px; margin: 0 0 10px 0;">
        If you cancelled by mistake or have any questions, please contact us.
      </p>
      <p style="color: #1f2937; font-size: 14px; margin: 0;">
        We hope to serve you again soon! 🙏
      </p>
    </div>
  `;
  return getEmailWrapper(content);
}

// Trade-in Customer Confirmation Email (Simple - No Deductions)
function getTradeInCustomerConfirmationHtml(order) {
  const tradeInDetails = order.tradeInDetails || {};
  const brand = tradeInDetails.model && tradeInDetails.model.toLowerCase().includes('iphone')
    ? 'Apple'
    : tradeInDetails.brand || 'Unknown';
  const finalPrice = tradeInDetails.calculatedPrice ?? tradeInDetails.approxPrice ?? 0;
  
  const content = `
    <div>
      <h2 style="color: #1f2937; font-size: 24px; margin: 0 0 10px 0;">✅ Sell Request Received</h2>
      <p style="color: #6b7280; font-size: 16px; margin: 0 0 30px 0;">
        Thank you for choosing Phoneify! We've received your sell request.
      </p>
      
      <div style="background-color: #f9fafb; border-radius: 12px; padding: 25px; margin: 0 0 30px 0; border-left: 4px solid #10b981;">
        <h3 style="color: #1f2937; font-size: 16px; margin: 0 0 15px 0;">📋 Request Details</h3>
        <table style="width: 100%; border-collapse: collapse;">
          <tr>
            <td style="padding: 8px 0; color: #6b7280; font-size: 14px;">Status:</td>
            <td style="padding: 8px 0;">
              <span style="background-color: #fef3c7; color: #92400e; padding: 4px 12px; border-radius: 12px; font-size: 12px; font-weight: 600;">
                PENDING VERIFICATION
              </span>
            </td>
          </tr>
        </table>
      </div>

      <div style="background-color: #ecfdf5; border-radius: 12px; padding: 25px; margin: 0 0 30px 0;">
        <h3 style="color: #1f2937; font-size: 16px; margin: 0 0 15px 0;">📱 Your Device</h3>
        <table style="width: 100%; border-collapse: collapse;">
          <tr>
            <td style="padding: 8px 0; color: #6b7280; font-size: 14px; width: 40%;">Brand:</td>
            <td style="padding: 8px 0; color: #1f2937; font-size: 14px; font-weight: 600;">${brand}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; color: #6b7280; font-size: 14px;">Model:</td>
            <td style="padding: 8px 0; color: #1f2937; font-size: 14px;">${tradeInDetails.model}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; color: #6b7280; font-size: 14px;">Storage:</td>
            <td style="padding: 8px 0; color: #1f2937; font-size: 14px;">${tradeInDetails.storage}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; color: #6b7280; font-size: 14px;">Estimated trade-in offer:</td>
            <td style="padding: 8px 0; color: #10b981; font-size: 20px; font-weight: bold;">₹${finalPrice.toLocaleString()}</td>
          </tr>
        </table>
      </div>

      <div style="background-color: #f9fafb; border-radius: 12px; padding: 25px; margin: 0 0 30px 0;">
        <h3 style="color: #1f2937; font-size: 16px; margin: 0 0 15px 0;">📍 Pickup Address</h3>
        <p style="color: #6b7280; font-size: 14px; margin: 0; line-height: 1.6;">
          ${tradeInDetails.pickupAddress || 'Not provided'}
        </p>
      </div>

      <div style="background: linear-gradient(135deg, #dbeafe 0%, #bfdbfe 100%); border-radius: 12px; padding: 20px; margin: 0 0 20px 0;">
        <p style="color: #1e40af; font-size: 14px; margin: 0; text-align: center; line-height: 1.6;">
          <strong>🚀 What's Next?</strong><br>
          Our executive will reach out shortly to schedule a pickup.<br>
          The final price will be confirmed after physical verification of your device.<br>
          <span style="font-size: 12px; opacity: 0.8;">A detailed bill will be sent after confirmation.</span>
        </p>
      </div>

      <p style="color: #1f2937; font-size: 14px; margin: 0;">
        Thank you for making tech sustainable with Phoneify! ♻️
      </p>
    </div>
  `;
  return getEmailWrapper(content);
}

// Trade-in Invoice Email Template (Full Details with Deductions - For Admin)
function getTradeInInvoiceHtml(order) {
  const orderId = order._id.toString().slice(-8).toUpperCase();
  const tradeInDetails = order.tradeInDetails || {};
  const isModernFlow = tradeInDetails.workflow === 'sell-phone-v2';
  const brand = tradeInDetails.model && tradeInDetails.model.toLowerCase().includes('iphone')
    ? 'Apple'
    : tradeInDetails.brand || 'Unknown';
  const approxPrice = tradeInDetails.approxPrice ?? tradeInDetails.basePrice ?? 0;
  const finalPrice = tradeInDetails.calculatedPrice ?? approxPrice;
  const breakdown = Array.isArray(tradeInDetails.questionAnswers)
    ? tradeInDetails.questionAnswers
    : tradeInDetails.breakdown || [];

  let condition = 'Excellent';
  if (!isModernFlow && (tradeInDetails.screenDamage || tradeInDetails.bodyDamage || tradeInDetails.batteryReplaced)) {
    if (tradeInDetails.screenDamage) {
      condition = 'Fair';
    } else if (tradeInDetails.bodyDamage || tradeInDetails.batteryReplaced) {
      condition = 'Good';
    }
  }

  const breakdownHtml = isModernFlow && breakdown.length
    ? `
      <div style="margin-top: 20px;">
        <h4 style="color: #1f2937; font-size: 15px; margin: 0 0 10px 0;">Deduction Summary</h4>
        <ul style="list-style: none; padding: 0; margin: 0;">
          ${breakdown
            .map(
              (item) => `
                <li style="display: flex; justify-content: space-between; padding: 6px 0; border-bottom: 1px solid #f3f4f6; font-size: 13px; color: #4b5563;">
                  <span>${item.questionTitle}: ${item.label}</span>
                  <strong style="color: #dc2626;">-₹${item.deduction}</strong>
                </li>
              `
            )
            .join('')}
        </ul>
      </div>
    `
    : '';

  const accessoriesHtml = isModernFlow && tradeInDetails.accessories?.length
    ? `
      <p style="color: #6b7280; font-size: 14px; margin: 10px 0 0 0;">
        <strong>Accessories:</strong> ${tradeInDetails.accessories.join(', ')}
      </p>
    `
    : '';

  const priceSummary = isModernFlow
    ? `
        <tr>
          <td style="padding: 8px 0; color: #6b7280; font-size: 14px;">Approx. showroom resale:</td>
          <td style="padding: 8px 0; color: #1f2937; font-size: 14px; font-weight: 600;">₹${approxPrice.toLocaleString()}</td>
        </tr>
        <tr>
          <td style="padding: 8px 0; color: #6b7280; font-size: 14px;">Locked quote:</td>
          <td style="padding: 8px 0; color: #10b981; font-size: 20px; font-weight: bold;">₹${finalPrice.toLocaleString()}</td>
        </tr>
    `
    : `
        <tr>
          <td style="padding: 8px 0; color: #6b7280; font-size: 14px;">Estimated Value:</td>
          <td style="padding: 8px 0; color: #10b981; font-size: 18px; font-weight: bold;">₹${finalPrice.toLocaleString()}</td>
        </tr>
    `;
  
  const content = `
    <div>
      <h2 style="color: #1f2937; font-size: 24px; margin: 0 0 10px 0;">🔄 Trade-in Request Received</h2>
      <p style="color: #6b7280; font-size: 16px; margin: 0 0 30px 0;">
        Thank you for choosing to trade-in your device with Phoneify!
      </p>
      
      <div style="background-color: #f9fafb; border-radius: 12px; padding: 25px; margin: 0 0 30px 0; border-left: 4px solid #10b981;">
        <h3 style="color: #1f2937; font-size: 16px; margin: 0 0 15px 0;">📋 Trade-in Details</h3>
        <table style="width: 100%; border-collapse: collapse;">
          <tr>
            <td style="padding: 8px 0; color: #6b7280; font-size: 14px; width: 40%;">Request ID:</td>
            <td style="padding: 8px 0; color: #1f2937; font-size: 14px; font-weight: 600;">#${orderId}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; color: #6b7280; font-size: 14px;">Status:</td>
            <td style="padding: 8px 0;">
              <span style="background-color: #fef3c7; color: #92400e; padding: 4px 12px; border-radius: 12px; font-size: 12px; font-weight: 600;">
                PENDING
              </span>
            </td>
          </tr>
        </table>
      </div>

      <div style="background-color: #ecfdf5; border-radius: 12px; padding: 25px; margin: 0 0 30px 0;">
        <h3 style="color: #1f2937; font-size: 16px; margin: 0 0 15px 0;">📱 Your Device</h3>
        <table style="width: 100%; border-collapse: collapse;">
          <tr>
            <td style="padding: 8px 0; color: #6b7280; font-size: 14px; width: 40%;">Brand:</td>
            <td style="padding: 8px 0; color: #1f2937; font-size: 14px; font-weight: 600;">${brand}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; color: #6b7280; font-size: 14px;">Model:</td>
            <td style="padding: 8px 0; color: #1f2937; font-size: 14px;">${tradeInDetails.model}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; color: #6b7280; font-size: 14px;">Storage:</td>
            <td style="padding: 8px 0; color: #1f2937; font-size: 14px;">${tradeInDetails.storage}</td>
          </tr>
          ${!isModernFlow
            ? `
                <tr>
                  <td style="padding: 8px 0; color: #6b7280; font-size: 14px;">Condition:</td>
                  <td style="padding: 8px 0; color: #1f2937; font-size: 14px;">${condition}</td>
                </tr>
              `
            : ''}
          ${priceSummary}
        </table>
        ${breakdownHtml}
        ${accessoriesHtml}
      </div>

      <div style="background-color: #f9fafb; border-radius: 12px; padding: 25px; margin: 0 0 30px 0;">
        <h3 style="color: #1f2937; font-size: 16px; margin: 0 0 15px 0;">📍 Pickup Address</h3>
        <p style="color: #6b7280; font-size: 14px; margin: 0; line-height: 1.6;">
          ${tradeInDetails.pickupAddress}
        </p>
      </div>

      <div style="background: linear-gradient(135deg, #dbeafe 0%, #bfdbfe 100%); border-radius: 12px; padding: 20px; margin: 0 0 20px 0;">
        <p style="color: #1e40af; font-size: 14px; margin: 0; text-align: center;">
          <strong>What Happens Next?</strong><br>
          Our team will verify your device details and contact you to schedule a pickup. 
          Final pricing will be confirmed after physical inspection.
        </p>
      </div>

      <p style="color: #1f2937; font-size: 14px; margin: 0;">
        Thank you for making tech sustainable with Phoneify! ♻️
      </p>
    </div>
  `;
  return getEmailWrapper(content);
}

// Executive Task Notification Email Template (sent to executive)
function getExecutiveTaskHtml(order, taskType, customerName, customerPhone, customerEmail, customerAddress, phoneDetails) {
  const orderId = order._id.toString().slice(-8).toUpperCase();
  const isTradeIn = order.isTradeIn;
  const tradeInDetails = order.tradeInDetails || {};
  const pickupSlot = tradeInDetails.pickupSlot;
  const slotDate = pickupSlot?.date ? new Date(pickupSlot.date) : null;
  const slotDateLabel = slotDate
    ? slotDate.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' })
    : null;
  
  const content = `
    <div>
      <h2 style="color: #1f2937; font-size: 24px; margin: 0 0 10px 0;">🎯 New Task Assigned</h2>
      <p style="color: #6b7280; font-size: 16px; margin: 0 0 30px 0;">
        You have been assigned a new ${taskType} task.
      </p>
      
      <div style="background: linear-gradient(135deg, #f59e0b 0%, #d97706 100%); border-radius: 12px; padding: 25px; margin: 0 0 30px 0; text-align: center;">
        <table style="margin: 0 auto 15px; width: 60px; height: 60px;">
          <tr>
            <td style="background-color: white; width: 60px; height: 60px; border-radius: 50%; text-align: center; vertical-align: middle;">
              <span style="font-size: 30px; line-height: 60px;">${taskType === 'pickup' ? '📦' : '🚚'}</span>
            </td>
          </tr>
        </table>
        <h3 style="color: white; font-size: 18px; margin: 0 0 5px 0;">${taskType.toUpperCase()} TASK</h3>
        <p style="color: rgba(255,255,255,0.9); font-size: 14px; margin: 0;">Order #${orderId}</p>
      </div>

      <div style="background-color: #fef3c7; border-radius: 12px; padding: 25px; margin: 0 0 30px 0; border-left: 4px solid #f59e0b;">
        <h3 style="color: #1f2937; font-size: 16px; margin: 0 0 15px 0;">👤 Customer Details</h3>
        <table style="width: 100%; border-collapse: collapse;">
          <tr>
            <td style="padding: 8px 0; color: #6b7280; font-size: 14px; width: 30%;">Name:</td>
            <td style="padding: 8px 0; color: #1f2937; font-size: 14px; font-weight: 600;">${customerName}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; color: #6b7280; font-size: 14px;">Phone:</td>
            <td style="padding: 8px 0; color: #1f2937; font-size: 14px; font-weight: 600;">
              <a href="tel:${customerPhone}" style="color: #10b981; text-decoration: none;">${customerPhone}</a>
            </td>
          </tr>
          <tr>
            <td style="padding: 8px 0; color: #6b7280; font-size: 14px;">Email:</td>
            <td style="padding: 8px 0; color: #1f2937; font-size: 14px;">
              <a href="mailto:${customerEmail}" style="color: #10b981; text-decoration: none;">${customerEmail}</a>
            </td>
          </tr>
          <tr>
            <td style="padding: 8px 0; color: #6b7280; font-size: 14px; vertical-align: top;">Address:</td>
            <td style="padding: 8px 0; color: #1f2937; font-size: 14px; line-height: 1.6;">${customerAddress}</td>
          </tr>
        </table>
      </div>

      <div style="background-color: #f9fafb; border-radius: 12px; padding: 25px; margin: 0 0 30px 0;">
        <h3 style="color: #1f2937; font-size: 16px; margin: 0 0 15px 0;">📦 Order Details</h3>
        <p style="color: #6b7280; font-size: 14px; margin: 0 0 8px 0;">
          <strong>Type:</strong> ${isTradeIn ? 'Trade-in' : 'Purchase'}
        </p>
        <p style="color: #6b7280; font-size: 14px; margin: 0;">
          <strong>Phone:</strong> ${phoneDetails}
        </p>
      </div>
      
      ${slotDateLabel ? `
      <div style="background-color: #ecfdf5; border-radius: 12px; padding: 25px; margin: 0 0 30px 0; border-left: 4px solid #10b981;">
        <h3 style="color: #1f2937; font-size: 16px; margin: 0 0 15px 0;">📅 Service day</h3>
        <div style="background-color: #d1fae5; border-radius: 8px; padding: 15px;">
          <p style="color: #10b981; font-size: 16px; margin: 0 0 8px 0; font-weight: 600;">
            📆 ${slotDateLabel}
          </p>
          <p style="color: #065f46; font-size: 13px; margin: 0;">
            <strong>⏰ Arrival Window:</strong> Please confirm an arrival time within 8 AM–8 PM IST.
          </p>
        </div>
      </div>
      ` : ''}

      <div style="background: linear-gradient(135deg, #dbeafe 0%, #bfdbfe 100%); border-radius: 12px; padding: 20px; margin: 0 0 20px 0;">
        <p style="color: #1e40af; font-size: 14px; margin: 0; text-align: center;">
          <strong>📞 Please contact the customer to schedule the ${taskType}</strong><br>
          Coordinate the best time and confirm all details.
        </p>
      </div>

      <p style="color: #6b7280; font-size: 14px; margin: 0 0 10px 0;">
        Make sure to confirm the address and contact the customer before proceeding.
      </p>
      <p style="color: #1f2937; font-size: 14px; margin: 0;">
        Thank you for your service! 🙏
      </p>
    </div>
  `;
  return getEmailWrapper(content);
}

// Executive Assignment Email Template (sent to customer)
function getExecutiveAssignmentHtml(order, executiveName) {
  const isTradeIn = order.isTradeIn || order.type === 'trade-in';
  const tradeInDetails = order.tradeInDetails || {};
  const pickupSlot = tradeInDetails.pickupSlot;
  const slotDate = pickupSlot?.date ? new Date(pickupSlot.date) : null;
  const slotDateLabel = slotDate
    ? slotDate.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'long', month: 'short', day: 'numeric' })
    : null;
  const scheduleDateText = slotDateLabel || tradeInDetails.preferredSlot || 'Flexible window';
  const scheduleCopy = `Your device inspection is scheduled on: <strong>${scheduleDateText}</strong>.`;
  
  const content = `
    <div>
      <h2 style="color: #1f2937; font-size: 24px; margin: 0 0 10px 0;">👤 Executive Assigned</h2>
      <p style="color: #6b7280; font-size: 16px; margin: 0 0 30px 0;">
        Great news! An executive has been assigned to your ${isTradeIn ? 'trade-in request' : 'order'}.
      </p>
      
      <div style="background: linear-gradient(135deg, #10b981 0%, #059669 100%); border-radius: 12px; padding: 30px; margin: 0 0 30px 0; text-align: center;">
        <table style="margin: 0 auto 20px; width: 80px; height: 80px;">
          <tr>
            <td style="background-color: white; width: 80px; height: 80px; border-radius: 50%; text-align: center; vertical-align: middle;">
              <span style="font-size: 40px; line-height: 80px;">👤</span>
            </td>
          </tr>
        </table>
        <h3 style="color: white; font-size: 20px; margin: 0 0 10px 0;">${executiveName}</h3>
      </div>

      <div style="background-color: #f9fafb; border-radius: 12px; padding: 25px; margin: 0 0 30px 0;">
        <h3 style="color: #1f2937; font-size: 16px; margin: 0 0 15px 0;">📦 Order Information</h3>
        <p style="color: #6b7280; font-size: 14px; margin: 0 0 8px 0;">
          <strong>Device:</strong> ${escapeEmailHtml(orderDeviceName(order))}
        </p>
        <p style="color: #6b7280; font-size: 14px; margin: 0;">
          <strong>Type:</strong> ${isTradeIn ? 'Trade-in Request' : 'Purchase Order'}
        </p>
      </div>

      <div style="background-color: #ecfdf5; border-radius: 12px; padding: 20px; margin: 0 0 20px 0; border-left: 4px solid #10b981;">
        <h4 style="color: #065f46; font-size: 15px; margin: 0 0 10px 0;">📅 Pickup Date Slot</h4>
        <p style="color: #065f46; font-size: 16px; margin: 0 0 15px 0; font-weight: 700;">
          ${slotDateLabel || 'Flexible window'}
        </p>
        ${slotDate ? `
        <div style="background-color: #d1fae5; border-radius: 8px; padding: 15px; margin-top: 10px; border-left: 3px solid #10b981;">
          <p style="color: #047857; font-size: 13px; margin: 0 0 8px 0; font-weight: 600;">
            ⏰ Arrival time
          </p>
          <p style="color: #065f46; font-size: 13px; margin: 0 0 8px 0;">
            Your executive will confirm an arrival time within 8 AM–8 PM IST.
          </p>
          <p style="color: #065f46; font-size: 13px; margin: 0;">
            If you need to change the day, you can extend the slot or cancel the order from your dashboard.
          </p>
        </div>
        ` : ''}
      </div>

      <div style="background: linear-gradient(135deg, #dbeafe 0%, #bfdbfe 100%); border-radius: 12px; padding: 20px; margin: 0 0 20px 0;">
        <p style="color: #1e40af; font-size: 14px; margin: 0; text-align: center;">
          <strong>📞 ${executiveName} will contact you shortly</strong><br>
          They will coordinate the ${isTradeIn ? 'pickup' : 'delivery'} details with you.
        </p>
      </div>

      <div style="background-color: #fef3c7; border-radius: 12px; padding: 15px; margin: 0 0 20px 0; border-left: 4px solid #f59e0b;">
        <p style="color: #92400e; font-size: 13px; margin: 0;">
          <strong>⚡ Quick Actions:</strong> Need to reschedule or cancel? Visit your <a href="https://g-s-delhi.vercel.app/dashboard" style="color: #d97706; font-weight: 600;">dashboard</a> to manage your order.
        </p>
      </div>

        <p style="color: #6b7280; font-size: 14px; margin: 0 0 10px 0;">
          If you have any questions or concerns, feel free to reach out to your assigned executive.
        </p>
      <p style="color: #1f2937; font-size: 14px; margin: 0;">
        Thank you for your patience! 🙏
      </p>
    </div>
  `;
  return getEmailWrapper(content);
}

function getDailySummaryHtml({ 
  adminName,
  date,
  totalOrders,
  pendingOrders,
  assignedOrders,
  pickedUpOrders,
  deliveredOrders,
  cancelledOrders,
  tradeInOrders,
  purchaseOrders,
  revenue,
  recentOrders = [],
  last5Orders = []
}) {
  const content = `
    <div>
      <h2 style="color: #1f2937; font-size: 20px; margin: 0 0 5px 0;">📊 Daily Sales Summary</h2>
      <p style="color: #6b7280; font-size: 13px; margin: 0 0 20px 0;">${date}</p>
      
      <div style="background: linear-gradient(135deg, #10b981 0%, #059669 100%); border-radius: 8px; padding: 15px; margin: 0 0 20px 0; text-align: center;">
        <p style="color: rgba(255,255,255,0.9); font-size: 10px; margin: 0 0 5px 0; text-transform: uppercase; letter-spacing: 1px;">Hello Admin</p>
        <h3 style="color: white; font-size: 18px; margin: 0;">${adminName}</h3>
      </div>

      <div style="background-color: #f9fafb; border-radius: 8px; padding: 15px; margin: 0 0 20px 0; border-left: 3px solid #10b981;">
        <h3 style="color: #1f2937; font-size: 14px; margin: 0 0 10px 0;">📈 Overview</h3>
        <table style="width: 100%; border-collapse: collapse;">
          <tr>
            <td style="padding: 4px 0; color: #6b7280; font-size: 12px; width: 60%;">Total Orders:</td>
            <td style="padding: 4px 0; color: #1f2937; font-size: 15px; font-weight: bold; text-align: right;">${totalOrders}</td>
          </tr>
          <tr>
            <td style="padding: 4px 0; color: #6b7280; font-size: 12px;">Pending:</td>
            <td style="padding: 4px 0; color: #f59e0b; font-size: 15px; font-weight: bold; text-align: right;">${pendingOrders}</td>
          </tr>
          <tr>
            <td style="padding: 4px 0; color: #6b7280; font-size: 12px;">Delivered:</td>
            <td style="padding: 4px 0; color: #10b981; font-size: 15px; font-weight: bold; text-align: right;">${deliveredOrders}</td>
          </tr>
          <tr>
            <td style="padding: 4px 0; color: #6b7280; font-size: 12px;">Cancelled:</td>
            <td style="padding: 4px 0; color: #ef4444; font-size: 15px; font-weight: bold; text-align: right;">${cancelledOrders}</td>
          </tr>
        </table>
      </div>

      <div style="background-color: #ecfdf5; border-radius: 8px; padding: 15px; margin: 0 0 20px 0;">
        <h3 style="color: #1f2937; font-size: 14px; margin: 0 0 10px 0;">📦 Types</h3>
        <table style="width: 100%; border-collapse: collapse;">
          <tr>
            <td style="padding: 4px 0; color: #6b7280; font-size: 12px;">🔄 Trade-ins:</td>
            <td style="padding: 4px 0; color: #10b981; font-size: 15px; font-weight: bold; text-align: right;">${tradeInOrders}</td>
          </tr>
          <tr>
            <td style="padding: 4px 0; color: #6b7280; font-size: 12px;">🛒 Purchases:</td>
            <td style="padding: 4px 0; color: #10b981; font-size: 15px; font-weight: bold; text-align: right;">${purchaseOrders}</td>
          </tr>
        </table>
      </div>

      ${recentOrders.length > 0 ? `
      <div style="background-color: #fef3c7; border-radius: 8px; padding: 15px; margin: 0 0 20px 0;">
        <h3 style="color: #1f2937; font-size: 14px; margin: 0 0 10px 0;">🕒 Today's Recent Orders (${recentOrders.length})</h3>
        ${recentOrders.slice(0, 5).map((order, index) => `
          <div style="padding: 8px 0; ${index < Math.min(recentOrders.length, 5) - 1 ? 'border-bottom: 1px solid #fde68a;' : ''}">
            <table style="width: 100%; border-collapse: collapse;">
              <tr>
                <td style="color: #1f2937; font-size: 12px; font-weight: 600;">
                  #${order.id.slice(-6)}
                  <span style="background-color: ${
                    order.status === 'delivered' ? '#d1fae5' :
                    order.status === 'pending' ? '#fef3c7' :
                    order.status === 'cancelled' ? '#fee2e2' : '#f3f4f6'
                  }; color: ${
                    order.status === 'delivered' ? '#065f46' :
                    order.status === 'pending' ? '#92400e' :
                    order.status === 'cancelled' ? '#991b1b' : '#6b7280'
                  }; padding: 2px 8px; border-radius: 8px; font-size: 9px; font-weight: 600; text-transform: uppercase; margin-left: 5px;">
                    ${order.status}
                  </span>
                </td>
              </tr>
            </table>
            <p style="color: #6b7280; font-size: 11px; margin: 3px 0 0 0;">${order.customer} • ${order.type}</p>
            ${(order.pickupSlotDate || order.executiveName) ? `
              <p style="color: #6b7280; font-size: 10px; margin: 2px 0 0 0;">
                ${order.pickupSlotDate ? `📅 Slot: ${new Date(order.pickupSlotDate).toLocaleDateString('en-IN', { weekday: 'short', month: 'short', day: 'numeric' })}` : ''}
                ${order.pickupSlotDate && order.executiveName ? ' • ' : ''}
                ${order.executiveName ? `👤 Exec: ${order.executiveName}` : ''}
              </p>
            ` : ''}
          </div>
        `).join('')}
      </div>
      ` : ''}

      ${last5Orders.length > 0 ? `
      <div style="background-color: #eef2ff; border-radius: 8px; padding: 15px; margin: 0 0 20px 0;">
        <h3 style="color: #1f2937; font-size: 14px; margin: 0 0 10px 0;">🧾 Last 5 Orders (Overall)</h3>
        ${last5Orders.slice(0, 5).map((order, index) => `
          <div style="padding: 8px 0; ${index < Math.min(last5Orders.length, 5) - 1 ? 'border-bottom: 1px solid #c7d2fe;' : ''}">
            <p style="color: #1f2937; font-size: 12px; margin: 0; font-weight: 600;">
              #${order.id.slice(-6)} • ${order.customer} • ${order.type}
            </p>
            <p style="color: #6b7280; font-size: 10px; margin: 2px 0 0 0;">
              Status: ${order.status}
              ${order.pickupSlotDate ? ` • 📅 Slot: ${new Date(order.pickupSlotDate).toLocaleDateString('en-IN', { weekday: 'short', month: 'short', day: 'numeric' })}` : ''}
              ${order.executiveName ? ` • 👤 Exec: ${order.executiveName}` : ''}
            </p>
          </div>
        `).join('')}
      </div>
      ` : ''}

      <p style="color: #6b7280; font-size: 12px; margin: 0; text-align: center;">
        Keep up the great work! 🎉
      </p>
    </div>
  `;
  return getEmailWrapper(content);
}

// Final Bill Email Template (after customer approval)
function getFinalBillHtml(order) {
  const orderId = order._id.toString().slice(-8).toUpperCase();
  const tradeInDetails = order.tradeInDetails || {};
  const verification = tradeInDetails.verification || {};
  const customerName = tradeInDetails.customerName || order.customerId?.name || 'Customer';
  const originalPrice = tradeInDetails.calculatedPrice || tradeInDetails.approxPrice || 0;
  const revisedPrice = verification.revisedPrice || originalPrice;
  const deduction = originalPrice - revisedPrice;
  const deductionPercent = originalPrice > 0 ? ((deduction / originalPrice) * 100).toFixed(2) : 0;
  const currentDate = new Date().toLocaleDateString('en-IN', { 
    year: 'numeric', 
    month: 'long', 
    day: 'numeric' 
  });
  
  const content = `
    <div>
      <div style="text-align: center; margin-bottom: 30px;">
        <h2 style="color: #1f2937; font-size: 28px; margin: 0 0 10px 0;">📄 Final Bill</h2>
        <p style="color: #10b981; font-size: 18px; font-weight: bold; margin: 0;">
          Deal Confirmed!
        </p>
      </div>
      
      <div style="background: linear-gradient(135deg, #d1fae5 0%, #a7f3d0 100%); border-radius: 12px; padding: 20px; margin: 0 0 30px 0; text-align: center;">
        <p style="color: #065f46; font-size: 14px; margin: 0 0 5px 0; font-weight: 600;">
          ✓ Payment Approved
        </p>
        <p style="color: #047857; font-size: 32px; font-weight: bold; margin: 0;">
          ₹${revisedPrice.toLocaleString()}
        </p>
        <p style="color: #065f46; font-size: 12px; margin: 5px 0 0 0;">
          Your payout will be processed within 3-5 days after final price approval and ID verification. Online payout gateway coming soon; payouts are currently processed manually.
        </p>
      </div>

      <div style="background-color: #f9fafb; border-radius: 12px; padding: 25px; margin: 0 0 20px 0; border-left: 4px solid #10b981;">
        <h3 style="color: #1f2937; font-size: 16px; margin: 0 0 15px 0;">📋 Bill Details</h3>
        <table style="width: 100%; border-collapse: collapse;">
          <tr>
            <td style="padding: 8px 0; color: #6b7280; font-size: 14px; width: 45%;">Bill ID:</td>
            <td style="padding: 8px 0; color: #1f2937; font-size: 14px; font-weight: 600; font-family: monospace;">#${orderId}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; color: #6b7280; font-size: 14px;">Date:</td>
            <td style="padding: 8px 0; color: #1f2937; font-size: 14px; font-weight: 600;">${currentDate}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; color: #6b7280; font-size: 14px;">Customer Name:</td>
            <td style="padding: 8px 0; color: #1f2937; font-size: 14px; font-weight: 600;">${customerName}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; color: #6b7280; font-size: 14px;">Contact:</td>
            <td style="padding: 8px 0; color: #1f2937; font-size: 14px; font-weight: 600;">${order.customerId?.phoneNumber || tradeInDetails.contactEmail || 'N/A'}</td>
          </tr>
        </table>
      </div>

      <div style="background-color: #ecfdf5; border-radius: 12px; padding: 25px; margin: 0 0 20px 0;">
        <h3 style="color: #1f2937; font-size: 16px; margin: 0 0 15px 0;">📱 Device Information</h3>
        <table style="width: 100%; border-collapse: collapse;">
          <tr>
            <td style="padding: 8px 0; color: #6b7280; font-size: 14px; width: 45%;">Device:</td>
            <td style="padding: 8px 0; color: #1f2937; font-size: 14px; font-weight: 600;">${tradeInDetails.model}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; color: #6b7280; font-size: 14px;">Storage:</td>
            <td style="padding: 8px 0; color: #1f2937; font-size: 14px; font-weight: 600;">${tradeInDetails.storage || 'N/A'}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; color: #6b7280; font-size: 14px;">IMEI:</td>
            <td style="padding: 8px 0; color: #1f2937; font-size: 14px; font-weight: 600; font-family: monospace;">${verification.imeiNumber || 'Pending'}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; color: #6b7280; font-size: 14px;">Verified On:</td>
            <td style="padding: 8px 0; color: #1f2937; font-size: 14px; font-weight: 600;">
              ${verification.verifiedAt ? new Date(verification.verifiedAt).toLocaleDateString('en-IN', { 
                year: 'numeric', 
                month: 'short', 
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit'
              }) : 'N/A'}
            </td>
          </tr>
        </table>
      </div>

      <div style="background-color: #fff7ed; border-radius: 12px; padding: 25px; margin: 0 0 20px 0; border: 2px solid #fed7aa;">
        <h3 style="color: #1f2937; font-size: 16px; margin: 0 0 15px 0;">💰 Price Breakdown</h3>
        
        <table style="width: 100%; border-collapse: collapse;">
          <tr style="border-bottom: 1px solid #fed7aa;">
            <td style="padding: 12px 0; color: #6b7280; font-size: 14px;">Price Before Visit</td>
            <td style="padding: 12px 0; text-align: right; color: #1f2937; font-size: 16px; font-weight: 600;">₹${originalPrice.toLocaleString()}</td>
          </tr>
          ${deduction > 0 ? `
          <tr style="border-bottom: 1px solid #fed7aa;">
            <td style="padding: 12px 0; color: #6b7280; font-size: 14px;">
              <strong>Total Deductions</strong>
              ${verification.actualConditionNotes ? `<br><span style="font-size: 12px; color: #9ca3af; font-style: italic;">Executive's Findings: ${verification.actualConditionNotes}</span>` : ''}
              ${verification.additionalDamages && verification.additionalDamages.length > 0 ? `
                <br><span style="font-size: 12px; color: #9ca3af; font-style: italic;">• ${verification.additionalDamages.join('<br>• ')}</span>
              ` : ''}
            </td>
            <td style="padding: 12px 0; text-align: right; color: #dc2626; font-size: 16px; font-weight: 600;">
              -₹${deduction.toLocaleString()}
              <br><span style="font-size: 12px; color: #9ca3af;">(-${deductionPercent}%)</span>
            </td>
          </tr>
          ` : `
          <tr style="border-bottom: 1px solid #fed7aa;">
            <td colspan="2" style="padding: 12px 0; color: #059669; font-size: 13px; text-align: center;">
              <strong>✓ No Adjustments</strong> - Device condition matched your declaration
            </td>
          </tr>
          `}
          <tr>
            <td style="padding: 15px 0 5px 0; color: #1f2937; font-size: 16px; font-weight: 700;">Final Price</td>
            <td style="padding: 15px 0 5px 0; text-align: right; color: #10b981; font-size: 24px; font-weight: bold;">₹${revisedPrice.toLocaleString()}</td>
          </tr>
        </table>
      </div>

      ${tradeInDetails.payoutMethod ? `
      <div style="background-color: #eff6ff; border-radius: 12px; padding: 20px; margin: 0 0 20px 0;">
        <h4 style="color: #1f2937; font-size: 14px; margin: 0 0 10px 0;">💳 Payout Method</h4>
        <p style="color: #1f2937; font-size: 14px; margin: 0; font-weight: 600;">${tradeInDetails.payoutMethod}</p>
      </div>
      ` : ''}

      <div style="background: linear-gradient(135deg, #dbeafe 0%, #bfdbfe 100%); border-radius: 12px; padding: 20px; margin: 20px 0;">
        <h4 style="color: #1e40af; font-size: 15px; margin: 0 0 10px 0; text-align: center;">
          🎉 What's Next?
        </h4>
        <ul style="color: #1e3a8a; font-size: 14px; margin: 0; padding-left: 20px; line-height: 1.8;">
          <li>Your payout will be processed within 3-5 days after final price approval and ID verification</li>
          <li>You'll receive a confirmation once the payment is completed</li>
          <li>Keep this bill for your records</li>
        </ul>
      </div>

      <div style="text-align: center; margin-top: 30px; padding-top: 20px; border-top: 2px solid #e5e7eb;">
        <p style="color: #6b7280; font-size: 14px; margin: 0 0 10px 0;">
          Thank you for choosing Phoneify!
        </p>
        <p style="color: #10b981; font-size: 16px; font-weight: bold; margin: 0;">
          Making tech sustainable together ♻️
        </p>
      </div>
    </div>
  `;
  return getEmailWrapper(content);
}

function getPriceApprovalApprovedHtml(order, finalPrice) {
  const orderId = order._id.toString().slice(-8).toUpperCase();
  const tradeInDetails = order.tradeInDetails || {};
  const verification = tradeInDetails.verification || {};
  const priceApproval = tradeInDetails.priceApproval || {};
  const customerName = tradeInDetails.customerName || order.customerId?.name || 'Customer';
  const model = tradeInDetails.model || 'your device';
  const storage = tradeInDetails.storage ? ` (${tradeInDetails.storage})` : '';
  
  // Price stages
  const originalPrice = tradeInDetails.calculatedPrice || tradeInDetails.approxPrice || 0;
  const revisedPrice = verification.revisedPrice || originalPrice;
  const negotiatedPrice = priceApproval.afterVisitPrice || revisedPrice;
  const finalApprovedPrice = finalPrice;
  
  // Deductions
  const deductionAfterVisit = originalPrice - revisedPrice;
  const negotiationAdjustment = revisedPrice - negotiatedPrice;
  const finalAdjustment = negotiatedPrice - finalApprovedPrice;
  
  const currentDate = new Date().toLocaleDateString('en-IN', { 
    year: 'numeric', 
    month: 'long', 
    day: 'numeric' 
  });

  const content = `
    <div>
      <div style="text-align: center; margin-bottom: 30px;">
        <h2 style="color: #1f2937; font-size: 28px; margin: 0 0 10px 0;">📄 Final Bill</h2>
        <p style="color: #10b981; font-size: 18px; font-weight: bold; margin: 0;">
          Deal Confirmed!
        </p>
      </div>
      
      <div style="background: linear-gradient(135deg, #d1fae5 0%, #a7f3d0 100%); border-radius: 12px; padding: 20px; margin: 0 0 30px 0; text-align: center;">
        <p style="color: #065f46; font-size: 14px; margin: 0 0 5px 0; font-weight: 600;">
          ✓ Payment Approved
        </p>
        <p style="color: #047857; font-size: 32px; font-weight: bold; margin: 0;">
          ₹${finalApprovedPrice.toLocaleString()}
        </p>
        <p style="color: #065f46; font-size: 12px; margin: 5px 0 0 0;">
          Your payout will be processed within 3-5 days after final price approval and ID verification. Online payout gateway coming soon; payouts are currently processed manually.
        </p>
      </div>

      <div style="background-color: #f9fafb; border-radius: 12px; padding: 25px; margin: 0 0 20px 0; border-left: 4px solid #10b981;">
        <h3 style="color: #1f2937; font-size: 16px; margin: 0 0 15px 0;">📋 Bill Details</h3>
        <table style="width: 100%; border-collapse: collapse;">
          <tr>
            <td style="padding: 8px 0; color: #6b7280; font-size: 14px; width: 45%;">Bill ID:</td>
            <td style="padding: 8px 0; color: #1f2937; font-size: 14px; font-weight: 600; font-family: monospace;">#${orderId}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; color: #6b7280; font-size: 14px;">Date:</td>
            <td style="padding: 8px 0; color: #1f2937; font-size: 14px; font-weight: 600;">${currentDate}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; color: #6b7280; font-size: 14px;">Customer Name:</td>
            <td style="padding: 8px 0; color: #1f2937; font-size: 14px; font-weight: 600;">${customerName}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; color: #6b7280; font-size: 14px;">Contact:</td>
            <td style="padding: 8px 0; color: #1f2937; font-size: 14px; font-weight: 600;">${order.customerId?.phoneNumber || tradeInDetails.contactEmail || 'N/A'}</td>
          </tr>
        </table>
      </div>

      <div style="background-color: #ecfdf5; border-radius: 12px; padding: 25px; margin: 0 0 20px 0;">
        <h3 style="color: #1f2937; font-size: 16px; margin: 0 0 15px 0;">📱 Device Information</h3>
        <table style="width: 100%; border-collapse: collapse;">
          <tr>
            <td style="padding: 8px 0; color: #6b7280; font-size: 14px; width: 45%;">Device:</td>
            <td style="padding: 8px 0; color: #1f2937; font-size: 14px; font-weight: 600;">${model}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; color: #6b7280; font-size: 14px;">Storage:</td>
            <td style="padding: 8px 0; color: #1f2937; font-size: 14px; font-weight: 600;">${tradeInDetails.storage || 'N/A'}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; color: #6b7280; font-size: 14px;">IMEI:</td>
            <td style="padding: 8px 0; color: #1f2937; font-size: 14px; font-weight: 600; font-family: monospace;">${verification.imeiNumber || 'Pending'}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; color: #6b7280; font-size: 14px;">Verified On:</td>
            <td style="padding: 8px 0; color: #1f2937; font-size: 14px; font-weight: 600;">
              ${verification.verifiedAt ? new Date(verification.verifiedAt).toLocaleDateString('en-IN', { 
                year: 'numeric', 
                month: 'short', 
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit'
              }) : 'N/A'}
            </td>
          </tr>
        </table>
      </div>

      <div style="background-color: #fff7ed; border-radius: 12px; padding: 25px; margin: 0 0 20px 0; border: 2px solid #fed7aa;">
        <h3 style="color: #1f2937; font-size: 16px; margin: 0 0 15px 0;">💰 Price Breakdown</h3>
        
        <table style="width: 100%; border-collapse: collapse;">
          <tr style="border-bottom: 1px solid #fed7aa;">
            <td style="padding: 12px 0; color: #6b7280; font-size: 14px;">Original estimated offer</td>
            <td style="padding: 12px 0; text-align: right; color: #1f2937; font-size: 16px; font-weight: 600;">₹${originalPrice.toLocaleString()}</td>
          </tr>
          
          ${deductionAfterVisit > 0 ? `
          <tr style="border-bottom: 1px solid #fed7aa;">
            <td style="padding: 12px 0; color: #6b7280; font-size: 14px;">
              <strong>Deductions After Visit</strong>
              ${verification.actualConditionNotes ? `<br><span style="font-size: 12px; color: #9ca3af; font-style: italic;">Executive's Findings: ${verification.actualConditionNotes}</span>` : ''}
              ${verification.additionalDamages && verification.additionalDamages.length > 0 ? `
                <br><span style="font-size: 12px; color: #9ca3af; font-style: italic;">• ${verification.additionalDamages.join('<br>• ')}</span>
              ` : ''}
            </td>
            <td style="padding: 12px 0; text-align: right; color: #dc2626; font-size: 16px; font-weight: 600;">
              -₹${deductionAfterVisit.toLocaleString()}
            </td>
          </tr>
          ` : `
          <tr style="border-bottom: 1px solid #fed7aa;">
            <td colspan="2" style="padding: 12px 0; color: #059669; font-size: 13px; text-align: center;">
              <strong>✓ No Deductions</strong> - Device condition matched your declaration
            </td>
          </tr>
          `}
          
          ${negotiationAdjustment !== 0 && negotiatedPrice !== revisedPrice ? `
          <tr style="border-bottom: 1px solid #fed7aa;">
            <td style="padding: 12px 0; color: #6b7280; font-size: 14px;">
              <strong>Negotiated Amount</strong>
              ${priceApproval.executiveNotes ? `<br><span style="font-size: 12px; color: #9ca3af; font-style: italic;">${priceApproval.executiveNotes}</span>` : ''}
            </td>
            <td style="padding: 12px 0; text-align: right; color: ${negotiationAdjustment > 0 ? '#dc2626' : '#10b981'}; font-size: 16px; font-weight: 600;">
              ${negotiationAdjustment > 0 ? '-' : '+'}₹${Math.abs(negotiationAdjustment).toLocaleString()}
            </td>
          </tr>
          ` : ''}
          
          ${finalAdjustment !== 0 ? `
          <tr style="border-bottom: 1px solid #fed7aa;">
            <td style="padding: 12px 0; color: #6b7280; font-size: 14px;">
              <strong>Final Adjustment</strong>
              <br><span style="font-size: 12px; color: #9ca3af; font-style: italic;">Admin approved adjustment</span>
            </td>
            <td style="padding: 12px 0; text-align: right; color: ${finalAdjustment > 0 ? '#dc2626' : '#10b981'}; font-size: 16px; font-weight: 600;">
              ${finalAdjustment > 0 ? '-' : '+'}₹${Math.abs(finalAdjustment).toLocaleString()}
            </td>
          </tr>
          ` : ''}
          
          <tr>
            <td style="padding: 15px 0 5px 0; color: #1f2937; font-size: 16px; font-weight: 700;">Final Approved Amount</td>
            <td style="padding: 15px 0 5px 0; text-align: right; color: #10b981; font-size: 24px; font-weight: bold;">₹${finalApprovedPrice.toLocaleString()}</td>
          </tr>
        </table>
      </div>

      ${tradeInDetails.payoutMethod ? `
      <div style="background-color: #eff6ff; border-radius: 12px; padding: 20px; margin: 0 0 20px 0;">
        <h4 style="color: #1f2937; font-size: 14px; margin: 0 0 10px 0;">💳 Payout Method</h4>
        <p style="color: #1f2937; font-size: 14px; margin: 0; font-weight: 600;">${tradeInDetails.payoutMethod}</p>
      </div>
      ` : ''}

      <div style="background: linear-gradient(135deg, #dbeafe 0%, #bfdbfe 100%); border-radius: 12px; padding: 20px; margin: 20px 0;">
        <h4 style="color: #1e40af; font-size: 15px; margin: 0 0 10px 0; text-align: center;">
          🎉 What's Next?
        </h4>
        <ul style="color: #1e3a8a; font-size: 14px; margin: 0; padding-left: 20px; line-height: 1.8;">
          <li>Your payout will be processed within 3-5 days after final price approval and ID verification</li>
          <li>You'll receive a confirmation once the payment is completed</li>
          <li>Keep this bill for your records</li>
        </ul>
      </div>

      <div style="text-align: center; margin-top: 30px; padding-top: 20px; border-top: 2px solid #e5e7eb;">
        <p style="color: #6b7280; font-size: 14px; margin: 0 0 10px 0;">
          Thank you for choosing Phoneify!
        </p>
        <p style="color: #10b981; font-size: 16px; font-weight: bold; margin: 0;">
          Making tech sustainable together ♻️
        </p>
      </div>
    </div>
  `;

  return getEmailWrapper(content);
}

function getPriceApprovalDeclinedHtml(order, rejectionNotes) {
  const tradeInDetails = order.tradeInDetails || {};
  const customerName = tradeInDetails.customerName || order.customerId?.name || 'Customer';
  const model = tradeInDetails.model || 'your device';
  const storage = tradeInDetails.storage ? ` (${tradeInDetails.storage})` : '';

  const content = `
    <div>
      <h2 style="color: #92400e; font-size: 24px; margin: 0 0 10px 0;">Price Review Update</h2>
      <p style="color: #374151; font-size: 15px; margin: 0 0 20px 0; line-height: 1.6;">
        Hi ${customerName},
        we reviewed the negotiated price for your ${model}${storage}, but we couldn't approve it at this time.
      </p>

      <div style="background-color: #fff7ed; border-radius: 12px; padding: 20px; border: 1px solid #fed7aa; margin: 0 0 20px 0;">
        <p style="color: #92400e; font-size: 14px; margin: 0; line-height: 1.6;">
          ${rejectionNotes ? `<strong>Reason:</strong> ${rejectionNotes}` : 'Our team needs a little more time to find the best possible value for you.'}
        </p>
        <p style="color: #92400e; font-size: 13px; margin: 10px 0 0 0;">
          ${escapeEmailHtml(orderDeviceName(order))}
        </p>
      </div>

      <p style="color: #374151; font-size: 15px; margin: 0 0 10px 0; line-height: 1.6;">
        Your dedicated executive will reach out if a revised offer becomes available. Feel free to reply to this email if you need any assistance.
      </p>

      <p style="color: #111827; font-size: 15px; line-height: 1.8;">
        Thank you for being a valuable Phoneify customer. We truly appreciate your patience and trust. 🙏
      </p>
    </div>
  `;

  return getEmailWrapper(content);
}

// Executive Onboarding Email Template
function getExecutiveOnboardingHtml(executive) {
  const { phoneNumber, email, name } = executive;
  const loginUrl = process.env.FRONTEND_URL;
  
  const content = `
    <div>
      <h2 style="color: #1f2937; font-size: 28px; margin: 0 0 10px 0;">🎉 Welcome to Phoneify Team!</h2>
      <p style="color: #6b7280; font-size: 16px; margin: 0 0 30px 0;">
        ${name ? `Hi ${name},` : 'Hello,'}<br/>
        You've been added as an Executive at Phoneify!
      </p>
      
      <div style="background: linear-gradient(135deg, #10b981 0%, #059669 100%); border-radius: 12px; padding: 30px; margin: 0 0 30px 0;">
        <h3 style="color: white; font-size: 20px; margin: 0 0 20px 0;">✅ Account Created</h3>
        <p style="color: rgba(255,255,255,0.95); font-size: 15px; margin: 0 0 15px 0;">
          Your executive account has been successfully created by the admin. You can now sign in to start managing orders and tasks.
        </p>
      </div>

      <div style="background-color: #f9fafb; border-radius: 12px; padding: 25px; margin: 0 0 30px 0; border-left: 4px solid #10b981;">
        <h3 style="color: #1f2937; font-size: 16px; margin: 0 0 15px 0;">📱 Your Login Credentials</h3>
        <table style="width: 100%; border-collapse: collapse;">
          <tr>
            <td style="padding: 8px 0; color: #6b7280; font-size: 14px; width: 40%;">Phone Number:</td>
            <td style="padding: 8px 0; color: #1f2937; font-size: 14px; font-weight: 600;">${phoneNumber}</td>
          </tr>
          ${email ? `
          <tr>
            <td style="padding: 8px 0; color: #6b7280; font-size: 14px;">Email:</td>
            <td style="padding: 8px 0; color: #1f2937; font-size: 14px; font-weight: 600;">${email}</td>
          </tr>
          ` : ''}
        </table>
      </div>

      <div style="background-color: #eff6ff; border-radius: 12px; padding: 25px; margin: 0 0 30px 0;">
        <h3 style="color: #1e40af; font-size: 16px; margin: 0 0 15px 0;">🚀 Getting Started</h3>
        <ol style="color: #1f2937; font-size: 14px; line-height: 1.8; margin: 0; padding-left: 20px;">
          <li>Visit <a href="${loginUrl}" style="color: #10b981; text-decoration: none; font-weight: 600;">${loginUrl}</a></li>
          <li>Click on "Sign In" and enter your email address (${email})</li>
          <li>You'll receive a sign-in code by email - enter it to log in</li>
          <li>Start managing orders and tasks assigned to you!</li>
        </ol>
      </div>

      <div style="background-color: #fef3c7; border-radius: 12px; padding: 20px; margin: 0 0 30px 0; border-left: 4px solid #f59e0b;">
        <p style="color: #92400e; font-size: 14px; margin: 0;">
          <strong>⚠️ Important:</strong> No separate signup needed! Your account is already created. Just sign in using your phone number.
        </p>
      </div>

      <div style="text-align: center; margin-top: 40px;">
        <a href="${loginUrl}" style="display: inline-block; background: linear-gradient(135deg, #10b981 0%, #059669 100%); color: white; padding: 15px 40px; text-decoration: none; border-radius: 8px; font-weight: 600; font-size: 16px;">
          Sign In Now →
        </a>
      </div>

      <div style="margin-top: 40px; text-align: center;">
        <p style="color: #6b7280; font-size: 14px; margin: 0 0 10px 0;">
          Need help? Contact admin or reach out to our support team.
        </p>
        <p style="color: #10b981; font-size: 16px; font-weight: bold; margin: 0;">
          Welcome aboard! 🎊
        </p>
      </div>
    </div>
  `;
  return getEmailWrapper(content);
}

// Final Bill Email with ID Upload Link
function getFinalBillWithIdUploadHtml(order, finalAmount, needsIdUpload = true) {
  const orderId = order._id.toString().slice(-8).toUpperCase();
  const customerName = order.tradeInDetails?.customerName || 'Customer';
  const deviceModel = order.tradeInDetails?.model || 'Device';
  const storage = order.tradeInDetails?.storage || '';
  const imei = order.tradeInDetails?.verification?.imeiNumber || 'N/A';
  const uploadUrl = `${process.env.FRONTEND_URL}/dashboard`;
  
  const content = `
    <div>
      <h2 style="color: #1f2937; font-size: 28px; margin: 0 0 10px 0;">🎉 Deal Finalized!</h2>
      <p style="color: #6b7280; font-size: 16px; margin: 0 0 30px 0;">
        Hi ${customerName},<br/>
        Congratulations! Your sell request has been approved and finalized.
      </p>
      
      <div style="background: linear-gradient(135deg, #10b981 0%, #059669 100%); border-radius: 12px; padding: 30px; margin: 0 0 30px 0; text-align: center;">
        <h3 style="color: white; font-size: 18px; margin: 0 0 10px 0;">Final Agreed Amount</h3>
        <p style="color: white; font-size: 48px; font-weight: bold; margin: 0; letter-spacing: 1px;">
          ₹${finalAmount.toLocaleString()}
        </p>
      </div>

      <div style="background-color: #f9fafb; border-radius: 12px; padding: 25px; margin: 0 0 30px 0; border-left: 4px solid #10b981;">
        <h3 style="color: #1f2937; font-size: 16px; margin: 0 0 15px 0;">📦 Order Summary</h3>
        <table style="width: 100%; border-collapse: collapse;">
          <tr>
            <td style="padding: 8px 0; color: #6b7280; font-size: 14px; width: 40%;">Order ID:</td>
            <td style="padding: 8px 0; color: #1f2937; font-size: 14px; font-weight: 600;">#${orderId}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; color: #6b7280; font-size: 14px;">Device:</td>
            <td style="padding: 8px 0; color: #1f2937; font-size: 14px; font-weight: 600;">${deviceModel} ${storage}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; color: #6b7280; font-size: 14px;">IMEI:</td>
            <td style="padding: 8px 0; color: #1f2937; font-size: 14px; font-family: monospace;">${imei}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; color: #6b7280; font-size: 14px;">Final Amount:</td>
            <td style="padding: 8px 0; color: #10b981; font-size: 18px; font-weight: bold;">₹${finalAmount.toLocaleString()}</td>
          </tr>
        </table>
      </div>

      ${needsIdUpload ? `
      <div style="background-color: #fef3c7; border-radius: 12px; padding: 25px; margin: 0 0 30px 0; border-left: 4px solid #f59e0b;">
        <h3 style="color: #92400e; font-size: 16px; margin: 0 0 15px 0;">⚠️ Important: ID Verification Required</h3>
        <p style="color: #92400e; font-size: 14px; margin: 0 0 15px 0; line-height: 1.6;">
          To complete your payment, please upload a copy of your <strong>Aadhar Card</strong>. This is a one-time requirement for identity verification.
        </p>
        <p style="color: #92400e; font-size: 14px; margin: 0 0 20px 0;">
          <strong>What to upload:</strong> Clear photo or scan of your Aadhar Card (front side)
        </p>
        <div style="text-align: center;">
          <a href="${uploadUrl}" style="display: inline-block; background: #f59e0b; color: white; padding: 15px 40px; text-decoration: none; border-radius: 8px; font-weight: 600; font-size: 16px;">
            📄 Upload Aadhar Now →
          </a>
        </div>
      </div>
      ` : `
      <div style="background-color: #d1fae5; border-radius: 12px; padding: 25px; margin: 0 0 30px 0; border-left: 4px solid #10b981;">
        <h3 style="color: #065f46; font-size: 16px; margin: 0 0 10px 0;">✅ ID Already Verified</h3>
        <p style="color: #065f46; font-size: 14px; margin: 0;">
          Your Aadhar card is already on file. Payment processing will begin shortly.
        </p>
      </div>
      `}

      <div style="background-color: #eff6ff; border-radius: 12px; padding: 25px; margin: 0 0 30px 0;">
        <h3 style="color: #1e40af; font-size: 16px; margin: 0 0 15px 0;">💰 Payment Process</h3>
        <ol style="color: #1f2937; font-size: 14px; line-height: 1.8; margin: 0; padding-left: 20px;">
          ${needsIdUpload ? '<li>Upload your Aadhar card for verification</li>' : ''}
          <li>Our team will verify your documents (if applicable)</li>
          <li>Your payout will be processed within 3-5 days after final price approval and ID verification</li>
          <li>Amount will be transferred to your registered account/UPI</li>
        </ol>
        <p style="color: #1e40af; font-size: 13px; margin: 14px 0 0 0;">Online payout gateway coming soon. Until then, payouts are processed manually.</p>
      </div>

      <div style="margin-top: 40px; text-align: center;">
        <p style="color: #6b7280; font-size: 14px; margin: 0 0 10px 0;">
          Questions? Contact us at ${getSupportEmailHtmlLink()}
        </p>
        <p style="color: #10b981; font-size: 16px; font-weight: bold; margin: 0;">
          Thank you for choosing Phoneify! 🎊
        </p>
      </div>
    </div>
  `;
  return getEmailWrapper(content);
}

// ID Upload Reminder Email Template
function getIdUploadReminderHtml(customerName, deviceName) {
  const uploadUrl = 'https://g-s-delhi.vercel.app/dashboard';
  const content = `
    <div style="text-align: center;">
      <h2 style="color: #1f2937; font-size: 28px; margin: 0 0 20px 0;">🙏 Thank You for Choosing Phoneify!</h2>
      <p style="color: #6b7280; font-size: 16px; margin: 0 0 30px 0;">
        Dear <strong>${escapeEmailHtml(customerName)}</strong>, we appreciate your trust in us.
      </p>
    </div>

    <div style="background: linear-gradient(135deg, #10b981 0%, #059669 100%); border-radius: 12px; padding: 30px; margin: 0 0 30px 0; text-align: center;">
      <h3 style="color: white; font-size: 20px; margin: 0 0 15px 0;">📱 Your Sell Order Details</h3>
      <p style="color: rgba(255,255,255,0.9); font-size: 16px; margin: 0;">
        Device: <strong>${escapeEmailHtml(deviceName)}</strong>
      </p>
    </div>

    <div style="background-color: #fef3c7; border-radius: 12px; padding: 25px; margin: 0 0 30px 0; border-left: 4px solid #f59e0b;">
      <h3 style="color: #92400e; font-size: 18px; margin: 0 0 15px 0;">📄 Important: ID Verification Required</h3>
      <p style="color: #92400e; font-size: 14px; margin: 0 0 15px 0;">
        To process your order smoothly, we need you to upload a copy of your <strong>Aadhar Card</strong> (or any government-issued ID).
      </p>
      <p style="color: #92400e; font-size: 14px; margin: 0 0 20px 0;">
        <strong>What to upload:</strong> Clear photo or scan of your Aadhar Card (front side is sufficient)
      </p>
      <div style="text-align: center; margin-top: 20px;">
        <a href="${uploadUrl}" style="display: inline-block; background: linear-gradient(135deg, #f59e0b 0%, #d97706 100%); color: white; padding: 16px 40px; text-decoration: none; border-radius: 10px; font-weight: 600; font-size: 17px; box-shadow: 0 4px 6px rgba(0,0,0,0.1);">
          📄 Upload ID Now →
        </a>
      </div>
      <p style="color: #92400e; font-size: 13px; margin: 20px 0 0 0; text-align: center;">
        This is a one-time verification for security purposes
      </p>
    </div>

    <div style="background-color: #eff6ff; border-radius: 12px; padding: 25px; margin: 0 0 30px 0;">
      <h3 style="color: #1e40af; font-size: 16px; margin: 0 0 15px 0;">📋 Next Steps</h3>
      <ol style="color: #1f2937; font-size: 14px; line-height: 1.8; margin: 0; padding-left: 20px;">
        <li><strong>Upload your ID</strong> using the button above</li>
        <li>Our executive will visit at your scheduled time</li>
        <li>Device verification will be completed</li>
        <li>Your payout will be processed within 3-5 days after final price approval and ID verification</li>
      </ol>
    </div>

    <div style="background-color: #f0fdf4; border-radius: 12px; padding: 20px; margin: 0 0 30px 0; text-align: center;">
      <p style="color: #065f46; font-size: 14px; margin: 0 0 10px 0;">
        🔒 <strong>Your data is 100% secure</strong>
      </p>
      <p style="color: #059669; font-size: 13px; margin: 0;">
        We follow strict privacy guidelines and your information is protected.
      </p>
    </div>

    <div style="margin-top: 40px; text-align: center; padding-top: 30px; border-top: 2px solid #e5e7eb;">
      <p style="color: #6b7280; font-size: 14px; margin: 0 0 15px 0;">
        Need help? We're here for you!
      </p>
      <p style="color: #6b7280; font-size: 14px; margin: 0 0 5px 0;">
        ${process.env.SUPPORT_EMAIL ? `<a href="mailto:${process.env.SUPPORT_EMAIL}" style="color: #10b981; text-decoration: none;">${process.env.SUPPORT_EMAIL}</a>` : "Phoneify support"}
      </p>
      <p style="color: #6b7280; font-size: 14px; margin: 0 0 20px 0;">
        ${process.env.SUPPORT_PHONE ? `<a href="tel:${process.env.SUPPORT_PHONE}" style="color: #10b981; text-decoration: none;">${process.env.SUPPORT_PHONE}</a>` : ""}
      </p>
      <p style="color: #10b981; font-size: 18px; font-weight: bold; margin: 0;">
        Thank you for being with Phoneify! 🎉
      </p>
    </div>
  `;
  return getEmailWrapper(content);
}

module.exports = {
  getDeliveryUpdateHtml,
  getOtpEmailHtml,
  getOrderConfirmationHtml,
  getOrderCancellationHtml,
  getTradeInCustomerConfirmationHtml,
  getTradeInInvoiceHtml,
  getExecutiveAssignmentHtml,
  getExecutiveTaskHtml,
  getDailySummaryHtml,
  getFinalBillHtml,
  getExecutiveOnboardingHtml,
  getFinalBillWithIdUploadHtml,
  getPriceApprovalApprovedHtml,
  getPriceApprovalDeclinedHtml,
  getIdUploadReminderHtml,
};
