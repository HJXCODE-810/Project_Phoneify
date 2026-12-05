# Email OTP Setup Guide

## Gmail SMTP Configuration

To enable email-based OTP login, you need to configure Gmail SMTP. Follow these steps:

### 1. Enable 2-Step Verification
1. Go to your [Google Account](https://myaccount.google.com/)
2. Navigate to **Security**
3. Enable **2-Step Verification**

### 2. Generate App Password
1. Go to [App Passwords](https://myaccount.google.com/apppasswords)
2. Select **Mail** as the app
3. Select **Other** as the device and enter "Phoneify"
4. Click **Generate**
5. Copy the 16-character password (remove spaces)

### 3. Update .env File
Add the generated app password to your `.env` file:

```env
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=your-email@gmail.com
SMTP_PASS=your-16-character-app-password
EMAIL_FROM=no-reply@phoneify.com
```

### 4. Test the Configuration
- Run your backend server: `node src/server.js`
- Try logging in with email on the frontend
- Check your email for the OTP code

## Alternative SMTP Providers

### SendGrid
```env
SMTP_HOST=smtp.sendgrid.net
SMTP_PORT=587
SMTP_USER=apikey
SMTP_PASS=your-sendgrid-api-key
```

### Mailgun
```env
SMTP_HOST=smtp.mailgun.org
SMTP_PORT=587
SMTP_USER=your-mailgun-username
SMTP_PASS=your-mailgun-password
```

## Troubleshooting

### OTP not received
- Check spam folder
- Verify SMTP credentials are correct
- Check console logs for errors
- Ensure 2-Step Verification is enabled for Gmail

### "Less secure app access" error
- Use App Passwords instead of your account password
- Never use your main Gmail password for SMTP

## Security Notes
- Never commit `.env` file to version control
- Use strong, unique passwords
- Rotate SMTP passwords regularly
- Consider using a dedicated email service for production
