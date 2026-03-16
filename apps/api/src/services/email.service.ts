import { SESClient, SendEmailCommand } from "@aws-sdk/client-ses"

const ses = new SESClient({
  region: process.env.AWS_REGION ?? "eu-central-1",
  ...(process.env.AWS_ENDPOINT && {
    endpoint: process.env.AWS_ENDPOINT,       // LocalStack in dev
    forcePathStyle: true,
  }),
})

export const emailService = {
  async sendMagicLink(to: string, link: string): Promise<void> {
    const expiresMinutes = Math.ceil(
      Number(process.env.MAGIC_LINK_EXPIRES_SECONDS ?? 900) / 60
    )

    await ses.send(new SendEmailCommand({
      Source: process.env.SES_FROM_EMAIL ?? "noreply@myapp.com",
      Destination: { ToAddresses: [to] },
      Message: {
        Subject: { Data: "Your login link" },
        Body: {
          Html: {
            Data: `
              <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto;">
                <h2>Sign in to MyApp</h2>
                <p>Click the button below to sign in. This link expires in ${expiresMinutes} minutes.</p>
                <a href="${link}"
                   style="display:inline-block; padding: 12px 24px; background: #0070f3;
                          color: white; text-decoration: none; border-radius: 6px;">
                  Sign in
                </a>
                <p style="color: #666; font-size: 14px; margin-top: 24px;">
                  If you didn't request this, you can safely ignore this email.
                  The link can only be used once.
                </p>
              </div>
            `,
          },
          Text: {
            Data: `Sign in to MyApp:\n\n${link}\n\nThis link expires in ${expiresMinutes} minutes and can only be used once.`,
          },
        },
      },
    }))
  },
}
