import { transporter } from './mailer.js'

export const sendOtpEmail = async (email, otp) => {
  try {
    await transporter.sendMail({
      from: `"Z-Focus" <${process.env.MAIL_USER}>`,
      to: email,
      subject: 'Your verification code',
      html: `
        <h2>Your OTP</h2>
        <p><b>${otp}</b></p>
        <p>Valid for 1 minutes</p>
      `,
    })

    return true
  } catch (error) {
    console.error('Error sending OTP email:', error)
    throw new Error('Failed to send OTP email')
  }
}
